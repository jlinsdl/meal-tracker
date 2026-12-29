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

export const MIN_ENTRIES_PER_WEEK = 3;
const WARM_UP_DAYS = 21;
const SLOW_KG_PER_WEEK = 0.1;
const FAST_KG_PER_WEEK = 0.35;
const NEAR_TARGET_KCAL = 100;
const STEP_KCAL = 150;

export type Advice =
  | { kind: "too_early" | "not_enough_data" | "keep" | "eat_to_target" }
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
  kcalTarget: number;
  weights: number[];
  weightsTwoWeeksAgo: number[];
  /** Total per day, for days with at least one meal logged. */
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
    advice: adviseWeek(input.daysSinceStart, input.kcalTarget, trend, averageKcal),
  };
}

function adviseWeek(
  daysSinceStart: number,
  kcalTarget: number,
  trend: number | null,
  averageKcal: number | null,
): Advice {
  if (daysSinceStart < WARM_UP_DAYS) return { kind: "too_early" };
  if (trend === null) return { kind: "not_enough_data" };
  if (trend > FAST_KG_PER_WEEK) {
    return { kind: "lower_target", kcal_target: kcalTarget - STEP_KCAL };
  }
  if (trend >= SLOW_KG_PER_WEEK) return { kind: "keep" };
  if (averageKcal === null) return { kind: "not_enough_data" };
  return averageKcal >= kcalTarget - NEAR_TARGET_KCAL
    ? { kind: "raise_target", kcal_target: kcalTarget + STEP_KCAL }
    : { kind: "eat_to_target" };
}
