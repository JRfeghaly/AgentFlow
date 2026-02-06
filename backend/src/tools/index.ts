import { toolRegistry } from "./registry.js";
import { ToolResult } from "./types.js";

export async function runTool(
  actionType: string,
  payload?: Record<string, unknown>
): Promise<ToolResult> {
  const def = toolRegistry[actionType];

  if (!def) {
    return {
      tool: actionType,
      success: false,
      error: "Unknown action type"
    };
  }

  const parsed = def.schema.safeParse(payload ?? {});
  if (!parsed.success) {
    return {
      tool: actionType,
      success: false,
      error: "Invalid tool input",
      data: parsed.error.flatten()
    };
  }

  return def.handler(parsed.data as Record<string, unknown>);
}
