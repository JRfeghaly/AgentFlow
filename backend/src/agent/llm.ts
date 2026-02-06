export type LLMHints = {
  intent: "weather.lookup" | "ticket.create" | "none";
  location?: string;
  title?: string;
  description?: string;
};

const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b-instruct";
const TIMEOUT_MS = 1500;

function extractJson(text: string): LLMHints | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;

  try {
    return JSON.parse(text.slice(start, end + 1)) as LLMHints;
  } catch {
    return null;
  }
}

export async function extractLLMHints(input: string): Promise<LLMHints | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  const system = [
    "You are an intent and slot extractor.",
    "Return ONLY JSON with keys:",
    "intent (weather.lookup | ticket.create | none),",
    "location, title, description.",
    "If unknown, use intent none.",
    "No extra text."
  ].join(" ");

  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          { role: "system", content: system },
          { role: "user", content: input }
        ],
        stream: false
      })
    });

    if (!res.ok) return null;

    const data = (await res.json()) as {
      message?: { content?: string };
    };

    const content = data.message?.content ?? "";
    return extractJson(content);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
