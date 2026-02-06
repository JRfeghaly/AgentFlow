export type ToolRequest = {
  actionType: string;
  payload?: Record<string, unknown>;
};

export type ToolResult = {
  tool: string;
  success: boolean;
  data?: unknown;
  error?: string;
};

export type ToolHandler = (payload?: Record<string, unknown>) => Promise<ToolResult>;
