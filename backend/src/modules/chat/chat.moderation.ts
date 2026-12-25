const BLOCKED_TERMS = [
  "idiot",
  "stupid",
  "moron",
  "shut up",
  "loser",
  "trash",
  "hate you",
  "kill yourself",
  "bastard",
  "asshole",
];

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  providerFailed?: boolean;
}

export type AiModerationFn = (text: string) => Promise<ModerationResult>;

const MODERATION_TIMEOUT_MS = 2000;

let customAiModerator: AiModerationFn | null = null;

export function setAiModerator(fn: AiModerationFn | null): void {
  customAiModerator = fn;
}

function checkRuleBasedModeration(text: string): ModerationResult {
  const normalized = text.toLowerCase();

  for (const term of BLOCKED_TERMS) {
    if (normalized.includes(term)) {
      return {
        allowed: false,
        reason: "Message blocked for abusive or disrespectful language",
      };
    }
  }

  return { allowed: true };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Moderation provider timed out"));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

/**
 * Layered moderation:
 * 1. Rule-based filter (fast, deterministic).
 * 2. Optional AI moderation check with timeout.
 * 3. Safe fallback: if the AI provider times out or errors, do NOT blindly accept.
 */
export async function moderateMessage(text: string): Promise<ModerationResult> {
  const ruleResult = checkRuleBasedModeration(text);
  if (!ruleResult.allowed) {
    return ruleResult;
  }

  if (!customAiModerator) {
    return { allowed: true };
  }

  try {
    return await withTimeout(customAiModerator(text), MODERATION_TIMEOUT_MS);
  } catch {
    return {
      allowed: false,
      providerFailed: true,
      reason: "Moderation service is temporarily unavailable. Please try again.",
    };
  }
}
