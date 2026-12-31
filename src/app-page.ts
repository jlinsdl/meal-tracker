import type { Actions } from "./actions";
import type { Language } from "./auth";

/** What the browser may load. Style attributes carry chart sizes, so only those may be inline. */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "style-src-attr 'unsafe-inline'",
  "font-src https://fonts.gstatic.com",
  "img-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * The app itself, with the person's records already inside so that nothing has to load twice.
 * Without a signed-in person it holds no records and shows the welcome screen.
 */
export async function appPage(
  request: Request,
  env: Env,
  language: Language,
  actions: Actions | null,
): Promise<Response> {
  const [shell, overview] = await Promise.all([
    env.ASSETS.fetch(new URL("/", request.url)),
    actions?.getOverview() ?? null,
  ]);
  // "<" is written as an escape so that a meal name can never end the script element.
  const data = JSON.stringify(overview).replaceAll("<", "\\u003c");
  const page = new HTMLRewriter()
    .on("html", {
      element(html) {
        html.setAttribute("lang", (overview?.language ?? language) === "zh" ? "zh-Hant-TW" : "en");
        html.setAttribute("data-style", overview?.look ?? "porcelain");
      },
    })
    .on("#data", {
      element(script) {
        script.setInnerContent(data, { html: true });
      },
    })
    .transform(shell);
  return new Response(page.body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": POLICY,
      // Not "no-referrer": browsers then hide the origin of the sign-out form, and it is refused.
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    },
  });
}
