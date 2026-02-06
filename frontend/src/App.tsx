import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

type Role = "user" | "assistant";

type Message = {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  badge?: string;
};

type AgentResponse = {
  reply: string;
  action: {
    actionRequired: boolean;
    actionType?: string;
    actionPayload?: Record<string, unknown>;
  };
  toolResult?: {
    tool: string;
    success: boolean;
    data?: unknown;
    error?: string;
  };
  conversationId?: string;
};

type ConversationResponse = {
  conversationId: string;
  messages: Array<{
    id: number | string;
    role: Role;
    content: string;
    createdAt: number;
  }>;
};

type Ticket = {
  id: string;
  title: string;
  description: string;
  status: string;
  createdAt: number;
};

type WorkflowResponse = {
  transcript: string[];
  toolResults?: Array<{ tool: string; data?: unknown; error?: string }>;
};

function safeId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function makeWelcomeMessage(): Message {
  return {
    id: safeId(),
    role: "assistant",
    content:
      "Welcome to AgentFlow. Ask me to create a support ticket or check the weather.",
    createdAt: Date.now()
  };
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function badgeForAction(actionType?: string) {
  if (!actionType) return undefined;
  if (actionType === "weather.lookup") return undefined;
  if (actionType === "ticket.create") return "Ticket";
  return "Action";
}

function formatToolResult(tool: string, data: unknown): string {
  if (tool === "weather.lookup" && data && typeof data === "object") {
    const record = data as {
      location?: string;
      temperatureC?: number | null;
      windKph?: number | null;
    };
    const temp =
      typeof record.temperatureC === "number"
        ? `${record.temperatureC} °C`
        : "N/A";
    const wind =
      typeof record.windKph === "number" ? `${record.windKph} km/h` : "N/A";

    return [
      `Location: ${record.location ?? "Unknown"}`,
      `Temperature: ${temp}`,
      `Wind speed: ${wind}`
    ].join("\n");
  }

  if (tool === "ticket.create" && data && typeof data === "object") {
    const record = data as {
      title?: string;
      description?: string;
      status?: string;
    };
    const status = record.status ? ` (${record.status})` : "";
    const title = record.title ?? "Ticket";
    const description = record.description ? ` — ${record.description}` : "";
    return ["Result:", `${title}${description}${status}`].join("\n");
  }

  return ["Result:", JSON.stringify(data ?? null, null, 2)].join("\n");
}

export default function App() {
  const [messages, setMessages] = useState<Message[]>(() => [
    makeWelcomeMessage()
  ]);
  const [input, setInput] = useState("");
  const [apiKey, setApiKey] = useState(
    () => localStorage.getItem("agentflow_api_key") || ""
  );
  const [conversationId, setConversationId] = useState<string | null>(() =>
    localStorage.getItem("agentflow_conversation_id")
  );
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(false);
  const [closingTicketId, setClosingTicketId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRunningWorkflow, setIsRunningWorkflow] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasHydratedRef = useRef(false);

  const history = useMemo(
    () => messages.map((m) => ({ role: m.role, content: m.content })),
    [messages]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    if (apiKey.trim()) {
      loadTickets();
    }
  }, [apiKey]);

  useEffect(() => {
    if (hasHydratedRef.current) return;
    if (!apiKey.trim() || !conversationId) return;

    async function loadConversation() {
      try {
        const res = await fetch(`/api/conversations/${conversationId}`, {
          headers: {
            "x-api-key": apiKey.trim()
          }
        });

        if (!res.ok) {
          throw new Error(`Failed to load conversation: ${res.status}`);
        }

        const data = (await res.json()) as ConversationResponse;
        if (data.messages.length > 0) {
          setMessages(
            data.messages.map((m) => ({
              id: String(m.id),
              role: m.role,
              content: m.content,
              createdAt: m.createdAt
            }))
          );
        }
        hasHydratedRef.current = true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to load conversation history.";
        setError(msg);
      }
    }

    loadConversation();
  }, [apiKey, conversationId]);

  async function loadTickets() {
    if (!apiKey.trim()) return;

    setIsLoadingTickets(true);
    try {
      const res = await fetch("/api/tickets", {
        headers: { "x-api-key": apiKey.trim() }
      });

      if (res.status === 401) {
        throw new Error("Unauthorized: invalid API key.");
      }

      if (!res.ok) {
        throw new Error(`Tickets request failed: ${res.status}`);
      }

      const data = (await res.json()) as { tickets: Ticket[] };
      setTickets(data.tickets);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load tickets.";
      setError(msg);
    } finally {
      setIsLoadingTickets(false);
    }
  }

  async function closeTicket(ticketId: string) {
    if (!apiKey.trim()) {
      setError("API key is required. Add it in the header and try again.");
      return;
    }

    setClosingTicketId(ticketId);
    try {
      const res = await fetch(`/api/tickets/${ticketId}/close`, {
        method: "POST",
        headers: {
          "x-api-key": apiKey.trim()
        }
      });

      if (res.status === 401) {
        throw new Error("Unauthorized: invalid API key.");
      }

      if (!res.ok) {
        throw new Error(`Close ticket failed: ${res.status}`);
      }

      const data = (await res.json()) as { ticket: Ticket };
      setTickets((prev) =>
        prev.map((ticket) => (ticket.id === ticketId ? data.ticket : ticket))
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to close ticket.";
      setError(msg);
    } finally {
      setClosingTicketId(null);
    }
  }

  function saveApiKey() {
    if (apiKey.trim()) {
      localStorage.setItem("agentflow_api_key", apiKey.trim());
      setError(null);
    }
  }

  function startNewConversation() {
    setConversationId(null);
    localStorage.removeItem("agentflow_conversation_id");
    setMessages([makeWelcomeMessage()]);
    setInput("");
    setError(null);
  }

  async function runOnboardingWorkflow() {
    if (!apiKey.trim()) {
      setError("API key is required. Add it in the header and try again.");
      return;
    }

    setIsRunningWorkflow(true);
    setError(null);

    try {
      const res = await fetch("/api/webhooks/onboarding-demo", {
        method: "POST",
        headers: {
          "x-api-key": apiKey.trim()
        }
      });

      if (res.status === 401) {
        throw new Error("Unauthorized: invalid API key.");
      }

      if (!res.ok) {
        throw new Error(`Workflow failed: ${res.status}`);
      }

      const data = (await res.json()) as WorkflowResponse;

      const workflowMsg: Message = {
        id: safeId(),
        role: "assistant",
        content: `Workflow: onboarding-demo\n${data.transcript.join("\n")}`,
        createdAt: Date.now(),
        badge: "Workflow"
      };

      const toolMessages: Message[] =
        data.toolResults?.map(
          (result): Message => ({
            id: safeId(),
            role: "assistant",
            content: formatToolResult(
              result.tool,
              result.data ?? result.error
            ),
            createdAt: Date.now(),
            badge: "Tool"
          })
        ) ?? [];

      setMessages((prev) => [...prev, workflowMsg, ...toolMessages]);
      loadTickets();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to run workflow.";
      setError(msg);
    } finally {
      setIsRunningWorkflow(false);
    }
  }

  async function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;

    if (!apiKey.trim()) {
      setError("API key is required. Add it in the header and try again.");
      return;
    }

    const userMsg: Message = {
      id: safeId(),
      role: "user",
      content: trimmed,
      createdAt: Date.now()
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey.trim()
        },
        body: JSON.stringify({
          message: trimmed,
          history,
          conversationId: conversationId ?? undefined
        })
      });

      if (res.status === 401) {
        throw new Error("Unauthorized: invalid API key.");
      }

      if (!res.ok) {
        throw new Error(`Request failed: ${res.status}`);
      }

      const data = (await res.json()) as AgentResponse;

      if (data.conversationId) {
        setConversationId(data.conversationId);
        localStorage.setItem("agentflow_conversation_id", data.conversationId);
      }

      const assistantMsg: Message = {
        id: safeId(),
        role: "assistant",
        content: data.reply,
        createdAt: Date.now(),
        badge: badgeForAction(data.action.actionType)
      };

      const toolMsg =
        data.toolResult && (data.toolResult.success || data.toolResult.error)
          ? ({
              id: safeId(),
              role: "assistant",
              content: formatToolResult(
                data.toolResult.tool,
                data.toolResult.data ?? data.toolResult.error
              ),
              createdAt: Date.now(),
              badge: "Tool"
            } as Message)
          : null;

      setMessages((prev) =>
        toolMsg ? [...prev, assistantMsg, toolMsg] : [...prev, assistantMsg]
      );

      loadTickets();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Something went wrong. Please try again.";
      setError(msg);

      const assistantMsg: Message = {
        id: safeId(),
        role: "assistant",
        content: "Something went wrong. Please try again.",
        createdAt: Date.now(),
        badge: "Error"
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <div className="logo">AF</div>
          <div>
            <h1>AgentFlow</h1>
            <p>AI agent with business tool integrations</p>
          </div>
        </div>

        <div className="header-actions">
          <div className="api-key">
            <input
              type="password"
              placeholder="API key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onBlur={saveApiKey}
            />
            <button type="button" onClick={saveApiKey}>
              Save
            </button>
          </div>
          <button
            type="button"
            className="ghost-button"
            onClick={startNewConversation}
          >
            New chat
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={runOnboardingWorkflow}
            disabled={isRunningWorkflow}
          >
            {isRunningWorkflow ? "Running..." : "Run workflow"}
          </button>
          <span className="status">
            {isLoading || isRunningWorkflow ? "Working..." : "Ready"}
          </span>
        </div>
      </header>

      {error ? <div className="error">{error}</div> : null}

      <div className="content">
        <main className="chat">
          {messages.map((m) => (
            <div key={m.id} className={`message ${m.role}`}>
              <div className="bubble">
                <div className="meta">
                  {m.badge ? <span className="badge">{m.badge}</span> : <span />}
                  <span className="time">{formatTime(m.createdAt)}</span>
                </div>
                {m.content.includes("\n") ? (
                  <pre>{m.content}</pre>
                ) : (
                  <p>{m.content}</p>
                )}
              </div>
            </div>
          ))}

          {isLoading ? (
            <div className="message assistant">
              <div className="bubble typing">
                <div className="dots">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          ) : null}

          <div ref={endRef} />
        </main>

        <aside className="tickets">
          <div className="tickets-header">
            <h2>Tickets</h2>
            <button type="button" onClick={loadTickets} disabled={isLoadingTickets}>
              {isLoadingTickets ? "Loading..." : "Refresh"}
            </button>
          </div>

          <div className="tickets-list">
            {tickets.length === 0 ? (
              <p className="tickets-empty">No tickets yet.</p>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="ticket-card">
                  <div className="ticket-top">
                    <span className="ticket-title">{t.title}</span>
                    <div className="ticket-actions">
                      <span className="ticket-status">{t.status}</span>
                      <button
                        type="button"
                        className="ticket-close"
                        onClick={() => closeTicket(t.id)}
                        disabled={t.status === "CLOSED" || closingTicketId === t.id}
                      >
                        {t.status === "CLOSED"
                          ? "Closed"
                          : closingTicketId === t.id
                          ? "Closing..."
                          : "Close"}
                      </button>
                    </div>
                  </div>
                  <p className="ticket-desc">{t.description}</p>
                  <span className="ticket-time">
                    {new Date(t.createdAt).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>

      <footer className="composer">
        <textarea
          ref={inputRef}
          placeholder="Ask me to create a support ticket or check the weather..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
        />
        <button onClick={handleSend} disabled={isLoading || !input.trim()}>
          Send
        </button>
      </footer>
    </div>
  );
}
