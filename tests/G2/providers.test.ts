import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mutable keys: each test sets which providers are configured.
const { keys } = vi.hoisted(() => ({
  keys: {
    GROQ_API_KEY: undefined as string | undefined,
    OPENROUTER_API_KEY: undefined as string | undefined,
    GEMINI_API_KEY: undefined as string | undefined,
  },
}));

vi.mock("../../backend/src/config/env.js", () => ({ env: keys }));

import { pickSummaryProvider } from "../../backend/src/modules/ai/ai.providers.js";

const fetchMock = vi.fn();

beforeEach(() => {
  keys.GROQ_API_KEY = undefined;
  keys.OPENROUTER_API_KEY = undefined;
  keys.GEMINI_API_KEY = undefined;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("G2 — summary model providers", () => {
  it("returns null when no key is set, so the plain highlights are used", () => {
    expect(pickSummaryProvider()).toBeNull();
  });

  it("prefers Groq when its key is set", async () => {
    keys.GROQ_API_KEY = "groq-test";
    keys.GEMINI_API_KEY = "gemini-test";
    fetchMock.mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: "one\ntwo\nthree" } }] }));

    const provider = pickSummaryProvider();
    expect(provider?.name).toBe("groq");
    expect(await provider!.generateText("prompt")).toBe("one\ntwo\nthree");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.groq.com/openai/v1/chat/completions");
  });

  it("uses OpenRouter when Groq is not set", () => {
    keys.OPENROUTER_API_KEY = "or-test";
    expect(pickSummaryProvider()?.name).toBe("openrouter");
  });

  it("reads Gemini's response shape and sends the key in a header, not the URL", async () => {
    keys.GEMINI_API_KEY = "gemini-test";
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ candidates: [{ content: { parts: [{ text: "alpha\nbeta\ngamma" }] } }] })
    );

    const provider = pickSummaryProvider();
    expect(provider?.name).toBe("gemini");
    expect(await provider!.generateText("prompt")).toBe("alpha\nbeta\ngamma");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain("gemini-test");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("gemini-test");
  });

  it("throws on a non-OK response so the caller falls back to plain highlights", async () => {
    keys.GROQ_API_KEY = "groq-test";
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "rate limited" }, 429));

    await expect(pickSummaryProvider()!.generateText("prompt")).rejects.toThrow("groq returned HTTP 429");
  });
});
