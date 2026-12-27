import type { Ball } from "../../types";
import { EmptyState } from "../state/EmptyState";

interface CommentaryListProps {
  balls: Ball[];
}

export function CommentaryList({ balls }: CommentaryListProps) {
  if (balls.length === 0) {
    return (
      <EmptyState
        compact
        illustration="no-commentary"
        title="No commentary yet"
        description="Commentary will appear as balls are bowled."
      />
    );
  }

  return (
    <section className="divide-y divide-line rounded-lg border border-line bg-card">
      {[...balls].reverse().map((ball) => {
        const isBoundary = ball.batterRuns === 4 || ball.batterRuns === 6;
        const badgeLabel = ball.isWicket
          ? "W"
          : ball.extraType === "WIDE"
          ? "Wd"
          : ball.extraType === "NO_BALL"
          ? "Nb"
          : String(ball.batterRuns + ball.extras);

        const badgeClass = ball.isWicket
          ? "bg-red-50 text-red-700 border-red-200"
          : isBoundary
          ? "bg-primary text-canvas border-primary"
          : "bg-canvas text-neutral-700 border-line";

        return (
          <div key={ball.seq} className="flex items-start gap-3 p-3 text-sm">
            <span className="w-9 shrink-0 pt-0.5 tabular-nums text-xs font-semibold text-neutral-600">
              {ball.over}.{ball.ballInOver}
            </span>
            <span
              className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border px-1.5 tabular-nums text-[11px] font-semibold ${badgeClass}`}
            >
              {badgeLabel}
            </span>
            <p className="min-w-0 flex-1 text-ink">
              {ball.commentary ?? `${ball.batterRuns + ball.extras} run(s)`}
            </p>
          </div>
        );
      })}
    </section>
  );
}
