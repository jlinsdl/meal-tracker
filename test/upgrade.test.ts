import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { authenticate, sha256Hex } from "../src/auth";
import { Store } from "../src/store";

const all = async (query: string) => (await env.OLD_DB.prepare(query).all()).results;

it("gives everything from the one-person version to the owner, unchanged", async () => {
  await applyD1Migrations(env.OLD_DB, env.TEST_MIGRATIONS.slice(0, 2));
  await env.OLD_DB.batch([
    env.OLD_DB.prepare(
      `INSERT INTO settings VALUES (1, 2100, 110, 61, 270, 70.5, '2026-01-01', 72.5, '2026-06-01',
         'Asia/Taipei', 5, '2026-01-01')`,
    ),
    env.OLD_DB.prepare(
      `INSERT INTO meals VALUES
         ('m1', 'request-1', '2026-03-10T04:35:00.000Z', '2026-03-10', 'lunch', '雞腿便當', '["雞腿"]',
          700, 30, 25, 90, 'medium', '少飯', 'duet', '2026-03-10', '2026-03-10', NULL),
         ('m2', 'request-2', '2026-03-10T10:00:00.000Z', '2026-03-10', 'dinner', '牛肉麵', '[]',
          600, 28, 20, 80, 'low', NULL, 'duet', '2026-03-10', '2026-03-11', '2026-03-11')`,
    ),
    env.OLD_DB.prepare("INSERT INTO weights VALUES ('2026-03-10', 70.4, 'duet', '2026-03-10')"),
    env.OLD_DB.prepare("INSERT INTO api_keys VALUES ('duet', ?, 'write', '2026-01-01', NULL)").bind(
      await sha256Hex("existing-key"),
    ),
  ]);
  const tables = ["meals", "weights", "api_keys"];
  const before = await Promise.all(tables.map((table) => all(`SELECT * FROM ${table}`)));
  const [oldSettings] = await all("SELECT * FROM settings");

  await applyD1Migrations(env.OLD_DB, env.TEST_MIGRATIONS.slice(0, 3));

  const [owner, ...others] = await all("SELECT * FROM users");
  expect(others).toEqual([]);
  expect(owner).toMatchObject({ role: "owner", google_id: null, disabled_at: null });
  const after = await Promise.all(tables.map((table) => all(`SELECT * FROM ${table}`)));
  expect(after).toEqual(before.map((rows) => rows.map((row) => ({ ...row, user_id: owner?.id }))));
  const { id, ...settings } = oldSettings ?? {};
  expect(await all("SELECT * FROM settings")).toEqual([{ ...settings, user_id: owner?.id }]);

  // Targets then move to their own table and count from the first day.
  await applyD1Migrations(env.OLD_DB, env.TEST_MIGRATIONS.slice(0, 6));
  await env.OLD_DB.prepare(
    "INSERT INTO users (id, look, created_at) VALUES ('friend', 'dusk', '2026-02-01')",
  ).run();
  const meals = await all("SELECT * FROM meals");
  await applyD1Migrations(env.OLD_DB, env.TEST_MIGRATIONS);
  // Orbit takes the place of Porcelain. Any other choice stays, and so does every record.
  expect(await all("SELECT role, look FROM users ORDER BY role")).toEqual([
    { role: "member", look: "dusk" },
    { role: "owner", look: "orbit" },
  ]);
  expect(await all("SELECT * FROM meals")).toEqual(meals);
  const { kcal_target, protein_target_g, fat_target_g, carb_target_g, ...goal } = settings;
  expect(await all("SELECT * FROM settings")).toEqual([{ ...goal, user_id: owner?.id }]);
  expect(await all("SELECT * FROM targets")).toEqual([
    {
      user_id: owner?.id,
      from_date: "2026-01-01",
      kcal: 2100,
      protein_g: 110,
      fat_g: 61,
      carb_g: 270,
      updated_at: "2026-01-01",
    },
  ]);

  // The key already saved in Claude keeps working and sees the same day.
  const request = new Request("https://example.com/mcp", {
    headers: { Authorization: "Bearer existing-key" },
  });
  const caller = await authenticate(request, env.OLD_DB);
  expect(caller).toEqual({ userId: owner?.id, name: "duet", scope: "write", language: "zh" });
  expect(await new Store(env.OLD_DB, String(owner?.id)).dayStatus("2026-03-10")).toMatchObject({
    totals: { kcal: 700 },
    targets: { kcal: 2100 },
  });
});
