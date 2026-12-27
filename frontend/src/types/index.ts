export type UserRole = "FAN" | "ADMIN";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  status: "LIVE" | "COMPLETED";
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  lastSeq: number;
  overs: string;
  runRate: number;
}

export interface Ball {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  batterRuns: number;
  extras: number;
  extraType: "NONE" | "WIDE" | "NO_BALL" | "BYE" | "LEG_BYE";
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  commentary: string | null;
  overs?: string;
  totalRuns?: number;
  wickets?: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export type PredictionBucket = "0-5" | "6-10" | "11+";
