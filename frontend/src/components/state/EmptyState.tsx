import type { ReactNode } from "react";
import { ApiError } from "../../lib/api";

export type IllustrationName =
  | "error-401"
  | "error-403"
  | "error-404"
  | "error-408"
  | "error-409"
  | "error-422"
  | "error-429"
  | "error-500"
  | "error-503"
  | "empty-leaderboard"
  | "loading"
  | "no-commentary"
  | "no-live-matches"
  | "no-search-results"
  | "offline"
  | "prediction-unavailable";

interface EmptyStateProps {
  illustration: IllustrationName;
  title: string;
  description?: string;
  children?: ReactNode;
  // Compact puts the artwork beside the text, for banners inside a page.
  compact?: boolean;
}

// The artwork is decorative: the title and description carry the meaning, so alt is empty.
export function EmptyState({ illustration, title, description, children, compact = false }: EmptyStateProps) {
  return (
    <section
      className={
        compact
          ? "flex items-center gap-4 rounded-lg border border-line bg-card p-4 text-left"
          : "flex flex-col items-center gap-3 rounded-lg border border-line bg-card p-6 text-center"
      }
    >
      <img
        src={`/assets/illustrations/${illustration}.png`}
        alt=""
        loading="lazy"
        decoding="async"
        className={compact ? "h-16 w-auto shrink-0 sm:h-20" : "h-auto w-full max-w-[200px]"}
      />
      <div className="min-w-0 space-y-1">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {description && <p className="text-sm text-muted-text">{description}</p>}
        {children}
      </div>
    </section>
  );
}

// Picks the artwork for a failed request, from its HTTP status. Network failures show as 503.
export function illustrationForError(error: unknown): IllustrationName {
  if (!(error instanceof ApiError)) return "error-503";
  switch (error.status) {
    case 401:
      return "error-401";
    case 403:
      return "error-403";
    case 404:
      return "error-404";
    case 408:
      return "error-408";
    case 409:
      return "error-409";
    case 422:
      return "error-422";
    case 429:
      return "error-429";
    case 503:
      return "error-503";
    default:
      return "error-500";
  }
}
