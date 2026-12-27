import { Skeleton } from "../ui/skeleton";
import { Alert } from "../ui/alert";
import { Progress } from "../ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "../ui/sheet";
import { WinProbabilityChart } from "./WinProbabilityChart";

export interface WinProbabilityHistoryPoint {
  seq: number;
  overs: string;
  battingPercent: number;
}

// The server sends either an estimate or a reason why it cannot give one.
export type WinProbability =
  | {
      available: true;
      simulated: true;
      matchId: string;
      seq: number;
      innings: number;
      battingTeam: string;
      bowlingTeam: string;
      battingPercent: number;
      bowlingPercent: number;
      score: string;
      overs: string;
      target: number;
      history: WinProbabilityHistoryPoint[];
    }
  | {
      available: false;
      simulated: true;
      matchId: string;
      reason: string;
    };

interface WinProbabilityCardProps {
  estimate: WinProbability | undefined;
  isLoading: boolean;
  isError: boolean;
}

export function WinProbabilityCard({ estimate, isLoading, isError }: WinProbabilityCardProps) {
  if (isLoading) {
    return <Skeleton className="h-40" />;
  }

  if (isError) {
    return <Alert>Win probability could not be loaded right now.</Alert>;
  }

  if (!estimate || !estimate.available) {
    return (
      <section aria-label="Win probability" className="rounded-lg border border-line bg-card p-4">
        <h2 className="text-sm font-semibold text-ink">Live win probability</h2>
        <p className="mt-2 text-sm text-muted-text">
          {estimate?.reason ?? "No estimate yet for this match."}
        </p>
      </section>
    );
  }

  return <AvailableEstimate estimate={estimate} />;
}

// Split out so the unavailable and loading paths above stay short.
function AvailableEstimate({ estimate }: { estimate: Extract<WinProbability, { available: true }> }) {
  const battingPercents = estimate.history.map((point) => point.battingPercent);
  const battingPercent = estimate.battingPercent;
  const bowlingPercent = estimate.bowlingPercent;

  return (
    <section aria-label="Win probability" className="space-y-4 rounded-lg border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Live win probability</h2>
        <Sheet>
          <SheetTrigger asChild>
            <button type="button" className="rounded bg-muted px-2 py-0.5 text-xs text-ink underline-offset-2 hover:underline">
              Simulated estimate
            </button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>About this estimate</SheetTitle>
              <SheetDescription>
                These percentages come from a model trained on historical T20 matches (Cricsheet data). They estimate
                each side's chance from the state of play at this moment.
              </SheetDescription>
            </SheetHeader>
            <ul className="list-disc space-y-2 pl-5 text-sm text-ink">
              <li>The demo simulator can create situations that real matches rarely reach, so treat its numbers as illustrations.</li>
              <li>The model does not use players, venue, toss or weather.</li>
              <li>It does not handle rain-shortened matches (DLS) or super overs.</li>
            </ul>
          </SheetContent>
        </Sheet>
      </div>

      <div className="flex justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-text">{estimate.battingTeam}</p>
          <span className="tabular-nums text-3xl font-semibold text-primary">{battingPercent.toFixed(1)}</span>
          <span className="text-lg font-semibold text-primary">%</span>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-text">{estimate.bowlingTeam}</p>
          <p className="tabular-nums text-3xl font-semibold text-ink">{bowlingPercent.toFixed(1)}%</p>
        </div>
      </div>

      <Progress
        value={battingPercent}
        className="h-2.5"
        aria-label={`${estimate.battingTeam} ${battingPercent.toFixed(1)} percent, ${estimate.bowlingTeam} ${bowlingPercent.toFixed(1)} percent`}
      />

      {battingPercents.length > 1 ? (
        <WinProbabilityChart
          battingPercents={battingPercents}
          battingTeam={estimate.battingTeam}
          bowlingTeam={estimate.bowlingTeam}
        />
      ) : (
        <p className="text-xs text-muted-text">The history graph appears after a few deliveries.</p>
      )}

      <p className="text-xs leading-relaxed text-muted-text">
        {estimate.battingTeam} {estimate.score} after {estimate.overs} overs
        {estimate.innings === 2 && estimate.target > 0 ? `, chasing ${estimate.target}` : ""}. Estimates come from a
        model trained on historical T20 data. They are not predictions of the result, and the demo simulator produces
        situations that real matches rarely reach.
      </p>
    </section>
  );
}
