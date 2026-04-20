import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ArchivistHandleInput,
  MemoryBuildContextInput,
  MemoryGetNoteInput,
  MemoryIngestInput,
  MemorySearchInput,
  TOOL_DESCRIPTIONS,
  TOOL_NAMES,
} from "./tools";
import {
  handleArchivistHandle,
  handleMemoryBuildContext,
  handleMemoryGetNote,
  handleMemoryIngest,
  handleMemorySearch,
  type HandlerDeps,
} from "./handlers";

export function buildArchivistMcpServer(deps: HandlerDeps): McpServer {
  const server = new McpServer(
    { name: "archivist-mcp-bridge", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    TOOL_NAMES.archivistHandle,
    {
      title: "Archivist: smart memory router",
      description: TOOL_DESCRIPTIONS.archivistHandle,
      inputSchema: ArchivistHandleInput,
    },
    async (args) => handleArchivistHandle(deps, args),
  );

  server.registerTool(
    TOOL_NAMES.memoryIngest,
    {
      title: "Memory: ingest text",
      description: TOOL_DESCRIPTIONS.memoryIngest,
      inputSchema: MemoryIngestInput,
    },
    async (args) => handleMemoryIngest(deps, args),
  );

  server.registerTool(
    TOOL_NAMES.memorySearch,
    {
      title: "Memory: search",
      description: TOOL_DESCRIPTIONS.memorySearch,
      inputSchema: MemorySearchInput,
    },
    async (args) => handleMemorySearch(deps, args),
  );

  server.registerTool(
    TOOL_NAMES.memoryBuildContext,
    {
      title: "Memory: build context",
      description: TOOL_DESCRIPTIONS.memoryBuildContext,
      inputSchema: MemoryBuildContextInput,
    },
    async (args) => handleMemoryBuildContext(deps, args),
  );

  server.registerTool(
    TOOL_NAMES.memoryGetNote,
    {
      title: "Memory: get note",
      description: TOOL_DESCRIPTIONS.memoryGetNote,
      inputSchema: MemoryGetNoteInput,
    },
    async (args) => handleMemoryGetNote(deps, args),
  );

  return server;
}
