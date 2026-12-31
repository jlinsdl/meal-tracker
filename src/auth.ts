export type Language = "zh" | "en";

const encoder = new TextEncoder();

export type Caller = { userId: string; name: string; scope: "read" | "write"; language: Language };

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Finds who is calling by the hash of their bearer key. Null means the key is not accepted. */
export async function authenticate(request: Request, db: D1Database): Promise<Caller | null> {
  const key = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!key) return null;
  return db
    .prepare(
      `SELECT k.user_id AS userId, k.name, k.scope, u.language FROM api_keys k JOIN users u ON u.id = k.user_id
       WHERE k.key_hash = ? AND k.disabled_at IS NULL AND u.disabled_at IS NULL`,
    )
    .bind(await sha256Hex(key))
    .first<Caller>();
}
