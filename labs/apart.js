// A button that takes what stands beside a demo's picture, its settings and figures, to a window of its own, for another screen or
// a picture as large as the page. The elements themselves move there and back, with everything that listens to them, so nothing has to be
// passed between the two windows, and nothing is made twice or lost.

import { make, put } from "./kit/controls.js";

const SVG = "http://www.w3.org/2000/svg";
const [WIDTH, HEIGHT] = [440, 860];

/** The style of the page, as its menu has it: dark or light, and with more contrast or not. */
export const style = () => {
  const { theme, contrast } = document.documentElement?.dataset ?? {};
  return theme && contrast === "true" ? `${theme}-contrast` : theme;
};

/**
 * Puts the button in `place`, a part of `side`, which is what moves. `section` is the demo, and has the class "apart" while they are away.
 * They come back when the button is pressed again, when their window is closed or loaded again, and when this page is left.
 */
export function movable(section, side, place) {
  const button = make("button", "out", place);
  button.type = "button";
  const icon = document.createElementNS(SVG, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9");
  icon.append(path);
  const words = make("span", "");
  button.append(icon, words);
  const said = make("small", "blocked");
  said.setAttribute("role", "status");
  place.after(said);

  let there = null; // the other window
  let away = null; // what this page says meanwhile
  let watch = 0;
  const show = () => {
    put(words, there ? "Put back" : "Pop out");
    button.title = there ? "Put the controls back beside the picture" : "Open the controls in a window of their own";
  };
  const back = () => {
    if (!there) return;
    const window = there;
    there = null;
    clearInterval(watch);
    section.append(side);
    away.remove();
    section.classList.toggle("apart", false);
    show();
    if (!window.closed) window.close();
    button.focus({ preventScroll: true });
  };
  const go = () => {
    // Beside this window if there is room, and otherwise at the right edge of the screen.
    const { availLeft = 0, availWidth = WIDTH, availHeight = HEIGHT } = globalThis.screen ?? {};
    const left = Math.max(Math.min((globalThis.screenX ?? 0) + (globalThis.outerWidth ?? 0), availLeft + availWidth - WIDTH), availLeft);
    const window = globalThis.open("", "_blank", `popup,width=${WIDTH},height=${Math.min(HEIGHT, availHeight)},left=${left},top=${globalThis.screenY ?? 0}`);
    if (!window) return put(said, "Your browser did not let a window open. Allow pop-ups for this page, then press again.");
    put(said, "");
    there = window;
    const { document: page } = window;
    page.title = `Controls: ${document.title}`;
    page.documentElement.lang = "en";
    for (const it of document.querySelectorAll('link[rel="stylesheet"]')) {
      const copy = page.importNode(it, true);
      copy.href = it.href; // the whole address, because that window has none of its own
      page.head.append(copy);
    }
    dress();
    page.body.className = "alone";
    page.body.append(side);
    away = make("div", "away", section);
    make("p", "", away, "The controls are in a window of their own.").setAttribute("role", "status");
    const here = make("button", "", away, "Put them back");
    here.type = "button";
    here.addEventListener("click", back);
    section.classList.toggle("apart", true);
    show();
    window.addEventListener("pagehide", back);
    watch = setInterval(() => window.closed && back(), 500); // for a browser that closes a window without a word
  };
  const dress = () => there && (there.document.documentElement.dataset.theme = style());
  button.addEventListener("click", () => (there ? back() : go()));
  for (const its of ["qmkit-theme", "physics-kits-contrast"]) addEventListener(its, dress);
  addEventListener("pagehide", back);
  show();
  return button;
}
