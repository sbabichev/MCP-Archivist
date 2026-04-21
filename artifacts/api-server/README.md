# Archivist MCP Bridge — `@workspace/api-server`

Exposes the Archivist core + Memory Subsystem as MCP tools over two
transports:

- **Streamable HTTP** at `POST /api/mcp` (and `POST /api/mcp/`).
- **stdio** via `pnpm --filter @workspace/api-server run mcp:stdio` for
  desktop clients (Claude Desktop, Cursor, Cline) that don't speak HTTP
  natively. Wrap the HTTP endpoint with
  [`mcp-remote`](https://www.npmjs.com/package/mcp-remote) when you want a
  hosted bridge instead of running the stdio script locally.

## Required headers (HTTP)

```
Accept: application/json, text/event-stream
Content-Type: application/json
Authorization: Bearer <MCP_BRIDGE_TOKEN>   # only when MCP_BRIDGE_TOKEN is set
```

A request that POSTs JSON-RPC *requests* (with an `id`) but omits the
`Accept` header now gets back a real JSON-RPC error with code `-32600`
instead of a silent `202`/`406`. Pure JSON-RPC *notifications* (no `id`)
are still answered with `202 Accepted` and an empty body — that is the MCP
spec.

Each inbound POST is logged with `mcp.methods`, `mcp.ids`,
`mcp.allHaveId`, `mcp.accept`, response status, and a classified
`outcome` (`ok`, `202_notification_ack`, `202_unexpected_empty`,
`missing_accept`) so future "empty 202" reports are diagnosable from logs
alone.

## Reproduction commands

`tools/list` — should return a non-empty JSON-RPC response:

```bash
curl -sS -X POST "$URL/api/mcp/" \
  -H 'Accept: application/json, text/event-stream' \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`tools/call` for `memory_search`:

```bash
curl -sS -X POST "$URL/api/mcp/" \
  -H 'Accept: application/json, text/event-stream' \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call",
       "params":{"name":"memory_search","arguments":{"query":"hello"}}}'
```

Trailing slash sanity (both must succeed identically):

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$URL/api/mcp"  -H 'Accept: application/json, text/event-stream' -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$URL/api/mcp/" -H 'Accept: application/json, text/event-stream' -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Missing `Accept` (now returns a JSON-RPC error, not a silent 202):

```bash
curl -sS -X POST "$URL/api/mcp/" \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Notification (correctly returns `202` with empty body — see logs):

```bash
curl -sS -X POST "$URL/api/mcp/" \
  -H 'Accept: application/json, text/event-stream' \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}'
```

## Bridging stdio-only clients

```jsonc
{
  "mcpServers": {
    "archivist": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-host>/api/mcp/",
        "--header",
        "Authorization: Bearer <MCP_BRIDGE_TOKEN>"
      ]
    }
  }
}
```

Drop the last two `args` entries when `MCP_BRIDGE_TOKEN` is unset.
