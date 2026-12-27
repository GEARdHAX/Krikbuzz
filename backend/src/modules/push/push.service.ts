import webpush, { type PushSubscription } from "web-push";

// Browser push subscriptions, grouped by match id.
// shortcut: kept in memory, so subscriptions are lost on restart and only one server sees them,
// upgrade: store them in the database (and use Redis if there is more than one server).
const subscriptionsByMatch = new Map<string, PushSubscription[]>();

const publicKey = process.env.VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const contactEmail = process.env.VAPID_SUBJECT ?? "mailto:admin@example.com";

// Push only works when both VAPID keys are set. Without them the feature is switched off.
const pushIsConfigured = Boolean(publicKey && privateKey);
if (pushIsConfigured) {
  webpush.setVapidDetails(contactEmail, publicKey!, privateKey!);
}

export function getPublicKey(): string | null {
  return pushIsConfigured ? publicKey! : null;
}

export function addSubscription(matchId: string, subscription: PushSubscription): void {
  const existing = subscriptionsByMatch.get(matchId) ?? [];
  // A browser can subscribe again after a reload, so skip endpoints we already have.
  const alreadySaved = existing.some((item) => item.endpoint === subscription.endpoint);
  if (!alreadySaved) {
    existing.push(subscription);
  }
  subscriptionsByMatch.set(matchId, existing);
}

export function removeSubscription(matchId: string, endpoint: string): void {
  const existing = subscriptionsByMatch.get(matchId) ?? [];
  const remaining = existing.filter((item) => item.endpoint !== endpoint);
  subscriptionsByMatch.set(matchId, remaining);
}

// Sends one wicket alert to every subscriber of the match.
// Never throws: a failed push must not stop the live match.
export async function sendWicketAlert(matchId: string, wicketText: string): Promise<void> {
  if (!pushIsConfigured) {
    return;
  }

  const subscribers = subscriptionsByMatch.get(matchId) ?? [];
  const payload = JSON.stringify({ title: "Wicket!", body: wicketText, matchId });

  for (const subscription of subscribers) {
    try {
      await webpush.sendNotification(subscription, payload);
    } catch (error) {
      // 404 or 410 means the browser has unsubscribed, so forget that subscription.
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        removeSubscription(matchId, subscription.endpoint);
      } else {
        console.error("Push notification failed:", error);
      }
    }
  }
}
