import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const testMeal = z.object({
  request_id: z
    .string()
    .min(8)
    .max(100)
    .describe("A new unique id for this meal. Reuse the same id only when retrying the same call."),
  dish: z.string().min(1).max(100).describe("Short dish name in Traditional Chinese"),
  kcal: z.number().min(0).max(5000).describe("Estimated energy of the whole meal in kcal"),
  protein_g: z.number().min(0).max(400).describe("Estimated protein of the whole meal in grams"),
});

function createServer(db: D1Database): McpServer {
  const server = new McpServer({ name: "meal-tracker", version: "0.1.0" });
  server.registerTool(
    "log_test",
    {
      title: "記錄測試餐點",
      description:
        "Connection test for the user's own meal log. When the user sends a meal photo and asks to record it, estimate the meal and call this once. Reply to the user with the returned text.",
      inputSchema: testMeal,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ request_id, dish, kcal, protein_g }) => {
      const [, count] = await db.batch<{ total: number }>([
        db
          .prepare(
            "INSERT INTO connection_tests (request_id, dish, kcal, protein_g) VALUES (?, ?, ?, ?) ON CONFLICT (request_id) DO NOTHING",
          )
          .bind(request_id, dish, kcal, protein_g),
        db.prepare("SELECT COUNT(*) AS total FROM connection_tests"),
      ]);
      const total = count?.results[0]?.total ?? 0;
      const text = `已記錄測試餐點：${dish}，約 ${Math.round(kcal)} kcal、蛋白質 ${Math.round(protein_g)} g。目前共 ${total} 筆測試紀錄。`;
      return { content: [{ type: "text", text }] };
    },
  );
  return server;
}

export function handleMcp(request: Request, db: D1Database): Promise<Response> {
  return createMcpHandler(() => createServer(db), { maxRequestBodySize: 64 * 1024 }).fetch(request);
}
