import type { ArchivistLLM } from "./index";

/**
 * Deterministic LLM stand-in. Always available. Returns null for everything
 * the deterministic core can already handle better itself, so the caller
 * falls back to its own logic.
 */
export const stubLLM: ArchivistLLM = {
  name: "stub",

  async classifyIntent() {
    // Defer to the deterministic regex classifier in intent.ts.
    return null;
  },

  async rewriteQuery() {
    // No rewrite — let the original query pass through.
    return null;
  },

  async shapeAnswer() {
    // No synthesis — let response-shaping.ts produce the text.
    return null;
  },
};
