// While a lab is on its way: a bar that goes by what has really arrived, a word on what is happening, and a line to smile at, from lines.json. It comes only where
// the lab takes longer than a moment, and goes with the first picture. A lab that sends `drawn()` in "lab-ready", how many pictures it has had so far, keeps the
// bar until there is one. Without that the bar goes when the lab is ready.
// It also keeps what "lab-ready" had, as window.labReady, and in a frame the errors of the page, as window.labErrors: speed.js, which has the lab in a frame, may look a moment too late
// to hear either. This script stands before the lab's own, which waits for the whole page.
if (globalThis.top !== globalThis.self) {
  const errors = (globalThis.labErrors = []), { error } = console;
  addEventListener("error", (e) => errors.push(String(e.message ?? `${e.target?.src ?? e.target?.href} did not load`)), true);
  addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message ?? e.reason)));
  console.error = (...words) => (errors.push(words.map(String).join(" ")), error.apply(console, words));
}
{
  const { all, [document.documentElement.dataset.kit]: own = [] } = JSON.parse(document.currentScript.dataset.lines);
  const LINES = [...own, ...all];
  const SOON = 500; // ms that a lab may take before anything is said
  const LONG = 2200; // ms that a line stays
  const make = (tag, className, parent) => parent.appendChild(Object.assign(document.createElement(tag), { className }));
  let box = null, bar, told, fun, drawn = null, ready = false;
  let k = Math.floor(Math.random() * LINES.length);
  const began = performance.now();
  /** How many of the files that the page names for its lab are here, and how many there are. */
  const files = () => {
    const here = new Set(performance.getEntriesByType("resource").filter((it) => it.responseEnd > 0).map((it) => it.name));
    const need = [...document.querySelectorAll('link[rel="modulepreload"]')].map((it) => it.href);
    return [need.filter((it) => here.has(it)).length, need.length];
  };
  const show = () => {
    if (!box) {
      box = make("div", "lab-loading", document.body);
      fun = make("p", "fun", box);
      fun.setAttribute("aria-hidden", "true");
      bar = make("progress", "", box);
      bar.setAttribute("aria-label", "The lab is on its way");
      told = make("small", "", box);
    }
    const [n, of] = files();
    // Two thirds are the files, and what is left is the start of the lab and its first picture.
    bar.value = ready ? 0.85 : of ? (0.66 * n) / of : 0;
    told.textContent = ready ? "Working out the first picture" : n < of ? `${n} of ${of} files are here` : "Starting the lab";
    const lines = (document.documentElement?.dataset?.motion ?? (matchMedia("(prefers-reduced-motion: reduce)").matches && "less")) === "less" ? 0 : Math.floor((performance.now() - began) / LONG);
    fun.textContent = `${LINES[(k + lines) % LINES.length]}…`;
    const { left, top, width, height } = (document.querySelector(".demo .stage") ?? document.querySelector(".demo") ?? document.body).getBoundingClientRect();
    const seen = [Math.max(top, 0), Math.min(top + height, innerHeight)];
    box.style.left = `${left + width / 2}px`;
    box.style.top = `${seen[1] - seen[0] > 80 ? (seen[0] + seen[1]) / 2 : innerHeight / 2}px`;
  };
  const end = () => {
    clearInterval(look);
    box?.remove();
    box = null;
  };
  const failed = () => document.querySelector(".failed:not([hidden])");
  const look = setInterval(() => {
    if (failed() || drawn?.()) end();
    else if (performance.now() - began > SOON) show();
  }, 100);
  addEventListener("lab-ready", ({ detail }) => {
    ready = true;
    globalThis.labReady = detail ?? {};
    drawn = detail?.drawn;
    if (!drawn || drawn()) end();
  });
}
