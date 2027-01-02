import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Account } from "../src/account";
import { AGENTS, planInput } from "../src/schema";
import { Store } from "../src/store";
import { OTHER, OTHER_KEY, OWNER, READ_KEY, WRITE_KEY } from "./keys";

async function send(key: string, method: string, path: string, body?: unknown) {
  const response = await SELF.fetch(`https://example.com/api/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it expects
  return { status: response.status, body: (await response.json()) as any };
}

const at = (day: string) => () => new Date(`${day}T13:00:00+08:00`);
const account = (day = "2026-03-10", id = OWNER) => new Account(env.DB, id, at(day));
const input = {
  height_cm: 165,
  weight_kg: 58,
  birth_year: 1997,
  sex: "female",
  activity: "sitting",
  sessions: 3,
  goal_weight_kg: 61,
  goal_date: "2026-09-06",
} as const;
const save = (changes: object = {}, day?: string) =>
  account(day).savePlan(planInput.parse({ ...input, ...changes }));

describe("plan", () => {
  it("works out the same targets as the page and saves everything", async () => {
    const saved = await save();
    expect(saved).toMatchObject({
      profile: { height_cm: 165, birth_year: 1997, sex: "female", activity: "sitting" },
      goal: {
        start_weight_kg: 58,
        start_date: "2026-03-10",
        goal_weight_kg: 61,
        goal_date: "2026-09-06",
        timezone: "Asia/Taipei",
        day_start_hour: 4,
      },
      weight_kg: 58,
      targets: { kcal: 2050, protein_g: 105, fat_g: 55, carb_g: 285 },
      kg_per_week: 0.12,
      warnings: [],
    });
    const { suggested, kg_per_week, warnings, ...stored } = saved;
    expect(await account().read()).toEqual(stored);
  });

  it("lets a new person make their first plan", async () => {
    await env.DB.prepare("INSERT INTO users (id, created_at) VALUES ('new', '2026-01-01')").run();
    const fresh = account("2026-03-10", "new");
    expect(await fresh.read()).toEqual({
      role: "member",
      code_since: null,
      language: "zh",
      look: "orbit",
      agent: "claude",
      usual_meals: null,
      ask_missed: true,
      profile: null,
      goal: null,
      weight_kg: null,
      targets: null,
    });
    const saved = await fresh.savePlan(planInput.parse({ ...input, timezone: "Europe/Paris" }));
    expect(saved).toMatchObject({ goal: { timezone: "Europe/Paris" }, weight_kg: 58 });
  });

  it("keeps targets the person set themselves", async () => {
    const saved = await save({ targets: { kcal: 2300, protein_g: 120 } });
    expect(saved.targets).toEqual({ kcal: 2300, protein_g: 120, fat_g: 55, carb_g: 285 });
    expect(saved.suggested.kcal).toBe(2050);
    expect(saved.warnings).toEqual(["nutrients_do_not_match_kcal"]);
  });

  it("warns about a fast pace without refusing it", async () => {
    expect((await save({ goal_date: "2026-05-10" })).warnings).toEqual(["fast_pace"]);
  });

  it("uses the old targets for earlier days and the new ones from today", async () => {
    await save({}, "2026-03-10");
    await save({ targets: { kcal: 2200 } }, "2026-03-20");
    await save({ targets: { kcal: 2250 } }, "2026-03-20");
    const store = new Store(env.DB, OWNER, at("2026-03-20"));
    const kcalOn = async (day: string) => (await store.dayStatus(day)).targets.kcal;
    expect(await kcalOn("2025-12-01")).toBe(2000);
    expect(await kcalOn("2026-03-09")).toBe(2000);
    expect(await kcalOn("2026-03-10")).toBe(2050);
    expect(await kcalOn("2026-03-19")).toBe(2050);
    expect(await kcalOn("2026-03-20")).toBe(2250);
  });

  it("keeps the starting point until the goal itself changes", async () => {
    await save();
    const later = await save({ weight_kg: 59, sessions: 4 }, "2026-04-10");
    expect(later.goal).toMatchObject({ start_weight_kg: 58, start_date: "2026-03-10" });
    expect(later.weight_kg).toBe(59);
    const { results } = await env.DB.prepare("SELECT local_date, weight_kg FROM weights").all();
    expect(results).toContainEqual({ local_date: "2026-04-10", weight_kg: 59 });
    const changed = await save({ weight_kg: 59, goal_weight_kg: 62 }, "2026-04-11");
    expect(changed.goal).toMatchObject({ start_weight_kg: 59, start_date: "2026-04-11" });
  });

  it.each([
    ["age", { birth_year: 2009 }],
    ["height", { height_cm: 90 }],
    ["weight", { weight_kg: 20 }],
    ["goalWeight", { goal_weight_kg: 300 }],
    ["underweight", { goal_weight_kg: 50 }],
    ["tooSoon", { goal_date: "2026-03-23" }],
    ["tooSoon", { goal_date: "2026-03-10" }],
    ["tooSoon", { goal_date: "2020-01-01" }],
    ["lowKcal", { weight_kg: 80, goal_weight_kg: 55, goal_date: "2026-05-10" }],
    ["lowKcal", { targets: { kcal: 1200 } }],
    ["highKcal", { goal_weight_kg: 90, goal_date: "2026-04-10" }],
    ["highKcal", { targets: { kcal: 9000 } }],
    ["zero", { targets: { fat_g: 0 } }],
  ])("refuses an unsafe or impossible plan and saves nothing: %s %o", async (code, changes) => {
    const before = await account().read();
    await expect(save(changes)).rejects.toMatchObject({ problem: { code } });
    expect(await account().read()).toEqual(before);
  });

  it("stops weekly advice at resting energy once the person is known", async () => {
    await env.DB.prepare("UPDATE users SET usual_meals = '[\"lunch\"]' WHERE id = ?")
      .bind(OWNER)
      .run();
    await save({ goal_weight_kg: 55, targets: { kcal: 1400 } }, "2026-02-01");
    const store = new Store(env.DB, OWNER, at("2026-03-15"));
    for (const day of ["02-23", "02-24", "02-25", "03-09", "03-10", "03-11"]) {
      await store.logWeight(`2026-${day}`, 58, "duet");
    }
    for (const day of ["09", "10", "11"]) {
      const meal = {
        request_id: `meal-${day}`,
        eaten_at: new Date(`2026-03-${day}T12:00:00+08:00`),
        meal_type: "lunch",
        name: "便當",
        items: [],
        kcal: 1400,
        protein_g: 90,
        fat_g: 40,
        carb_g: 170,
        confidence: "high",
        vegetables: null,
        fruit: null,
        note: null,
      } as const;
      await store.logMeal({ ...meal, items: [] }, "duet");
    }
    expect((await store.weekReview("2026-03-15")).advice).toEqual({ kind: "at_safe_minimum" });
  });
});

describe("over HTTP", () => {
  // Far enough ahead to stay valid whenever the tests run.
  const goal_date = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);

  it("saves a plan for the caller only", async () => {
    const other = await send(OTHER_KEY, "GET", "me");
    const saved = await send(WRITE_KEY, "PUT", "plan", { ...input, goal_date });
    expect(saved.status).toBe(200);
    expect((await send(WRITE_KEY, "GET", "me")).body.goal.goal_date).toBe(goal_date);
    expect(await send(OTHER_KEY, "GET", "me")).toEqual(other);
  });

  it("explains a refused plan in a way the page can put into words", async () => {
    const { status, body } = await send(WRITE_KEY, "PUT", "plan", {
      ...input,
      goal_date,
      goal_weight_kg: 45,
    });
    expect(status).toBe(422);
    expect(body).toMatchObject({
      error: "plan_problem",
      problem: { code: "underweight", lowest: 50.4 },
    });
  });

  it.each([
    { sex: "x" },
    { sessions: 8 },
    { goal_date: "soon" },
    { timezone: "Mars/Base" },
    { targets: { kcal: 2000.5 } },
    { extra: 1 },
  ])("refuses malformed input %o", async (changes) => {
    const { status } = await send(WRITE_KEY, "PUT", "plan", { ...input, goal_date, ...changes });
    expect(status).toBe(400);
  });

  it("remembers language and look for each person", async () => {
    expect((await send(WRITE_KEY, "PATCH", "me", { look: "dusk" })).body).toMatchObject({
      language: "zh",
      look: "dusk",
    });
    await send(WRITE_KEY, "PATCH", "me", { language: "en" });
    expect((await send(READ_KEY, "GET", "me")).body).toMatchObject({
      language: "en",
      look: "dusk",
    });
    expect((await send(OTHER_KEY, "GET", "me")).body).toMatchObject({
      language: "zh",
      look: "orbit",
    });
    expect((await send(WRITE_KEY, "PATCH", "me", { look: "neon" })).status).toBe(400);
  });

  it("remembers which agent each person uses", async () => {
    expect((await send(READ_KEY, "GET", "me")).body).toMatchObject({ agent: "claude" });
    for (const agent of AGENTS)
      expect((await send(WRITE_KEY, "PATCH", "me", { agent })).body).toMatchObject({ agent });
    expect((await send(OTHER_KEY, "GET", "me")).body).toMatchObject({ agent: "claude" });
    expect((await send(WRITE_KEY, "PATCH", "me", { agent: "hal" })).status).toBe(400);
  });

  it("does not let a read-only key change anything", async () => {
    expect((await send(READ_KEY, "PATCH", "me", { look: "dusk" })).status).toBe(403);
    expect((await send(READ_KEY, "PUT", "plan", { ...input, goal_date })).status).toBe(403);
    expect((await account("2026-03-10", OTHER).read()).look).toBe("orbit");
  });
});
