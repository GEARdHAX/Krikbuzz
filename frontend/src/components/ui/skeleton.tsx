import { cn } from "../../lib/utils";

// Loading placeholder. aria-hidden keeps it out of the accessibility tree; pages add their own loading label.
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-lg border border-line bg-white", className)}
    />
  );
}
