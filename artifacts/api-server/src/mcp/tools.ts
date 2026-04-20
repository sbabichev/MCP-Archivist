import { z } from "zod";

const NoteTypeEnum = z.enum([
  "raw_source",
  "note",
  "insight",
  "decision",
  "synthesis",
  "entity",
]);

export const ArchivistHandleInput = {
  input: z.string().min(1).describe("The raw user request to route through Archivist."),
  forceDeterministic: z
    .boolean()
    .optional()
    .describe("If true, skip the LLM intent classifier and use deterministic routing only."),
};

export const MemoryIngestInput = {
  text: z.string().min(1),
  source: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
};

export const MemorySearchInput = {
  query: z.string().min(1),
  limit: z.number().int().min(1).max(50).optional(),
  types: z.array(NoteTypeEnum).nullable().optional(),
};

export const MemoryBuildContextInput = {
  query: z.string().min(1),
  limit: z.number().int().min(1).max(50).optional(),
  types: z.array(NoteTypeEnum).nullable().optional(),
  synthesize: z.boolean().optional(),
};

export const MemoryGetNoteInput = {
  id: z.string().min(1),
};

export const TOOL_NAMES = {
  archivistHandle: "archivist_handle",
  memoryIngest: "memory_ingest",
  memorySearch: "memory_search",
  memoryBuildContext: "memory_build_context",
  memoryGetNote: "memory_get_note",
} as const;

export const TOOL_DESCRIPTIONS = {
  archivistHandle:
    "Smart entrypoint. Routes a user turn to the right Memory operation (ingest / search / context / note_fetch) and returns a structured decision.",
  memoryIngest:
    "Direct passthrough to POST /api/ingest/text. Saves text into memory; returns rawItemId and the produced notes.",
  memorySearch:
    "Direct passthrough to POST /api/search. Returns ranked lexical hits.",
  memoryBuildContext:
    "Direct passthrough to POST /api/context/build. Returns hits + bundleMarkdown for downstream reasoning.",
  memoryGetNote:
    "Direct passthrough to GET /api/notes/:id. Returns the canonical Note for a known uuid.",
} as const;
