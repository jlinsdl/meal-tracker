import { randomCode } from "./auth";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/** Secrets of one sign-in attempt. They tie Google's answer to the browser that asked. */
export type Attempt = { verifier: string; nonce: string };

export const newAttempt = (): Attempt => ({ verifier: randomCode(), nonce: randomCode() });
export const callbackUrl = (origin: string) => `${origin}/auth/google`;

const toBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

/** Asks only for `openid`: no name, e-mail address or picture. */
export async function googleSignInUrl(env: Env, origin: string, state: string, attempt: Attempt) {
  const challenge = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(attempt.verifier),
  );
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callbackUrl(origin),
    response_type: "code",
    scope: "openid",
    state,
    nonce: attempt.nonce,
    code_challenge: toBase64Url(challenge),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

/** Exchanges Google's code for the account's stable id. Null when anything does not match. */
export async function googleAccount(
  env: Env,
  origin: string,
  code: string | null,
  attempt: Attempt,
): Promise<string | null> {
  if (!code) return null;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(origin),
      code_verifier: attempt.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    // The body names the cause, such as redirect_uri_mismatch, and holds no secrets.
    console.warn("google_token_refused", response.status, (await response.text()).slice(0, 300));
    return null;
  }
  const { id_token } = await response.json<{ id_token?: string }>();
  const claims = readClaims(id_token);
  // The token came straight from Google over TLS, so its signature needs no separate check.
  const valid =
    ISSUERS.includes(String(claims?.iss)) &&
    claims?.aud === env.GOOGLE_CLIENT_ID &&
    claims.nonce === attempt.nonce &&
    Number(claims.exp) * 1000 > Date.now() &&
    typeof claims.sub === "string" &&
    claims.sub !== "";
  return valid ? String(claims.sub) : null;
}

function readClaims(token: string | undefined): Record<string, unknown> | null {
  try {
    const payload = token?.split(".")[1] ?? "";
    return JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    return null;
  }
}
