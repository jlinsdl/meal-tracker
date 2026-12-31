// Run this yourself, once: it shows a link that ties your Google account to the data you already
// have. The link works once, for one hour. Only its hash is sent to the database.
// Usage: npm run owner:link -- https://address-of-the-service
import { spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const origin = process.argv[2]?.replace(/\/+$/, "");
if (!origin?.startsWith("https://")) {
  console.error("請在後面加上服務網址，例如：npm run owner:link -- https://example.com");
  process.exit(1);
}
const code = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(code).digest("hex");
const now = new Date();
const expires = new Date(now.getTime() + 3_600_000);
const sql = `INSERT INTO invites (id, code_hash, created_by, for_user, created_at, expires_at)
  SELECT '${randomUUID()}', '${hash}', id, id, '${now.toISOString()}', '${expires.toISOString()}'
  FROM users WHERE role = 'owner' AND google_id IS NULL RETURNING id`;
const { status, stdout, stderr } = spawnSync(
  process.execPath,
  [
    "node_modules/wrangler/bin/wrangler.js",
    "d1",
    "execute",
    "meal-tracker",
    "--remote",
    "--json",
    "--command",
    sql.replace(/\s+/g, " "),
  ],
  { encoding: "utf8" },
);
if (status !== 0) {
  console.error(`建立連結失敗：\n${stderr || stdout}`);
  process.exit(1);
}
if (JSON.parse(stdout)[0]?.results?.length !== 1) {
  console.error("你的 Google 帳號已經綁定過了，不需要再做一次。");
  process.exit(1);
}
console.log("\n用瀏覽器打開下面的連結，選你要用的 Google 帳號。1 小時內有效，只能用一次：\n");
console.log(`${origin}/join?code=${code}\n`);
console.log("這個連結能進入你的資料，不要傳給別人，也不要貼到對話。");
