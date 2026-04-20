import type { Mode } from "../intent";
import { stubLLM } from "./stub";
import { geminiLLMOrNull } from "./gemini";

export type IntentClassification = {
  mode: Mode;
  query: string;
  noteId?: string;
  reason: string;
  confidence: number;
};

export type ShapeAnswerInput = {
  userInput: string;
  bundleMarkdown: string;
};

export interface ArchivistLLM {
  readonly name: string;
  classifyIntent(input: string): Promise<IntentClassification | null>;
  rewriteQuery(input: string): Promise<string | null>;
  shapeAnswer(input: ShapeAnswerInput): Promise<string | null>;
}

export type LlmSelection = "auto" | "gemini" | "stub";

export function selectLLM(
  selection: LlmSelection = "auto",
  env: NodeJS.ProcessEnv = process.env,
): ArchivistLLM {
  if (selection === "stub") return stubLLM;
  if (selection === "gemini") {
    const g = geminiLLMOrNull(env);
    return g ?? stubLLM;
  }
  // auto: gemini if configured, otherwise stub.
  const explicit = env["ARCHIVIST_LLM"];
  if (explicit === "stub") return stubLLM;
  if (explicit === "gemini") {
    const g = geminiLLMOrNull(env);
    return g ?? stubLLM;
  }
  return geminiLLMOrNull(env) ?? stubLLM;
}

export { stubLLM } from "./stub";
export { geminiLLMOrNull } from "./gemini";
