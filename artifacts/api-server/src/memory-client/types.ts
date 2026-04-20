export type NoteType =
  | "raw_source"
  | "note"
  | "insight"
  | "decision"
  | "synthesis"
  | "entity";

export type Entity = {
  id: string;
  type: string;
  name: string;
};

export type Note = {
  id: string;
  type: NoteType;
  title: string;
  body: string;
  summary: string | null;
  tags: string[];
  sourceItemId: string | null;
  createdAt: string;
  entities: Entity[];
};

export type SearchHit = { note: Note; score: number };
export type ContextHit = SearchHit & { via: "direct" | "related" };

export type IngestTextRequest = {
  text: string;
  source?: string | null;
  author?: string | null;
};

export type IngestTextResponse = {
  rawItemId: string;
  notes: Note[];
};

export type SearchRequest = {
  query: string;
  limit?: number;
  types?: NoteType[] | null;
};

export type SearchResponse = {
  query: string;
  interpretedQuery: string | null;
  hits: SearchHit[];
};

export type BuildContextRequest = {
  query: string;
  limit?: number;
  types?: NoteType[] | null;
  synthesize?: boolean;
};

export type BuildContextResponse = {
  query: string;
  interpretedQuery: string | null;
  hits: ContextHit[];
  bundleMarkdown: string;
  synthesisNote: Note | null;
};

export type HealthResponse = { status: string };
