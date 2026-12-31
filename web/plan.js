// Suggested daily targets and safety limits. The page uses these for instant feedback, and the
// service runs the same rules again before it saves anything.
const KCAL_PER_KG = 7700;
const ACTIVITY = { sitting: 1.4, moving: 1.6, physical: 1.8 };
const MIN_BMI = 18.5;
/** How many meals a day should have a real portion of these. */
export const PRODUCE_GOALS = { vegetables: 2, fruit: 1 };
/** More protein than this in one sitting adds little. */
const MOST_PROTEIN_PER_MEAL = 40;

const MAX_KCAL = 6000;
const round = (value, step) => Math.round(value / step) * step;

/** Mifflin-St Jeor resting energy, in kcal per day. */
export const restingKcal = ({ weight, height, age, sex }) =>
  10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161);

const bmi = (weight, height) => weight / (height / 100) ** 2;
const lowestHealthyWeight = (height) => Math.ceil(MIN_BMI * (height / 100) ** 2 * 10) / 10;

export function suggest(body, goal, days) {
  const resting = restingKcal(body);
  const daily = resting * Math.min(ACTIVITY[body.activity] + 0.025 * body.sessions, 2.2);
  const perWeek = ((goal.weight - body.weight) / days) * 7;
  const kcal = round(daily + (perWeek * KCAL_PER_KG) / 7, 10);
  const protein = round((body.sessions >= 2 ? 1.8 : 1.6) * body.weight, 5);
  const fat = round((kcal * 0.25) / 9, 5);
  const carb = Math.max(0, round((kcal - protein * 4 - fat * 9) / 4, 5));
  return {
    resting: Math.round(resting),
    daily: Math.round(daily),
    perWeek,
    targets: { kcal, protein, fat, carb },
  };
}

export const kcalFromNutrients = ({ protein, fat, carb }) => protein * 4 + fat * 9 + carb * 4;

/** True when protein, fat and carbs add up to something quite different from the kcal target. */
export const isUnbalanced = (targets) => Math.abs(kcalFromNutrients(targets) - targets.kcal) > 100;

/** Returns null, or the code of the first problem. The page turns codes into words. */
export function bodyProblem(body, year) {
  if (!(body.height >= 120 && body.height <= 230)) return { code: "height" };
  if (!(body.weight >= 30 && body.weight <= 250)) return { code: "weight" };
  if (!(body.birth >= 1920 && body.birth <= year)) return { code: "birth" };
  if (year - body.birth < 18) return { code: "age" };
  if (!body.sex) return { code: "sex" };
  if (!body.activity) return { code: "activity" };
  return null;
}

export function goalProblem(body, goal, days, resting, targets) {
  if (!(goal.weight >= 30 && goal.weight <= 250)) return { code: "goalWeight" };
  if (bmi(goal.weight, body.height) < MIN_BMI) {
    return { code: "underweight", goal: goal.weight, lowest: lowestHealthyWeight(body.height) };
  }
  if (!(days >= 14)) return { code: "tooSoon" };
  if (targets.kcal < resting) return { code: "lowKcal", kcal: targets.kcal, resting };
  if (Object.values(targets).some((value) => !(value > 0))) return { code: "zero" };
  if (targets.kcal > MAX_KCAL) return { code: "highKcal" };
  return null;
}

/** Faster than this is hard to keep up and loses muscle, or adds mostly fat. */
export function paceIsFast(perWeek, weight) {
  return perWeek > 0 ? perWeek > weight * 0.005 : -perWeek > weight * 0.0075;
}

/** Protein to aim for in one sitting: the day's target over the usual meals and one snack. */
export function proteinPerMeal(target, usualMeals) {
  const sittings = (usualMeals?.length || 3) + 1;
  return Math.min(Math.round(target / sittings / 5) * 5, MOST_PROTEIN_PER_MEAL);
}
