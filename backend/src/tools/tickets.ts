import { ToolResult } from "./types.js";
import { db } from "../db.js";
import { randomUUID } from "node:crypto";

export async function runTicketCreate(
  payload?: Record<string, unknown>
): Promise<ToolResult> {
  const title = typeof payload?.title === "string" ? payload.title.trim() : "";
  const description =
    typeof payload?.description === "string" ? payload.description.trim() : "";
  const createdBy = typeof payload?.userId === "string" ? payload.userId : "";

  if (!title || !description || !createdBy) {
    return {
      tool: "ticket.create",
      success: false,
      error: "Missing title, description, or userId"
    };
  }

  const ticketId = randomUUID();
  const stmt = db.prepare(
    "INSERT INTO tickets (ticket_uuid, title, description, status, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)"
  );
  stmt.run(ticketId, title, description, "OPEN", Date.now(), createdBy);

  return {
    tool: "ticket.create",
    success: true,
    data: {
      id: ticketId,
      title,
      description,
      status: "OPEN"
    }
  };
}
