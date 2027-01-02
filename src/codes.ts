import { randomCode, sha256Hex } from "./auth";

export const CODES_PATH = "/api/v1/codes";
/**
 * Muse cannot introduce itself the way other agents do, so it gets a code to hold instead. Each
 * person has one at a time: a new one ends the one before.
 */
export const CODE_NAME = "muse";

/** Makes or ends the code of the person at the page. It is returned once; only its hash is kept. */
export async function handleCodes(request: Request, db: D1Database, userId: string) {
  const remove = db
    .prepare("DELETE FROM api_keys WHERE user_id = ? AND name = ?")
    .bind(userId, CODE_NAME);
  if (request.method === "DELETE") {
    await remove.run();
    return Response.json({ code_since: null });
  }
  if (request.method !== "POST") return Response.json({ error: "not_found" }, { status: 404 });
  const code = `snapeat_${randomCode()}`;
  const now = new Date().toISOString();
  await db.batch([
    remove,
    db
      .prepare(
        "INSERT INTO api_keys (user_id, name, key_hash, scope, created_at) VALUES (?, ?, ?, 'write', ?)",
      )
      .bind(userId, CODE_NAME, await sha256Hex(code), now),
  ]);
  return Response.json({ code, code_since: now }, { status: 201 });
}
