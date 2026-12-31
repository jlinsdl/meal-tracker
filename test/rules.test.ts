import { describe, expect, it } from "vitest";
import { compareToTargets, directionOf, reviewWeek, sumNutrients } from "../src/rules";

const targets = { kcal: 2000, protein_g: 100, fat_g: 60, carb_g: 250 };

describe("compareToTargets", () => {
  it("reports what is still missing", () => {
    const totals = sumNutrients([
      { kcal: 500, protein_g: 30, fat_g: 15, carb_g: 60 },
      { kcal: 700.4, protein_g: 25, fat_g: 20, carb_g: 90 },
    ]);
    expect(compareToTargets(targets, totals)).toEqual({
      missing: { kcal: 800, protein_g: 45, fat_g: 25, carb_g: 100 },
      exceeded: {},
    });
  });

  it("reports an excess separately and leaves out what is exactly met", () => {
    const totals = { kcal: 2100, protein_g: 100, fat_g: 69, carb_g: 200 };
    expect(compareToTargets(targets, totals)).toEqual({
      missing: { carb_g: 50 },
      exceeded: { kcal: 100, fat_g: 9 },
    });
  });
});

describe("reviewWeek", () => {
  const review = (now: number, input: Partial<Parameters<typeof reviewWeek>[0]> = {}) =>
    reviewWeek({
      daysSinceStart: 30,
      daysSinceChange: null,
      direction: "gain",
      restingKcal: 1500,
      kcalTarget: 2000,
      weights: [now, now, now],
      weightsTwoWeeksAgo: [70, 70, 70],
      dailyKcal: [2000, 2000, 2000],
      ...input,
    });

  it("divides the two-week change by two", () => {
    expect(review(70.5).trend_kg_per_week).toBe(0.25);
  });

  it("raises the target when weight is slow although the target was eaten", () => {
    expect(review(70.1, { dailyKcal: [1900, 1900, 1900] }).advice).toEqual({
      kind: "raise_target",
      kcal_target: 2150,
    });
  });

  it("asks to reach the target first when too little was eaten", () => {
    expect(review(70.1, { dailyKcal: [1899, 1899, 1899] }).advice).toEqual({
      kind: "eat_to_target",
    });
  });

  it("lowers the target when weight rises too fast", () => {
    expect(review(70.72).advice).toEqual({ kind: "lower_target", kcal_target: 1850 });
  });

  it.each([70.2, 70.7])("keeps the target at the edges of the range (%s kg)", (weight) => {
    expect(review(weight).advice).toEqual({ kind: "keep" });
  });

  it("gives no trend with fewer than three weights in either week", () => {
    for (const input of [{ weights: [71, 71] }, { weightsTwoWeeksAgo: [70, 70] }]) {
      const result = review(71, input);
      expect(result.trend_kg_per_week).toBeNull();
      expect(result.advice).toEqual({ kind: "not_enough_data" });
    }
  });

  it("does not raise the target when too few days were logged", () => {
    expect(review(70, { dailyKcal: [2000, 2000] }).advice).toEqual({ kind: "not_enough_data" });
  });

  it("gives no advice in the first three weeks", () => {
    expect(review(70, { daysSinceStart: 20 }).advice).toEqual({ kind: "too_early" });
    expect(review(70, { daysSinceStart: 21 }).advice.kind).toBe("raise_target");
  });

  it("waits two weeks after a change before suggesting another", () => {
    expect(review(70, { daysSinceChange: 13 }).advice).toEqual({ kind: "recently_changed" });
    expect(review(70, { daysSinceChange: 14 }).advice.kind).toBe("raise_target");
    expect(review(70.4, { daysSinceChange: 0 }).advice).toEqual({ kind: "keep" });
  });

  describe("when losing weight", () => {
    const losing = (now: number, input = {}) => review(now, { direction: "lose", ...input }).advice;

    it.each([69.8, 69])("keeps the target at a good pace (%s kg)", (weight) => {
      expect(losing(weight)).toEqual({ kind: "keep" });
    });
    it("raises the target when weight drops too fast, whatever was eaten", () => {
      const raise = { kind: "raise_target", kcal_target: 2150 };
      expect(losing(68.8)).toEqual(raise);
      expect(losing(68.8, { dailyKcal: [] })).toEqual(raise);
    });
    it("lowers the target only if it was followed", () => {
      expect(losing(70)).toEqual({ kind: "lower_target", kcal_target: 1850 });
      expect(losing(70, { dailyKcal: [2200, 2200, 2200] })).toEqual({ kind: "eat_to_target" });
      expect(losing(70, { dailyKcal: [2000] })).toEqual({ kind: "not_enough_data" });
    });
    it("never goes below resting energy", () => {
      expect(losing(70, { restingKcal: 1850 }).kind).toBe("lower_target");
      expect(losing(70, { restingKcal: 1851 })).toEqual({ kind: "at_safe_minimum" });
    });
  });

  it("corrects drift either way when holding weight", () => {
    const holding = (now: number) => review(now, { direction: "hold" }).advice.kind;
    expect([69.6, 69.7, 70, 70.3, 70.4].map(holding)).toEqual([
      "raise_target",
      "keep",
      "keep",
      "keep",
      "lower_target",
    ]);
  });

  it("tells the direction from the goal", () => {
    expect([directionOf(70, 72), directionOf(70, 70.05), directionOf(70, 65)]).toEqual([
      "gain",
      "hold",
      "lose",
    ]);
  });
});
