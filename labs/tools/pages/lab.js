// What the bar over a lab does: hide its settings, full screen, and copy a link to it as it stands, unless its panel
// has a place for that. The page's own script sends "lab-ready" once the lab is there, with `link()`, which writes its settings as they stand in an address.
// A workbench, which over() in parts.mjs gives this bar, keeps its own ways: it sends `url()`, the whole address, `side()`, which hides or shows its panel and
// leaves data-panel="hidden" on the root of the page while it is hidden, and in `keys` those of S and F that it hears itself.
{
  const [link, side, full] = ["link", "side", "full"].map((name) => document.querySelector(`.labbar .${name}`));
  const told = document.querySelector(".labbar .told");
  const section = document.querySelector(".demo");
  let settings = () => "";
  let why = () => ""; // the words for a state that no link can hold, a drawing by hand say
  let bench = null;
  let quiet = 0;
  const say = (words) => {
    told.textContent = words;
    clearTimeout(quiet);
    quiet = setTimeout(() => (told.textContent = ""), 4000);
  };
  const label = (button, words) => { button.title = words; button.setAttribute("aria-label", words); };
  const isBare = () => (bench ? document.documentElement.dataset.panel === "hidden" : section.classList.contains("bare"));
  // A lab with a place of its own for its link, `.share` in its panel, has the button for it here only while that is hidden.
  const linked = () => {
    const was = link.hidden;
    link.hidden = Boolean(document.querySelector(".share")) && !isBare();
    if (own && was !== link.hidden) fit(); // the bar has more or less room now
  };
  const tell = () => {
    linked();
    side.setAttribute("aria-pressed", String(isBare()));
    label(side, isBare() ? "Show the settings (S)" : "Hide the settings (S)");
  };
  const bare = (on) => {
    if (bench) return bench.side();
    section.classList.toggle("bare", on);
    tell();
    dispatchEvent(new Event("resize"));
  };
  // Where the browser gives no full screen, as on an iPhone, the picture of a lab fills the window instead. A workbench has a layout of its own, and no such button there. The settings have no place in it, so to show them is to leave it: `data-filled` on the root of the page says so, as it does in full screen.
  const root = document.documentElement;
  let before = null; // whether the settings were hidden before the lab filled the window
  const isFull = () => Boolean(document.fullscreenElement);
  const isFilled = () => isFull() || before !== null;
  const window_ = (on) => {
    if (on) {
      before = isBare();
      root.dataset.filled = "window";
      if (!before) bare(true);
      globalThis.scrollTo?.(0, 0);
    } else {
      const was = before;
      before = null;
      delete root.dataset.filled;
      if (isBare() !== was) bare(was);
    }
    filled();
    dispatchEvent(new Event("resize"));
  };
  // A picture straight in the stage, with no box that it fits itself to, keeps its shape in there: pages.css makes it as wide as the height allows for this.
  const shapes = () => {
    for (const it of section?.querySelectorAll?.(".stage > canvas, .stage > svg") ?? []) {
      const { width, height } = it.getBoundingClientRect();
      if (width && height) it.style.setProperty("--shape", String(width / height));
    }
  };
  const fill = async () => {
    if (before !== null) return window_(false);
    if (!isFull()) shapes();
    try {
      if (isFull()) await document.exitFullscreen();
      else if (document.fullscreenEnabled || bench) await root.requestFullscreen();
      else window_(true);
    } catch { if (bench) say("This browser keeps its bars"); else window_(true); }
  };
  // The few buttons that are left over a picture that has the whole screen go after a while in which nobody touches anything.
  let idle = 0;
  const wake = () => {
    if (root.dataset.idle) delete root.dataset.idle;
    clearTimeout(idle);
    if (isFilled()) idle = setTimeout(() => (root.dataset.idle = "yes"), 3000);
  };
  for (const type of ["pointermove", "pointerdown", "keydown", "focusin"]) addEventListener(type, wake, { passive: true });
  link.addEventListener("click", async () => {
    if (why()) return say(why());
    const query = [settings(), isBare() ? "panel=off" : "", document.documentElement.dataset.look === "academic" ? "look=academic" : ""].filter(Boolean).join("&");
    const url = bench ? String(bench.url()) : `${location.origin}${location.pathname}${query ? `?${query}` : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch {
      history.replaceState(history.state, "", url);
      dispatchEvent(new Event("lab-linked")); // so that the page takes it away again once a setting changes
      say("The link is in the address bar");
    }
  });
  const turnSide = () => {
    if (before === null) return bare(!isBare());
    before = false;
    window_(false);
  };
  side.addEventListener("click", turnSide);
  full.addEventListener("click", fill);
  const heard = (key) => Boolean(bench?.keys?.includes(key));
  const filled = () => {
    full.setAttribute("aria-pressed", String(isFilled()));
    label(full, `${isFilled() ? "Leave full screen" : "Full screen"}${heard("f") ? "" : " (F)"}`);
    wake();
  };
  document.addEventListener("fullscreenchange", () => {
    if (isFull()) root.dataset.filled = "screen";
    else if (before === null) delete root.dataset.filled;
    filled();
  });
  // S and F count only once the lab is there, and only while the focus is in the lab or in its bar: somebody who speaks to the computer types letters without meaning a key.
  // No key is taken from a lab that uses it, or from somebody who is typing.
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.("input:not([type=range], [type=checkbox], [type=radio]), textarea, select, dialog, [contenteditable]")) return;
    const here = Boolean(e.target.closest?.(bench ? "main, #lab-bar" : ".demo, .labbar"));
    if ((e.key === "s" || e.key === "S") && here && !heard("s") && !side.hidden) turnSide();
    else if ((e.key === "f" || e.key === "F") && here && !heard("f") && !full.hidden) fill();
    else if (e.key === "Escape" && before !== null) window_(false);
    else if (e.key === "Escape" && !bench && isBare() && !isFull()) bare(false);
  });
  // What only this lab has stands in the bar, and under it where the bar is too narrow for it.
  const bar = document.querySelector(".labbar");
  const own = globalThis.ResizeObserver && document.querySelector(".labbar .own");
  const fit = () => {
    if (own.contains(document.activeElement) && own.parentElement !== bar) return; // not from under somebody's fingers
    link.before(own);
    if (bar.scrollWidth > bar.clientWidth) bar.after(own);
  };
  if (own) {
    let wide = 0;
    new ResizeObserver(() => { if (wide !== (wide = bar.clientWidth)) fit(); }).observe(bar);
    // What it could not do from under somebody's fingers, once the focus has gone on. It is in its next place only after this event.
    own.addEventListener("focusout", () => setTimeout(() => own.contains(document.activeElement) || fit()));
  }
  addEventListener("lab-ready", ({ detail }) => {
    if (detail.url) {
      bench = detail;
      new MutationObserver(tell).observe(document.documentElement, { attributes: true, attributeFilter: ["data-panel"] });
      tell();
      filled();
    } else settings = detail.link;
    why = detail.why ?? why;
    linked();
    side.hidden = false;
    full.hidden = Boolean(bench) && !document.fullscreenEnabled;
    if (own) fit();
    if (!bench && new URLSearchParams(location.search).get("panel") === "off") bare(true);
  });
}
