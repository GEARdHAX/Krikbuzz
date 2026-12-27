// Mirrors the backend fragment rule in backend/src/modules/ai/ai.ask.ts (classifyQuestion).
// shortcut: keyword list duplicated from the backend, keep both in step when topics change.
const TOPIC_WORDS = new Set([
  "score", "scoreboard", "scorer", "wicket", "wickets", "over", "overs",
  "run", "runs", "rate", "top", "most", "highest", "last",
]);

export function isCompleteQuestion(question: string): boolean {
  const words = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 4) return true;
  return words.some((word) => TOPIC_WORDS.has(word));
}
