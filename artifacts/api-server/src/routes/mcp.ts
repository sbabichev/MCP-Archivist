import { Router, type IRouter, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildArchivistMcpServer } from "../mcp";
import { memoryClientFromEnv, type MemoryClient } from "../memory-client";
import { selectLLM } from "../archivist/llm";
import { logger } from "../lib/logger";

const router: IRouter = Router();

let cachedMemory: MemoryClient | null = null;

// Lazy memory: construct the real client on first method access. This lets
// `tools/list` and other introspection-only MCP requests succeed even when
// MEMORY_API_BASE_URL / MEMORY_API_KEY are not configured.
function lazyMemoryClient(): MemoryClient {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (!cachedMemory) cachedMemory = memoryClientFromEnv();
      const value = (cachedMemory as unknown as Record<string | symbol, unknown>)[prop];
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(cachedMemory)
        : value;
    },
  };
  return new Proxy({}, handler) as MemoryClient;
}

const lazyDeps = {
  memory: lazyMemoryClient(),
  llm: selectLLM("auto"),
};

function getDeps() {
  return lazyDeps;
}

// Optional bearer-token guard. When MCP_BRIDGE_TOKEN is set, every
// request to /api/mcp must carry a matching `Authorization: Bearer …`
// header. When unset, the route is open (suitable for trusted local /
// internal-network use).
const BRIDGE_TOKEN = process.env["MCP_BRIDGE_TOKEN"];
function checkBridgeAuth(req: Request, res: Response): boolean {
  if (!BRIDGE_TOKEN) return true;
  const header = req.headers.authorization;
  const expected = `Bearer ${BRIDGE_TOKEN}`;
  if (header === expected) return true;
  res.status(401).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Unauthorized" },
    id: null,
  });
  return false;
}

// ---- Helpers for inspecting an inbound JSON-RPC payload --------------------

type InspectedRpc = {
  // single | batch | invalid
  shape: "single" | "batch" | "invalid";
  // True iff every message has an `id` field (i.e. nothing in the payload is
  // a JSON-RPC notification). The MCP Streamable HTTP spec returns 202 with
  // an empty body for notification-only POSTs — that is *correct*, but it is
  // also the most common source of "empty 202" reports from confused clients.
  allHaveId: boolean;
  // True iff at least one message lacks an `id`.
  anyNotification: boolean;
  methods: string[];
  ids: Array<string | number | null>;
  count: number;
};

function inspectRpc(body: unknown): InspectedRpc {
  const msgs: unknown[] = Array.isArray(body) ? body : body == null ? [] : [body];
  const shape: InspectedRpc["shape"] = Array.isArray(body)
    ? "batch"
    : body && typeof body === "object"
      ? "single"
      : "invalid";
  const methods: string[] = [];
  const ids: Array<string | number | null> = [];
  let allHaveId = msgs.length > 0;
  let anyNotification = false;
  for (const m of msgs) {
    if (!m || typeof m !== "object") {
      allHaveId = false;
      anyNotification = true;
      continue;
    }
    const o = m as Record<string, unknown>;
    methods.push(typeof o["method"] === "string" ? (o["method"] as string) : "<no-method>");
    const hasId = "id" in o && o["id"] !== undefined;
    if (hasId) {
      const v = o["id"];
      ids.push(
        typeof v === "string" || typeof v === "number" ? v : v === null ? null : String(v),
      );
    } else {
      allHaveId = false;
      anyNotification = true;
    }
  }
  return { shape, allHaveId, anyNotification, methods, ids, count: msgs.length };
}

function acceptOk(accept: string): boolean {
  // SDK requires BOTH application/json AND text/event-stream in Accept;
  // a bare `*/*` (curl's default) is rejected by the SDK with an opaque
  // 406, so we treat it as missing here and instead return our own
  // JSON-RPC error with an actionable hint.
  if (!accept) return false;
  const lower = accept.toLowerCase();
  return (
    lower.includes("application/json") && lower.includes("text/event-stream")
  );
}

// ---- POST handler ----------------------------------------------------------

async function handleMcpPost(req: Request, res: Response): Promise<void> {
  if (!checkBridgeAuth(req, res)) return;

  const accept = String(req.headers.accept ?? "");
  const contentType = String(req.headers["content-type"] ?? "");
  const bodyLen = Number(req.headers["content-length"] ?? 0) || 0;
  const inspected = inspectRpc(req.body);

  // Tag the response so it shows up in the access log line below.
  const baseLog = {
    mcp: {
      shape: inspected.shape,
      methods: inspected.methods,
      ids: inspected.ids,
      count: inspected.count,
      allHaveId: inspected.allHaveId,
      anyNotification: inspected.anyNotification,
      accept,
      contentType,
      bodyLen,
      path: req.originalUrl,
    },
  };

  // Register the outcome logger BEFORE doing any work so we never miss
  // the `finish` event — even when the SDK ends the response synchronously
  // inside `transport.handleRequest`.
  let logged = false;
  const logOutcome = (extra: Record<string, unknown> = {}): void => {
    if (logged) return;
    logged = true;
    const status = res.statusCode;
    const outcome =
      status === 202
        ? inspected.anyNotification
          ? "202_notification_ack"
          : "202_unexpected_empty"
        : status >= 500
          ? "server_error"
          : status >= 400
            ? "client_error"
            : "ok";
    const level =
      outcome === "202_unexpected_empty" || status >= 500 ? "warn" : "info";
    logger[level](
      { ...baseLog, status, outcome, ...extra },
      "MCP POST handled",
    );
  };
  res.on("finish", () => logOutcome());
  res.on("close", () => logOutcome({ closedEarly: !res.writableEnded }));

  // Reject payloads with a missing/unusable Accept header *with* a real
  // JSON-RPC error so that humans (and clients) see something actionable
  // instead of a silent 202/406. We only do this when there's at least one
  // request expecting a response — pure notifications are still allowed to
  // reply 202 without a body.
  // Trigger our custom error whenever ANY message in the payload expects a
  // response (i.e. has an `id`). This includes mixed batches where the
  // notifications would otherwise mask the request and let the SDK fall back
  // to its opaque 406.
  const hasRequestExpectingResponse = inspected.ids.length > 0;
  if (!acceptOk(accept) && hasRequestExpectingResponse) {
    const firstId = inspected.ids[0] ?? null;
    res
      .status(406)
      .type("application/json")
      .json({
        jsonrpc: "2.0",
        id: firstId,
        error: {
          code: -32600,
          message:
            "MCP Streamable HTTP requires Accept: 'application/json, text/event-stream'.",
          data: {
            hint: "Set the Accept header to 'application/json, text/event-stream' (or use an MCP client / mcp-remote stdio bridge).",
            received: { accept: accept || null, contentType: contentType || null },
          },
        },
      });
    return;
  }

  let transport: StreamableHTTPServerTransport | null = null;
  try {
    const deps = getDeps();
    const server = buildArchivistMcpServer(deps);
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    const txClose = () => {
      transport?.close();
      void server.close();
    };
    res.on("close", txClose);
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    logger.error({ err, ...baseLog }, "MCP request failed");
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP error" },
        id: null,
      });
    }
  }
}

// Express' default non-strict routing collapses `/api/mcp` and `/api/mcp/`
// onto the same handler, so trailing-slash variation is never the cause of
// a confused client.
router.post("/", handleMcpPost);

// ---- GET (browser hint) ----------------------------------------------------

const HTML_HINT = `<!doctype html><html><head><meta charset="utf-8"><title>Archivist MCP Bridge</title>
<style>body{font-family:ui-sans-serif,system-ui,sans-serif;background:#0b1220;color:#e5e7eb;padding:48px 20px;line-height:1.5}main{max-width:760px;margin:0 auto}code,pre{font-family:ui-monospace,monospace;background:#020617;color:#a5f3fc;padding:2px 6px;border-radius:4px}pre{display:block;padding:14px;border:1px solid #1e293b;color:#cbd5e1;overflow-x:auto;margin-top:8px;white-space:pre}h1,h2{margin:0 0 8px 0}h2{margin-top:28px;font-size:16px;color:#7dd3fc;text-transform:uppercase;letter-spacing:.6px}p{color:#94a3b8}a{color:#7dd3fc}</style>
</head><body><main>
<h1>Archivist MCP Bridge</h1>
<p>This endpoint speaks <strong>JSON-RPC over POST</strong> (Model Context
Protocol, Streamable HTTP transport). Opening it in a browser does nothing
useful — connect with an MCP-compatible client.</p>

<h2>Direct curl</h2>
<pre>curl -X POST $URL/api/mcp/ \\
  -H 'Accept: application/json, text/event-stream' \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'</pre>

<h2>Claude Desktop / Cursor / Cline (stdio bridge)</h2>
<p>Most desktop MCP clients only speak <code>stdio</code>, not Streamable
HTTP. Bridge them with <a href="https://www.npmjs.com/package/mcp-remote">mcp-remote</a>:</p>
<pre>{
  "mcpServers": {
    "archivist": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://&lt;your-host&gt;/api/mcp/",
        "--header",
        "Authorization: Bearer &lt;MCP_BRIDGE_TOKEN&gt;"
      ]
    }
  }
}</pre>
<p>Drop the <code>--header</code> line if <code>MCP_BRIDGE_TOKEN</code> is
unset on the server.</p>

<p>See <a href="/">the landing page</a> for the full tool list.</p>
</main></body></html>`;

router.get("/", (req: Request, res: Response) => {
  const accept = String(req.headers.accept ?? "");
  const wantsHtml = accept.includes("text/html");
  if (wantsHtml) {
    res.status(200).type("html").send(HTML_HINT);
    return;
  }
  res.status(200).json({
    name: "Archivist MCP Bridge",
    transport: "Streamable HTTP (JSON-RPC over POST)",
    hint: "Use POST with an MCP JSON-RPC payload. Browsers cannot invoke this directly.",
    landing: "/",
    health: "/api/healthz",
    requiredHeaders: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
    },
    stdioBridgeExample: {
      command: "npx",
      args: ["-y", "mcp-remote", "<this-domain>/api/mcp/"],
      withAuth: ["--header", "Authorization: Bearer <MCP_BRIDGE_TOKEN>"],
    },
  });
});

router.delete("/", (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed (stateless MCP)." },
    id: null,
  });
});

export default router;
