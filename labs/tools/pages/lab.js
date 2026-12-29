// What the bar over a lab does: copy a link to it as it stands, hide its settings, and full screen. The page's own script sends "lab-ready" once
// the lab is there, with `link()`, which writes its settings as they stand in an address.
{
  const [link, side, full] = ["link", "side", "full"].map((name) => document.querySelector(`.labbar .${name}`));
  const told = document.querySelector(".labbar .told");
  const section = document.querySelector(".demo");
  let settings = () => "";
  let why = () => ""; // the words for a state that no link can hold, a drawing by hand say
  let quiet = 0;
  const say = (words) => {
    told.textContent = words;
    clearTimeout(quiet);
    quiet = setTimeout(() => (told.textContent = ""), 4000);
  };
  const label = (button, words) => { button.title = words; button.setAttribute("aria-label", words); };
  const bare = (on) => {
    section.classList.toggle("bare", on);
    side.setAttribute("aria-pressed", String(on));
    label(side, on ? "Show the settings (S)" : "Hide the settings (S)");
    dispatchEvent(new Event("resize"));
  };
  const isBare = () => section.classList.contains("bare");
  const isFull = () => Boolean(document.fullscreenElement);
  const fill = async () => {
    try {
      if (isFull()) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { say("This browser keeps its bars"); }
  };
  link.addEventListener("click", async () => {
    if (why()) return say(why());
    const query = [settings(), isBare() ? "panel=off" : ""].filter(Boolean).join("&");
    const url = `${location.origin}${location.pathname}${query ? `?${query}` : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch {
      history.replaceState(history.state, "", url);
      dispatchEvent(new Event("lab-linked")); // so that the page takes it away again once a setting changes
      say("The link is in the address bar");
    }
  });
  side.addEventListener("click", () => bare(!isBare()));
  full.addEventListener("click", fill);
  document.addEventListener("fullscreenchange", () => {
    full.setAttribute("aria-pressed", String(isFull()));
    label(full, isFull() ? "Leave full screen (F)" : "Full screen (F)");
  });
  // S and F count only once the lab is there, and only while the focus is in the lab or in its bar: somebody who speaks to the computer types letters without meaning a key.
  // No key is taken from a lab that uses it, or from somebody who is typing.
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.("input:not([type=range], [type=checkbox], [type=radio]), textarea, select, dialog, [contenteditable]")) return;
    const here = Boolean(e.target.closest?.(".demo, .labbar"));
    if ((e.key === "s" || e.key === "S") && here && !side.hidden) bare(!isBare());
    else if ((e.key === "f" || e.key === "F") && here && !full.hidden) fill();
    else if (e.key === "Escape" && isBare() && !isFull()) bare(false);
  });
  addEventListener("lab-ready", ({ detail }) => {
    settings = detail.link;
    why = detail.why ?? why;
    link.hidden = side.hidden = false;
    full.hidden = !document.fullscreenEnabled;
    if (new URLSearchParams(location.search).get("panel") === "off") bare(true);
  });
}
