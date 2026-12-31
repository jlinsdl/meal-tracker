import type { z } from "zod";
import { proteinPerMeal } from "../web/plan.js";
import { Account, PlanProblem } from "./account";
import type { Caller } from "./auth";
import { addDays, localTime, mealTypeAt } from "./day";
import { buildInsights } from "./insights";
import { MIN_ENTRIES_PER_WEEK, sumNutrients } from "./rules";
import type { mealChanges, newMeal, planInput, preferences } from "./schema";
import { type Meal, Store } from "./store";

const MAX_RANGE_DAYS = 92;
const WEIGHT_CHART_DAYS = 28;
const CLOCK_SLACK_MS = 10 * 60_000;

/** A problem the caller can fix. The message is written for the agent or app that called. */
export class ActionError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 413 | 422 | 503,
    readonly code: string,
    message: string,
    readonly details: object = {},
  ) {
    super(message);
  }
}

/** What an agent or app can do. MCP offers the meal log; HTTP also offers the account and plan. */
export class Actions {
  private readonly store: Store;
  private readonly account: Account;

  constructor(
    db: D1Database,
    private readonly caller: Caller,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.store = new Store(db, caller.userId, now);
    this.account = new Account(db, caller.userId, now);
  }

  async logMeal(input: z.output<typeof newMeal>) {
    this.requireWrite();
    const { timezone } = await this.settings();
    const eatenAt = this.pastMoment(input.eaten_at) ?? this.now();
    const { meal, created } = await this.store.logMeal(
      {
        ...input,
        eaten_at: eatenAt,
        meal_type: input.meal_type ?? mealTypeAt(eatenAt, timezone),
        vegetables: input.vegetables ?? null,
        fruit: input.fruit ?? null,
        note: input.note ?? null,
      },
      this.caller.name,
    );
    const saved = await this.withDay(meal);
    const question = saved.day.meals_logged === 1 ? await this.missedYesterday(meal) : null;
    return {
      result: created ? "created" : "already_logged",
      ...saved,
      ...(question && { ask_about_yesterday: question }),
    };
  }

  /** Asked at most once a day, with the first meal of today, and only if the person wants it. */
  private async missedYesterday(meal: Meal) {
    const today = await this.store.today();
    if (meal.local_date !== today) return null;
    const yesterday = addDays(today, -1);
    const [{ ask_missed }, [day]] = await Promise.all([
      this.store.habits(),
      this.store.days(yesterday, yesterday),
    ]);
    if (!ask_missed || !day || day.missed.length === 0) return null;
    return { date: yesterday, not_logged: day.missed };
  }

  async markDay(date: string, complete: boolean) {
    this.requireWrite();
    const today = await this.today();
    if (date > today) throw new ActionError(400, "date_in_future", `Today is ${today}.`);
    if ((await this.store.listMeals(date, date)).length === 0) {
      throw new ActionError(404, "nothing_logged", "No meals were logged on this day.");
    }
    await this.store.markDay(date, complete);
    return { result: "saved", date, complete };
  }

  async updateMeal(id: string, input: z.output<typeof mealChanges>) {
    this.requireWrite();
    const { restore, eaten_at, ...fields } = input;
    if (Object.keys(input).length === 0) {
      throw new ActionError(400, "nothing_to_change", "Give at least one field to change.");
    }
    const meal = await this.store.updateMeal(id, {
      ...fields,
      ...(eaten_at && { eaten_at: this.pastMoment(eaten_at) }),
      ...(restore && { deleted: false }),
    });
    return { result: "updated", ...(await this.withDay(this.found(meal))) };
  }

  async deleteMeal(id: string) {
    this.requireWrite();
    const meal = this.found(await this.store.deleteMeal(id));
    return { result: "deleted", ...(await this.withDay(meal)) };
  }

  async logWeight(weightKg: number, date?: string) {
    this.requireWrite();
    const today = await this.today();
    const day = date ?? today;
    if (day > today) throw new ActionError(400, "date_in_future", `Today is ${today}.`);
    await this.store.logWeight(day, weightKg, this.caller.name);
    const { weight_entries } = await this.store.weekReview(day);
    return {
      result: "saved",
      date: day,
      weight_kg: weightKg,
      entries_this_week: weight_entries,
      entries_needed_for_average: MIN_ENTRIES_PER_WEEK,
    };
  }

  async deleteWeight(date: string) {
    this.requireWrite();
    if (!(await this.store.deleteWeight(date))) {
      throw new ActionError(404, "weight_not_found", "No weight was logged on this day.");
    }
    return { result: "deleted", date };
  }

  /** Everything recorded on one day, for looking back and correcting. */
  async getDay(date: string) {
    const [status, [day], [weighed]] = await Promise.all([
      this.getStatus(date),
      this.store.days(date, date),
      this.store.weighings(date, date),
    ]);
    return {
      ...status,
      complete: day?.complete ?? false,
      missed: day?.missed ?? [],
      weight_kg: weighed?.weight_kg ?? null,
    };
  }

  async getStatus(date?: string) {
    const { timezone } = await this.settings();
    const { meals, ...day } = await this.store.dayStatus(date ?? (await this.today()));
    return { ...day, meals: meals.map((meal) => present(meal, timezone)) };
  }

  async listMeals(from: string, to: string) {
    if (from > to || addDays(from, MAX_RANGE_DAYS) <= to) {
      throw new ActionError(400, "invalid_range", `Ask for 1 to ${MAX_RANGE_DAYS} days.`);
    }
    const { timezone } = await this.settings();
    const meals = await this.store.listMeals(from, to);
    return { from, to, meals: meals.map((meal) => present(meal, timezone)) };
  }

  async getWeek(date?: string) {
    await this.settings();
    return this.store.weekReview(date ?? (await this.today()));
  }

  /** Everything the page shows. `log` is null until the person has made a plan. */
  async getOverview() {
    const account = await this.account.read();
    if (!account.goal || !account.targets) return { ...account, log: null };
    const { timezone } = account.goal;
    const today = await this.store.today();
    const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const portion = proteinPerMeal(account.targets.protein_g, account.usual_meals);
    const [logged, weights, review] = await Promise.all([
      this.store.days(addDays(today, -6), today),
      this.store.weighings(addDays(today, 1 - WEIGHT_CHART_DAYS), today),
      this.latestReview(today),
    ]);
    const byDate = new Map(logged.map((day) => [day.date, day]));
    const log = {
      today,
      meals: (byDate.get(today)?.meals ?? []).map((meal) => present(meal, timezone)),
      days: week.map((date) => {
        const day = byDate.get(date);
        const eaten = day?.meals ?? [];
        return {
          date,
          meals: eaten.length,
          ...sumNutrients(eaten),
          protein_meals: eaten.filter((meal) => Math.round(meal.protein_g) >= portion).length,
          complete: day?.complete ?? false,
          missed: day?.missed ?? [],
        };
      }),
      weights,
      review,
    };
    return { ...account, log };
  }

  /** Eating habits over the last `range` days, compared with the same time before. */
  async getInsights(range: number) {
    const { timezone, day_start_hour } = await this.settings();
    const today = await this.store.today();
    const from = addDays(today, 1 - range);
    const [days, weights, targetsOn, { usual_meals }] = await Promise.all([
      this.store.days(addDays(from, -range), today),
      this.store.weighings(from, today),
      this.store.targetHistory(),
      this.store.habits(),
    ]);
    return buildInsights({
      range,
      today,
      days,
      weights,
      targetsOn,
      usualMeals: usual_meals,
      timeOf: (meal) => localTime(new Date(meal.eaten_at), timezone).slice(11),
      dayStartHour: day_start_hour,
    });
  }

  /** Early in a week there is too little to go on, so last week's advice stays while it applies. */
  private async latestReview(today: string) {
    const current = await this.store.weekReview(today);
    if (current.advice.kind !== "not_enough_data") return current;
    const lastWeek = addDays(current.from, -1);
    const [last, targets, lastTargets] = await Promise.all([
      this.store.weekReview(lastWeek),
      this.store.targetsOn(today),
      this.store.targetsOn(lastWeek),
    ]);
    const applies = last.advice.kind !== "not_enough_data" && targets.kcal === lastTargets.kcal;
    return applies ? last : current;
  }

  getAccount() {
    return this.account.read();
  }

  async setPreferences(input: z.output<typeof preferences>) {
    this.requireWrite();
    return this.account.setPreferences(input);
  }

  async savePlan(input: z.output<typeof planInput>) {
    this.requireWrite();
    try {
      return await this.account.savePlan(input);
    } catch (error) {
      if (!(error instanceof PlanProblem)) throw error;
      const { problem } = error;
      throw new ActionError(422, "plan_problem", `Not saved: ${problem.code}.`, { problem });
    }
  }

  private requireWrite() {
    if (this.caller.scope !== "write") {
      throw new ActionError(403, "read_only_key", "This key can only read.");
    }
  }

  private async settings() {
    try {
      return await this.store.settings();
    } catch (error) {
      if (error instanceof Error && error.message === "settings_missing") {
        throw new ActionError(503, "settings_missing", "Daily targets have not been set up yet.");
      }
      throw error;
    }
  }

  private async today(): Promise<string> {
    await this.settings();
    return this.store.today();
  }

  private pastMoment(value: string | undefined): Date | undefined {
    if (value === undefined) return undefined;
    const moment = new Date(value);
    if (moment.getTime() > this.now().getTime() + CLOCK_SLACK_MS) {
      throw new ActionError(
        400,
        "eaten_at_in_future",
        `eaten_at is in the future. The time now is ${this.now().toISOString()}.`,
      );
    }
    return moment;
  }

  private found(meal: Meal | null): Meal {
    if (!meal) throw new ActionError(404, "meal_not_found", "There is no meal with this id.");
    return meal;
  }

  private async withDay(meal: Meal) {
    const { timezone } = await this.settings();
    const { meals, ...day } = await this.store.dayStatus(meal.local_date);
    return { meal: present(meal, timezone), day: { ...day, meals_logged: meals.length } };
  }
}

function present(meal: Meal, timezone: string) {
  const { user_id, request_id, eaten_at, local_date, deleted_at, source, ...shown } = meal;
  return {
    ...shown,
    date: local_date,
    time: localTime(new Date(eaten_at), timezone),
    deleted: deleted_at !== null,
  };
}
