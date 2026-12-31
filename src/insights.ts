import { PRODUCE_GOALS, proteinPerMeal } from "../web/plan.js";
import { addDays } from "./day";
import { MAIN_MEALS, type MainMeal, type Nutrients, sumNutrients } from "./rules";
import type { Day, Meal, MealType } from "./store";

/** Whole weeks, except the month, which is shown day by day. */
export const INSIGHT_RANGES = [30, 91, 182, 364] as const;
const DAILY_RANGE = 30;
const MIN_DAYS_FOR_AVERAGE = 3;
/** Fewer whole days than this say more about those days than about habits. */
export const MIN_DAYS_FOR_FINDINGS = 7;
const MOST_FINDINGS = 4;
const LATE_HOUR = 21;
const NUTRIENTS = ["kcal", "protein_g", "fat_g", "carb_g"] as const;
const MEAL_TYPES: MealType[] = [...MAIN_MEALS, "snack"];

type Weighing = { date: string; weight_kg: number };
type Counts = { reached: number; known: number };

/** What stands out. The page finds the words; numbers are already rounded. */
export type Finding =
  | { kind: "kcal_low" | "kcal_high" | "protein_low" | "fat_high"; average: number; gap: number }
  | { kind: "weekend_less" | "weekend_more"; gap: number }
  | { kind: "meal_protein"; meal: MainMeal; average: number; aim: number }
  | { kind: "vegetables_low" | "fruit_low"; reached: number; known: number }
  | { kind: "late"; share: number }
  | { kind: "steady"; reached: number; known: number };

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;

function averageOf(rows: Nutrients[]): Nutrients {
  const total = sumNutrients(rows);
  for (const key of NUTRIENTS) total[key] = round(total[key] / rows.length);
  return total;
}

/** Whether a day came close enough. Photos only give estimates, so exact amounts mean little. */
const REACHED: Record<keyof Nutrients, (share: number) => boolean> = {
  kcal: (share) => share >= 0.9 && share <= 1.1,
  protein_g: (share) => share >= 0.9,
  fat_g: (share) => share >= 0.8 && share <= 1.2,
  carb_g: (share) => share >= 0.8 && share <= 1.2,
};

/** "白飯 1 碗" and "白飯 半碗" are the same food. */
const foodName = (item: string) =>
  item
    .replace(/\s*[(（].*$/, "")
    .replace(/\s+(?:約|[\d½¼¾半一二兩三四五六七八九十]|half\b|about\b|an?\b).*$/i, "")
    .trim();

/**
 * Eating habits over a longer time. Averages use whole days only; what a single meal tells, such
 * as its protein, uses every meal.
 */
export function buildInsights(input: {
  range: number;
  today: string;
  /** Days with at least one meal, from twice the range. */
  days: Day[];
  weights: Weighing[];
  targetsOn: (date: string) => Nutrients;
  usualMeals: MainMeal[] | null;
  /** Local time of a meal, as HH:MM. */
  timeOf: (meal: Meal) => string;
  dayStartHour: number;
}) {
  const { range, today, targetsOn } = input;
  const from = addDays(today, 1 - range);
  const totals = new Map(input.days.map((day) => [day.date, sumNutrients(day.meals)]));
  const totalOf = (day: Day) => totals.get(day.date) ?? sumNutrients(day.meals);

  const days = input.days.filter((day) => day.date >= from);
  const whole = days.filter((day) => day.complete);
  const before = input.days.filter((day) => day.date < from && day.complete);
  const meals = days.flatMap((day) => day.meals);

  const average = whole.length >= MIN_DAYS_FOR_AVERAGE ? averageOf(whole.map(totalOf)) : null;
  const target =
    whole.length > 0 ? averageOf(whole.map((day) => targetsOn(day.date))) : targetsOn(today);
  const reached = Object.fromEntries(
    NUTRIENTS.map((key) => [
      key,
      whole.filter((day) => REACHED[key](totalOf(day)[key] / targetsOn(day.date)[key])).length,
    ]),
  ) as Nutrients;

  const byMeal = MEAL_TYPES.map((type) => {
    const eaten = meals.filter((meal) => meal.meal_type === type);
    const sum = sumNutrients(eaten);
    return {
      type,
      count: eaten.length,
      kcal: eaten.length ? round(sum.kcal / eaten.length) : 0,
      protein_g: eaten.length ? round(sum.protein_g / eaten.length) : 0,
      share: round((sum.kcal / (sumNutrients(meals).kcal || 1)) * 100),
    };
  });

  /** Monday first. */
  const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const byWeekday = Array.from({ length: 7 }, (_, index) => {
    const same = whole.filter((day) => weekday(day.date) === index);
    return {
      days: same.length,
      ...(same.length ? averageOf(same.map(totalOf)) : sumNutrients([])),
    };
  });

  /** A day is only known to lack something if every meal says so. */
  const produce = (food: keyof typeof PRODUCE_GOALS): Counts => {
    const goal = PRODUCE_GOALS[food];
    const had = (day: Day) => day.meals.filter((meal) => meal[food]).length >= goal;
    const known = whole.filter((day) => had(day) || day.meals.every((meal) => meal[food] !== null));
    return { reached: known.filter(had).length, known: known.length };
  };

  const sinceStart = (time: string) => {
    const [hour = 0, minute = 0] = time.split(":").map(Number);
    return (hour * 60 + minute - input.dayStartHour * 60 + 1440) % 1440;
  };
  const clock = (minutes: number) => {
    const at = (Math.round(minutes / 5) * 5 + input.dayStartHour * 60) % 1440;
    return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
  };
  const wholeMeals = whole.flatMap((day) => day.meals);
  const minutes = whole.map((day) => day.meals.map((meal) => sinceStart(input.timeOf(meal))));
  const lateMeals = wholeMeals.filter(
    (meal) => sinceStart(input.timeOf(meal)) >= (LATE_HOUR - input.dayStartHour) * 60,
  );
  const timing =
    whole.length >= MIN_DAYS_FOR_AVERAGE
      ? {
          first: clock(mean(minutes.map((day) => Math.min(...day)))),
          last: clock(mean(minutes.map((day) => Math.max(...day)))),
          late_share: round(
            (sumNutrients(lateMeals).kcal / (sumNutrients(wholeMeals).kcal || 1)) * 100,
          ),
        }
      : null;

  const eaten = new Map<string, number>();
  for (const meal of meals) {
    for (const food of new Set(meal.items.map(foodName).filter(Boolean))) {
      eaten.set(food, (eaten.get(food) ?? 0) + 1);
    }
  }
  const foods = [...eaten]
    .map(([name, count]) => ({ name, count }))
    .filter(({ count }) => count > 1)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 6);
  const biggest = [...meals]
    .sort((a, b) => b.kcal - a.kcal)
    .slice(0, 3)
    .map(({ name, local_date, kcal }) => ({ name, date: local_date, kcal: round(kcal) }));

  const step = range === DAILY_RANGE ? 1 : 7;
  const byDate = new Map(days.map((day) => [day.date, day]));
  const points = Array.from({ length: range / step }, (_, index) => {
    const first = addDays(from, index * step);
    const last = addDays(first, step - 1);
    const dates = Array.from({ length: step }, (_, offset) => addDays(first, offset));
    const logged = dates.flatMap((date) => byDate.get(date) ?? []);
    const complete = logged.filter((day) => day.complete);
    const shown = complete.length > 0 ? complete : step === 1 ? logged : [];
    const weights = input.weights.filter(({ date }) => date >= first && date <= last);
    return {
      from: first,
      to: last,
      days: complete.length,
      partial: complete.length === 0 && logged.length > 0,
      ...(shown.length ? averageOf(shown.map(totalOf)) : sumNutrients([])),
      target: targetsOn(last),
      weight_kg: weights.length ? round(mean(weights.map((row) => row.weight_kg)), 1) : null,
    };
  });

  const vegetables = produce("vegetables");
  const fruit = produce("fruit");
  return {
    range,
    from,
    to: today,
    days_logged: days.length,
    days_complete: whole.length,
    days_needed: Math.max(0, MIN_DAYS_FOR_FINDINGS - whole.length),
    average,
    target,
    reached,
    before: before.length >= MIN_DAYS_FOR_AVERAGE ? averageOf(before.map(totalOf)) : null,
    points,
    by_meal: byMeal,
    by_weekday: byWeekday,
    produce: { vegetables, fruit },
    timing,
    foods,
    biggest,
    calendar: Array.from({ length: range }, (_, index) => {
      const day = byDate.get(addDays(from, index));
      return !day ? "none" : day.complete ? "whole" : "partial";
    }),
    findings: findings(),
  };

  function findings(): Finding[] {
    if (!average || whole.length < MIN_DAYS_FOR_FINDINGS) return [];
    const found: Finding[] = [];
    const share = (key: keyof Nutrients) => average[key] / target[key];
    const gap = (key: keyof Nutrients) => ({
      average: average[key],
      gap: Math.abs(target[key] - average[key]),
    });
    if (share("kcal") < 0.93) found.push({ kind: "kcal_low", ...gap("kcal") });
    if (share("kcal") > 1.07) found.push({ kind: "kcal_high", ...gap("kcal") });
    if (share("protein_g") < 0.9) found.push({ kind: "protein_low", ...gap("protein_g") });

    const aim = proteinPerMeal(target.protein_g, input.usualMeals);
    const weakest = byMeal
      .filter((meal) => meal.type !== "snack" && meal.count >= 5)
      .sort((a, b) => a.protein_g - b.protein_g)[0];
    if (weakest && weakest.protein_g < aim * 0.75) {
      const meal = weakest.type as MainMeal;
      found.push({ kind: "meal_protein", meal, average: weakest.protein_g, aim });
    }

    const weekend = whole.filter((day) => weekday(day.date) >= 5).map((day) => totalOf(day).kcal);
    const workdays = whole.filter((day) => weekday(day.date) < 5).map((day) => totalOf(day).kcal);
    if (weekend.length >= 3 && workdays.length >= 5) {
      const difference = round(mean(weekend) - mean(workdays));
      if (Math.abs(difference) >= target.kcal * 0.1) {
        const kind = difference < 0 ? "weekend_less" : "weekend_more";
        found.push({ kind, gap: Math.abs(difference) });
      }
    }
    const isRare = ({ reached, known }: Counts) => known >= 5 && reached / known < 0.5;
    if (isRare(vegetables)) found.push({ kind: "vegetables_low", ...vegetables });
    if (share("fat_g") > 1.2) found.push({ kind: "fat_high", ...gap("fat_g") });
    if (isRare(fruit)) found.push({ kind: "fruit_low", ...fruit });
    if (timing && timing.late_share >= 25) found.push({ kind: "late", share: timing.late_share });
    const both = whole.filter((day) =>
      (["kcal", "protein_g"] as const).every((key) =>
        REACHED[key](totalOf(day)[key] / targetsOn(day.date)[key]),
      ),
    ).length;
    if (both / whole.length >= 0.7) {
      found.unshift({ kind: "steady", reached: both, known: whole.length });
    }
    return found.slice(0, MOST_FINDINGS);
  }
}

export type Insights = ReturnType<typeof buildInsights>;
