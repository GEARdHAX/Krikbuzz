import { prisma } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import { calculateRunRate, formatOvers } from "../matches/scoreboard.js";

export type QuestionIntent =
  | "TOP_SCORER"
  | "PLAYER_RUNS"
  | "MOST_WICKETS"
  | "RUN_RATE"
  | "LAST_OVER"
  | "CURRENT_SCORE"
  | "WICKETS_FALLEN"
  | "OVERS_COMPLETED"
  | "INCOMPLETE"
  | "UNSUPPORTED";

export interface AskMatchResult {
  intent: QuestionIntent;
  answer: string;
  grounded: boolean;
}

const INCOMPLETE_MESSAGE =
  "Please complete your question. You can ask me about the score, players, wickets or match statistics.";

const REFUSAL_MESSAGE =
  "I can only answer questions grounded in the stored match data (such as top scorer, player runs, wickets, run rate, score, or last over runs).";

// Lower-case, drop punctuation, so "What's the score?" and "whats the score" match the same rules.
function normalizeText(question: string): string {
  return question.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function classifyQuestion(question: string): QuestionIntent {
  const text = normalizeText(question);
  const wordCount = text === "" ? 0 : text.split(" ").length;

  if (text.includes("top scorer") || text.includes("highest scorer") || text.includes("most runs")) {
    return "TOP_SCORER";
  }

  if (text.includes("most wickets") || text.includes("top wicket") || text.includes("highest wicket")) {
    return "MOST_WICKETS";
  }

  if (text.includes("run rate") || text.includes("scoring rate")) {
    return "RUN_RATE";
  }

  if (text.includes("last over")) {
    return "LAST_OVER";
  }

  if (text.includes("how many runs") && (text.includes("scored") || text.includes("has"))) {
    return "PLAYER_RUNS";
  }

  if (/\bscore\b|\bscoreboard\b/.test(text)) {
    return "CURRENT_SCORE";
  }

  // "taken" means a bowler's wickets, which this engine cannot answer yet.
  if (/\bwickets?\b/.test(text) && /\b(how many|fallen|lost|down)\b/.test(text) && !text.includes("taken")) {
    return "WICKETS_FALLEN";
  }

  if (/\bovers?\b/.test(text) && /\b(how many|completed|done|bowled)\b/.test(text)) {
    return "OVERS_COMPLETED";
  }

  // Three words or fewer with no topic ("What is the", "Who is", "Tell me") is a fragment, not a question.
  return wordCount <= 3 ? "INCOMPLETE" : "UNSUPPORTED";
}

function findMentionedPlayer(question: string, playerNames: string[]): string | null {
  const normalizedQuestion = question.toLowerCase();

  for (const name of playerNames) {
    const normalizedName = name.toLowerCase();
    const lastName = normalizedName.split(" ").pop() ?? normalizedName;
    if (
      normalizedQuestion.includes(normalizedName) ||
      (lastName.length >= 3 && normalizedQuestion.includes(lastName))
    ) {
      return name;
    }
  }

  return null;
}

/**
 * Grounded Ask the Match engine.
 * All numerical answers are computed deterministically from stored database records
 * so an LLM can never invent or hallucinate statistics.
 */
export async function answerMatchQuestion(
  matchId: string,
  question: string
): Promise<AskMatchResult> {
  // Fragments are answered before any database read.
  const intent = classifyQuestion(question);
  if (intent === "INCOMPLETE") {
    return {
      intent,
      answer: INCOMPLETE_MESSAGE,
      grounded: false,
    };
  }

  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) {
    throw new AppError("Match not found", 404);
  }

  if (intent === "UNSUPPORTED") {
    return {
      intent,
      answer: REFUSAL_MESSAGE,
      grounded: false,
    };
  }

  const balls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: "asc" },
  });

  if (balls.length === 0) {
    return {
      intent,
      answer: "No deliveries have been recorded for this match yet.",
      grounded: true,
    };
  }

  if (intent === "CURRENT_SCORE") {
    const overs = formatOvers(match.legalBalls);
    return {
      intent,
      answer: `${match.battingTeam} is ${match.totalRuns}/${match.wickets} in ${overs} overs.`,
      grounded: true,
    };
  }

  if (intent === "WICKETS_FALLEN") {
    const wicketWord = match.wickets === 1 ? "wicket" : "wickets";
    return {
      intent,
      answer: `${match.battingTeam} have lost ${match.wickets} ${wicketWord}.`,
      grounded: true,
    };
  }

  if (intent === "OVERS_COMPLETED") {
    return {
      intent,
      answer: `${formatOvers(match.legalBalls)} overs have been completed.`,
      grounded: true,
    };
  }

  if (intent === "RUN_RATE") {
    const runRate = calculateRunRate(match.totalRuns, match.legalBalls);
    return {
      intent,
      answer: `The current run rate is ${runRate} runs per over (${match.totalRuns} runs in ${formatOvers(match.legalBalls)} overs).`,
      grounded: true,
    };
  }

  if (intent === "TOP_SCORER" || intent === "PLAYER_RUNS") {
    const runsByBatter = new Map<string, number>();
    for (const ball of balls) {
      const current = runsByBatter.get(ball.batter) ?? 0;
      runsByBatter.set(ball.batter, current + ball.batterRuns);
    }

    if (intent === "TOP_SCORER") {
      let topBatter = "";
      let topRuns = -1;
      for (const [batter, runs] of runsByBatter.entries()) {
        if (runs > topRuns) {
          topBatter = batter;
          topRuns = runs;
        }
      }
      return {
        intent,
        answer: `${topBatter} is the top scorer with ${topRuns} runs.`,
        grounded: true,
      };
    }

    const playerName = findMentionedPlayer(question, Array.from(runsByBatter.keys()));
    if (!playerName) {
      return {
        intent: "UNSUPPORTED",
        answer: "I could not find that player in the stored match data.",
        grounded: false,
      };
    }

    const runs = runsByBatter.get(playerName) ?? 0;
    return {
      intent,
      answer: `${playerName} has scored ${runs} runs.`,
      grounded: true,
    };
  }

  if (intent === "MOST_WICKETS") {
    const wicketsByBowler = new Map<string, number>();
    for (const ball of balls) {
      if (!ball.isWicket) {
        continue;
      }
      const current = wicketsByBowler.get(ball.bowler) ?? 0;
      wicketsByBowler.set(ball.bowler, current + 1);
    }

    if (wicketsByBowler.size === 0) {
      return {
        intent,
        answer: "No wickets have fallen in this match yet.",
        grounded: true,
      };
    }

    let topBowler = "";
    let topWickets = -1;
    for (const [bowler, wickets] of wicketsByBowler.entries()) {
      if (wickets > topWickets) {
        topBowler = bowler;
        topWickets = wickets;
      }
    }

    const wicketWord = topWickets === 1 ? "wicket" : "wickets";
    return {
      intent,
      answer: `${topBowler} has taken the most wickets with ${topWickets} ${wicketWord}.`,
      grounded: true,
    };
  }

  // LAST_OVER
  const lastBall = balls[balls.length - 1];
  const lastOverNumber = lastBall.over;
  const lastOverBalls = balls.filter(
    (ball) => ball.innings === lastBall.innings && ball.over === lastOverNumber
  );
  let lastOverRuns = 0;
  for (const ball of lastOverBalls) {
    lastOverRuns += ball.batterRuns + ball.extras;
  }

  return {
    intent,
    answer: `${lastOverRuns} runs were scored in over ${lastOverNumber + 1}.`,
    grounded: true,
  };
}
