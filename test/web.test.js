import { describe, expect, it } from "vitest";
import { AGENTS } from "../src/schema";
import app from "../web/app.js?raw";
import { dish } from "../web/art.js";
import insights from "../web/insights.js?raw";
import { bodyProblem, goalProblem, suggest } from "../web/plan.js";
import { TEXT } from "../web/text.js";

const script = app + insights;
const body = { height: 165, weight: 58, age: 29, sex: "female", activity: "sitting", sessions: 3 };

describe("page languages", () => {
  it("has the same entries in both languages", () => {
    expect(Object.keys(TEXT.en).sort()).toEqual(Object.keys(TEXT.zh).sort());
    for (const [key, text] of Object.entries(TEXT.zh))
      expect(typeof TEXT.en[key]).toBe(typeof text);
  });

  it("leaves no Chinese in the English text", () => {
    for (const [key, text] of Object.entries(TEXT.en))
      expect(String(text), key).not.toMatch(/\p{Script=Han}/u);
  });

  it("has words for every key the page asks for", () => {
    const used = [...script.matchAll(/\bt\(\s*"([\w.]+)"/g)].map(([, key]) => key);
    expect(used.length).toBeGreaterThan(50);
    for (const key of used) expect(TEXT.zh, key).toHaveProperty([key]);
  });

  it("has words for everything the service can suggest", () => {
    const names = [...script.matchAll(/\bsay\("(\w+)"\)/g)].map(([, name]) => name);
    expect(names).toHaveLength(8);
    for (const name of names) {
      expect(TEXT.zh, name).toHaveProperty([`progress.${name}`]);
      expect(TEXT.zh, name).toHaveProperty([`progress.${name}Text`]);
    }
  });

  it("keeps setup terms away from people", () => {
    // That message is written for the agent. The person only passes it on.
    for (const words of Object.values(TEXT))
      for (const [key, text] of Object.entries(words))
        if (key !== "agent.museMessage")
          expect(String(text), key).not.toMatch(/API|MCP|Bearer|OAuth|金鑰|\btoken/i);
  });

  it("has words for every problem in both languages", () => {
    const { resting, targets } = suggest(body, { weight: 61 }, 180);
    const found = [
      bodyProblem({}, 2026),
      bodyProblem({ ...body, weight: 0 }, 2026),
      bodyProblem({ ...body, birth: 0 }, 2026),
      bodyProblem({ ...body, birth: 2012 }, 2026),
      bodyProblem({ ...body, birth: 1997, sex: "" }, 2026),
      bodyProblem({ ...body, birth: 1997, activity: "" }, 2026),
      goalProblem(body, { weight: 0 }, 180, resting, targets),
      goalProblem(body, { weight: 45 }, 180, resting, targets),
      goalProblem(body, { weight: 61 }, 3, resting, targets),
      goalProblem(body, { weight: 61 }, 180, resting, { ...targets, fat: 0 }),
      goalProblem(body, { weight: 61 }, 180, resting, { ...targets, kcal: 1000 }),
      goalProblem(body, { weight: 61 }, 180, resting, { ...targets, kcal: 6010 }),
    ];
    expect(found.map(({ code }) => code)).toEqual([
      "height",
      "weight",
      "birth",
      "age",
      "sex",
      "activity",
      "goalWeight",
      "underweight",
      "tooSoon",
      "zero",
      "lowKcal",
      "highKcal",
    ]);
    for (const problem of found)
      for (const words of [TEXT.zh, TEXT.en]) {
        const text = words[`problem.${problem.code}`];
        const shown = typeof text === "function" ? text(problem) : text;
        expect(shown).toBeTruthy();
        expect(shown).not.toMatch(/undefined|NaN/);
      }
  });
});

describe("pictures", () => {
  it("draws every style from empty to full", () => {
    for (const style of ["orbit", "painted", "citrus", "dusk"])
      for (const share of [0, 0.05, 0.5, 1])
        expect(dish(style, share)).not.toMatch(/undefined|NaN/);
  });
});

describe("suggested targets", () => {
  it("matches a worked example", () => {
    expect(suggest(body, { weight: 61 }, 180)).toMatchObject({
      resting: 1305,
      daily: 1925,
      targets: { kcal: 2050, protein: 105, fat: 55, carb: 285 },
    });
  });

  it("accepts a sensible goal", () => {
    const { resting, targets } = suggest(body, { weight: 61 }, 180);
    expect(goalProblem(body, { weight: 61 }, 180, resting, targets)).toBeNull();
  });
});

describe("choosing a look", () => {
  it("offers every one, during setup and later", () => {
    expect(script).toMatch(/SETUP = \["look"/);
    expect(script).toMatch(/\["look", "look", t\("me\.look"\)/);
    for (const words of Object.values(TEXT))
      for (const style of ["orbit", "painted", "citrus", "dusk"])
        expect(words[`style.${style}`]).toBeTruthy();
  });
});

describe("choosing an agent", () => {
  it("has a name and steps for each one the service knows", () => {
    for (const agent of AGENTS) {
      expect(app).toMatch(new RegExp(`^  ${agent}: \\{`, "m"));
      for (const words of Object.values(TEXT))
        for (const part of ["Text", "Steps"]) expect(words[`agent.${agent}${part}`]).toBeTruthy();
    }
  });

  it("says which ones have not been tried yet", () => {
    for (const agent of AGENTS) {
      const tested = agent === "claude";
      expect(TEXT.zh[`agent.${agent}Text`].includes("還在測試")).toBe(!tested);
      expect(TEXT.en[`agent.${agent}Text`].includes("Still being tested")).toBe(!tested);
    }
  });

  it("gives Muse everything it needs in one message", () => {
    for (const words of Object.values(TEXT)) {
      const message = words["agent.museMessage"]("https://example.com/mcp");
      for (const part of ["https://example.com/mcp", "Streamable HTTP", "Bearer token", "OAuth"])
        expect(message).toContain(part);
      // Cloudflare turns away programs that go by Python's own default name.
      expect(message).toContain("User-Agent: snapeat-connector/1.0");
    }
  });

  it("names no agent where people may use another", () => {
    for (const words of Object.values(TEXT))
      for (const [key, text] of Object.entries(words))
        if (!key.startsWith("agent."))
          expect(String(text), key).not.toMatch(/Claude|Grok|Muse|GPT/);
  });
});

describe("settings", () => {
  it("shows a short list first and keeps every answer behind it", () => {
    const groups = app.match(/const GROUPS = \{(.*?)\};/s)?.[1] ?? "";
    for (const screen of ["body", "about", "activity", "workouts", "goal", "plan", "meals"])
      expect(groups).toContain(`"${screen}"`);
  });
});
