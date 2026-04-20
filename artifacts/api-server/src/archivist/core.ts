import type { MemoryClient } from "../memory-client";
import { classifyIntentDeterministic, type Mode } from "./intent";
import {
  runContext,
  runIngest,
  runNoteFetch,
  runSearch,
  type ArchivistDecision,
  type ModeDeps,
  type ModeInput,
} from "./modes";
import type { ArchivistLLM } from "./llm";

export type HandleOptions = {
  // If true, ignore the LLM's intent classification entirely.
  forceDeterministicIntent?: boolean;
};

export type CoreDeps = {
  memory: MemoryClient;
  llm: ArchivistLLM;
};

/**
 * The single Archivist entrypoint. Pure orchestration:
 *   1. Classify intent (deterministic, optionally cross-checked by LLM).
 *   2. Dispatch to the matching mode executor.
 *   3. Return a structured decision object.
 *
 * v0 has no save-back: ingest only fires when intent classification picks
 * INGEST.
 */
export async function handle(
  userInput: string,
  deps: CoreDeps,
  options: HandleOptions = {},
): Promise<ArchivistDecision> {
  const det = classifyIntentDeterministic(userInput);

  let mode: Mode = det.mode;
  let query = det.query;
  let noteId = det.noteId;
  let reason = det.reason;

  if (!options.forceDeterministicIntent) {
    // Ask the LLM, but only override if it returns a confident answer.
    // Stub returns null → deterministic is used.
    try {
      const llmGuess = await deps.llm.classifyIntent(userInput);
      if (llmGuess && llmGuess.confidence >= 0.6) {
        mode = llmGuess.mode;
        query = llmGuess.query || query;
        if (mode === "note_fetch") noteId = llmGuess.query || noteId;
        reason = `${reason} → llm(${deps.llm.name}) overrode: ${llmGuess.reason}`;
      }
    } catch {
      // Degrade to deterministic.
    }
  }

  const modeDeps: ModeDeps = { memory: deps.memory, llm: deps.llm };
  const modeInput: ModeInput = {
    userInput,
    query,
    noteId,
    intentReason: reason,
  };

  switch (mode) {
    case "ingest":
      return runIngest(modeDeps, modeInput);
    case "search":
      return runSearch(modeDeps, modeInput);
    case "context":
      return runContext(modeDeps, modeInput);
    case "note_fetch":
      return runNoteFetch(modeDeps, modeInput);
  }
}
