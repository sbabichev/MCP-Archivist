import type {
  BuildContextResponse,
  IngestTextResponse,
  Note,
  SearchResponse,
} from "../memory-client";

const MAX_LIST = 5;

export function shapeIngestText(result: IngestTextResponse): string {
  if (!result.notes || result.notes.length === 0) {
    return `Saved (raw item ${result.rawItemId}). Memory produced no notes.`;
  }
  const lines = result.notes
    .slice(0, MAX_LIST)
    .map((n) => `  - [${n.type}] ${n.title} (id: ${n.id})`);
  return `Saved ${result.notes.length} note${result.notes.length === 1 ? "" : "s"} (raw item ${result.rawItemId}):\n${lines.join("\n")}`;
}

export function shapeSearchText(query: string, result: SearchResponse): string {
  if (!result.hits || result.hits.length === 0) {
    return `No memory of "${query}".`;
  }
  const lines = result.hits
    .slice(0, MAX_LIST)
    .map(
      (h) =>
        `  - [${h.note.type}] ${h.note.title} (id: ${h.note.id}, score: ${h.score.toFixed(3)})`,
    );
  return `Found ${result.hits.length} hit${result.hits.length === 1 ? "" : "s"} for "${query}":\n${lines.join("\n")}`;
}

export function shapeContextText(
  query: string,
  result: BuildContextResponse,
): string {
  if (!result.hits || result.hits.length === 0) {
    return `No memory of "${query}".`;
  }
  const direct = result.hits.filter((h) => h.via === "direct").length;
  const related = result.hits.filter((h) => h.via === "related").length;
  const lines = result.hits
    .slice(0, MAX_LIST)
    .map(
      (h) =>
        `  - (${h.via}) [${h.note.type}] ${h.note.title} (id: ${h.note.id})`,
    );
  return `Context for "${query}" — ${direct} direct, ${related} related${
    result.synthesisNote ? `, synthesis note: ${result.synthesisNote.id}` : ""
  }:\n${lines.join("\n")}`;
}

export function shapeNoteFetchText(note: Note): string {
  const summary = note.summary ? ` — ${note.summary}` : "";
  return `Note ${note.id} [${note.type}]: ${note.title}${summary}`;
}

export function shapeNoteNotFoundText(noteId: string): string {
  return `Note ${noteId} is no longer present.`;
}
