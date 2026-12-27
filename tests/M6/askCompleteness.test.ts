import { describe, it, expect } from "vitest";
import { isCompleteQuestion } from "../../frontend/src/lib/askQuestion.js";

describe("Ask — submit gate", () => {
  it.each(["What", "What is", "Who is", "How many", "Tell me", "What is the", "What is Greek", ""])(
    "keeps Submit disabled for fragment %j",
    (question) => {
      expect(isCompleteQuestion(question)).toBe(false);
    }
  );

  it.each([
    "What is the score?",
    "Current scoreboard?",
    "Who is the top scorer?",
    "How many wickets have fallen?",
    "Summarize the last over",
    "What is Greek Buzz",
  ])("enables Submit for %j", (question) => {
    expect(isCompleteQuestion(question)).toBe(true);
  });
});
