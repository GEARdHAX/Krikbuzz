import { useMemo } from "react";
import { computeMatchStats } from "../../lib/matchStats";
import type { Ball } from "../../types";

interface MatchStatsProps {
  balls: Ball[];
}

// Headline numbers for the summary tab. Only the numbers change; the layout does not.
export function MatchStats({ balls }: MatchStatsProps) {
  const stats = useMemo(() => computeMatchStats(balls), [balls]);

  const items = [
    { label: "Fours", value: stats.fours },
    { label: "Sixes", value: stats.sixes },
    { label: "Dot balls", value: stats.dotBalls },
    { label: "Extras", value: stats.extras },
    { label: "Wickets", value: stats.wickets },
  ];

  return (
    <section aria-label="Match statistics" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border border-line bg-card p-3">
          <p className="text-xs text-muted-text">{item.label}</p>
          <p className="tabular-nums text-xl font-semibold text-ink">{item.value}</p>
        </div>
      ))}
    </section>
  );
}
