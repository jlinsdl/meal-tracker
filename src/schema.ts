import { z } from "zod";
import { INSIGHT_RANGES } from "./insights";
import { MAIN_MEALS } from "./rules";

const kcal = z.number().min(0).max(5000).describe("Energy of the whole portion eaten, in kcal");
const protein_g = z.number().min(0).max(400).describe("Protein in grams");
const fat_g = z.number().min(0).max(400).describe("Fat in grams");
const carb_g = z.number().min(0).max(800).describe("Carbohydrate in grams");
const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .describe("Short name, in the language of your replies");
const items = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .describe("Foods seen, with portion, in the language of your replies, such as 白飯 1 碗");
const confidence = z
  .enum(["high", "medium", "low"])
  .describe(
    "high: read from a nutrition label. low: the photo is unclear or the portion is a guess",
  );
const meal_type = z.enum(["breakfast", "lunch", "dinner", "snack"]);
const vegetables = z
  .boolean()
  .describe(
    "Whether the meal has a real portion of vegetables: about half a fist or more. Garnish does not count. Always give this when you can see or know the food",
  );
const fruit = z
  .boolean()
  .describe(
    "Whether the meal has a real portion of whole fruit: about half a fist or more. Juice, jam and flavouring do not count. Always give this when you can see or know the food",
  );
const note = z.string().trim().max(300);
const eaten_at = z.iso
  .datetime({ offset: true })
  .describe("When it was eaten, with UTC offset, such as 2026-03-10T12:35:00+08:00");

export const date = z.iso.date().describe("Date as YYYY-MM-DD");
export const mealId = z.string().min(1).max(100).describe("The meal's id");

export const newMeal = z.strictObject({
  request_id: z
    .string()
    .min(8)
    .max(100)
    .describe("A new unique id for this meal. Reuse the same id only to retry the same call"),
  name,
  items: items.default([]),
  kcal,
  protein_g,
  fat_g,
  carb_g,
  confidence,
  vegetables: vegetables.optional(),
  fruit: fruit.optional(),
  meal_type: meal_type.optional().describe("Leave out unless the user said which meal it was"),
  eaten_at: eaten_at.optional().describe(`${eaten_at.description}. Leave out when eaten just now`),
  note: note.optional(),
});

export const mealChanges = z.strictObject({
  name: name.optional(),
  items: items.optional(),
  kcal: kcal.optional(),
  protein_g: protein_g.optional(),
  fat_g: fat_g.optional(),
  carb_g: carb_g.optional(),
  confidence: confidence.optional(),
  vegetables: vegetables.optional(),
  fruit: fruit.optional(),
  meal_type: meal_type.optional(),
  eaten_at: eaten_at.optional(),
  note: note.optional(),
  restore: z.literal(true).optional().describe("Brings back a meal that was deleted by mistake"),
});

export const weight = z.strictObject({
  weight_kg: z.number().min(30).max(250).describe("Body weight in kg"),
});

export const insightRange = z.coerce.number().pipe(z.literal([...INSIGHT_RANGES]));

export const dayMark = z.strictObject({
  complete: z
    .boolean()
    .describe(
      "true: everything eaten that day is logged, even if a usual meal is missing. false: something is missing",
    ),
});

/** The agents the page has steps for. Any other that can add an address works as "other". */
export const AGENTS = ["claude", "grok", "grokbot", "muse", "chatgpt", "other"] as const;

export const preferences = z.strictObject({
  language: z.enum(["zh", "en"]).optional(),
  agent: z.enum(AGENTS).optional(),
  look: z.enum(["orbit", "painted", "citrus", "dusk"]).optional(),
  /** Empty when the person has no usual meals. Then no day is taken to be incomplete. */
  usual_meals: z
    .array(z.enum(MAIN_MEALS))
    .transform((meals) => MAIN_MEALS.filter((meal) => meals.includes(meal)))
    .optional(),
  ask_missed: z.boolean().optional(),
});

const timezone = z
  .string()
  .max(60)
  .refine((name) => {
    try {
      return Boolean(new Intl.DateTimeFormat("en", { timeZone: name }));
    } catch {
      return false;
    }
  }, "Unknown time zone");

/** Ranges and safety limits are checked in web/plan.js, which can explain what is wrong. */
export const planInput = z.strictObject({
  height_cm: z.number(),
  weight_kg: z.number(),
  birth_year: z.int(),
  sex: z.enum(["female", "male"]),
  activity: z.enum(["sitting", "moving", "physical"]),
  sessions: z.int().min(0).max(7),
  goal_weight_kg: z.number(),
  goal_date: date,
  timezone: timezone.optional(),
  /** Only the targets the person set themselves. The rest are worked out. */
  targets: z
    .strictObject({ kcal: z.int(), protein_g: z.int(), fat_g: z.int(), carb_g: z.int() })
    .partial()
    .optional(),
});
