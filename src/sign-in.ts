import {
  AuthorizationError,
  authorizationErrorRedirect,
  CimdFetchError,
} from "@cloudflare/workers-oauth-provider";
import { Actions } from "./actions";
import { appPage } from "./app-page";
import { randomCode } from "./auth";
import { connectionFor, SCOPES } from "./connect";
import { type Attempt, googleAccount, googleSignInUrl, newAttempt } from "./google";
import { consentPage, failedPage, invitedPage, languageOf, notInvitedPage } from "./pages";
import { People } from "./people";
import { isSameOrigin, readCookie, Sessions, writeCookie } from "./sessions";

const LOGIN_COOKIE = "__Host-login";
const LOGIN_SECONDS = 600;
/** Marks a sign-in that started on our own page. Others started in an app such as Claude. */
const WEB = "web.";
const CODE = /^[\w-]{43}$/;

function redirect(to: string, headers = new Headers()) {
  headers.set("Location", to);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(null, { status: 302, headers });
}

/** The pages for signing in. Returns null for an address that is not one of them. */
export async function handleSignIn(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const language = languageOf(request);
  const sessions = new Sessions(env.DB);
  switch (`${request.method} ${url.pathname}`) {
    case "GET /": {
      const caller = await sessions.find(request);
      const [page, renewed] = await Promise.all([
        appPage(request, env, language, caller && new Actions(env.DB, caller)),
        caller && sessions.renew(request),
      ]);
      if (renewed) page.headers.append("Set-Cookie", renewed);
      return page;
    }
    case "GET /login":
    case "GET /join": {
      // Someone who is already in does not have to sign in again. An invite stays unused.
      if (await sessions.find(request)) return redirect("/");
      const code = url.searchParams.get("code") ?? "";
      if (url.pathname === "/login") return startWebSignIn(env, url.origin, code);
      // First say what this is: a link that leads straight to a sign-in looks like a trick.
      const open = CODE.test(code) && (await new People(env.DB).isOpen(code));
      return open ? invitedPage(language, `/login?code=${code}`) : notInvitedPage(language);
    }
    case "POST /logout":
      if (!isSameOrigin(request)) return failedPage(language);
      return redirect("/", new Headers({ "Set-Cookie": await sessions.end(request) }));
    case "GET /auth/google":
      return url.searchParams.get("state")?.startsWith(WEB)
        ? finishWebSignIn(request, env)
        : guard(request, () => finishAppSignIn(request, env));
    case "GET /authorize":
      return guard(request, () => askConsent(request, env));
    case "POST /authorize":
      return guard(request, () => answerConsent(request, env));
  }
  return null;
}

/* On our own page */

async function startWebSignIn(env: Env, origin: string, code: string) {
  const invite = CODE.test(code) ? code : "";
  const attempt = newAttempt();
  const state = randomCode();
  const cookie = [state, attempt.verifier, attempt.nonce, invite].join(".");
  return redirect(
    await googleSignInUrl(env, origin, WEB + state, attempt),
    new Headers({ "Set-Cookie": writeCookie(LOGIN_COOKIE, cookie, LOGIN_SECONDS) }),
  );
}

async function finishWebSignIn(request: Request, env: Env) {
  const url = new URL(request.url);
  const language = languageOf(request);
  const headers = new Headers({ "Set-Cookie": writeCookie(LOGIN_COOKIE, "", 0) });
  const [state, verifier, nonce, invite] = readCookie(request, LOGIN_COOKIE)?.split(".") ?? [];
  if (!state || !verifier || !nonce || url.searchParams.get("state") !== WEB + state) {
    return failedPage(language, headers);
  }
  if (url.searchParams.has("error")) return redirect("/", headers); // cancelled at Google
  const account = await googleAccount(env, url.origin, url.searchParams.get("code"), {
    verifier,
    nonce,
  });
  if (!account) return failedPage(language, headers);
  const userId = await new People(env.DB).enter(account, invite);
  if (!userId) return notInvitedPage(language, headers);
  headers.append("Set-Cookie", await new Sessions(env.DB).start(userId));
  return redirect("/", headers);
}

/* From an app such as Claude */

const helpers = (request: Request, env: Env) =>
  connectionFor(new URL(request.url).origin).signIn.getOAuthApi(env);

async function askConsent(request: Request, env: Env) {
  const oauth = helpers(request, env);
  const asked = await oauth.parseAuthRequest(request);
  const details = await oauth.describeConsent(asked);
  const { handle, headers } = await oauth.beginConsent(asked);
  return consentPage(languageOf(request), details, handle, headers);
}

async function answerConsent(request: Request, env: Env) {
  const oauth = helpers(request, env);
  const form = await request.formData();
  const handle = String(form.get("handle"));
  if (form.get("decision") !== "approve") {
    const { headers } = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 302, headers });
  }
  const approved = await oauth.approveConsent(request, handle, { scope: SCOPES });
  const attempt = newAttempt();
  const { state, headers } = await oauth.beginUpstream(approved.request, {
    data: attempt,
    headers: approved.headers,
  });
  return redirect(await googleSignInUrl(env, new URL(request.url).origin, state, attempt), headers);
}

async function finishAppSignIn(request: Request, env: Env) {
  const url = new URL(request.url);
  const oauth = helpers(request, env);
  const { request: asked, data, headers } = await oauth.finishUpstream<Attempt>(request);
  if (url.searchParams.has("error")) {
    return redirect(authorizationErrorRedirect(asked, "access_denied"), headers);
  }
  const account = await googleAccount(env, url.origin, url.searchParams.get("code"), data);
  if (!account) return failedPage(languageOf(request), headers);
  const userId = await new People(env.DB).enter(account);
  if (!userId) return notInvitedPage(languageOf(request), headers);
  const { redirectTo } = await oauth.completeAuthorization({
    request: asked,
    userId,
    metadata: {},
    scope: asked.scope,
    props: { userId },
  });
  return redirect(redirectTo, headers);
}

/** Sends the app a proper error when that is safe, and otherwise explains it to the person. */
async function guard(request: Request, action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) return redirect(error.redirectTo);
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      console.warn("connection_refused", error.name, error.message);
      return failedPage(languageOf(request));
    }
    throw error;
  }
}
