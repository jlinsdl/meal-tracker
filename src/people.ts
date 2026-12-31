import { randomCode, sha256Hex } from "./auth";

const INVITE_DAYS = 7;
const VALID = "revoked_at IS NULL AND used_at IS NULL AND expires_at > ?";

/** Who may use the service. Everyone except the owner comes in through an invite. */
export class People {
  constructor(
    private readonly db: D1Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Returns the code once; only its hash is kept. Null means this person may not invite. */
  async invite(ownerId: string): Promise<{ id: string; code: string; expires_at: string } | null> {
    const id = crypto.randomUUID();
    const code = randomCode();
    const now = this.now();
    const expires_at = new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString();
    const { meta } = await this.db
      .prepare(
        `INSERT INTO invites (id, code_hash, created_by, created_at, expires_at)
         SELECT ?, ?, id, ?, ? FROM users
         WHERE id = ? AND role = 'owner' AND disabled_at IS NULL`,
      )
      .bind(id, await sha256Hex(code), now.toISOString(), expires_at, ownerId)
      .run();
    return meta.changes > 0 ? { id, code, expires_at } : null;
  }

  /** True when an unused invite was withdrawn. */
  async revokeInvite(ownerId: string, inviteId: string): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `UPDATE invites SET revoked_at = ?
         WHERE id = ? AND created_by = ? AND used_at IS NULL AND revoked_at IS NULL`,
      )
      .bind(this.now().toISOString(), inviteId, ownerId)
      .run();
    return meta.changes > 0;
  }

  /**
   * Finds the person behind a Google account that has already been verified, or admits a new one
   * with an invite code. A code made for someone who already has data links the account to them.
   * Returns their id, or null when they may not come in.
   */
  async enter(googleId: string, code?: string): Promise<string | null> {
    const known = await this.find(googleId);
    if (known) return known.disabled_at === null ? known.id : null;
    if (!code) return null;

    // All statements run in one transaction, so two people can never share a code.
    const hash = await sha256Hex(code);
    const now = this.now().toISOString();
    const markUsed = this.db
      .prepare(
        `UPDATE invites SET used_at = ?, used_by = (SELECT id FROM users WHERE google_id = ?)
         WHERE code_hash = ? AND ${VALID} AND changes() > 0`,
      )
      .bind(now, googleId, hash, now);
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE OR IGNORE users SET google_id = ?
           WHERE google_id IS NULL AND disabled_at IS NULL
             AND id = (SELECT for_user FROM invites WHERE code_hash = ? AND ${VALID})`,
        )
        .bind(googleId, hash, now),
      markUsed,
      this.db
        .prepare(
          `INSERT INTO users (id, google_id, created_at)
           SELECT ?, ?, ? FROM invites
           WHERE code_hash = ? AND for_user IS NULL AND ${VALID}
           ON CONFLICT (google_id) DO NOTHING`,
        )
        .bind(crypto.randomUUID(), googleId, now, hash, now),
      markUsed,
    ]);
    return (await this.find(googleId))?.id ?? null;
  }

  private find(googleId: string) {
    return this.db
      .prepare("SELECT id, disabled_at FROM users WHERE google_id = ?")
      .bind(googleId)
      .first<{ id: string; disabled_at: string | null }>();
  }
}
