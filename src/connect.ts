import { OAuthAuthorizationServer, OAuthResourceServer } from "@cloudflare/workers-oauth-provider";
import { Actions } from "./actions";
import type { Caller } from "./auth";
import { handleMcp } from "./mcp";

type Props = { userId: string };

export const SCOPES = ["meals", "offline_access"];
const HOUR = 3600;
const DAY = 24 * HOUR;

/**
 * Lets an app such as Claude connect by address alone: it sends the person here to sign in, then
 * holds a token that works only for that person's log. The address comes from the request, so the
 * service's own address never has to be written in this public repository.
 */
function createConnection(origin: string) {
  const resource = `${origin}/mcp`;
  const signIn = new OAuthAuthorizationServer<Env>({
    issuer: origin,
    resources: [resource],
    scopesSupported: SCOPES,
    // Apps identify themselves with a page on their own domain. Nobody can register freely.
    clientIdMetadataDocumentEnabled: true,
    accessTokenTTL: HOUR,
    refreshTokenIdleTTL: 180 * DAY,
  });
  const mcp = new OAuthResourceServer<Env, Props>({
    resourceMetadata: { resource, authorization_servers: [origin], resource_name: "snapeat" },
    requiredScopes: ["meals"],
    validateToken: (env) => (audience, token) => signIn.validateToken<Props>(audience, token, env),
    handler: {
      async fetch(request, env, ctx) {
        // Checked every time, so disabling a person takes effect at once.
        const caller = await env.DB.prepare(
          `SELECT id AS userId, 'connector' AS name, 'write' AS scope, language FROM users
           WHERE id = ? AND disabled_at IS NULL`,
        )
          .bind(ctx.props.userId)
          .first<Caller>();
        if (!caller) return Response.json({ error: "account_closed" }, { status: 403 });
        return handleMcp(request, new Actions(env.DB, caller), caller);
      },
    },
  });
  return { origin, signIn, mcp };
}

let current: ReturnType<typeof createConnection> | undefined;

export function connectionFor(origin: string) {
  if (current?.origin !== origin) current = createConnection(origin);
  return current;
}
