import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ActionError, type Actions } from "./actions";
import { MAX_BODY_BYTES } from "./api";
import type { Caller, Language } from "./auth";
import { date, dayMark, mealChanges, mealId, newMeal, weight } from "./schema";

/** Everything that changes with the person's language. */
const WORDS = {
  zh: {
    language: "Traditional Chinese",
    logged: "已記錄午餐（12/30 12:35）：雞腿便當",
    about: "約",
    missing: "今天還缺：1,150 kcal｜蛋白質 52 g",
    exceeded: "已超過",
    foods: "可以補充：蛋白質（豆魚蛋肉、乳品）、蔬菜",
    missed: "昨天沒看到晚餐，是漏記了嗎？",
    described: "中午吃了雞腿便當，飯半碗",
    get_status: "查今天還缺多少",
    list_meals: "查餐點明細",
    get_week: "查每週總結",
    log_meal: "記錄餐點",
    update_meal: "修改餐點",
    delete_meal: "刪除餐點",
    mark_day: "確認一天記完了",
    log_weight: "記錄體重",
  },
  en: {
    language: "English",
    logged: "Lunch logged (12/30 12:35): chicken leg lunch box",
    about: '"about"',
    missing: "Still missing today: 1,150 kcal | protein 52 g",
    exceeded: '"over by"',
    foods: "Could add: protein (beans, fish, eggs, meat, dairy), vegetables",
    missed: "I don't see a dinner yesterday. Was it left out?",
    described: "had a chicken lunch box at noon, half the rice",
    get_status: "See what today still lacks",
    list_meals: "Look up meals",
    get_week: "See the weekly summary",
    log_meal: "Log a meal",
    update_meal: "Change a meal",
    delete_meal: "Delete a meal",
    mark_day: "Confirm a day is complete",
    log_weight: "Log weight",
  },
} as const;

const instructions = (words: (typeof WORDS)[Language]) => `The user's own meal log.

When to log: a photo of food with no text, or with no other request, means the user wants that meal logged. Call log_meal right away without asking first. If the user asks for something else about the photo, do that and do not log it.
No photo is needed: when the user says in words what they ate or drank, such as ${words.described}, log that right away too. Estimate from the words, using common local portions for anything they left out, and use the time they mention. Several meals in one message are logged one by one. Do not log questions about food, plans, or food the user did not eat.
Do not log menus, recipes or photos without food. Several photos in one message are one meal. For a nutrition label, use its numbers times the servings eaten; if the user did not say how much, assume the whole package.

Corrections: to change, delete or restore a meal, use its id. If you do not have the id, call get_status. Never log a corrected meal a second time.

Write replies, meal names and foods in ${words.language}. Reply with at most 5 short lines, using only numbers returned by the tools:
1. What was logged, with the meal type and the returned time, such as ${words.logged}
2. This meal: kcal, protein, fat and carbs. Write ${words.about} before estimates, not before label values.
3. What the day still lacks, from "missing", such as ${words.missing}. Mention "exceeded" neutrally as ${words.exceeded}.
4. One or two food categories that supply what is missing most, plus vegetables or fruit when "missing_foods" lists them, such as ${words.foods}.
5. At most one question. If log_meal returned "ask_about_yesterday", ask that one, naming the meals in "not_logged", such as ${words.missed} Otherwise ask only if the answer would change the estimate a lot.
Do not suggest what to eat for the next meal.

After asking about yesterday: if the user did eat it, log it with that meal type and an eaten_at on that date. If they ate nothing else that day, call mark_day with complete true. If they do not answer, leave it and do not ask again.`;

const readOnly = { readOnlyHint: true, openWorldHint: false };
const writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

async function reply(action: Promise<object>) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(await action) }] };
  } catch (error) {
    if (!(error instanceof ActionError)) throw error;
    const text = `${error.code}: ${error.message}`;
    return { content: [{ type: "text" as const, text }], isError: true };
  }
}

function createServer(actions: Actions, caller: Caller): McpServer {
  const words = WORDS[caller.language];
  const server = new McpServer(
    { name: "snapeat", version: "1.0.0" },
    { instructions: instructions(words) },
  );

  server.registerTool(
    "get_status",
    {
      title: words.get_status,
      description:
        "One day's meals with their ids, totals, targets, and what is still missing. Defaults to today.",
      inputSchema: z.strictObject({ date: date.optional() }),
      annotations: readOnly,
    },
    (input) => reply(actions.getStatus(input.date)),
  );
  server.registerTool(
    "list_meals",
    {
      title: words.list_meals,
      description: "Meals between two dates, both included.",
      inputSchema: z.strictObject({ from: date, to: date }),
      annotations: readOnly,
    },
    (input) => reply(actions.listMeals(input.from, input.to)),
  );
  server.registerTool(
    "get_week",
    {
      title: words.get_week,
      description:
        "Average weight and energy for the week containing a date, the weight trend, and calorie advice. The advice is only a suggestion: the user decides.",
      inputSchema: z.strictObject({ date: date.optional() }),
      annotations: readOnly,
    },
    (input) => reply(actions.getWeek(input.date)),
  );
  if (caller.scope !== "write") return server;

  server.registerTool(
    "log_meal",
    {
      title: words.log_meal,
      description:
        "Call this once per meal when the user sends a food photo, even with no text at all, or says in words what they ate, unless they ask for something else. Estimate the whole meal, including oil and sauces. Returns the meal and what the day still lacks.",
      inputSchema: newMeal,
      annotations: { ...writes, idempotentHint: true },
    },
    (input) => reply(actions.logMeal(input)),
  );
  server.registerTool(
    "update_meal",
    {
      title: words.update_meal,
      description:
        "Corrects a logged meal, or restores a deleted one. Send only the fields that change; when the food or portion changes, send all four nutrition values.",
      inputSchema: mealChanges.extend({ id: mealId }),
      annotations: { ...writes, idempotentHint: true },
    },
    ({ id, ...changes }) => reply(actions.updateMeal(id, changes)),
  );
  server.registerTool(
    "delete_meal",
    {
      title: words.delete_meal,
      description: "Removes a meal from the log. It can be restored with update_meal.",
      inputSchema: z.strictObject({ id: mealId }),
      annotations: { ...writes, destructiveHint: true, idempotentHint: true },
    },
    ({ id }) => reply(actions.deleteMeal(id)),
  );
  server.registerTool(
    "mark_day",
    {
      title: words.mark_day,
      description:
        "Records whether everything eaten on a day has been logged. Use it when the user says that was all they ate, or that something was left out and will not be added. Days that are not complete are left out of the averages.",
      inputSchema: dayMark.extend({ date }),
      annotations: { ...writes, idempotentHint: true },
    },
    (input) => reply(actions.markDay(input.date, input.complete)),
  );
  server.registerTool(
    "log_weight",
    {
      title: words.log_weight,
      description:
        "Saves the user's body weight. Defaults to today; logging again on the same day replaces it.",
      inputSchema: weight.extend({ date: date.optional() }),
      annotations: { ...writes, idempotentHint: true },
    },
    (input) => reply(actions.logWeight(input.weight_kg, input.date)),
  );
  return server;
}

export async function handleMcp(request: Request, actions: Actions, caller: Caller) {
  const handler = createMcpHandler(() => createServer(actions, caller), {
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  const takesEvents = request.headers.get("Accept")?.includes("text/event-stream");
  if (request.method !== "POST" || takesEvents) return handler.fetch(request);

  // The library refuses programs that do not say they take events, such as one an agent wrote for
  // itself. They get the same answer as plain JSON.
  const headers = new Headers(request.headers);
  headers.set("Accept", "application/json, text/event-stream");
  const response = await handler.fetch(new Request(request, { headers }));
  if (!response.headers.get("Content-Type")?.startsWith("text/event-stream")) return response;
  const messages = [...(await response.text()).matchAll(/^data: ?(\{.*)$/gm)];
  const plain = new Headers(response.headers);
  plain.set("Content-Type", "application/json");
  return new Response(messages.at(-1)?.[1] ?? null, { status: response.status, headers: plain });
}
