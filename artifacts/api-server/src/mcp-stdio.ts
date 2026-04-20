/**
 * Local stdio entrypoint for MCP clients that prefer stdio over HTTP.
 * Run with: pnpm --filter @workspace/api-server run mcp:stdio
 *
 * Requires MEMORY_API_BASE_URL and MEMORY_API_KEY in the environment.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildArchivistMcpServer } from "./mcp";
import { memoryClientFromEnv } from "./memory-client";
import { selectLLM } from "./archivist/llm";

async function main(): Promise<void> {
  const memory = memoryClientFromEnv();
  const llm = selectLLM("auto");
  const server = buildArchivistMcpServer({ memory, llm });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Stay alive until stdin closes.
  await new Promise<void>((resolve) => {
    process.stdin.on("end", resolve);
    process.stdin.on("close", resolve);
  });
}

main().catch((err: unknown) => {
  // stderr is fine for stdio MCP — stdout is the JSON-RPC channel.
  process.stderr.write(
    `archivist mcp-stdio failed: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
