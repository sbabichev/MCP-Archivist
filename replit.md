# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Archivist Core + MCP Bridge (v0)

Smart broker layer over an external Memory Subsystem. Lives entirely under
`artifacts/api-server/src/`:

- `memory-client/` — typed HTTP client for the external Memory API (4 endpoints +
  healthz). No retries (ingest is non-idempotent).
- `archivist/` — deterministic intent classifier (`intent.ts`), mode executors
  (`modes.ts`), response shaping (`response-shaping.ts`), and the single
  `handle()` orchestrator (`core.ts`).
- `archivist/llm/` — pluggable LLM. `stub` is always available; `gemini`
  activates only when `AI_INTEGRATIONS_GEMINI_BASE_URL` and
  `AI_INTEGRATIONS_GEMINI_API_KEY` are set. Auto-selected by `selectLLM("auto")`.
- `mcp/` — MCP tool surface: `archivist_handle`, `memory_ingest`,
  `memory_search`, `memory_build_context`, `memory_get_note`.
- `routes/mcp.ts` — stateless streamable-HTTP transport mounted at
  `/api/mcp`. Memory client is constructed lazily on first tool invocation,
  so `tools/list` works without env vars.
- `mcp-stdio.ts` — local stdio entrypoint for MCP clients that prefer stdio.

### Landing artifact
- `artifacts/landing/` — minimal static React+Vite page mounted at `/`. It only
  documents the MCP bridge (endpoints, tools, quick-start curl). Its sole
  purpose is to make the project publishable through the standard Publish UI,
  which requires at least one user-facing artifact alongside the api-server.

### Required env vars (Memory Subsystem)
- `MEMORY_API_BASE_URL` — base URL of the external Memory API. May be either the
  host root (e.g. `https://memory-subsystem.replit.app`) or the same URL with a
  trailing `/api` (or `/api/`); the client normalizes by stripping a trailing
  `/api` so the per-call paths (`/api/ingest/text`, `/api/search`, …) always
  land correctly.
- `MEMORY_API_KEY` — bearer token (never logged; `Authorization` is redacted).
- `MCP_BRIDGE_TOKEN` (optional) — when set, every request to `/api/mcp` must
  carry `Authorization: Bearer <token>`. Strongly recommended whenever the
  api-server is internet-accessible.

### Useful commands
- `pnpm --filter @workspace/api-server run archivist-smoke` — end-to-end smoke
  that drives `/api/mcp/` over JSON-RPC with 5 canned inputs (requires the
  api-server to be running and Memory env vars to be set; honors
  `MCP_BRIDGE_TOKEN` and `ARCHIVIST_SMOKE_URL`).
- `pnpm --filter @workspace/api-server run mcp:stdio` — run the MCP server over
  stdio.
- `curl -X POST $REPLIT_DEV_DOMAIN/api/mcp/ -H 'Accept: application/json, text/event-stream' -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
  — list tools over HTTP.

### Design constraints (v0)
- No save-back: ingest only fires when intent classification picks INGEST.
- No retries on any Memory call.
- Empty hits is a valid 200; SEARCH falls through to CONTEXT once on empty.
- LLM is optional and degrades to deterministic on any error.
