import { bodyProblem, goalProblem, kcalFromNutrients, paceIsFast, suggest } from "./plan.js";

const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const NUTRIENTS = [
  { key: "kcal", name: "熱量", unit: "kcal" },
  { key: "protein", name: "蛋白質", unit: "g", foods: "豆魚蛋肉、乳品" },
  { key: "carb", name: "碳水", unit: "g", foods: "飯麵、地瓜、水果" },
  { key: "fat", name: "脂肪", unit: "g", foods: "堅果、酪梨、蛋" },
];
const SCREENS = ["login", "body", "goals", "connect", "today"];
const show = (value, unit) => `${Math.round(value).toLocaleString()} ${unit}`;
const localDate = (date) => new Intl.DateTimeFormat("sv-SE").format(date);
const dayText = (date, options) => new Intl.DateTimeFormat("zh-TW", options).format(date);
const noon = (offset = 0) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return date;
};

// Sample person and records. The real page loads these from the service.
const SAMPLE = {
  meals: [
    {
      time: "08:10",
      type: "早餐",
      name: "鮪魚蛋餅、無糖豆漿",
      kcal: 430,
      protein: 25,
      fat: 17,
      carb: 43,
    },
    {
      time: "12:35",
      type: "午餐",
      name: "雞腿便當，飯半碗",
      kcal: 640,
      protein: 31,
      fat: 28,
      carb: 66,
    },
  ],
  over: {
    time: "15:20",
    type: "點心",
    name: "炸雞排、珍珠奶茶",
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
  $("body-form").querySelector(".main").textContent = state.onboarded ? "儲存" : "下一步：設定目標";
  $("goal-form").querySelector(".main").textContent = state.onboarded
    ? "儲存目標"
    : "下一步：連接 Claude";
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
function problem(id, text) {
  $(id).textContent = text ?? "";
  $(id).hidden = !text;
  return Boolean(text);
}

/* Lunch box: how much of each nutrient has been eaten */
function drawTray(el, totals, targets, caption) {
  el.innerHTML = ["carb", "protein", "fat"]
    .map((key) => {
      const { name } = NUTRIENTS.find((n) => n.key === key);
      const share = Math.min(totals[key] / targets[key], 1) * 100;
      return `<div class="well"><div style="height:${share}%;background:var(--${key})"></div><p>${name}<b>${caption(key)}</b></p></div>`;
    })
    .join("");
}

/* 1. Body */
function fillBody() {
  const { body } = state;
  for (const id of ["height", "weight", "birth", "sessions"]) $(id).value = body[id];
  for (const name of ["sex", "activity"]) {
    for (const radio of document.getElementsByName(name))
      radio.checked = radio.value === body[name];
  }
  problem("body-error");
}
$("sessions").innerHTML = Array.from(
  { length: 8 },
  (_, n) => `<option value="${n}">${n ? `${n} 次` : "沒有運動"}</option>`,
).join("");
$("body-form").addEventListener("input", ({ target }) => {
  const key = target.type === "radio" ? target.name : target.id;
  state.body[key] = target.type === "radio" ? target.value : Number(target.value);
  problem("body-error");
});
$("body-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (problem("body-error", bodyProblem(state.body, new Date().getFullYear()))) return;
  if (state.onboarded) toast("已儲存，建議目標也重新算好了");
  open("goals");
});

/* 2. Goals */
$("targets").innerHTML = NUTRIENTS.map(
  ({ key, name, unit }) =>
    `<div><label for="t-${key}">${name}</label><span class="unit"><input id="t-${key}" data-target="${key}" type="number" inputmode="numeric" min="0"><i>${unit}</i></span><span class="small" id="s-${key}"></span></div>`,
).join("");
function fillGoals() {
  $("goal-weight").value = state.goal.weight;
  $("goal-date").value = state.goal.date;
  const { targets } = plan();
  for (const { key } of NUTRIENTS) $(`t-${key}`).value = targets[key];
  explainGoals();
}
function explainGoals() {
  const { body, goal } = state;
  const { resting, daily, perWeek, suggested, targets, days } = plan();
  const change = goal.weight - body.weight;
  const verb = change > 0 ? "增加" : "減少";
  let pace = "維持現在的體重。";
  if (Math.abs(change) >= 0.1 && days > 0) {
    pace = `${Math.round(days / 7)} 週${verb} ${Math.abs(change).toFixed(1)} kg，平均每週${verb} ${Math.abs(perWeek).toFixed(2)} kg。`;
    if (paceIsFast(perWeek, body.weight)) pace += "這個速度偏快，建議把日期往後延。";
  }
  $("pace").textContent = pace;
  for (const { key, unit } of NUTRIENTS) {
    $(`s-${key}`).innerHTML =
      targets[key] === suggested[key]
        ? "建議值"
        : `建議 ${show(suggested[key], unit)}<button type="button" data-reset="${key}">改回建議</button>`;
  }
  const sum = kcalFromNutrients(targets);
  const gap = Math.abs(sum - targets.kcal);
  $("balance").hidden = gap <= 100;
  $("balance").textContent =
    `你設的蛋白質、脂肪、碳水加起來約 ${show(sum, "kcal")}，和熱量目標差 ${show(gap, "kcal")}。`;
  $("how").textContent =
    `你休息時一天約消耗 ${show(resting, "kcal")}，加上活動和運動約 ${show(daily, "kcal")}，再依體重目標調整。蛋白質依體重計算，脂肪約占熱量的四分之一，其餘是碳水。`;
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
    toast("目標已更新，從今天開始使用");
    open("today");
  } else open("connect");
});

/* 3. Connect */
function drawConnect() {
  $("key-box").hidden = !state.key;
  $("make-key").hidden = state.key;
  $("key").textContent = state.key ? "mt_這是範例_不是真的金鑰" : "";
  $("simulate").hidden = state.firstMeal;
  $("first-meal").textContent = state.firstMeal
    ? "收到了：雞腿便當，約 640 kcal。連接完成。"
    : "收到第一筆紀錄後，這裡會自動變成完成。";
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
function drawToday() {
  const { demo } = state;
  const { targets } = plan();
  const ready = demo !== "loading" && demo !== "error";
  $("details").hidden = !ready;
  $("tray").hidden = !ready;
  $("retry").hidden = demo !== "error";
  $("date").textContent = dayText(noon(), { month: "long", day: "numeric", weekday: "long" });
  if (!ready) {
    $("headline").textContent = demo === "loading" ? "正在讀取今天的紀錄" : "現在連不上";
    $("advice").textContent =
      demo === "loading" ? "通常幾秒內就好。" : "你的紀錄都還在。請檢查網路，再試一次。";
    return;
  }
  const meals =
    demo === "empty" ? [] : demo === "over" ? [...SAMPLE.meals, SAMPLE.over] : SAMPLE.meals;
  const totals = Object.fromEntries(
    NUTRIENTS.map(({ key }) => [key, meals.reduce((sum, meal) => sum + meal[key], 0)]),
  );
  const left = (key) => Math.round(targets[key] - totals[key]);
  const status = (key, unit) =>
    left(key) > 0
      ? `還缺 ${show(left(key), unit)}`
      : left(key) < 0
        ? `超過 ${show(-left(key), unit)}`
        : "剛好達標";
  $("headline").textContent = `今天${status("kcal", "kcal")}`;
  drawTray($("tray"), totals, targets, (key) => status(key, "g"));

  const lacking = NUTRIENTS.filter((n) => n.foods && left(n.key) / targets[n.key] > 0.15)
    .sort((a, b) => left(b.key) / targets[b.key] - left(a.key) / targets[a.key])
    .slice(0, 2);
  $("advice").textContent =
    meals.length === 0
      ? "今天還沒有紀錄。傳一張餐點照片給 Claude 就會出現在這裡。"
      : lacking.length
        ? `可以補充：${lacking.map((n) => `${n.name}（${n.foods}）`).join("、")}。`
        : "三大營養素都差不多達標了。";

  $("meals").innerHTML = meals.length
    ? meals
        .map(
          (m) =>
            `<li><time>${m.time}</time><span><b>${m.type}</b>　${m.name}</span><strong>${show(m.kcal, "kcal")}</strong><span class="small">蛋白質 ${m.protein} g　脂肪 ${m.fat} g　碳水 ${m.carb} g</span></li>`,
        )
        .join("")
    : "<li><span></span><span>還沒有紀錄</span></li>";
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
  $("accept").textContent = `改成每天 ${show(kcal + 150, "kcal")}`;
  $("review").textContent =
    state.demo === "empty"
      ? "累積 3 週的體重和飲食紀錄後，這裡會出現建議。"
      : adjust
        ? "這兩週體重幾乎沒有增加，而你平均都有吃到目標。建議每天多吃 150 kcal，要不要改由你決定。"
        : `體重每週約增加 ${trend.toFixed(2)} kg，速度剛好。熱量維持 ${show(kcal, "kcal")} 就可以。`;
}
$("accept").addEventListener("click", () => {
  state.custom.kcal = plan().targets.kcal + 150;
  state.demo = $("demo-state").value = "ready";
  drawToday();
  toast("目標已更新");
});
$("keep").addEventListener("click", () => {
  state.demo = $("demo-state").value = "ready";
  drawToday();
  toast("維持原本的目標");
});
$("retry").addEventListener("click", () => {
  state.demo = "ready";
  $("demo-state").value = "ready";
  drawToday();
});

function drawWeek(totals, targets) {
  const key = state.week;
  const { name, unit } = NUTRIENTS.find((n) => n.key === key);
  const past = state.demo === "empty" ? [0, 0, 0, 0, 0, 0] : SAMPLE.week[key];
  const values = [...past, totals[key]];
  const top = Math.max(...values, targets[key]) * 1.15;
  const plotted = 210 - 26;
  for (const button of document.querySelectorAll("[data-week]"))
    button.setAttribute("aria-pressed", String(button.dataset.week === key));
  $("week").innerHTML = `${values
    .map((value, i) => {
      const date = noon(i - 6);
      const label = i === 6 ? "今天" : dayText(date, { weekday: "narrow" });
      return `<button type="button" data-day="${i}" aria-pressed="${i === state.day}" aria-label="${dayText(date, { month: "numeric", day: "numeric" })} ${name} ${show(value, unit)}"><span style="height:${(value / top) * 100}%"></span><em>${label}</em></button>`;
    })
    .join(
      "",
    )}<hr style="top:${plotted * (1 - targets[key] / top)}px"><small style="top:${plotted * (1 - targets[key] / top)}px">目標 ${show(targets[key], unit)}</small>`;
  const value = values[state.day];
  const gap = Math.round(targets[key] - value);
  $("week-note").textContent =
    `${dayText(noon(state.day - 6), { month: "numeric", day: "numeric", weekday: "short" })}：${value ? `${show(value, unit)}，${gap > 0 ? `比目標少 ${show(gap, unit)}` : gap < 0 ? `比目標多 ${show(-gap, unit)}` : "剛好達標"}` : "沒有紀錄"}`;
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
    $("weight-note").textContent =
      "還沒有體重紀錄。早上量完後，跟 Claude 說「今天體重 58.2」就會記下來。";
    return;
  }
  const { weights, averages } = weeklyAverages();
  const goal = state.goal.weight;
  const width = svg.clientWidth || 320;
  const height = 210;
  const low = Math.min(...weights, goal) - 0.4;
  const high = Math.max(...weights, goal) + 0.4;
  const x = (i) => 8 + (i / (weights.length - 1)) * (width - 76);
  const y = (kg) => 14 + ((high - kg) / (high - low)) * (height - 44);
  const last = averages.at(-1);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = `<line x1="8" x2="${width - 68}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="5 5"/>
    <text x="${width - 62}" y="${y(goal) + 5}" fill="var(--ink)">目標 ${goal}</text>
    ${weights.map((kg, i) => `<circle cx="${x(i)}" cy="${y(kg)}" r="4" fill="var(--bar)"><title>${kg.toFixed(1)} kg</title></circle>`).join("")}
    <polyline points="${averages.map((a) => `${x(a.at)},${y(a.kg)}`).join(" ")}" fill="none" stroke="var(--tomato)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="${x(last.at) + 26}" y="${y(last.kg) + 20}" fill="var(--ink)" font-weight="700">${last.kg.toFixed(1)}</text>
    <text x="8" y="${height - 6}" fill="var(--soft)">3 週前</text><text x="${x(11)}" y="${height - 6}" fill="var(--soft)" text-anchor="end">本週</text>`;
  $("weight-note").textContent =
    `本週平均 ${last.kg.toFixed(1)} kg，離目標還有 ${Math.abs(goal - last.kg).toFixed(1)} kg。點是每次量的體重，線是每週平均。`;
  $("weight-table").innerHTML =
    `<tr><th>週</th><th>平均體重</th></tr>${averages.map((a, i) => `<tr><td>${["3 週前", "2 週前", "上週", "本週"][i]}</td><td>${a.kg.toFixed(1)} kg</td></tr>`).join("")}`;
}
const resized = new ResizeObserver(() => {
  if (!$("today").hidden && !$("details").hidden) drawWeights();
});
resized.observe($("weight-chart").parentElement);

/* Shared buttons */
document.addEventListener("click", async ({ target }) => {
  if (target.dataset.copy) {
    try {
      await navigator.clipboard.writeText($(target.dataset.copy).textContent);
      toast("已複製");
    } catch {
      toast("無法自動複製，請長按文字複製");
    }
  }
  if ("soon" in target.dataset) toast("預覽畫面不會真的執行");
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

{
  const { targets } = plan();
  const eaten = (key) => SAMPLE.meals.reduce((sum, meal) => sum + meal[key], 0);
  drawTray(
    $("login-tray"),
    { carb: eaten("carb"), protein: eaten("protein"), fat: eaten("fat") },
    targets,
    (key) => `還缺 ${show(targets[key] - eaten(key), "g")}`,
  );
}
function start(saved) {
  if (saved?.body) state = { ...fresh(), ...saved };
  $("demo-state").value = state.demo;
  go();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => state);
if (hot?.ready) hot.ready(start);
else start(hot?.data);
