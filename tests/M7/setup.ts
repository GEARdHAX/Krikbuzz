// Browser APIs that jsdom does not provide. Motion (used by the React Bits animations)
// reads matchMedia when it loads, so tests need a stand-in.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// Observers used by the scroll-in and resize effects. Tests do not need real callbacks.
class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
if (typeof window !== "undefined") {
  if (typeof window.IntersectionObserver !== "function") {
    window.IntersectionObserver = ObserverStub as unknown as typeof IntersectionObserver;
  }
  if (typeof window.ResizeObserver !== "function") {
    window.ResizeObserver = ObserverStub as unknown as typeof ResizeObserver;
  }
}

// AnimatedList checks CSS.supports for a few visual features. jsdom has no CSS object.
if (typeof window !== "undefined" && typeof (window as unknown as { CSS?: unknown }).CSS === "undefined") {
  (window as unknown as { CSS: { supports: () => boolean } }).CSS = { supports: () => false };
}
