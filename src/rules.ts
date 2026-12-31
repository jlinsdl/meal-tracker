import { PRODUCE_GOALS } from "../web/plan.js";

export type Nutrients = { kcal: number; protein_g: number; fat_g: number; carb_g: number };

const NUTRIENTS = ["kcal", "protein_g", "fat_g", "carb_g"] as const;

export function sumNutrients(rows: Nutrients[]): Nutrients {
  const total: Nutrients = { kcal: 0, protein_g: 0, fat_g: 0, carb_g: 0 };
  for (const row of rows) for (const key of NUTRIENTS) total[key] += row[key];
  return total;
}

/** Splits target minus total into what is still missing and what went over. Never negative. */
export function compareToTargets(targets: Nutrients, totals: Nutrients) {
  const missing: Partial<Nutrients> = {};
  const exceeded: Partial<Nutrients> = {};
  for (const key of NUTRIENTS) {
    const gap = Math.round(targets[key] - totals[key]);
    if (gap > 0) missing[key] = gap;
    if (gap < 0) exceeded[key] = -gap;
  }
  return { missing, exceeded };
}

export const MAIN_MEALS = ["breakfast", "lunch", "dinner"] as const;
export type MainMeal = (typeof MAIN_MEALS)[number];
/** Until someone says which meals they usually eat. Many people skip breakfast. */
const EXPECTED_MEALS: MainMeal[] = ["lunch", "dinner"];

/** The usual meals that were not logged. Then the day was probably not logged in full. */
export function missedMeals(usual: MainMeal[] | null, logged: string[]): MainMeal[] {
  return (usual ?? EXPECTED_MEALS).filter((meal) => !logged.includes(meal));
}

type Produce = keyof typeof PRODUCE_GOALS;
const PRODUCE = ["vegetables", "fruit"] as const satisfies Produce[];

/** Vegetables and fruit the day still lacks. Meals without that information count in its favour. */
export function missingProduce(meals: Record<Produce, boolean | null>[]): Produce[] {
  return PRODUCE.filter(
    (food) => meals.filter((meal) => meal[food] !== false).length < PRODUCE_GOALS[food],
  );
}

export const MIN_ENTRIES_PER_WEEK = 3;
const WARM_UP_DAYS = 21;
/** After a change, weight needs this long to show whether it worked. */
const SETTLE_DAYS = 14;
const NEAR_TARGET_KCAL = 100;
const STEP_KCAL = 150;

export type Direction = "gain" | "hold" | "lose";

export function directionOf(startKg: number, goalKg: number): Direction {
  if (Math.abs(goalKg - startKg) < 0.1) return "hold";
  return goalKg > startKg ? "gain" : "lose";
}

/** The weekly change, in kg, that needs no adjustment. */
function goodRange(direction: Direction, weightKg: number): [low: number, high: number] {
  if (direction === "gain") return [0.1, 0.35];
  if (direction === "hold") return [-0.15, 0.15];
  return [-0.0075 * weightKg, -0.1];
}

export type Advice =
  | {
      kind:
        | "too_early"
        | "recently_changed"
        | "not_enough_data"
        | "keep"
        | "eat_to_target"
        | "at_safe_minimum";
    }
  | { kind: "raise_target" | "lower_target"; kcal_target: number };

function average(values: number[]): number | null {
  if (values.length < MIN_ENTRIES_PER_WEEK) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Weight trend and calorie advice for one week. This only suggests: the user decides whether
 * to change the target.
 */
export function reviewWeek(input: {
  daysSinceStart: number;
  /** Null when the kcal target has never changed. */
  daysSinceChange: number | null;
  direction: Direction;
  kcalTarget: number;
  /** Advice never goes below this. Null when the person has not told us about themselves. */
  restingKcal: number | null;
  weights: number[];
  weightsTwoWeeksAgo: number[];
  /** Total per day, for days that were logged in full. */
  dailyKcal: number[];
}) {
  const averageWeight = average(input.weights);
  const earlierWeight = average(input.weightsTwoWeeksAgo);
  const averageKcal = average(input.dailyKcal);
  const trend =
    averageWeight === null || earlierWeight === null
      ? null
      : Math.round(((averageWeight - earlierWeight) / 2) * 100) / 100;

  return {
    average_weight_kg: averageWeight === null ? null : Math.round(averageWeight * 100) / 100,
    average_kcal: averageKcal === null ? null : Math.round(averageKcal),
    trend_kg_per_week: trend,
    advice: adviseWeek(input, averageWeight, trend, averageKcal),
  };
}

function adviseWeek(
  input: {
    daysSinceStart: number;
    daysSinceChange: number | null;
    direction: Direction;
    kcalTarget: number;
    restingKcal: number | null;
  },
  averageWeight: number | null,
  trend: number | null,
  averageKcal: number | null,
): Advice {
  const { direction, kcalTarget } = input;
  if (input.daysSinceStart < WARM_UP_DAYS) return { kind: "too_early" };
  if (trend === null || averageWeight === null) return { kind: "not_enough_data" };
  const [low, high] = goodRange(direction, averageWeight);
  if (trend >= low && trend <= high) return { kind: "keep" };

  if (input.daysSinceChange !== null && input.daysSinceChange < SETTLE_DAYS) {
    return { kind: "recently_changed" };
  }

  const eatLess = trend > high;
  // Moving towards the goal too fast always needs a change. Otherwise the target is only wrong
  // if the person has actually been eating to it.
  const tooFast = eatLess ? direction === "gain" : direction === "lose";
  if (!tooFast) {
    if (averageKcal === null) return { kind: "not_enough_data" };
    const ateToTarget = eatLess
      ? averageKcal <= kcalTarget + NEAR_TARGET_KCAL
      : averageKcal >= kcalTarget - NEAR_TARGET_KCAL;
    if (!ateToTarget) return { kind: "eat_to_target" };
  }
  if (!eatLess) return { kind: "raise_target", kcal_target: kcalTarget + STEP_KCAL };
  const lower = kcalTarget - STEP_KCAL;
  return input.restingKcal !== null && lower < input.restingKcal
    ? { kind: "at_safe_minimum" }
    : { kind: "lower_target", kcal_target: lower };
}
