export type Body = {
  height: number;
  weight: number;
  birth: number;
  sex: "female" | "male";
  activity: "sitting" | "moving" | "physical";
  sessions: number;
};
export type Targets = { kcal: number; protein: number; fat: number; carb: number };
export type Problem = {
  code: string;
  lowest?: number;
  resting?: number;
  goal?: number;
  kcal?: number;
};

export function restingKcal(body: {
  weight: number;
  height: number;
  age: number;
  sex: Body["sex"];
}): number;
export function suggest(
  body: Body & { age: number },
  goal: { weight: number },
  days: number,
): { resting: number; daily: number; perWeek: number; targets: Targets };
export function kcalFromNutrients(targets: Omit<Targets, "kcal">): number;
export function bodyProblem(body: Body, year: number): Problem | null;
export function goalProblem(
  body: Pick<Body, "height">,
  goal: { weight: number },
  days: number,
  resting: number,
  targets: Targets,
): Problem | null;
export function paceIsFast(perWeek: number, weight: number): boolean;
export function isUnbalanced(targets: Targets): boolean;
export const PRODUCE_GOALS: { vegetables: number; fruit: number };
export function proteinPerMeal(target: number, usualMeals: string[] | null): number;
