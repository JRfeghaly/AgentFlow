import { runTool } from "../tools/index.js";
import { Workflow } from "./types.js";

export type WorkflowResult = {
  transcript: string[];
  toolResults: Array<{ tool: string; data?: unknown; error?: string }>;
};

export async function runWorkflow(workflow: Workflow): Promise<WorkflowResult> {
  const transcript: string[] = [];
  const toolResults: Array<{ tool: string; data?: unknown; error?: string }> = [];

  for (const node of workflow.nodes) {
    if (node.type === "say") {
      transcript.push(node.text);
      continue;
    }

    if (node.type === "tool") {
      const result = await runTool(node.tool, node.input);
      toolResults.push({
        tool: result.tool,
        data: result.data,
        error: result.error
      });
      transcript.push(
        result.success
          ? `Tool ${result.tool} completed.`
          : `Tool ${result.tool} failed: ${result.error}`
      );
    }
  }

  return { transcript, toolResults };
}
