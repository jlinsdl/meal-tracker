// The page about habits over a longer time. The service does the sums; this finds words and shapes.
import { icon } from "./art.js";
import { asDate, byName, safe, show, UNITS, whole } from "./format.js";

export const RANGES = [30, 91, 182, 364];
const NUTRIENTS = Object.keys(UNITS);

/** `t` finds the words, `dayText` writes a date in the person's language. */
export function insightsPage(data, view, { t, dayText }) {
  const short = (day) => dayText(asDate(day), { month: "numeric", day: "numeric" });
  const tabs = (name, label, options, chosen) =>
    `<div class="tabs" role="group" aria-label="${label}">${options.map(([value, text]) => `<button type="button" id="${name}-${value}" data-${name}="${value}" aria-pressed="${value === chosen}">${text}</button>`).join("")}</div>`;
  const ranges = tabs(
    "range",
    t("insights.choose"),
    RANGES.map((days) => [days, t(`insights.range${days}`)]),
    view.range,
  );
  const hero = (title, text, more = "") =>
    `<section class="hero"><div class="wrap narrow">${ranges}<h1>${title}</h1><p class="lead">${text}</p>${more}</div></section>`;
  if (!data) return hero(t("nav.insights"), t("day.loading"));
  if (data.failed) {
    const retry = `<div class="row"><button type="button" id="retry">${t("day.retry")}</button></div>`;
    return hero(t("nav.insights"), t("day.failed"), retry);
  }
  if (!data.days_logged) return hero(t("insights.none"), t("insights.noneText"));

  const [first, ...others] = data.findings.map((finding) => findingWords(finding, t));
  const top =
    first ??
    (data.days_needed
      ? { title: t("insights.early"), text: t("insights.earlyText", data.days_needed) }
      : { title: t("insights.fine"), text: t("insights.fineText") });
  const more = others.length
    ? `<ul class="findings">${others.map(({ sign, title, text }) => `<li>${icon(sign)}<b>${title}</b><span>${text}</span></li>`).join("")}</ul>`
    : "";

  const cards = [
    averages(data, t),
    trend(data, view, { t, short, tabs }),
    weekdays(data, view, { t, dayText }),
    meals(data, t),
    habits(data, t),
    foods(data, { t, short }),
    calendar(data, { t, short }),
  ];
  return `${hero(top.title, top.text, more)}<section class="wrap block insights">${cards.filter(Boolean).join("")}</section>`;
}

const SIGNS = {
  kcal: "kcal",
  protein: "protein",
  meal: "protein",
  fat: "fat",
  weekend: "week",
  vegetables: "vegetables",
  fruit: "fruit",
  late: "late",
  steady: "steady",
};
/** The sentence for something that stands out, and its small picture. */
export function findingWords(finding, t) {
  const words = { ...finding, meal: finding.meal && t(`meal.${finding.meal}`) };
  return {
    sign: SIGNS[finding.kind.split("_")[0]],
    title: t(`finding.${finding.kind}`, words),
    text: t(`finding.${finding.kind}Text`, words),
  };
}

const card = (title, content, kind = "") =>
  `<div class="card ${kind}"><h2>${title}</h2>${content}</div>`;

/** How an average day compares with the plan and with the time before. */
function averages(data, t) {
  if (!data.average) return "";
  const now = byName(data.average);
  const target = byName(data.target);
  const reached = byName(data.reached);
  const before = data.before && byName(data.before);
  const rows = NUTRIENTS.map((key) => {
    const unit = UNITS[key];
    const change = before && Math.round(now[key] - before[key]);
    const since = before ? t("insights.since", change, unit) : "";
    // The mark for the goal sits at the same place in every row, with room to go over it.
    const share = Math.min((now[key] / target[key]) * 80, 100);
    return `<div><dt>${t(`nutrient.${key}`)}</dt><dd><b>${whole(now[key])}</b> / ${show(target[key], unit)}</dd><div class="meter"><i style="width:${share}%"></i></div><small>${t("insights.reached", reached[key], data.days_complete)}</small><small>${since}</small></div>`;
  });
  return card(t("insights.average"), `<dl class="averages">${rows.join("")}</dl>`, "wide");
}

/** Bars over time with the goal, and the weight below on its own scale. */
function trend(data, view, { t, short, tabs }) {
  const { points } = data;
  const key = view.trend;
  const values = points.map((point) => byName(point)[key]);
  const targets = points.map((point) => byName(point.target)[key]);
  const top = Math.max(...values, ...targets) * 1.1;
  const at = Math.min(view.point ?? points.length - 1, points.length - 1);
  const bars = points
    .map(
      (point, i) =>
        `<i class="${point.partial ? "partial" : ""}${i === at ? " on" : ""}" style="height:${(values[i] / top) * 100}%"></i>`,
    )
    .join("");
  const labels = points.map((point, i) => pointText(point, values[i], key, { t, short }));
  const isWeekly = points[0].from !== points[0].to;
  const chart = `<div class="trend"><div class="bars">${bars}<div class="target plain" style="--at:${(targets.at(-1) / top) * 100}"><span>${t("week.target")} ${whole(targets.at(-1))}</span></div></div>${weightLine(points, at, t)}
    <input id="point" type="range" min="0" max="${points.length - 1}" value="${at}" aria-label="${t("insights.point")}" aria-valuetext="${labels[at]}"></div>
    <p class="ends"><span>${short(data.from)}</span><span>${short(data.to)}</span></p><p class="note" id="pointText" data-labels="${safe(JSON.stringify(labels))}">${labels[at]}</p>
    <p class="fine">${t(isWeekly ? "insights.weekly" : "insights.daily")}</p>`;
  const names = NUTRIENTS.map((name) => [name, t(`nutrient.${name}`)]);
  return card(t("insights.trend"), tabs("trend", t("week.choose"), names, key) + chart, "wide");
}
function pointText(point, value, key, { t, short }) {
  const when =
    point.from === point.to ? short(point.from) : `${short(point.from)} – ${short(point.to)}`;
  const hasFood = point.days > 0 || point.partial;
  const facts = [hasFood ? show(value, UNITS[key]) : t("insights.empty")];
  if (point.partial && point.from === point.to) facts.push(t("insights.partial"));
  if (point.weight_kg) facts.push(`${t("weight.title")} ${point.weight_kg.toFixed(1)} kg`);
  return t("week.note", when, facts.join(t("insights.and")));
}
function weightLine(points, chosen, t) {
  const rows = points
    .map(({ weight_kg }, i) => ({ kg: weight_kg, x: ((i + 0.5) / points.length) * 100, i }))
    .filter(({ kg }) => kg);
  if (rows.length < 2) return "";
  const low = Math.min(...rows.map(({ kg }) => kg));
  const high = Math.max(...rows.map(({ kg }) => kg));
  const y = (kg) => 85 - ((kg - low) / Math.max(high - low, 0.5)) * 70;
  const dots = rows
    .map(
      ({ kg, x, i }) =>
        `<i data-at="${i}"${i === chosen ? ' class="on"' : ""} style="left:${x}%;top:${y(kg)}%"></i>`,
    )
    .join("");
  return `<p class="ends"><b>${t("weight.title")}</b><span>${rows[0].kg.toFixed(1)} → ${rows.at(-1).kg.toFixed(1)} kg</span></p><div class="line"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${rows.map(({ kg, x }) => `${x} ${y(kg)}`).join("L")}"/></svg>${dots}</div>`;
}
/** Moving along the chart changes the text and the marked bar only, so a drag is not cut off. */
export function choosePoint(input) {
  const at = Number(input.value);
  const label = JSON.parse(document.getElementById("pointText").dataset.labels)[at];
  document.getElementById("pointText").textContent = label;
  input.setAttribute("aria-valuetext", label);
  for (const [i, bar] of [...document.querySelectorAll(".trend .bars > i")].entries())
    bar.classList.toggle("on", i === at);
  for (const dot of document.querySelectorAll(".trend .line > i"))
    dot.classList.toggle("on", Number(dot.dataset.at) === at);
}

/** An average Monday to Sunday, for the nutrient chosen above. */
function weekdays(data, view, { t, dayText }) {
  if (!data.average) return "";
  const key = view.trend;
  const values = data.by_weekday.map((day) => byName(day)[key]);
  const target = byName(data.target)[key];
  const top = Math.max(...values, target) * 1.15;
  const bars = data.by_weekday.map((day, i) => {
    const name = dayText(asDate(`2024-01-0${i + 1}`), { weekday: t("weekday") }); // a Monday
    return `<li><small>${day.days ? whole(values[i]) : "–"}</small><span><i style="height:${(values[i] / top) * 100}%"></i></span>${name}</li>`;
  });
  return card(
    t("insights.weekdays"),
    `<p class="fine">${t("insights.averageOf", t(`nutrient.${key}`), UNITS[key])}</p><ol class="weekdays">${bars.join("")}</ol>`,
  );
}

function meals(data, t) {
  const rows = data.by_meal
    .filter((meal) => meal.count)
    .map(
      ({ type, count, kcal, protein_g, share }) =>
        `<li><p><b>${t(`meal.${type}`)}</b><span>${t("insights.times", count)}</span></p><div class="meter"><i style="width:${share}%"></i></div><p><span>${show(kcal, "kcal")}・${t("nutrient.protein")} ${show(protein_g, "g")}</span><span>${t("insights.share", share)}</span></p></li>`,
    );
  return card(
    t("insights.meals"),
    `<p class="fine">${t("insights.mealsText")}</p><ul class="bymeal">${rows.join("")}</ul>`,
  );
}

function habits({ produce, timing, days_complete }, t) {
  if (!timing) return "";
  const days = ({ reached, known }) =>
    known ? t("insights.days", reached, known) : t("produce.unknown");
  const rows = [
    [t("insights.vegetables"), days(produce.vegetables)],
    [t("insights.fruit"), days(produce.fruit)],
    [t("insights.first"), timing.first],
    [t("insights.last"), timing.last],
    [t("insights.late"), t("insights.share", timing.late_share)],
  ];
  return card(
    t("insights.habits"),
    `<p class="fine">${t("insights.habitsText", days_complete)}</p><dl class="facts">${rows.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>`,
  );
}

function foods(data, { t, short }) {
  if (!data.foods.length && data.biggest.length < 3) return "";
  const list = (rows) => `<dl class="facts">${rows.join("")}</dl>`;
  const often = data.foods.map(
    ({ name, count }) => `<div><dt>${safe(name)}</dt><dd>${t("insights.times", count)}</dd></div>`,
  );
  const biggest = data.biggest.map(
    ({ name, date, kcal }) =>
      `<div><dt><a href="#day-${date}">${safe(name)}</a><small>${short(date)}</small></dt><dd>${show(kcal, "kcal")}</dd></div>`,
  );
  return card(
    t("insights.foods"),
    `${often.length ? list(often) : ""}<h3>${t("insights.biggest")}</h3>${list(biggest)}`,
    "tall",
  );
}

/** One square a day, a column for each week. */
function calendar(data, { t, short }) {
  const start = ((asDate(data.from).getDay() + 6) % 7) + 1;
  const squares = data.calendar
    .map((state, i) => `<i class="${state}"${i ? "" : ` style="grid-row:${start}"`}></i>`)
    .join("");
  const legend = Object.entries({ whole: "whole", partial: "partial", none: "blank" })
    .map(([state, word]) => `<span><i class="${state}"></i>${t(`insights.${word}`)}</span>`)
    .join("");
  const count = t("insights.complete", data.days_complete, data.range);
  return card(
    t("insights.records"),
    `<p class="fine">${count}</p><div class="dated"><div class="calendar" role="img" aria-label="${count}">${squares}</div><p class="ends"><span>${short(data.from)}</span><span>${short(data.to)}</span></p></div><p class="legend">${legend}</p>`,
  );
}
