import { AgentRequest, AgentResponse } from "./types.js";
import { AgentState } from "./state.js";
import {
  extractLocationNLP,
  extractTicketDescriptionNLP,
  extractTicketTitleNLP
} from "./nlp.js";

type AgentDecision = {
  response: AgentResponse;
  nextState: AgentState | null;
};

function extractAfter(text: string, marker: string): string | null {
  const idx = text.toLowerCase().indexOf(marker.toLowerCase());
  if (idx === -1) return null;
  return text.slice(idx + marker.length).trim() || null;
}

function extractKeyValue(text: string, key: string): string | null {
  const match = text.match(new RegExp(`${key}\\s*[:=]\\s*([^;\\n]+)`, "i"));
  return match ? match[1].trim() : null;
}

function extractWeatherLocation(text: string): string | null {
  const match = text.match(/weather(?: in| for| at)?\s+(.+)/i);
  if (!match) return null;
  return match[1].replace(/\b(today|tomorrow|now)\b/i, "").trim() || null;
}

function extractTicketDetails(text: string): { title?: string; description?: string } {
  let title = extractKeyValue(text, "title") || extractKeyValue(text, "subject");

  let description =
    extractKeyValue(text, "description") ||
    extractKeyValue(text, "desc") ||
    extractKeyValue(text, "details");

  const afterCreate =
    extractAfter(text, "create ticket") || extractAfter(text, "support ticket");

  if (afterCreate) {
    const aboutMatch = afterCreate.match(/about\s+(.+)/i);
    if (!title && aboutMatch?.[1]) {
      title = aboutMatch[1].trim();
    }

    if (!title || !description) {
      const parts = afterCreate
        .split(/\s[-–—|/]\s/)
        .map((part) => part.trim())
        .filter(Boolean);

      if (!title && parts[0]) title = parts[0];
      if (!description && parts[1]) description = parts[1];
    }
  }

  if (!title) {
    title = extractTicketTitleNLP(text) ?? undefined;
  }

  if (!description) {
    description = extractTicketDescriptionNLP(text) ?? undefined;
  }

  if (title && description && title.toLowerCase() === description.toLowerCase()) {
    description = undefined;
  }

  return { title, description };
}

function isAffirmative(text: string) {
  return ["yes", "y", "yeah", "yep", "ok", "okay", "sure", "confirm"].includes(
    text.toLowerCase()
  );
}

function isNegative(text: string) {
  return ["no", "n", "nope", "nah", "cancel", "stop"].includes(text.toLowerCase());
}

export function routeAgentRequest(
  req: AgentRequest,
  state: AgentState | null
): AgentDecision {
  const original = req.message.trim();
  const text = original.toLowerCase();
  const currentState = state ?? {};
  const llm = req.llmHints;
  const hasWeatherIntent =
    text.includes("weather") || llm?.intent === "weather.lookup";
  const hasTicketIntent =
    text.includes("create ticket") ||
    text.includes("support ticket") ||
    llm?.intent === "ticket.create";

  if (isNegative(text) && currentState.pendingAction) {
    return {
      response: {
        reply: "Okay, cancelled. What would you like to do next?",
        action: { actionRequired: false }
      },
      nextState: null
    };
  }

  if (currentState.awaitingConfirmation && currentState.pendingAction) {
    if (currentState.pendingAction === "ticket.create") {
      const payload = { ...(currentState.slots ?? {}), userId: req.userId };
      return {
        response: {
          reply: "Creating your support ticket...",
          action: {
            actionRequired: true,
            actionType: "ticket.create",
            actionPayload: payload
          }
        },
        nextState: null
      };
    }

    if (isAffirmative(text)) {
      const payload = { ...(currentState.slots ?? {}) };

      if (currentState.pendingAction === "ticket.create") {
        payload.userId = req.userId;
      }

      return {
        response: {
          reply:
            currentState.pendingAction === "weather.lookup"
              ? "Here’s the current weather:"
              : "Creating your support ticket...",
          action: {
            actionRequired: true,
            actionType: currentState.pendingAction,
            actionPayload: payload
          }
        },
        nextState: null
      };
    }

    if (isNegative(text)) {
      return {
        response: {
          reply: "Okay, cancelled. What would you like to do next?",
          action: { actionRequired: false }
        },
        nextState: null
      };
    }

    return {
      response: {
        reply: "Please answer yes or no.",
        action: { actionRequired: false }
      },
      nextState: currentState
    };
  }

  if (currentState.pendingAction === "weather.lookup") {
    let location =
      typeof currentState.slots?.location === "string"
        ? currentState.slots.location
        : undefined;

    const extracted =
      llm?.location ||
      extractLocationNLP(original) ||
      extractWeatherLocation(original) ||
      extractKeyValue(original, "location");

    if (extracted) location = extracted;
    if (!location && !isAffirmative(text) && !isNegative(text)) {
      location = original;
    }

    if (!location) {
      return {
        response: {
          reply: "What location should I use?",
          action: { actionRequired: false }
        },
        nextState: {
          pendingAction: "weather.lookup",
          slots: {},
          awaitingConfirmation: false
        }
      };
    }

    return {
      response: {
        reply: `Here’s the current weather for ${location}:`,
        action: {
          actionRequired: true,
          actionType: "weather.lookup",
          actionPayload: { location }
        }
      },
      nextState: null
    };
  }

  if (currentState.pendingAction === "ticket.create") {
    const slots = { ...(currentState.slots ?? {}) };
    let { title, description } = extractTicketDetails(original);

    if (!title && llm?.title) title = llm.title;
    if (!description && llm?.description) description = llm.description;

    if (title) slots.title = title;
    if (description) slots.description = description;

    const missingTitle = !slots.title;
    const missingDescription = !slots.description;

    if (missingTitle && !missingDescription) {
      slots.title = original;
    } else if (missingDescription && !missingTitle) {
      slots.description = original;
    }

    if (!slots.title || !slots.description) {
      return {
        response: {
          reply: `Please provide ${[
            !slots.title ? "a title" : null,
            !slots.description ? "a description" : null
          ]
            .filter(Boolean)
            .join(" and ")}.`,
          action: { actionRequired: false }
        },
        nextState: {
          pendingAction: "ticket.create",
          slots,
          awaitingConfirmation: false
        }
      };
    }

    return {
      response: {
        reply: "Creating your support ticket...",
        action: {
          actionRequired: true,
          actionType: "ticket.create",
          actionPayload: { ...slots, userId: req.userId }
        }
      },
      nextState: null
    };
  }

  if (hasWeatherIntent) {
    const location =
      llm?.location ||
      extractLocationNLP(original) ||
      extractWeatherLocation(original) ||
      extractKeyValue(original, "location");

    if (!location) {
      return {
        response: {
          reply: "I can check the weather. What location should I use?",
          action: { actionRequired: false }
        },
        nextState: {
          pendingAction: "weather.lookup",
          slots: {},
          awaitingConfirmation: false
        }
      };
    }

    return {
      response: {
        reply: `Here’s the current weather for ${location}:`,
        action: {
          actionRequired: true,
          actionType: "weather.lookup",
          actionPayload: { location }
        }
      },
      nextState: null
    };
  }

  if (hasTicketIntent) {
    let { title, description } = extractTicketDetails(original);
    if (!title && llm?.title) title = llm.title;
    if (!description && llm?.description) description = llm.description;
    const slots: Record<string, unknown> = {};
    if (title) slots.title = title;
    if (description) slots.description = description;

    if (!slots.title || !slots.description) {
      return {
        response: {
          reply:
            "To create a ticket, provide a title and description. Example:\n" +
            "- create ticket Login broken - OAuth fails on Safari",
          action: { actionRequired: false }
        },
        nextState: {
          pendingAction: "ticket.create",
          slots,
          awaitingConfirmation: false
        }
      };
    }

    return {
      response: {
        reply: "Creating your support ticket...",
        action: {
          actionRequired: true,
          actionType: "ticket.create",
          actionPayload: { ...slots, userId: req.userId }
        }
      },
      nextState: null
    };
  }

  return {
    response: {
      reply: "Got it. You can ask me to check weather or create a support ticket.",
      action: { actionRequired: false }
    },
    nextState: null
  };
}
