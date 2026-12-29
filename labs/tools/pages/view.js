// The menu behind the circle, on every page: colours as the device has them, light or dark, and the style, Modern or Academic. dressed() in parts.mjs has the script that dresses the page,
// and hears of a choice here by the event "change". A workbench with settings of its own for these gives `window.viewChoices`, with get(name) and set(name, value).
{
  const ROWS = [["colours", "Colours", [["system", "System"], ["light", "Light"], ["dark", "Dark"]]], ["look", "Style", [["modern", "Modern"], ["academic", "Academic"]]]];
  const root = document.documentElement;
  const SAYS = "View: colours and style";
  let menu = null, button = null;
  const now = (name) => window.viewChoices?.get(name) ?? (name === "look" ? root.dataset.look : root.dataset.colours);
  // Under the circle, or over it where there is no room below. The menu is a child of the page itself, since a bar may cut off what stands out of it.
  const place = () => {
    const at = button.getBoundingClientRect(), high = menu.offsetHeight + 6;
    menu.style.top = `${at.bottom + high > innerHeight && at.top > high ? at.top - high : at.bottom + 6}px`;
    menu.style.right = `${Math.max(8, root.clientWidth - at.right)}px`;
  };
  const show = (on) => {
    menu.hidden = !on;
    button.setAttribute("aria-expanded", String(on));
    if (!on) return;
    for (const it of menu.querySelectorAll("input")) it.checked = it.value === now(it.name);
    place();
  };
  const make = () => {
    menu = Object.assign(document.createElement("div"), { className: "view", hidden: true });
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", "View");
    menu.innerHTML = ROWS.map(([name, words, all]) => `<div class="row" role="radiogroup" aria-label="${words}"><span class="which">${words}</span><div class="its">${
      all.map(([value, its]) => `<label><input type="radio" name="${name}" value="${value}"><span>${its}</span></label>`).join("")}</div></div>`).join("");
    menu.addEventListener("change", ({ target }) => window.viewChoices?.set(target.name, target.value));
    document.body.append(menu);
    for (const type of ["scroll", "resize"]) addEventListener(type, () => { if (!menu.hidden) place(); }, { passive: true });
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
      it.title = SAYS;
      it.setAttribute("aria-label", SAYS);
      if (!it.hasAttribute("aria-expanded")) it.setAttribute("aria-expanded", "false");
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", name);
  else name();
}
