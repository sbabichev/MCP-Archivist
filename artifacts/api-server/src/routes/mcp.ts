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

// Stateless streamable-HTTP MCP endpoint: a fresh server + transport per
// request. Simpler than session management and adequate for v0.
router.post("/", async (req: Request, res: Response) => {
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

// MCP spec: GET and DELETE on the endpoint return Method Not Allowed when
// running stateless.
const methodNotAllowed = (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed (stateless MCP)." },
    id: null,
  });
};

router.get("/", methodNotAllowed);
router.delete("/", methodNotAllowed);

export default router;
