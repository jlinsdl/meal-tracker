// Suggested daily targets. Pure functions with no page access, so the service can use the same rules.
const KCAL_PER_KG = 7700;
const ACTIVITY = { sitting: 1.4, moving: 1.6, physical: 1.8 };
const MIN_BMI = 18.5;
const round = (value, step) => Math.round(value / step) * step;

/** Mifflin-St Jeor resting energy, in kcal per day. */
const restingKcal = ({ weight, height, age, sex }) =>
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

export function bodyProblem(body, year) {
  if (!(body.height >= 120 && body.height <= 230)) return "請填 120 到 230 之間的身高。";
  if (!(body.weight >= 30 && body.weight <= 250)) return "請填 30 到 250 之間的體重。";
  if (!(body.birth >= 1920 && body.birth <= year)) return "請填西元出生年，例如 1995。";
  if (year - body.birth < 18) return "目前只開放給滿 18 歲的人使用。";
  if (!body.sex) return "請選擇生理性別，計算時會用到。";
  if (!body.activity) return "請選擇平常的活動量。";
  return null;
}

export function goalProblem(body, goal, days, resting, targets) {
  if (!(goal.weight >= 30 && goal.weight <= 250)) return "請填 30 到 250 之間的目標體重。";
  if (bmi(goal.weight, body.height) < MIN_BMI) {
    return `以你的身高，${goal.weight} kg 過輕。目標請至少設 ${lowestHealthyWeight(body.height)} kg。`;
  }
  if (!(days >= 14)) return "達成日期請至少設在兩週後。";
  if (Object.values(targets).some((value) => !(value > 0))) return "每一項攝取目標都要大於 0。";
  if (targets.kcal < resting) {
    return `每天 ${targets.kcal.toLocaleString()} kcal 低於你的基礎代謝 ${resting.toLocaleString()} kcal。請提高熱量，或把日期往後延。`;
  }
  return null;
}

/** Faster than this is hard to keep up and loses muscle, or adds mostly fat. */
export function paceIsFast(perWeek, weight) {
  return perWeek > 0 ? perWeek > weight * 0.005 : -perWeek > weight * 0.0075;
}
