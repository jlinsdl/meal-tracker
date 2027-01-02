import type { z } from "zod";
import {
  type Body,
  bodyProblem,
  goalProblem,
  isUnbalanced,
  type Problem,
  paceIsFast,
  suggest,
} from "../web/plan.js";
import { CODE_NAME } from "./codes";
import { localDate } from "./day";
import type { MainMeal, Nutrients } from "./rules";
import type { planInput, preferences } from "./schema";

const DAY = 86_400_000;
const DEFAULT_TIMEZONE = "Asia/Taipei";
const DEFAULT_DAY_START = 4;

type Profile = {
  height_cm: number;
  birth_year: number;
  sex: Body["sex"];
  activity: Body["activity"];
  sessions: number;
};
type Goal = {
  start_weight_kg: number;
  start_date: string;
  goal_weight_kg: number;
  goal_date: string;
  timezone: string;
  day_start_hour: number;
};

/** The plan is unsafe or cannot be worked out. The page turns the code into words. */
export class PlanProblem extends Error {
  constructor(readonly problem: Problem) {
    super(problem.code);
  }
}

/** One person's own settings: language, look, body, goal and daily targets. */
export class Account {
  constructor(
    private readonly db: D1Database,
    private readonly userId: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** `profile`, `goal`, `targets` and `weight_kg` are null until the person has made a plan. */
  async read() {
    const [user, profile, goal, targets, weighed] = await Promise.all([
      this.first<{
        role: "owner" | "member";
        language: string;
        look: string;
        agent: string;
        usual_meals: string | null;
        ask_missed: number;
        code_since: string | null;
      }>(
        `SELECT role, language, look, agent, usual_meals, ask_missed,
           (SELECT created_at FROM api_keys WHERE user_id = users.id AND name = '${CODE_NAME}'
              AND disabled_at IS NULL) AS code_since
         FROM users WHERE id = ?`,
      ),
      this.first<Profile>(
        "SELECT height_cm, birth_year, sex, activity, sessions FROM profiles WHERE user_id = ?",
      ),
      this.first<Goal>(
        `SELECT start_weight_kg, start_date, goal_weight_kg, goal_date, timezone, day_start_hour
         FROM settings WHERE user_id = ?`,
      ),
      this.first<Nutrients>(
        `SELECT kcal, protein_g, fat_g, carb_g FROM targets WHERE user_id = ?
         ORDER BY from_date DESC LIMIT 1`,
      ),
      this.first<{ weight_kg: number }>(
        "SELECT weight_kg FROM weights WHERE user_id = ? ORDER BY local_date DESC LIMIT 1",
      ),
    ]);
    if (!user) throw new Error("user_missing");
    const weight_kg = weighed?.weight_kg ?? goal?.start_weight_kg ?? null;
    const habits = {
      usual_meals: user.usual_meals ? (JSON.parse(user.usual_meals) as MainMeal[]) : null,
      ask_missed: user.ask_missed === 1,
    };
    return { ...user, ...habits, profile, goal, weight_kg, targets };
  }

  async setPreferences(input: z.output<typeof preferences>) {
    const { language, look, agent, usual_meals, ask_missed } = input;
    await this.db
      .prepare(
        `UPDATE users SET language = coalesce(?, language), look = coalesce(?, look),
           agent = coalesce(?, agent),
           usual_meals = coalesce(?, usual_meals), ask_missed = coalesce(?, ask_missed) WHERE id = ?`,
      )
      .bind(
        language ?? null,
        look ?? null,
        agent ?? null,
        usual_meals ? JSON.stringify(usual_meals) : null,
        ask_missed === undefined ? null : Number(ask_missed),
        this.userId,
      )
      .run();
    return this.read();
  }

  /**
   * Works out daily targets, keeps any the person set themselves, and saves everything together.
   * Nothing is saved when the plan has a problem.
   */
  async savePlan(input: z.output<typeof planInput>) {
    const before = await this.read();
    const timezone = input.timezone ?? before.goal?.timezone ?? DEFAULT_TIMEZONE;
    const dayStart = before.goal?.day_start_hour ?? DEFAULT_DAY_START;
    const today = localDate(this.now(), timezone, dayStart);
    const year = Number(today.slice(0, 4));

    const body: Body = {
      height: input.height_cm,
      weight: input.weight_kg,
      birth: input.birth_year,
      sex: input.sex,
      activity: input.activity,
      sessions: input.sessions,
    };
    refuse(bodyProblem(body, year));
    const wanted = { weight: input.goal_weight_kg };
    const days = (Date.parse(input.goal_date) - Date.parse(today)) / DAY;
    const {
      resting,
      perWeek,
      targets: suggested,
    } = suggest({ ...body, age: year - body.birth }, wanted, days);
    const own = input.targets ?? {};
    const targets = {
      kcal: own.kcal ?? suggested.kcal,
      protein: own.protein_g ?? suggested.protein,
      fat: own.fat_g ?? suggested.fat,
      carb: own.carb_g ?? suggested.carb,
    };
    refuse(goalProblem(body, wanted, days, resting, targets));

    // A new goal starts from today. Any other change keeps the progress made so far.
    const sameGoal =
      before.goal?.goal_weight_kg === input.goal_weight_kg &&
      before.goal.goal_date === input.goal_date;
    const start = sameGoal && before.goal ? before.goal : null;
    const now = this.now().toISOString();
    const changes = [
      this.db
        .prepare(
          `INSERT INTO profiles (user_id, height_cm, birth_year, sex, activity, sessions, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET height_cm = excluded.height_cm,
             birth_year = excluded.birth_year, sex = excluded.sex, activity = excluded.activity,
             sessions = excluded.sessions, updated_at = excluded.updated_at`,
        )
        .bind(this.userId, body.height, body.birth, body.sex, body.activity, body.sessions, now),
      this.db
        .prepare(
          `INSERT INTO settings (user_id, start_weight_kg, start_date, goal_weight_kg, goal_date,
             timezone, day_start_hour, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET start_weight_kg = excluded.start_weight_kg,
             start_date = excluded.start_date, goal_weight_kg = excluded.goal_weight_kg,
             goal_date = excluded.goal_date, timezone = excluded.timezone,
             updated_at = excluded.updated_at`,
        )
        .bind(
          this.userId,
          start?.start_weight_kg ?? body.weight,
          start?.start_date ?? today,
          input.goal_weight_kg,
          input.goal_date,
          timezone,
          dayStart,
          now,
        ),
      this.db
        .prepare(
          `INSERT INTO targets (user_id, from_date, kcal, protein_g, fat_g, carb_g, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, from_date) DO UPDATE SET kcal = excluded.kcal,
             protein_g = excluded.protein_g, fat_g = excluded.fat_g, carb_g = excluded.carb_g,
             updated_at = excluded.updated_at`,
        )
        .bind(this.userId, today, targets.kcal, targets.protein, targets.fat, targets.carb, now),
    ];
    if (before.weight_kg !== null && before.weight_kg !== body.weight) {
      changes.push(
        this.db
          .prepare(
            `INSERT INTO weights (user_id, local_date, weight_kg, source, updated_at)
             VALUES (?, ?, ?, 'plan', ?)
             ON CONFLICT (user_id, local_date) DO UPDATE SET weight_kg = excluded.weight_kg,
               source = excluded.source, updated_at = excluded.updated_at`,
          )
          .bind(this.userId, today, body.weight, now),
      );
    }
    await this.db.batch(changes);

    return {
      ...(await this.read()),
      suggested: {
        kcal: suggested.kcal,
        protein_g: suggested.protein,
        fat_g: suggested.fat,
        carb_g: suggested.carb,
      },
      kg_per_week: Math.round(perWeek * 100) / 100,
      warnings: [
        ...(paceIsFast(perWeek, body.weight) ? ["fast_pace"] : []),
        ...(isUnbalanced(targets) ? ["nutrients_do_not_match_kcal"] : []),
      ],
    };
  }

  private first<Row>(query: string): Promise<Row | null> {
    return this.db.prepare(query).bind(this.userId).first<Row>();
  }
}

function refuse(problem: Problem | null) {
  if (problem) throw new PlanProblem(problem);
}
