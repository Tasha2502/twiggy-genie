import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type LlmProvider = "gemini" | "groq" | "openrouter" | "openai";

export function getLlmConfig() {
  const provider = (process.env.LLM_PROVIDER ?? "gemini").toLowerCase() as LlmProvider;
  const geminiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? "";
  const llmKey = process.env.LLM_API_KEY ?? "";

  return {
    provider,
    apiKey: provider === "gemini" ? geminiKey || llmKey : llmKey || geminiKey,
    model:
      process.env.LLM_MODEL ??
      (provider === "gemini"
        ? "gemini-3.5-flash-lite"
        : provider === "groq"
          ? "llama-3.3-70b-versatile"
          : "google/gemini-3.5-flash-lite"),
    baseUrl:
      process.env.LLM_BASE_URL ??
      (provider === "groq"
        ? "https://api.groq.com/openai/v1"
        : provider === "openrouter"
          ? "https://openrouter.ai/api/v1"
          : undefined),
  };
}

export function hasLlmCredentials(): boolean {
  return getLlmConfig().apiKey.trim().length > 0;
}

export function createAgentModel(): LanguageModel {
  const cfg = getLlmConfig();
  if (!cfg.apiKey) {
    throw new Error(
      "Missing LLM credentials: set GEMINI_API_KEY (or LLM_API_KEY) in environment"
    );
  }

  if (cfg.provider === "gemini") {
    const google = createGoogleGenerativeAI({ apiKey: cfg.apiKey });
    return google(cfg.model);
  }

  const openai = createOpenAI({
    apiKey: cfg.apiKey,
    baseURL: cfg.baseUrl,
  });
  return openai(cfg.model);
}
