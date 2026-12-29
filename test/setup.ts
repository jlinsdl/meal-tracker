import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";
import { sha256Hex } from "../src/auth";
import { DISABLED_KEY, READ_KEY, WRITE_KEY } from "./keys";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Every test starts from the same made-up targets and keys, and no records.
beforeEach(async () => {
  const addKey = env.DB.prepare(
    "INSERT INTO api_keys (name, key_hash, scope, created_at, disabled_at) VALUES (?, ?, ?, '2026-01-01', ?)",
  );
  await env.DB.batch([
    env.DB.prepare("DELETE FROM meals"),
    env.DB.prepare("DELETE FROM weights"),
    env.DB.prepare("DELETE FROM api_keys"),
    env.DB.prepare(
      `INSERT OR REPLACE INTO settings (id, kcal_target, protein_target_g, fat_target_g,
         carb_target_g, start_weight_kg, start_date, goal_weight_kg, goal_date, updated_at)
       VALUES (1, 2000, 100, 60, 250, 70, '2026-01-01', 72, '2026-06-01', '2026-01-01')`,
    ),
    addKey.bind("agent", await sha256Hex(WRITE_KEY), "write", null),
    addKey.bind("dashboard", await sha256Hex(READ_KEY), "read", null),
    addKey.bind("old", await sha256Hex(DISABLED_KEY), "write", "2026-02-01"),
  ]);
});
