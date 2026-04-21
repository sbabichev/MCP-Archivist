const ENDPOINTS = [
  { label: "Health check", path: "/api/healthz", method: "GET" },
  { label: "MCP bridge (Streamable HTTP)", path: "/api/mcp/", method: "POST" },
];

const TOOLS = [
  {
    name: "archivist_handle",
    description:
      "Smart entrypoint. Classifies intent and routes to ingest, search, context-build, or note-fetch.",
  },
  {
    name: "memory_ingest",
    description: "Save a note into the Memory Subsystem.",
  },
  {
    name: "memory_search",
    description: "Search the Memory Subsystem.",
  },
  {
    name: "memory_build_context",
    description: "Build a context bundle from related notes.",
  },
  {
    name: "memory_get_note",
    description: "Fetch a single note by UUID.",
  },
];

function Page() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #0b1220 0%, #111827 100%)",
        color: "#e5e7eb",
        fontFamily:
          "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        padding: "48px 20px",
      }}
    >
      <div style={{ maxWidth: 880, margin: "0 auto" }}>
        <header style={{ marginBottom: 40 }}>
          <div
            style={{
              display: "inline-block",
              padding: "4px 10px",
              borderRadius: 999,
              background: "rgba(56,189,248,0.15)",
              color: "#7dd3fc",
              fontSize: 12,
              letterSpacing: 0.6,
              textTransform: "uppercase",
              marginBottom: 16,
            }}
          >
            v0 · MCP Bridge
          </div>
          <h1
            style={{
              fontSize: 40,
              lineHeight: 1.1,
              margin: 0,
              fontWeight: 700,
              color: "#f8fafc",
            }}
          >
            Archivist
          </h1>
          <p
            style={{
              marginTop: 12,
              fontSize: 18,
              color: "#94a3b8",
              maxWidth: 640,
            }}
          >
            A smart broker over an external Memory Subsystem. Classifies user
            intent, routes to the right Memory endpoint, and exposes everything
            as MCP tools.
          </p>
        </header>

        <section style={{ marginBottom: 40 }}>
          <h2 style={sectionTitle}>Endpoints</h2>
          <div style={card}>
            {ENDPOINTS.map((e, i) => (
              <div
                key={e.path}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 0",
                  borderTop: i === 0 ? "none" : "1px solid #1f2937",
                }}
              >
                <span style={methodBadge}>{e.method}</span>
                <code style={pathCode}>{e.path}</code>
                <span style={{ color: "#64748b", fontSize: 14 }}>
                  — {e.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section style={{ marginBottom: 40 }}>
          <h2 style={sectionTitle}>MCP tools exposed</h2>
          <div style={card}>
            {TOOLS.map((t, i) => (
              <div
                key={t.name}
                style={{
                  padding: "12px 0",
                  borderTop: i === 0 ? "none" : "1px solid #1f2937",
                }}
              >
                <div style={{ fontFamily: "ui-monospace, monospace", color: "#a5f3fc" }}>
                  {t.name}
                </div>
                <div style={{ color: "#94a3b8", fontSize: 14, marginTop: 4 }}>
                  {t.description}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section style={{ marginBottom: 40 }}>
          <h2 style={sectionTitle}>Quick start (direct HTTP)</h2>
          <div style={card}>
            <div style={{ color: "#94a3b8", fontSize: 14, marginBottom: 8 }}>
              List available tools over JSON-RPC. Both{" "}
              <code style={inlineCode}>/api/mcp</code> and{" "}
              <code style={inlineCode}>/api/mcp/</code> work; the{" "}
              <code style={inlineCode}>Accept</code> header is required.
            </div>
            <pre style={pre}>
{`curl -X POST <this-domain>/api/mcp/ \\
  -H 'Accept: application/json, text/event-stream' \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}
            </pre>
            <div
              style={{
                color: "#94a3b8",
                fontSize: 13,
                marginTop: 12,
                lineHeight: 1.6,
              }}
            >
              When <code style={inlineCode}>MCP_BRIDGE_TOKEN</code> is set on
              the server, every request to <code style={inlineCode}>/api/mcp</code>{" "}
              must carry <code style={inlineCode}>Authorization: Bearer &lt;token&gt;</code>.
            </div>
          </div>
        </section>

        <section style={{ marginBottom: 40 }}>
          <h2 style={sectionTitle}>
            Connect from Claude Desktop / Cursor / Cline
          </h2>
          <div style={card}>
            <div
              style={{
                color: "#94a3b8",
                fontSize: 14,
                marginBottom: 12,
                lineHeight: 1.6,
              }}
            >
              These clients only speak the <strong>stdio</strong> MCP transport.
              Bridge them to this HTTP endpoint with{" "}
              <a
                href="https://www.npmjs.com/package/mcp-remote"
                style={{ color: "#7dd3fc" }}
              >
                mcp-remote
              </a>{" "}
              by adding the entry below to the client's MCP config
              (Claude Desktop:{" "}
              <code style={inlineCode}>claude_desktop_config.json</code>; Cursor /
              Cline: their respective MCP settings file).
            </div>
            <pre style={pre}>
{`{
  "mcpServers": {
    "archivist": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "<this-domain>/api/mcp/",
        "--header",
        "Authorization: Bearer <MCP_BRIDGE_TOKEN>"
      ]
    }
  }
}`}
            </pre>
            <div
              style={{
                color: "#94a3b8",
                fontSize: 13,
                marginTop: 12,
                lineHeight: 1.6,
              }}
            >
              Drop the last two <code style={inlineCode}>args</code> entries
              when <code style={inlineCode}>MCP_BRIDGE_TOKEN</code> is unset.
              Direct HTTP transport (no bridge) only works with clients that
              speak <strong>Streamable HTTP</strong> natively.
            </div>
          </div>
        </section>

        <footer
          style={{
            color: "#475569",
            fontSize: 12,
            textAlign: "center",
            paddingTop: 24,
            borderTop: "1px solid #1f2937",
          }}
        >
          Archivist Core + MCP Bridge · v0
        </footer>
      </div>
    </div>
  );
}

const sectionTitle: React.CSSProperties = {
  fontSize: 13,
  textTransform: "uppercase",
  letterSpacing: 0.8,
  color: "#7dd3fc",
  margin: "0 0 12px 0",
  fontWeight: 600,
};

const card: React.CSSProperties = {
  background: "rgba(15,23,42,0.6)",
  border: "1px solid #1f2937",
  borderRadius: 12,
  padding: "16px 20px",
};

const methodBadge: React.CSSProperties = {
  display: "inline-block",
  padding: "2px 8px",
  borderRadius: 4,
  background: "#0ea5e9",
  color: "#082f49",
  fontSize: 11,
  fontWeight: 700,
  fontFamily: "ui-monospace, monospace",
};

const pathCode: React.CSSProperties = {
  fontFamily: "ui-monospace, monospace",
  color: "#e2e8f0",
  fontSize: 14,
};

const inlineCode: React.CSSProperties = {
  fontFamily: "ui-monospace, monospace",
  color: "#a5f3fc",
  background: "rgba(56,189,248,0.1)",
  padding: "1px 6px",
  borderRadius: 4,
  fontSize: 12,
};

const pre: React.CSSProperties = {
  margin: 0,
  padding: 14,
  background: "#020617",
  border: "1px solid #1e293b",
  borderRadius: 8,
  color: "#cbd5e1",
  fontSize: 13,
  lineHeight: 1.5,
  overflowX: "auto",
};

function App() {
  return <Page />;
}

export default App;
