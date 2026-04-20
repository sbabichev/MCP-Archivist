import type { ArchivistLLM, IntentClassification } from "./index";

/**
 * Minimal Gemini adapter. Uses the Replit AI Integrations env vars when
 * present (AI_INTEGRATIONS_GEMINI_BASE_URL + AI_INTEGRATIONS_GEMINI_API_KEY)
 * via a bare fetch against the Gemini REST `:generateContent` API. We do not
 * pull in the GoogleGenAI SDK in v0 — keep deps minimal and the path
 * inspectable. Every call has a try/catch and degrades to `null` so the
 * caller falls back to deterministic behavior.
 */

const MODEL = "gemini-2.5-flash";

type GenerateContentResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
};

function safeText(json: GenerateContentResponse): string | null {
  const t = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof t === "string" && t.length > 0 ? t : null;
}

function tryParseJson<T>(s: string): T | null {
  // Strip ```json fences if present.
  const cleaned = s
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

export function geminiLLMOrNull(
  env: NodeJS.ProcessEnv = process.env,
): ArchivistLLM | null {
  const baseUrl = env["AI_INTEGRATIONS_GEMINI_BASE_URL"];
  const apiKey = env["AI_INTEGRATIONS_GEMINI_API_KEY"];
  if (!baseUrl || !apiKey) return null;

  const trimmedBase = baseUrl.replace(/\/+$/, "");

  async function generate(prompt: string): Promise<string | null> {
    try {
      const url = `${trimmedBase}/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(
        apiKey ?? "",
      )}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 512, temperature: 0.2 },
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as GenerateContentResponse;
      return safeText(json);
    } catch {
      return null;
    }
  }

  return {
    name: "gemini",

    async classifyIntent(input: string): Promise<IntentClassification | null> {
      const prompt = `Classify the following user turn into one of these modes for a memory broker:
- "ingest": user wants to save / remember new info
- "search": user wants a ranked lookup of a known concept or short noun phrase
- "context": user asks an open question that needs synthesis from prior notes
- "note_fetch": user references a specific note id (uuid)

Respond with strict JSON only:
{"mode":"ingest|search|context|note_fetch","query":"<cleaned query for memory>","reason":"<short>","confidence":0.0-1.0}

User turn:
${input}`;
      const text = await generate(prompt);
      if (!text) return null;
      const parsed = tryParseJson<{
        mode?: string;
        query?: string;
        reason?: string;
        confidence?: number;
      }>(text);
      if (!parsed) return null;
      const mode = parsed.mode;
      if (
        mode !== "ingest" &&
        mode !== "search" &&
        mode !== "context" &&
        mode !== "note_fetch"
      ) {
        return null;
      }
      return {
        mode,
        query: typeof parsed.query === "string" ? parsed.query : input,
        reason: typeof parsed.reason === "string" ? parsed.reason : "gemini",
        confidence:
          typeof parsed.confidence === "number" ? parsed.confidence : 0.5,
      };
    },

    async rewriteQuery(input: string): Promise<string | null> {
      const prompt = `Rewrite this user query into a short, keyword-rich form suitable for a Postgres full-text search over notes. Keep proper nouns. Do not add quotes. Respond with the rewritten query only, no explanation.

Query:
${input}`;
      const text = await generate(prompt);
      if (!text) return null;
      const cleaned = text.trim().replace(/^["']|["']$/g, "");
      if (!cleaned || cleaned === input) return null;
      return cleaned;
    },

    async shapeAnswer({ userInput, bundleMarkdown }) {
      if (!bundleMarkdown.trim()) return null;
      const prompt = `You are answering the user's question using ONLY the notes below. Do not invent facts that are not present.

Format your answer as plain text (no headings, no code fences) with this structure:
1. A 1-2 sentence direct summary that answers the question.
2. If — and only if — there are 3 or more distinct key details worth calling out, follow with a short bulleted list (use "- " bullets, max 5 bullets, each one short).
3. Optionally, end with one short line that contrasts or analogizes the main entities, e.g. "X = storage, Y = auth, Z = UI". Skip this line if it would be filler.

If the notes do not contain enough information to answer, respond with exactly: the notes do not answer that.

User question:
${userInput}

Notes:
${bundleMarkdown}`;
      const text = await generate(prompt);
      if (!text) return null;
      return text.trim();
    },
  };
}
