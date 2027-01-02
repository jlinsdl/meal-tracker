import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { People } from "../src/people";
import { OTHER, OWNER, WRITE_KEY } from "./keys";

const SITE = "https://example.com";
const APP = "https://app.example.com/identity.json";
const APP_CALLBACK = "https://app.example.com/callback";
const VERIFIER = "v".repeat(43);

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const s256 = async (text: string) =>
  base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

/** A browser: keeps cookies and does not follow redirects by itself. */
class Browser {
  readonly cookies = new Map<string, string>();
  async open(path: string, form?: Record<string, string>, headers: Record<string, string> = {}) {
    const response = await SELF.fetch(new URL(path, SITE), {
      method: form ? "POST" : "GET",
      body: form && new URLSearchParams(form),
      headers: {
        Cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(form && { Origin: SITE }),
        ...headers,
      },
      redirect: "manual",
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name = "", value = ""] = cookie.match(/^([^=]+)=([^;]*)/) ?? [];
      if (/Max-Age=0/i.test(cookie)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }
}
const goesTo = (response: Response) => new URL(response.headers.get("Location") ?? "", SITE);

/** Google: remembers what each sign-in asked for and answers for the chosen account. */
let answer: { account: string; claims?: object; challenge?: string };
const signInAtGoogle = (asked: URL, account: string, claims: object = {}) => {
  expect(asked.origin + asked.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  answer = {
    account,
    claims: { nonce: asked.searchParams.get("nonce"), ...claims },
    challenge: asked.searchParams.get("code_challenge") ?? "",
  };
  return `/auth/google?state=${asked.searchParams.get("state")}&code=from-google`;
};

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === APP) {
      return Response.json({
        client_id: APP,
        client_name: "<b>Test app</b>",
        redirect_uris: [APP_CALLBACK],
        token_endpoint_auth_method: "none",
      });
    }
    if (url === "https://oauth2.googleapis.com/token") {
      const form = init?.body as URLSearchParams;
      expect(form.get("redirect_uri")).toBe(`${SITE}/auth/google`);
      expect(form.get("client_secret")).toBe("test-secret");
      if ((await s256(form.get("code_verifier") ?? "")) !== answer.challenge) {
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      const claims = {
        iss: "https://accounts.google.com",
        aud: "test-client",
        sub: answer.account,
        exp: Date.now() / 1000 + 3600,
        ...answer.claims,
      };
      const payload = base64Url(new TextEncoder().encode(JSON.stringify(claims)));
      return Response.json({ id_token: `header.${payload}.signature` });
    }
    throw new Error(`unexpected request to ${url}`);
  });
});
afterEach(() => vi.restoreAllMocks());

describe("signing in on the page", () => {
  const signIn = async (browser: Browser, account: string, path = "/login", claims = {}) =>
    browser.open(signInAtGoogle(goesTo(await browser.open(path)), account, claims));
  const me = (browser: Browser) => browser.open("/api/v1/me");

  it("asks Google only for the account id", async () => {
    const asked = goesTo(await new Browser().open("/login"));
    expect(asked.searchParams.get("scope")).toBe("openid");
  });

  it("keeps the browser signed in as that person, and signs out", async () => {
    const browser = new Browser();
    expect((await me(browser)).status).toBe(401);
    expect(goesTo(await signIn(browser, "google-owner")).pathname).toBe("/");
    expect(await (await me(browser)).json()).toMatchObject({ targets: { kcal: 2000 } });
    expect(await (await browser.open("/")).text()).toContain('"kcal":2000');

    const stolen = new Map(browser.cookies);
    await browser.open("/logout", {});
    for (const [name, value] of stolen) browser.cookies.set(name, value);
    expect((await me(browser)).status).toBe(401);
  });

  it("has complete pages in both languages", async () => {
    const browser = new Browser();
    for (const signedIn of [false, true]) {
      if (signedIn) await signIn(browser, "google-owner");
      for (const language of ["zh-TW", "en"]) {
        await env.DB.prepare("UPDATE users SET language = ?").bind(language.slice(0, 2)).run();
        const page = await browser.open("/", undefined, { "Accept-Language": language });
        const html = await page.text();
        expect(html).not.toMatch(/undefined|=>/);
        if (language === "en") expect(html).not.toMatch(/\p{Script=Han}/u);
      }
    }
  });

  it("protects the sign-in cookie and never stores it", async () => {
    const browser = new Browser();
    const response = await signIn(browser, "google-owner");
    const cookie = response.headers.getSetCookie().find((c) => c.startsWith("__Host-session="));
    expect(cookie).toMatch(/Path=\/; .*Secure; HttpOnly; SameSite=Lax/);
    const { results } = await env.DB.prepare("SELECT * FROM sessions").all();
    expect(JSON.stringify(results)).not.toContain(browser.cookies.get("__Host-session"));
  });

  it("lets a new person in with an invite, once", async () => {
    const invite = await new People(env.DB).invite(OWNER);
    const friend = new Browser();
    expect((await signIn(friend, "google-new")).status).toBe(403);
    expect((await signIn(friend, "google-new", `/login?code=${invite?.code}`)).status).toBe(302);
    expect(await (await me(friend)).json()).toMatchObject({ goal: null, targets: null });
    const late = await signIn(new Browser(), "google-late", `/login?code=${invite?.code}`);
    expect(late.status).toBe(403);
  });

  it("lets the owner make, see and withdraw links, and tells a friend what they are for", async () => {
    const owner = new Browser();
    await signIn(owner, "google-owner");
    const ask = async (method: string, path = "", headers: Record<string, string> = {}) =>
      SELF.fetch(`${SITE}/api/v1/invites${path}`, {
        method,
        headers: {
          Cookie: `__Host-session=${owner.cookies.get("__Host-session")}`,
          Origin: SITE,
          ...headers,
        },
      });
    const made = await (await ask("POST")).json<{ id: string; link: string }>();
    expect(made.link).toMatch(
      /^https:\/\/example\.com\/join\?code=[\w-]{43}&openExternalBrowser=1$/,
    );

    const friend = new Browser();
    const welcome = await friend.open(made.link, undefined, { "Accept-Language": "zh-TW" });
    const html = await welcome.text();
    expect([welcome.status, html.includes("朋友邀請你使用 snapeat")]).toEqual([200, true]);
    const next = html.match(/href="(\/login\?code=[\w-]{43})"/)?.[1] ?? "";
    expect((await signIn(friend, "google-new", next)).status).toBe(302);
    expect(await (await ask("GET")).json()).toEqual({ waiting: [], joined: 1 });
    expect((await new Browser().open(made.link)).status).toBe(403); // used

    const second = await (await ask("POST")).json<{ id: string; link: string }>();
    const list = await (await ask("GET")).json<{ waiting: object[] }>();
    expect(list.waiting).toEqual([expect.objectContaining({ id: second.id })]);
    expect(JSON.stringify(list)).not.toContain(new URL(second.link).searchParams.get("code"));
    expect((await ask("POST", "", { Origin: "https://evil.example" })).status).toBe(403);
    expect(await (await ask("DELETE", `/${second.id}`)).json()).toEqual({ withdrawn: true });
    expect((await new Browser().open(second.link)).status).toBe(403);
    expect((await new Browser().open("/join?code=<script>")).status).toBe(403);

    for (const _ of Array(20)) expect((await ask("POST")).status).toBe(201);
    expect((await ask("POST")).status).toBe(422);
  });

  it("makes one code at a time, which only logs meals", async () => {
    const browser = new Browser();
    await signIn(browser, "google-other");
    const codes = (method: string, headers: Record<string, string>) =>
      SELF.fetch(`${SITE}/api/v1/codes`, { method, headers });
    const page = {
      Cookie: `__Host-session=${browser.cookies.get("__Host-session")}`,
      Origin: SITE,
    };
    const make = async () => (await codes("POST", page)).json<{ code: string }>();
    const use = (code: string, path: string) =>
      SELF.fetch(`${SITE}${path}`, {
        method: path === "/mcp" ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${code}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body:
          path === "/mcp"
            ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
            : undefined,
      });
    const first = (await make()).code;
    expect(first).toMatch(/^snapeat_[\w-]{43}$/);
    expect(await (await use(first, "/mcp")).text()).toContain("log_meal");
    // Not the plan, the invites or another code.
    for (const path of ["/api/v1/me", "/api/v1/invites", "/api/v1/codes"])
      expect((await use(first, path)).status).toBe(403);
    expect(await (await me(browser)).json()).toMatchObject({ code_since: expect.any(String) });
    const { results } = await env.DB.prepare("SELECT * FROM api_keys").all();
    expect(JSON.stringify(results)).not.toContain(first);

    const second = (await make()).code;
    expect((await use(first, "/mcp")).status).toBe(401);
    expect((await use(second, "/mcp")).status).toBe(200);
    expect((await codes("DELETE", { ...page, Origin: "https://evil.example" })).status).toBe(403);
    expect((await codes("DELETE", page)).status).toBe(200);
    expect((await use(second, "/mcp")).status).toBe(401);
    // Making or ending a code leaves everyone's other keys alone.
    expect((await use(WRITE_KEY, "/mcp")).status).toBe(200);
  });

  it("lets nobody else invite: not a friend, not an agent with the owner's key", async () => {
    const member = new Browser();
    await signIn(member, "google-other");
    expect((await member.open("/api/v1/invites")).status).toBe(403);
    for (const method of ["GET", "POST"]) {
      const response = await SELF.fetch(`${SITE}/api/v1/invites`, {
        method,
        headers: { Authorization: `Bearer ${WRITE_KEY}` },
      });
      expect(response.status).toBe(403);
    }
  });

  it("refuses an answer meant for another browser", async () => {
    const attacker = new Browser();
    const callback = signInAtGoogle(goesTo(await attacker.open("/login")), "google-other");
    const victim = new Browser();
    expect((await victim.open(callback)).status).toBe(400);
    await victim.open("/login");
    expect((await victim.open(callback)).status).toBe(400);
    expect((await me(victim)).status).toBe(401);
  });

  it.each([
    ["another app", { aud: "someone-else" }],
    ["another issuer", { iss: "https://evil.example" }],
    ["another attempt", { nonce: "old" }],
    ["the past", { exp: 1 }],
    ["nobody", { sub: "" }],
  ])("refuses a Google token from %s", async (_label, claims) => {
    const browser = new Browser();
    expect((await signIn(browser, "google-owner", "/login", claims)).status).toBe(400);
    expect((await me(browser)).status).toBe(401);
  });

  it("returns home when the person cancels at Google", async () => {
    const browser = new Browser();
    const state = goesTo(await browser.open("/login")).searchParams.get("state");
    const back = await browser.open(`/auth/google?state=${state}&error=access_denied`);
    expect([back.status, goesTo(back).pathname]).toEqual([302, "/"]);
  });

  it("does not let another site change anything with the cookie", async () => {
    const browser = new Browser();
    await signIn(browser, "google-owner");
    const change = (headers: Record<string, string>) =>
      SELF.fetch(`${SITE}/api/v1/me`, {
        method: "PATCH",
        headers: { Cookie: `__Host-session=${browser.cookies.get("__Host-session")}`, ...headers },
        body: JSON.stringify({ look: "dusk" }),
      });
    expect((await change({})).status).toBe(403);
    expect((await change({ Origin: "https://evil.example" })).status).toBe(403);
    expect((await change({ Origin: SITE })).status).toBe(200);
    const out = await browser.open("/logout", {}, { Origin: "https://evil.example" });
    expect(out.status).toBe(400);
    expect((await me(browser)).status).toBe(200);
  });

  it("stays signed in for as long as the page is used", async () => {
    const browser = new Browser();
    await signIn(browser, "google-owner");
    const lasts = async () => {
      const row = await env.DB.prepare("SELECT expires_at FROM sessions").first("expires_at");
      return Math.round((Date.parse(String(row)) - Date.now()) / 86_400_000);
    };
    const renewed = async () => (await browser.open("/")).headers.getSetCookie();
    expect(await lasts()).toBe(400);
    expect(await renewed()).toEqual([]); // not on every visit

    const cookie = browser.cookies.get("__Host-session");
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    await env.DB.prepare("UPDATE sessions SET expires_at = ?").bind(soon).run();
    expect(await renewed()).toEqual([
      `__Host-session=${cookie}; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax`,
    ]);
    expect(await lasts()).toBe(400);

    await env.DB.prepare("UPDATE sessions SET expires_at = '2026-01-01'").run();
    expect(await renewed()).toEqual([]);
    expect((await me(browser)).status).toBe(401);
  });

  it("does not ask someone who is already in to sign in again", async () => {
    const invite = await new People(env.DB).invite(OWNER);
    const browser = new Browser();
    await signIn(browser, "google-owner");
    for (const path of ["/login", `/join?code=${invite?.code}`]) {
      expect(goesTo(await browser.open(path)).href).toBe(`${SITE}/`);
    }
    // The link still works for the friend it was made for.
    const friend = await signIn(new Browser(), "google-new", `/login?code=${invite?.code}`);
    expect(friend.status).toBe(302);
  });

  it("ends when the time is up or the person is disabled", async () => {
    const browser = new Browser();
    await signIn(browser, "google-other");
    await env.DB.prepare("UPDATE users SET disabled_at = '2026-01-01' WHERE id = ?")
      .bind(OTHER)
      .run();
    expect((await me(browser)).status).toBe(401);
    await env.DB.prepare("UPDATE users SET disabled_at = NULL").run();
    expect((await me(browser)).status).toBe(200);
    await env.DB.prepare("UPDATE sessions SET expires_at = '2026-01-01'").run();
    expect((await me(browser)).status).toBe(401);
  });
});

describe("connecting an app by address", () => {
  const authorizePath = async (changes: Record<string, string> = {}) =>
    `/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: APP,
      redirect_uri: APP_CALLBACK,
      scope: "meals offline_access",
      state: "app-state",
      resource: `${SITE}/mcp`,
      code_challenge: await s256(VERIFIER),
      code_challenge_method: "S256",
      ...changes,
    })}`;
  const handleIn = async (page: Response) =>
    (await page.text()).match(/name="handle" value="([^"]+)"/)?.[1] ?? "";
  const token = async (form: Record<string, string>) => {
    const response = await SELF.fetch(`${SITE}/oauth/token`, {
      method: "POST",
      body: new URLSearchParams({ client_id: APP, ...form }),
    });
    return {
      status: response.status,
      body: await response.json<{ access_token: string; refresh_token: string; error?: string }>(),
    };
  };
  const mcp = async (bearer: string, name: string, args: object = {}) => {
    const response = await SELF.fetch(`${SITE}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const text = await response.text();
    const reply = JSON.parse(text.match(/^data: (\{.*\})$/m)?.[1] ?? text);
    const content = reply.result?.content?.[0]?.text;
    return { status: response.status, body: content && JSON.parse(content) };
  };
  /** Approves, signs in at Google, and returns where the person ends up. */
  const approve = async (browser: Browser, account: string) => {
    const handle = await handleIn(await browser.open(await authorizePath()));
    const toGoogle = await browser.open(await authorizePath(), { handle, decision: "approve" });
    return browser.open(signInAtGoogle(goesTo(toGoogle), account));
  };
  const connect = async (account: string) => {
    const back = goesTo(await approve(new Browser(), account));
    expect(back.origin + back.pathname).toBe(APP_CALLBACK);
    expect(back.searchParams.get("state")).toBe("app-state");
    const code = back.searchParams.get("code") ?? "";
    return token({
      grant_type: "authorization_code",
      code,
      redirect_uri: APP_CALLBACK,
      code_verifier: VERIFIER,
    });
  };

  it("tells apps where to sign in, in the way Claude expects", async () => {
    const at = async (path: string) => (await SELF.fetch(SITE + path)).json();
    expect(await at("/.well-known/oauth-protected-resource/mcp")).toMatchObject({
      resource: `${SITE}/mcp`,
      authorization_servers: [SITE],
      scopes_supported: ["meals"],
    });
    const server = await at("/.well-known/oauth-authorization-server");
    expect(server).toMatchObject({
      issuer: SITE,
      authorization_endpoint: `${SITE}/authorize`,
      token_endpoint: `${SITE}/oauth/token`,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: expect.arrayContaining(["none"]),
    });
    expect(server).not.toHaveProperty("registration_endpoint");
  });

  it("works from start to finish, for that person's log only", async () => {
    const { status, body } = await connect("google-other");
    expect(status).toBe(200);
    const day = { date: "2026-03-10" };
    expect((await mcp(body.access_token, "get_status", day)).body.targets.kcal).toBe(3000);
    const saved = await mcp(body.access_token, "log_weight", { weight_kg: 55, ...day });
    expect(saved.body.result).toBe("saved");
    const { results } = await env.DB.prepare("SELECT user_id, source FROM weights").all();
    expect(results).toEqual([{ user_id: OTHER, source: "connector" }]);

    const next = await token({ grant_type: "refresh_token", refresh_token: body.refresh_token });
    expect((await mcp(next.body.access_token, "get_status", day)).status).toBe(200);
    expect((await mcp(WRITE_KEY, "get_status", day)).body.targets.kcal).toBe(2000);
  });

  it("asks first, names the app's own domain and treats its text as text", async () => {
    const page = await new Browser().open(await authorizePath(), undefined, {
      "Accept-Language": "zh-TW",
    });
    const html = await page.text();
    expect(html).toContain("app.example.com");
    expect(html).not.toContain("<b>Test app");
    expect(page.headers.get("X-Frame-Options")).toBe("DENY");
    expect(page.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("goes back to the app when the person says no", async () => {
    const browser = new Browser();
    const handle = await handleIn(await browser.open(await authorizePath()));
    const back = goesTo(await browser.open("/authorize", { handle, decision: "deny" }));
    expect(back.origin + back.pathname).toBe(APP_CALLBACK);
    expect(back.searchParams.get("error")).toBe("access_denied");
  });

  it("refuses an approval sent from another browser", async () => {
    const handle = await handleIn(await new Browser().open(await authorizePath()));
    const forged = await new Browser().open("/authorize", { handle, decision: "approve" });
    expect(forged.status).toBe(400);
  });

  it("refuses Google's answer in another browser", async () => {
    const browser = new Browser();
    const handle = await handleIn(await browser.open(await authorizePath()));
    const toGoogle = goesTo(await browser.open("/authorize", { handle, decision: "approve" }));
    const callback = signInAtGoogle(toGoogle, "google-owner");
    expect((await new Browser().open(callback)).status).toBe(400);
  });

  it("does not connect someone who was not invited", async () => {
    const page = await approve(new Browser(), "google-stranger");
    expect(page.status).toBe(403);
    expect(page.headers.get("Location")).toBeNull();
  });

  it("never sends anyone to an address the app did not list", async () => {
    const path = await authorizePath({ redirect_uri: "https://evil.example/callback" });
    const page = await new Browser().open(path);
    expect(page.status).toBe(400);
    expect(page.headers.get("Location")).toBeNull();
  });

  it("refuses a code without the app's own proof", async () => {
    const back = goesTo(await approve(new Browser(), "google-owner"));
    const stolen = await token({
      grant_type: "authorization_code",
      code: back.searchParams.get("code") ?? "",
      redirect_uri: APP_CALLBACK,
      code_verifier: "x".repeat(43),
    });
    expect(stolen.status).toBe(400);
  });

  it("stops working at once when the person is disabled", async () => {
    const { body } = await connect("google-other");
    await env.DB.prepare("UPDATE users SET disabled_at = '2026-01-01' WHERE id = ?")
      .bind(OTHER)
      .run();
    expect((await mcp(body.access_token, "get_status")).status).toBe(403);
  });

  it("does not open the web API with an app's token", async () => {
    const { body } = await connect("google-owner");
    const response = await SELF.fetch(`${SITE}/api/v1/me`, {
      headers: { Authorization: `Bearer ${body.access_token}` },
    });
    expect(response.status).toBe(401);
  });
});

it("answers unknown addresses with 404", async () => {
  for (const path of ["/nope", "/oauth/register", "/authorize/x"]) {
    expect((await SELF.fetch(SITE + path)).status, path).toBe(404);
  }
});
