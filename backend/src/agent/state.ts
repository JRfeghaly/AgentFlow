import { db } from "../db.js";

export type AgentState = {
  pendingAction?: "weather.lookup" | "ticket.create";
  slots?: Record<string, unknown>;
  awaitingConfirmation?: boolean;
};

export function loadState(conversationId: string): AgentState | null {
  const row = db
    .prepare("SELECT state_json FROM conversation_state WHERE conversation_id = ?")
    .get(conversationId) as { state_json?: string } | undefined;

  if (!row?.state_json) return null;

  try {
    return JSON.parse(row.state_json) as AgentState;
  } catch {
    return null;
  }
}

export function saveState(conversationId: string, state: AgentState) {
  const payload = JSON.stringify(state);
  db.prepare(
    `
    INSERT INTO conversation_state (conversation_id, state_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(conversation_id) DO UPDATE SET
      state_json = excluded.state_json,
      updated_at = excluded.updated_at
    `
  ).run(conversationId, payload, Date.now());
}

export function clearState(conversationId: string) {
  db.prepare("DELETE FROM conversation_state WHERE conversation_id = ?").run(
    conversationId
  );
}
