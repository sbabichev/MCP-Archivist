/**
 * End-to-end smoke test for the Archivist MCP Bridge.
 *
 * Drives the bridge over HTTP using JSON-RPC against the same
 * /api/mcp/ route that real MCP clients hit. This exercises the MCP
 * transport, tool dispatch, deps wiring, and the underlying Memory
 * Subsystem.
 *
 * Required env:
 *   MEMORY_API_BASE_URL  — base URL of the external Memory API
 *   MEMORY_API_KEY       — bearer token for the Memory API
 *
 * Optional env:
 *   ARCHIVIST_SMOKE_URL  — full MCP endpoint URL
 *                          (default: http://localhost:8080/api/mcp/)
 *   MCP_BRIDGE_TOKEN     — if set on the server, must match here
 *
 * Run: pnpm --filter @workspace/api-server run archivist-smoke
 */

const ENDPOINT =
  process.env["ARCHIVIST_SMOKE_URL"] ?? "http://localhost:8080/api/mcp/";
const BRIDGE_TOKEN = process.env["MCP_BRIDGE_TOKEN"];

type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: unknown;
  error?: { code: number; message: string };
};

function authHeaders(): Record<string, string> {
  return BRIDGE_TOKEN ? { Authorization: `Bearer ${BRIDGE_TOKEN}` } : {};
}

async function call(
  method: string,
  params: Record<string, unknown> | undefined,
  id: number,
): Promise<JsonRpcResponse> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...authHeaders(),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await res.text();
  // Streamable HTTP transport returns SSE: parse the first `data: { ... }` line.
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      try {
        return JSON.parse(payload) as JsonRpcResponse;
      } catch {
        // fall through
      }
    }
  }
  // Non-SSE response (e.g. error JSON).
  try {
    return JSON.parse(text) as JsonRpcResponse;
  } catch {
    throw new Error(`Bad MCP response (status ${res.status}): ${text}`);
  }
}

const CASES: Array<{
  label: string;
  args: Record<string, unknown>;
}> = [
  {
    label: "INGEST",
    args: {
      input:
        "Remember that the broker should use Postgres advisory locks instead of Redis.",
    },
  },
  { label: "SEARCH (likely hit)", args: { input: "advisory locks" } },
  {
    label: "SEARCH (likely empty → fallback to CONTEXT)",
    args: { input: "Project Hyperion" },
  },
  {
    label: "CONTEXT",
    args: { input: "Summarize what we decided about broker locking." },
  },
  {
    label: "NOTE_FETCH (synthetic uuid; expect 404 surfaced cleanly)",
    args: { input: "00000000-0000-0000-0000-000000000000" },
  },
];

type ToolCallResult = {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown> & {
    mode?: string;
    rewrittenQuery?: string;
    memoryCall?: { endpoint?: string };
    meta?: { intentReason?: string };
    fallback?: { mode?: string };
  };
  isError?: boolean;
};

async function main(): Promise<void> {
  console.log(`[smoke] endpoint=${ENDPOINT}`);

  const list = await call("tools/list", {}, 1);
  if (list.error) {
    console.error("[smoke] tools/list failed:", list.error);
    process.exit(1);
  }
  const tools = (list.result as { tools?: Array<{ name: string }> })?.tools ?? [];
  console.log(`[smoke] discovered ${tools.length} tools: ${tools.map((t) => t.name).join(", ")}\n`);

  let id = 100;
  for (const c of CASES) {
    console.log(`=== ${c.label} ===`);
    console.log(`> ${JSON.stringify(c.args)}`);
    const resp = await call(
      "tools/call",
      { name: "archivist_handle", arguments: c.args },
      ++id,
    );
    if (resp.error) {
      console.error(`[error] ${resp.error.message}\n`);
      continue;
    }
    const r = resp.result as ToolCallResult;
    const sc = r.structuredContent ?? {};
    const text = r.content?.[0]?.text ?? "";
    console.log(`isError: ${r.isError ? "YES" : "no"}`);
    if (sc.mode) console.log(`mode:    ${sc.mode}`);
    if (sc.meta?.intentReason)
      console.log(`reason:  ${sc.meta.intentReason}`);
    if (sc.memoryCall?.endpoint)
      console.log(`call:    ${sc.memoryCall.endpoint}`);
    if (sc.rewrittenQuery) console.log(`rewrite: ${sc.rewrittenQuery}`);
    if (sc.fallback?.mode) console.log(`fallback mode: ${sc.fallback.mode}`);
    console.log(`final:   ${text.replace(/\n/g, "\n         ")}\n`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
