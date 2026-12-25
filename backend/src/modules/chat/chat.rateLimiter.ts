const WINDOW_MS = 10_000;
const MAX_MESSAGES_PER_WINDOW = 5;

const messageTimestamps = new Map<string, number[]>();

export function checkChatRateLimit(
  matchId: string,
  userId: string,
  nowMs = Date.now()
): boolean {
  const key = `${matchId}:${userId}`;
  const cutoff = nowMs - WINDOW_MS;
  const recent = (messageTimestamps.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= MAX_MESSAGES_PER_WINDOW) {
    messageTimestamps.set(key, recent);
    return false;
  }

  recent.push(nowMs);
  messageTimestamps.set(key, recent);
  return true;
}

export function resetChatRateLimits(): void {
  messageTimestamps.clear();
}
