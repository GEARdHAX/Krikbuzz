// One JSON line per AI model call, plus in-memory counters for the admin page.
// Never includes prompts, responses, API keys or user text. Counters reset on restart.
export interface AiUsageEntry {
  feature: string;
  matchId: string;
  provider: string;
  model?: string;
  latencyMs: number;
  status: "SUCCESS" | "FAILED" | "TIMEOUT";
}

interface FeatureCounters {
  requests: number;
  success: number;
  failed: number;
  timeout: number;
  cacheHits: number;
  totalLatencyMs: number;
}

const counters = new Map<string, FeatureCounters>();

function countersFor(feature: string): FeatureCounters {
  let entry = counters.get(feature);
  if (!entry) {
    entry = { requests: 0, success: 0, failed: 0, timeout: 0, cacheHits: 0, totalLatencyMs: 0 };
    counters.set(feature, entry);
  }
  return entry;
}

export function logAiUsage(entry: AiUsageEntry): void {
  console.log(JSON.stringify({ type: "ai_usage", ts: new Date().toISOString(), ...entry }));
  const c = countersFor(entry.feature);
  c.requests += 1;
  c.totalLatencyMs += entry.latencyMs;
  if (entry.status === "SUCCESS") c.success += 1;
  else if (entry.status === "TIMEOUT") c.timeout += 1;
  else c.failed += 1;
}

export function recordAiCacheHit(feature: string): void {
  countersFor(feature).cacheHits += 1;
}

export interface AiUsageSnapshot {
  feature: string;
  requests: number;
  success: number;
  failed: number;
  timeout: number;
  cacheHits: number;
  avgLatencyMs: number | null;
}

export function getAiUsageSnapshot(): AiUsageSnapshot[] {
  return [...counters.entries()].map(([feature, c]) => ({
    feature,
    requests: c.requests,
    success: c.success,
    failed: c.failed,
    timeout: c.timeout,
    cacheHits: c.cacheHits,
    avgLatencyMs: c.requests > 0 ? Math.round(c.totalLatencyMs / c.requests) : null,
  }));
}
