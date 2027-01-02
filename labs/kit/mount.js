// A demo running in a page: mount(element, demo, options) gives a View, which is all that a page, a slide or the gallery has to know.
// It keeps to its element. It sets nothing global, asks nothing of the page's styles, and destroy() leaves nothing behind.

import { settle } from "./define.js";
import { play as sound } from "./effects.js";
import { connect } from "./line.js";
import { film } from "./later.js";
import { Turntable, draw as drawStill, within } from "./pictures.js";
import { CHOICES, LEVELS, Load, Pace, START, drawn } from "./quality.js";
import { stepOf } from "./run.js";
import { device, wake } from "./sound.js";
import { DEFAULT, PLAIN, SERIF, calm, themeOf } from "./style.js";
import { plain, write } from "./tex.js";
import { Units } from "./units.js";
import { taking, taken, word } from "./words.js";

// :where() has no weight of its own, so any rule of the page's wins over these.
const STYLE = `
:where(.qmkit-picture) { position: relative; width: 100%; height: 100%; overflow: hidden; }
:where(.qmkit-picture canvas) { display: block; width: 100%; height: 100%; touch-action: pan-y; }
:where(.qmkit-pin) { position: absolute; transform: translate(-50%, -50%); pointer-events: none; font: italic calc(19px * var(--qmkit-size, 1))/1 ${SERIF}; }
:where(.qmkit-notice) { position: absolute; inset: 0 0 auto; margin: 0; padding: 4px 8px; font: calc(14px * var(--qmkit-size, 1))/1.4 ${PLAIN}; }
:where(.qmkit-buttons) { position: absolute; left: 12px; right: 12px; bottom: 12px; display: flex; flex-wrap: wrap; gap: 8px; pointer-events: none; }
:where(.qmkit-buttons button) { pointer-events: auto; min-height: 44px; padding: 0 16px; font: 15px ${PLAIN}; color: inherit; background: none; border: 1px solid currentcolor; border-radius: 6px; cursor: pointer; }
:where(.qmkit-buttons.qmkit-tools) { top: 12px; bottom: auto; }
:where(.qmkit-buttons.qmkit-line) { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
:where(.qmkit-line button) { flex: none; white-space: nowrap; }
:where(.qmkit-shelves) { flex-wrap: wrap; column-gap: 28px; }
:where(.qmkit-shelf) { display: flex; gap: 8px; pointer-events: none; max-width: 100%; }
:where(.qmkit-shelf button) { white-space: nowrap; }
:where(.qmkit-ask) { align-self: center; margin-right: 4px; font: 15px/1.2 ${PLAIN}; opacity: 0.75; }
@media (max-width: 560px) { :where(.qmkit-ask) { flex: 1 0 100%; font-size: 13px; } :where(.qmkit-line .qmkit-ask) { display: none; } }
@media (max-width: 560px) { :where(.qmkit-buttons.qmkit-line) { gap: 3px; } :where(.qmkit-line button) { flex: 1 0 auto; padding: 0 3px; font-size: 13px; } }
:where(.qmkit-buttons button[aria-pressed="true"], .qmkit-buttons button.qmkit-main) { color: var(--qmkit-paper); background: var(--qmkit-ink); }
:where(.qmkit-buttons button:disabled, .qmkit-buttons button[aria-disabled="true"]) { opacity: 0.4; cursor: default; }
:where(.qmkit-buttons button.qmkit-hold) { touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
:where(.qmkit-buttons button.qmkit-sound) { width: 44px; margin-left: auto; padding: 0; display: grid; place-items: center; }
:where(.qmkit-sound svg) { width: 24px; height: 24px; fill: none; stroke: currentcolor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
:where(.qmkit-hint) { position: absolute; right: 12px; text-wrap: balance; max-width: min(300px, calc(100% - 24px)); padding: 10px 14px; font: 15px/1.4 ${PLAIN}; color: var(--qmkit-paper); background: var(--qmkit-ink); border-radius: 6px; pointer-events: none; transition: opacity 0.4s; }
:where(.qmkit-way) { position: absolute; left: 12px; max-width: min(340px, calc(100% - 24px)); box-sizing: border-box; padding: 5px 10px; font: 14px/1.35 ${PLAIN}; text-wrap: balance; color: var(--qmkit-ink); background: var(--qmkit-paper); border: 1px solid currentcolor; border-radius: 6px; opacity: 0.85; pointer-events: none; transition: opacity 0.4s; }
:where(.qmkit-held) { position: absolute; padding: 3px 9px; font: 15px/1.3 ${PLAIN}; white-space: nowrap; color: var(--qmkit-paper); background: var(--qmkit-ink); border-radius: 6px; pointer-events: none; }
:where(.qmkit-units) { position: absolute; right: 12px; padding: 3px 9px; font: 13px/1.35 ${PLAIN}; color: var(--qmkit-ink); background: var(--qmkit-paper); border: 1px solid currentcolor; border-radius: 6px; opacity: 0.75; pointer-events: none; }
:where(.qmkit-caption) { margin: 0.5em 0 0; font: calc(14px * var(--qmkit-size, 1))/1.45 ${PLAIN}; }
:where(.qmkit-slow) { position: absolute; inset: 0; margin: auto; height: fit-content; width: min(340px, calc(100% - 24px)); box-sizing: border-box; padding: 14px 16px; font: 15px/1.45 ${PLAIN}; text-align: center; text-wrap: balance; color: var(--qmkit-ink); background: var(--qmkit-paper); border: 1px solid var(--qmkit-ink); border-radius: 6px; }
:where(.qmkit-slow p) { margin: 0 0 10px; }
:where(.qmkit-slow button) { min-height: 44px; padding: 0 16px; font: inherit; color: inherit; background: none; border: 1px solid; border-radius: 6px; cursor: pointer; }
:where(.qmkit-picture, .qmkit-buttons, .qmkit-caption) [hidden], :where(.qmkit-notice)[hidden] { display: none; }`;

const make = (tag, name, parent, text) => {
  const e = document.createElement(tag);
  e.className = name;
  if (text !== undefined) e.textContent = text;
  parent?.append(e);
  return e;
};

/** One picture of a view, in an element of its own. */
class Shown {
  #gone = new AbortController();
  #pins = [];
  #size = "";
  constructor(view, element, name, { units = null, hands = true, notices = true, yaw = null, pitch = null, above = false, closer = 1, slide = null }) {
    const picture = view.demo.pictures[name];
    if (!picture) throw new RangeError(`lab ${view.demo.name}: its pictures are ${Object.keys(view.demo.pictures).join(", ")}, not "${name}"`);
    Object.assign(this, { view, picture, units, hands, slide, dirty: true, draws: 0, keep: {}, room: 0, head: 0, under: 0, fingers: new Map() });
    this.style = make("style", "", element, STYLE);
    this.box = make("div", "qmkit-picture", element);
    this.canvas = make("canvas", "", this.box);
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", picture.label ?? view.demo.title);
    this.drawn = picture.live(this.canvas, () => (this.dirty = true));
    if (picture.home) {
      this.table = Object.assign(new Turntable(picture), { yaw, pitch, closer, above: +above, goal: +above, touched: yaw !== null || pitch !== null });
    }
    this.turns = Boolean(this.table && !this.drawn.flat);
    this.notice = make("p", "qmkit-notice", this.box);
    this.notice.hidden = true;
    this.#dress(); // so that a light picture is not black until its first frame
    if (this.drawn.flat) {
      this.canvas.setAttribute("aria-label", picture.flatLabel ?? picture.label);
      if (notices && picture.flatNotice) this.#say(picture.flatNotice);
    }
    if (hands) this.#hands();
  }
  #say(text) {
    this.notice.textContent = text;
    this.notice.hidden = false;
  }
  /** A word that the first frame takes a while, unless something else is being said. */
  wait() {
    if (!this.notice.hidden) return;
    this.#say("Working it out…");
    this.waits = true;
    this.canvas.style.visibility = "hidden"; // one for WebGL is black until it is drawn on, also on a light page
  }
  #dress() {
    const { theme } = this.view;
    this.box.style.setProperty("--qmkit-ink", theme.ink);
    this.box.style.setProperty("--qmkit-paper", theme.paper);
    this.box.style.color = theme.ink;
    this.box.style.background = theme.paper;
    this.notice.style.color = theme.soft;
  }
  #hands() {
    const { canvas, picture, view, fingers } = this;
    const { signal } = this.#gone;
    const on = (type, f) => canvas.addEventListener(type, f, { signal });
    on("pointerdown", (e) => {
      if (e.pointerType === "touch") fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 2 && this.turns && this.busy === "loose") this.letGo?.(e);
    });
    for (const end of ["pointerup", "pointercancel"]) on(end, (e) => fingers.delete(e.pointerId));
    if (picture.hand) this.#hand(picture.hand, on);
    if (picture.touch) {
      const go = (e) => {
        const r = canvas.getBoundingClientRect();
        const { w, h } = this.#points();
        const t = picture.touch(((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h, { ...view.shown, w, h, end: view.end });
        if (t !== null) view.seek(t);
        return t !== null;
      };
      let held = false;
      let from = null; // where a finger landed that may mean the time, or to scroll the page
      canvas.style.cursor = picture.cursor ?? "crosshair";
      const hold = (e) => {
        held = go(e);
        if (!held) return;
        canvas.setPointerCapture(e.pointerId);
        view.hold(true);
      };
      on("pointerdown", (e) => {
        if (this.busy) return;
        if (e.pointerType === "touch") from = this.fingers.size > 1 ? null : e; // its tap comes as a click
        else hold(e);
      });
      on("pointermove", (e) => {
        if (held) return go(e);
        if (!from || e.pointerId !== from.pointerId) return;
        const [x, y] = [Math.abs(e.clientX - from.clientX), Math.abs(e.clientY - from.clientY)];
        if (Math.max(x, y) < STILL) return;
        from = null;
        if (x > y) hold(e); // sideways is along the time. Up or down is the page's, whatever comes after
      });
      on("click", (e) => go(e) && view.handled());
      for (const end of ["pointerup", "pointercancel"]) on(end, () => {
        if (held) view.handled();
        from = null;
        held = false;
        view.hold(false);
      });
      this.#keeps(() => held);
    }
    if (!this.turns || this.hands === "things") return;
    this.#two(on);
    canvas.tabIndex = 0;
    canvas.style.cursor = "grab";
    let from = null;
    on("pointerdown", (e) => {
      if (this.busy || this.fingers.size > 1) return void (from = null); // a hand of the picture's own took it, or it is one of two
      from = [e.clientX, e.clientY];
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
    });
    on("pointermove", (e) => {
      if (!from) return;
      this.#moved((from[0] - e.clientX) * 0.006, e.pointerType === "touch" ? 0 : (e.clientY - from[1]) * 0.005);
      from = [e.clientX, e.clientY];
    });
    on("wheel", (e) => { // two fingers on a trackpad that go apart, or the wheel with Ctrl. Without it the wheel is the page's
      if (!e.ctrlKey || !picture.closer) return;
      e.preventDefault();
      this.#moved(0, 0, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)));
    });
    for (const end of ["pointerup", "pointercancel"]) on(end, () => (from = null, canvas.style.cursor = "grab"));
    on("keydown", (e) => {
      if (e.defaultPrevented) return;
      const near = picture.closer && { "+": 1.2, "=": 1.2, "-": 1 / 1.2 }[e.key];
      if (near && !e.altKey && !e.ctrlKey && !e.metaKey) return e.preventDefault(), this.#moved(0, 0, near);
      const by = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.07], ArrowDown: [0, -0.07] }[e.key];
      if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.#moved(...by);
    });
  }
  /** While `held()`, a finger on the picture doesn't scroll the page. */
  #keeps(held) {
    for (const type of ["touchstart", "touchmove"]) this.canvas.addEventListener(type, (e) => held(e) && e.cancelable && e.preventDefault(), { signal: this.#gone.signal, passive: false });
  }
  /** Two fingers on a picture with depth: together they turn and tip it, and apart they bring it closer. What the first of them had begun is let go. */
  #two(on) {
    const { fingers, view, picture } = this;
    const now = () => {
      const [a, b] = [...fingers.values()];
      return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, apart: Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 20) };
    };
    let was = null;
    on("pointermove", (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size !== 2 || this.busy) return void (was = null);
      const is = now();
      if (was) {
        this.#moved((was.x - is.x) * 0.006, (is.y - was.y) * 0.006, picture.closer ? is.apart / was.apart : 1);
      }
      was = is;
    });
    for (const end of ["pointerup", "pointercancel"]) on(end, () => (was = null));
    this.#keeps((e) => e.touches?.length > 1 && !this.busy);
  }
  /** What a picture lets a hand do on it: draw, throw, aim. See `hand` in pictures.js. */
  #hand(hand, on) {
    const { canvas, view } = this;
    canvas.tabIndex = 0;
    canvas.style.cursor = hand.cursor ?? "crosshair";
    canvas.style.touchAction = "pan-y";
    const tell = (name, what) => {
      if (!hand[name] || !view.shown) return false;
      const state = { ...view.shown, params: view.params, ...this.#points(), hands: this.hands, slide: Boolean(this.slide), room: this.room, head: this.head, angle: this.angle, keep: this.keep, floor: (x, y) => this.#floor(x, y) };
      const took = hand[name](what, state, view);
      if (took !== false) this.dirty = true;
      return ["loose", "held"].includes(took) ? took : took !== false;
    };
    const spot = (e) => {
      const r = canvas.getBoundingClientRect();
      const { w, h } = this.#points();
      return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h, touch: e.pointerType === "touch" };
    };
    on("pointerdown", (e) => {
      if (this.busy || (e.button ?? 0) > 0 || (this.turns && this.fingers.size > 1)) return;
      this.busy = tell("down", spot(e));
      if (this.busy === true) view.handled();
      this.grip(this.busy && e);
      if (this.busy) canvas.setPointerCapture(e.pointerId);
      this.finger = e.pointerId;
    });
    on("pointermove", (e) => {
      if (this.busy ? e.pointerId !== this.finger : e.pointerType === "touch") return;
      const took = tell(this.busy ? "move" : "over", spot(e));
      if (this.busy) this.grip(e);
      if (!this.busy || took !== "held") return;
      this.busy = true; // a loose finger that has turned out to mean the picture
      view.handled();
    });
    const end = (name) => (e) => {
      if (!this.busy || e.pointerId !== this.finger) return;
      const loose = this.busy === "loose";
      this.busy = false;
      this.grip(null);
      if (tell(name, spot(e)) && loose && name === "up") view.handled();
    };
    this.letGo = (e) => (this.busy = false, this.grip(null), tell("cancel", spot(e)));
    on("pointerup", end("up"));
    on("pointercancel", end("cancel"));
    on("pointerleave", () => !this.busy && tell("leave", null));
    if (hand.zoom) {
      on("wheel", (e) => {
        if (!e.ctrlKey) return; // without it the wheel is the page's
        e.preventDefault();
        if (tell("zoom", { ...spot(e), by: Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)) }) !== false) view.handled();
      });
      let grown = 1; // Safari on a Mac has events of its own for a trackpad. On a phone they come with the fingers, which count already
      on("gesturestart", (e) => (e.preventDefault(), (grown = 1)));
      on("gesturechange", (e) => {
        e.preventDefault();
        if (this.fingers.size) return;
        if (tell("zoom", { ...spot(e), by: e.scale / grown }) !== false) view.handled();
        grown = e.scale;
      });
      let was = null;
      on("pointermove", (e) => {
        if (!this.fingers.has(e.pointerId)) return;
        this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
        if (this.fingers.size !== 2) return void (was = null);
        const [a, b] = [...this.fingers.values()];
        const is = { ...spot({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }), apart: Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 20) };
        if (this.busy) this.letGo(e); // what the first finger had begun
        if (was && tell("zoom", { ...was, by: is.apart / was.apart, dx: is.x - was.x, dy: is.y - was.y }) !== false) view.handled();
        was = is;
      });
      for (const one of ["pointerup", "pointercancel"]) on(one, () => (was = null));
      this.#keeps((e) => e.touches?.length > 1);
    }
    on("blur", () => (tell("leave", null), tell("lift", null)));
    on("keyup", (e) => tell("lift", e.key));
    // A finger that has taken hold of something must not scroll the page too. pointerdown comes first, so that is known by now.
    if (hand.scroll !== true) this.#keeps(() => this.busy === true);
    let pressed = null;
    on("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      // Held down, an arrow goes on moving. Any other key does its thing once, and must not scroll the page meanwhile.
      const again = e.repeat && !e.key.startsWith("Arrow");
      if (again ? e.key !== pressed : !tell("key", e.key)) return;
      if (!again) view.handled();
      pressed = e.key;
      e.preventDefault();
    });
  }
  /** The point of the floor that shows at a point of a picture with depth, or null. */
  #floor(x, y) {
    const { w, h } = this.#points();
    return this.drawn.floor?.(x / w, y / h) ?? null;
  }
  /** A hand turns it, or brings it closer. */
  #moved(dx, dy, by = 1) {
    const { moved } = this.view;
    this.turn(dx, dy);
    if (by !== 1) this.nearer(by);
    this.table.touched = true;
    if (!moved) this.view.looked();
    this.view.handled();
  }
  turn(dx, dy) {
    if (this.table?.turn(dx, dy)) this.dirty = true;
  }
  /** Where a finger has hold of the picture, or null. What it sets there is written beside it, because it lies over the thing itself. */
  grip(e) {
    if (!e || e.pointerType !== "touch") {
      this.held?.tag?.remove();
      this.held = null;
    } else this.held = { had: this.view.params, tag: null, ...this.held, x: e.clientX, y: e.clientY };
  }
  #beside() {
    const { held, view, canvas } = this;
    const { params, demo, units } = view;
    const words = Object.entries(demo.params).filter(([name, p]) => p.kind === "range" && params[name] !== held.had[name])
      .map(([, p], i, all) => plain(units.text(p, params[all[i][0]], params))).filter(Boolean).join(", ");
    if (!words) return;
    held.tag ??= make("div", "qmkit-held", this.box);
    held.tag.textContent = words;
    const r = canvas.getBoundingClientRect();
    const [x, y, wide] = [held.x - r.left, held.y - r.top, held.tag.offsetWidth];
    const over = y > 84; // a fingertip's height above it, or at its side where there is no room for that
    const left = over ? x - wide / 2 : x > r.width / 2 ? x - wide - 44 : x + 44;
    held.tag.style.left = `${Math.min(Math.max(left, 4), Math.max(r.width - wide - 4, 4)).toFixed(0)}px`;
    held.tag.style.top = `${Math.max(over ? y - 80 : y - 14, 4).toFixed(0)}px`;
  }
  /** Brings it `by` times as close. */
  nearer(by) {
    if (this.table?.nearer(by)) this.dirty = true;
  }
  #points() {
    const [cw, ch] = [this.canvas.clientWidth, this.canvas.clientHeight];
    const w = this.units ?? cw;
    return { w, h: (w * ch) / Math.max(cw, 1) };
  }
  /** How this picture is drawn on a level of quality.js, on the screen that the page is on now. */
  fineness(level) {
    const { picture: { dense, words } } = this;
    return drawn(level, { screen: devicePixelRatio || 1, dense, words });
  }
  /** Its width and height in pixels, by how finely it is drawn. */
  #across({ pixels }) {
    return [this.canvas.clientWidth, this.canvas.clientHeight].map((v) => Math.max(1, Math.round(v * pixels)));
  }
  /** The size that it has on the screen of a computer that keeps up, which is what a picture or a film of it gets, whatever the level is here. */
  get usual() {
    return this.#across(this.fineness(START));
  }
  tick(seconds) {
    const { canvas, table, picture, view } = this;
    const fine = this.fineness(view.level);
    this.coarse = fine.coarse;
    const [width, height] = this.#across(fine);
    if (canvas.width !== width || canvas.height !== height) {
      Object.assign(canvas, { width, height });
      this.dirty = true;
      view.resized();
    }
    if (table?.advance(seconds)) this.dirty = true;
    if (view.playing && this.turns && picture.spin && table.yaw !== null) this.turn(seconds * picture.spin, 0);
    if (this.dirty && view.shown) this.draw();
    else this.drew = false;
  }
  draw() {
    const { canvas, view, table, picture } = this;
    const { w, h } = this.#points();
    if (!w || !h) return; // nothing to see yet, so it stays due
    this.dirty = false;
    this.drew = true;
    if (this.waits) {
      this.waits = !(this.notice.hidden = true);
      canvas.style.visibility = "";
    }
    // One row of buttons or several, as they fit: the page keeps clear of what they really take.
    const taken = (row) => (row.offsetHeight || 44) + 6;
    const kept = (high) => Math.min((high * w) / canvas.clientWidth, 0.4 * h);
    if (this.bar) this.head = kept(taken(this.bar));
    if (this.row) this.room = kept((this.under = taken(this.row)));
    const state = { ...view.shown, w, h, theme: view.theme, keep: this.keep, still: false, hands: this.hands, slide: Boolean(this.slide), room: this.room, head: this.head, ratio: canvas.width / w, coarse: this.coarse };
    if (table) {
      state.home = picture.home(w / h, state);
      state.angle = this.angle = table.angles(state.home); // a hand is told the one that it sees
    }
    this.slide?.begin(state);
    const pins = (taking(this.slide, () => this.drawn.draw(state)) ?? []).filter((pin) => !this.#handed(pin, state));
    if (this.held) this.#beside();
    if (!this.drawn.lost) this.draws++;
    this.placed?.(); // what stands over the buttons, now that their height is known
    if (this.drawn.failed && this.notice.hidden) this.#say("This picture's graphics did not start in this browser.");
    const size = `${this.units ? (canvas.clientWidth / this.units).toFixed(4) : 1} ${view.theme.name}`;
    if (size !== this.#size) {
      this.#size = size;
      this.box.style.setProperty("--qmkit-size", size.split(" ")[0]);
      this.#dress();
    }
    // Words in the picture keep clear of a notice, which lies along the top.
    const under = this.notice.hidden || !pins.length ? 0 : this.notice.offsetTop + this.notice.offsetHeight;
    pins.forEach(({ text, at: [x, y] }, i) => {
      const pin = (this.#pins[i] ??= make("span", "qmkit-pin", this.box, text));
      if (pin.textContent !== text) pin.textContent = text;
      pin.hidden = Math.min(x, y, 1 - x, 1 - y) < 0;
      pin.style.left = `${(100 * x).toFixed(2)}%`;
      pin.style.top = under ? `max(${(100 * y).toFixed(2)}%, ${under}px + 0.6em)` : `${(100 * y).toFixed(2)}%`;
    });
    this.#pins.splice(pins.length).forEach((pin) => pin.remove());
    this.seen?.(canvas, pins, state); // while it is being recorded
  }
  /** Whether a slide writes this pin. */
  #handed({ text, at: [x, y] }, { w, h }) {
    return taking(this.slide, () => {
      if (!taken(text)) return false;
      if (Math.min(x, y, 1 - x, 1 - y) >= 0) word({ textAlign: "center", textBaseline: "middle", globalAlpha: 1 }, text, text, x * w, y * h);
      return true;
    });
  }
  destroy() {
    this.#gone.abort();
    this.drawn.destroy();
    this.canvas.width = this.canvas.height = 1; // some browsers hold on to a canvas's pixels for a while
    this.style.remove();
    this.box.remove();
  }
}

/**
 * Runs `demo` in `element`, which needs a size of its own. The options, all of them optional:
 *   params     settings to start from, by name; the rest start as the demo has them
 *   time       a time to stand at, in the demo's own unit. Without it the demo plays
 *   play       whether it plays. False where the reader has asked for less motion
 *   speed      how fast it plays, against its usual pace
 *   seed       a whole number: the same settings and time then always give the same picture. What the settings leave to the device,
 *              the backend and the grid, is then the same on every device too
 *   theme      "dark", "light" or any other style of style.js, or an object of your own with its colours
 *   picture    which of the demo's pictures; "stage", the main one, if left out
 *   units      how many points wide the picture is laid out, so that its words grow and shrink with it. Without it a point is a CSS
 *              pixel and words keep their size
 *   system     the units that its numbers are shown in, for a demo that has a choice: "natural", "usual", "si" or "atomic", which units.js explains
 *   scale      what a 1 of the demo stands for in them, one of `demo.units.scales` by its id
 *   as         { width: "fwhm" }: which convention its numbers are in, where books differ, which conventions.js explains
 *   yaw, pitch, above   where a picture that can be turned is seen from, in radians, and from straight above
 *   hands      false to leave pointers and keys alone, "things" to leave them alone but on what the picture itself lets a hand do
 *   slide      what writes the picture's words in its place, for a slide: see words.js and deck.js. A picture that knows it is on a slide leaves out what a slide has of its own, such as a slider
 *   buttons    true for the demo's own buttons on the picture
 *   caption    true for a sentence under it that says what is going on
 *   sound      true to start with the sound on, for a demo that has any: it is heard from the reader's first press on the page. Without it
 *              the demo is silent until its sound button is pressed, and with false it has no such button
 *   hint       true for a few words, soon gone, that a demo which needs its sound is best with the sound on
 *   watch      the element whose being on screen keeps it running, if not `element`
 *   worker     false to keep heavy work on the page's own thread
 *   quality    how finely it is drawn: "lowest", "low", "medium" or "high", which quality.js explains, or "auto", which goes by how fast the frames come on this computer
 *   known      what "auto" found here before, `{ level, vain }`: see `view.found`
 */
export function mount(element, demo, options = {}) {
  return new View(element, demo, options);
}

const NOTES = 24; // that start in one frame at most
const STILL = 10; // points that a finger may wander before it means anything
const SOON = 400; // milliseconds that a first frame may take before a word says that it is on its way
const HINT = 8; // seconds that the words about sound stay, unless a press comes first
/** Some of a list, evenly picked, if it is longer than `most`. */
const thin = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / most)]));

export class View {
  #shown = [];
  #heard = new Map();
  #gone = new AbortController();
  #post;
  #busy = false;
  #due = {}; // what to tell the run next: set, seed, reset, acts
  #took = false; // whether the last thing it was told was news, and not a time to go to
  #goal = null; // the time to be at, while it is not
  #pinned = null; // a time asked for while it stands still, which a change of settings does not lose
  #at = 0; // the time the run itself has got to, which shows only once it is where it should be
  #seed; // what each start goes by, or null for another sample every time
  #off; // whether the run may be in a worker
  #probe = null; // the time to stay at whatever is set, in units of clock.real where the demo has them
  #real = 1; // how many of those go into one unit of the clock
  #raw = false; // whether the time to stay at still counts in the clock's unit, because no answer has said how long that is
  #unsown = false; // whether the sample to keep to at that time is the first one, which has not come yet
  #sought = null; // the time that the last message sent it to, if that was its goal and not a stop on the way
  #turned = -Infinity; // when a setting last changed
  #rough = null; // the settings that a quick look has taken the place of
  #acts = null; // what it was told to do last
  #owed = 0; // time played that the run has not been given yet
  #rest = 0;
  #held = false;
  #waiting = [];
  #sounds = false;
  #choice; // of the levels of quality.js, or "auto"
  #pace = null; // what finds the level where that is left to the computer
  #known; // and what it found last, here or on another visit
  #units;
  #load = new Load(); // whether the sums are what takes the time
  #news = null; // when the last frame of a run that plays came
  #slow = 0; // judgements in a row in which a new frame took longer than the demo can do with, or Infinity once the reader has said to go on
  #judged = 0; // the last judgement that #slow has counted
  #busiest = 0; // milliseconds since the last frame with something new in it
  #first; // the settings that the demo opens with
  #handled = false; // whether a hand has done something on the picture
  #speed = 1;
  #leapt = false; // whether the frame on its way is of a time that was gone to, and not played up to
  constructor(element, demo, { params = {}, time = null, play, seed = null, speed = 1, theme = DEFAULT, picture = "stage", watch = element, worker: off = true, sound: loud = null, hint = false, quality = "auto", known = {}, system, scale, as, ...look } = {}) {
    this.demo = demo;
    const { hear, needed, setting } = demo.sound ?? {};
    this.params = settle(demo, setting ? { [setting]: loud ? "on" : "off", ...params } : params);
    this.theme_ = themeOf(theme);
    this.#units = new Units(demo, { system, scale, as });
    this.playing = time === null && (play ?? !calm());
    this.shown = null;
    this.t = 0;
    this.end = demo.clock.end ?? Infinity;
    this.pace = 0;
    this.speed = speed;
    this.using = null; // what works it out, `backend` and `grid`, and `why` if that is not what the settings ask for
    this.took = 0; // milliseconds that the last frame took to work out
    this.worked = false; // whether something has been done to this run by hand, which its settings and seed do not tell
    this.element = element;
    this.#choice = named(quality);
    this.#known = LEVELS.includes(known.level) ? known : { level: START };
    this.level = quality === "auto" ? this.#known.level : quality;
    this.#seed = seed;
    this.#off = off;
    this.#pinned = time;
    this.#post = connect(demo, (m) => this.#receive(m), off);
    this.main = this.show(element, picture, look);
    if (quality === "auto") this.#follow();
    if (look.buttons) {
      const { row, bar } = buttons(this, this.main.box, this.#gone.signal, loud !== false);
      this.main.row = row;
      if (bar) this.main.bar = bar;
    }
    if (this.main.picture.numbers && demo.units) ownUnits(this); // with or without buttons, since it says what the numbers mean
    if (look.hints && look.buttons && look.hands !== false) hintOf(this, this.#gone.signal);
    if (look.caption) {
      const p = make("p", "qmkit-caption", element);
      this.main.box.style.height = "auto";
      this.main.box.style.flex = "1 1 0";
      const was = element.style.cssText;
      Object.assign(element.style, { display: "flex", flexDirection: "column" });
      for (const type of ["frame", "units"]) this.on(type, () => write(p, this.story));
      this.#gone.signal.addEventListener("abort", () => (p.remove(), (element.style.cssText = was)));
    }
    // A browser lets nothing sound before a press, so until then it only waits for one.
    this.#sounds = Boolean(loud && hear);
    if (this.sound) for (const type of ["pointerup", "keydown"]) addEventListener(type, () => this.sound && wake(), { signal: this.#gone.signal, capture: true });
    if (this.sound && globalThis.navigator?.userActivation?.hasBeenActive) wake();
    this.#tell("sound");
    if (hint && needed && (!setting || this.params[setting] === "on")) tellOfSound(this.main, this.#gone.signal);
    this.#due.open = { name: demo.name, params: this.params, seed, fixed: seed !== null };
    this.#ask();
    this.#watch(watch);
    if (look.buttons) tellOfLevel(this, this.#gone.signal);
    if (!this.shown && look.notices !== false) {
      const late = setTimeout(() => this.shown || this.main.wait(), SOON);
      this.#gone.signal.addEventListener("abort", () => clearTimeout(late));
    }
  }

  // --- what a page does with it ---------------------------------------------------------------------------------------------
  /** Another picture of the same run, in another element: a chart beside the text, say. */
  show(element, picture = "stage", look = {}) {
    const it = new Shown(this, element, picture, look);
    this.#shown.push(it);
    return it;
  }
  /**
   * Changes some settings, by name. The run takes them in its stride or starts again, as the demo has it. `time` is where to be
   * with them, for a picture that stands still.
   */
  set(params, { time = null } = {}) {
    const now = settle(this.demo, params, this.params);
    const changed = Object.keys(now).filter((name) => now[name] !== this.params[name]);
    this.params = now;
    if (changed.length) {
      // The run settles these changes again. Send the final values of settings that a changed pick brings,
      // even if they did not change here: a preset may explicitly keep the previous value instead.
      const sent = new Set(changed);
      for (const name of changed) for (const brought of Object.keys(this.demo.params[name].brings?.(now[name]) ?? {})) sent.add(brought);
      this.#due.set = { ...this.#due.set, ...Object.fromEntries([...sent].map((name) => [name, now[name]])) };
    }
    if (changed.length) {
      this.#turned = performance.now();
      this.#news = null;
      this.#pace?.pause(400); // what a new setting takes to work out says nothing about the picture
    }
    if (changed.includes(this.demo.sound?.setting)) this.#tell("sound");
    if (time !== null) this.#goal = this.#pinned = Math.max(time, 0);
    this.#ask();
  }
  play() {
    if (this.#probe !== null) this.probe(null);
    this.#pinned = this.#goal = null;
    this.#turnTo(true);
  }
  pause() {
    this.#turnTo(false);
  }
  /** Stands still and moves on by `n` steps of the demo's own, or back. */
  step(n = 1) {
    this.pause();
    return this.seek((this.#pinned ?? this.t) + n * stepOf(this.demo, this.end));
  }
  /** Goes to a time, in the demo's own unit. The promise is kept once that is on the screen. */
  seek(t) {
    this.#goal = Math.min(Math.max(t, 0), this.end);
    if (!this.playing) this.#pinned = this.#goal;
    if (this.#probe !== null) [this.#probe, this.#raw] = [this.#goal * this.#real, !this.shown];
    this.#owed = this.#rest = 0;
    this.#ask();
    return this.settled();
  }
  /**
   * Stays at a time. Whatever is set from now on, the picture goes on showing that time, worked out anew from the start with the same
   * chances. Where a clock counts passes or periods whose length the settings change, it is the time itself that stays, in units of
   * `demo.clock.real`: with `real` that is also what `t` is in. Without `t` it is the time now, and null lets go, as `play()` does.
   */
  probe(t = this.t, { real = false } = {}) {
    if (t === null) {
      if (this.#probe === null) return;
      this.#probe = null;
      this.#pinned = this.t;
      for (const name of Object.keys(this.demo.clock.quick ?? {})) this.#due.set = { [name]: this.params[name], ...this.#due.set };
      this.#rough = null;
      this.#unsown = false;
      this.#sow(this.#seed);
    } else {
      if (this.#probe === null) {
        if (this.shown) this.#sow(this.#seed ?? this.seed);
        else this.#unsown = true;
      }
      this.pause();
      this.#probe = Math.max(real ? t : t * this.#real, 0);
      this.#raw = !real && !this.shown;
      this.#goal = Math.min(this.#probe / this.#real, this.end);
      this.#pinned = null;
    }
    this.#tell("play");
    this.#ask();
  }
  /** The time it stays at, in the unit of `demo.clock.real` or else of its clock. Null while it does not. */
  get probing() {
    return this.#probe;
  }
  /** The settings with what this device made of an "auto", so that they give the same elsewhere too. */
  get resolved() {
    return Object.fromEntries(Object.entries(this.params).map(([name, v]) => [name, (v === "auto" && this.using?.[name]) || v]));
  }
  /** How many of `demo.clock.real.unit` one unit of the clock is with these settings: 1 for a clock that counts the time itself. */
  get real() {
    return this.#real;
  }
  /** How far it is on its way to the time that it should show, from 0 to 1. */
  get progress() {
    return this.#goal ? Math.min(this.#at / this.#goal, 1) : 1;
  }
  #sow(seed) {
    if (this.#due.open) this.#due.open.seed = seed;
    else this.#due.seed = seed;
  }
  /** The whole number that the run which shows started from. With it, `seed` gives the same run again. */
  get seed() {
    return this.shown?.sample ?? null;
  }
  /** Back to the start; with no seed, another sample. A `seed` given here is kept to from now on, and null goes back to another each time. */
  reset({ seed } = {}) {
    if (seed !== undefined) {
      this.#seed = seed;
      (this.#due.open ?? this.#due).fixed = seed !== null;
    }
    this.#unsown = false;
    // Another sample at a time that it stays at is one sample too, whatever is set after it.
    if (this.#probe !== null && this.#seed === null) this.#sow(Math.floor(Math.random() * 2 ** 32));
    else if (seed !== undefined) this.#sow(seed);
    this.#due.reset = true;
    this.#goal = null;
    this.#pinned = this.playing || this.#probe !== null ? null : 0;
    this.#owed = this.#rest = 0;
    this.#ask();
  }
  /** One of the things this demo's simulation can be told to do. */
  act(name, ...rest) {
    (this.#due.acts ??= []).push([name, ...rest]);
    this.#ask();
  }
  /** Brings everything back to how the demo opens: its settings, its time, and where it is seen from. Only its sound stays as it is. */
  restore() {
    const { sound } = this.demo;
    const { [sound?.setting]: _, ...first } = settle(this.demo, {});
    this.probe(null);
    this.set(first);
    this.look({ yaw: null, pitch: null, above: 0, closer: 1 });
    this.speed = 1;
    this.reset();
    if (!calm()) this.play();
  }
  /** How fast it plays, against its usual pace. */
  get speed() {
    return this.#speed;
  }
  set speed(v) {
    if (v === this.#speed) return;
    this.#speed = v;
    this.#tell("speed");
  }
  /** Whether `restore()` would bring back anything that can be told from here. */
  get moved() {
    const { table } = this.main;
    this.#first ??= Object.entries(settle(this.demo, {})).filter(([name]) => name !== this.demo.sound?.setting);
    return this.worked || this.speed !== 1 || this.#probe !== null || this.#first.some(([name, value]) => value !== this.params[name]) || Boolean(table && (table.touched || table.goal || table.closer > 1));
  }
  /** A hand has done something on the picture: it tells "hand" the first time. */
  handled() {
    if (this.#handled) return;
    this.#handled = true;
    this.#tell("hand");
  }
  /** While a hand is on the time, playing waits. */
  hold(on) {
    this.#held = on;
  }
  /** While a button of the demo's is held down, time runs even if it stood still. */
  press(on) {
    if (on && this.#probe !== null) this.probe(null);
    this.pressed = on;
  }
  /** Turns the picture by these angles, in radians. */
  turn(yaw, pitch = 0) {
    this.main.turn(yaw, pitch);
  }
  /** Looks from given angles, in radians, with `above` from 0 to 1 on the way to straight above, and `closer` times as close. */
  look({ yaw, pitch, above, closer }) {
    const { table } = this.main;
    if (!table) return;
    if (yaw !== undefined) table.yaw = yaw;
    if (pitch !== undefined) table.pitch = pitch;
    if (closer !== undefined) table.closer = closer;
    if (yaw !== undefined || pitch !== undefined) table.touched = (yaw ?? null) !== null || (pitch ?? null) !== null;
    if (above !== undefined) table.above = table.goal = Math.min(Math.max(+above, 0), 1);
    this.main.dirty = true;
    this.looked();
  }
  /** Glides to the view from straight above, or back. */
  fromAbove(on) {
    if (this.main.table) this.main.table.goal = on ? 1 : 0;
    this.looked();
  }
  /** It may be seen from elsewhere than it starts with, or from there again, and no frame of the run tells of that while it stands still. */
  looked() {
    this.#tell("look");
  }
  get theme() {
    return this.theme_;
  }
  set theme(name) {
    this.theme_ = themeOf(name);
    this.resize();
    this.#tell("theme");
  }
  /** The units that its numbers are shown in: a Units of units.js. It takes `{ system, scale, as }`, by their ids. */
  get units() {
    return this.#units;
  }
  set units(choice) {
    const next = new Units(this.demo, choice);
    const { asked } = this.#units;
    if (JSON.stringify(next.asked) === JSON.stringify(asked)) return;
    this.#units = next;
    this.#tell("units");
  }
  /** How finely it is drawn, as the option of that name has it. `level` is the level that it has now. */
  get quality() {
    return this.#choice;
  }
  set quality(name) {
    this.#choice = named(name);
    this.#pace = null;
    this.level = name === "auto" ? this.#known.level : name;
    if (name === "auto") this.#follow();
    this.resize();
    this.#tell("quality");
  }
  /** Forgets what "auto" has found, as on another graphics card, and lets it find its level anew. A level that somebody chose stays. */
  forget() {
    this.#known = { level: START };
    this.quality = this.#choice;
  }
  /** What "auto" has found on this computer, for the option `known` of another visit, or null while it hasn't yet. */
  get found() {
    const { settled, level, vain } = this.#pace ?? {};
    return settled ? { level, ...(vain && { vain: Math.round(vain) }) } : null;
  }
  /**
   * Why no other level would help here, or null: "one" where all levels are the same on this screen, "sums" where working it out takes the time and not drawing it, and "tried" where coarser pictures
   * came no faster. A level that somebody has chosen can always be changed, so then it is null but for the first.
   */
  get settledBy() {
    const all = this.#shown.map((it) => new Set(LEVELS.map((level) => JSON.stringify(it.fineness(level)))));
    if (all.every(({ size }) => size === 1)) return "one";
    if (this.#choice !== "auto") return null;
    return this.#load.sums ? "sums" : this.#pace?.settled && this.#pace.vain ? "tried" : null;
  }
  #follow() {
    const same = (a, b) => JSON.stringify(this.main.fineness(a)) === JSON.stringify(this.main.fineness(b));
    this.#pace = new Pace({ ...this.#known, same });
  }
  /** A picture has another size: its first frames say nothing. */
  resized() {
    this.#pace?.pause(300);
  }
  /** Lets the frames say whether the level is right, while there is something new in them and nobody records them. */
  #measure(ms) {
    if (!this.playing) {
      this.#news = null; // the time that it stands still is none that it takes
      this.#load.clear();
    } else if (this.#news !== null) this.#load.turn(ms);
    this.#busiest = this.main.drew ? 0 : this.#busiest + ms;
    if (!this.#pace) return;
    if (this.#busiest > 250 || this.main.seen || this.#load.sums) return this.#pace.pause(100); // and what came before that is no part of what comes after
    const { settled, vain } = this.#pace;
    const moved = this.#pace.frame(ms);
    if (moved) {
      this.level = this.#pace.level;
      this.resize();
    }
    this.#known = this.found ?? this.#known;
    if (moved || this.#pace.settled !== settled || this.#pace.vain !== vain) this.#tell("quality");
  }
  /** Notes how long a new frame of the run took, against the time since the last one, while it plays. */
  #weigh(took, plays) {
    const [was, now] = [this.#news, performance.now()];
    this.#news = plays ? now : null;
    if (!plays || was === null || this.main.seen) return this.#load.clear(); // a film keeps the size that it began with
    const changed = this.#load.news(now - was, took, Boolean(this.#post.apart?.()));
    this.#tooSlow();
    if (!changed) return;
    if (this.#load.sums && this.#pace && this.level !== START) { // no level helps, so it gets neither the plainest picture nor the dearest
      this.#known = { level: START };
      this.level = START;
      this.#follow();
      this.resize();
    }
    this.#tell("quality");
  }
  /** Stops a demo that this computer is too weak for, says so and offers to go on anyway. Only one that has a `limit`, and only with its buttons. */
  #tooSlow() {
    const { gap, judged } = this.#load, { limit } = this.demo;
    if (!limit || !this.main.row || judged === this.#judged) return;
    this.#judged = judged;
    this.#slow = gap > limit ? this.#slow + 1 : Math.max(0, this.#slow - 1);
    if (this.#slow !== 2) return;
    this.#slow = Infinity; // it asks once
    this.pause();
    const { main } = this;
    const box = make("div", "qmkit-slow", main.box);
    box.setAttribute("role", "status");
    make("p", "", box, `This computer is slow for this lab: a new moment of it takes about ${gap < 1950 ? (gap / 1000).toFixed(1) : Math.round(gap / 1000)} seconds. What it shows is still right.`);
    const go = make("button", "", box, "Go on anyway");
    go.type = "button";
    go.addEventListener("click", () => this.play(), { signal: this.#gone.signal });
    const off = this.on("play", () => {
      if (!this.playing) return;
      off();
      box.remove();
    });
  }
  /** Whether it is heard. Switch it on from a press of the reader's, because browsers let nothing sound before one. */
  get sound() {
    const { setting } = this.demo.sound ?? {};
    return setting ? this.params[setting] === "on" : this.#sounds;
  }
  set sound(on) {
    const { setting } = this.demo.sound ?? {};
    if (setting) {
      if (on) wake();
      return this.set({ [setting]: on ? "on" : "off" });
    }
    this.#sounds = Boolean(on && this.demo.sound?.hear);
    if (this.#sounds) wake();
    this.#tell("sound");
  }
  /** Draws again at the size it has now. It looks at its size by itself on every frame, so this is seldom needed. */
  resize() {
    for (const it of this.#shown) it.dirty = true;
  }
  /** The numbers behind the picture, by name. */
  get readings() {
    return this.shown ? this.demo.readings(this.shown.frame, this.shown.params) : {};
  }
  /** One or two sentences on what is going on. */
  get caption() {
    return plain(this.story);
  }
  /** The same as the lab has it, with LaTeX between dollar signs where it has formulas. */
  get story() {
    return (this.shown && this.demo.tell(this.shown.frame, this.shown.params, this.#units.say).story) || this.demo.title;
  }
  /** What shows now as SVG text, at any size and on either theme. */
  still({ theme = this.theme, ...rest } = {}) {
    const { yaw, pitch, above, closer } = this.main.table ?? {};
    return drawStill(this.demo, this.shown, { picture: this.#pictured, yaw, pitch, above, closer, ...rest, theme: themeOf(theme) });
  }
  /** What shows now as a PNG picture of any size in pixels, in a Blob: see `picture` in film.js. */
  async picture(options) {
    if (!this.shown) await this.#begun(); // a slow demo has its first picture a moment after it is mounted
    const now = [this.demo, this.shown, this.#looks(options)];
    return (await film()).picture(...now);
  }
  /**
   * A film of this run from its start, or the frames of one: see `film` in film.js for the options. It is worked out frame by frame from
   * the settings and the seed, so none is dropped, and nothing leaves the page. What shows here waits meanwhile.
   */
  async film(options) {
    if (!this.shown) await this.#begun(); // the first answer says which sample this is
    const { playing } = this;
    this.pause();
    const stop = new AbortController(); // for whoever asked, and for the end of this view
    for (const signal of [options?.signal, this.#gone.signal]) {
      if (signal?.aborted) stop.abort(signal.reason);
      signal?.addEventListener("abort", () => stop.abort(signal.reason), { signal: stop.signal });
    }
    try {
      const now = { params: this.resolved, seed: this.seed ?? undefined, speed: this.speed, worker: this.#off, ...this.#looks(options), signal: stop.signal };
      return await (await film()).film(this.demo, now);
    } finally {
      if (playing && !this.gone) this.play();
      stop.abort(); // so that nothing goes on listening
    }
  }
  /** Films what shows from now on, whatever a hand does with it, until `stop()`: see `recording` in film.js. */
  async record(options) {
    return (await film()).recording(this, { ...options, gone: this.#gone.signal });
  }
  async #begun() {
    await this.settled();
    if (!this.shown) throw new Error(`lab ${this.demo.name}: the view was destroyed before it had a picture`);
  }
  get #pictured() {
    return Object.keys(this.demo.pictures).find((name) => this.demo.pictures[name] === this.main.picture);
  }
  #looks({ theme = this.theme, ...rest } = {}) {
    const { main: { table } } = this;
    return { picture: this.#pictured, ...within(...this.main.usual), ...(table && { yaw: table.yaw, pitch: table.pitch, above: table.above, closer: table.closer }), ...rest, theme: themeOf(theme) };
  }
  /**
   * Calls `f(view)` on each "frame", on each "play" for starts and stops, on "way" while it works towards a time, on "sound", "theme", "units" and "quality" when
   * those are changed, on "look" when it is no longer seen from where it starts, or is again, on "hand" once a hand has done something on the picture, and on "gone" when it is destroyed. Returns what stops the calls.
   */
  on(type, f) {
    if (!this.#heard.has(type)) this.#heard.set(type, new Set());
    this.#heard.get(type).add(f);
    return () => this.#heard.get(type).delete(f);
  }
  /** A promise kept once everything asked for so far has been worked out and drawn, or the view has been destroyed. */
  settled() {
    if (this.gone) return Promise.resolve();
    return new Promise((done) => {
      this.#waiting.push(done);
      this.#rested();
    });
  }
  /** Whether it has been destroyed. */
  get gone() {
    return this.#gone.signal.aborted;
  }
  destroy() {
    if (this.gone) return;
    this.#gone.abort();
    this.#post.close();
    for (const it of this.#shown) it.destroy();
    this.#tell("gone");
    this.#heard.clear();
    this.#waiting.splice(0).forEach((done) => done());
  }

  // --- how it works ---------------------------------------------------------------------------------------------------------------
  #tell(type) {
    for (const f of this.#heard.get(type) ?? []) f(this);
  }
  #turnTo(playing) {
    if (this.playing === playing) return;
    this.playing = playing;
    this.#owed = 0;
    this.#tell("play");
  }
  /** Gives the run what is due, if it is free: one message is on its way at a time, and what piles up meanwhile goes as one. */
  #ask() {
    if (this.#busy || this.#gone.signal.aborted) return;
    // Settings that change on every frame, as in a slide's glide, take turns with the way to a time, or it would never get there.
    // So do settings that change while it plays, and with what a hand does time goes on in the same message: moves come faster than frames.
    const onward = this.#goal === null ? this.#took && this.#owed > 0 && !this.#due.reset : !this.#due.reset && (this.#probe === null ? this.#took : this.#keepsOn());
    const message = onward ? {} : this.#due;
    if (!onward) this.#due = {};
    this.#took = Boolean(Object.keys(message).length);
    this.#sought = null;
    if (message.set && this.#probe !== null) {
      message.anew = true; // a moment of the run that these settings give, and not of one that began with others
      this.#hurry(message);
    }
    if (this.#took && this.#owed > 0 && Object.keys(message).join() === "acts" && !message.acts.some(([name]) => name === this.demo.again?.act)) {
      message.advance = this.#owed;
      this.#owed = 0;
    }
    if (!this.#took) {
      if (this.#goal !== null) {
        const { most = Infinity, whole = false } = this.demo.clock;
        const back = this.#goal < this.#at;
        const goal = Math.min(this.#goal, this.end);
        const by = back ? goal : goal - this.#at;
        const from = back ? 0 : this.#at;
        message.seek = by <= most || this.#rough ? goal : from + (whole && by >= 1 ? Math.floor(by) : most);
        if (message.seek === goal) {
          this.#goal = null;
          this.#sought = goal;
        }
      } else if (this.#owed > 0) {
        if (!Object.keys(this.#due).length) this.#rested(); // all that was asked for is there, and what comes now is only time that goes by
        message.advance = this.#owed;
        this.#owed = 0;
      } else return this.#rested();
    }
    this.#acts = message.acts;
    this.#busy = true;
    this.#leapt = message.seek !== undefined;
    this.#post(message);
  }
  /**
   * On the way to the time that it stays at: whether to get there before taking the next settings. While a slider moves it does, so that
   * something shows, but not for the thorough run after a quick look, and not once the slider has come to rest.
   */
  #keepsOn() {
    return performance.now() - this.#turned < 120 && (!this.demo.clock.quick || Boolean(this.#rough));
  }
  /** Settings that take long are first tried out with the ones in `clock.quick`, which give nearly the same at once. */
  #hurry(message) {
    const { quick } = this.demo.clock;
    if (!quick || message.thorough) return void delete message.thorough;
    const own = Object.fromEntries(Object.keys(quick).map((name) => [name, this.params[name]]));
    this.#rough = null; // what an earlier look still had to be followed by was for other settings
    if (Object.keys(quick).every((name) => own[name] === quick[name])) return;
    this.#rough = own;
    message.set = { ...message.set, ...quick };
  }
  /** Lets what has happened since the last frame be heard, each thing when it came on the demo's clock. */
  #hear(was) {
    const notes = thin(this.demo.sound.hear(this.shown, was), NOTES);
    sound(notes.map(({ t = was.t, after = 0, ...note }) => ({ ...note, after: after + (this.pace ? Math.min(Math.max((t - was.t) / this.pace, 0), 0.25) : 0) })));
  }
  #preview() {
    const { still } = this.demo;
    return typeof still === "function" ? still(this.params) : still;
  }
  #receive({ frame, params, t, end, pace, real, sample, fresh, took, using, failed }) {
    if (this.#gone.signal.aborted) return;
    this.#busy = false;
    if (failed) throw new Error(failed);
    const was = this.shown;
    this.#at = t;
    this.#real = real;
    this.took = took;
    this.using = using;
    this.#weigh(took, this.playing && !fresh && !this.#leapt && !this.#acts && Boolean(was));
    if (this.#acts) this.worked = !(t === 0 && this.#acts.every(([name]) => name === this.demo.again?.act));
    else if (fresh) this.worked = false;
    if (this.#probe !== null) {
      if (this.#unsown) this.#sow(sample);
      if (this.#raw) this.#probe *= real;
      this.#raw = this.#unsown = false;
      const goal = Math.min(this.#probe / real, end);
      const there = this.#sought === goal || Math.abs(t - goal) <= 1e-9 * Math.max(goal, 1);
      this.#goal = there ? null : goal;
      if (!there && this.shown) { // the picture stays as it is until the new one is there
        this.end = end;
        this.#tell("way");
        return this.#ask();
      }
      if (there && this.#rough) {
        if (!this.#due.set) Object.assign(this.#due, { set: this.#rough, thorough: true });
        this.#rough = null;
      }
    }
    Object.assign(this, { shown: { frame, params, t, sample }, t, end, pace });
    if (this.#sounds && was && !fresh && !this.#leapt) this.#hear(was);
    if (fresh && this.#probe === null) {
      this.#owed = this.#rest = 0;
      if (!this.playing) this.#goal ??= this.#pinned ?? this.#preview();
    }
    this.resize();
    this.#tell("frame");
    this.#ask();
  }
  #rested() {
    if (this.#busy || this.#goal !== null || !this.shown || !this.#waiting.length) return;
    for (const it of this.#shown) if (it.dirty) it.draw();
    this.#waiting.splice(0).forEach((done) => done());
  }
  #watch(element) {
    let id = 0;
    let last;
    const loop = (now) => {
      id = requestAnimationFrame(loop);
      // Time is counted from the first frame: a frame's own clock can read earlier than the moment that asked for it.
      // An element that has just been hidden can get a frame or two before the observer hears of it.
      if (!element.hidden) {
        this.#measure(now - (last ?? now));
        this.#tick(Math.min((now - (last ?? now)) / 1000, 0.1));
      }
      last = now;
    };
    const observer = new IntersectionObserver((entries) => {
      const on = entries.at(-1).isIntersecting; // several can arrive together, oldest first
      if (on && !id) {
        last = undefined;
        this.#news = null;
        this.#pace?.pause(300);
        id = requestAnimationFrame(loop);
      } else if (!on) {
        cancelAnimationFrame(id);
        id = 0;
      }
    });
    observer.observe(element);
    // A hidden page has no frames. The time until the next one is no slow frame, and one that is only slow has to count.
    document.addEventListener("visibilitychange", () => {
      last = undefined;
      this.#news = null;
      this.#pace?.pause(300);
    }, { signal: this.#gone.signal });
    this.#gone.signal.addEventListener("abort", () => {
      observer.disconnect();
      cancelAnimationFrame(id);
    });
  }
  #tick(seconds) {
    if ((this.playing || this.pressed) && !this.#held && this.shown && this.#goal === null) {
      if (this.t >= this.end) {
        this.#rest += seconds;
        const { rest = 1 } = this.demo.clock;
        if (rest !== null && this.#rest > rest && !this.#busy) {
          this.#rest = 0;
          this.#due.reset = true;
        }
      } else this.#owed = Math.min(this.#owed + seconds * this.pace * this.speed, this.demo.clock.most ?? Infinity);
      this.#ask();
    }
    for (const it of this.#shown) it.tick(seconds);
  }
}

/** The buttons a demo has, on its picture. */
function buttons(view, box, signal, heard) {
  const { demo } = view;
  const line = demo.compact || demo.oneRow ? " qmkit-line" : ""; // always one row, which scrolls sideways if it has to
  const row = make("div", `qmkit-buttons${line}`, box);
  const add = (text, press, parent = row) => {
    const b = make("button", "", parent, text);
    b.type = "button";
    if (press) b.addEventListener("click", press, { signal });
    return b;
  };
  let top = null;
  const bar = () => {
    if (!top) {
      const { label } = demo.params[demo.modes];
      const asks = plain(typeof label === "function" ? label(view.params) : label);
      top = make("div", `qmkit-buttons qmkit-tools${demo.shelves ? " qmkit-shelves" : line}`, box);
      top.setAttribute("role", "group");
      top.setAttribute("aria-label", asks);
      make("span", "qmkit-ask", top, `${asks}:`).setAttribute("aria-hidden", "true"); // the group has the same words
    }
    return top;
  };
  const play = playButton(view, row, signal);
  const again = { label: "Start again", play: true, ...demo.again };
  add(again.label, () => {
    if (again.straighten) return view.look({ yaw: null, pitch: null });
    if (again.act) view.act(again.act);
    else view.reset();
    if (again.play) view.play();
  });
  if (demo.pictures.stage.above && view.main.turns) {
    const above = add("From above", () => {
      const on = view.main.table.goal === 0;
      view.fromAbove(on);
      above.setAttribute("aria-pressed", String(on));
    });
    above.setAttribute("aria-pressed", String(view.main.table.goal === 1));
  }
  const own = demo.buttons.map((it) => {
    const b = add(it.label, (it.press ? () => pressed(view, it, signal) : (it.act || it.set) && (() => {
      if (it.set) view.set(it.set(view.params));
      if (it.act) view.act(...[it.act].flat());
      if (it.play) view.play();
    })));
    if (it.main) b.classList.add("qmkit-main");
    if (it.key) b.setAttribute("aria-keyshortcuts", it.key.toUpperCase());
    if (it.hold) holdButton(view, b, it, signal);
    return [b, it];
  });
  if (heard && demo.sound?.hear) soundButton(view, add(""), signal);
  // The setting that says what a press on the picture does, as a row of its own along the top. Where there are many they stand on `shelves`, of which one is open.
  const go = (value) => (view.set({ [demo.modes]: value }), show());
  const last = {};
  const shelves = Object.entries(demo.shelves ?? {}).map(([words, values], i) => [add(words, () => go(last[words] ?? values[0]), i ? top.children[1] : make("div", "qmkit-shelf", bar())), words, values]);
  const place = shelves.length ? make("div", "qmkit-shelf qmkit-inner", top) : null;
  const modes = demo.modes ? demo.params[demo.modes].options.map(([value, words]) => [add(words, () => go(value), place ?? bar()), value]) : [];
  const show = () => {
    const now = demo.modes && view.params[demo.modes];
    for (const [b, words, values] of shelves) {
      const open = values.includes(now);
      b.setAttribute("aria-pressed", String(open));
      if (!open) continue;
      last[words] = now;
      for (const [it, value] of modes) it.hidden = !values.includes(value);
    }
    for (const [b, value] of modes) b.setAttribute("aria-pressed", String(view.params[demo.modes] === value));
    for (const [b, it] of own) {
      b.hidden = Boolean(it.when && !it.when(view.params));
      b.disabled = Boolean(view.shown && it.off?.(view.shown.frame, view.shown.params));
      if (it.why) b.setAttribute("aria-disabled", String(Boolean(!b.hidden && view.shown && it.why(view.shown.frame, view.shown.params)))); // it still takes a press, and says why
    }
  };
  view.on("frame", show);
  show();
  return { row, play, bar: top };
}
/** A button whose `press(view)` does all there is to do and gives words on it, unless `why` has words on why it can't. */
async function pressed(view, it, signal) {
  await view.settled(); // what was pressed just before counts first
  if (view.gone) return;
  const said = it.why?.(view.shown.frame, view.shown.params) ?? it.press(view);
  if (said) tell(view.main, said, signal);
}
function holdButton(view, b, it, signal) {
  b.classList.add("qmkit-hold");
  b.setAttribute("aria-pressed", "false");
  let down = false;
  const press = (e) => {
    down = true;
    if (e.pointerId !== undefined) b.setPointerCapture(e.pointerId);
    b.setAttribute("aria-pressed", "true");
    view.act(...it.hold);
    view.press(true);
  };
  const release = () => {
    if (!down) return;
    down = false;
    b.setAttribute("aria-pressed", "false");
    view.act(...it.release);
    view.press(false);
  };
  const on = (type, f) => b.addEventListener(type, f, { signal });
  on("pointerdown", press);
  for (const end of ["pointerup", "pointercancel", "blur", "keyup"]) on(end, release);
  on("contextmenu", (e) => e.preventDefault()); // a long press on a phone would open one
  on("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) press(e);
  });
}
const SVG = "http://www.w3.org/2000/svg";
/** A loudspeaker at the right end of the buttons, with waves while there is sound and a cross while there is none. */
function soundButton(view, b, signal) {
  b.classList.add("qmkit-sound");
  const icon = document.createElementNS(SVG, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  b.append(icon);
  const line = (d) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    icon.append(path);
    return path;
  };
  line("M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z");
  const sign = line("");
  const show = () => {
    sign.setAttribute("d", view.sound ? "M15 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.6 7.6 0 0 1 0 10.8" : "M15.5 9.5l5 5M20.5 9.5l-5 5");
    b.setAttribute("aria-label", "Sound");
    b.setAttribute("aria-pressed", String(view.sound));
    b.title = view.sound ? "Sound is on" : "Sound is off";
  };
  // With the sound on but nothing heard yet, because this is the reader's first press, the press lets it be heard.
  let silent = false;
  const note = () => (silent = typeof AudioContext !== "undefined" && device()?.audio.state !== "running");
  b.addEventListener("pointerdown", note, { signal });
  b.addEventListener("keydown", note, { signal });
  b.addEventListener("click", () => {
    view.sound = !view.sound || silent;
    silent = false;
  }, { signal });
  view.on("sound", show);
  show();
}
const named = (quality) => {
  if (!CHOICES.includes(quality)) throw new RangeError(`quality can be ${CHOICES.join(", ")}, not "${quality}"`);
  return quality;
};
/** Says once that the picture has been made simpler, when that has turned out to help. */
function tellOfLevel(view, signal) {
  const from = LEVELS.indexOf(view.level);
  const off = view.on("quality", () => {
    if (view.quality !== "auto") return off();
    if (!view.found || LEVELS.indexOf(view.level) >= from) return;
    off();
    tell(view.main, "Drawn more simply, to keep up on this computer. The physics is the same.", signal);
  });
}
/** Says on a picture that has numbers in the lab's own units which those are, while everything beside it is in others. */
function ownUnits(view) {
  const { main } = view;
  const tag = make("div", "qmkit-units", main.box, `Picture in ${{ natural: "natural units" }[view.demo.units.own.id] ?? plain(view.demo.units.own.words)}`);
  const show = () => {
    tag.hidden = view.units.own;
    tag.style.top = `${(main.bar ? main.bar.offsetHeight + 12 : 0) + 10}px`; // under the choices along the top
  };
  view.on("units", show);
  view.on("frame", show);
  show();
}
/** What a hand can do on a picture, written on it until a hand has done something: the picture's own `hint`, or what the kit does by itself. */
function hintOf(view, signal) {
  const { main: { box, picture, turns } } = view;
  const finger = matchMedia("(pointer: coarse)").matches;
  const usual = turns ? (finger ? `Drag sideways to turn it. Two fingers tip it${picture.closer ? " and bring it closer" : ""}.` : "Drag to turn it.") : picture.touch ? "Drag along the picture to pick a time." : null;
  const words = () => (typeof picture.hint === "function" ? picture.hint(view.params) : picture.hint === undefined ? usual : picture.hint);
  const way = make("p", "qmkit-way", box);
  way.style.margin = "0";
  const show = () => {
    const now = words();
    way.hidden = !now || !view.main.draws; // with the first picture comes how high the buttons are
    if (now && way.textContent !== now) way.textContent = now;
    way.style.bottom = `${view.main.under + 16}px`; // over the buttons
    // What `tell` says at the same time stands at the right, or over this where a phone has no room for both.
    const said = box.querySelector(".qmkit-hint");
    if (said && !way.hidden && way.offsetWidth + said.offsetWidth + 36 > box.clientWidth) said.style.bottom = `${view.main.under + 24 + way.offsetHeight}px`;
  };
  view.main.placed = show;
  const offs = [view.on("frame", show), view.on("hand", () => {
    offs.forEach((off) => off());
    view.main.placed = null;
    way.style.opacity = "0";
    const gone = setTimeout(() => way.remove(), 400);
    signal.addEventListener("abort", () => clearTimeout(gone));
  })];
}
/** Says for a moment that this demo is best with the sound on. */
const tellOfSound = (main, signal) => tell(main, "Best with sound on. It starts with your first press.", signal);
/** A few words over the buttons, soon gone. */
function tell({ box, row }, words, signal) {
  const hint = make("div", "qmkit-hint", box, words);
  hint.setAttribute("role", "status");
  hint.style.bottom = `${row ? row.offsetHeight + 22 : 12}px`; // over the buttons
  const gone = new AbortController();
  const go = () => {
    gone.abort();
    hint.style.opacity = "0";
    setTimeout(() => hint.remove(), 400);
  };
  const timer = setTimeout(go, 1000 * HINT);
  gone.signal.addEventListener("abort", () => clearTimeout(timer));
  signal.addEventListener("abort", () => gone.abort());
  for (const type of ["pointerup", "keydown"]) addEventListener(type, go, { signal: gone.signal, capture: true });
}
/** A button that starts and stops a view, for anywhere on the page. */
export function playButton(view, parent, signal) {
  const b = make("button", "qmkit-play", parent);
  b.type = "button";
  const show = () => (b.textContent = view.playing ? "Pause" : "Play");
  b.addEventListener("click", () => (view.playing ? view.pause() : view.play()), { signal });
  view.on("play", show);
  show();
  return b;
}
