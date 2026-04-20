import type {
  BuildContextRequest,
  BuildContextResponse,
  HealthResponse,
  IngestTextRequest,
  IngestTextResponse,
  Note,
  SearchRequest,
  SearchResponse,
} from "./types";

export class MemoryApiError extends Error {
  status: number;
  bodyError: string | null;

  constructor(status: number, bodyError: string | null, message: string) {
    super(message);
    this.name = "MemoryApiError";
    this.status = status;
    this.bodyError = bodyError;
  }
}

export type MemoryClientOptions = {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
};

export class MemoryClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: MemoryClientOptions) {
    if (!opts.baseUrl) {
      throw new Error("MemoryClient: baseUrl is required");
    }
    if (!opts.apiKey) {
      throw new Error("MemoryClient: apiKey is required");
    }
    // Normalize: drop trailing slashes, then drop a trailing `/api` segment if
    // present. The Memory API exposes its routes under `/api/...` and this
    // client always prepends `/api/...` to every path, so accepting a
    // baseUrl that already ends in `/api` (or `/api/`) avoids the
    // double-`/api/api/...` 404 trap.
    this.baseUrl = opts.baseUrl
      .replace(/\/+$/, "")
      .replace(/\/api$/, "");
    this.apiKey = opts.apiKey;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private url(path: string): string {
    const suffix = path.startsWith("/") ? path : `/${path}`;
    return `${this.baseUrl}${suffix}`;
  }

  private headers(includeJson: boolean): Record<string, string> {
    const h: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    if (includeJson) h["Content-Type"] = "application/json";
    return h;
  }

  private async parseError(res: Response): Promise<MemoryApiError> {
    let bodyError: string | null = null;
    try {
      const j = (await res.json()) as { error?: unknown };
      if (typeof j?.error === "string") bodyError = j.error;
    } catch {
      // ignore
    }
    return new MemoryApiError(
      res.status,
      bodyError,
      `Memory API ${res.status}${bodyError ? `: ${bodyError}` : ""}`,
    );
  }

  // No retries on any endpoint by design (ingest is non-idempotent).
  async ingestText(body: IngestTextRequest): Promise<IngestTextResponse> {
    const res = await this.fetchImpl(this.url("/api/ingest/text"), {
      method: "POST",
      headers: this.headers(true),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw await this.parseError(res);
    return (await res.json()) as IngestTextResponse;
  }

  async getNote(id: string): Promise<Note> {
    const res = await this.fetchImpl(
      this.url(`/api/notes/${encodeURIComponent(id)}`),
      { method: "GET", headers: this.headers(false) },
    );
    if (!res.ok) throw await this.parseError(res);
    return (await res.json()) as Note;
  }

  async search(body: SearchRequest): Promise<SearchResponse> {
    const res = await this.fetchImpl(this.url("/api/search"), {
      method: "POST",
      headers: this.headers(true),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw await this.parseError(res);
    return (await res.json()) as SearchResponse;
  }

  async buildContext(body: BuildContextRequest): Promise<BuildContextResponse> {
    const res = await this.fetchImpl(this.url("/api/context/build"), {
      method: "POST",
      headers: this.headers(true),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw await this.parseError(res);
    return (await res.json()) as BuildContextResponse;
  }

  async healthz(): Promise<HealthResponse> {
    const res = await this.fetchImpl(this.url("/api/healthz"), {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw await this.parseError(res);
    return (await res.json()) as HealthResponse;
  }
}

export function memoryClientFromEnv(env: NodeJS.ProcessEnv = process.env): MemoryClient {
  const baseUrl = env["MEMORY_API_BASE_URL"];
  const apiKey = env["MEMORY_API_KEY"];
  if (!baseUrl) {
    throw new Error("MEMORY_API_BASE_URL is not set");
  }
  if (!apiKey) {
    throw new Error("MEMORY_API_KEY is not set");
  }
  return new MemoryClient({ baseUrl, apiKey });
}
