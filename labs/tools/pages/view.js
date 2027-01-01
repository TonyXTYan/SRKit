// The menu behind the circle, on every page: colours as the device has them, light or dark, more contrast or the usual, less motion or the usual, and the style, Modern or Academic. dressed() in parts.mjs has the script that dresses the page,
// and hears of a choice here by the event "change". A workbench with settings of its own for these gives `window.viewChoices`, with get(name) and set(name, value).
// A lab whose graphics can be set gives `window.labGraphics`, and the menu then has a row for that too: `levels`, of which "auto" is one, get() for the one that was chosen, now() for
// the one that it is drawn on, set(level), and on(f), which calls f when any of this changes. The lab keeps the choice. why(), if it has that, says in a sentence why no level would help
// just now, or gives "". It is asked when the menu opens, which then has that sentence in place of the levels.
// A lab whose colours are phases sets `window.labWheel` to true, and the menu has a row for the wheel that the colour-blind can read. The lab draws itself again when it hears of a choice, by the event
// "physics-kits-wheel". In the same way one whose light is brighter than white, on a screen that can show it, sets `window.labHdr` for as long as that is so, for a row that switches that off and on, and hears "physics-kits-hdr".
// Where that is not so, `window.labHdrWhy` has the reason in a few words, and the menu says it in that row's place.
{
  const ROWS = [["colours", "Colours", [["system", "System"], ["light", "Light"], ["dark", "Dark"]]], ["contrast", "Contrast", [["system", "System"], ["usual", "Usual"], ["more", "More"]]], ["motion", "Motion", [["system", "System"], ["usual", "Usual"], ["less", "Less"]]], ["look", "Style", [["modern", "Modern"], ["academic", "Academic"]]]];
  const root = document.documentElement;
  const says = () => (window.labGraphics ? "View: colours, contrast, motion, style and graphics" : "View: colours, contrast, motion and style");
  let menu = null, button = null;
  const GRAPHICS = { auto: "Automatic", lowest: "Lowest", low: "Low", medium: "Medium", high: "High" };
  const now = (name) => name === "graphics" ? window.labGraphics.get() : window.viewChoices?.get(name) ?? root.dataset[{ look: "look", contrast: "contrasts", motion: "motions", wheel: "wheel", hdr: "hdr" }[name] ?? "colours"];
  // Under the circle, or over it where there is no room below. The menu is a child of the page itself, since a bar may cut off what stands out of it.
  const place = () => {
    const at = button.getBoundingClientRect(), high = menu.offsetHeight + 6;
    menu.style.top = `${at.bottom + high > innerHeight && at.top > high ? at.top - high : at.bottom + 6}px`;
    menu.style.right = `${Math.max(8, root.clientWidth - at.right)}px`;
  };
  const row = ([name, words, all]) => `<div class="row" data-row="${name}" role="radiogroup" aria-label="${words}"><span class="which">${words}</span><div class="its">${
    all.map(([value, its]) => `<label><input type="radio" name="${name}" value="${value}"><span>${its}</span></label>`).join("")}</div></div>`;
  // The lab comes after the page, so its row is made when the menu first opens with the lab there, never in an open one.
  const graphics = () => {
    const lab = window.labGraphics;
    if (!lab || menu.querySelector(".level")) return;
    menu.insertAdjacentHTML("beforeend", `${row(["graphics", "Graphics", lab.levels.map((it) => [it, GRAPHICS[it] ?? it])])}<p class="level" id="view-level" role="status"></p>`);
    const its = menu.querySelector('[data-row="graphics"]');
    its.setAttribute("aria-describedby", "view-level");
    let why = "";
    // Whether there are levels is settled when the menu opens. While it is open nothing in it comes, goes or moves, or a press could land beside what it was meant for.
    const tell = (opens) => {
      check(); // the choice may come from another tab while the menu is open
      if (opens === true) {
        its.hidden = Boolean(why = lab.why?.() ?? "");
        menu.classList.toggle("levels", !its.hidden); // the widest row, which a phone needs its own layout for
      }
      menu.querySelector(".level").textContent = why || (lab.get() === "auto" ? `Drawn on ${(GRAPHICS[lab.now()] ?? lab.now()).toLowerCase()} now, by how fast this computer is.` : "For every lab, until you choose another.");
    };
    lab.on(() => tell());
    menu.tell = tell;
  };
  const own = () => {
    for (const [has, ...its] of [[window.labWheel, "wheel", "Phase", [["usual", "Usual"], ["safe", "Colour-blind safe"]]], [window.labHdr, "hdr", "HDR", [["on", "On"], ["off", "Off"]]]]) {
      const there = menu.querySelector(`[data-row="${its[0]}"]`);
      if (there) there.hidden = !has; // a window may have gone to another screen since
      else if (has) menu.querySelector('[data-row="look"]').insertAdjacentHTML("beforebegin", row(its));
    }
  };
  // Why a lab whose light could be brighter than white is not: it says so itself, in `window.labHdrWhy`.
  const unlit = () => {
    const why = window.labHdr ? "" : window.labHdrWhy ?? "";
    if (why && !menu.querySelector(".unlit")) menu.querySelector('[data-row="look"]').insertAdjacentHTML("beforebegin", '<div class="row unlit"><span class="which">HDR</span><p class="why"></p></div>');
    const its = menu.querySelector(".unlit");
    if (!its) return;
    its.hidden = !why;
    its.querySelector(".why").textContent = why && `Off: ${why}.`;
  };
  const check = () => { for (const it of menu.querySelectorAll("input")) it.checked = it.value === now(it.name); };
  const show = (on) => {
    if (on) {
      graphics();
      own();
      unlit();
    }
    menu.hidden = !on;
    button.setAttribute("aria-expanded", String(on));
    if (!on) return;
    check();
    menu.tell?.(true);
    place();
  };
  const make = () => {
    menu = Object.assign(document.createElement("div"), { className: "view", hidden: true });
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", "View");
    menu.innerHTML = ROWS.filter(([name]) => !["contrast", "motion"].includes(name) || root.dataset[`${name}s`]).map(row).join(""); // a workbench that dresses itself has no contrast and no motion to choose
    menu.addEventListener("change", ({ target: { name, value } }) => {
      if (name === "graphics") window.labGraphics.set(value);
      else if (name !== "wheel" && name !== "hdr") window.viewChoices?.set(name, value);
    });
    document.body.append(menu);
    for (const type of ["scroll", "resize"]) addEventListener(type, () => { if (!menu.hidden) place(); }, { passive: true });
    addEventListener("storage", () => { if (!menu.hidden) check(); }); // a choice from another tab, which the page has followed by now: dressed() listens first
  };
  document.addEventListener("click", (e) => {
    const its = e.target.closest?.(".look");
    if (!its) {
      if (menu && !menu.hidden && !menu.contains(e.target)) show(false);
      return;
    }
    e.stopPropagation(); // a workbench has another use for its own circle
    button = its;
    if (!menu) make();
    const open = menu.hidden;
    show(open);
    if (open && !e.detail) menu.querySelector(":checked")?.focus(); // opened from the keyboard
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !menu || menu.hidden) return;
    e.preventDefault();
    show(false);
    button.focus();
  });
  document.addEventListener("focusin", ({ target }) => { if (menu && !menu.hidden && target !== button && !menu.contains(target)) show(false); });
  const name = () => {
    for (const it of document.querySelectorAll(".look")) {
      it.title = says();
      it.setAttribute("aria-label", says());
      if (!it.hasAttribute("aria-expanded")) it.setAttribute("aria-expanded", "false");
    }
  };
  // The lab may come only now, and a menu that is open then stays as it is: its row comes when the menu next opens.
  addEventListener("lab-ready", name);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", name);
  else name();
}
