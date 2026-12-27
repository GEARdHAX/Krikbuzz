export interface InningsSummary {
  matchId: string;
  innings: number;
  totalRuns: number;
  wickets: number;
  overs: string;
  runRate: number;
  highlights: [string, string, string];
  generatedAt: string;
}

interface InningsSummaryCardProps {
  summaries: InningsSummary[];
}

// Shows the three highlights for each finished innings, newest first.
export function InningsSummaryCard({ summaries }: InningsSummaryCardProps) {
  if (summaries.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="innings-summary-heading" className="space-y-3">
      <h2 id="innings-summary-heading" className="text-sm font-medium text-muted-text">
        Innings summary
      </h2>
      {summaries.map((summary) => (
        <article key={summary.innings} className="space-y-2 rounded-lg border border-line bg-card p-4">
          <h3 className="font-semibold text-ink">
            Innings {summary.innings}: {summary.totalRuns}/{summary.wickets} in {summary.overs} overs
          </h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink">
            {summary.highlights.map((highlight, index) => (
              <li key={index}>{highlight}</li>
            ))}
          </ol>
          <p className="text-xs text-muted-text">AI-written from the innings statistics.</p>
        </article>
      ))}
    </section>
  );
}
