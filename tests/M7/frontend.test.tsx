// M7 — Frontend product checks.
// These run the real React app in jsdom. API calls and WebSocket are replaced
// with fakes so the tests do not need the backend running.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "../../frontend/src/App";
import { apiRequest } from "../../frontend/src/lib/api";
import { useAuthStore } from "../../frontend/src/stores/authStore";
import type { Ball, MatchSummary } from "../../frontend/src/types";
// The backend's own validation rules, so the test fails if the UI drifts from the API contract.
import { submitPredictionSchema } from "../../backend/src/modules/predictions/predictions.schema";

vi.mock("../../frontend/src/lib/api", () => {
  return {
    apiRequest: vi.fn(),
    ApiError: class ApiError extends Error {},
  };
});

const mockedApiRequest = vi.mocked(apiRequest);

// Minimal WebSocket stand-in: the test pushes ball messages through `onmessage`.
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeSocket.instances.push(this);
    setTimeout(() => this.onopen?.(), 0);
  }

  close() {
    this.onclose?.();
  }
}

const demoMatch: MatchSummary = {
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

function makeBall(seq: number, overrides: Partial<Ball> = {}): Ball {
  return {
    id: `ball-${seq}`,
    matchId: "demo",
    seq,
    innings: 1,
    over: 1,
    ballInOver: 1,
    batter: "Rohit Sharma",
    bowler: "Pat Cummins",
    batterRuns: 4,
    extras: 0,
    extraType: "NONE",
    isLegal: true,
    isWicket: false,
    wicketType: null,
    commentary: "Crisp drive for four.",
    ...overrides,
  };
}

// Answers API calls by path so each test only sets up the endpoints it needs.
function mockApi(routes: Record<string, unknown>) {
  mockedApiRequest.mockImplementation(async (path: string) => {
    if (path in routes) {
      return routes[path] as never;
    }
    throw new Error(`Unexpected request in test: ${path}`);
  });
}

function renderAt(path: string) {
  window.history.pushState({}, "", path);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  mockedApiRequest.mockReset();
  useAuthStore.setState({ token: null, user: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// The score digits are animated by CountUp, so match on the whole scoreboard text.
// That text also contains CountUp's hidden copy, so this checks that the score appears, not that it is unique.
async function expectScore(score: string) {
  await waitFor(() => {
    expect(screen.getByLabelText("Scoreboard").textContent).toContain(score);
  });
}

describe("M7 — app shell", () => {
  it("renders the main app with navigation", async () => {
    mockApi({ "/api/matches": { matches: [demoMatch] } });
    renderAt("/");

    expect(await screen.findByText("Krikbuzz Live")).toBeTruthy();
    // Bottom navigation is the mobile primary nav.
    const mobileNav = screen.getByLabelText("Mobile navigation");
    expect(within(mobileNav).getByText("Matches")).toBeTruthy();
    expect(within(mobileNav).getByText("Leaderboard")).toBeTruthy();
    expect(within(mobileNav).getByText("Profile")).toBeTruthy();
  });

  it("lists live matches from the API", async () => {
    mockApi({ "/api/matches": { matches: [demoMatch] } });
    renderAt("/");

    expect(await screen.findByText("IND")).toBeTruthy();
    expect(screen.getByText("AUS")).toBeTruthy();
    expect(screen.getByText("42/1")).toBeTruthy();
  });
});

describe("M7 — match centre", () => {
  it("loads the match and its score", async () => {
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [makeBall(12)] },
    });
    renderAt("/matches/demo");

    await expectScore("42/1");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("heading", { name: "Scorecard" })).toBeTruthy();
  });

  it("shows an error state when the match cannot be loaded", async () => {
    mockedApiRequest.mockRejectedValue(new Error("Match not found"));
    renderAt("/matches/missing");

    expect(await screen.findByText("Match could not be loaded")).toBeTruthy();
    // A network-style failure (not an ApiError) shows the 503 artwork.
    expect(document.querySelector('img[src="/assets/illustrations/error-503.png"]')).toBeTruthy();
  });

  it("applies a live ball from the WebSocket to the score", async () => {
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [makeBall(12)] },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    const socket = FakeSocket.instances[0];
    await act(async () => {
      socket.onmessage?.({
        data: JSON.stringify({
          type: "ball",
          seq: 13,
          ball: makeBall(13, { batterRuns: 6, totalRuns: 48, wickets: 1, overs: "2.1" }),
        }),
      });
    });

    await expectScore("48/1");
  });
});

describe("M7 — predictions", () => {
  it("sends the next unstarted over number and bucket from the UI", async () => {
    useAuthStore.setState({
      token: "token",
      user: { id: "u1", email: "fan@example.com", name: "Fan", role: "FAN" },
    });
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
      "/api/matches/demo/predictions": { prediction: {} },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Predict" }));
    fireEvent.click(screen.getByRole("button", { name: "6-10" }));

    await waitFor(() => {
      expect(mockedApiRequest).toHaveBeenCalledWith(
        "/api/matches/demo/predictions",
        expect.objectContaining({ method: "POST" })
      );
    });

    // legalBalls is 12, so overs 0 and 1 are done. The next unstarted over is index 2.
    const predictionCall = mockedApiRequest.mock.calls.find(
      (call) => call[0] === "/api/matches/demo/predictions"
    );
    const sentBody = JSON.parse(String((predictionCall?.[1] as RequestInit).body));
    expect(sentBody).toEqual({ innings: 1, over: 2, bucket: "6-10" });
    // The request body must pass the backend's prediction schema.
    expect(submitPredictionSchema.safeParse(sentBody).success).toBe(true);
  });

  it("asks fans to sign in before predicting", async () => {
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Predict" }));

    expect(screen.getByRole("button", { name: "6-10" }).hasAttribute("disabled")).toBe(true);
    // The header also has a "Sign in" link, so look for the one inside the predictions panel.
    const predictionPanel = screen.getByRole("heading", { name: /prediction/i }).closest("section");
    expect(within(predictionPanel as HTMLElement).getByText("Sign in")).toBeTruthy();
  });
});

describe("M7 — fan chat", () => {
  it("sends a chat message from the UI", async () => {
    useAuthStore.setState({
      token: "token",
      user: { id: "u1", email: "fan@example.com", name: "Fan", role: "FAN" },
    });
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
      "/api/matches/demo/chat": { messages: [] },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    const input = await screen.findByLabelText("Chat message");
    fireEvent.change(input, { target: { value: "What a shot!" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    await waitFor(() => {
      expect(mockedApiRequest).toHaveBeenCalledWith(
        "/api/matches/demo/chat",
        expect.objectContaining({ method: "POST" })
      );
    });
  });
});

describe("M7 — Ask the Match", () => {
  it("shows the grounded answer returned by the API", async () => {
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
      "/api/matches/demo/ask": { answer: "Rohit Sharma has the most runs." },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    fireEvent.click(await screen.findByRole("button", { name: "Who is the top scorer?" }));

    expect(await screen.findByText("Rohit Sharma has the most runs.")).toBeTruthy();
  });

  it("labels the question input for screen readers", async () => {
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByLabelText("Question for the match")).toBeTruthy();
  });
});

describe("M7 — leaderboard", () => {
  it("renders ranked entries", async () => {
    mockApi({
      "/api/matches/demo/leaderboard": {
        leaderboard: [{ rank: 1, userId: "u1", name: "Asha", points: 13 }],
      },
    });
    renderAt("/leaderboard");

    await screen.findAllByText("Asha");
    // Points count up with CountUp, so check the row text instead of one exact text node.
    // The row is the element that holds the name and the points.
    const leaderRow = screen.getAllByText("Asha").at(-1)?.closest(".justify-between") ?? null;
    expect(leaderRow?.textContent).toContain("pts");
    expect(leaderRow?.textContent).toContain("13");
  });
});

const signedInUser = { id: "u1", email: "fan@example.com", name: "Fan", role: "FAN" as const };

describe("M7 — live chat and validation", () => {
  it("shows a chat message pushed over the WebSocket", async () => {
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
      "/api/matches/demo/chat": { messages: [] },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    await screen.findByText("No messages yet. Say hello!");

    await act(async () => {
      FakeSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "chat",
          matchId: "demo",
          message: {
            id: "m1",
            matchId: "demo",
            userId: "u2",
            userName: "Ravi",
            text: "Huge six!",
            createdAt: new Date().toISOString(),
          },
        }),
      });
    });

    expect(await screen.findByText("Huge six!")).toBeTruthy();
  });

  it("blocks an empty chat message before sending", async () => {
    useAuthStore.setState({ token: "token", user: signedInUser });
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
      "/api/matches/demo/chat": { messages: [] },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    const input = await screen.findByLabelText("Chat message");
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(await screen.findByText("Write a message first")).toBeTruthy();
    const sentChat = mockedApiRequest.mock.calls.some(
      (call) => (call[1] as RequestInit | undefined)?.method === "POST"
    );
    expect(sentChat).toBe(false);
  });

  it("shows the server's moderation message as a toast", async () => {
    useAuthStore.setState({ token: "token", user: signedInUser });
    mockedApiRequest.mockImplementation(async (path: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        throw new Error("Message blocked by moderation");
      }
      if (path === "/api/matches/demo") return { match: demoMatch } as never;
      if (path === "/api/matches/demo/balls?since=0") return { balls: [] } as never;
      return { messages: [] } as never;
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    const input = await screen.findByLabelText("Chat message");
    fireEvent.change(input, { target: { value: "rude words" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(await screen.findByText("Message blocked by moderation")).toBeTruthy();
  });

  it("confirms a saved prediction with a toast", async () => {
    useAuthStore.setState({ token: "token", user: signedInUser });
    mockApi({
      "/api/matches/demo": { match: demoMatch },
      "/api/matches/demo/balls?since=0": { balls: [] },
      "/api/matches/demo/predictions": { prediction: {} },
    });
    renderAt("/matches/demo");
    await expectScore("42/1");

    fireEvent.click(screen.getByRole("button", { name: "Predict" }));
    fireEvent.click(screen.getByRole("button", { name: "6-10" }));

    expect(await screen.findByText("Prediction saved: 6-10 runs in over 3")).toBeTruthy();
  });

  it("rejects an invalid email on the sign-in form", async () => {
    renderAt("/profile");

    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Enter a valid email address")).toBeTruthy();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
  });

  it("enforces the backend name rule on sign-up", async () => {
    renderAt("/profile");

    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "A" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fan@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Name must be at least 2 characters")).toBeTruthy();
  });
});
