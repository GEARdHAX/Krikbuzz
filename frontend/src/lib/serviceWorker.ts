// Registers the offline and push service worker (public/sw.js) once the page has loaded.
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("Service worker could not be registered:", error);
    });
  });
}
