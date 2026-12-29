import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ActionError, type Actions } from "./actions";
import { MAX_BODY_BYTES } from "./api";
import type { Caller } from "./auth";
import { date, mealChanges, mealId, newMeal, weight } from "./schema";

const instructions = `The user's own meal log.

When to log: a photo of food with no text, or with no other request, means the user wants that meal logged. Call log_meal right away without asking first. If the user asks for something else about the photo, do that and do not log it. Do not log menus, recipes or photos without food. Several photos in one message are one meal. For a nutrition label, use its numbers times the servings eaten; if the user did not say how much, assume the whole package.

Corrections: to change, delete or restore a meal, use its id. If you do not have the id, call get_status. Never log a corrected meal a second time.

Reply in Traditional Chinese with at most 5 short lines, using only numbers returned by the tools:
1. What was logged, with the meal type and the returned time, such as 已記錄午餐（12/30 12:35）：雞腿便當
2. This meal: kcal, protein, fat and carbs. Write 約 before estimates, not before label values.
3. What the day still lacks, from "missing", such as 今天還缺：1,150 kcal｜蛋白質 52 g. Mention "exceeded" neutrally as 已超過.
4. One or two food categories that supply what is missing most, such as 可以補充：蛋白質（豆魚蛋肉、乳品）.
5. Only if it would change the estimate a lot, one question.
Do not suggest what to eat for the next meal.`;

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
  const server = new McpServer({ name: "meal-tracker", version: "1.0.0" }, { instructions });

  server.registerTool(
    "get_status",
    {
      title: "查今天還缺多少",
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
      title: "查餐點明細",
      description: "Meals between two dates, both included.",
      inputSchema: z.strictObject({ from: date, to: date }),
      annotations: readOnly,
    },
    (input) => reply(actions.listMeals(input.from, input.to)),
  );
  server.registerTool(
    "get_week",
    {
      title: "查每週總結",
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
      title: "記錄餐點",
      description:
        "Call this once when the user sends a food photo, even with no text at all, unless they ask for something else. Estimate the whole meal, including oil and sauces. Returns the meal and what the day still lacks.",
      inputSchema: newMeal,
      annotations: { ...writes, idempotentHint: true },
    },
    (input) => reply(actions.logMeal(input)),
  );
  server.registerTool(
    "update_meal",
    {
      title: "修改餐點",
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
      title: "刪除餐點",
      description: "Removes a meal from the log. It can be restored with update_meal.",
      inputSchema: z.strictObject({ id: mealId }),
      annotations: { ...writes, destructiveHint: true, idempotentHint: true },
    },
    ({ id }) => reply(actions.deleteMeal(id)),
  );
  server.registerTool(
    "log_weight",
    {
      title: "記錄體重",
      description:
        "Saves the user's body weight. Defaults to today; logging again on the same day replaces it.",
      inputSchema: weight.extend({ date: date.optional() }),
      annotations: { ...writes, idempotentHint: true },
    },
    (input) => reply(actions.logWeight(input.weight_kg, input.date)),
  );
  return server;
}

export function handleMcp(request: Request, actions: Actions, caller: Caller): Promise<Response> {
  return createMcpHandler(() => createServer(actions, caller), {
    maxRequestBodySize: MAX_BODY_BYTES,
  }).fetch(request);
}
