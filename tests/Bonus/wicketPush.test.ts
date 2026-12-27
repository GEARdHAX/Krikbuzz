// Bonus — wicket push alerts. The web-push library is mocked, so no real messages are sent.

import { describe, it, expect, vi, beforeEach } from "vitest";

const sendNotification = vi.hoisted(() => vi.fn());

// The test sits outside backend/, so the mock points at the package file directly.
vi.mock("../../backend/node_modules/web-push/src/index.js", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification,
  },
}));

const subscriber = {
  endpoint: "https://push.example.com/abc",
  keys: { p256dh: "key-1", auth: "auth-1" },
};

describe("Bonus — wicket push alerts", () => {
  beforeEach(async () => {
    vi.resetModules();
    sendNotification.mockReset();
    vi.stubEnv("VAPID_PUBLIC_KEY", "public-test-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "private-test-key");
  });

  it("sends one alert to each subscriber of the match", async () => {
    const push = await import("../../backend/src/modules/push/push.service.js");
    sendNotification.mockResolvedValue({});

    push.addSubscription("demo", subscriber);
    await push.sendWicketAlert("demo", "Kohli caught off Starc");

    expect(sendNotification).toHaveBeenCalledTimes(1);
    const [, payload] = sendNotification.mock.calls[0];
    expect(JSON.parse(payload)).toMatchObject({ title: "Wicket!", body: "Kohli caught off Starc" });
  });

  it("does not send to subscribers of a different match", async () => {
    const push = await import("../../backend/src/modules/push/push.service.js");
    sendNotification.mockResolvedValue({});

    push.addSubscription("other-match", subscriber);
    await push.sendWicketAlert("demo", "Kohli caught off Starc");

    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("forgets a subscription the browser has revoked (410 Gone)", async () => {
    const push = await import("../../backend/src/modules/push/push.service.js");
    sendNotification.mockRejectedValueOnce({ statusCode: 410 });

    push.addSubscription("demo", subscriber);
    await push.sendWicketAlert("demo", "Kohli caught off Starc");
    await push.sendWicketAlert("demo", "Another wicket");

    // Only the first send is attempted, because the second finds no subscribers.
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("does not add the same browser twice", async () => {
    const push = await import("../../backend/src/modules/push/push.service.js");
    sendNotification.mockResolvedValue({});

    push.addSubscription("demo", subscriber);
    push.addSubscription("demo", subscriber);
    await push.sendWicketAlert("demo", "Kohli caught off Starc");

    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("does nothing when VAPID keys are missing", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const push = await import("../../backend/src/modules/push/push.service.js");

    expect(push.getPublicKey()).toBeNull();
    push.addSubscription("demo", subscriber);
    await push.sendWicketAlert("demo", "Kohli caught off Starc");

    expect(sendNotification).not.toHaveBeenCalled();
  });
});
