import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Actions } from "../src/actions";
import { newMeal, preferences } from "../src/schema";
import { proteinPerMeal } from "../web/plan.js";
import { OTHER, OWNER } from "./keys";

const NOW = "2026-03-10T13:00:00+08:00"; // a Tuesday
const as = (userId = OWNER, now = NOW) =>
  new Actions(env.DB, { userId, name: "web", scope: "write", language: "zh" }, () => new Date(now));
const YESTERDAY = "2026-03-09";

let count = 0;
const eat = (time: string, more: object = {}, actions = as()) =>
  actions.logMeal(
    newMeal.parse({
      request_id: `request-${++count}`,
      name: "便當",
      kcal: 700,
      protein_g: 30,
      fat_g: 20,
      carb_g: 90,
      confidence: "medium",
      eaten_at: `${time}:00+08:00`,
      ...more,
    }),
  );
const prefer = (choice: object, userId = OWNER) =>
  as(userId).setPreferences(preferences.parse(choice));

describe("whole days", () => {
  const status = async (date = YESTERDAY) => {
    const { complete, missed } = await as().getDay(date);
    return { complete, missed };
  };

  it("needs lunch and dinner until the person says otherwise", async () => {
    await eat("2026-03-09T12:00");
    expect(await status()).toEqual({ complete: false, missed: ["dinner"] });
    await eat("2026-03-09T18:30");
    expect(await status()).toEqual({ complete: true, missed: [] });
  });

  it("follows the person's own usual meals", async () => {
    await eat("2026-03-09T12:00");
    await prefer({ usual_meals: ["lunch"] });
    expect((await status()).complete).toBe(true);
    await prefer({ usual_meals: ["dinner", "breakfast", "dinner"] });
    expect((await status()).missed).toEqual(["breakfast", "dinner"]);
    await prefer({ usual_meals: [] });
    expect((await status()).complete).toBe(true);
  });

  it("believes the person over the rule, either way", async () => {
    await eat("2026-03-09T12:00");
    await as().markDay(YESTERDAY, true);
    expect(await status()).toEqual({ complete: true, missed: [] });
    await as().markDay(YESTERDAY, false);
    expect((await status()).complete).toBe(false);
  });

  it("does not count today before it is over", async () => {
    await eat("2026-03-10T12:00");
    await eat("2026-03-10T12:50", { meal_type: "dinner" });
    expect((await status("2026-03-10")).complete).toBe(false);
  });

  it("cannot mark a day without meals, or one still to come", async () => {
    await expect(as().markDay(YESTERDAY, true)).rejects.toMatchObject({ code: "nothing_logged" });
    await expect(as().markDay("2026-03-11", true)).rejects.toMatchObject({
      code: "date_in_future",
    });
  });

  it("leaves unfinished days out of the week's average", async () => {
    for (const day of ["02", "03", "04"]) {
      await eat(`2026-03-${day}T12:00`, { kcal: 1000 });
      await eat(`2026-03-${day}T18:00`, { kcal: 1000 });
    }
    await eat("2026-03-05T12:00", { kcal: 300 });
    expect(await as().getWeek("2026-03-05")).toMatchObject({
      days_logged: 4,
      days_complete: 3,
      average_kcal: 2000,
    });
  });
});

describe("asking about a missing meal", () => {
  const today = "2026-03-10T08:00";
  const question = async (more?: object) => (await eat(today, more)).ask_about_yesterday;

  it("asks with the first meal of the day only", async () => {
    await eat("2026-03-09T12:00");
    expect(await question()).toEqual({ date: YESTERDAY, not_logged: ["dinner"] });
    expect(await question()).toBeUndefined();
  });

  it("stays quiet when yesterday was whole, confirmed or empty", async () => {
    expect(await question()).toBeUndefined();
    await env.DB.prepare("DELETE FROM meals").run();
    await eat("2026-03-09T12:00");
    await as().markDay(YESTERDAY, true);
    expect(await question()).toBeUndefined();
  });

  it("stays quiet when the person does not want to be asked", async () => {
    await prefer({ ask_missed: false });
    await eat("2026-03-09T12:00");
    expect(await question()).toBeUndefined();
  });

  it("does not ask while an earlier day is being filled in", async () => {
    await eat("2026-03-08T12:00");
    expect((await eat("2026-03-09T12:00")).ask_about_yesterday).toBeUndefined();
  });
});

describe("vegetables and fruit", () => {
  const missing = async () => (await as().getStatus("2026-03-10")).missing_foods;

  it("tells what the day still lacks", async () => {
    await eat("2026-03-10T08:00", { vegetables: false, fruit: true });
    expect(await missing()).toEqual(["vegetables"]);
    await eat("2026-03-10T12:00", { vegetables: true, fruit: false });
    await eat("2026-03-10T12:30", { vegetables: true, fruit: false });
    expect(await missing()).toEqual([]);
  });

  it("does not take unknown for none", async () => {
    const { meal } = await eat("2026-03-10T08:00");
    expect(meal).toMatchObject({ vegetables: null, fruit: null });
    expect(await missing()).toEqual(["vegetables"]);
    const { meal: changed } = await as().updateMeal(meal.id, { fruit: false });
    expect(changed).toMatchObject({ vegetables: null, fruit: false });
    expect(await missing()).toEqual(["vegetables", "fruit"]);
  });
});

describe("protein in each meal", () => {
  it("spreads the target over the usual meals and a snack", () => {
    const all = ["breakfast", "lunch", "dinner"];
    expect(proteinPerMeal(120, null)).toBe(30);
    expect(proteinPerMeal(120, [])).toBe(30);
    expect(proteinPerMeal(120, all)).toBe(30);
    expect(proteinPerMeal(120, ["lunch", "dinner"])).toBe(40);
    expect(proteinPerMeal(120, ["dinner"])).toBe(40);
  });

  it("counts the meals that reach it, as shown", async () => {
    // 100 g a day is 25 g a meal.
    await eat("2026-03-09T12:00", { protein_g: 24.6 });
    await eat("2026-03-09T18:00", { protein_g: 24.4 });
    const { log } = await as().getOverview();
    expect(log?.days.at(-2)).toMatchObject({ date: YESTERDAY, protein_meals: 1, complete: true });
  });
});

describe("correcting records", () => {
  it("shows one day with its weight, and removes the weight", async () => {
    await eat("2026-03-09T12:00");
    await as().logWeight(70.4, YESTERDAY);
    expect(await as().getDay(YESTERDAY)).toMatchObject({
      weight_kg: 70.4,
      totals: { kcal: 700 },
      targets: { kcal: 2000 },
    });
    await as().deleteWeight(YESTERDAY);
    expect((await as().getDay(YESTERDAY)).weight_kg).toBeNull();
    await expect(as().deleteWeight(YESTERDAY)).rejects.toMatchObject({ status: 404 });
  });

  it("never reaches another person's days, weights or habits", async () => {
    await eat("2026-03-09T12:00", {}, as(OTHER));
    await as(OTHER).logWeight(55, YESTERDAY);
    await prefer({ usual_meals: ["breakfast"], ask_missed: false });
    await eat("2026-03-09T12:00");
    await as().markDay(YESTERDAY, true);
    await expect(as().deleteWeight(YESTERDAY)).rejects.toMatchObject({ status: 404 });
    expect(await as(OTHER).getDay(YESTERDAY)).toMatchObject({
      weight_kg: 55,
      complete: false,
      missed: ["dinner"],
    });
    expect(await as(OTHER).getAccount()).toMatchObject({ usual_meals: null, ask_missed: true });
  });
});
