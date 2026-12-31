import { restingKcal } from "../web/plan.js";
import { addDays, localDate, weekStart } from "./day";
import { compareToTargets, directionOf, type Nutrients, reviewWeek, sumNutrients } from "./rules";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export type NewMeal = Nutrients & {
  request_id: string;
  eaten_at: Date;
  meal_type: MealType;
  name: string;
  items: string[];
  confidence: "high" | "medium" | "low";
  note: string | null;
};

/** `deleted: false` restores a meal that was deleted by mistake. */
export type MealChanges = Partial<Omit<NewMeal, "request_id">> & { deleted?: boolean };

type MealRow = Nutrients & {
  id: string;
  user_id: string;
  request_id: string;
  eaten_at: string;
  local_date: string;
  meal_type: MealType;
  name: string;
  items: string;
  confidence: NewMeal["confidence"];
  note: string | null;
  source: string;
  deleted_at: string | null;
};

type SettingsRow = {
  start_weight_kg: number;
  start_date: string;
  goal_weight_kg: number;
  goal_date: string;
  timezone: string;
  day_start_hour: number;
};

export type Meal = Omit<MealRow, "items"> & { items: string[] };

const toMeal = (row: MealRow): Meal => ({ ...row, items: JSON.parse(row.items) });

/** One person's records. Every query is limited to `userId`. */
export class Store {
  constructor(
    private readonly db: D1Database,
    private readonly userId: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async settings(): Promise<SettingsRow> {
    const row = await this.db
      .prepare("SELECT * FROM settings WHERE user_id = ?")
      .bind(this.userId)
      .first<SettingsRow>();
    if (!row) throw new Error("settings_missing");
    return row;
  }

  async today(): Promise<string> {
    return this.dateOf(this.now());
  }

  /** Safe to retry: the same request_id never creates a second meal. */
  async logMeal(meal: NewMeal, source: string): Promise<{ meal: Meal; created: boolean }> {
    const now = this.now().toISOString();
    const result = await this.db
      .prepare(
        `INSERT INTO meals (id, user_id, request_id, eaten_at, local_date, meal_type, name, items, kcal,
           protein_g, fat_g, carb_g, confidence, note, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, request_id) DO NOTHING`,
      )
      .bind(
        crypto.randomUUID(),
        this.userId,
        meal.request_id,
        meal.eaten_at.toISOString(),
        await this.dateOf(meal.eaten_at),
        meal.meal_type,
        meal.name,
        JSON.stringify(meal.items),
        meal.kcal,
        meal.protein_g,
        meal.fat_g,
        meal.carb_g,
        meal.confidence,
        meal.note,
        source,
        now,
        now,
      )
      .run();
    const row = await this.db
      .prepare("SELECT * FROM meals WHERE user_id = ? AND request_id = ?")
      .bind(this.userId, meal.request_id)
      .first<MealRow>();
    if (!row) throw new Error("meal_not_saved");
    return { meal: toMeal(row), created: result.meta.changes > 0 };
  }

  /** Returns null when the meal does not exist. */
  async updateMeal(id: string, changes: MealChanges): Promise<Meal | null> {
    const current = await this.db
      .prepare("SELECT * FROM meals WHERE user_id = ? AND id = ?")
      .bind(this.userId, id)
      .first<MealRow>();
    if (!current) return null;

    const now = this.now().toISOString();
    const { deleted, eaten_at, items, ...rest } = changes;
    const next: MealRow = { ...current, ...rest };
    if (items) next.items = JSON.stringify(items);
    if (eaten_at) {
      next.eaten_at = eaten_at.toISOString();
      next.local_date = await this.dateOf(eaten_at);
    }
    if (deleted !== undefined) next.deleted_at = deleted ? (current.deleted_at ?? now) : null;

    await this.db
      .prepare(
        `UPDATE meals SET eaten_at = ?, local_date = ?, meal_type = ?, name = ?, items = ?,
           kcal = ?, protein_g = ?, fat_g = ?, carb_g = ?, confidence = ?, note = ?,
           deleted_at = ?, updated_at = ?
         WHERE user_id = ? AND id = ?`,
      )
      .bind(
        next.eaten_at,
        next.local_date,
        next.meal_type,
        next.name,
        next.items,
        next.kcal,
        next.protein_g,
        next.fat_g,
        next.carb_g,
        next.confidence,
        next.note,
        next.deleted_at,
        now,
        this.userId,
        id,
      )
      .run();
    return toMeal(next);
  }

  /** Soft delete: the row stays and can be restored. */
  deleteMeal(id: string): Promise<Meal | null> {
    return this.updateMeal(id, { deleted: true });
  }

  async listMeals(from: string, to: string): Promise<Meal[]> {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM meals
         WHERE user_id = ? AND local_date BETWEEN ? AND ? AND deleted_at IS NULL
         ORDER BY eaten_at, created_at`,
      )
      .bind(this.userId, from, to)
      .all<MealRow>();
    return results.map(toMeal);
  }

  /** One weight per day: logging again on the same day replaces it. */
  async logWeight(date: string, weightKg: number, source: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO weights (user_id, local_date, weight_kg, source, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (user_id, local_date) DO UPDATE SET weight_kg = excluded.weight_kg,
           source = excluded.source, updated_at = excluded.updated_at`,
      )
      .bind(this.userId, date, weightKg, source, this.now().toISOString())
      .run();
  }

  async dayStatus(date: string) {
    const [targets, meals] = await Promise.all([this.targetsOn(date), this.listMeals(date, date)]);
    const totals = sumNutrients(meals);
    return { date, meals, targets, totals, ...compareToTargets(targets, totals) };
  }

  async weekReview(date: string) {
    const start = weekStart(date);
    const end = addDays(start, 6);
    const earlier = addDays(start, -14);
    const [settings, targets, profile, meals, weights, earlierWeights] = await Promise.all([
      this.settings(),
      this.targetsOn(date),
      this.profile(),
      this.listMeals(start, end),
      this.weights(start, end),
      this.weights(earlier, addDays(earlier, 6)),
    ]);
    const changed = await this.kcalChangedOn(date, targets.kcal);
    const daysSince = (day: string) => (Date.parse(date) - Date.parse(day)) / 86_400_000;
    const byDay = Map.groupBy(meals, (meal) => meal.local_date);
    return {
      from: start,
      to: end,
      weight_entries: weights.length,
      days_logged: byDay.size,
      ...reviewWeek({
        daysSinceStart: daysSince(settings.start_date),
        daysSinceChange: changed ? daysSince(changed) : null,
        direction: directionOf(settings.start_weight_kg, settings.goal_weight_kg),
        kcalTarget: targets.kcal,
        restingKcal:
          profile &&
          restingKcal({
            weight: weights.at(-1) ?? settings.start_weight_kg,
            height: profile.height_cm,
            age: Number(date.slice(0, 4)) - profile.birth_year,
            sex: profile.sex,
          }),
        weights,
        weightsTwoWeeksAgo: earlierWeights,
        dailyKcal: [...byDay.values()].map((day) => sumNutrients(day).kcal),
      }),
    };
  }

  /** The targets in force on a day. Days before the first targets use the first ones. */
  async targetsOn(date: string): Promise<Nutrients> {
    const row = await this.db
      .prepare(
        `SELECT kcal, protein_g, fat_g, carb_g FROM targets WHERE user_id = ?1
         ORDER BY from_date <= ?2 DESC, abs(julianday(from_date) - julianday(?2)) LIMIT 1`,
      )
      .bind(this.userId, date)
      .first<Nutrients>();
    if (!row) throw new Error("settings_missing");
    return row;
  }

  /** The day the kcal target in force on `date` replaced a different one. Null if it never did. */
  private async kcalChangedOn(date: string, kcal: number): Promise<string | null> {
    const row = await this.db
      .prepare(
        `SELECT min(from_date) AS changed FROM targets
         WHERE user_id = ?1 AND from_date <= ?2 AND from_date >
           (SELECT max(from_date) FROM targets WHERE user_id = ?1 AND from_date <= ?2 AND kcal <> ?3)`,
      )
      .bind(this.userId, date, kcal)
      .first<{ changed: string | null }>();
    return row?.changed ?? null;
  }

  private profile() {
    return this.db
      .prepare("SELECT height_cm, birth_year, sex FROM profiles WHERE user_id = ?")
      .bind(this.userId)
      .first<{ height_cm: number; birth_year: number; sex: "female" | "male" }>();
  }

  async weighings(from: string, to: string) {
    const { results } = await this.db
      .prepare(
        `SELECT local_date AS date, weight_kg FROM weights
         WHERE user_id = ? AND local_date BETWEEN ? AND ? ORDER BY local_date`,
      )
      .bind(this.userId, from, to)
      .all<{ date: string; weight_kg: number }>();
    return results;
  }

  private async weights(from: string, to: string): Promise<number[]> {
    return (await this.weighings(from, to)).map((row) => row.weight_kg);
  }

  private async dateOf(moment: Date): Promise<string> {
    const { timezone, day_start_hour } = await this.settings();
    return localDate(moment, timezone, day_start_hour);
  }
}
