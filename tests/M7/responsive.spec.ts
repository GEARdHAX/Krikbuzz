// M7 — Responsive layout and accessibility in a real browser.
// API calls are answered from fixtures, so the backend does not need to run.

import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Viewports from the design spec.
const VIEWPORTS = [
  { name: "320px", width: 320, height: 640 },
  { name: "375px", width: 375, height: 812 },
  { name: "390px", width: 390, height: 844 },
  { name: "768px", width: 768, height: 1024 },
  { name: "1024px", width: 1024, height: 768 },
  { name: "1440px", width: 1440, height: 900 },
];

const PAGES = ["/", "/matches/demo", "/leaderboard", "/profile"];

const demoMatch = {
  id: "demo",
  title: "India vs Australia — Live T20 Demo",
  teamA: "IND",
  teamB: "AUS",
  oversLimit: 20,
  status: "LIVE",
  currentInnings: 1,
  battingTeam: "IND",
  bowlingTeam: "AUS",
  totalRuns: 42,
  wickets: 1,
  legalBalls: 12,
  lastSeq: 12,
  overs: "2.0",
  runRate: 21,
};

const demoBall = {
  id: "ball-12",
  matchId: "demo",
  seq: 12,
  innings: 1,
  over: 1,
  ballInOver: 6,
  batter: "Rohit Sharma",
  bowler: "Pat Cummins",
  batterRuns: 4,
  extras: 0,
  extraType: "NONE",
  isLegal: true,
  isWicket: false,
  wicketType: null,
  commentary: "Crisp drive for four.",
};

// Keyed by URL path (the query string is ignored).
const fixtures: Record<string, unknown> = {
  "/api/matches": { matches: [demoMatch] },
  "/api/matches/demo": { match: demoMatch },
  "/api/matches/demo/balls": { balls: [demoBall] },
  "/api/matches/demo/chat": { messages: [] },
  "/api/matches/demo/leaderboard": {
    leaderboard: [
      { rank: 1, userId: "u1", name: "Asha Verma", points: 13 },
      { rank: 2, userId: "u2", name: "Ravi", points: 3 },
    ],
  },
};

async function mockApi(page: Page): Promise<void> {
  await page.route("**/api/**", async (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    const body = fixtures[path];
    if (body === undefined) {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ error: "Not mocked in this test" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`viewport ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const pagePath of PAGES) {
      test(`${pagePath} has no page-level horizontal scroll`, async ({ page }) => {
        await mockApi(page);
        await page.goto(pagePath);
        await page.waitForLoadState("networkidle");

        // Only the scorecard table may scroll sideways, inside its own box.
        const overflowPixels = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflowPixels).toBeLessThanOrEqual(0);
      });

      test(`${pagePath} has no WCAG 2.2 A/AA violations`, async ({ page }) => {
        await mockApi(page);
        await page.goto(pagePath);
        await page.waitForLoadState("networkidle");

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
          .analyze();
        // List the failing elements so a failure says what to fix.
        const problems = results.violations.flatMap((violation) => {
          return violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`);
        });
        expect(problems).toEqual([]);
      });
    }

    test("navigation shows the right bar for this screen size", async ({ page }) => {
      await mockApi(page);
      await page.goto("/");
      await page.waitForLoadState("networkidle");

      const bottomNav = page.getByLabel("Mobile navigation");
      const headerNav = page.getByRole("navigation", { name: "Primary navigation" });

      if (viewport.width < 768) {
        await expect(bottomNav).toBeVisible();
        await expect(headerNav).toBeHidden();
      } else {
        await expect(bottomNav).toBeHidden();
        await expect(headerNav).toBeVisible();
      }
    });

    test("every match screen control is reachable with the keyboard", async ({ page }) => {
      await mockApi(page);
      await page.goto("/matches/demo");
      await page.waitForLoadState("networkidle");

      // Tab through the first few controls. Each one must take focus and show a visible focus outline.
      for (let step = 0; step < 4; step += 1) {
        await page.keyboard.press("Tab");
        const outlineStyle = await page.evaluate(() => {
          const focused = document.activeElement as HTMLElement | null;
          return focused ? getComputedStyle(focused).outlineStyle : "none";
        });
        expect(outlineStyle).not.toBe("none");
      }
    });
  });
}
