import { dish, googleMark, icon, lunchBox, sample } from "./art.js";
import { asDate, byName, mean, safe, show, UNITS, whole } from "./format.js";
import { choosePoint, insightsPage } from "./insights.js";
import {
  bodyProblem,
  goalProblem,
  isUnbalanced,
  kcalFromNutrients,
  PRODUCE_GOALS,
  paceIsFast,
  proteinPerMeal,
  suggest,
} from "./plan.js";
import { TEXT } from "./text.js";

const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const MACROS = ["protein", "carb", "fat"];
const STYLES = ["orbit", "painted", "citrus", "dusk"];
const SETUP = ["look", "body", "about", "activity", "workouts", "goal", "plan", "meals", "connect"];
// The answers a plan is made from, in the order they are asked.
const QUESTIONS = ["body", "about", "activity", "workouts", "goal"];
// What someone can log meals with. `add` is where the link is pasted, `chat` where meals are sent.
const AGENTS = {
  claude: {
    name: "Claude",
    add: "https://claude.ai/customize/connectors",
    chat: "https://claude.ai/new",
  },
  grok: { name: "Grok", add: "https://grok.com/connectors", chat: "https://grok.com" },
  grokbot: { name: "Grok Bot" },
  muse: { name: "Muse", add: "https://muse.ai", chat: "https://muse.ai" },
  chatgpt: { name: "ChatGPT", add: "https://chatgpt.com/plugins", chat: "https://chatgpt.com" },
  other: {},
};
// The "me" page shows these first. The answers behind them are one step away.
const GROUPS = {
  body: ["body", "about", "activity", "workouts"],
  goal: ["goal", "plan", "meals"],
};
const PAGES = ["today", "progress", "insights", "me"];
const MAIN_MEALS = ["breakfast", "lunch", "dinner"];
const MEAL_TYPES = [...MAIN_MEALS, "snack"];
// The most the service accepts for one meal
const MOST = { kcal: 5000, protein_g: 400, carb_g: 800, fat_g: 400 };
const MONTHS = [3, 6, 12];
const CHART_DAYS = 28;
const ADDRESS = `${location.origin}/mcp`;
// Where + and − start when nothing has been filled in yet.
const START = { height: 165, weight: 60, birth: 1995, goalWeight: 60 };
const GOOGLE_FONTS = "https://fonts.googleapis.com/css2?display=swap&family=";
const SANS = "Hanken+Grotesk:wght@400;500;600&family=Noto+Sans+TC:wght@400;500";
const FONTS = {
  orbit: ["Outfit:wght@400;500;700&family=Noto+Sans+TC:wght@400;500;700"],
  painted: ["Patrick+Hand&family=Iansui&family=Huninn"],
  citrus: ["Nunito:wght@500;700;800", "Chiron+GoRound+TC:wght@400;500;700"],
  dusk: [SANS, "Newsreader:opsz,wght@6..72,400;6..72,500&family=Noto+Serif+TC:wght@400;500"],
};

const dayText = (date, options) => new Intl.DateTimeFormat(t("locale"), options).format(date);
// Meal names come from the person's agent, so they are never used as markup.

/* Dates travel as YYYY-MM-DD. Noon keeps them on the same day in every time zone. */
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
let cameFrom = "me-goal";
let problem = null;
let saving = false;
const view = {
  nutrient: "kcal",
  day: 6,
  adjusting: false,
  range: 30,
  trend: "kcal",
  point: null,
};
/* The day being looked back on, as the service keeps it, and the meal being changed */
let record = null;
let loading = null;
let edit = null;
let mealFrom = "today";
/* What the records say over a longer time */
let analysis = null;
let analysing = null;
/* The invite links that still work, and the one just made: only its maker ever sees it, once */
let invites = null;
let newInvite = null;
/* The code just made for an agent that cannot sign in by itself. Shown once too. */
let newCode = null;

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
    meals: account.usual_meals ?? MAIN_MEALS,
    ask: account.ask_missed,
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
const agent = () => AGENTS[account?.agent] ?? AGENTS.claude;
const agentName = () => agent().name ?? t("agent.yours");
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
  constructor({ error, problem }) {
    super(error);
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
  if (!response.ok) throw new SaveError(answer);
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
/** Saves a change to the records and reads them again. `undo` offers a way back. */
async function change(work, done, undo) {
  if (saving) return null;
  saving = true;
  try {
    await work();
  } catch (error) {
    return error;
  } finally {
    saving = false;
  }
  analysis = null;
  toast(done, undo);
  try {
    account = await call("GET", "overview");
    if (record) record = await call("GET", `days/${record.date}`);
  } catch {
    record = null; // Saved, but not read again: the day loads when it is next shown.
  }
  return null;
}
/** The same, for buttons that have no form to show a problem in. */
async function changeHere(work, done, undo) {
  if (await change(work, done, undo)) toast(t("setup.failed"));
  refresh();
}
async function loadDay(date) {
  if (loading === date) return;
  loading = date;
  try {
    record = await call("GET", `days/${date}`);
  } catch {
    record = { date, failed: true };
  }
  loading = null;
  if (place() === `day-${date}`) refresh();
}
async function loadInsights() {
  const { range } = view;
  if (analysing === range) return;
  analysing = range;
  let latest;
  try {
    latest = await call("GET", `insights?days=${range}`);
  } catch {
    latest = { range, failed: true };
  }
  if (analysing === range) analysing = null;
  // Another range may have been chosen meanwhile.
  if (view.range !== range || JSON.stringify(latest) === JSON.stringify(analysis)) return;
  analysis = latest;
  if (place() === "insights") refresh();
}
async function loadInvites() {
  let latest;
  try {
    latest = await call("GET", "invites");
  } catch {
    latest = { failed: true };
  }
  if (JSON.stringify(latest) === JSON.stringify(invites)) return;
  invites = latest;
  if (place() === "friends") refresh();
}
function insights() {
  const ready = analysis?.range === view.range;
  if (!ready) loadInsights();
  return insightsPage(ready ? analysis : null, view, { t, dayText });
}
/** Meals are logged in another app, so look for new ones when the person comes back. */
async function update() {
  if (!account) return;
  if (place().startsWith("day-")) return loadDay(record?.date ?? today());
  if (place() === "insights") return loadInsights();
  if (place() === "friends") return loadInvites();
  if (!PAGES.includes(place())) return;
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

/* Where we are: #body … #connect, #today, #progress, #me, #day-2026-03-10 or #meal-<id> */
const findMeal = (id) =>
  [...(record?.meals ?? []), ...account.log.meals].find((meal) => meal.id === id);
const firstUnanswered = () =>
  QUESTIONS.find((screen) => {
    const found = findProblem(screen);
    // How much to eat is settled on the plan itself.
    return found && !["lowKcal", "zero", "highKcal"].includes(found.code);
  });
function place() {
  if (!account) return "welcome";
  const asked = location.hash.slice(1);
  const needsPlan = asked === "connect" || asked === "meals" || !SETUP.includes(asked);
  if (!hasPlan() && needsPlan) return SETUP[0];
  const [name, detail] = asked.split(/-(.*)/);
  if (name === "day") {
    const isPast = /^\d{4}-\d\d-\d\d$/.test(detail) && detail <= today();
    return isPast ? asked : `day-${today()}`;
  }
  if (name === "meal") return findMeal(detail) ? asked : "today";
  if (name === "me" && Object.hasOwn(GROUPS, detail ?? "")) return asked;
  if (asked === "friends" && account.role === "owner") return asked;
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
function toast(text, undo) {
  const hide = () => {
    $("toast").hidden = true;
  };
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, undo ? 8000 : 2400);
  if (!undo) return;
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    textContent: t("edit.undo"),
  });
  button.addEventListener("click", () => {
    hide();
    undo();
  });
  $("toast").append(button);
}

/** The page an answer is changed from, and returns to. */
function homeOf(screen) {
  const group = Object.keys(GROUPS).find((name) => GROUPS[name].includes(screen));
  return group ? `me-${group}` : "me";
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
    `<h1>${t("look.title")}</h1><p class="lead">${t("look.lead")}</p><div class="picks looks">${STYLES.map((name) => `<button type="button" class="pick" id="style-${name}" data-style-name="${name}" aria-pressed="${name === style}"><span class="look ${name}">${sample(name)}</span><b>${t(`style.${name}`)}</b></button>`).join("")}</div>`,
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
  meals: () =>
    `<h1>${t("habits.title")}</h1><p class="lead">${t("habits.lead")}</p><div class="picks three">${MAIN_MEALS.map((name) => `<button type="button" class="pick" id="habit-${name}" data-habit="${name}" aria-pressed="${draft.meals.includes(name)}">${t(`meal.${name}`)}</button>`).join("")}</div><p class="hint">${draft.meals.length ? t("habits.portion", proteinPerMeal(account.targets.protein_g, draft.meals)) : t("habits.varies")}</p>
    <div class="stepper"><span>${t("habits.ask", agentName())}</span><div class="picks two">${[true, false].map((ask) => `<button type="button" class="pick" id="ask-${ask}" data-ask="${ask}" aria-pressed="${draft.ask === ask}">${t(ask ? "habits.yes" : "habits.no")}</button>`).join("")}</div></div><p class="hint">${t("habits.askText")}</p>`,
  connect: () => {
    const chosen = AGENTS[account.agent] ? account.agent : "claude";
    const { name, add } = AGENTS[chosen];
    return `<h1>${t("connect.title")}</h1><p class="lead">${t("connect.lead")}</p>
    <div class="picks agents">${Object.keys(AGENTS)
      .map(
        (key) =>
          `<button type="button" class="pick" id="agent-${key}" data-agent="${key}" aria-pressed="${key === chosen}">${AGENTS[key].name ?? t("agent.other")}</button>`,
      )
      .join("")}</div><p class="hint">${t(`agent.${chosen}Text`)}</p>${
      chosen === "muse"
        ? codeSteps(add)
        : `<ol class="steps">
    <li><p>${t("connect.one")}</p><code id="address">${ADDRESS}</code><button type="button" id="copy">${t("connect.copy")}</button></li>
    <li><p>${t(`agent.${chosen}Steps`)}</p>${add ? `<a class="button" href="${add}" target="_blank" rel="noopener">${t("connect.open", name)}</a>` : ""}</li>
    <li><p>${t("connect.three")}</p></li></ol>`
    }`;
  },
};
/** Muse builds the connection itself from a message, and then asks for the person's code. */
function codeSteps(link) {
  const since = account.code_since;
  const day = since && dayText(new Date(since), { month: "long", day: "numeric" });
  const code = newCode
    ? `<code>${newCode}</code><button type="button" id="copyCode">${t("code.copy")}</button>`
    : `${since ? `<p class="fine">${t("code.since", day)}</p>` : ""}<div class="row"><button type="button" id="makeCode">${t(since ? "code.again" : "code.make")}</button>${since ? `<button type="button" class="text" id="endCode">${t("code.end")}</button>` : ""}</div>`;
  const stuck = [1, 2, 3, 4].map(
    (n) => `<dt>${t(`agent.museStuck${n}`)}</dt><dd>${t(`agent.museFix${n}`)}</dd>`,
  );
  return `<ol class="steps">
    <li><p>${t("agent.museSteps")}</p><blockquote>${t("agent.museMessage", ADDRESS)}</blockquote><div class="row"><button type="button" id="copyMessage">${t("code.copyMessage")}</button><a class="button" href="${link}" target="_blank" rel="noopener">${t("connect.open", "Muse")}</a></div></li>
    <li><p>${t("code.text")}</p>${code}</li>
    <li><p>${t("agent.museCode")}</p></li>
    <li><p>${t("agent.museTry")}</p></li></ol>
    <details class="stuck"><summary>${t("code.stuck")}</summary><dl>${stuck.join("")}</dl></details>`;
}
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
      : ["plan", "meals"].includes(screen) && !settingUp
        ? "setup.save"
        : "setup.next";
  const back =
    settingUp && step === 1
      ? ""
      : `<button type="button" class="round" id="back" aria-label="${t("setup.back")}">${icon("back")}</button>`;
  return `<section class="setup"><div class="bar">${back}${settingUp ? `<div class="progress" role="img" aria-label="${t("setup.progress", step, SETUP.length)}"><i style="width:${(step / SETUP.length) * 100}%"></i></div>` : ""}</div>
    <form id="form" novalidate>${questions[screen]()}<p class="problem" id="problem" role="alert"${problem ? "" : " hidden"}>${problem ?? ""}</p><button class="main" id="next">${t(label)}</button></form></section>`;
}

/* Meals, as shown today and on any other day */
const portion = () => proteinPerMeal(account.targets.protein_g, account.usual_meals);
const isEnough = (meal) => Math.round(meal.protein_g) >= portion();
const answer = (value) =>
  t(value === null ? "produce.unknown" : value ? "produce.yes" : "produce.no");
function mealList(meals) {
  const rows = meals.map((meal) => {
    const enough = isEnough(meal)
      ? ` <span class="enough" role="img" aria-label="${t("meals.enough")}">✓</span>`
      : "";
    const facts = [
      ...MACROS.map((key) => [t(`nutrient.${key}`), show(byName(meal)[key], "g")]),
      ...Object.keys(PRODUCE_GOALS).map((food) => [t(`produce.${food}`), answer(meal[food])]),
    ];
    return `<li><details><summary><time>${meal.time.slice(-5)}</time><span><b>${safe(meal.name)}</b><small>${t(`meal.${meal.meal_type}`)}・${t("nutrient.protein")} ${show(meal.protein_g, "g")}${enough}</small></span><strong>${whole(meal.kcal)}<small> kcal</small></strong></summary>
      <p>${facts.map(([name, value]) => `<span>${name} <b>${value}</b></span>`).join("")}</p>${[
        meal.items.join(t("list.comma")),
        meal.note,
      ]
        .filter(Boolean)
        .map((text) => `<p>${safe(text)}</p>`)
        .join("")}<p><a href="#meal-${meal.id}">${t("edit.open")}</a></p></details></li>`;
  });
  return `<ul class="list">${rows.join("")}</ul>${meals.some(isEnough) ? `<p class="fine">${t("meals.portion", portion())}</p>` : ""}`;
}
/** Meals with a real portion of vegetables or fruit. Earlier meals do not say. */
function produce(meals) {
  const counts = Object.entries(PRODUCE_GOALS).map(([food, goal]) => {
    const known = meals.filter((meal) => meal[food] !== null);
    const count = known.filter((meal) => meal[food]).length;
    const amount = known.length ? `<b>${count}</b> / ${goal}` : t("produce.unknown");
    return `<span>${t(`produce.${food}`)} ${amount}</span>`;
  });
  return `<p class="produce">${counts.join("")}</p>`;
}

/* Any day, to look back on and correct */
function dayPage(date) {
  const isToday = date === today();
  const ready = record?.date === date;
  if (!ready) loadDay(date);
  const step = (days) => {
    const next = asDate(date);
    next.setDate(next.getDate() + days);
    return asDay(next);
  };
  const picker = `<div class="days"><a class="button round" href="#day-${step(-1)}" aria-label="${t("day.before")}">${icon("back")}</a><input id="day" type="date" value="${date}" max="${today()}" aria-label="${t("day.choose")}"><a class="button round" ${isToday ? 'aria-disabled="true"' : `href="#day-${step(1)}"`} aria-label="${t("day.after")}">${icon("next")}</a></div>`;
  let content = `<p class="lead">${t("day.loading")}</p>`;
  if (ready && record.failed) {
    content = `<p class="lead">${t("day.failed")}</p><button type="button" id="retry">${t("day.retry")}</button>`;
  } else if (ready) {
    const { meals, totals, targets, complete, missed } = record;
    const state = complete
      ? `<p class="fine">${t("day.complete")} <button type="button" class="text" id="mark-false" data-mark="false">${t("day.notWhole")}</button></p>`
      : `<p class="fine">${missingText(missed)}</p><button type="button" id="mark-true" data-mark="true">${t("day.whole")}</button>`;
    content = `${meals.length ? `<p class="lead">${t("day.eaten", totals.kcal, targets.kcal)}</p>${mealList(meals)}${isToday ? "" : `<div class="row">${state}</div>`}` : `<p class="lead">${t("week.missed")}</p>`}
      <p class="fine">${t("day.add", agentName())}</p>
      <form id="weightForm" novalidate>${stepper("dayWeight", t("day.weight"), record.typed ?? record.weight_kg, "kg", 0.1)}<div class="row"><button class="main">${t("setup.save")}</button>${record.weight_kg ? `<button type="button" class="text" id="removeWeight">${t("edit.delete")}</button>` : ""}</div></form>`;
  }
  return `<section class="wrap narrow block"><h1>${t("day.title")}</h1>${picker}${content}</section>`;
}
const missingText = (missed) =>
  missed.length
    ? t(
        "day.missed",
        missed.map((meal) => t(`meal.${meal}`)),
      )
    : t("day.partial");

/* Changing one meal */
function startEdit(id) {
  const meal = findMeal(id);
  const rounded = (key) => String(Math.round(meal[key] * 10) / 10);
  const value = {
    name: meal.name,
    meal_type: meal.meal_type,
    time: meal.time.replace(" ", "T"),
    items: meal.items.join(t("list.comma")),
    ...Object.fromEntries(Object.keys(MOST).map((key) => [key, rounded(key)])),
    vegetables: meal.vegetables,
    fruit: meal.fruit,
    note: meal.note ?? "",
  };
  edit = { id, before: { ...value }, value };
}
function mealPage(id) {
  if (edit?.id !== id) startEdit(id);
  const { value } = edit;
  const field = (key, name, input) =>
    `<label class="field"><span>${name}</span>${input(`id="f-${key}" data-field="${key}" value="${safe(value[key])}"`)}</label>`;
  const text = (max) => (common) => `<input type="text" maxlength="${max}" ${common}>`;
  const choice = (key, option, name) =>
    `<button type="button" class="pick" id="f-${key}-${option}" data-choose="${key}" data-value="${option}" aria-pressed="${value[key] === option}">${name}</button>`;
  const names = { kcal: "kcal", protein_g: "protein", carb_g: "carb", fat_g: "fat" };
  return `<section class="setup"><div class="bar"><button type="button" class="round" id="leaveMeal" aria-label="${t("setup.back")}">${icon("back")}</button></div>
    <form id="mealForm" novalidate><h1>${t("edit.title")}</h1>${field("name", t("edit.name"), text(100))}
    <div class="picks numbers small">${MEAL_TYPES.map((type) => choice("meal_type", type, t(`meal.${type}`))).join("")}</div>
    ${field("time", t("edit.time"), (common) => `<input type="datetime-local" max="${today() > asDay(new Date()) ? today() : asDay(new Date())}T23:59" ${common}>`)}
    <div class="picks two">${Object.entries(names)
      .map(([key, name]) =>
        field(
          key,
          `${t(`nutrient.${name}`)} (${UNITS[name]})`,
          (common) => `<input type="number" inputmode="decimal" step="any" min="0" ${common}>`,
        ),
      )
      .join("")}</div>
    ${Object.keys(PRODUCE_GOALS)
      .map(
        (food) =>
          `<div class="stepper"><span>${t(`produce.${food}`)}</span><div class="picks two small">${[true, false].map((has) => choice(food, has, t(has ? "produce.yes" : "produce.no"))).join("")}</div></div>`,
      )
      .join("")}
    ${field("items", t("edit.items"), text(600))}${field("note", t("edit.note"), text(300))}
    <p class="problem" id="problem" role="alert"${problem ? "" : " hidden"}>${problem ?? ""}</p><button class="main">${t("setup.save")}</button><button type="button" class="text" id="removeMeal">${t("edit.deleteMeal")}</button></form></section>`;
}
/** A time as the person reads it, with the offset their own time zone had at that moment. */
function withOffset(time) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: account.goal.timezone,
    timeZoneName: "longOffset",
  }).formatToParts(Date.parse(`${time}Z`));
  const offset = parts.find(({ type }) => type === "timeZoneName").value.slice(3);
  return `${time}:00${offset || "+00:00"}`;
}
/** Only what was changed is sent, so nothing else can be overwritten. */
function mealChanges() {
  const { before, value } = edit;
  const changed = Object.keys(value).filter((key) => value[key] !== before[key]);
  const convert = {
    time: () => ["eaten_at", withOffset(value.time)],
    items: () => ["items", splitItems(value.items)],
  };
  return Object.fromEntries(
    changed.map((key) => convert[key]?.() ?? [key, key in MOST ? Number(value[key]) : value[key]]),
  );
}
const splitItems = (text) =>
  text
    .split(/[、,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
function mealProblem({ name, time, items, ...value }) {
  if (!name.trim()) return "problem.name";
  if (!time) return "problem.time";
  const isBad = (key) => {
    const amount = Number(value[key]);
    return value[key].trim() === "" || !(amount >= 0 && amount <= MOST[key]);
  };
  if (Object.keys(MOST).some(isBad)) return "problem.amount";
  const list = splitItems(items);
  return list.length > 20 || list.some((item) => item.length > 60) ? "problem.items" : null;
}
async function submitMeal() {
  const found = mealProblem(edit.value);
  if (found) return showProblem(t(found));
  const { id } = edit;
  const changes = mealChanges();
  if (Object.keys(changes).length) {
    const error = await change(() => call("PATCH", `meals/${id}`, changes), t("setup.saved"));
    if (error) {
      const isFuture = error.message === "eaten_at_in_future";
      return showProblem(t(isFuture ? "problem.future" : "setup.failed"));
    }
  }
  open(mealFrom);
}
async function removeMeal() {
  const { id } = edit;
  const restore = () =>
    changeHere(() => call("PATCH", `meals/${id}`, { restore: true }), t("edit.restored"));
  const error = await change(() => call("DELETE", `meals/${id}`), t("edit.deleted"), restore);
  if (error) return showProblem(t("setup.failed"));
  open(mealFrom);
}
function submitWeight() {
  const kg = record.typed ?? record.weight_kg;
  if (!(kg >= 30 && kg <= 250)) return toast(t("problem.weight"));
  const { date } = record;
  changeHere(() => call("PUT", `weights/${date}`, { weight_kg: kg }), t("setup.saved"));
}

/* Today */
const sumMeals = (meals) =>
  Object.fromEntries(
    Object.keys(UNITS).map((key) => [key, meals.reduce((sum, meal) => sum + byName(meal)[key], 0)]),
  );
function message(title, text, more = "") {
  return `<section class="hero message"><div class="wrap"><h1>${title}</h1><p class="lead">${text}</p>${more}</div></section>`;
}
/** The day's amounts on a curve around the disc, for the look that draws them there. */
function nodes(targets, totals, meals) {
  const amounts = MACROS.map((key) => [t(`nutrient.${key}`), key, totals[key], targets[key], " g"]);
  for (const [food, goal] of Object.entries(PRODUCE_GOALS)) {
    const known = !meals.length || meals.some((meal) => meal[food] !== null);
    const count = known ? meals.filter((meal) => meal[food]).length : null;
    amounts.push([t(`produce.${food}`), food, count, goal, ""]);
  }
  return `<ol class="nodes">${amounts.map(([name, sign, now, goal, unit]) => `<li style="--share:${Math.min((now ?? 0) / goal, 1) * 100}"><i>${icon(sign)}</i><p>${name}<span><b>${now === null ? "–" : whole(now)}</b> / ${goal}${unit}</span></p></li>`).join("")}</ol>`;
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
    text = t("today.noneText", agentName());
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
  const isOrbit = style === "orbit";
  const amounts = isOrbit ? "" : macros(targets, totals) + (meals.length ? produce(meals) : "");
  return `<section class="hero today"><div class="wrap cols"><div class="picture"><div class="dish">${dish(style, Math.min(totals.kcal / targets.kcal, 1))}<p><span>${t(word)}</span><b>${whole(Math.abs(left))}</b><span>kcal</span></p></div>${isOrbit ? nodes(targets, totals, meals) : ""}<p class="eaten">${t("today.eaten", totals.kcal, targets.kcal)}</p></div>
    <div class="words"><p class="date">${dayText(asDate(today()), { month: "long", day: "numeric", weekday: "long" })}</p><h1>${title}</h1><p class="lead">${text}</p>${amounts}${agent().chat ? `<a class="button main" href="${agent().chat}" target="_blank" rel="noopener">${t("today.log")}</a>` : ""}</div></div></section>
    <section class="wrap block">${meals.length ? `<h2>${t("meals.title")}</h2>${mealList(meals)}<p class="fine">${t("meals.edit", agentName())}</p>` : ""}<p><a href="#day-${today()}">${t("day.all")}</a></p></section>`;
}

/* Progress */
function progressPage() {
  const { weights, days } = account.log;
  if (!weights.length) {
    const more = days.some((day) => day.meals)
      ? `<section class="wrap narrow block"><div class="card">${week()}</div></section>`
      : "";
    return message(t("progress.none"), t("progress.noneText", agentName())) + more;
  }
  const { goal } = account;
  const recent = weights.filter(({ date }) => daysBetween(date, today()) < 7);
  const now = recent.length ? mean(recent.map((row) => row.weight_kg)) : account.weight_kg;
  const distance = goal.goal_weight_kg - goal.start_weight_kg;
  const share = Math.abs(distance) < 0.1 ? 1 : (now - goal.start_weight_kg) / distance;
  const { title, text, choice = "" } = headline(now, distance);
  return `<section class="hero"><div class="wrap narrow"><h1>${title}</h1><p class="lead">${text}</p>${choice}${path(now.toFixed(1), share, goal.goal_weight_kg, goal.goal_date)}</div></section>
    <section class="wrap block cols even"><div class="card">${week()}</div><div class="card"><h2>${t("weight.title")}</h2>${weightChart(weights)}<p><a href="#day-${today()}">${t("day.editWeight")}</a></p></div></section>`;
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
  const isPartial = (day) => day.meals > 0 && !day.complete && day.date !== today();
  const amount = (i) => (days[i].meals ? show(values[i], UNITS[key]) : t("week.missed"));
  const bars = days
    .map(({ date }, i) => {
      const label = `${dayText(asDate(date), { month: "numeric", day: "numeric" })} ${amount(i)}`;
      return `<button type="button" id="day-${i}" data-day="${i}"${isPartial(days[i]) ? ' class="partial"' : ""} aria-pressed="${i === view.day}" aria-label="${label}"><span><i style="height:${height(values[i])}%"></i></span>${dayText(asDate(date), { weekday: t("weekday") })}</button>`;
    })
    .join("");
  const chosen = asDate(days[view.day].date);
  const day = dayText(chosen, { month: "numeric", day: "numeric", weekday: "short" });
  return `<h2>${t("week.title", days.filter(({ meals }) => meals).length)}</h2><div class="tabs" role="group" aria-label="${t("week.choose")}">${["kcal", "protein"].map((name) => `<button type="button" id="week-${name}" data-nutrient="${name}" aria-pressed="${name === key}">${t(`nutrient.${name}`)}</button>`).join("")}</div>
    <div class="week">${bars}<div class="target" style="--at:${height(target)}"><span>${t("week.target")} ${whole(target)}</span></div></div>
    <p class="note" role="status">${t("week.note", day, amount(view.day))}${isPartial(days[view.day]) ? `<br>${missingText(days[view.day].missed)}` : ""}</p>${key === "protein" ? `<p class="fine">${proteinText(days)}</p>` : ""}${days.some(isPartial) ? `<p class="fine">${t("week.partial")}</p>` : ""}<p><a href="#day-${days[view.day].date}">${t("day.open")}</a></p>`;
}
/** Only whole days say how protein was spread. */
function proteinText(days) {
  const whole = days.filter((day) => day.complete);
  if (!whole.length) return t("meals.portion", portion());
  return t("week.protein", mean(whole.map((day) => day.protein_meals)), portion());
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

/* Me: a short list first, with the answers behind it */
function mePage(group) {
  const { profile, goal, targets, weight_kg } = account;
  const age = profile && Number(today().slice(0, 4)) - profile.birth_year;
  const unset = t("me.unset");
  const usual = account.usual_meals?.map((meal) => t(`meal.${meal}`)).join(t("list.comma"));
  const height = profile ? `${profile.height_cm} cm・` : "";
  const values = {
    body: `${height}${weight_kg} kg`,
    about: profile ? `${t("me.age", age)}・${t(`about.${profile.sex}`)}` : unset,
    activity: profile ? t(`activity.${profile.activity}`) : unset,
    workouts: profile ? t("me.perWeek", profile.sessions) : unset,
    goal: `${goal.goal_weight_kg} kg・${t("progress.when", asDate(goal.goal_date))}`,
    plan: show(targets.kcal, "kcal"),
    meals: usual === "" ? t("me.varies") : (usual ?? unset),
  };
  if (group) {
    const rows = GROUPS[group].map(
      (screen) =>
        `<li><a href="#${screen}"><span>${t(`me.${screen}`)}</span><b>${values[screen]}</b>${icon("next")}</a></li>`,
    );
    return `<section class="wrap narrow block"><a class="button round" href="#me" aria-label="${t("setup.back")}">${icon("back")}</a><h1>${t(`group.${group}`)}</h1><ul class="list rows">${rows.join("")}</ul></section>`;
  }
  const groups = [
    ["me-body", "me", t("group.body"), values.body],
    ["me-goal", "today", t("group.goal"), `${goal.goal_weight_kg} kg・${values.plan}`],
    [`day-${today()}`, "week", t("day.title"), t("me.records")],
    ["connect", "chat", t("me.agent"), agent().name ?? t("agent.other")],
    ["look", "look", t("me.look"), t(`style.${style}`)],
  ];
  if (account.role === "owner")
    groups.push(["friends", "friends", t("friends.title"), t("friends.make")]);
  return `<section class="wrap narrow block"><h1>${t("me.title")}</h1><ul class="list rows groups">${groups.map(([screen, sign, name, value]) => `<li><a href="#${screen}">${icon(sign)}<span><b>${name}</b><small>${value}</small></span>${icon("next")}</a></li>`).join("")}</ul>
    <form class="row" method="post" action="/logout"><button class="text">${t("me.signOut")}</button></form></section>`;
}

/* Friends: one link each. Who came in is never shown, only how many. */
function friendsPage() {
  if (!invites) loadInvites();
  const ready = invites && !invites.failed;
  const day = (moment) => dayText(new Date(moment), { month: "long", day: "numeric" });
  const fresh = newInvite
    ? `<div class="invite"><p>${t("friends.ready")}</p><code>${newInvite.link}</code><div><button type="button" class="main" id="${navigator.share ? "shareInvite" : "copyInvite"}">${t(navigator.share ? "friends.share" : "connect.copy")}</button>${navigator.share ? `<button type="button" id="copyInvite">${t("connect.copy")}</button>` : ""}</div></div>`
    : "";
  const waiting = (ready ? invites.waiting : []).map(
    ({ id, created_at, expires_at }) =>
      `<li><p><span><b>${t("friends.made", day(created_at))}</b><small>${t("friends.until", day(expires_at))}</small></span><button type="button" class="text" id="cancel-${id}" data-cancel="${id}">${t("friends.cancel")}</button></p></li>`,
  );
  return `<section class="wrap narrow block friends"><a class="button round" href="#me" aria-label="${t("setup.back")}">${icon("back")}</a><h1>${t("friends.title")}</h1><p class="lead">${t("friends.lead")}</p>${fresh}
    <button type="button" class="${newInvite ? "" : "main"}" id="invite">${t(newInvite ? "friends.another" : "friends.make")}</button>
    ${waiting.length ? `<h2>${t("friends.waiting")}</h2><ul class="list">${waiting.join("")}</ul>` : ""}
    ${invites?.failed ? `<p class="fine">${t("day.failed")}</p>` : ""}${ready && invites.joined ? `<p class="fine">${t("friends.joined", invites.joined)}</p>` : ""}</section>`;
}

const welcome = () =>
  `<section class="hero welcome"><div class="wrap cols"><div class="words"><h1>${t("welcome.title")}</h1><p class="lead">${t("welcome.lead")}</p><a class="button google" href="/login">${googleMark}${t("welcome.google")}</a><p class="fine">${t("welcome.privacy")}<br>${t("welcome.invite")}</p></div>${chat()}</div></section>`;

/* Drawing the page */
function draw() {
  const screen = place();
  // The address names the question on screen, so that answering it does not move the page on.
  if (account) history.replaceState(null, "", `#${screen}`);
  const [page, detail] = screen.split(/-(.*)/);
  const isPage = PAGES.includes(page) || page === "day" || page === "friends";
  if (page !== "meal") edit = null;
  if (page !== "connect") newCode = null;
  if (page !== "friends") {
    invites = null;
    newInvite = null;
  }
  if (isPage) {
    // Anything that was not saved is forgotten.
    draft = newDraft();
    settingUp = false;
    cameFrom = homeOf("plan");
  }
  loadFonts();
  document.documentElement.lang = language === "zh" ? "zh-Hant-TW" : "en";
  document.documentElement.dataset.style = style;
  // These look like the "me" page: a plain list.
  const kind = page === "day" || page === "friends" ? "me" : page;
  document.body.dataset.screen = isPage || screen === "welcome" ? kind : "setup";
  $("header").innerHTML =
    `<a class="brand" href="#${account && hasPlan() ? "today" : ""}">snapeat</a>${isPage ? `<nav aria-label="${t("nav.label")}">${PAGES.map((name) => `<a id="nav-${name}" href="#${name}"${name === (page === "friends" ? "me" : page) ? ' aria-current="page"' : ""}>${icon(name)}${t(`nav.${name}`)}</a>`).join("")}</nav>` : ""}<button type="button" class="text" id="language" lang="${language === "zh" ? "en" : "zh-Hant-TW"}">${language === "zh" ? "English" : "中文"}</button>`;
  const pages = {
    welcome,
    today: todayPage,
    progress: progressPage,
    insights,
    me: mePage,
    day: dayPage,
    meal: mealPage,
    friends: friendsPage,
  };
  $("app").innerHTML = pages[page]?.(detail) ?? setup(screen);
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
  if (key === "dayWeight") {
    record.typed = value;
    return;
  }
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
  if (screen === "meals") {
    const choice = { usual_meals: draft.meals, ask_missed: draft.ask };
    const error = await change(() => call("PATCH", "me", choice), t("setup.saved"));
    if (error) return showProblem(t("setup.failed"));
  }
  if (settingUp) return open(SETUP[SETUP.indexOf(screen) + 1] ?? "today");
  if (!QUESTIONS.includes(screen)) return open(homeOf(screen));
  // Changing one answer leads to the new plan. Without a profile, every question comes first.
  if (account.profile) cameFrom = screen;
  open(account.profile ? "plan" : SETUP[SETUP.indexOf(screen) + 1]);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t("connect.copied"));
  } catch {
    toast(t("connect.copyFailed"));
  }
}
async function setCode(method, done) {
  if (saving) return;
  saving = true;
  try {
    const { code = null, code_since } = await call(method, "codes");
    newCode = code;
    account.code_since = code_since;
    if (done) toast(done);
  } catch {
    toast(t("setup.failed"));
  } finally {
    saving = false;
  }
  refresh();
}
async function cancelInvite(id) {
  try {
    await call("DELETE", `invites/${id}`);
    if (newInvite?.id === id) newInvite = null;
    toast(t("friends.cancelled"));
    await loadInvites();
  } catch {
    toast(t("setup.failed"));
  }
  refresh();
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
    if (settingUp || (!account.profile && !["look", "body", "meals", "connect"].includes(screen)))
      return open(SETUP[SETUP.indexOf(screen) - 1]);
    open(screen === "plan" ? cameFrom : homeOf(screen));
  },
  leaveMeal: () => open(mealFrom),
  removeMeal,
  removeWeight() {
    const { date, weight_kg } = record;
    const restore = () =>
      changeHere(() => call("PUT", `weights/${date}`, { weight_kg }), t("edit.restored"));
    changeHere(() => call("DELETE", `weights/${date}`), t("edit.deleted"), restore);
  },
  retry() {
    record = null;
    analysis = null;
    refresh();
  },
  reset() {
    draft.custom = {};
    refresh();
  },
  restore() {
    draft.custom = savedTargets();
    refresh();
  },
  copy: () => copyText(ADDRESS),
  copyMessage: () => copyText(t("agent.museMessage", ADDRESS)),
  copyCode: () => copyText(newCode),
  makeCode: () => setCode("POST"),
  endCode: () => setCode("DELETE", t("code.ended")),
  copyInvite: () => copyText(newInvite.link),
  async shareInvite() {
    try {
      await navigator.share({ text: `${t("friends.message")}\n${newInvite.link}` });
    } catch (error) {
      if (error.name !== "AbortError") copyText(newInvite.link); // not merely closed
    }
  },
  async invite(button) {
    button.disabled = true;
    try {
      newInvite = await call("POST", "invites");
      invites = await call("GET", "invites");
    } catch (error) {
      toast(t(error.message === "too_many_invites" ? "friends.tooMany" : "setup.failed"));
    }
    refresh();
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
  const { habit, ask, choose, mark, range, trend, agent: chosen, cancel } = button.dataset;
  if (actions[button.id]) actions[button.id](button);
  else if (styleName) {
    style = styleName;
    savePreferences({ look: style });
    refresh();
  } else if (cancel) {
    cancelInvite(cancel);
  } else if (chosen) {
    savePreferences({ agent: chosen });
    refresh();
  } else if (add) {
    const now = Number($(key).value);
    const next = now
      ? Math.max(0, Math.round((now + Number(add)) * 10) / 10)
      : (START[key] ?? account.weight_kg);
    setValue(key, next ?? Math.max(0, Number(add)));
    refresh();
  } else if (picked) {
    if (picked === "months") setValue("goalDate", inMonths(Number(value)));
    else setValue(picked, picked === "sessions" ? Number(value) : value);
    refresh();
  } else if (habit) {
    const has = draft.meals.includes(habit);
    draft.meals = MAIN_MEALS.filter((name) => (name === habit ? !has : draft.meals.includes(name)));
    refresh();
  } else if (ask) {
    draft.ask = ask === "true";
    refresh();
  } else if (choose) {
    problem = null;
    edit.value[choose] = choose === "meal_type" ? value : value === "true";
    refresh();
  } else if (mark) {
    const { date } = record;
    changeHere(() => call("PUT", `days/${date}`, { complete: mark === "true" }), t("setup.saved"));
  } else if (day) {
    view.day = Number(day);
    refresh();
  } else if (nutrient) {
    view.nutrient = nutrient;
    refresh();
  } else if (range) {
    view.range = Number(range);
    view.point = null;
    refresh();
  } else if (trend) {
    view.trend = trend;
    refresh();
  }
});
document.addEventListener("input", ({ target }) => {
  if (target.id === "point") {
    view.point = Number(target.value);
    choosePoint(target);
  }
  if (target.dataset.field) {
    problem = null;
    edit.value[target.dataset.field] = target.value;
    $("problem").hidden = true;
  }
  if (!target.dataset.key) return;
  setValue(target.dataset.key, Number(target.value));
  if ($("problem")) $("problem").hidden = true;
  if ($("pace")) $("pace").textContent = pace();
  if ($("balance")) $("balance").textContent = balance();
});
document.addEventListener("change", ({ target }) => {
  if (target.id === "day" && target.value) open(`day-${target.value}`);
  if (target.id !== "goalDate") return;
  setValue("goalDate", target.value);
  refresh();
});
document.addEventListener("submit", (event) => {
  const forms = { form: submit, mealForm: submitMeal, weightForm: submitWeight };
  if (!forms[event.target.id]) return;
  event.preventDefault();
  forms[event.target.id]();
});
document.addEventListener(
  "toggle",
  ({ target }) => {
    if (target.id === "adjust") view.adjusting = target.open;
  },
  true,
);
addEventListener("hashchange", ({ oldURL }) => {
  const from = new URL(oldURL).hash.slice(1);
  if (from && place().startsWith("meal-") && !from.startsWith("meal-")) mealFrom = from;
  // Meals may have been logged elsewhere since the day was last read.
  if (place().startsWith("day-") && !from.startsWith("meal-")) record = null;
  if (place() === "insights" && analysis) loadInsights();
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
