import { Actions } from "./actions";
import { handleApi, isApiPath } from "./api";
import { authenticate } from "./auth";
import { CODE_NAME, CODES_PATH, handleCodes } from "./codes";
import { connectionFor } from "./connect";
import { handleInvites, isInvitePath } from "./invites";
import { handleMcp } from "./mcp";
import { isSameOrigin, Sessions } from "./sessions";
import { handleSignIn } from "./sign-in";

export default {
  async fetch(request, env, ctx) {
    const { hostname, origin, pathname, protocol } = new URL(request.url);
    // Keys must never travel in plain text. Local development has no certificate.
    if (protocol !== "https:" && hostname !== "localhost" && hostname !== "127.0.0.1") {
      return Response.json({ error: "https_required" }, { status: 403 });
    }
    if (pathname === "/health" && request.method === "GET") {
      return Response.json({ ok: true });
    }
    if (pathname === "/mcp") {
      // A person's own key, or else a token from signing in. The latter also explains how to sign in.
      const caller = await authenticate(request, env.DB);
      return caller
        ? handleMcp(request, new Actions(env.DB, caller), caller)
        : connectionFor(origin).mcp.fetch(request, env, ctx);
    }
    if (isApiPath(pathname)) return api(request, env);
    if (pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return connectionFor(origin).mcp.fetch(request, env, ctx);
    }
    if (pathname === "/oauth/token" || pathname.startsWith("/.well-known/")) {
      return connectionFor(origin).signIn.fetch(request, env, ctx);
    }
    return (
      (await handleSignIn(request, env)) ?? Response.json({ error: "not_found" }, { status: 404 })
    );
  },
} satisfies ExportedHandler<Env>;

/** For apps with a key, and for our own page with its sign-in cookie. */
async function api(request: Request, env: Env): Promise<Response> {
  const usesKey = request.headers.has("Authorization");
  const caller = usesKey
    ? await authenticate(request, env.DB)
    : await new Sessions(env.DB).find(request);
  if (!caller) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }
  // Another site can make a browser send the cookie, but cannot fake where the request came from.
  if (!usesKey && request.method !== "GET" && !isSameOrigin(request)) {
    return Response.json({ error: "wrong_origin" }, { status: 403 });
  }
  // Only for the person at the page: an agent that holds their key cannot let anyone in, and a
  // code is for logging meals at /mcp only.
  const makesCodes = new URL(request.url).pathname === CODES_PATH;
  const pageOnly = makesCodes || isInvitePath(request);
  if (usesKey && (pageOnly || caller.name === CODE_NAME)) {
    return Response.json({ error: "not_for_keys" }, { status: 403 });
  }
  if (makesCodes) return handleCodes(request, env.DB, caller.userId);
  if (pageOnly) return handleInvites(request, env, caller.userId);
  return handleApi(request, new Actions(env.DB, caller));
}
