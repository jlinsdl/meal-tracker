// Fails when a file Git would publish contains a key, a private e-mail address or a personal file.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RULES = [
  ["meal-tracker key", /\bmt_[A-Za-z0-9_-]{30,}/],
  ["Anthropic key", /\bsk-ant-[A-Za-z0-9_-]{10,}/],
  ["generic secret key", /\bsk-[A-Za-z0-9]{20,}/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "e-mail address",
    /\b[\w.+-]+@(?!example\.com\b|users\.noreply\.github\.com\b)[\w-]+\.(?:com|net|org|tw|edu)\b/i,
  ],
];
const BLOCKED_FILES =
  /(^|\/)(PLAN\.md|\.key-hash\.json|\.dev\.vars.*|\.env.*|.*\.(xlsx|csv|jpe?g|heic|pdf))$/i;
const SKIP = /(^|\/)package-lock\.json$/;

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"])
  .toString()
  .split("\0")
  .filter(Boolean);

const problems = [];
for (const file of files) {
  if (BLOCKED_FILES.test(file)) problems.push(`${file}: this file type must not be published`);
  if (SKIP.test(file)) continue;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") continue; // deleted in the working tree
    throw error;
  }
  text.split("\n").forEach((line, index) => {
    for (const [name, pattern] of RULES) {
      if (pattern.test(line)) problems.push(`${file}:${index + 1}: possible ${name}`);
    }
  });
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`No secrets or personal files found in ${files.length} files.`);
