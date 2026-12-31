import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { googleMark } from "../web/art.js";
import { TEXT } from "../web/text.js";
import type { Language } from "./auth";

/** Words only these pages use. The rest are shared with the app in web/text.js. */
const WORDS = {
  zh: {
    allowTitle: (app: string) => `讓 ${app} 幫你記錄飲食？`,
    allowText: (app: string) => `${app} 可以查看、新增和修改你的餐點與體重。`,
    from: (domain: string) => `這個要求來自 ${domain}`,
    returnsTo: (host: string) => `同意後會回到 ${host}`,
    localApp: "這會連到你電腦上的程式。如果不是你剛剛自己開始的，請按取消。",
    continueWithGoogle: "同意，用 Google 登入",
    cancel: "取消",
    notInvitedTitle: "目前只開放受邀的朋友",
    notInvitedText: "請打開朋友給你的邀請連結。如果已經加入，請換成當時用的 Google 帳號。",
    failedTitle: "登入沒有完成",
    failedText: "頁面可能放太久了，再試一次就好。如果是從 Claude 過來的，請回到 Claude 重新連接。",
    again: "再試一次",
    signedInTitle: "登入成功",
  },
  en: {
    allowTitle: (app: string) => `Let ${app} keep your meal log?`,
    allowText: (app: string) => `${app} will be able to see, add and change your meals and weight.`,
    from: (domain: string) => `This request comes from ${domain}`,
    returnsTo: (host: string) => `You will return to ${host}`,
    localApp: "This connects to an app on your computer. If you did not just start it, cancel.",
    continueWithGoogle: "Allow and sign in with Google",
    cancel: "Cancel",
    notInvitedTitle: "For invited friends only",
    notInvitedText:
      "Open the invitation link your friend gave you. If you already joined, use the same Google account as before.",
    failedTitle: "Sign-in did not finish",
    failedText:
      "The page may have been open too long. Please try again. If you came from Claude, connect again from there.",
    again: "Try again",
    signedInTitle: "You are signed in",
  },
};

const STYLE = `*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:#eef0f0;color:#171e32;font:17px/1.6 "Hanken Grotesk","Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif}main{width:min(100%,440px);background:#fff;border-radius:28px;padding:32px 28px;overflow-wrap:anywhere}.brand{font-weight:600;margin:0 0 28px}h1{font-size:28px;line-height:1.3;font-weight:600;margin:0 0 12px;word-break:keep-all}p{margin:0 0 12px}.fine{font-size:15px;color:#5a6172}.warn{background:#fff1d6;border-radius:14px;padding:12px 16px}form{margin:0}button,a.button{display:flex;width:100%;min-height:52px;align-items:center;justify-content:center;gap:10px;margin-top:12px;padding:10px 20px;border:1px solid #c9cdd5;border-radius:26px;background:#fff;color:inherit;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}button:hover,a.button:hover{background:#f4f5f6}button:focus-visible,a:focus-visible{outline:3px solid #2f4fa8;outline-offset:2px}button.plain{border-color:transparent;font-weight:400}ol{margin:20px 0;padding-left:1.3em}li{margin-bottom:14px}code{display:block;margin-top:6px;padding:12px 14px;border-radius:14px;background:#eef0f0;font-size:15px;user-select:all}`;

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export const languageOf = (request: Request): Language =>
  /^\s*zh/i.test(request.headers.get("Accept-Language") ?? "") ? "zh" : "en";

/** A complete page. `headers` may already hold cookies and framing rules. */
function page(
  language: Language,
  title: string,
  body: string,
  status = 200,
  headers = new Headers(),
) {
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.append(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  );
  const html = `<!DOCTYPE html>
<html lang="${language === "zh" ? "zh-Hant-TW" : "en"}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>${STYLE}</style></head>
<body><main><p class="brand">snapeat</p><h1>${escapeHtml(title)}</h1>${body}</main></body></html>`;
  return new Response(html, { status, headers });
}

export function consentPage(
  language: Language,
  details: ConsentDescription,
  handle: string,
  headers: Headers,
) {
  const words = WORDS[language];
  const app = details.clientName;
  // Everything the app says about itself is escaped: anyone can write it.
  const line = (text: string, kind = "") => `<p class="${kind}">${escapeHtml(text)}</p>`;
  const body = `${line(words.allowText(app))}
    ${details.redirectIsLoopback ? line(words.localApp, "warn") : ""}
    ${line(words.from(details.clientDomain ?? details.clientId), "fine")}
    ${line(words.returnsTo(details.redirectHost), "fine")}
    <form method="post"><input type="hidden" name="handle" value="${escapeHtml(handle)}">
    <button name="decision" value="approve">${googleMark}${words.continueWithGoogle}</button>
    <button name="decision" value="deny" class="plain">${words.cancel}</button></form>`;
  return page(language, words.allowTitle(app), body, 200, headers);
}

export function notInvitedPage(language: Language, headers?: Headers) {
  const words = WORDS[language];
  return page(
    language,
    words.notInvitedTitle,
    `<p>${words.notInvitedText}</p><a class="button" href="/login">${words.again}</a>`,
    403,
    headers,
  );
}

export function failedPage(language: Language, headers?: Headers) {
  const words = WORDS[language];
  return page(
    language,
    words.failedTitle,
    `<p>${words.failedText}</p><a class="button" href="/login">${words.again}</a>`,
    400,
    headers,
  );
}

export function homePage(language: Language, signedIn: boolean, origin: string) {
  const text = TEXT[language];
  if (!signedIn) {
    return page(
      language,
      text["welcome.title"],
      `<p>${text["welcome.lead"]}</p><a class="button" href="/login">${googleMark}${text["welcome.google"]}</a><p class="fine" style="margin-top:20px">${text["welcome.privacy"]}<br>${text["welcome.invite"]}</p>`,
    );
  }
  return page(
    language,
    WORDS[language].signedInTitle,
    `<p>${text["connect.title"]}</p><ol><li>${text["connect.one"]}<code>${escapeHtml(origin)}/mcp</code></li><li>${text["connect.two"]}<a class="button" href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">${text["connect.open"]}</a></li><li>${text["connect.three"]}</li></ol>
    <form method="post" action="/logout"><button class="plain">${text["me.signOut"]}</button></form>`,
  );
}
