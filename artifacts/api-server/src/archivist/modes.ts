import { MemoryApiError, type MemoryClient } from "../memory-client";
import type { Mode } from "./intent";
import {
  shapeContextText,
  shapeIngestText,
  shapeNoteFetchText,
  shapeNoteNotFoundText,
  shapeSearchText,
} from "./response-shaping";
import type { ArchivistLLM } from "./llm";

export type MemoryCall = {
  endpoint: string;
  payload?: unknown;
};

export type ArchivistDecision = {
  mode: Mode;
  rewrittenQuery?: string;
  memoryCall: MemoryCall;
  result: unknown;
  finalText: string;
  // Optional secondary call when search → context fallback fires.
  fallback?: ArchivistDecision;
  // Inspection metadata.
  meta: {
    intentReason: string;
    llm: string;
  };
};

export type ModeDeps = {
  memory: MemoryClient;
  llm: ArchivistLLM;
};

export type ModeInput = {
  userInput: string;
  query: string;
  noteId?: string;
  intentReason: string;
};

const SEARCH_LIMIT = 8;
const CONTEXT_LIMIT = 8;

export async function runIngest(
  deps: ModeDeps,
  input: ModeInput,
): Promise<ArchivistDecision> {
  const payload = { text: input.query, source: "archivist" as const };
  const result = await deps.memory.ingestText(payload);
  return {
    mode: "ingest",
    memoryCall: { endpoint: "POST /api/ingest/text", payload },
    result,
    finalText: shapeIngestText(result),
    meta: { intentReason: input.intentReason, llm: deps.llm.name },
  };
}

export async function runSearch(
  deps: ModeDeps,
  input: ModeInput,
  options: { allowFallback: boolean } = { allowFallback: true },
): Promise<ArchivistDecision> {
  // Optional LLM rewrite.
  const rewritten = await deps.llm.rewriteQuery(input.query).catch(() => null);
  const effectiveQuery = rewritten ?? input.query;

  const payload = { query: effectiveQuery, limit: SEARCH_LIMIT };
  const result = await deps.memory.search(payload);

  // Empty hits → fall through to context/build once.
  if (result.hits.length === 0 && options.allowFallback) {
    const fallback = await runContext(deps, input, { allowFallback: false });
    return {
      mode: "search",
      rewrittenQuery: rewritten ?? undefined,
      memoryCall: { endpoint: "POST /api/search", payload },
      result,
      finalText:
        fallback.result &&
        Array.isArray((fallback.result as { hits: unknown[] }).hits) &&
        (fallback.result as { hits: unknown[] }).hits.length > 0
          ? `Search returned no hits; falling through to context.\n${fallback.finalText}`
          : `No memory of "${input.query}".`,
      fallback,
      meta: { intentReason: input.intentReason, llm: deps.llm.name },
    };
  }

  // Non-empty hits: try to synthesize an answer from titles+summaries.
  const deterministic = shapeSearchText(input.query, result);
  let finalText = deterministic;
  if (result.hits.length > 0) {
    const bundleMarkdown = buildSearchBundleMarkdown(input.query, result.hits);
    if (bundleMarkdown.trim().length > 0) {
      const shaped = await deps.llm
        .shapeAnswer({
          userInput: input.userInput,
          bundleMarkdown,
        })
        .catch(() => null);
      if (shaped && shaped.length > 0) {
        finalText = shaped;
      }
    }
  }

  return {
    mode: "search",
    rewrittenQuery: rewritten ?? undefined,
    memoryCall: { endpoint: "POST /api/search", payload },
    result,
    finalText,
    meta: { intentReason: input.intentReason, llm: deps.llm.name },
  };
}

function buildSearchBundleMarkdown(
  query: string,
  hits: Array<{
    note: { id: string; type: string; title: string; summary?: string | null };
    score: number;
  }>,
): string {
  const lines: string[] = [`# Search results for "${query}"`, ""];
  for (const h of hits) {
    const summary = h.note.summary?.trim();
    lines.push(`## [${h.note.type}] ${h.note.title}`);
    lines.push(`id: ${h.note.id}`);
    if (summary) lines.push("", summary);
    lines.push("");
  }
  return lines.join("\n");
}

export async function runContext(
  deps: ModeDeps,
  input: ModeInput,
  _options: { allowFallback: boolean } = { allowFallback: false },
): Promise<ArchivistDecision> {
  const rewritten = await deps.llm.rewriteQuery(input.query).catch(() => null);
  const effectiveQuery = rewritten ?? input.query;

  const payload = {
    query: effectiveQuery,
    limit: CONTEXT_LIMIT,
    synthesize: false,
  };
  const result = await deps.memory.buildContext(payload);

  // If we have a non-empty bundle, let the LLM shape an answer that becomes
  // the user-facing finalText. The deterministic listing remains available in
  // `result` for inspection. Fall back to deterministic text if the LLM
  // returns nothing.
  let finalText = shapeContextText(input.query, result);
  if (result.hits.length > 0 && result.bundleMarkdown.trim().length > 0) {
    const shaped = await deps.llm
      .shapeAnswer({
        userInput: input.userInput,
        bundleMarkdown: result.bundleMarkdown,
      })
      .catch(() => null);
    if (shaped && shaped.length > 0) {
      finalText = shaped;
    }
  }

  return {
    mode: "context",
    rewrittenQuery: rewritten ?? undefined,
    memoryCall: { endpoint: "POST /api/context/build", payload },
    result,
    finalText,
    meta: { intentReason: input.intentReason, llm: deps.llm.name },
  };
}

export async function runNoteFetch(
  deps: ModeDeps,
  input: ModeInput,
): Promise<ArchivistDecision> {
  const id = input.noteId ?? input.query;
  try {
    const note = await deps.memory.getNote(id);
    return {
      mode: "note_fetch",
      memoryCall: { endpoint: `GET /api/notes/${id}` },
      result: note,
      finalText: shapeNoteFetchText(note),
      meta: { intentReason: input.intentReason, llm: deps.llm.name },
    };
  } catch (err: unknown) {
    if (err instanceof MemoryApiError && err.status === 404) {
      return {
        mode: "note_fetch",
        memoryCall: { endpoint: `GET /api/notes/${id}` },
        result: { error: "not_found", noteId: id },
        finalText: shapeNoteNotFoundText(id),
        meta: { intentReason: input.intentReason, llm: deps.llm.name },
      };
    }
    throw err;
  }
}
