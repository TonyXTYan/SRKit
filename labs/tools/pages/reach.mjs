// Whether the keyboard gets to everything on a page that a hand can press, for the tests that a kit runs in real browsers.
//
//     const left = await reach(page)     `page` is Playwright's. What the Tab key never comes to, each in words

/** Runs in the page: marks what can be pressed or set and can be seen, and gives it in words. Of choices that belong together one is enough, because the arrow keys go on from there. */
function mark() {
  const controls = "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex], [contenteditable=true]";
  const seen = (it) => it.checkVisibility?.({ visibilityProperty: true }) ?? it.getClientRects().length > 0;
  const words = (it) => `${it.localName}${it.type && it.localName === "input" ? ` ${it.type}` : ""} "${(it.getAttribute("aria-label") ?? it.labels?.[0]?.textContent ?? it.title ?? "").trim() || it.textContent.trim().slice(0, 40) || it.className}"`;
  const groups = new Set(), all = [];
  for (const it of document.querySelectorAll(controls)) {
    if (it.disabled || it.closest("[inert]") || !seen(it)) continue;
    if (it.type === "radio") {
      const group = `${it.form?.id ?? ""} ${it.name}`;
      if (groups.has(group)) continue;
      groups.add(group);
      const its = [...document.querySelectorAll('input[type="radio"]')].filter((other) => other.name === it.name && other.form === it.form);
      (its.find((other) => other.checked) ?? it).dataset.reach = String(all.length);
      for (const other of its) other.dataset.reach = String(all.length);
    } else if (it.tabIndex < 0) {
      if (it.getAttribute("role") === "tab" && it.closest("[role=tablist]")?.querySelector('[tabindex="0"], [aria-selected=true]')) continue; // the arrow keys
      if (!it.matches("a[href], button, input, select, textarea, summary")) continue; // where a script puts the focus, and nothing to press
      it.dataset.reach = String(all.length);
    } else it.dataset.reach = String(all.length);
    all.push(words(it));
  }
  // Something that looks as if it could be pressed and is none of these.
  for (const it of document.body.querySelectorAll("*")) {
    if (getComputedStyle(it).cursor !== "pointer" || !seen(it) || it.closest(`${controls}, label`) || it.parentElement.closest("[data-reach]") || getComputedStyle(it.parentElement).cursor === "pointer") continue;
    it.dataset.reach = String(all.length);
    all.push(words(it));
  }
  document.activeElement?.blur?.();
  return all;
}

export async function reach(page, most = 400) {
  const all = await page.evaluate(mark), got = new Set();
  await page.evaluate(() => { scrollTo(0, 0); getSelection()?.removeAllRanges(); });
  for (let i = 0, first = null; i < most; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const it = document.activeElement;
      return it && it !== document.body ? it.closest("[data-reach]")?.dataset.reach ?? "other" : null;
    });
    if (at === null || (at !== "other" && at === first && got.size > 1)) break; // round
    if (at !== "other") { first ??= at; got.add(at); }
  }
  // What has gone meanwhile, as a hint does once it was read, is not missing.
  const still = new Set(await page.evaluate(() => [...document.querySelectorAll("[data-reach]")].filter((it) => !it.disabled && (it.checkVisibility?.({ visibilityProperty: true }) ?? true)).map((it) => it.dataset.reach)));
  return all.filter((_, i) => still.has(String(i)) && !got.has(String(i)));
}
