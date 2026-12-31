import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../src/auth";
import { People } from "../src/people";
import { Store } from "../src/store";
import { OTHER, OTHER_KEY, OWNER, READ_KEY, WRITE_KEY } from "./keys";

const DATE = "2026-03-10";
const lunch = {
  request_id: "meal-0001",
  name: "雞腿便當",
  kcal: 700,
  protein_g: 30,
  fat_g: 25,
  carb_g: 90,
  confidence: "medium",
  eaten_at: "2026-03-10T12:35:00+08:00",
};

async function send(key: string, method: string, path: string, body?: unknown) {
  const response = await SELF.fetch(`https://example.com/api/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it expects
  return { status: response.status, body: (await response.json()) as any };
}

describe("keeping people apart", () => {
  it("never shows one person's meals, weights or targets to another", async () => {
    await send(WRITE_KEY, "POST", "meals", lunch);
    for (const day of ["2026-03-09", "2026-03-10", "2026-03-11"]) {
      await send(WRITE_KEY, "PUT", `weights/${day}`, { weight_kg: 70 });
    }
    const status = await send(OTHER_KEY, "GET", `status?date=${DATE}`);
    expect(status.body).toMatchObject({ meals: [], totals: { kcal: 0 }, targets: { kcal: 3000 } });
    expect((await send(OTHER_KEY, "GET", `meals?from=${DATE}&to=${DATE}`)).body.meals).toEqual([]);
    expect((await send(OTHER_KEY, "GET", `weeks/${DATE}`)).body).toMatchObject({
      weight_entries: 0,
      days_logged: 0,
    });
    const mine = await send(READ_KEY, "GET", `status?date=${DATE}`);
    expect(mine.body).toMatchObject({ totals: { kcal: 700 }, targets: { kcal: 2000 } });
  });

  it("never lets one person change, delete or restore another's meal", async () => {
    const { id } = (await send(WRITE_KEY, "POST", "meals", lunch)).body.meal;
    const before = await env.DB.prepare("SELECT * FROM meals WHERE id = ?").bind(id).first();
    expect((await send(OTHER_KEY, "PATCH", `meals/${id}`, { kcal: 1 })).status).toBe(404);
    expect((await send(OTHER_KEY, "PATCH", `meals/${id}`, { restore: true })).status).toBe(404);
    expect((await send(OTHER_KEY, "DELETE", `meals/${id}`)).status).toBe(404);
    expect(await env.DB.prepare("SELECT * FROM meals WHERE id = ?").bind(id).first()).toEqual(
      before,
    );
  });

  it("keeps meals apart even when two people send the same request id", async () => {
    const mine = await send(WRITE_KEY, "POST", "meals", lunch);
    const theirs = await send(OTHER_KEY, "POST", "meals", { ...lunch, name: "牛肉麵", kcal: 600 });
    expect([mine.status, theirs.status]).toEqual([201, 201]);
    expect(theirs.body.meal.name).toBe("牛肉麵");
    expect(theirs.body.day.totals.kcal).toBe(600);
    expect((await send(WRITE_KEY, "GET", `status?date=${DATE}`)).body.totals.kcal).toBe(700);
  });

  it("keeps weights of the same day apart", async () => {
    await send(WRITE_KEY, "PUT", `weights/${DATE}`, { weight_kg: 70 });
    await send(OTHER_KEY, "PUT", `weights/${DATE}`, { weight_kg: 55 });
    const { results } = await env.DB.prepare(
      "SELECT user_id, weight_kg FROM weights ORDER BY weight_kg",
    ).all();
    expect(results).toEqual([
      { user_id: OTHER, weight_kg: 55 },
      { user_id: OWNER, weight_kg: 70 },
    ]);
  });

  it("never puts the internal user id in an answer", async () => {
    const { body } = await send(WRITE_KEY, "POST", "meals", lunch);
    expect(JSON.stringify(body)).not.toMatch(/user/);
  });

  it("limits every query about a person to that person", async () => {
    const { default: store } = await import("../src/store.ts?raw");
    const { default: account } = await import("../src/account.ts?raw");
    const queriesIn = (source: string) => [
      ...source.matchAll(/[`"]\s*((?:SELECT|INSERT|UPDATE|DELETE)\b[^`"]*)[`"]/g),
    ];
    expect([queriesIn(store).length, queriesIn(account).length]).toEqual([16, 10]);
    for (const [, query] of [...queriesIn(store), ...queriesIn(account)]) {
      expect(query).toMatch(/user_id|\busers\b.* WHERE id = \?/s);
    }
  });

  it("stops every key of a person who was disabled, and nobody else's", async () => {
    await env.DB.prepare("UPDATE users SET disabled_at = '2026-03-01' WHERE id = ?")
      .bind(OTHER)
      .run();
    expect((await send(OTHER_KEY, "GET", "status")).status).toBe(401);
    expect((await send(WRITE_KEY, "GET", "status")).status).toBe(200);
  });

  it("removes everything a person had, and nothing of anyone else's", async () => {
    await send(WRITE_KEY, "POST", "meals", lunch);
    await send(OTHER_KEY, "POST", "meals", lunch);
    await send(OTHER_KEY, "PUT", `weights/${DATE}`, { weight_kg: 55 });
    await send(OTHER_KEY, "PUT", `days/${DATE}`, { complete: true });
    await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(OTHER).run();
    for (const table of ["settings", "targets", "meals", "weights", "api_keys", "days"]) {
      const { results } = await env.DB.prepare(`SELECT DISTINCT user_id FROM ${table}`).all();
      expect(results, table).toEqual(
        ["weights", "days"].includes(table) ? [] : [{ user_id: OWNER }],
      );
    }
  });
});

describe("invites", () => {
  let now = new Date("2026-03-10T12:00:00Z");
  const people = new People(env.DB, () => now);
  const invite = async () => {
    now = new Date("2026-03-10T12:00:00Z");
    const made = await people.invite(OWNER);
    if (!made) throw new Error("the owner could not invite");
    return made;
  };
  const headCount = async () =>
    (await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>())?.n;

  it("admits one new person, who starts with nothing", async () => {
    const { code } = await invite();
    const id = await people.enter("google-new", code);
    expect(id).toBeTruthy();
    expect(await env.DB.prepare("SELECT role FROM users WHERE id = ?").bind(id).first("role")).toBe(
      "member",
    );
    await expect(new Store(env.DB, String(id)).dayStatus(DATE)).rejects.toThrow("settings_missing");
  });

  it("recognises people who are already in, without using up an invite", async () => {
    const { code } = await invite();
    expect(await people.enter("google-owner")).toBe(OWNER);
    expect(await people.enter("google-other", code)).toBe(OTHER);
    expect(await people.enter("google-new", code)).toBeTruthy();
  });

  it("works once, even when two people use the code at the same moment", async () => {
    const { code } = await invite();
    const entered = await Promise.all([
      people.enter("google-a", code),
      people.enter("google-b", code),
    ]);
    expect(entered.filter(Boolean)).toHaveLength(1);
    expect(await headCount()).toBe(3);
  });

  it("refuses no code, a wrong code, an expired code and a withdrawn code", async () => {
    expect(await people.enter("google-new")).toBeNull();
    expect(await people.enter("google-new", "wrong")).toBeNull();
    const old = await invite();
    now = new Date("2026-03-17T12:00:01Z");
    expect(await people.enter("google-new", old.code)).toBeNull();
    const withdrawn = await invite();
    expect(await people.revokeInvite(OWNER, withdrawn.id)).toBe(true);
    expect(await people.enter("google-new", withdrawn.code)).toBeNull();
    expect(await headCount()).toBe(2);
  });

  it("refuses a disabled person, even with a new invite", async () => {
    await env.DB.prepare("UPDATE users SET disabled_at = '2026-03-01' WHERE id = ?")
      .bind(OTHER)
      .run();
    const { code } = await invite();
    expect(await people.enter("google-other")).toBeNull();
    expect(await people.enter("google-other", code)).toBeNull();
  });

  it("links a Google account to existing data once, and only when there is none yet", async () => {
    const link = async (code: string) =>
      env.DB.prepare(
        `INSERT INTO invites (id, code_hash, created_by, for_user, created_at, expires_at)
         VALUES (?, ?, ?, ?, '2026-03-10', '2026-03-11')`,
      )
        .bind(crypto.randomUUID(), await sha256Hex(code), OWNER, OWNER)
        .run();
    now = new Date("2026-03-10T12:00:00Z");
    await link("taken");
    expect(await people.enter("google-thief", "taken")).toBeNull();
    expect(await people.enter("google-owner")).toBe(OWNER);

    await env.DB.prepare("UPDATE users SET google_id = NULL WHERE id = ?").bind(OWNER).run();
    await link("fresh");
    expect(await people.enter("google-mine", "fresh")).toBe(OWNER);
    expect(await people.enter("google-mine")).toBe(OWNER);
    expect(await people.enter("google-late", "fresh")).toBeNull();
    expect(await headCount()).toBe(2);
  });

  it("only lets the owner invite or withdraw", async () => {
    expect(await people.invite(OTHER)).toBeNull();
    const { id } = await invite();
    expect(await people.revokeInvite(OTHER, id)).toBe(false);
  });

  it("never stores the code itself", async () => {
    const { code } = await invite();
    expect(code).toMatch(/^[\w-]{43}$/);
    const { results } = await env.DB.prepare("SELECT * FROM invites").all();
    expect(JSON.stringify(results)).not.toContain(code);
  });
});
