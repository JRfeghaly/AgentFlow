import { z } from "zod";
import { runTicketCreate } from "./tickets.js";
import { runWeatherLookup } from "./weather.js";
import { ToolHandler } from "./types.js";

export type ToolDefinition = {
  schema: z.ZodSchema;
  handler: ToolHandler;
};

export const toolRegistry: Record<string, ToolDefinition> = {
  "weather.lookup": {
    schema: z.object({
      location: z.string().min(1)
    }),
    handler: runWeatherLookup
  },
  "ticket.create": {
    schema: z.object({
      title: z.string().min(1),
      description: z.string().min(1),
      userId: z.string().min(1)
    }),
    handler: runTicketCreate
  }
};
