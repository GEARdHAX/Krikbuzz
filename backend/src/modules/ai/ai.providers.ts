import { env } from "../../config/env.js";
import type { AiProvider } from "./ai.provider.js";

// Model names can change on the providers' side. Check their model lists if a call fails.
const GROQ_MODEL = "openai/gpt-oss-20b";
const OPENROUTER_MODEL = "google/gemma-4-26b-a4b-it:free";
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const CALL_TIMEOUT_MS = 6000;

// Groq and OpenRouter both use the OpenAI chat format.
export function openAiStyleProvider(name: string, url: string, apiKey: string, model: string, extraHeaders: Record<string, string> = {}): AiProvider {
  return {
    name,
    model,
    async generateText(prompt) {
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...extraHeaders },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`${name} returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? "";
    },
  };
}

export function geminiProvider(apiKey: string): AiProvider {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  return {
    name: "gemini",
    model: GEMINI_MODEL,
    async generateText(prompt) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`gemini returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    },
  };
}

// Picks the first provider with a key set: Groq (fastest), then OpenRouter, then Gemini.
// Used only by the innings summary, so other AI features keep their plain text.
export function pickSummaryProvider(): AiProvider | null {
  if (env.GROQ_API_KEY) {
    return openAiStyleProvider("groq", "https://api.groq.com/openai/v1/chat/completions", env.GROQ_API_KEY, GROQ_MODEL);
  }
  if (env.OPENROUTER_API_KEY) {
    return openAiStyleProvider(
      "openrouter",
      "https://openrouter.ai/api/v1/chat/completions",
      env.OPENROUTER_API_KEY,
      OPENROUTER_MODEL
    );
  }
  if (env.GEMINI_API_KEY) {
    return geminiProvider(env.GEMINI_API_KEY);
  }
  return null;
}
