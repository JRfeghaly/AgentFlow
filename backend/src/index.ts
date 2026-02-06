import "dotenv/config";
import express from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { routeAgentRequest } from "./agent/router.js";
import { clearState, loadState, saveState } from "./agent/state.js";
import { extractLLMHints } from "./agent/llm.js";
import { runTool } from "./tools/index.js";
import { db, migrate } from "./db.js";
import { authRequired } from "./middleware/auth.js";
import { runWorkflow } from "./workflows/runner.js";
import { workflows } from "./workflows/library.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

migrate();

function ensureDefaultUser() {
  const existing = db
    .prepare("SELECT COUNT(*) as count FROM users")
    .get() as { count: number };

  if (existing.count > 0) return;

  const apiKey = process.env.AGENTFLOW_API_KEY || randomUUID();

  db.prepare(
    "INSERT INTO users (id, name, api_key, created_at) VALUES (?, ?, ?, ?)"
  ).run(randomUUID(), "Demo User", apiKey, Date.now());

  if (!process.env.AGENTFLOW_API_KEY) {
    console.log(`No AGENTFLOW_API_KEY set. Generated key: ${apiKey}`);
  }
}

function getOrCreateConversation(userId: string, conversationId?: string) {
  if (conversationId) {
    const row = db
      .prepare("SELECT id FROM conversations WHERE id = ? AND user_id = ?")
      .get(conversationId, userId) as { id?: string } | undefined;

    if (row?.id) return conversationId;
  }

  const id = randomUUID();
  db.prepare(
    "INSERT INTO conversations (id, user_id, created_at) VALUES (?, ?, ?)"
  ).run(id, userId, Date.now());
  return id;
}

function insertMessage(conversationId: string, role: string, content: string) {
  db.prepare(
    "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)"
  ).run(conversationId, role, content, Date.now());
}

ensureDefaultUser();

app.use(express.json());

app.use((req, res, next) => {
  const id = randomUUID();
  const start = Date.now();

  console.log(`[${id}] -> ${req.method} ${req.path}`);

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    console.log(
      `[${id}] <- ${req.method} ${req.path} ${res.statusCode} ${durationMs}ms`
    );
  });

  next();
});

const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string()
});

const agentRequestSchema = z.object({
  message: z.string(),
  history: z.array(chatMessageSchema).optional(),
  conversationId: z.string().optional()
});

function hasMissingFields(payload?: Record<string, unknown>): boolean {
  if (!payload) return false;
  return Object.keys(payload).some(
    (key) => key.startsWith("needs") && payload[key] === true
  );
}

function formatWeatherSentence(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const record = data as {
    location?: string;
    temperatureC?: number | null;
    windKph?: number | null;
  };

  if (!record.location || typeof record.temperatureC !== "number") {
    return null;
  }

  const wind =
    typeof record.windKph === "number" ? ` with winds around ${record.windKph} km/h` : "";
  return `The current weather in ${record.location} is ${record.temperatureC}°C${wind}.`;
}

function formatTicketSentence(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const record = data as {
    title?: string;
    description?: string;
    status?: string;
  };

  if (!record.title) return null;
  const status = record.status ? ` (${record.status})` : "";
  const description = record.description ? ` — ${record.description}` : "";
  return `Ticket created: ${record.title}${description}${status}.`;
}

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/api", authRequired);

app.post("/api/agent", async (req, res) => {
  const parseResult = agentRequestSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: "Invalid request",
      details: parseResult.error.flatten()
    });
  }

  const user = req.user!;
  const conversationId = getOrCreateConversation(
    user.id,
    parseResult.data.conversationId
  );

  insertMessage(conversationId, "user", parseResult.data.message);

  const existingState = loadState(conversationId);
  const llmHints = await extractLLMHints(parseResult.data.message);
  const decision = routeAgentRequest(
    {
      ...parseResult.data,
      userId: user.id,
      llmHints: llmHints ?? undefined
    },
    existingState
  );
  const response = decision.response;

  if (decision.nextState) {
    saveState(conversationId, decision.nextState);
  } else {
    clearState(conversationId);
  }

  if (response.action.actionRequired && response.action.actionType) {
    if (!hasMissingFields(response.action.actionPayload)) {
      const toolResult = await runTool(
        response.action.actionType,
        response.action.actionPayload
      );
      response.toolResult = toolResult;

      if (
        response.action.actionType === "weather.lookup" &&
        toolResult.success
      ) {
        const sentence = formatWeatherSentence(toolResult.data);
        if (sentence) {
          response.reply = sentence;
          response.toolResult = undefined;
        }
      }
    }
  }

  insertMessage(conversationId, "assistant", response.reply);

  if (response.toolResult) {
    const toolMessage =
      response.toolResult.tool === "ticket.create"
        ? formatTicketSentence(response.toolResult.data) ??
          "Ticket created."
        : `Tool result (${response.toolResult.tool}): ${JSON.stringify(
            response.toolResult.data ?? response.toolResult.error
          )}`;

    insertMessage(conversationId, "assistant", toolMessage);
  }

  return res.status(200).json({ ...response, conversationId });
});

app.get("/api/ollama/check", async (_req, res) => {
  try {
    const base = process.env.OLLAMA_URL || "http://localhost:11434";
    const response = await fetch(`${base}/api/tags`);
    if (!response.ok) {
      return res.status(500).json({ ok: false, error: "Ollama not responding" });
    }

    const data = (await response.json()) as { models?: Array<{ name: string }> };
    const model = process.env.OLLAMA_MODEL || "qwen2.5:7b-instruct";
    const available =
      data.models?.some((item) => item.name === model) ?? false;

    return res.status(200).json({
      ok: true,
      model,
      available
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ollama check failed";
    return res.status(500).json({ ok: false, error: message });
  }
});

app.get("/api/tickets", (req, res) => {
  const user = req.user!;

  const tickets = db
    .prepare(
      "SELECT ticket_uuid as id, title, description, status, created_at as createdAt FROM tickets WHERE created_by = ? ORDER BY created_at DESC"
    )
    .all(user.id);

  res.status(200).json({ tickets });
});

app.post("/api/tickets/:id/close", (req, res) => {
  const user = req.user!;
  const { id } = req.params;

  const result = db
    .prepare(
      "UPDATE tickets SET status = 'CLOSED' WHERE ticket_uuid = ? AND created_by = ?"
    )
    .run(id, user.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: "Ticket not found" });
  }

  const ticket = db
    .prepare(
      "SELECT ticket_uuid as id, title, description, status, created_at as createdAt FROM tickets WHERE ticket_uuid = ? AND created_by = ?"
    )
    .get(id, user.id);

  return res.status(200).json({ ticket });
});

app.get("/api/conversations/:id", (req, res) => {
  const user = req.user!;
  const { id } = req.params;

  const convo = db
    .prepare("SELECT id FROM conversations WHERE id = ? AND user_id = ?")
    .get(id, user.id) as { id?: string } | undefined;

  if (!convo?.id) {
    return res.status(404).json({ error: "Conversation not found" });
  }

  const messages = db
    .prepare(
      "SELECT id, role, content, created_at as createdAt FROM messages WHERE conversation_id = ? ORDER BY created_at ASC"
    )
    .all(id);

  res.status(200).json({ conversationId: id, messages });
});

app.post("/api/webhooks/:workflowId", async (req, res) => {
  const { workflowId } = req.params;
  const workflow = workflows[workflowId];

  if (!workflow) {
    return res.status(404).json({ error: "Workflow not found" });
  }

  const result = await runWorkflow(workflow);
  return res.status(200).json(result);
});

app.listen(PORT, () => {
  console.log(`AgentFlow backend listening on port ${PORT}`);
});
