import { dish, googleMark, icon, lunchBox } from "./art.js";
import {
  bodyProblem,
  goalProblem,
  isUnbalanced,
  kcalFromNutrients,
  paceIsFast,
  suggest,
} from "./plan.js";
import { TEXT } from "./text.js";

const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const UNITS = { kcal: "kcal", protein: "g", carb: "g", fat: "g" };
const MACROS = ["protein", "carb", "fat"];
const STYLES = ["porcelain", "citrus", "dusk"];
const SETUP = ["look", "body", "about", "activity", "workouts", "goal", "plan", "connect"];
// The answers a plan is made from, in the order they are asked.
const QUESTIONS = ["body", "about", "activity", "workouts", "goal"];
const PAGES = ["today", "progress", "me"];
const MONTHS = [3, 6, 12];
const CHART_DAYS = 28;
const ADDRESS = `${location.origin}/mcp`;
// Where + and − start when nothing has been filled in yet.
const START = { height: 165, weight: 60, birth: 1995, goalWeight: 60 };
const GOOGLE_FONTS = "https://fonts.googleapis.com/css2?display=swap&family=";
const SANS = "Hanken+Grotesk:wght@400;500;600&family=Noto+Sans+TC:wght@400;500";
const FONTS = {
  porcelain: [SANS],
  citrus: ["Nunito:wght@500;700;800", "Chiron+GoRound+TC:wght@400;500;700"],
  dusk: [SANS, "Newsreader:opsz,wght@6..72,400;6..72,500&family=Noto+Serif+TC:wght@400;500"],
};

const whole = (value) => Math.round(value).toLocaleString("en-US");
const show = (value, unit) => `${whole(value)} ${unit}`;
const dayText = (date, options) => new Intl.DateTimeFormat(t("locale"), options).format(date);
// Meal names come from the person's agent, so they are never used as markup.
const safe = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/* Dates travel as YYYY-MM-DD. Noon keeps them on the same day in every time zone. */
const asDate = (day) => new Date(`${day}T12:00`);
const asDay = (date) => date.toLocaleDateString("sv-SE");
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY;
/** Where the person's day starts later than midnight, only the service knows what today is. */
const today = () => account.log?.today ?? asDay(new Date());
function inMonths(count) {
  const date = asDate(today());
  const day = date.getDate();
  date.setMonth(date.getMonth() + count);
  if (date.getDate() !== day) date.setDate(0); // 31 December plus 6 months is 30 June
  return asDay(date);
}

/* The person's records, as the service keeps them. Null when nobody is signed in. */
let account = JSON.parse($("data").textContent);
/* Answers that have not been saved yet */
let draft;
let settingUp = false;
let cameFrom = "me";
let problem = null;
let saving = false;
const view = { nutrient: "kcal", day: 6, adjusting: false };

const byName = ({ kcal, protein_g, carb_g, fat_g }) => ({
  kcal,
  protein: protein_g,
  carb: carb_g,
  fat: fat_g,
});
const savedTargets = () => byName(account.targets);
const hasPlan = () => Boolean(account.goal && account.targets);
function newDraft() {
  const { profile, goal } = account;
  return {
    body: {
      height: profile?.height_cm ?? null,
      weight: account.weight_kg,
      birth: profile?.birth_year ?? null,
      sex: profile?.sex ?? "",
      activity: profile?.activity ?? "",
      sessions: profile?.sessions ?? null,
    },
    goal: { weight: goal?.goal_weight_kg ?? null, date: goal?.goal_date ?? inMonths(6) },
    custom: hasPlan() ? savedTargets() : {},
  };
}
function plan() {
  const { body, goal, custom } = draft;
  const age = Number(today().slice(0, 4)) - body.birth;
  const days = daysBetween(today(), goal.date);
  const result = suggest({ ...body, age }, goal, days);
  return {
    ...result,
    days,
    suggested: result.targets,
    targets: { ...result.targets, ...custom },
  };
}

/* The language can be chosen before signing in, so this device remembers it */
const LANGUAGE = "snapeat-language";
const NOT_NOW = "snapeat-not-now";
function remembered(name) {
  try {
    return localStorage.getItem(name);
  } catch {
    return null; // Storage can be blocked. The defaults are used instead.
  }
}
function remember(name, value) {
  try {
    localStorage.setItem(name, value);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is closed.
  }
}
let language = document.documentElement.lang.startsWith("zh") ? "zh" : "en";
let style = document.documentElement.dataset.style;
function t(key, ...values) {
  const text = TEXT[language][key];
  return typeof text === "function" ? text(...values) : text;
}
const loaded = new Set();
function loadFonts() {
  for (const family of FONTS[style]) {
    if (loaded.has(family)) continue;
    loaded.add(family);
    const link = document.createElement("link");
    document.head.append(Object.assign(link, { rel: "stylesheet", href: GOOGLE_FONTS + family }));
  }
}

/* Talking to the service */
class SaveError extends Error {
  constructor(problem) {
    super("not_saved");
    this.problem = problem;
  }
}
async function call(method, path, body) {
  const response = await fetch(`/api/v1/${path}`, {
    method,
    headers: body && { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401) location.reload(); // signed out: the page returns to the start
  const answer = await response.json();
  if (!response.ok) throw new SaveError(answer.problem);
  return answer;
}
async function savePreferences(choice) {
  Object.assign(account, choice);
  try {
    await call("PATCH", "me", choice);
  } catch {
    toast(t("setup.failed"));
  }
}
async function savePlan() {
  const { body, goal, custom } = draft;
  const targets = {};
  for (const [key, value] of Object.entries(custom))
    targets[key === "kcal" ? key : `${key}_g`] = Math.round(value);
  await call("PUT", "plan", {
    height_cm: body.height,
    weight_kg: body.weight,
    birth_year: Math.round(body.birth),
    sex: body.sex,
    activity: body.activity,
    sessions: body.sessions,
    goal_weight_kg: goal.weight,
    goal_date: goal.date,
    // Someone who already has a plan keeps their time zone, also while travelling.
    ...(!hasPlan() && { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    targets,
  });
  account = await call("GET", "overview");
}
/** Meals are logged in another app, so look for new ones when the person comes back. */
async function update() {
  if (!account || !PAGES.includes(place())) return;
  try {
    const latest = await call("GET", "overview");
    if (!PAGES.includes(place()) || JSON.stringify(latest) === JSON.stringify(account)) return;
    account = latest;
    language = account.language;
    style = account.look;
    refresh();
  } catch {
    // Offline: what is on the page stays.
  }
}

/* Where we are: #body … #connect, #today, #progress or #me */
const firstUnanswered = () =>
  QUESTIONS.find((screen) => {
    const found = findProblem(screen);
    // How much to eat is settled on the plan itself.
    return found && !["lowKcal", "zero", "highKcal"].includes(found.code);
  });
function place() {
  if (!account) return "welcome";
  const asked = location.hash.slice(1);
  if (!hasPlan() && (asked === "connect" || !SETUP.includes(asked))) return SETUP[0];
  if (PAGES.includes(asked)) return asked;
  if (!SETUP.includes(asked)) return "today";
  const missing = asked === "plan" || QUESTIONS.includes(asked) ? firstUnanswered() : undefined;
  return missing && SETUP.indexOf(missing) < SETUP.indexOf(asked) ? missing : asked;
}
function open(screen) {
  if (location.hash === `#${screen}`) draw();
  else location.hash = screen;
}
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, 2400);
}

/* Shared pieces */
const stepper = (
  key,
  name,
  value,
  unit,
  step,
) => `<div class="stepper"><span id="n-${key}">${name}</span><div>
  <button type="button" id="less-${key}" data-key="${key}" data-add="${-step}" aria-label="${t("setup.less", name)}">−</button>
  <label><input id="${key}" type="number" inputmode="decimal" step="any" aria-labelledby="n-${key}" value="${value || ""}" placeholder="–" data-key="${key}"><i>${unit}</i></label>
  <button type="button" id="more-${key}" data-key="${key}" data-add="${step}" aria-label="${t("setup.more", name)}">+</button></div></div>`;
const pick = (key, value, content, chosen = draft.body[key] === value) =>
  `<button type="button" class="pick" id="${key}-${value}" data-pick="${key}" data-value="${value}" aria-pressed="${chosen}">${content}</button>`;
const chat =
  () => `<div class="chat" role="img" aria-label="${t("chat.label")}"><div class="photo">${lunchBox}</div>
  <div class="reply"><b>${t("chat.logged")}</b><p>${t("chat.meal")}</p><p>${t("chat.macros")}</p><p>${t("chat.left")}</p></div></div>`;
const macros = (targets, totals) =>
  `<dl class="macros">${MACROS.map((key) => {
    const share = totals ? Math.min(totals[key] / targets[key], 1) * 100 : 100;
    const amount = totals
      ? `${whole(totals[key])}<small> / ${targets[key]} g</small>`
      : `${targets[key]}<small> g</small>`;
    return `<div style="--share:${share}"><i></i><dt>${t(`nutrient.${key}`)}</dt><dd>${amount}</dd></div>`;
  }).join("")}</dl>`;
const path = (now, share, goalWeight, goalDay) =>
  `<div class="path" style="--share:${Math.max(0, Math.min(share, 1)) * 100}"><div><i></i></div><p><b>${now} kg</b><span>${t("plan.now")}</span></p><p><b>${goalWeight} kg</b><span>${t("progress.when", asDate(goalDay))}</span></p></div>`;

/* Setup: one question at a time. The same screens change an answer later. */
const questions = {
  look: () =>
    `<h1>${t("look.title")}</h1><p class="lead">${t("look.lead")}</p><div class="picks looks">${STYLES.map((name) => `<button type="button" class="pick" id="style-${name}" data-style-name="${name}" aria-pressed="${name === style}"><span class="look ${name}">${dish(name, 0.62)}</span><b>${t(`style.${name}`)}</b></button>`).join("")}</div>`,
  body: () =>
    `<h1>${t("body.title")}</h1>${stepper("height", t("body.height"), draft.body.height, "cm", 1)}${stepper("weight", t("body.weight"), draft.body.weight, "kg", 0.5)}`,
  about: () =>
    `<h1>${t("about.title")}</h1>${stepper("birth", t("about.birth"), draft.body.birth, "", 1)}<div class="stepper"><span>${t("about.sex")}</span><div class="picks two">${["female", "male"].map((v) => pick("sex", v, t(`about.${v}`))).join("")}</div></div>`,
  activity: () =>
    `<h1>${t("activity.title")}</h1><div class="picks">${["sitting", "moving", "physical"].map((v) => pick("activity", v, `${icon(v)}<span><b>${t(`activity.${v}`)}</b>${t(`activity.${v}Text`)}</span>`)).join("")}</div>`,
  workouts: () =>
    `<h1>${t("workouts.title")}</h1><p class="lead">${t("workouts.lead")}</p><div class="picks numbers">${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => pick("sessions", n, n)).join("")}</div>`,
  goal: () =>
    `<h1>${t("goal.title")}</h1>${stepper("goalWeight", t("goal.weight"), draft.goal.weight, "kg", 0.5)}<div class="stepper"><span>${t("goal.when")}</span><div class="picks three">${MONTHS.map((n) => pick("months", n, t("goal.months", n), inMonths(n) === draft.goal.date)).join("")}</div></div><label class="when"><span>${t("goal.date")}</span><input id="goalDate" type="date" value="${draft.goal.date}"></label><p class="hint" id="pace">${pace()}</p>`,
  plan: () => {
    const { targets } = plan();
    const saved = hasPlan() ? savedTargets() : targets;
    const changed = Object.keys(UNITS).some((key) => saved[key] !== targets[key]);
    return `<h1>${t("plan.title")}</h1><div class="summary"><p class="total"><span>${t("plan.perDay")}</span><b>${whole(targets.kcal)}</b><span>kcal</span></p>${macros(targets)}${changed ? `<button type="button" class="text" id="restore">${t("plan.keep", saved.kcal)}</button>` : ""}</div>
      ${path(draft.body.weight, 0, draft.goal.weight, draft.goal.date)}
      <details ${view.adjusting ? "open" : ""} id="adjust"><summary>${t("plan.adjust")}</summary>${Object.keys(
        UNITS,
      )
        .map((key) =>
          stepper(key, t(`nutrient.${key}`), targets[key], UNITS[key], key === "kcal" ? 50 : 5),
        )
        .join(
          "",
        )}<p class="hint" id="balance">${balance()}</p><button type="button" class="text" id="reset">${t("plan.reset")}</button></details>
      <p class="fine">${t("plan.medical")}</p>`;
  },
  connect:
    () => `<h1>${t("connect.title")}</h1><p class="lead">${t("connect.lead")}</p><ol class="steps">
    <li><p>${t("connect.one")}</p><code id="address">${ADDRESS}</code><button type="button" id="copy">${t("connect.copy")}</button></li>
    <li><p>${t("connect.two")}</p><a class="button" id="claude" href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">${t("connect.open")}</a></li>
    <li><p>${t("connect.three")}</p></li></ol>`,
};
function pace() {
  const { perWeek, days } = plan();
  if (!draft.goal.weight || !(days > 0)) return "";
  if (Math.abs(draft.goal.weight - draft.body.weight) < 0.1) return t("goal.hold");
  return t(paceIsFast(perWeek, draft.body.weight) ? "goal.fast" : "goal.pace", perWeek);
}
function balance() {
  const { targets } = plan();
  return isUnbalanced(targets) ? t("plan.balance", kcalFromNutrients(targets)) : "";
}
// Which problems belong to which question.
function findProblem(screen) {
  const asked = {
    body: ["height", "weight"],
    about: ["birth", "age", "sex"],
    activity: ["activity"],
  };
  if (asked[screen]) {
    const found = bodyProblem(draft.body, Number(today().slice(0, 4)));
    return asked[screen].includes(found?.code) ? found : null;
  }
  if (screen === "workouts") return draft.body.sessions === null ? { code: "activity" } : null;
  if (screen !== "goal" && screen !== "plan") return null;
  const { targets, resting, days } = plan();
  return goalProblem(draft.body, draft.goal, days, resting, targets);
}
function setup(screen) {
  const step = SETUP.indexOf(screen) + 1;
  const label =
    screen === "connect" || (screen === "look" && !settingUp)
      ? "connect.finish"
      : screen === "plan" && !settingUp
        ? "setup.save"
        : "setup.next";
  const back =
    settingUp && step === 1
      ? ""
      : `<button type="button" class="round" id="back" aria-label="${t("setup.back")}">${icon("back")}</button>`;
  return `<section class="setup"><div class="bar">${back}${settingUp ? `<div class="progress" role="img" aria-label="${t("setup.progress", step, SETUP.length)}"><i style="width:${(step / SETUP.length) * 100}%"></i></div>` : ""}</div>
    <form id="form" novalidate>${questions[screen]()}<p class="problem" id="problem" role="alert"${problem ? "" : " hidden"}>${problem ?? ""}</p><button class="main" id="next">${t(label)}</button></form></section>`;
}

/* Today */
const sumMeals = (meals) =>
  Object.fromEntries(
    Object.keys(UNITS).map((key) => [key, meals.reduce((sum, meal) => sum + byName(meal)[key], 0)]),
  );
function message(title, text, more = "") {
  return `<section class="hero message"><div class="wrap"><h1>${title}</h1><p class="lead">${text}</p>${more}</div></section>`;
}
function todayPage() {
  const targets = savedTargets();
  const { meals } = account.log;
  const totals = sumMeals(meals);
  const left = Math.round(targets.kcal - totals.kcal);
  const shareLeft = (key) => (targets[key] - totals[key]) / targets[key];
  const lacking = MACROS.filter((key) => shareLeft(key) > 0.2)
    .sort((a, b) => shareLeft(b) - shareLeft(a))
    .slice(0, 2);
  let title = t("today.enough");
  let text = t(left < 0 ? "today.overText" : "today.enoughText");
  if (!meals.length) {
    title = t("today.none");
    text = t("today.noneText");
  } else if (lacking.length) {
    title = t(
      "today.lacking",
      lacking.map((key) => t(`nutrient.${key}`)),
    );
    text = t(
      "today.foods",
      lacking.map((key) => t(`foods.${key}`)),
    );
  }
  const word = left > 0 ? "today.left" : left < 0 ? "today.over" : "today.met";
  const list = meals
    .map(
      (meal) =>
        `<li><details><summary><time>${meal.time.slice(-5)}</time><span><b>${safe(meal.name)}</b><small>${t(`meal.${meal.meal_type}`)}</small></span><strong>${whole(meal.kcal)}<small> kcal</small></strong></summary><p>${MACROS.map((key) => `<span>${t(`nutrient.${key}`)} <b>${whole(byName(meal)[key])} g</b></span>`).join("")}</p>${meal.items.length ? `<p>${safe(meal.items.join(t("list.comma")))}</p>` : ""}</details></li>`,
    )
    .join("");
  return `<section class="hero"><div class="wrap cols"><div class="picture"><div class="dish">${dish(style, Math.min(totals.kcal / targets.kcal, 1))}<p><span>${t(word)}</span><b>${whole(Math.abs(left))}</b><span>kcal</span></p></div><p class="eaten">${t("today.eaten", totals.kcal, targets.kcal)}</p></div>
    <div class="words"><p class="date">${dayText(asDate(today()), { month: "long", day: "numeric", weekday: "long" })}</p><h1>${title}</h1><p class="lead">${text}</p>${macros(targets, totals)}<a class="button main" href="https://claude.ai/new" target="_blank" rel="noopener">${t("today.log")}</a></div></div></section>
    ${list ? `<section class="wrap block"><h2>${t("meals.title")}</h2><ul class="list">${list}</ul><p class="fine">${t("meals.edit")}</p></section>` : ""}`;
}

/* Progress */
function progressPage() {
  const { weights, days } = account.log;
  if (!weights.length) {
    const more = days.some((day) => day.meals)
      ? `<section class="wrap narrow block"><div class="card">${week()}</div></section>`
      : "";
    return message(t("progress.none"), t("progress.noneText")) + more;
  }
  const { goal } = account;
  const recent = weights.filter(({ date }) => daysBetween(date, today()) < 7);
  const now = recent.length ? mean(recent.map((row) => row.weight_kg)) : account.weight_kg;
  const distance = goal.goal_weight_kg - goal.start_weight_kg;
  const share = Math.abs(distance) < 0.1 ? 1 : (now - goal.start_weight_kg) / distance;
  const { title, text, choice = "" } = headline(now, distance);
  return `<section class="hero"><div class="wrap narrow"><h1>${title}</h1><p class="lead">${text}</p>${choice}${path(now.toFixed(1), share, goal.goal_weight_kg, goal.goal_date)}</div></section>
    <section class="wrap block cols even"><div class="card">${week()}</div><div class="card"><h2>${t("weight.title")}</h2>${weightChart(weights)}</div></section>`;
}
/** The service decides what to suggest. The page only finds the words. */
function headline(now, distance) {
  const { advice, trend_kg_per_week: trend, from } = account.log.review;
  const goalWeight = account.goal.goal_weight_kg;
  const holds = Math.abs(distance) < 0.1;
  const say = (name) => ({ title: t(`progress.${name}`), text: t(`progress.${name}Text`) });
  if (!holds && (goalWeight - now) * Math.sign(distance) < 0.1) return say("reached");
  switch (advice.kind) {
    case "keep": {
      if (holds) return say("holding");
      const arrival = asDate(today());
      arrival.setDate(arrival.getDate() + Math.max(0, ((goalWeight - now) / trend) * 7));
      const when = t("progress.when", arrival);
      return { title: t("progress.title", when, goalWeight), text: t("progress.near", trend) };
    }
    case "raise_target":
    case "lower_target": {
      if (remembered(NOT_NOW) === from) return say("later");
      const change = advice.kcal_target - account.targets.kcal;
      return {
        title: t("progress.change", change > 0),
        text: t("progress.changeText", change, trend),
        choice: `<div class="row"><button type="button" class="main" id="accept" data-kcal="${change}">${t("progress.accept")}</button><button type="button" id="keep" data-week="${from}">${t("progress.keep")}</button></div>`,
      };
    }
    case "too_early":
      return say("early");
    case "recently_changed":
      return say("changed");
    case "eat_to_target":
      return say("follow");
    case "at_safe_minimum":
      return say("minimum");
    default:
      return say("more");
  }
}
function week() {
  const { days } = account.log;
  const key = view.nutrient;
  const target = savedTargets()[key];
  const values = days.map((day) => byName(day)[key]);
  const top = Math.max(...values, target) * 1.12;
  const height = (value) => (value / top) * 100;
  const amount = (i) => (days[i].meals ? show(values[i], UNITS[key]) : t("week.missed"));
  const bars = days
    .map(({ date }, i) => {
      const label = `${dayText(asDate(date), { month: "numeric", day: "numeric" })} ${amount(i)}`;
      return `<button type="button" id="day-${i}" data-day="${i}" aria-pressed="${i === view.day}" aria-label="${label}"><span><i style="height:${height(values[i])}%"></i></span>${dayText(asDate(date), { weekday: t("weekday") })}</button>`;
    })
    .join("");
  const chosen = asDate(days[view.day].date);
  const day = dayText(chosen, { month: "numeric", day: "numeric", weekday: "short" });
  return `<h2>${t("week.title", days.filter(({ meals }) => meals).length)}</h2><div class="tabs" role="group" aria-label="${t("week.choose")}">${["kcal", "protein"].map((name) => `<button type="button" id="week-${name}" data-nutrient="${name}" aria-pressed="${name === key}">${t(`nutrient.${name}`)}</button>`).join("")}</div>
    <div class="week">${bars}<div class="target" style="--at:${height(target)}"><span>${t("week.target")} ${whole(target)}</span></div></div>
    <p class="note" role="status">${t("week.note", day, amount(view.day))}</p>`;
}
/** A dot for every weighing, and a line through the average of each seven days. */
function weightChart(weights) {
  const rows = weights.map(({ date, weight_kg }) => ({
    at: CHART_DAYS - 1 - daysBetween(date, today()),
    kg: weight_kg,
  }));
  const averages = [...Map.groupBy(rows, ({ at }) => Math.floor(at / 7)).values()].map((group) => ({
    at: mean(group.map(({ at }) => at)),
    kg: mean(group.map(({ kg }) => kg)),
  }));
  const low = Math.min(...rows.map(({ kg }) => kg)) - 0.15;
  const high = Math.max(...rows.map(({ kg }) => kg)) + 0.35;
  const x = (at) => 16 + (at / (CHART_DAYS - 1)) * 368;
  const y = (kg) => 14 + ((high - kg) / (high - low)) * 172;
  const line = averages.map(({ at, kg }) => `${x(at)} ${y(kg)}`).join("L");
  const first = averages[0];
  const last = averages.at(-1);
  const label = ({ at, kg }) =>
    `<text x="${Math.max(36, Math.min(x(at), 364))}" y="${y(kg) - 22}" text-anchor="middle">${kg.toFixed(1)}</text>`;
  const trend =
    averages.length > 1
      ? `<path class="area" d="M${line}L${x(last.at)} 190L${x(first.at)} 190Z"/><path class="line" d="M${line}"/>${label(first)}`
      : "";
  return `<svg class="weight" viewBox="0 0 400 220" role="img" aria-label="${t("weight.trend")}">${trend}${rows.map(({ at, kg }) => `<circle cx="${x(at)}" cy="${y(kg)}" r="4"/>`).join("")}${label(last)}<text class="when" x="16" y="214">${t("weight.first")}</text><text class="when" x="384" y="214" text-anchor="end">${t("weight.last")}</text></svg>`;
}

/* Me */
function mePage() {
  const { profile, goal, targets, weight_kg } = account;
  const age = profile && Number(today().slice(0, 4)) - profile.birth_year;
  const unset = t("me.unset");
  const rows = [
    ["look", t("me.look"), t(`style.${style}`)],
    ["body", t("me.body"), `${profile ? `${profile.height_cm} cm・` : ""}${weight_kg} kg`],
    ["about", t("me.about"), profile ? `${t("me.age", age)}・${t(`about.${profile.sex}`)}` : unset],
    ["activity", t("me.activity"), profile ? t(`activity.${profile.activity}`) : unset],
    ["workouts", t("me.workouts"), profile ? t("me.perWeek", profile.sessions) : unset],
    [
      "goal",
      t("me.goal"),
      `${goal.goal_weight_kg} kg・${t("progress.when", asDate(goal.goal_date))}`,
    ],
    ["plan", t("me.plan"), show(targets.kcal, "kcal")],
    ["connect", "Claude", t("me.connect")],
  ];
  return `<section class="wrap narrow block"><h1>${t("me.title")}</h1><ul class="list rows">${rows.map(([screen, name, value]) => `<li><a href="#${screen}"><span>${name}</span><b>${value}</b>${icon("next")}</a></li>`).join("")}</ul>
    <form class="row" method="post" action="/logout"><button class="text">${t("me.signOut")}</button></form></section>`;
}

const welcome = () =>
  `<section class="hero welcome"><div class="wrap cols"><div class="words"><h1>${t("welcome.title")}</h1><p class="lead">${t("welcome.lead")}</p><a class="button google" href="/login">${googleMark}${t("welcome.google")}</a><p class="fine">${t("welcome.privacy")}<br>${t("welcome.invite")}</p></div>${chat()}</div></section>`;

/* Drawing the page */
function draw() {
  const screen = place();
  // The address names the question on screen, so that answering it does not move the page on.
  if (account) history.replaceState(null, "", `#${screen}`);
  const isPage = PAGES.includes(screen);
  if (isPage) {
    // Anything that was not saved is forgotten.
    draft = newDraft();
    settingUp = false;
    cameFrom = "me";
  }
  loadFonts();
  document.documentElement.lang = language === "zh" ? "zh-Hant-TW" : "en";
  document.documentElement.dataset.style = style;
  document.body.dataset.screen = isPage || screen === "welcome" ? screen : "setup";
  $("header").innerHTML =
    `<a class="brand" href="#${account && hasPlan() ? "today" : ""}">snapeat</a>${isPage ? `<nav aria-label="${t("nav.label")}">${PAGES.map((name) => `<a id="nav-${name}" href="#${name}"${name === screen ? ' aria-current="page"' : ""}>${icon(name)}${t(`nav.${name}`)}</a>`).join("")}</nav>` : ""}<button type="button" class="text" id="language" lang="${language === "zh" ? "en" : "zh-Hant-TW"}">${language === "zh" ? "English" : "中文"}</button>`;
  const pages = { welcome, today: todayPage, progress: progressPage, me: mePage };
  $("app").innerHTML = pages[screen]?.() ?? setup(screen);
}
// Redraw in place: keep the focus and skip the entrance animations.
function refresh() {
  const id = document.activeElement?.id;
  document.body.classList.add("still");
  draw();
  if (id) $(id)?.focus({ preventScroll: true });
}

/* Actions */
function setValue(key, value) {
  problem = null;
  if (key in UNITS) {
    draft.custom[key] = value;
    return;
  }
  const isGoal = key === "goalWeight" || key === "goalDate";
  if (key === "goalWeight") draft.goal.weight = value;
  else if (key === "goalDate") draft.goal.date = value;
  else draft.body[key] = value;
  // New answers mean a new plan. Filling in what was never asked leaves an existing plan alone.
  if (isGoal || account.profile || !hasPlan()) draft.custom = {};
}
function showProblem(text) {
  problem = text;
  refresh();
}
async function submit() {
  const screen = place();
  const found = findProblem(screen);
  if (found) return showProblem(t(`problem.${found.code}`, found));
  problem = null;
  if (screen === "look" && settingUp) savePreferences({ language, look: style });
  if (screen === "plan") {
    if (saving) return;
    saving = true;
    $("next").disabled = true;
    try {
      await savePlan();
    } catch (error) {
      const refused = error instanceof SaveError && error.problem;
      return showProblem(refused ? t(`problem.${refused.code}`, refused) : t("setup.failed"));
    } finally {
      saving = false;
      if ($("next")) $("next").disabled = false;
    }
    if (!settingUp) toast(t("setup.saved"));
  }
  if (settingUp) return open(SETUP[SETUP.indexOf(screen) + 1] ?? "today");
  if (!QUESTIONS.includes(screen)) return open("me");
  // Changing one answer leads to the new plan. Without a profile, every question comes first.
  if (account.profile) cameFrom = screen;
  open(account.profile ? "plan" : SETUP[SETUP.indexOf(screen) + 1]);
}
const actions = {
  language() {
    language = language === "zh" ? "en" : "zh";
    remember(LANGUAGE, language);
    problem = null;
    if (account) savePreferences({ language });
    refresh();
  },
  back() {
    const screen = place();
    problem = null;
    if (settingUp || (!account.profile && !["look", "body", "connect"].includes(screen)))
      return open(SETUP[SETUP.indexOf(screen) - 1]);
    open(screen === "plan" ? cameFrom : "me");
  },
  reset() {
    draft.custom = {};
    refresh();
  },
  restore() {
    draft.custom = savedTargets();
    refresh();
  },
  async copy() {
    try {
      await navigator.clipboard.writeText(ADDRESS);
      toast(t("connect.copied"));
    } catch {
      toast(t("connect.copyFailed"));
    }
  },
  /** Carbs carry the change, so that the amounts still add up. The person confirms on the plan. */
  accept(button) {
    const change = Number(button.dataset.kcal);
    const { kcal, carb } = savedTargets();
    draft.custom.kcal = kcal + change;
    draft.custom.carb = Math.max(5, carb + Math.round(change / 20) * 5);
    cameFrom = "progress";
    open("plan");
  },
  keep(button) {
    remember(NOT_NOW, button.dataset.week);
    refresh();
  },
};
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { add, key, pick: picked, value, day, nutrient, styleName } = button.dataset;
  if (actions[button.id]) actions[button.id](button);
  else if (styleName) {
    style = styleName;
    savePreferences({ look: style });
    refresh();
  } else if (add) {
    const now = Number($(key).value);
    const next = now ? Math.max(0, Math.round((now + Number(add)) * 10) / 10) : START[key];
    setValue(key, next ?? Math.max(0, Number(add)));
    refresh();
  } else if (picked) {
    if (picked === "months") setValue("goalDate", inMonths(Number(value)));
    else setValue(picked, picked === "sessions" ? Number(value) : value);
    refresh();
  } else if (day) {
    view.day = Number(day);
    refresh();
  } else if (nutrient) {
    view.nutrient = nutrient;
    refresh();
  }
});
document.addEventListener("input", ({ target }) => {
  if (!target.dataset.key) return;
  setValue(target.dataset.key, Number(target.value));
  $("problem").hidden = true;
  if ($("pace")) $("pace").textContent = pace();
  if ($("balance")) $("balance").textContent = balance();
});
document.addEventListener("change", ({ target }) => {
  if (target.id !== "goalDate") return;
  setValue("goalDate", target.value);
  refresh();
});
document.addEventListener("submit", (event) => {
  if (event.target.id !== "form") return;
  event.preventDefault();
  submit();
});
document.addEventListener(
  "toggle",
  ({ target }) => {
    if (target.id === "adjust") view.adjusting = target.open;
  },
  true,
);
addEventListener("hashchange", () => {
  document.body.classList.remove("still");
  problem = null;
  draw();
  scrollTo(0, 0);
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") update();
});

if (account) {
  draft = newDraft();
  settingUp = !hasPlan();
  if (!settingUp) language = account.language;
}
if (!account || settingUp) {
  const chosen = remembered(LANGUAGE);
  if (chosen in TEXT) language = chosen;
}
draw();
