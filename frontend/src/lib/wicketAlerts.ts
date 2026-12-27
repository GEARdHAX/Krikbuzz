// Wicket alerts: the browser subscribes to push messages and the server sends one per wicket.
import { apiRequest } from "./api";

// The browser needs the server's public key as raw bytes, not as text.
function base64ToBytes(base64Text: string): Uint8Array<ArrayBuffer> {
  // Pad the text to a multiple of 4 characters, then swap the URL-safe characters back.
  const padding = "=".repeat((4 - (base64Text.length % 4)) % 4);
  const standard = (base64Text + padding).replace(/-/g, "+").replace(/_/g, "/");
  const decoded = window.atob(standard);

  const bytes = new Uint8Array(new ArrayBuffer(decoded.length));
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
}

export function wicketAlertsSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.ready;
}

async function getCurrentSubscription(): Promise<PushSubscription | null> {
  const registration = await getServiceWorkerRegistration();
  return registration.pushManager.getSubscription();
}

async function saveSubscriptionOnServer(matchId: string, subscription: PushSubscription): Promise<void> {
  await apiRequest("/api/push/subscribe", {
    method: "POST",
    body: JSON.stringify({ matchId, subscription: subscription.toJSON() }),
  });
}

// Returns true when this browser already has alerts on for the match.
// The server forgets subscriptions when it restarts, so the subscription is saved again here.
export async function restoreWicketAlerts(matchId: string): Promise<boolean> {
  const subscription = await getCurrentSubscription();
  if (!subscription) {
    return false;
  }
  await saveSubscriptionOnServer(matchId, subscription);
  return true;
}

// Asks for permission, subscribes this browser, and tells the server.
export async function turnOnWicketAlerts(matchId: string): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications are blocked. Allow them in your browser settings.");
  }

  const { publicKey } = await apiRequest<{ publicKey: string }>("/api/push/public-key");
  const registration = await getServiceWorkerRegistration();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64ToBytes(publicKey),
  });

  await saveSubscriptionOnServer(matchId, subscription);
}

// Removes the server's copy first, then this browser's subscription.
export async function turnOffWicketAlerts(matchId: string): Promise<void> {
  const subscription = await getCurrentSubscription();
  if (!subscription) {
    return;
  }

  await apiRequest("/api/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ matchId, endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}
