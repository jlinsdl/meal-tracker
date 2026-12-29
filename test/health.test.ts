import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

it("reports that the service is up", async () => {
  const response = await SELF.fetch("https://example.com/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

it("returns 404 for unknown paths", async () => {
  const response = await SELF.fetch("https://example.com/nope");
  expect(response.status).toBe(404);
});
