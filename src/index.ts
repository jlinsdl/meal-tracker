import { hasValidKey } from "./auth";
import { handleMcp } from "./mcp";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/health" && request.method === "GET") {
      return Response.json({ ok: true });
    }
    if (pathname === "/mcp") {
      if (!(await hasValidKey(request, env.CONNECTOR_KEY_HASH))) {
        return Response.json(
          { error: "unauthorized" },
          { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
        );
      }
      return handleMcp(request, env.DB);
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
