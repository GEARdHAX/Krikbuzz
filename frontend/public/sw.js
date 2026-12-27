// Service worker: makes the scorecard work offline and shows wicket alerts.
// Plain JavaScript on purpose, so it is easy to read and needs no build step.

const CACHE_NAME = "krikbuzz-v1";

self.addEventListener("install", () => {
  // Start using this worker straight away instead of waiting for old tabs to close.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Only GET requests are cached. Saving a POST would replay old writes.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }
  event.respondWith(answerWithNetworkOrCache(event.request));
});

// Try the network first, so people online always see fresh data.
// If the network fails, use the last saved copy.
async function answerWithNetworkOrCache(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const savedCopy = await cache.match(request);
    if (savedCopy) {
      return savedCopy;
    }

    // A page the user has never opened is still the app itself.
    // Serve the saved app shell, and the app reads the URL to show the right page.
    if (request.mode === "navigate") {
      const appShell = await cache.match("/");
      if (appShell) {
        return appShell;
      }
    }

    return new Response("You are offline, and this has not been saved yet.", { status: 503 });
  }
}

// Wicket alerts arrive as push messages from the server.
self.addEventListener("push", (event) => {
  const message = event.data ? event.data.json() : {};
  const title = message.title || "Krikbuzz Live";

  event.waitUntil(
    self.registration.showNotification(title, {
      body: message.body || "",
      icon: "/logo.png",
      data: { matchId: message.matchId },
    })
  );
});

// Tapping an alert opens that match.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const matchId = event.notification.data ? event.notification.data.matchId : null;
  const pageUrl = matchId ? `/matches/${matchId}` : "/";
  event.waitUntil(self.clients.openWindow(pageUrl));
});
