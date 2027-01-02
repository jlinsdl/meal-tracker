import { type Caller, randomCode, sha256Hex } from "./auth";

const COOKIE = "__Host-session";
/** The longest a browser keeps a cookie. Every visit starts it again. */
const DAYS = 400;
const DAY = 86_400_000;

export function readCookie(request: Request, name: string): string | null {
  for (const part of request.headers.get("Cookie")?.split("; ") ?? []) {
    if (part.startsWith(`${name}=`)) return part.slice(name.length + 1);
  }
  return null;
}

export const writeCookie = (name: string, value: string, seconds: number) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;

/** True when a request that changes something came from our own pages. */
export const isSameOrigin = (request: Request) =>
  request.headers.get("Origin") === new URL(request.url).origin;

/** Browsers that are signed in. */
export class Sessions {
  constructor(
    private readonly db: D1Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Returns the cookie that keeps this browser signed in. */
  async start(userId: string): Promise<string> {
    const token = randomCode();
    const now = this.now();
    await this.db.batch([
      this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now.toISOString()),
      this.db
        .prepare(
          "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        )
        .bind(
          await sha256Hex(token),
          userId,
          now.toISOString(),
          new Date(now.getTime() + DAYS * DAY).toISOString(),
        ),
    ]);
    return writeCookie(COOKIE, token, DAYS * 86_400);
  }

  async find(request: Request): Promise<Caller | null> {
    const token = readCookie(request, COOKIE);
    if (!token) return null;
    return this.db
      .prepare(
        `SELECT u.id AS userId, 'web' AS name, 'write' AS scope, u.language
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL`,
      )
      .bind(await sha256Hex(token), this.now().toISOString())
      .first<Caller>();
  }

  /**
   * Starts the time again for a browser in use, at most once a day, so that only signing out or a
   * very long absence ends it. Returns the cookie to send, or null when nothing has to change.
   */
  async renew(request: Request): Promise<string | null> {
    const token = readCookie(request, COOKIE);
    if (!token) return null;
    const now = this.now();
    const after = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
    const { meta } = await this.db
      .prepare(
        "UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at > ? AND expires_at < ?",
      )
      .bind(after(DAYS), await sha256Hex(token), now.toISOString(), after(DAYS - 1))
      .run();
    return meta.changes > 0 ? writeCookie(COOKIE, token, DAYS * 86_400) : null;
  }

  /** Returns the cookie that signs this browser out. */
  async end(request: Request): Promise<string> {
    const token = readCookie(request, COOKIE);
    if (token) {
      await this.db
        .prepare("DELETE FROM sessions WHERE token_hash = ?")
        .bind(await sha256Hex(token))
        .run();
    }
    return writeCookie(COOKIE, "", 0);
  }
}
