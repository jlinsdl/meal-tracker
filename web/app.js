import { bodyProblem, goalProblem, kcalFromNutrients, paceIsFast, suggest } from "./plan.js";
import { TEXT } from "./text.js";

const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const NUTRIENTS = [
  { key: "kcal", unit: "kcal" },
  { key: "protein", unit: "g" },
  { key: "carb", unit: "g" },
  { key: "fat", unit: "g" },
];
const MACROS = NUTRIENTS.slice(1);
const SCREENS = ["login", "body", "goals", "connect", "today"];
const show = (value, unit) => `${Math.round(value).toLocaleString("en-US")} ${unit}`;
const localDate = (date) => new Intl.DateTimeFormat("sv-SE").format(date);
const dayText = (date, options) => new Intl.DateTimeFormat(t("locale"), options).format(date);
const noon = (offset = 0) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return date;
};

/* Language: the saved choice, else the browser's language */
const LANGUAGE_KEY = "meal-tracker-language";
function firstLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved in TEXT) return saved;
  } catch {
    // Storage can be blocked. The browser's language is used instead.
  }
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}
let language = firstLanguage();
function t(key, ...values) {
  const text = TEXT[language][key];
  return typeof text === "function" ? text(...values) : text;
}
function applyLanguage() {
  document.documentElement.lang = language === "zh" ? "zh-Hant-TW" : "en";
  document.title = t("title");
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll("[data-t-label]"))
    el.setAttribute("aria-label", t(el.dataset.tLabel));
  for (const button of document.querySelectorAll("[data-lang]"))
    button.setAttribute("aria-pressed", String(button.dataset.lang === language));
  $("sessions").innerHTML = Array.from(
    { length: 8 },
    (_, n) => `<option value="${n}">${t("body.times", n)}</option>`,
  ).join("");
  $("targets").innerHTML = NUTRIENTS.map(
    ({ key, unit }) =>
      `<div><label for="t-${key}">${t(`nutrient.${key}`)}</label><span class="unit"><input id="t-${key}" data-target="${key}" type="number" inputmode="numeric" min="0"><i>${unit}</i></span><span class="small" id="s-${key}"></span></div>`,
  ).join("");
  const { targets } = plan();
  drawPlate($("login-plate"), sumMeals(SAMPLE.meals).kcal, targets.kcal);
}

// Sample person and records. The real page loads these from the service.
const SAMPLE = {
  meals: [
    {
      time: "08:10",
      type: { zh: "早餐", en: "Breakfast" },
      name: { zh: "鮪魚蛋餅、無糖豆漿", en: "Tuna egg crepe, unsweetened soy milk" },
      kcal: 430,
      protein: 25,
      fat: 17,
      carb: 43,
    },
    {
      time: "12:35",
      type: { zh: "午餐", en: "Lunch" },
      name: { zh: "雞腿便當，飯半碗", en: "Chicken leg lunch box, half the rice" },
      kcal: 640,
      protein: 31,
      fat: 28,
      carb: 66,
    },
  ],
  over: {
    time: "15:20",
    type: { zh: "點心", en: "Snack" },
    name: { zh: "炸雞排、珍珠奶茶", en: "Fried chicken cutlet, bubble tea" },
    kcal: 1080,
    protein: 42,
    fat: 44,
    carb: 128,
  },
  // The six days before today.
  week: { kcal: [1870, 2050, 1620, 1985, 2110, 1790], protein: [92, 108, 71, 101, 112, 88] },
  // Three weigh-ins a week for four weeks.
  weights: [58.0, 57.9, 58.2, 58.1, 58.4, 58.3, 58.4, 58.5, 58.6, 58.7, 58.8, 58.9],
  flatWeights: [58.0, 57.9, 58.2, 58.1, 58.0, 58.2, 58.0, 58.1, 58.0, 58.1, 58.0, 58.2],
};
const fresh = () => ({
  onboarded: false,
  body: { height: 165, weight: 58, birth: 1997, sex: "female", activity: "sitting", sessions: 3 },
  goal: { weight: 61, date: localDate(noon(180)) },
  custom: {},
  week: "kcal",
  day: 6,
  key: false,
  firstMeal: false,
  demo: "ready",
});
let state = fresh();

function plan() {
  const { body, goal, custom } = state;
  const age = new Date().getFullYear() - body.birth;
  const days = Math.round((new Date(`${goal.date}T12:00:00`) - noon()) / DAY);
  const result = suggest({ ...body, age }, goal, Math.max(days || 1, 1));
  return { ...result, days, suggested: result.targets, targets: { ...result.targets, ...custom } };
}

/* Navigation */
function go() {
  const wanted = location.hash.slice(1);
  const screen = SCREENS.includes(wanted) ? wanted : "login";
  if (screen === "today") state.onboarded = true;
  for (const id of SCREENS) $(id).hidden = id !== screen;
  $("nav").hidden = !state.onboarded || screen === "login";
  for (const link of $("nav").children) {
    if (link.hash === `#${screen}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const el of document.querySelectorAll("[data-step]")) el.hidden = state.onboarded;
  for (const el of document.querySelectorAll("[data-after]")) el.hidden = !state.onboarded;
  $("body-form").querySelector(".main").textContent = t(
    state.onboarded ? "body.save" : "body.next",
  );
  $("goal-form").querySelector(".main").textContent = t(
    state.onboarded ? "goals.save" : "goals.next",
  );
  $("finish").hidden = state.onboarded;
  ({ body: fillBody, goals: fillGoals, connect: drawConnect, today: drawToday })[screen]?.();
}
function open(screen) {
  if (location.hash === `#${screen}`) go();
  else location.hash = screen;
  scrollTo(0, 0);
}
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, 2600);
}
function problem(id, found) {
  $(id).textContent = found ? t(`problem.${found.code}`, found) : "";
  $(id).hidden = !found;
  return Boolean(found);
}

/* The plate: its rim fills with the calories eaten */
const sumMeals = (meals) =>
  Object.fromEntries(
    NUTRIENTS.map(({ key }) => [key, meals.reduce((sum, meal) => sum + meal[key], 0)]),
  );
function drawPlate(el, eaten, target) {
  const share = Math.min(eaten / target, 1) * 100;
  el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="var(--glaze)" transform="rotate(-90 50 50)"><circle cx="50" cy="50" r="42" stroke-width="0.4" opacity="0.5"/>${share ? `<circle cx="50" cy="50" r="42" stroke-width="2.6" stroke-linecap="${share < 100 ? "round" : "butt"}" pathLength="100" stroke-dasharray="${share} 100"/>` : ""}</g></svg><p><span>${t("today.eaten")}</span><b>${Math.round(eaten).toLocaleString("en-US")}</b><span>${t("today.of", target)}</span></p>`;
}

/* 1. Body */
function fillBody() {
  const { body } = state;
  for (const id of ["height", "weight", "birth"]) $(id).value = body[id] || "";
  $("sessions").value = body.sessions;
  for (const name of ["sex", "activity"]) {
    for (const radio of document.getElementsByName(name))
      radio.checked = radio.value === body[name];
  }
  problem("body-error");
}
$("body-form").addEventListener("input", ({ target }) => {
  const key = target.type === "radio" ? target.name : target.id;
  state.body[key] = target.type === "radio" ? target.value : Number(target.value);
  problem("body-error");
});
$("body-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (problem("body-error", bodyProblem(state.body, new Date().getFullYear()))) return;
  if (state.onboarded) toast(t("body.saved"));
  open("goals");
});

/* 2. Goals */
function fillGoals() {
  $("goal-weight").value = state.goal.weight || "";
  $("goal-date").value = state.goal.date;
  const { targets } = plan();
  for (const { key } of NUTRIENTS) $(`t-${key}`).value = targets[key] || "";
  explainGoals();
}
function explainGoals() {
  const { body, goal } = state;
  const { resting, daily, perWeek, suggested, targets, days } = plan();
  const change = goal.weight - body.weight;
  let pace = t("goals.hold");
  if (Math.abs(change) >= 0.1 && days > 0) {
    pace = t("goals.pace", Math.round(days / 7), change, perWeek);
    if (paceIsFast(perWeek, body.weight)) pace += t("goals.fast");
  }
  $("pace").textContent = pace;
  for (const { key, unit } of NUTRIENTS) {
    $(`s-${key}`).innerHTML =
      targets[key] === suggested[key]
        ? t("goals.isSuggested")
        : `${t("goals.suggested", suggested[key], unit)}<button type="button" data-reset="${key}">${t("goals.reset")}</button>`;
  }
  const sum = kcalFromNutrients(targets);
  const gap = Math.abs(sum - targets.kcal);
  $("balance").hidden = gap <= 100;
  $("balance").textContent = t("goals.balance", sum, gap);
  $("how").textContent = t("goals.how", resting, daily);
  problem("goal-error");
}
$("goal-form").addEventListener("input", ({ target }) => {
  const key = target.dataset.target;
  if (key) state.custom[key] = Number(target.value);
  else
    state.goal[target.id === "goal-date" ? "date" : "weight"] =
      target.id === "goal-date" ? target.value : Number(target.value);
  if (!key) {
    const { targets } = plan();
    for (const n of NUTRIENTS) $(`t-${n.key}`).value = targets[n.key];
  }
  explainGoals();
});
$("targets").addEventListener("click", ({ target }) => {
  const key = target.dataset.reset;
  if (!key) return;
  delete state.custom[key];
  fillGoals();
  $(`t-${key}`).focus();
});
$("goal-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const { days, resting, targets } = plan();
  if (problem("goal-error", goalProblem(state.body, state.goal, days, resting, targets))) return;
  if (state.onboarded) {
    toast(t("goals.saved"));
    open("today");
  } else open("connect");
});

/* 3. Connect */
function drawConnect() {
  $("key-box").hidden = !state.key;
  $("make-key").hidden = state.key;
  $("key").textContent = state.key ? t("connect.sampleKey") : "";
  $("simulate").hidden = state.firstMeal;
  $("first-meal").textContent = t(state.firstMeal ? "connect.received" : "connect.waiting");
  const items = document.querySelectorAll(".steps li");
  items[0].classList.toggle("done", state.key);
  items[3].classList.toggle("done", state.firstMeal);
}
$("make-key").addEventListener("click", () => {
  state.key = true;
  drawConnect();
});
$("simulate").addEventListener("click", () => {
  state.firstMeal = true;
  drawConnect();
});
$("finish").addEventListener("click", () => {
  state.onboarded = true;
  open("today");
});

/* 4. Today */
// Meal names come from the user's agent, so they are never used as markup.
const safe = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function drawToday() {
  const { demo } = state;
  const { targets } = plan();
  const ready = demo !== "loading" && demo !== "error";
  for (const id of ["details", "plate", "macros"]) $(id).hidden = !ready;
  $("retry").hidden = demo !== "error";
  $("date").textContent = dayText(noon(), { month: "long", day: "numeric", weekday: "long" });
  if (!ready) {
    $("headline").textContent = t(`today.${demo}`);
    $("advice").textContent = t(`today.${demo}Text`);
    return;
  }
  const meals = { empty: [], over: [...SAMPLE.meals, SAMPLE.over] }[demo] ?? SAMPLE.meals;
  const totals = sumMeals(meals);
  const left = (key) => Math.round(targets[key] - totals[key]);
  const shareLeft = ({ key }) => left(key) / targets[key];
  $("headline").textContent = t("today.headline", left("kcal"));
  drawPlate($("plate"), totals.kcal, targets.kcal);
  $("macros").innerHTML = MACROS.map(
    ({ key }) =>
      `<div><span>${t(`nutrient.${key}`)}</span><b>${t("today.left", left(key))}</b><span>${totals[key]} / ${targets[key]} g</span><i style="--share:${Math.min(totals[key] / targets[key], 1) * 100}%"></i></div>`,
  ).join("");

  const lacking = MACROS.filter((n) => shareLeft(n) > 0.15)
    .sort((a, b) => shareLeft(b) - shareLeft(a))
    .slice(0, 2)
    .map(({ key }) => ({ name: t(`nutrient.${key}`), foods: t(`foods.${key}`) }));
  $("advice").textContent = !meals.length
    ? t("today.none")
    : lacking.length
      ? t("today.advice", lacking)
      : t("today.enough");

  $("meals").innerHTML = meals.length
    ? meals
        .map(
          (m) =>
            `<li><time>${m.time}</time><span><em>${m.type[language]}</em>${safe(m.name[language])}</span><strong>${show(m.kcal, "kcal")}</strong><span class="small">${MACROS.map(({ key }) => `${t(`nutrient.${key}`)} ${m[key]} g`).join(" · ")}</span></li>`,
        )
        .join("")
    : `<li><span></span><span>${t("meals.none")}</span></li>`;
  drawWeek(totals, targets);
  drawWeights();
  drawReview(targets.kcal);
}
function weeklyAverages() {
  const weights = state.demo === "adjust" ? SAMPLE.flatWeights : SAMPLE.weights;
  const averages = [0, 3, 6, 9].map((i) => ({
    at: i + 1,
    kg: (weights[i] + weights[i + 1] + weights[i + 2]) / 3,
  }));
  return { weights, averages };
}
function drawReview(kcal) {
  const { averages } = weeklyAverages();
  const trend = (averages[3].kg - averages[1].kg) / 2;
  const adjust = state.demo === "adjust";
  $("accept").hidden = !adjust;
  $("keep").hidden = !adjust;
  $("accept").textContent = t("review.accept", kcal + 150);
  $("review").textContent =
    state.demo === "empty"
      ? t("review.none")
      : adjust
        ? t("review.adjust")
        : t("review.steady", trend.toFixed(2), kcal);
}
$("accept").addEventListener("click", () => {
  state.custom.kcal = plan().targets.kcal + 150;
  state.demo = $("demo-state").value = "ready";
  drawToday();
  toast(t("review.accepted"));
});
$("keep").addEventListener("click", () => {
  state.demo = $("demo-state").value = "ready";
  drawToday();
  toast(t("review.kept"));
});
$("retry").addEventListener("click", () => {
  state.demo = "ready";
  $("demo-state").value = "ready";
  drawToday();
});

function drawWeek(totals, targets) {
  const key = state.week;
  const { unit } = NUTRIENTS.find((n) => n.key === key);
  const past = state.demo === "empty" ? [0, 0, 0, 0, 0, 0] : SAMPLE.week[key];
  const values = [...past, totals[key]];
  const top = Math.max(...values, targets[key]) * 1.15;
  const plotted = 220 - 30;
  for (const button of document.querySelectorAll("[data-week]"))
    button.setAttribute("aria-pressed", String(button.dataset.week === key));
  $("week").innerHTML = `${values
    .map((value, i) => {
      const date = noon(i - 6);
      const label = i === 6 ? t("nav.today") : dayText(date, { weekday: t("weekday") });
      return `<button type="button" data-day="${i}" aria-pressed="${i === state.day}" aria-label="${dayText(date, { month: "numeric", day: "numeric" })} ${t(`nutrient.${key}`)} ${show(value, unit)}"><span style="height:${(value / top) * 100}%"></span><em>${label}</em></button>`;
    })
    .join(
      "",
    )}<hr style="top:${plotted * (1 - targets[key] / top)}px"><small style="top:${plotted * (1 - targets[key] / top)}px">${t("week.target", targets[key], unit)}</small>`;
  const value = values[state.day];
  const gap = Math.round(targets[key] - value);
  const day = dayText(noon(state.day - 6), { month: "numeric", day: "numeric", weekday: "short" });
  $("week-note").textContent = t("week.note", day, value, gap, unit);
}
$("week").addEventListener("click", (event) => {
  const button = event.target.closest("[data-day]");
  if (!button) return;
  state.day = Number(button.dataset.day);
  drawToday();
  $("week").querySelector(`[data-day="${state.day}"]`).focus();
});
document.querySelector(".switch").addEventListener("click", ({ target }) => {
  if (target.dataset.week) {
    state.week = target.dataset.week;
    drawToday();
  }
});

function drawWeights() {
  const svg = $("weight-chart");
  const empty = state.demo === "empty";
  svg.toggleAttribute("hidden", empty);
  $("weight-table").parentElement.hidden = empty;
  if (empty) {
    $("weight-note").textContent = t("weight.none");
    return;
  }
  const { weights, averages } = weeklyAverages();
  const goal = state.goal.weight;
  const width = svg.clientWidth || 320;
  const height = 220;
  const low = Math.min(...weights, goal) - 0.4;
  const high = Math.max(...weights, goal) + 0.4;
  const x = (i) => 8 + (i / (weights.length - 1)) * (width - 76);
  const y = (kg) => 14 + ((high - kg) / (high - low)) * (height - 44);
  const last = averages.at(-1);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const end = width - 68;
  const goalLabel = y(goal) + (Math.abs(y(goal) - y(last.kg)) < 18 ? -12 : 5);
  svg.innerHTML = `<title>${t("weight.trend")}</title><line x1="8" x2="${end}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--ink)" stroke-dasharray="4 4"/>
    <text x="${end + 8}" y="${goalLabel}" fill="var(--ink)">${t("weight.goal", goal)}</text>
    ${weights.map((kg, i) => `<circle cx="${x(i)}" cy="${y(kg)}" r="3.5" fill="var(--cobalt-soft)"><title>${kg.toFixed(1)} kg</title></circle>`).join("")}
    <polyline points="${averages.map((a) => `${x(a.at)},${y(a.kg)}`).join(" ")}" fill="none" stroke="var(--cobalt)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="${end + 8}" y="${y(last.kg) + 5}" fill="var(--ink)" font-weight="500">${last.kg.toFixed(1)}</text>
    <text x="8" y="${height - 6}" fill="var(--soft)">${t("weight.ago3")}</text><text x="${x(11)}" y="${height - 6}" fill="var(--soft)" text-anchor="end">${t("weight.ago0")}</text>`;
  $("weight-note").textContent = t(
    "weight.note",
    last.kg.toFixed(1),
    Math.abs(goal - last.kg).toFixed(1),
  );
  $("weight-table").innerHTML =
    `<tr><th>${t("weight.week")}</th><th>${t("weight.average")}</th></tr>${averages.map((a, i) => `<tr><td>${t(`weight.ago${3 - i}`)}</td><td>${a.kg.toFixed(1)} kg</td></tr>`).join("")}`;
}
const resized = new ResizeObserver(() => {
  if (!$("today").hidden && !$("details").hidden) drawWeights();
});
resized.observe($("weight-chart").parentElement);

/* Shared buttons */
document.querySelector(".language").addEventListener("click", ({ target }) => {
  if (!target.dataset.lang) return;
  language = target.dataset.lang;
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is closed.
  }
  $("toast").hidden = true;
  applyLanguage();
  go();
});
document.addEventListener("click", async ({ target }) => {
  if (target.dataset.copy) {
    try {
      await navigator.clipboard.writeText($(target.dataset.copy).textContent);
      toast(t("connect.copied"));
    } catch {
      toast(t("connect.copyFailed"));
    }
  }
  if ("soon" in target.dataset) toast(t("preview.soon"));
});
$("google").addEventListener("click", () => open(state.onboarded ? "today" : "body"));
$("restart").addEventListener("click", () => {
  state = fresh();
  $("demo-state").value = "ready";
  open("login");
});
$("demo-state").addEventListener("change", ({ target }) => {
  state.demo = target.value;
  state.onboarded = true;
  open("today");
});
addEventListener("hashchange", () => {
  go();
  scrollTo(0, 0);
});

function start(saved) {
  if (saved?.state?.body) state = { ...fresh(), ...saved.state };
  if (saved?.language in TEXT) language = saved.language;
  applyLanguage();
  $("demo-state").value = state.demo;
  go();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ state, language }));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
