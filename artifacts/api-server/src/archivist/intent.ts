export type Mode = "ingest" | "search" | "context" | "note_fetch";

export type IntentResult = {
  mode: Mode;
  // Cleaned form of the user input intended for the memory call.
  query: string;
  // For NOTE_FETCH mode.
  noteId?: string;
  // Why we picked this mode (for inspection/debugging).
  reason: string;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SAVE_PHRASES = [
  /^\s*remember(\s+that|:|,)/i,
  /^\s*note\s+that\b/i,
  /^\s*save\s+(this|that|the\s+following)\b/i,
  /^\s*log\s+(this|that)\b/i,
  /^\s*record\s+(this|that)\b/i,
  /^\s*ingest\s*:/i,
  /\bplease\s+remember\b/i,
];

const CONTEXT_PHRASES = [
  /^\s*summari[sz]e\b/i,
  /^\s*explain\b/i,
  /^\s*describe\b/i,
  /^\s*what\s+is\b/i,
  /^\s*what\s+are\b/i,
  /^\s*what\s+did\s+we\s+(decide|conclude|agree|say)\b/i,
  /^\s*what\s+do\s+we\s+know\s+about\b/i,
  /^\s*how\s+(should|do|did)\b/i,
  /^\s*why\s+\w+/i,
  /^\s*give\s+me\s+context\b/i,
  /\bgiven\s+prior\s+notes\b/i,
  // Russian definitional / synthesis phrases
  /^\s*что\s+такое\b/i,
  /^\s*что\s+за\b/i,
  /^\s*расскажи(те)?\b/i,
  /^\s*объясни(те)?\b/i,
  /^\s*опиши(те)?\b/i,
  /^\s*напиши(те)?\s+.*\b(о|про)\b/i,
];

const SEARCH_PHRASES = [
  /^\s*find\b/i,
  /^\s*search\b/i,
  /^\s*lookup\b/i,
  /^\s*who\s+is\b/i,
  /^\s*the\s+\w+\s+project\b/i,
];

function stripPrefix(input: string, prefixRe: RegExp): string {
  return input.replace(prefixRe, "").trim();
}

/**
 * Deterministic intent classifier. Pure, no I/O, no LLM.
 *
 * Order matters:
 *   1. Bare uuid                → NOTE_FETCH
 *   2. Explicit save signal     → INGEST
 *   3. Open question / synth    → CONTEXT
 *   4. Lookup phrase / short    → SEARCH
 *   5. Anything else            → SEARCH (per contract: ambiguous → search)
 */
export function classifyIntentDeterministic(rawInput: string): IntentResult {
  const input = rawInput.trim();
  if (!input) {
    return {
      mode: "search",
      query: "",
      reason: "empty input fell through to search",
    };
  }

  if (UUID_RE.test(input)) {
    return {
      mode: "note_fetch",
      query: input,
      noteId: input,
      reason: "input is a bare uuid",
    };
  }

  for (const re of SAVE_PHRASES) {
    if (re.test(input)) {
      let cleaned = input
        .replace(/^\s*(please\s+)?remember(\s+that|:|,)?\s*/i, "")
        .replace(/^\s*note\s+that\s*/i, "")
        .replace(/^\s*save\s+(this|that|the\s+following)\s*[:,]?\s*/i, "")
        .replace(/^\s*log\s+(this|that)\s*[:,]?\s*/i, "")
        .replace(/^\s*record\s+(this|that)\s*[:,]?\s*/i, "")
        .replace(/^\s*ingest\s*:\s*/i, "")
        .trim();
      if (!cleaned) cleaned = input;
      return {
        mode: "ingest",
        query: cleaned,
        reason: "matched explicit save phrase",
      };
    }
  }

  for (const re of CONTEXT_PHRASES) {
    if (re.test(input)) {
      const cleaned = stripPrefix(
        input,
        /^\s*(summari[sz]e|explain|describe|what\s+is|what\s+are|give\s+me\s+context\s*(on|about)?|что\s+такое|что\s+за|расскажи(те)?(\s+(мне|нам))?(\s+(о|про))?|объясни(те)?(\s+(мне|нам))?|опиши(те)?|напиши(те)?\s+.*?\s+(о|про)\s+)\s*[:,]?\s*/i,
      );
      return {
        mode: "context",
        query: cleaned || input,
        reason: "matched open-question / synthesis phrase",
      };
    }
  }

  for (const re of SEARCH_PHRASES) {
    if (re.test(input)) {
      const cleaned = stripPrefix(
        input,
        /^\s*(find|search( for)?|lookup|who\s+is)\s*[:,]?\s*/i,
      );
      return {
        mode: "search",
        query: cleaned || input,
        reason: "matched lookup phrase",
      };
    }
  }

  // Short noun-phrase: 1-4 words, not a sentence → search.
  const wordCount = input.split(/\s+/).length;
  if (wordCount <= 4 && !/[?]$/.test(input)) {
    return {
      mode: "search",
      query: input,
      reason: "short noun-phrase",
    };
  }

  // Open question with `?`
  if (/[?]\s*$/.test(input)) {
    return {
      mode: "context",
      query: input,
      reason: "trailing question mark",
    };
  }

  // Ambiguous → search (per contract).
  return {
    mode: "search",
    query: input,
    reason: "ambiguous; defaulting to search",
  };
}
