import { ToolResult } from "../tools/types.js";
import { LLMHints } from "./llm.js";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AgentRequest = {
  message: string;
  history?: ChatMessage[];
  userId: string;
  llmHints?: LLMHints;
};

export type AgentAction = {
  actionRequired: boolean;
  actionType?: string;
  actionPayload?: Record<string, unknown>;
};

export type AgentResponse = {
  reply: string;
  action: AgentAction;
  toolResult?: ToolResult;
};
