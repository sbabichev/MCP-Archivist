/**
 * In-process smoke test for Archivist Core.
 *
 * Calls handle() directly (NOT via MCP) against a live Memory Subsystem.
 * Requires MEMORY_API_BASE_URL and MEMORY_API_KEY.
 *
 * Run: pnpm --filter @workspace/api-server run archivist-smoke
 */
import { handle } from "./archivist";
import { selectLLM } from "./archivist/llm";
import { memoryClientFromEnv } from "./memory-client";

const CASES: Array<{ label: string; input: string }> = [
  {
    label: "INGEST",
    input:
      "Remember that the broker should use Postgres advisory locks instead of Redis.",
  },
  { label: "SEARCH (likely hit)", input: "advisory locks" },
  {
    label: "SEARCH (likely empty → fallback to CONTEXT)",
    input: "Project Hyperion",
  },
  {
    label: "CONTEXT",
    input: "Summarize what we decided about broker locking.",
  },
  {
    label: "NOTE_FETCH (synthetic uuid; expect 404 surfaced cleanly)",
    input: "00000000-0000-0000-0000-000000000000",
  },
];

async function main(): Promise<void> {
  const memory = memoryClientFromEnv();
  const llm = selectLLM("auto");
  console.log(
    `[smoke] memory=${process.env["MEMORY_API_BASE_URL"]}, llm=${llm.name}`,
  );

  for (const c of CASES) {
    console.log(`\n=== ${c.label} ===`);
    console.log(`> ${c.input}`);
    try {
      const decision = await handle(c.input, { memory, llm });
      console.log(`mode:    ${decision.mode}`);
      console.log(`reason:  ${decision.meta.intentReason}`);
      console.log(`call:    ${decision.memoryCall.endpoint}`);
      if (decision.rewrittenQuery) {
        console.log(`rewrite: ${decision.rewrittenQuery}`);
      }
      console.log(`final:   ${decision.finalText.replace(/\n/g, "\n         ")}`);
      if (decision.fallback) {
        console.log(`fallback mode: ${decision.fallback.mode}`);
      }
    } catch (err: unknown) {
      console.error(
        `[error] ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
