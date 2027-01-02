import { People } from "./people";

const PATH = "/api/v1/invites";

export const isInvitePath = (request: Request) => {
  const { pathname } = new URL(request.url);
  return pathname === PATH || pathname.startsWith(`${PATH}/`);
};

/** The owner's invite links: see, make and withdraw. */
export async function handleInvites(request: Request, env: Env, userId: string): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  const people = new People(env.DB);
  const role = await env.DB.prepare("SELECT role FROM users WHERE id = ?")
    .bind(userId)
    .first("role");
  if (role !== "owner") return Response.json({ error: "owner_only" }, { status: 403 });

  const id = pathname.slice(PATH.length + 1);
  if (request.method === "GET" && !id) return Response.json(await people.invites(userId));
  if (request.method === "POST" && !id) {
    const made = await people.invite(userId);
    if (!made) return Response.json({ error: "too_many_invites" }, { status: 422 });
    // Google refuses to sign people in inside LINE's own browser. With this, LINE opens another.
    const link = `${origin}/join?code=${made.code}&openExternalBrowser=1`;
    return Response.json({ id: made.id, link, expires_at: made.expires_at }, { status: 201 });
  }
  if (request.method === "DELETE" && id) {
    return Response.json({ withdrawn: await people.revokeInvite(userId, id) });
  }
  return Response.json({ error: "not_found" }, { status: 404 });
}
