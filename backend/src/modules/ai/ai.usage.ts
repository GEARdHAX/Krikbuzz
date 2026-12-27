// One JSON line per AI model call. Never includes prompts, responses, API keys or user text.
export interface AiUsageEntry {
  feature: string;
  matchId: string;
  provider: string;
  model?: string;
  latencyMs: number;
  status: "SUCCESS" | "FAILED" | "TIMEOUT";
}

export function logAiUsage(entry: AiUsageEntry): void {
  console.log(JSON.stringify({ type: "ai_usage", ts: new Date().toISOString(), ...entry }));
}
