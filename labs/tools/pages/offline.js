// Keeps this page for a time without a network, once it has loaded, and on a front page all labs where somebody asks for that. worker.js does the work. Where a
// browser has no service worker, or a page is in a frame or opened from a file, nothing of this is there and nothing else changes.
// The worker also holds the files that this page came with, so that the next visit need not fetch them, as holds.js asks for on a site whose labs are not kept.
{
  const up = document.currentScript.dataset.up;
  const button = document.querySelector(".kits .keep"), told = document.querySelector(".kits .kept");
  const pageOf = (card) => card.querySelector("a")?.href.replace(/[?#].*$/, "");
  // The scenes for a headset are not kept, which worker.js sees to, and neither is a lab whose card says data-online, and its page <meta name="offline" content="none">, because it
  // fetches too much as it runs.
  const all = [...document.querySelectorAll("#labs [data-name]")], bound = (card) => /\/xr\//.test(pageOf(card)) || !!card.querySelector("[data-online]");
  const cards = all.filter((card) => !bound(card)), rest = all.filter(bound);
  const say = (words) => { if (told) told.textContent = words; };
  const start = async () => {
    await navigator.serviceWorker.register(new URL(`${up}sw.js`, location.href), { updateViaCache: "none" });
    const its = await navigator.serviceWorker.ready; // its.active is asked for anew each time: another worker may be at work by then, and one that has gone never answers
    // The worker may be newer than what this page asked for first, of which something may still be on its way. It takes each of those files out of the browser's own store.
    const seen = () => new PerformanceObserver((list) => {
      const seen = list.getEntries().filter(({ name, workerStart }) => !workerStart && /[?&][cv]=[0-9a-f]{10}\b/.test(name)).map(({ name }) => name);
      if (seen.length) its.active.postMessage({ seen });
    }).observe({ type: "resource", buffered: true });
    // which version this page itself was opened with, whose files it may still ask for
    const marks = [...new Set([...document.documentElement.innerHTML.matchAll(/[?&]v=([0-9a-f]{10})\b/g)].map(([, it]) => it))];
    const send = (message, hear = () => {}) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => hear(data);
      its.active.postMessage(message.keep ? { ...message, marks } : message, [port2]);
    };
    /** Which labs of this list are kept, for the words below it, and with no network for the cards. */
    const show = ({ pages }) => {
      if (!pages || !cards.length) return;
      const has = (card) => pages.includes(pageOf(card)), n = cards.filter(has).length;
      const away = !navigator.onLine;
      for (const card of all) card.classList.toggle("away", away && (bound(card) || !has(card)));
      if (button) button.hidden = away || n === cards.length;
      say(away ? `There is no network. ${n ? `${n === all.length ? "All" : n} of these labs ${n === 1 ? "works" : "work"} without it.` : "None of these labs is kept on this device."}`
        : n === cards.length ? `All labs${rest.length ? ` but ${rest.length}` : ""} are kept on this device and work without a network.` : n ? `${n} of ${cards.length} labs ${n === 1 ? "works" : "work"} without a network. A lab that you open is kept.` : "A lab that you open is kept, and works without a network.");
    };
    // A lab that is open is kept. The list of labs, with all its pictures, only once there is a lab to go with it. Neither where somebody saves data.
    const me = document.querySelector('meta[name="offline"][content="none"]') ? [] : [location.href.replace(/[?#].*$/, "")], frugal = navigator.connection?.saveData;
    if (navigator.onLine && !cards.length && !frugal) { if (me.length) send({ keep: me }); }
    else send({ list: true }, (data) => { show(data); if (navigator.onLine && !frugal && data.pages.length) send({ keep: me }, show); });
    seen();
    for (const type of ["online", "offline"]) addEventListener(type, () => send({ list: true }, show));
    button?.addEventListener("click", () => {
      button.disabled = true;
      navigator.storage?.persist?.().catch(() => {});
      send({ keep: [...cards.map(pageOf), ...me] }, (data) => {
        if (data.of) say(`Keeping ${Math.min(data.kept, data.of - 1)} of ${data.of - 1} labs…`);
        if (!data.pages) return;
        button.disabled = false;
        show(data);
        if (!button.hidden) say(`${told.textContent} Some could not be fetched just now.`);
      });
    });
  };
  if (globalThis.top === globalThis.self && "serviceWorker" in navigator && isSecureContext && location.protocol !== "file:") {
    const begin = () => setTimeout(() => start().catch(() => {}), 1500); // after the lab itself, which is what somebody came for
    if (document.readyState === "complete") begin();
    else addEventListener("load", begin);
  }
}
