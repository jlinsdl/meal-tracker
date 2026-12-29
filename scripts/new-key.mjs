// Run this yourself: it shows a new connector key once. Only its hash is written to disk.
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const key = `mt_${randomBytes(32).toString("base64url")}`;
const hash = createHash("sha256").update(key).digest("hex");
writeFileSync(
  new URL("../.key-hash.json", import.meta.url),
  `${JSON.stringify({ CONNECTOR_KEY_HASH: hash })}\n`,
);

console.log("\n請把下面整行存進密碼管理工具，它只會顯示這一次：\n");
console.log(`Bearer ${key}\n`);
console.log("不要貼到對話或 GitHub。雜湊已存到 .key-hash.json，可以交給 Claude 部署。");
