import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Actions } from "../src/actions";
import { addDays } from "../src/day";
import { buildInsights } from "../src/insights";
import type { Day, Meal, MealType } from "../src/store";
import { findingWords, insightsPage } from "../web/insights.js";
import { TEXT } from "../web/text.js";
import { OTHER, OWNER, READ_KEY } from "./keys";

const TODAY = "2026-03-31"; // a Tuesday
const TARGET = { kcal: 2000, protein_g: 100, fat_g: 60, carb_g: 260 };

const meal = (date: string, time: string, meal_type: MealType, more: Partial<Meal> = {}): Meal => ({
  id: `${date}-${time}`,
  user_id: OWNER,
  request_id: `${date}-${time}`,
  eaten_at: `${date}T${time}:00.000Z`,
  local_date: date,
  meal_type,
  name: "便當",
  items: ["白飯 1 碗"],
  kcal: 1000,
  protein_g: 50,
  fat_g: 30,
  carb_g: 130,
  confidence: "medium",
  vegetables: null,
  fruit: null,
  note: null,
  source: "duet",
  deleted_at: null,
  ...more,
});
const day = (date: string, more: Partial<Meal> = {}, complete = true): Day => ({
  date,
  meals: [meal(date, "12:00", "lunch", more), meal(date, "18:30", "dinner", more)],
  missed: [],
  complete,
});
/** The `count` days before today. */
const recent = (count: number, make: (date: string) => Day = day) =>
  Array.from({ length: count }, (_, i) => make(addDays(TODAY, i - count)));
const build = (days: Day[], more: Partial<Parameters<typeof buildInsights>[0]> = {}) =>
  buildInsights({
    range: 30,
    today: TODAY,
    days,
    weights: [],
    targetsOn: () => TARGET,
    usualMeals: null,
    timeOf: (eaten) => eaten.eaten_at.slice(11, 16),
    dayStartHour: 4,
    ...more,
  });
const kinds = (days: Day[]) => build(days).findings.map(({ kind }) => kind);

describe("averages", () => {
  it("use whole days only", () => {
    const half = { ...day(addDays(TODAY, -8)), complete: false, meals: [] };
    const { average, days_complete, reached } = build([half, ...recent(7)]);
    expect(average).toEqual(TARGET);
    expect(days_complete).toBe(7);
    expect(reached).toEqual({ kcal: 7, protein_g: 7, fat_g: 7, carb_g: 7 });
  });

  it("wait for three days, and findings for seven", () => {
    expect(build(recent(2)).average).toBeNull();
    const few = build(recent(3, (date) => day(date, { kcal: 500 })));
    expect(few.average?.kcal).toBe(1000);
    expect(few.findings).toEqual([]);
    expect(few.days_needed).toBe(4);
  });

  it("compare with the same time before", () => {
    const earlier = [40, 41, 42].map((ago) => day(addDays(TODAY, -ago), { kcal: 800 }));
    const { before, average } = build([...earlier, ...recent(7)]);
    expect(before?.kcal).toBe(1600);
    expect(average?.kcal).toBe(2000);
    expect(build(recent(7)).before).toBeNull();
  });

  it("judge each day by the plan of that day", () => {
    const targetsOn = (date: string) => ({ ...TARGET, kcal: date < "2026-03-28" ? 2000 : 3000 });
    const { reached, target } = build(recent(7), { targetsOn });
    expect(reached.kcal).toBe(4);
    expect(target.kcal).toBe(2429);
  });

  it("cope with no records at all", () => {
    const empty = build([]);
    expect(empty).toMatchObject({ days_logged: 0, average: null, timing: null, findings: [] });
    expect(JSON.stringify(empty)).not.toMatch(/NaN|Infinity/);
    expect(empty.calendar).toHaveLength(30);
  });
});

describe("the chart", () => {
  it("shows a month by day and marks days that may not be complete", () => {
    const { points } = build([day("2026-03-30"), day(TODAY, {}, false)]);
    expect(points).toHaveLength(30);
    expect(points.at(-1)).toMatchObject({ from: TODAY, kcal: 2000, partial: true, days: 0 });
    expect(points.at(-2)).toMatchObject({ partial: false, days: 1 });
  });

  it("shows longer times by week, up to today", () => {
    const weights = [
      { date: "2026-03-30", weight_kg: 60 },
      { date: TODAY, weight_kg: 60.5 },
    ];
    for (const [range, count] of [
      [91, 13],
      [182, 26],
      [364, 52],
    ] as const) {
      const { points } = build(recent(7), { range, weights });
      expect(points).toHaveLength(count);
      expect(points.at(-1)).toMatchObject({ from: "2026-03-25", to: TODAY, kcal: 2000, days: 6 });
      expect(points.at(-1)?.weight_kg).toBe(60.3);
    }
  });
});

describe("habits", () => {
  it("counts vegetables only on days that say", () => {
    const { produce } = build([
      day("2026-03-28", { vegetables: true, fruit: false }),
      day("2026-03-29", { vegetables: false, fruit: true }),
      day("2026-03-30"),
    ]);
    expect(produce).toEqual({
      vegetables: { reached: 1, known: 2 },
      fruit: { reached: 1, known: 2 },
    });
  });

  it("keeps a snack after midnight in the evening before", () => {
    const { timing } = build(
      recent(7, (date) => ({
        ...day(date),
        meals: [meal(date, "12:00", "lunch"), meal(date, "00:30", "snack")],
      })),
    );
    expect(timing).toEqual({ first: "12:00", last: "00:30", late_share: 50 });
  });

  it("puts the same food in different amounts together", () => {
    const eaten = (date: string, items: string[]) => day(date, { items });
    const { foods } = build([
      eaten("2026-03-28", ["白飯 1 碗", "滷蛋（半顆）"]),
      eaten("2026-03-29", ["白飯 半碗", "Rice 200 g"]),
      eaten("2026-03-30", ["白飯", "Rice about 1 cup"]),
    ]);
    expect(foods[0]).toEqual({ name: "白飯", count: 6 });
    expect(foods).toContainEqual({ name: "Rice", count: 4 });
    expect(foods).toContainEqual({ name: "滷蛋", count: 2 });
  });

  it("averages each weekday, Monday first", () => {
    const { by_weekday } = build([day("2026-03-30", { kcal: 700 })]);
    expect(by_weekday[0]).toMatchObject({ days: 1, kcal: 1400 });
    expect(by_weekday[1]).toMatchObject({ days: 0, kcal: 0 });
  });
});

describe("findings", () => {
  it("says so when someone eats steadily", () => {
    expect(build(recent(10)).findings).toEqual([{ kind: "steady", reached: 10, known: 10 }]);
  });

  it("counts only days on which both amounts were close", () => {
    let i = 0;
    const days = recent(10, (date) => {
      i++;
      if (i <= 2) return day(date, { kcal: 500 });
      return i <= 4 ? day(date, { protein_g: 20 }) : day(date);
    });
    expect(kinds(days)).not.toContain("steady"); // 8 and 8 of 10, but only 6 together
  });

  it("finds too little food and protein", () => {
    const { findings } = build(recent(7, (date) => day(date, { kcal: 850, protein_g: 40 })));
    expect(findings).toContainEqual({ kind: "kcal_low", average: 1700, gap: 300 });
    expect(findings).toContainEqual({ kind: "protein_low", average: 80, gap: 20 });
  });

  it("finds weekends that differ", () => {
    const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00Z`).getUTCDay());
    const days = recent(21, (date) => day(date, { kcal: isWeekend(date) ? 800 : 1050 }));
    expect(build(days).findings).toContainEqual({ kind: "weekend_less", gap: 500 });
  });

  it("names the meal with the least protein", () => {
    const days = recent(7, (date) => ({
      ...day(date),
      meals: [...day(date).meals, meal(date, "08:00", "breakfast", { kcal: 100, protein_g: 8 })],
    }));
    expect(build(days).findings).toContainEqual({
      kind: "meal_protein",
      meal: "breakfast",
      average: 8,
      aim: 25,
    });
  });

  it("never lists more than four", () => {
    const poor = { kcal: 700, protein_g: 10, fat_g: 60, vegetables: false, fruit: false };
    expect(kinds(recent(14, (date) => day(date, poor)))).toHaveLength(4);
  });
});

describe("the page", () => {
  const views = [30, 91, 182, 364].map((range) => ({ range, trend: "kcal", point: null }));
  const tools = (words: Record<string, unknown>) => ({
    dayText: (date: Date) => date.toISOString().slice(0, 10),
    t: (key: string, ...values: unknown[]) => {
      const text = words[key];
      if (text === undefined) throw new Error(`no words for ${key}`);
      return typeof text === "function" ? text(...values) : String(text);
    },
  });

  it("has words for every amount of data, in both languages", () => {
    const weights = [1, 5, 9].map((ago) => ({ date: addDays(TODAY, -ago), weight_kg: 60 + ago }));
    for (const words of Object.values(TEXT))
      for (const view of views)
        for (const days of [[], recent(1), recent(3), recent(25)]) {
          const data = build(days, { range: view.range, weights });
          expect(insightsPage(data, view, tools(words))).not.toMatch(/undefined|NaN|Infinity/);
        }
  });

  it("has words for every finding", () => {
    const facts = { average: 1, gap: 2, aim: 3, reached: 4, known: 5, share: 6 };
    const all =
      "kcal_low kcal_high protein_low fat_high weekend_less weekend_more vegetables_low fruit_low late steady meal_protein";
    for (const words of Object.values(TEXT))
      for (const kind of all.split(" ")) {
        const finding = { kind, ...facts, ...(kind === "meal_protein" && { meal: "lunch" }) };
        const { title, text } = findingWords(finding, tools(words).t);
        expect(`${title} ${text}`, kind).not.toMatch(/undefined|NaN/);
      }
  });

  it("never treats names as markup", () => {
    const name = "<img src=x>";
    const data = build(recent(7, (date) => day(date, { name, items: [name] })));
    const [view] = views;
    expect(insightsPage(data, view, tools(TEXT.zh))).not.toContain("<img");
  });
});

describe("over HTTP", () => {
  const get = (query: string, key = READ_KEY) =>
    SELF.fetch(`https://test/api/v1/insights${query}`, {
      headers: { Authorization: `Bearer ${key}` },
    });

  it("answers for the offered ranges only", async () => {
    const answer = await get("?days=91");
    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ range: 91, days_logged: 0 });
    for (const query of ["", "?days=0", "?days=31", "?days=100000", "?days=x"])
      expect((await get(query)).status, query).toBe(400);
  });

  it("keeps people apart", async () => {
    const as = (userId: string) =>
      new Actions(
        env.DB,
        { userId, name: "web", scope: "write", language: "zh" },
        () => new Date(`${TODAY}T13:00:00+08:00`),
      );
    await as(OWNER).logMeal({
      request_id: "only-mine",
      name: "便當",
      items: [],
      kcal: 700,
      protein_g: 30,
      fat_g: 20,
      carb_g: 90,
      confidence: "medium",
    } as unknown as Parameters<Actions["logMeal"]>[0]);
    expect((await as(OWNER).getInsights(30)).days_logged).toBe(1);
    expect((await as(OTHER).getInsights(30)).days_logged).toBe(0);
  });
});
