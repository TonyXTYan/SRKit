// Whether the keyboard gets to everything on a page that a hand can press, for the tests that a kit runs in real browsers.
//
//     const left = await reach(page)     `page` is Playwright's. What the Tab key never comes to, each in words

/** What a hand can press that only repeats what the keyboard has elsewhere: one up and one down beside a slider, which the arrow keys do, and the film on a front page, which has a button. */
const AGAIN = ".step, #intro video";

/** Runs in the page: marks what can be pressed or set and can be seen, and gives it in words. Of choices that belong together one is enough, because the arrow keys go on from there. */
function mark(again) {
  const native = "a[href], button, input:not([type=hidden]), select, textarea, summary";
  const pressed = "[role=button], [role=link], [role=checkbox], [role=switch], [role=slider], [role=tab], [role=menuitem], [role=option], [contenteditable=true]";
  const controls = `${native}, ${pressed}, [tabindex]`;
  const within = `${native}, ${pressed}, [tabindex]:not([tabindex^="-"])`; // what is in one of these goes with it, and what is in a part that only a script puts the focus on does not
  const seen = (it) => it.checkVisibility?.({ visibilityProperty: true }) ?? it.getClientRects().length > 0;
  const words = (it) => `${it.localName}${it.type && it.localName === "input" ? ` ${it.type}` : ""} "${(it.getAttribute("aria-label") ?? it.labels?.[0]?.textContent ?? it.title ?? "").trim() || it.textContent.trim().slice(0, 40) || it.className}"`;
  const all = [];
  for (const it of document.querySelectorAll("[data-reach]")) delete it.dataset.reach; // of another time on the same page
  const add = (it, its = [it]) => {
    for (const one of its) one.dataset.reach = String(all.length);
    all.push(words(it));
  };
  for (const it of document.querySelectorAll(controls)) {
    if (it.dataset.reach || it.matches(`:disabled, ${again}`) || it.closest("[inert]") || !seen(it)) continue;
    if (it.type === "radio" && it.name) add(it, [...document.querySelectorAll('input[type="radio"]')].filter((other) => other.name === it.name && other.form === it.form));
    else if (it.tabIndex >= 0) add(it);
    else if (it.getAttribute("role") === "tab" && it.closest("[role=tablist]")?.querySelector('[tabindex="0"]')) continue; // the arrow keys
    else if (it.matches(`${native}, ${pressed}`) || (getComputedStyle(it).cursor === "pointer" && !it.parentElement.closest(within))) add(it); // and the rest is where a script puts the focus, and nothing to press
  }
  // Something that looks as if it could be pressed and is none of these.
  for (const it of document.body.querySelectorAll("*")) {
    if (getComputedStyle(it).cursor !== "pointer" || !seen(it) || it.dataset.reach || it.closest(`${within}, label, [inert], ${again}`) || getComputedStyle(it.parentElement).cursor === "pointer") continue;
    add(it);
  }
  return all;
}

export async function reach(page, { most = 600, again = AGAIN } = {}) {
  const all = await page.evaluate(mark, again), got = new Set();
  // The Tab key goes on from where somebody pressed last, so the way may begin in the middle: past the end of the page it goes on at the top, until it comes to where it began.
  for (let i = 0, first = null, ends = 0; i < most && ends < 2; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const it = document.activeElement;
      return it && it !== document.body && it !== document.documentElement ? it.closest("[data-reach]")?.dataset.reach ?? "other" : null;
    });
    if (at === null) { ends++; continue; }
    if (at === "other") continue;
    if (at === first && got.size > 1) break;
    first ??= at;
    got.add(at);
  }
  // What has gone meanwhile, as a hint does once it was read, is not missing.
  const still = new Set(await page.evaluate(() => [...document.querySelectorAll("[data-reach]")].filter((it) => !it.matches(":disabled") && !it.closest("[inert]") && (it.checkVisibility?.({ visibilityProperty: true }) ?? true)).map((it) => it.dataset.reach)));
  return all.filter((_, i) => still.has(String(i)) && !got.has(String(i)));
}
