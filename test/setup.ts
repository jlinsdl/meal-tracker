import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";
import { sha256Hex } from "../src/auth";
import { DISABLED_KEY, OTHER, OTHER_KEY, OWNER, READ_KEY, WRITE_KEY } from "./keys";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Every test starts from the same two made-up people, with targets and keys but no records.
beforeEach(async () => {
  const addKey = env.DB.prepare(
    "INSERT INTO api_keys (user_id, name, key_hash, scope, created_at, disabled_at) VALUES (?, ?, ?, ?, '2026-01-01', ?)",
  );
  const addSettings = env.DB.prepare(
    `INSERT INTO settings (user_id, start_weight_kg, start_date, goal_weight_kg, goal_date,
       updated_at)
     VALUES (?, 70, '2026-01-01', 72, '2026-06-01', '2026-01-01')`,
  );
  const addTargets = env.DB.prepare(
    `INSERT INTO targets (user_id, from_date, kcal, protein_g, fat_g, carb_g, updated_at)
     VALUES (?, '2026-01-01', ?, 100, 60, 250, '2026-01-01')`,
  );
  await env.DB.batch([
    // Everything a person has goes with them.
    env.DB.prepare("DELETE FROM users"),
    env.DB.prepare(
      `INSERT INTO users (id, google_id, role, created_at)
       VALUES (?, 'google-owner', 'owner', '2026-01-01'), (?, 'google-other', 'member', '2026-01-02')`,
    ).bind(OWNER, OTHER),
    addSettings.bind(OWNER),
    addSettings.bind(OTHER),
    addTargets.bind(OWNER, 2000),
    addTargets.bind(OTHER, 3000),
    addKey.bind(OWNER, "agent", await sha256Hex(WRITE_KEY), "write", null),
    addKey.bind(OWNER, "dashboard", await sha256Hex(READ_KEY), "read", null),
    addKey.bind(OWNER, "old", await sha256Hex(DISABLED_KEY), "write", "2026-02-01"),
    addKey.bind(OTHER, "agent", await sha256Hex(OTHER_KEY), "write", null),
  ]);
});
