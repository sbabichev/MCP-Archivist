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

// Stateless streamable-HTTP MCP endpoint: a fresh server + transport per
// request. Simpler than session management and adequate for v0.
router.post("/", async (req: Request, res: Response) => {
  if (!checkBridgeAuth(req, res)) return;
  let transport: StreamableHTTPServerTransport | null = null;
  try {
    const deps = getDeps();
    const server = buildArchivistMcpServer(deps);
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      transport?.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    logger.error({ err }, "MCP request failed");
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP error" },
        id: null,
      });
    }
  }
});

// Browser-friendly GET: this endpoint is JSON-RPC over POST, but humans
// occasionally hit it from a browser. Return a small HTML/JSON hint instead
// of a 405 (which the upstream proxy renders as a scary "Forbidden" page).
router.get("/", (req: Request, res: Response) => {
  const accept = String(req.headers.accept ?? "");
  const wantsHtml = accept.includes("text/html");
  if (wantsHtml) {
    res
      .status(200)
      .type("html")
      .send(
        `<!doctype html><html><head><meta charset="utf-8"><title>Archivist MCP Bridge</title>
<style>body{font-family:ui-sans-serif,system-ui,sans-serif;background:#0b1220;color:#e5e7eb;padding:48px 20px;line-height:1.5}main{max-width:640px;margin:0 auto}code,pre{font-family:ui-monospace,monospace;background:#020617;color:#a5f3fc;padding:2px 6px;border-radius:4px}pre{display:block;padding:14px;border:1px solid #1e293b;color:#cbd5e1;overflow-x:auto;margin-top:8px}h1{margin:0 0 8px 0}p{color:#94a3b8}a{color:#7dd3fc}</style>
</head><body><main>
<h1>Archivist MCP Bridge</h1>
<p>This endpoint speaks <strong>JSON-RPC over POST</strong> (Model Context
Protocol). Opening it in a browser does nothing useful — connect with an
MCP-compatible client instead.</p>
<p>Quick test:</p>
<pre>curl -X POST $URL/api/mcp/ \\
  -H 'Accept: application/json, text/event-stream' \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'</pre>
<p>See <a href="/">the landing page</a> for tool list and usage.</p>
</main></body></html>`,
      );
    return;
  }
  res.status(200).json({
    name: "Archivist MCP Bridge",
    transport: "Streamable HTTP (JSON-RPC over POST)",
    hint: "Use POST with an MCP JSON-RPC payload. Browsers cannot invoke this directly.",
    landing: "/",
    health: "/api/healthz",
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
