import { z } from "zod";
import { ActionError, type Actions } from "./actions";
import {
  date,
  dayMark,
  insightRange,
  mealChanges,
  newMeal,
  planInput,
  preferences,
  weight,
} from "./schema";

const PREFIX = "/api/v1/";
export const MAX_BODY_BYTES = 64 * 1024;

export const isApiPath = (pathname: string) => pathname.startsWith(PREFIX);

export async function handleApi(request: Request, actions: Actions): Promise<Response> {
  try {
    return await route(request, actions);
  } catch (error) {
    if (error instanceof ActionError) {
      return Response.json(
        { error: error.code, message: error.message, ...error.details },
        { status: error.status },
      );
    }
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: "invalid_input", message: z.prettifyError(error) },
        { status: 400 },
      );
    }
    throw error;
  }
}

async function route(request: Request, actions: Actions): Promise<Response> {
  const url = new URL(request.url);
  const [resource, id, ...rest] = url.pathname.slice(PREFIX.length).split("/");
  const query = (name: string) => url.searchParams.get(name) ?? undefined;

  if (rest.length === 0) {
    switch (`${request.method} ${resource}${id ? "/:id" : ""}`) {
      case "POST meals": {
        const saved = await actions.logMeal(newMeal.parse(await readJson(request)));
        return Response.json(saved, { status: saved.result === "created" ? 201 : 200 });
      }
      case "PATCH meals/:id":
        return Response.json(
          await actions.updateMeal(String(id), mealChanges.parse(await readJson(request))),
        );
      case "DELETE meals/:id":
        return Response.json(await actions.deleteMeal(String(id)));
      case "PUT weights/:id": {
        const day = date.parse(id);
        const { weight_kg } = weight.parse(await readJson(request));
        return Response.json(await actions.logWeight(weight_kg, day));
      }
      case "DELETE weights/:id":
        return Response.json(await actions.deleteWeight(date.parse(id)));
      case "GET days/:id":
        return Response.json(await actions.getDay(date.parse(id)));
      case "PUT days/:id": {
        const day = date.parse(id);
        const { complete } = dayMark.parse(await readJson(request));
        return Response.json(await actions.markDay(day, complete));
      }
      case "GET overview":
        return Response.json(await actions.getOverview());
      case "GET insights":
        return Response.json(await actions.getInsights(insightRange.parse(query("days"))));
      case "GET status":
        return Response.json(await actions.getStatus(date.optional().parse(query("date"))));
      case "GET meals":
        return Response.json(
          await actions.listMeals(date.parse(query("from")), date.parse(query("to"))),
        );
      case "GET me":
        return Response.json(await actions.getAccount());
      case "PATCH me":
        return Response.json(
          await actions.setPreferences(preferences.parse(await readJson(request))),
        );
      case "PUT plan":
        return Response.json(await actions.savePlan(planInput.parse(await readJson(request))));
      case "GET weeks/:id":
        return Response.json(await actions.getWeek(date.parse(id)));
    }
  }
  return Response.json({ error: "not_found" }, { status: 404 });
}

async function readJson(request: Request): Promise<unknown> {
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BODY_BYTES) {
    throw new ActionError(413, "body_too_large", "The request body is too large.");
  }
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new ActionError(400, "invalid_json", "The request body is not valid JSON.");
  }
}
