// For a page without offline(), on a site whose labs are not kept for a time without a network or beside one that are: has the site's worker, worker.js, hold the pictures, films and other marked files that were fetched, so that the next visit need not
// fetch them. lasting.mjs puts this on its pages. Where a browser has no service worker, or a page is in a frame or opened from a file, nothing of this is there and nothing else changes.
if (globalThis.top === globalThis.self && "serviceWorker" in navigator && isSecureContext && location.protocol !== "file:") {
  const at = new URL(`${document.currentScript.dataset.up}sw.js`, location.href);
  const start = async () => {
    await navigator.serviceWorker.register(at, { updateViaCache: "none" });
    const its = await navigator.serviceWorker.ready;
    // What this page asked for before the worker was there, of which something may still be on its way. The worker takes each of those files out of the browser's own store.
    new PerformanceObserver((list) => {
      const seen = list.getEntries().filter(({ name, workerStart }) => !workerStart && /[?&][cv]=[0-9a-f]{10}\b/.test(name)).map(({ name }) => name);
      if (seen.length) its.active.postMessage({ seen }); // the one at work by then
    }).observe({ type: "resource", buffered: true });
  };
  const begin = () => setTimeout(() => start().catch(() => {}), 1500); // after the page itself
  if (document.readyState === "complete") begin();
  else addEventListener("load", begin);
}
