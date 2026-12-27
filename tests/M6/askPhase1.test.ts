import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../backend/src/config/db.js", () => ({
  prisma: {
    match: { findUnique: vi.fn() },
    ball: { findMany: vi.fn() },
  },
}));

import { prisma } from "../../backend/src/config/db.js";
import { answerMatchQuestion, classifyQuestion } from "../../backend/src/modules/ai/ai.ask.js";

const findUnique = vi.mocked(prisma.match.findUnique);
const findMany = vi.mocked(prisma.ball.findMany);

// AUS 29/2 after 15 legal balls (2.3 overs), with two batters and one wicket taker.
const match = {
  id: "demo",
  battingTeam: "AUS",
  totalRuns: 29,
  wickets: 2,
  legalBalls: 15,
};
const balls = [
  { seq: 1, innings: 1, over: 0, batter: "R. Sharma", bowler: "M. Starc", batterRuns: 4, extras: 0, isWicket: false },
  { seq: 2, innings: 1, over: 0, batter: "R. Sharma", bowler: "M. Starc", batterRuns: 1, extras: 0, isWicket: true },
  { seq: 3, innings: 1, over: 1, batter: "V. Kohli", bowler: "P. Cummins", batterRuns: 6, extras: 0, isWicket: false },
];

beforeEach(() => {
  findUnique.mockReset().mockResolvedValue(match as never);
  findMany.mockReset().mockResolvedValue(balls as never);
});

describe("Ask — question normalisation", () => {
  it.each([
    ["What is the score?", "CURRENT_SCORE"],
    ["What's the current score?", "CURRENT_SCORE"],
    ["Tell me the score.", "CURRENT_SCORE"],
    ["Current scoreboard?", "CURRENT_SCORE"],
    ["Who is the highest scorer?", "TOP_SCORER"],
    ["Who scored the most runs?", "TOP_SCORER"],
    ["How many wickets have fallen?", "WICKETS_FALLEN"],
    ["How many overs have been completed?", "OVERS_COMPLETED"],
    ["What is the current run rate?", "RUN_RATE"],
    ["Summarize the last over", "LAST_OVER"],
  ])("maps %j to %s", (question, intent) => {
    expect(classifyQuestion(question)).toBe(intent);
  });

  it("does not treat 'scorer' as 'score'", () => {
    expect(classifyQuestion("Who is the top scorer")).toBe("TOP_SCORER");
  });

  it("leaves a bowler's wickets to the unsupported path", () => {
    expect(classifyQuestion("How many wickets has Starc taken?")).toBe("UNSUPPORTED");
  });
});

describe("Ask — incomplete questions", () => {
  it.each(["What", "What is", "Who is", "How many", "Tell me", "What is the", "", "   "])(
    "does not query the database or any AI for %j",
    async (question) => {
      const result = await answerMatchQuestion("demo", question);

      expect(result.intent).toBe("INCOMPLETE");
      expect(result.answer).toBe(
        "Please complete your question. You can ask me about the score, players, wickets or match statistics."
      );
      expect(findUnique).not.toHaveBeenCalled();
      expect(findMany).not.toHaveBeenCalled();
    }
  );
});

describe("Ask — deterministic answers (no AI call)", () => {
  it("answers the current score from the match row", async () => {
    const result = await answerMatchQuestion("demo", "What is the score?");
    expect(result.answer).toBe("AUS is 29/2 in 2.3 overs.");
    expect(result.grounded).toBe(true);
  });

  it("answers wickets fallen", async () => {
    const result = await answerMatchQuestion("demo", "How many wickets have fallen?");
    expect(result.answer).toBe("AUS have lost 2 wickets.");
  });

  it("answers overs completed", async () => {
    const result = await answerMatchQuestion("demo", "How many overs have been completed?");
    expect(result.answer).toBe("2.3 overs have been completed.");
  });

  it("answers the top scorer from stored deliveries", async () => {
    const result = await answerMatchQuestion("demo", "Who is the highest scorer?");
    expect(result.answer).toBe("V. Kohli is the top scorer with 6 runs.");
  });

  it("refuses a question it cannot answer from stored data", async () => {
    const result = await answerMatchQuestion("demo", "Who will win the next World Cup?");
    expect(result.intent).toBe("UNSUPPORTED");
    expect(result.grounded).toBe(false);
  });
});
