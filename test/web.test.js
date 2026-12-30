import { describe, expect, it } from "vitest";
import page from "../web/index.html?raw";
import { bodyProblem, goalProblem, suggest } from "../web/plan.js";
import { TEXT } from "../web/text.js";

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

  it("shows the same Chinese in the page as in the list", () => {
    const tagged = [...page.matchAll(/data-t="([^"]+)"[^>]*>([^<]*)</g)];
    expect(tagged.length).toBeGreaterThan(60);
    for (const [, key, text] of tagged) expect(text, key).toBe(TEXT.zh[key]);
    for (const [, key, text] of page.matchAll(/aria-label="([^"]+)" data-t-label="([^"]+)"/g))
      expect(TEXT.zh[text]).toBe(key);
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
