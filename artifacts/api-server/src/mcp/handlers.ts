import { handle, type CoreDeps } from "../archivist";
import { MemoryApiError, type MemoryClient } from "../memory-client";

export type HandlerDeps = CoreDeps & { memory: MemoryClient };

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(structured: Record<string, unknown>, text: string): ToolResult {
  return {
    content: [{ type: "text", text }],
    structuredContent: structured,
  };
}

function fail(err: unknown, text: string): ToolResult {
  const status = err instanceof MemoryApiError ? err.status : null;
  const bodyError =
    err instanceof MemoryApiError ? err.bodyError : null;
  const message =
    err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: "text", text: `${text}: ${message}` }],
    structuredContent: { error: message, status, bodyError },
    isError: true,
  };
}

export async function handleArchivistHandle(
  deps: HandlerDeps,
  args: { input: string; forceDeterministic?: boolean },
): Promise<ToolResult> {
  try {
    const decision = await handle(args.input, deps, {
      forceDeterministicIntent: args.forceDeterministic ?? false,
    });
    return ok(
      decision as unknown as Record<string, unknown>,
      decision.finalText,
    );
  } catch (err) {
    return fail(err, "archivist_handle failed");
  }
}

export async function handleMemoryIngest(
  deps: HandlerDeps,
  args: { text: string; source?: string | null; author?: string | null },
): Promise<ToolResult> {
  try {
    const r = await deps.memory.ingestText({
      text: args.text,
      source: args.source ?? null,
      author: args.author ?? null,
    });
    return ok(
      r as unknown as Record<string, unknown>,
      `Ingested ${r.notes.length} note(s); rawItemId=${r.rawItemId}`,
    );
  } catch (err) {
    return fail(err, "memory_ingest failed");
  }
}

export async function handleMemorySearch(
  deps: HandlerDeps,
  args: { query: string; limit?: number; types?: string[] | null },
): Promise<ToolResult> {
  try {
    const r = await deps.memory.search({
      query: args.query,
      ...(args.limit !== undefined ? { limit: args.limit } : {}),
      ...(args.types !== undefined
        ? { types: args.types as Parameters<typeof deps.memory.search>[0]["types"] }
        : {}),
    });
    return ok(
      r as unknown as Record<string, unknown>,
      `Search returned ${r.hits.length} hit(s).`,
    );
  } catch (err) {
    return fail(err, "memory_search failed");
  }
}

export async function handleMemoryBuildContext(
  deps: HandlerDeps,
  args: {
    query: string;
    limit?: number;
    types?: string[] | null;
    synthesize?: boolean;
  },
): Promise<ToolResult> {
  try {
    const r = await deps.memory.buildContext({
      query: args.query,
      ...(args.limit !== undefined ? { limit: args.limit } : {}),
      ...(args.types !== undefined
        ? {
            types: args.types as Parameters<
              typeof deps.memory.buildContext
            >[0]["types"],
          }
        : {}),
      ...(args.synthesize !== undefined ? { synthesize: args.synthesize } : {}),
    });
    return ok(
      r as unknown as Record<string, unknown>,
      `Context: ${r.hits.length} hit(s); bundle ${r.bundleMarkdown.length} chars; synthesis=${r.synthesisNote ? "yes" : "no"}.`,
    );
  } catch (err) {
    return fail(err, "memory_build_context failed");
  }
}

export async function handleMemoryGetNote(
  deps: HandlerDeps,
  args: { id: string },
): Promise<ToolResult> {
  try {
    const note = await deps.memory.getNote(args.id);
    return ok(
      note as unknown as Record<string, unknown>,
      `Note ${note.id} [${note.type}]: ${note.title}`,
    );
  } catch (err) {
    if (err instanceof MemoryApiError && err.status === 404) {
      return {
        content: [
          { type: "text", text: `Note ${args.id} is no longer present.` },
        ],
        structuredContent: { error: "not_found", noteId: args.id },
        isError: true,
      };
    }
    return fail(err, "memory_get_note failed");
  }
}
