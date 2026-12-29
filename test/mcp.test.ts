import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

type RpcReply = {
  result?: {
    tools?: { name: string }[];
    content?: { text: string }[];
    isError?: boolean;
    serverInfo?: { name: string };
    instructions?: string;
  };
  error?: { message: string };
};

function post(method: string, params: object, key: string | null = env.TEST_KEY) {
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  });
  if (key !== null) headers.set("Authorization", `Bearer ${key}`);
  return SELF.fetch("https://example.com/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

async function call(method: string, params: object = {}): Promise<RpcReply> {
  const response = await post(method, params);
  expect(response.status).toBe(200);
  const body = await response.text();
  const event = body.match(/^data: (\{.*\})$/m);
  return JSON.parse(event?.[1] ?? body);
}

const meal = { request_id: "meal-0001", dish: "雞腿便當", kcal: 780, protein_g: 34 };
const log = (args: object) => call("tools/call", { name: "log_test", arguments: args });
const rows = () =>
  env.DB.prepare("SELECT request_id, dish, kcal, protein_g FROM connection_tests").all();

describe("authentication", () => {
  it("refuses unencrypted requests even with the right key", async () => {
    const response = await SELF.fetch("http://example.com/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.TEST_KEY}` },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "https_required" });
  });

  it.each([
    ["no key", null],
    ["a wrong key", "wrong"],
    ["an empty key", ""],
  ])("rejects %s", async (_name, key) => {
    const response = await post("tools/call", { name: "log_test", arguments: meal }, key);
    expect(response.status).toBe(401);
    await response.body?.cancel();
    expect((await rows()).results).toEqual([]);
  });
});

describe("MCP", () => {
  it("completes the handshake an assistant starts with", async () => {
    const reply = await call("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(reply.result?.serverInfo?.name).toBe("meal-tracker");
    expect(reply.result?.instructions).toContain("A photo of food with no text");
  });

  it("offers only the test tool", async () => {
    const reply = await call("tools/list");
    expect(reply.result?.tools?.map((tool) => tool.name)).toEqual(["log_test"]);
  });

  it("stores a meal and reports it back", async () => {
    const reply = await log(meal);
    expect(reply.result?.content?.[0]?.text).toContain("雞腿便當，約 780 kcal、蛋白質 34 g");
    expect((await rows()).results).toEqual([meal]);
  });

  it("does not store a retried meal twice", async () => {
    await log(meal);
    await log(meal);
    expect((await rows()).results).toHaveLength(1);
  });

  it.each([{ kcal: -1 }, { kcal: 99999 }, { protein_g: "many" }, { dish: "" }])(
    "refuses invalid input %o",
    async (bad) => {
      const reply = await log({ ...meal, ...bad });
      expect(reply.error ?? reply.result?.isError).toBeTruthy();
      expect((await rows()).results).toEqual([]);
    },
  );
});
