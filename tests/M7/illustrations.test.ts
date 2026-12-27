import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ApiError } from "../../frontend/src/lib/api";
import { illustrationForError, type IllustrationName } from "../../frontend/src/components/state/EmptyState";

const ILLUSTRATIONS: IllustrationName[] = [
  "error-401", "error-403", "error-404", "error-408", "error-409", "error-422", "error-429",
  "error-500", "error-503", "empty-leaderboard", "loading", "no-commentary", "no-live-matches",
  "no-search-results", "offline", "prediction-unavailable",
];

describe("Illustrations — HTTP error mapping", () => {
  it.each([
    [401, "error-401"],
    [403, "error-403"],
    [404, "error-404"],
    [408, "error-408"],
    [409, "error-409"],
    [422, "error-422"],
    [429, "error-429"],
    [500, "error-500"],
    [502, "error-500"],
    [503, "error-503"],
  ])("maps HTTP %i to %s", (status, expected) => {
    expect(illustrationForError(new ApiError("x", status))).toBe(expected);
  });

  it("shows the 503 artwork for network failures that are not ApiErrors", () => {
    expect(illustrationForError(new TypeError("Failed to fetch"))).toBe("error-503");
  });
});

describe("Illustrations — assets", () => {
  it.each(ILLUSTRATIONS)("ships %s.png in public/assets/illustrations", (name) => {
    expect(existsSync(resolve(__dirname, "../../frontend/public/assets/illustrations", `${name}.png`))).toBe(true);
  });
});
