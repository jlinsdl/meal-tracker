import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { DISABLED_KEY, READ_KEY, WRITE_KEY } from "./keys";

const lunch = {
  request_id: "meal-0001",
  name: "雞腿便當",
  items: ["雞腿 1 支", "白飯 1 碗"],
  kcal: 700,
  protein_g: 30,
  fat_g: 25,
  carb_g: 90,
  confidence: "medium",
  eaten_at: "2026-03-10T12:35:00+08:00",
};

async function send(method: string, path: string, body?: unknown, key: string | null = WRITE_KEY) {
  const response = await SELF.fetch(`https://example.com/api/v1/${path}`, {
    method,
    headers: key === null ? {} : { Authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it expects
  return { status: response.status, body: (await response.json()) as any };
}

const mealCount = async () =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM meals").first<{ n: number }>())?.n;

describe("keys", () => {
  it.each([
    ["no key", null],
    ["a wrong key", "wrong"],
    ["a disabled key", DISABLED_KEY],
  ])("refuses %s", async (_label, key) => {
    expect((await send("GET", "status", undefined, key)).status).toBe(401);
    expect((await send("POST", "meals", lunch, key)).status).toBe(401);
    expect(await mealCount()).toBe(0);
  });

  it("lets a read-only key read but not write", async () => {
    const { body } = await send("POST", "meals", lunch);
    for (const [method, path, data] of [
      ["POST", "meals", { ...lunch, request_id: "meal-0002" }],
      ["PATCH", `meals/${body.meal.id}`, { kcal: 1 }],
      ["DELETE", `meals/${body.meal.id}`, undefined],
      ["PUT", "weights/2026-03-10", { weight_kg: 70 }],
    ] as const) {
      expect((await send(method, path, data, READ_KEY)).status).toBe(403);
    }
    const status = await send("GET", "status?date=2026-03-10", undefined, READ_KEY);
    expect(status).toMatchObject({ status: 200, body: { totals: { kcal: 700 } } });
  });
});

describe("meals", () => {
  it("logs a meal and answers with its time and what the day still lacks", async () => {
    const { status, body } = await send("POST", "meals", lunch);
    expect(status).toBe(201);
    expect(body).toMatchObject({
      result: "created",
      meal: { name: "雞腿便當", meal_type: "lunch", time: "2026-03-10 12:35", deleted: false },
      day: {
        date: "2026-03-10",
        meals_logged: 1,
        missing: { kcal: 1300, protein_g: 70, fat_g: 35, carb_g: 160 },
        exceeded: {},
      },
    });
  });

  it("uses the current time when none is given", async () => {
    const { eaten_at, ...now } = lunch;
    const before = Date.now();
    const { body } = await send("POST", "meals", now);
    const logged = Date.parse(`${body.meal.time.replace(" ", "T")}:00+08:00`);
    expect(Math.abs(logged - before)).toBeLessThan(2 * 60_000);
  });

  it("answers a retry without adding a meal", async () => {
    await send("POST", "meals", lunch);
    const retry = await send("POST", "meals", lunch);
    expect(retry).toMatchObject({ status: 200, body: { result: "already_logged" } });
    expect(await mealCount()).toBe(1);
  });

  it("corrects, deletes and restores a meal", async () => {
    const path = `meals/${(await send("POST", "meals", lunch)).body.meal.id}`;
    const kcal = (reply: Awaited<ReturnType<typeof send>>) => reply.body.day.totals.kcal;
    expect(kcal(await send("PATCH", path, { name: "排骨便當", kcal: 800 }))).toBe(800);
    expect(kcal(await send("DELETE", path))).toBe(0);
    expect(kcal(await send("PATCH", path, { restore: true }))).toBe(800);
  });

  it("lists meals between two dates", async () => {
    await send("POST", "meals", lunch);
    const { body } = await send("GET", "meals?from=2026-03-01&to=2026-03-31");
    expect(body.meals).toHaveLength(1);
    expect((await send("GET", "meals?from=2026-03-11&to=2026-03-31")).body.meals).toEqual([]);
  });
});

it("logs weight and says how many entries the week has", async () => {
  await send("PUT", "weights/2026-03-09", { weight_kg: 70 });
  const { body } = await send("PUT", "weights/2026-03-10", { weight_kg: 70.2 });
  expect(body).toMatchObject({
    date: "2026-03-10",
    weight_kg: 70.2,
    entries_this_week: 2,
    entries_needed_for_average: 3,
  });
  const week = await send("GET", "weeks/2026-03-10");
  expect(week.body).toMatchObject({ from: "2026-03-09", weight_entries: 2 });
});

describe("invalid requests", () => {
  it.each([
    ["negative energy", { kcal: -1 }],
    ["absurd energy", { kcal: 99999 }],
    ["text instead of a number", { protein_g: "many" }],
    ["an empty name", { name: " " }],
    ["an unknown field", { colour: "red" }],
    ["a time without offset", { eaten_at: "2026-03-10T12:35:00" }],
    ["a time in the future", { eaten_at: "2999-01-01T00:00:00Z" }],
  ])("refuses %s", async (_label, bad) => {
    const { status, body } = await send("POST", "meals", { ...lunch, ...bad });
    expect(status).toBe(400);
    expect(body.message).toBeTruthy();
    expect(await mealCount()).toBe(0);
  });

  it.each([
    ["POST", "meals", "{", 400],
    ["POST", "meals", "x".repeat(70_000), 413],
    ["PATCH", "meals/none", {}, 400],
    ["PATCH", "meals/none", { kcal: 1 }, 404],
    ["DELETE", "meals/none", undefined, 404],
    ["PUT", "weights/2026-03-10", { weight_kg: 5 }, 400],
    ["PUT", "weights/2999-01-01", { weight_kg: 70 }, 400],
    ["PUT", "weights/tomorrow", { weight_kg: 70 }, 400],
    ["GET", "status?date=2026-02-30", undefined, 400],
    ["GET", "meals", undefined, 400],
    ["GET", "meals?from=2026-01-01&to=2026-12-31", undefined, 400],
    ["GET", "nothing", undefined, 404],
    ["GET", "status/extra/path", undefined, 404],
  ] as const)("%s %s answers with an error", async (method, path, body, expected) => {
    expect((await send(method, path, body)).status).toBe(expected);
  });

  it("explains that targets are not set up yet", async () => {
    await env.DB.prepare("DELETE FROM settings").run();
    const { status, body } = await send("GET", "status");
    expect(status).toBe(503);
    expect(body.error).toBe("settings_missing");
  });
});
