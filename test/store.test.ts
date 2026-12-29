import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { type NewMeal, Store } from "../src/store";

const store = new Store(env.DB, () => new Date("2026-03-10T13:00:00+08:00"));

const meal = (changes: Partial<NewMeal> = {}): NewMeal => ({
  request_id: "meal-0001",
  eaten_at: new Date("2026-03-10T12:35:00+08:00"),
  meal_type: "lunch",
  name: "雞腿便當",
  items: ["雞腿", "白飯", "青菜"],
  kcal: 700,
  protein_g: 30,
  fat_g: 25,
  carb_g: 90,
  confidence: "medium",
  note: null,
  ...changes,
});

const kcalOn = async (date: string) => (await store.dayStatus(date)).totals.kcal;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM meals"),
    env.DB.prepare("DELETE FROM weights"),
    env.DB.prepare(
      `INSERT OR REPLACE INTO settings (id, kcal_target, protein_target_g, fat_target_g,
         carb_target_g, start_weight_kg, start_date, goal_weight_kg, goal_date, updated_at)
       VALUES (1, 2000, 100, 60, 250, 70, '2026-01-01', 72, '2026-06-01', '2026-01-01')`,
    ),
  ]);
});

describe("meals", () => {
  it("stores a meal and reports what is missing that day", async () => {
    const { meal: saved, created } = await store.logMeal(meal(), "duet");
    expect(created).toBe(true);
    expect(saved).toMatchObject({ local_date: "2026-03-10", items: ["雞腿", "白飯", "青菜"] });
    expect(await store.dayStatus("2026-03-10")).toMatchObject({
      totals: { kcal: 700, protein_g: 30, fat_g: 25, carb_g: 90 },
      missing: { kcal: 1300, protein_g: 70, fat_g: 35, carb_g: 160 },
      exceeded: {},
    });
  });

  it("does not add a second meal when the same request is sent again", async () => {
    const first = await store.logMeal(meal(), "duet");
    const retry = await store.logMeal(meal(), "duet");
    expect(retry.created).toBe(false);
    expect(retry.meal.id).toBe(first.meal.id);
    expect(await kcalOn("2026-03-10")).toBe(700);
  });

  it("counts a snack before 4 am towards the previous day", async () => {
    await store.logMeal(meal({ eaten_at: new Date("2026-03-11T01:30:00+08:00") }), "duet");
    expect(await kcalOn("2026-03-10")).toBe(700);
    expect(await kcalOn("2026-03-11")).toBe(0);
  });

  it("changes only the given fields", async () => {
    const { meal: saved } = await store.logMeal(meal(), "duet");
    const updated = await store.updateMeal(saved.id, { name: "排骨便當", kcal: 800 });
    expect(updated).toMatchObject({ name: "排骨便當", kcal: 800, protein_g: 30 });
    expect((await store.listMeals("2026-03-10", "2026-03-10"))[0]).toEqual(updated);
  });

  it("moves the meal to another day when its time is corrected", async () => {
    const { meal: saved } = await store.logMeal(meal(), "duet");
    await store.updateMeal(saved.id, { eaten_at: new Date("2026-03-09T12:00:00+08:00") });
    expect(await kcalOn("2026-03-10")).toBe(0);
    expect(await kcalOn("2026-03-09")).toBe(700);
  });

  it("hides a deleted meal and brings it back when restored", async () => {
    const { meal: saved } = await store.logMeal(meal(), "duet");
    await store.deleteMeal(saved.id);
    expect(await kcalOn("2026-03-10")).toBe(0);
    await store.updateMeal(saved.id, { deleted: false });
    expect(await kcalOn("2026-03-10")).toBe(700);
  });

  it("returns null for a meal that does not exist", async () => {
    expect(await store.updateMeal("missing", { kcal: 1 })).toBeNull();
    expect(await store.deleteMeal("missing")).toBeNull();
  });
});

describe("weights", () => {
  it("keeps one weight per day", async () => {
    await store.logWeight("2026-03-10", 71, "duet");
    await store.logWeight("2026-03-10", 70.5, "duet");
    const { results } = await env.DB.prepare("SELECT local_date, weight_kg FROM weights").all();
    expect(results).toEqual([{ local_date: "2026-03-10", weight_kg: 70.5 }]);
  });

  it("reviews the week against two weeks earlier, ignoring the week between", async () => {
    for (const [date, kg] of [
      ["2026-02-23", 70],
      ["2026-02-25", 70],
      ["2026-03-01", 70],
      ["2026-03-04", 90],
      ["2026-03-09", 70.4],
      ["2026-03-11", 70.4],
      ["2026-03-15", 70.4],
    ] as const) {
      await store.logWeight(date, kg, "duet");
    }
    expect(await store.weekReview("2026-03-12")).toMatchObject({
      from: "2026-03-09",
      to: "2026-03-15",
      weight_entries: 3,
      average_weight_kg: 70.4,
      trend_kg_per_week: 0.2,
      advice: { kind: "keep" },
    });
  });
});

it("says so when the settings have not been filled in", async () => {
  await env.DB.prepare("DELETE FROM settings").run();
  await expect(store.dayStatus("2026-03-10")).rejects.toThrow("settings_missing");
});
