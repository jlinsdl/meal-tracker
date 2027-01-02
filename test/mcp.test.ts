import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { OTHER_KEY, OWNER, READ_KEY, WRITE_KEY } from "./keys";

type RpcReply = {
  result?: {
    tools?: { name: string; title?: string }[];
    content?: { text: string }[];
    isError?: boolean;
    serverInfo?: { name: string };
    instructions?: string;
  };
  error?: { message: string };
};

function post(method: string, params: object, key: string | null) {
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

async function call(method: string, params: object = {}, key = WRITE_KEY): Promise<RpcReply> {
  const response = await post(method, params, key);
  expect(response.status).toBe(200);
  const body = await response.text();
  const event = body.match(/^data: (\{.*\})$/m);
  return JSON.parse(event?.[1] ?? body);
}

async function use(name: string, args: object) {
  const { result } = await call("tools/call", { name, arguments: args });
  expect(result?.isError).toBeFalsy();
  return JSON.parse(result?.content?.[0]?.text ?? "null");
}

const toolNames = async (key: string) =>
  (await call("tools/list", {}, key)).result?.tools?.map((tool) => tool.name).sort();

const lunch = {
  request_id: "meal-0001",
  name: "雞腿便當",
  kcal: 700,
  protein_g: 30,
  fat_g: 25,
  carb_g: 90,
  confidence: "medium",
  eaten_at: "2026-03-10T12:35:00+08:00",
};

describe("access", () => {
  it.each([null, "", "wrong"])("refuses the key %o", async (key) => {
    const response = await post("tools/list", {}, key);
    expect(response.status).toBe(401);
    // Tells an app where to send the person to sign in.
    expect(response.headers.get("WWW-Authenticate")).toContain(
      'resource_metadata="https://example.com/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it("refuses unencrypted requests even with the right key", async () => {
    const response = await SELF.fetch("http://example.com/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${WRITE_KEY}` },
    });
    expect(response.status).toBe(403);
  });

  it.each([["application/json"], [null]])(
    "answers in plain JSON when a program accepts only %o",
    async (accept) => {
      const send = (method: string, params: object = {}) =>
        SELF.fetch("https://example.com/mcp", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${WRITE_KEY}`,
            "Content-Type": "application/json",
            ...(accept && { Accept: accept }),
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params }),
        });
      const logged = await send("tools/call", { name: "log_meal", arguments: lunch });
      expect([logged.status, logged.headers.get("Content-Type")]).toEqual([
        200,
        "application/json",
      ]);
      const { id, result } = await logged.json<RpcReply & { id: number }>();
      expect(id).toBe(7);
      expect(result?.content?.[0]?.text).toContain("雞腿便當");
      expect(await (await send("no/such")).json()).toHaveProperty("error");
    },
  );

  it("offers writing tools only to a key that may write", async () => {
    const reading = ["get_status", "get_week", "list_meals"];
    const writing = ["delete_meal", "log_meal", "log_weight", "mark_day", "update_meal"];
    expect(await toolNames(WRITE_KEY)).toEqual([...reading, ...writing].sort());
    expect(await toolNames(READ_KEY)).toEqual(reading);
    const refused = await call("tools/call", { name: "log_meal", arguments: lunch }, READ_KEY);
    expect(refused.error ?? refused.result?.isError).toBeTruthy();
    expect((await use("get_status", { date: "2026-03-10" })).meals).toEqual([]);
  });
});

it("tells the assistant when to log and how to reply", async () => {
  const { result } = await call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  expect(result?.serverInfo?.name).toBe("snapeat");
  expect(result?.instructions).toContain("a photo of food with no text");
  expect(result?.instructions).toContain("No photo is needed");
  expect(result?.instructions).toContain("ask_about_yesterday");
  expect(result?.instructions).toContain("Do not suggest what to eat for the next meal");
});

it("replies in the language each person chose", async () => {
  await env.DB.prepare("UPDATE users SET language = 'en' WHERE id = ?").bind(OWNER).run();
  const seenWith = async (key: string) => {
    const hello = await call(
      "initialize",
      {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
      key,
    );
    const titles = (await call("tools/list", {}, key)).result?.tools?.map((tool) => tool.title);
    return `${hello.result?.instructions} ${titles}`;
  };
  const english = await seenWith(WRITE_KEY);
  expect(english).toContain("foods in English");
  expect(english).not.toMatch(/\p{Script=Han}|undefined/u);
  const chinese = await seenWith(OTHER_KEY);
  expect(chinese).toContain("foods in Traditional Chinese");
  expect(chinese).toContain("記錄餐點");
  expect(chinese).not.toContain("undefined");
});

describe("tools", () => {
  it("runs a day: log, correct, delete, restore, check", async () => {
    const { meal, day } = await use("log_meal", lunch);
    expect(meal).toMatchObject({ meal_type: "lunch", time: "2026-03-10 12:35" });
    expect(day.missing.kcal).toBe(1300);

    expect((await use("update_meal", { id: meal.id, kcal: 800 })).day.missing.kcal).toBe(1200);
    expect((await use("delete_meal", { id: meal.id })).day.missing.kcal).toBe(2000);
    await use("update_meal", { id: meal.id, restore: true });

    const status = await use("get_status", { date: "2026-03-10" });
    expect(status.totals.kcal).toBe(800);
    expect(status.meals).toHaveLength(1);
    const list = await use("list_meals", { from: "2026-03-10", to: "2026-03-10" });
    expect(list.meals[0].id).toBe(meal.id);
  });

  it("logs weight and reviews the week", async () => {
    await use("log_weight", { weight_kg: 70.2, date: "2026-03-10" });
    expect(await use("get_week", { date: "2026-03-10" })).toMatchObject({
      weight_entries: 1,
      trend_kg_per_week: null,
    });
  });

  it.each([
    ["log_meal", { ...lunch, kcal: -1 }],
    ["log_meal", { ...lunch, eaten_at: "2999-01-01T00:00:00Z" }],
    ["update_meal", { id: "none", kcal: 1 }],
    ["log_weight", { weight_kg: 5 }],
  ])("%s explains a mistake instead of saving it", async (name, args) => {
    const reply = await call("tools/call", { name, arguments: args });
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.content?.[0]?.text).toBeTruthy();
    expect((await use("get_status", {})).meals).toEqual([]);
  });
});
