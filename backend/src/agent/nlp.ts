import nlp from "compromise";

export function extractLocationNLP(text: string): string | null {
  try {
    const doc = nlp(text) as unknown as {
      places?: () => { first: () => { text: () => string } };
      topics?: () => { first: () => { text: () => string } };
    };

    if (typeof doc.places === "function") {
      const place = doc.places().first().text();
      return place || null;
    }

    if (typeof doc.topics === "function") {
      const topic = doc.topics().first().text();
      return topic || null;
    }

    return null;
  } catch {
    return null;
  }
}

function normalizeTicketText(text: string): string {
  return text
    .replace(/create\s+(a\s+)?(support\s+)?ticket/gi, "")
    .replace(/open\s+(a\s+)?(support\s+)?ticket/gi, "")
    .replace(/new\s+(a\s+)?(support\s+)?ticket/gi, "")
    .replace(/\b(issue|problem|bug|request)\b/gi, "")
    .trim();
}

export function extractTicketTitleNLP(text: string): string | null {
  try {
    const cleaned = normalizeTicketText(text);
    if (!cleaned) return null;

    const doc = nlp(cleaned) as unknown as {
      topics?: () => { first: () => { text: () => string } };
      nouns?: () => { first: () => { text: () => string } };
    };

    if (typeof doc.topics === "function") {
      const topic = doc.topics().first().text();
      if (topic) return topic;
    }

    if (typeof doc.nouns === "function") {
      const noun = doc.nouns().first().text();
      if (noun) return noun;
    }

    return cleaned;
  } catch {
    return null;
  }
}

export function extractTicketDescriptionNLP(text: string): string | null {
  const match = text.match(
    /\b(because|when|while|that|so that|due to|after)\b(.+)/i
  );
  if (match?.[2]) {
    return match[2].trim();
  }

  const parts = text.split(/[:|-]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts.slice(1).join(" - ");
  }

  return null;
}
