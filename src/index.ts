import { hasValidKey } from "./auth";
import { handleMcp } from "./mcp";

export default {
  async fetch(request, env) {
    const { hostname, pathname, protocol } = new URL(request.url);
    // Keys must never travel in plain text. Local development has no certificate.
    if (protocol !== "https:" && hostname !== "localhost" && hostname !== "127.0.0.1") {
      return Response.json({ error: "https_required" }, { status: 403 });
    }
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
