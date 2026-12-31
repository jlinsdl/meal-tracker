import { dish, googleMark, icon, lunchBox } from "./art.js";
import { bodyProblem, goalProblem, kcalFromNutrients, paceIsFast, suggest } from "./plan.js";
import { TEXT } from "./text.js";

const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const UNITS = { kcal: "kcal", protein: "g", carb: "g", fat: "g" };
const MACROS = ["protein", "carb", "fat"];
const STYLES = ["porcelain", "citrus", "dusk"];
const SETUP = ["look", "body", "about", "activity", "workouts", "goal", "plan", "connect"];
const PAGES = ["today", "progress", "me"];
const ADDRESS = "https://meal-tracker.example/mcp";
const MONTHS = [3, 6, 12];
const EXTRA_KCAL = 150;

const whole = (value) => Math.round(value).toLocaleString("en-US");
const show = (value, unit) => `${whole(value)} ${unit}`;
const dayText = (date, options) => new Intl.DateTimeFormat(t("locale"), options).format(date);
const noon = (offset = 0) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return date;
};
// Meal names come from the user's agent, so they are never used as markup.
const safe = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* Sample person and records. The real page loads these from the service. */
const SAMPLE = {
  meals: [
    {
      time: "08:10",
      type: { zh: "早餐", en: "Breakfast" },
      name: { zh: "鮪魚蛋餅、無糖豆漿", en: "Tuna egg crepe, soy milk" },
      kcal: 430,
      protein: 25,
      fat: 17,
      carb: 43,
    },
    {
      time: "12:35",
      type: { zh: "午餐", en: "Lunch" },
      name: { zh: "雞腿便當，飯半碗", en: "Chicken leg lunch box" },
      kcal: 640,
      protein: 31,
      fat: 28,
      carb: 66,
    },
  ],
  over: {
    time: "15:20",
    type: { zh: "點心", en: "Snack" },
    name: { zh: "炸雞排、珍珠奶茶", en: "Fried chicken, bubble tea" },
    kcal: 1180,
    protein: 42,
    fat: 44,
    carb: 148,
  },
  // The six days before today, as shares of the target. One day has no records.
  week: { kcal: [0.92, 1.01, 0, 0.96, 1.04, 0.88], protein: [0.88, 1.03, 0, 0.96, 1.07, 0.84] },
  // Three weigh-ins a week for four weeks, as kg moved toward the goal.
  moved: [0, -0.2, 0.2, 0.1, 0.3, 0.2, 0.2, 0.5, 0.4, 0.4, 0.6, 0.5],
  stuck: [0, -0.1, 0.1, 0.2, 0.1, 0.2, 0.1, 0.2, 0.1, 0.2, 0.1, 0.2],
};
const fresh = () => ({
  onboarded: false,
  body: { height: 165, weight: 58, birth: 1997, sex: "female", activity: "sitting", sessions: 3 },
  goal: { weight: 62, months: 6 },
  custom: {},
  week: "kcal",
  day: 6,
  adjusting: false,
});
let state = fresh();

/* Language and style are remembered on this device */
const SAVED = { language: "meal-tracker-language", style: "meal-tracker-style" };
function remembered(name) {
  try {
    return localStorage.getItem(SAVED[name]);
  } catch {
    return null; // Storage can be blocked. The defaults are used instead.
  }
}
function remember(name, value) {
  try {
    localStorage.setItem(SAVED[name], value);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is closed.
  }
}
let language = remembered("language");
if (!(language in TEXT)) language = navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
let style = remembered("style");
if (!STYLES.includes(style)) style = "porcelain";
function t(key, ...values) {
  const text = TEXT[language][key];
  return typeof text === "function" ? text(...values) : text;
}

function goalDate() {
  const date = noon();
  const day = date.getDate();
  date.setMonth(date.getMonth() + state.goal.months);
  if (date.getDate() !== day) date.setDate(0); // 31 December plus 6 months is 30 June
  return date;
}
function plan() {
  const { body, goal, custom } = state;
  const age = new Date().getFullYear() - body.birth;
  const days = Math.round((goalDate() - noon()) / DAY);
  const result = suggest({ ...body, age }, goal, days);
  return {
    ...result,
    age,
    days,
    suggested: result.targets,
    targets: { ...result.targets, ...custom },
  };
}

/* Where we are: #body … #connect, #today, #progress, #me. A suffix such as #today-empty shows another case. */
const place = () => {
  const [screen, demo] = location.hash.slice(1).split("-");
  return SETUP.includes(screen) || PAGES.includes(screen)
    ? { screen, demo }
    : { screen: "welcome" };
};
function open(screen) {
  if (location.hash === `#${screen}`) render();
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
  <label><input id="${key}" type="number" inputmode="decimal" step="any" aria-labelledby="n-${key}" value="${value || ""}" data-key="${key}"><i>${unit}</i></label>
  <button type="button" id="more-${key}" data-key="${key}" data-add="${step}" aria-label="${t("setup.more", name)}">+</button></div></div>`;
const pick = (key, value, content) =>
  `<button type="button" class="pick" id="${key}-${value}" data-pick="${key}" data-value="${value}" aria-pressed="${String(state.body[key] ?? state.goal[key]) === String(value)}">${content}</button>`;
const chat =
  () => `<div class="chat" role="img" aria-label="${t("chat.label")}"><div class="photo">${lunchBox}</div>
  <div class="reply"><b>${t("chat.logged")}</b><p>${t("chat.meal")}</p><p>${t("chat.macros")}</p><p>${t("chat.left")}</p></div></div>`;
const macros = (targets, totals) =>
  `<dl class="macros">${MACROS.map((key) => {
    const share = totals ? Math.min(totals[key] / targets[key], 1) * 100 : 100;
    const amount = totals
      ? `${totals[key]}<small> / ${targets[key]} g</small>`
      : `${targets[key]}<small> g</small>`;
    return `<div style="--share:${share}"><i></i><dt>${t(`nutrient.${key}`)}</dt><dd>${amount}</dd></div>`;
  }).join("")}</dl>`;
function path(now, share) {
  const { body, goal } = state;
  return `<div class="path" style="--share:${Math.max(0, Math.min(share, 1)) * 100}"><div><i></i></div><p><b>${now} kg</b><span>${t(now === body.weight ? "plan.now" : "weight.last")}</span></p><p><b>${goal.weight} kg</b><span>${t("progress.when", goalDate())}</span></p></div>`;
}

/* Setup: one question at a time. The same screens edit an answer later. */
const questions = {
  look: () =>
    `<h1>${t("look.title")}</h1><p class="lead">${t("look.lead")}</p><div class="picks looks">${STYLES.map((name) => `<button type="button" class="pick" id="style-${name}" data-style-name="${name}" aria-pressed="${name === style}"><span class="look ${name}">${dish(name, 0.62)}</span><b>${t(`style.${name}`)}</b></button>`).join("")}</div>`,
  body: () =>
    `<h1>${t("body.title")}</h1>${stepper("height", t("body.height"), state.body.height, "cm", 1)}${stepper("weight", t("body.weight"), state.body.weight, "kg", 0.5)}`,
  about: () =>
    `<h1>${t("about.title")}</h1>${stepper("birth", t("about.birth"), state.body.birth, "", 1)}<div class="stepper"><span>${t("about.sex")}</span><div class="picks two">${["female", "male"].map((v) => pick("sex", v, t(`about.${v}`))).join("")}</div></div>`,
  activity: () =>
    `<h1>${t("activity.title")}</h1><div class="picks">${["sitting", "moving", "physical"].map((v) => pick("activity", v, `${icon(v)}<span><b>${t(`activity.${v}`)}</b>${t(`activity.${v}Text`)}</span>`)).join("")}</div>`,
  workouts: () =>
    `<h1>${t("workouts.title")}</h1><p class="lead">${t("workouts.lead")}</p><div class="picks numbers">${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => pick("sessions", n, n)).join("")}</div>`,
  goal: () =>
    `<h1>${t("goal.title")}</h1>${stepper("goalWeight", t("goal.weight"), state.goal.weight, "kg", 0.5)}<div class="stepper"><span>${t("goal.when")}</span><div class="picks three">${MONTHS.map((n) => pick("months", n, t("goal.months", n))).join("")}</div></div><p class="hint" id="pace">${pace()}</p>`,
  plan: () => {
    const { targets } = plan();
    return `<h1>${t("plan.title")}</h1><div class="summary"><p class="total"><span>${t("plan.perDay")}</span><b>${whole(targets.kcal)}</b><span>kcal</span></p>${macros(targets)}</div>
      ${path(state.body.weight, 0)}
      <details ${state.adjusting ? "open" : ""} id="adjust"><summary>${t("plan.adjust")}</summary>${Object.keys(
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
  const { perWeek } = plan();
  if (Math.abs(state.goal.weight - state.body.weight) < 0.1) return t("goal.hold");
  return t(paceIsFast(perWeek, state.body.weight) ? "goal.fast" : "goal.pace", perWeek);
}
function balance() {
  const { targets } = plan();
  const sum = kcalFromNutrients(targets);
  return Math.abs(sum - targets.kcal) > 100 ? t("plan.balance", sum) : "";
}
// Which problems belong to which question.
function findProblem(screen) {
  const { suggested, targets, resting, days } = plan();
  const asked = {
    body: ["height", "weight"],
    about: ["birth", "age", "sex"],
    activity: ["activity"],
  };
  if (asked[screen]) {
    const found = bodyProblem(state.body, new Date().getFullYear());
    return asked[screen].includes(found?.code) ? found : null;
  }
  if (screen === "goal") return goalProblem(state.body, state.goal, days, resting, suggested);
  if (screen === "plan") return goalProblem(state.body, state.goal, days, resting, targets);
  return null;
}
function setup(screen) {
  const step = SETUP.indexOf(screen) + 1;
  const editing = state.onboarded;
  const next = editing ? "setup.save" : screen === "connect" ? "connect.finish" : "setup.next";
  return `<section class="setup"><div class="bar"><button type="button" class="round" id="back" aria-label="${t("setup.back")}">${icon("back")}</button>${editing ? "" : `<div class="progress" role="img" aria-label="${t("setup.progress", step, SETUP.length)}"><i style="width:${(step / SETUP.length) * 100}%"></i></div>`}</div>
    <form id="form" novalidate>${questions[screen]()}<p class="problem" id="problem" role="alert" hidden></p><button class="main" id="next">${t(next)}</button></form></section>`;
}

/* Today */
const sumMeals = (meals) =>
  Object.fromEntries(
    Object.keys(UNITS).map((key) => [key, meals.reduce((sum, meal) => sum + meal[key], 0)]),
  );
const todaysMeals = (demo) =>
  demo === "empty" ? [] : demo === "over" ? [...SAMPLE.meals, SAMPLE.over] : SAMPLE.meals;
function message(title, text, more = "") {
  return `<section class="hero message"><div class="wrap"><h1>${title}</h1><p class="lead">${text}</p>${more}</div></section>`;
}
function today(demo) {
  if (demo === "loading") return message(t("today.loading"), t("today.loadingText"));
  if (demo === "error")
    return message(
      t("today.error"),
      t("today.errorText"),
      `<button type="button" class="main" data-go="today">${t("today.retry")}</button>`,
    );
  const { targets } = plan();
  const meals = todaysMeals(demo);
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
      (m) =>
        `<li><details><summary><time>${m.time}</time><span><b>${safe(m.name[language])}</b><small>${m.type[language]}</small></span><strong>${whole(m.kcal)}<small> kcal</small></strong></summary><p>${MACROS.map((key) => `<span>${t(`nutrient.${key}`)} <b>${m[key]} g</b></span>`).join("")}</p></details></li>`,
    )
    .join("");
  return `<section class="hero"><div class="wrap cols"><div class="picture"><div class="dish">${dish(style, Math.min(totals.kcal / targets.kcal, 1))}<p><span>${t(word)}</span><b>${whole(Math.abs(left))}</b><span>kcal</span></p></div><p class="eaten">${t("today.eaten", totals.kcal, targets.kcal)}</p></div>
    <div class="words"><p class="date">${dayText(noon(), { month: "long", day: "numeric", weekday: "long" })}</p><h1>${title}</h1><p class="lead">${text}</p>${macros(targets, totals)}<a class="button main" href="https://claude.ai/new" target="_blank" rel="noopener">${t("today.log")}</a></div></div></section>
    ${list ? `<section class="wrap block"><h2>${t("meals.title")}</h2><ul class="list">${list}</ul><p class="fine">${t("meals.edit")}</p></section>` : ""}`;
}

/* Progress */
function progress(demo) {
  if (demo === "empty") return message(t("progress.none"), t("progress.noneText"));
  const { body, goal } = state;
  const direction = Math.sign(goal.weight - body.weight);
  const moved = demo === "adjust" ? SAMPLE.stuck : SAMPLE.moved;
  const weights = moved.map(
    (kg, i) => body.weight + (direction ? kg * direction : (i % 3) * 0.1 - 0.1),
  );
  const averages = [0, 3, 6, 9].map((i) => (weights[i] + weights[i + 1] + weights[i + 2]) / 3);
  const perWeek = (averages[3] - averages[0]) / 3;
  const now = averages[3];
  let title = t("progress.holding");
  let text = t("progress.holdingText");
  let choice = "";
  if (direction && demo === "adjust") {
    title = t("progress.stuck", direction > 0);
    text = t("progress.stuckText", direction > 0);
    choice = `<div class="row"><button type="button" class="main" id="accept" data-kcal="${direction * EXTRA_KCAL}">${t("progress.accept")}</button><button type="button" id="keep">${t("progress.keep")}</button></div>`;
  } else if (direction && Math.abs(goal.weight - now) > 0.1) {
    const arrival = noon(Math.max(0, ((goal.weight - now) / perWeek) * 7));
    title = t("progress.title", t("progress.when", arrival), goal.weight);
    text = t("progress.near", perWeek);
  }
  const share = direction ? (now - body.weight) / (goal.weight - body.weight) : 1;
  return `<section class="hero"><div class="wrap narrow"><h1>${title}</h1><p class="lead">${text}</p>${choice}${path(now.toFixed(1), share)}</div></section>
    <section class="wrap block cols even"><div class="card">${week(demo)}</div><div class="card"><h2>${t("weight.title")}</h2>${weightChart(weights, averages)}</div></section>`;
}
function week(demo) {
  const { targets } = plan();
  const key = state.week;
  const values = [
    ...SAMPLE.week[key].map((share) => share * targets[key]),
    sumMeals(todaysMeals(demo))[key],
  ];
  const top = Math.max(...values, targets[key]) * 1.12;
  const height = (value) => (value / top) * 100;
  const bars = values
    .map((value, i) => {
      const date = noon(i - 6);
      const label = `${dayText(date, { month: "numeric", day: "numeric" })} ${value ? show(value, UNITS[key]) : t("week.missed")}`;
      return `<button type="button" id="day-${i}" data-day="${i}" aria-pressed="${i === state.day}" aria-label="${label}"><span><i style="height:${height(value)}%"></i></span>${dayText(date, { weekday: t("weekday") })}</button>`;
    })
    .join("");
  const chosen = values[state.day];
  const day = dayText(noon(state.day - 6), { month: "numeric", day: "numeric", weekday: "short" });
  return `<h2>${t("week.title", values.filter(Boolean).length)}</h2><div class="tabs" role="group" aria-label="${t("week.choose")}">${["kcal", "protein"].map((k) => `<button type="button" id="week-${k}" data-week="${k}" aria-pressed="${k === key}">${t(`nutrient.${k}`)}</button>`).join("")}</div>
    <div class="week">${bars}<div class="target" style="--at:${height(targets[key])}"><span>${t("week.target")} ${whole(targets[key])}</span></div></div>
    <p class="note" role="status">${chosen ? t("week.note", day, chosen, UNITS[key]) : `${day}　${t("week.missed")}`}</p>`;
}
function weightChart(weights, averages) {
  const low = Math.min(...weights) - 0.15;
  const high = Math.max(...weights) + 0.35;
  const x = (i) => 16 + (i / 11) * 368;
  const y = (kg) => 14 + ((high - kg) / (high - low)) * 172;
  const line = averages.map((kg, i) => `${x(i * 3 + 1)} ${y(kg)}`);
  const end = (kg, i, anchor) =>
    `<text x="${x(i)}" y="${y(kg) - 22}" text-anchor="${anchor}">${kg.toFixed(1)}</text>`;
  return `<svg class="weight" viewBox="0 0 400 220" role="img" aria-label="${t("weight.trend")}"><path class="area" d="M${line.join("L")}L${x(10)} 190L${x(1)} 190Z"/>${weights.map((kg, i) => `<circle cx="${x(i)}" cy="${y(kg)}" r="4"/>`).join("")}<path class="line" d="M${line.join("L")}"/>${end(averages[0], 1, "middle")}${end(averages[3], 10, "middle")}<text class="when" x="16" y="214">${t("weight.first")}</text><text class="when" x="384" y="214" text-anchor="end">${t("weight.last")}</text></svg>`;
}

/* Me */
function me() {
  const { body, goal } = state;
  const { age, targets } = plan();
  const rows = [
    ["look", t("me.look"), t(`style.${style}`)],
    ["body", t("me.body"), `${body.height} cm・${body.weight} kg`],
    ["about", t("me.about"), `${t("me.age", age)}・${t(`about.${body.sex}`)}`],
    ["activity", t("me.activity"), t(`activity.${body.activity}`)],
    ["workouts", t("me.workouts"), t("me.perWeek", body.sessions)],
    ["goal", t("me.goal"), `${goal.weight} kg・${t("progress.when", goalDate())}`],
    ["plan", t("me.plan"), show(targets.kcal, "kcal")],
    ["connect", "Claude", t("me.connected")],
  ];
  return `<section class="wrap narrow block"><h1>${t("me.title")}</h1><ul class="list rows">${rows.map(([screen, name, value]) => `<li><a href="#${screen}"><span>${name}</span><b>${value}</b>${icon("next")}</a></li>`).join("")}</ul>
    <div class="row"><button type="button" class="text" data-soon>${t("me.export")}</button><button type="button" class="text" id="sign-out">${t("me.signOut")}</button><button type="button" class="text" data-soon>${t("me.delete")}</button></div></section>`;
}

const welcome = () =>
  `<section class="hero welcome"><div class="wrap cols"><div class="words"><h1>${t("welcome.title")}</h1><p class="lead">${t("welcome.lead")}</p><button type="button" class="google" id="google">${googleMark}${t("welcome.google")}</button><p class="fine">${t("welcome.privacy")}<br>${t("welcome.invite")}</p></div>${chat()}</div></section>`;

/* Drawing the page */
function render() {
  const { screen, demo } = place();
  const isPage = PAGES.includes(screen);
  if (isPage) state.onboarded = true;
  document.documentElement.lang = language === "zh" ? "zh-Hant-TW" : "en";
  document.documentElement.dataset.style = style;
  document.body.dataset.screen = isPage || screen === "welcome" ? screen : "setup";
  $("header").innerHTML =
    `<a class="brand" href="#${state.onboarded ? "today" : "welcome"}">Meal Tracker</a>${isPage ? `<nav aria-label="${t("nav.label")}">${PAGES.map((name) => `<a id="nav-${name}" href="#${name}"${name === screen ? ' aria-current="page"' : ""}>${icon(name)}${t(`nav.${name}`)}</a>`).join("")}</nav>` : ""}<button type="button" class="text" id="language" lang="${language === "zh" ? "en" : "zh-Hant-TW"}">${language === "zh" ? "English" : "中文"}</button>`;
  $("app").innerHTML = SETUP.includes(screen)
    ? setup(screen)
    : { welcome, today, progress, me }[screen](demo);
}
// Redraw in place: keep the focus and skip the entrance animations.
function refresh() {
  const id = document.activeElement?.id;
  document.body.classList.add("still");
  render();
  if (id) $(id)?.focus({ preventScroll: true });
}

/* Actions */
function setValue(key, value) {
  if (key in UNITS) state.custom[key] = value;
  else if (key === "goalWeight") state.goal.weight = value;
  else {
    state.body[key] = value;
    state.custom = {};
  }
  if (key === "goalWeight") state.custom = {};
}
function submit() {
  const { screen } = place();
  const found = findProblem(screen);
  $("problem").hidden = !found;
  if (found) {
    $("problem").textContent = t(`problem.${found.code}`, found);
    return;
  }
  if (state.onboarded) {
    toast(t("setup.saved"));
    open("me");
  } else open(SETUP[SETUP.indexOf(screen) + 1] ?? "today");
}
const actions = {
  google: () => open(SETUP[0]),
  language() {
    language = language === "zh" ? "en" : "zh";
    remember("language", language);
    refresh();
  },
  back() {
    const { screen } = place();
    open(state.onboarded ? "me" : (SETUP[SETUP.indexOf(screen) - 1] ?? "welcome"));
  },
  reset() {
    state.custom = {};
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
  accept(button) {
    state.custom.kcal = plan().targets.kcal + Number(button.dataset.kcal);
    toast(t("progress.accepted"));
    open("today");
  },
  keep: () => open("progress"),
  "sign-out"() {
    state = fresh();
    open("welcome");
  },
};
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { add, key, pick: picked, value, day, week: item, go, styleName } = button.dataset;
  if (actions[button.id]) actions[button.id](button);
  else if (styleName) {
    style = styleName;
    remember("style", style);
    refresh();
  } else if (add) {
    setValue(key, Math.max(0, Math.round((Number($(key).value) + Number(add)) * 10) / 10));
    refresh();
  } else if (picked) {
    if (picked === "months") {
      state.goal.months = Number(value);
      state.custom = {};
    } else setValue(picked, picked === "sessions" ? Number(value) : value);
    refresh();
  } else if (day) {
    state.day = Number(day);
    refresh();
  } else if (item) {
    state.week = item;
    refresh();
  } else if (go) open(go);
  else if ("soon" in button.dataset) toast(t("me.soon"));
});
document.addEventListener("input", ({ target }) => {
  if (!target.dataset.key) return;
  setValue(target.dataset.key, Number(target.value));
  $("problem").hidden = true;
  if ($("pace")) $("pace").textContent = pace();
  if ($("balance")) $("balance").textContent = balance();
});
document.addEventListener("submit", (event) => {
  event.preventDefault();
  submit();
});
document.addEventListener(
  "toggle",
  ({ target }) => {
    if (target.id === "adjust") state.adjusting = target.open;
  },
  true,
);
addEventListener("hashchange", () => {
  document.body.classList.remove("still");
  render();
  scrollTo(0, 0);
});

function start(saved) {
  if (saved?.state?.body) state = { ...fresh(), ...saved.state };
  if (saved?.language in TEXT) language = saved.language;
  if (STYLES.includes(saved?.style)) style = saved.style;
  render();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ state, language, style }));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
