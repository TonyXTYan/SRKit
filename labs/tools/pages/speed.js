// The button "Test all labs on this device" at the bottom of a front page. It opens every lab of the list one after another, lets it play for a moment, and tells how
// many frames a second came. Automatic graphics learns meanwhile, as in any visit, so afterwards each lab starts at the level that this device can do.
// Nothing leaves the browser. The results can be saved as a file, a line of JSON for each lab.
//
// tools/devices.mjs in the branch labs-shared drives it on real devices, by its address:
//     ?speed                       starts by itself
//     &only=bell,tunnelling        these labs alone
//     &levels=all                  on every level that a lab has, and not only as it is set
//     &controls                    moves every slider of a lab to both ends, for the errors that come of it
//     &seconds=2                   how long each is watched
// `labSpeed` has what it found so far: { run, step, done, about, names, now, results }. `run` is what ?speed= says, `step` counts on with everything that is done, `names` are those of all
// labs that it goes through, and `now` is the one that is open. In a line of the results `fps` is how often the browser could draw, and `pictures` how many new ones the lab had a second, where it says so and was playing.
{
  const { kit, lines } = document.currentScript.dataset;
  const LINES = JSON.parse(lines);
  const button = document.querySelector(".kits .speed");
  const asked = new URLSearchParams(location.search);
  const SECONDS = Math.min(Math.max(Number(asked.get("seconds")) || 2, 0.2), 60);
  const PATIENCE = 20000; // ms that a lab may take to open
  const WARM = 900; // ms at first that say nothing: shaders are compiled then
  const GOOD = 45; // frames a second, below which automatic makes a picture coarser
  const make = (tag, more = {}, ...inside) => {
    const it = Object.assign(document.createElement(tag), more);
    it.append(...inside);
    return it;
  };
  const cards = () => [...document.querySelectorAll("#labs [data-name]")].map((card) => {
    const link = card.querySelector("a");
    return { name: card.dataset.name, title: card.querySelector("h3")?.textContent.trim() ?? card.dataset.name, href: link?.href.replace(/[?#].*$/, "") };
  }).filter(({ name, href }) => href && !/\/xr\//.test(href) && (!asked.get("only") || asked.get("only").split(",").includes(name)));

  /** What waits here breaks off once somebody stops it. */
  const stoppable = (signal, f) => new Promise((yes, no) => {
    const stop = () => no(new Error("stopped"));
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    f((it) => (signal.removeEventListener("abort", stop), yes(it)));
  });
  const sleep = (ms, signal) => stoppable(signal, (done) => setTimeout(done, ms));
  /** The times between the frames of a window, in ms, over so many ms. A window that stands still gives what it had. Once it has given them, or is stopped, no frame of its own still counts. */
  const frames = (win, ms, signal, each = () => {}) => stoppable(signal, (done) => {
    const times = [];
    let first = null, last = 0, next = 0, over = false;
    const end = () => {
      over = true;
      clearTimeout(late);
      win.cancelAnimationFrame(next); // one that was asked for before the page was put away would come once it is back
      signal.removeEventListener("abort", end);
      done(times);
    };
    const late = setTimeout(end, ms + 5000);
    signal.addEventListener("abort", end, { once: true });
    const step = (t) => {
      if (over) return;
      if (first === null) first = t;
      else times.push(t - last);
      last = t;
      each(t);
      if (t - first < ms) next = win.requestAnimationFrame(step);
      else end();
    };
    next = win.requestAnimationFrame(step);
  });
  const round = (v) => Math.round(v * 10) / 10;
  /** The middle one of them and the slowest twentieth. */
  const told = (times) => {
    const all = [...times].sort((a, b) => a - b), at = (share) => all[Math.min(Math.floor(share * all.length), all.length - 1)] ?? null;
    return all.length ? { fps: Math.round(1000 / at(0.5)), middle: round(at(0.5)), slow: round(at(0.95)), longest: round(at(1)), frames: all.length } : { fps: 0, frames: 0 };
  };
  const card = () => {
    try {
      const gl = document.createElement("canvas").getContext("webgl"), more = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl ? String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
    } catch { return null; }
  };

  /** Opens a lab in `stage` and gives what it found, a line for each level. `step` is told of everything that is done. */
  async function test({ name, title, href }, stage, signal, step) {
    const lines = [];
    const before = { ...sessionStorage }; // the settings of the labs in this tab, which a lab in a frame shares
    const frame = make("iframe", { title, src: href, tabIndex: -1 });
    let page = null, ready = null, errors = [], restore = () => {};
    /** The page once it is there, and what loading.js keeps in it. */
    const look = () => {
      try { page = frame.contentDocument?.URL === "about:blank" ? null : frame.contentDocument; } catch { page = null; /* not a page of this site */ }
      if (page) ({ labReady: ready = null, labErrors: errors = [] } = frame.contentWindow);
      return page;
    };
    stage.replaceChildren(frame);
    try {
      const began = performance.now(), failed = () => page?.querySelector(".failed:not([hidden])");
      const other = () => page?.readyState === "complete" && !page.querySelector(".labbar .side, #lab-bar"); // a page of the list that is no lab, such as a benchmark, whose bar has no settings to hide
      while (!(look() && (ready || failed() || other())) && performance.now() - began < PATIENCE) await sleep(20, signal);
      step();
      if (!ready && other()) return [];
      const opened = Math.round(performance.now() - began), it = { lab: `${kit}/${name}`, title };
      if (!ready) return [{ ...it, opened: null, error: failed() ? "did not start" : `was not there after ${PATIENCE / 1000} s`, errors }];
      const win = frame.contentWindow, graphics = win.labGraphics, was = graphics?.get();
      if (graphics) restore = () => { if (graphics.get() !== was) graphics.set(was); };
      const all = asked.get("levels") === "all" && graphics ? graphics.levels : [was ?? null];
      [...page.querySelectorAll(".demo button")].find((it) => it.textContent.trim() === "Play")?.click(); // one that waits, or has been asked for less motion
      for (const level of all) {
        if (all.length > 1) graphics.set(level);
        const plays = () => ready.playing?.() ?? false;
        let found, away, tries = 0, news = 0, time = 0, gap = 0; // new pictures, how long the lab was at work, and its longest time without a new one, in ms
        const left = () => (away = true);
        document.addEventListener("visibilitychange", left, { signal });
        do { // a page that is put away draws nothing, so what was seen up to then is thrown away
          while (document.visibilityState === "hidden") await sleep(200, signal);
          away = false;
          await sleep(WARM, signal);
          step();
          let had = ready.drawn?.(), works = plays(), last = null, since = 0;
          news = time = gap = 0;
          found = told(await frames(win, SECONDS * 1000, signal, (t) => {
            const now = ready.drawn?.();
            // The rest that a lab takes before it starts over is no part of this, and everything else is: a lab that stands still while it should move is a slow one.
            if (last !== null && works && ready.drawn) {
              time += t - last;
              since += t - last;
              gap = Math.max(gap, since);
              if (now !== had) news++, since = 0;
            }
            if (!works) since = 0;
            had = now;
            works = plays();
            last = t;
          }));
        } while (away || (ready.drawn && plays() && time < SECONDS * 250 && ++tries < 3)); // it may only have been about to start over
        document.removeEventListener("visibilitychange", left);
        const seen = time >= SECONDS * 250; // one that stands still has nothing new to draw, and says nothing about the computer
        const pictures = seen ? Math.round((1000 * news) / time) : null;
        const canvas = [...page.querySelectorAll(".demo canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
        lines.push({ ...it, opened, asked: level, level: graphics?.now() ?? null, ...found, pictures, gap: seen ? round(gap) : null, pixels: canvas ? [canvas.width, canvas.height] : null, how: ready.how?.() ?? null });
        step();
      }
      restore();
      if (asked.has("controls")) await shake(page, signal, step);
      for (const line of lines) line.errors = errors;
      return lines;
    } finally {
      restore(); // while the frame is still there: only a page that is open can write
      frame.remove();
      for (const key of Object.keys(sessionStorage)) if (!(key in before)) sessionStorage.removeItem(key);
      for (const [key, value] of Object.entries(before)) sessionStorage.setItem(key, value);
    }
  }
  async function shake(page, signal, step) {
    for (const slider of page.querySelectorAll('.demo input[type="range"]')) {
      if (slider.disabled || !slider.isConnected) continue;
      const was = slider.value;
      for (const value of [slider.min, slider.max, was]) {
        slider.value = value;
        slider.dispatchEvent(new slider.ownerDocument.defaultView.Event("input", { bubbles: true }));
        await sleep(60, signal);
        step();
      }
    }
  }

  /** New pictures a second: those of the lab where it counts them, and otherwise as many as the browser could draw. */
  const rate = ({ fps = -1, pictures }) => Math.min(fps, pictures ?? Infinity);
  const good = (it) => !it.error && !it.errors.length && rate(it) >= GOOD;
  const words = (it) => (it.error ? ["", it.error] : [it.pictures == null ? `up to ${it.fps}` : String(rate(it)), `${it.slow} ms`]);
  function table(results) {
    const rows = [...results].sort((a, b) => rate(a) - rate(b)).map((it) => {
      const [fps, slow] = words(it);
      return make("tr", { className: good(it) ? "" : "low" }, make("td", { textContent: `${it.title}${it.errors.length ? `: ${it.errors.length} ${it.errors.length === 1 ? "error" : "errors"}, ${it.errors[0].slice(0, 160)}` : ""}` }), make("td", { textContent: fps }), make("td", { textContent: slow }), make("td", { textContent: it.level ?? "" }));
    });
    const head = make("tr", {}, ...["Lab", "Pictures a second", "Slowest twentieth", "Graphics"].map((it) => make("th", { textContent: it, scope: "col" })));
    return make("table", {}, make("thead", {}, head), make("tbody", {}, ...rows));
  }
  const save = ({ about, results }) => {
    const text = [about, ...results].map((it) => JSON.stringify(it)).join("\n");
    const link = make("a", { href: URL.createObjectURL(new Blob([`${text}\n`], { type: "application/jsonl" })), download: `${kit}-speed.jsonl` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  async function run() {
    const all = cards(), results = [];
    let joke = 0, wake = null, over = false;
    const off = new AbortController(), { signal } = off;
    const state = globalThis.labSpeed = { run: asked.get("speed"), step: 0, done: false, about: null, names: all.map(({ name }) => name), now: null, results };
    const step = () => state.step++;
    const [title, line, stage] = [make("h2", { id: "speed-title" }), make("p", { className: "fun", ariaHidden: "true" }), make("div", { className: "stage" })];
    const bar = make("progress", { max: all.length, value: 0 });
    const stop = make("button", { type: "button", textContent: "Stop" });
    const top = make("div", { className: "row" }, title, stop);
    const box = make("dialog", { className: "speedtest" }, top, bar, line, stage);
    box.setAttribute("aria-labelledby", title.id);
    bar.setAttribute("aria-label", "Labs tested");
    stop.addEventListener("click", () => box.close());
    box.addEventListener("close", () => { off.abort(); if (over) box.remove(); clearInterval(joke); wake?.release().catch(() => {}); for (const it of still) it.play().catch(() => {}); });
    const still = [...document.querySelectorAll("video")].filter((it) => !it.paused);
    for (const it of still) it.pause(); // the pictures of the list behind this would take their share
    let k = Math.floor(Math.random() * LINES.length);
    const fun = () => (line.textContent = `${LINES[k++ % LINES.length]}…`);
    joke = (document.documentElement?.dataset?.motion ?? (matchMedia("(prefers-reduced-motion: reduce)").matches && "less")) === "less" ? 0 : setInterval(fun, 2200);
    fun();
    document.body.append(box);
    title.textContent = "Measuring this screen";
    box.showModal();
    navigator.wakeLock?.request("screen").then((it) => (signal.aborted ? it.release() : (wake = it)), () => {}); // or a phone would go dark meanwhile
    let screen = 0;
    try {
      screen = told(await frames(window, 1000, signal)).fps;
      state.about = { kit, when: new Date().toISOString(), browser: navigator.userAgent, window: [innerWidth, innerHeight], pixelRatio: devicePixelRatio, rate: screen, processors: navigator.hardwareConcurrency ?? null, card: card(), seconds: SECONDS };
      for (const [i, it] of all.entries()) {
        state.now = it.name;
        title.textContent = `${i + 1} of ${all.length}: ${it.title}`;
        bar.value = i;
        results.push(...await test(it, stage, signal, step).catch((e) => {
          if (signal.aborted) throw e;
          return [{ lab: `${kit}/${it.name}`, title: it.title, error: String(e?.message ?? e), errors: [] }];
        }));
        step();
      }
    } finally {
      over = true;
      if (signal.aborted) box.remove(); // only now, or the lab in it could not put back what it had
    }
    state.done = true;
    clearInterval(joke);
    const fine = results.filter(good), counted = fine.filter((it) => it.pictures != null).length, could = fine.length - counted;
    title.textContent = `${counted} of ${results.length} had no error and ${GOOD} new pictures a second or more${could ? `, and ${could} could have had them` : ""}`;
    const kept = make("button", { type: "button", textContent: "Save the results" });
    kept.addEventListener("click", () => save(state));
    stop.textContent = "Close";
    line.className = "note";
    line.ariaHidden = null;
    line.textContent = `This screen shows ${screen} a second. “Up to” stands where a lab stood still or doesn't count its pictures: that is how often the browser could have drawn it. Where graphics is on automatic, each lab now starts at the level that it found here.`;
    top.insertBefore(kept, stop);
    bar.remove();
    stage.remove();
    box.append(table(results));
    stop.focus();
  }
  if (button && cards().length) {
    button.hidden = false;
    // One at a time: a test that was stopped has first put everything back.
    const start = async () => {
      button.disabled = true;
      try { await run(); } catch (e) { if (e?.message !== "stopped") throw e; } finally { button.disabled = false; }
    };
    button.addEventListener("click", start);
    if (asked.has("speed")) start();
  }
}
