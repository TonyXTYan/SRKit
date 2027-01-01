// Just enough of a page to run the demos in without a browser: elements, frames, and what tells a page that something shows. No
// layout and no WebGL 2, so it says what a page does and not how it looks. Import it first; it puts itself in place of the page.

import assert from "node:assert/strict";

const VOID = ["meta", "link", "input", "br", "img"];
class Style {
  setProperty(name, value) { this[name] = value; }
  get cssText() { return JSON.stringify(this); }
  set cssText(text) {
    for (const k of Object.keys(this)) delete this[k];
    Object.assign(this, JSON.parse(text || "{}"));
  }
}
class Element {
  constructor(tag, attributes = {}) {
    Object.assign(this, { tag, attributes, children: [], parent: null, style: new Style(), listeners: {}, words: "", width: 300, height: 150 });
    this.id = attributes.id ?? "";
    this.className = attributes.class ?? "";
    this.hidden = "hidden" in attributes;
    this.checked = "checked" in attributes;
    this.disabled = false;
    this.value = attributes.value ?? "";
    this.type = attributes.type;
    this.name = attributes.name;
    this.dataset = Object.fromEntries(Object.entries(attributes).filter(([k]) => k.startsWith("data-")).map(([k, v]) => [k.slice(5), v]));
    const names = () => new Set(this.className.split(" ").filter(Boolean));
    const keep = (set) => (this.className = [...set].join(" "));
    this.classList = {
      contains: (c) => names().has(c),
      add: (c) => keep(names().add(c)),
      toggle: (c, on) => {
        const set = names();
        set[on ? "add" : "delete"](c);
        keep(set);
      },
    };
  }
  get textContent() { return this.words + this.children.filter((e) => e.tag !== "style").map((e) => e.textContent).join(""); }
  set textContent(text) {
    this.replaceChildren();
    this.words = String(text);
  }
  set innerHTML(text) { throw new Error(`text goes in as text, not as HTML: ${text}`); }
  // --- the tree
  get connected() {
    let e = this;
    while (e.parent) e = e.parent;
    return e === top;
  }
  get showing() {
    for (let e = this; e; e = e.parent) if (e.hidden) return false;
    return this.connected;
  }
  get parentElement() { return this.parent; }
  get lastChild() { return this.children.at(-1) ?? null; }
  get previousElementSibling() { return this.parent.children[this.parent.children.indexOf(this) - 1]; }
  #place(e, at) {
    e.remove();
    e.parent = this;
    this.children.splice(at, 0, e);
  }
  append(...them) { for (const e of them) this.#place(e, this.children.length); }
  prepend(e) { this.#place(e, 0); }
  insertBefore(e, other) { this.#place(e, this.children.indexOf(other)); }
  before(e) { this.parent.insertBefore(e, this); }
  after(e) { this.parent.#place(e, this.parent.children.indexOf(this) + 1); }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  replaceChildren(...them) {
    for (const e of [...this.children]) e.remove();
    this.words = "";
    this.append(...them);
  }
  *walk() {
    for (const e of [...this.children]) {
      yield e;
      yield* e.walk();
    }
  }
  /** A tag, a class, an id or one attribute, after any number of such for what it is inside. */
  is(selector) {
    const [last, ...outer] = selector.trim().split(/\s+/).reverse();
    const [, tag, name, key, value] = /^([\w-]*)(?:\.([\w-]+))?(?:\[([\w-]+)(?:="(.*)")?\])?$/.exec(last) ?? assert.fail(`the test page does not know ${selector}`);
    const own = key?.startsWith("data-") ? this.dataset[key.slice(5)] : this.attributes[key];
    if ((tag && tag !== this.tag) || (name && !this.classList.contains(name)) || (key && (own === undefined || (value !== undefined && own !== value)))) return false;
    return !outer.length || Boolean(this.parent?.closest(outer.reverse().join(" ")));
  }
  closest(selector) {
    for (let e = this; e; e = e.parent) if (e.is(selector)) return e;
    return null;
  }
  querySelectorAll(selector) { return [...this.walk()].filter((e) => e.is(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  within(other) {
    for (let e = this; e; e = e.parent) if (e === other) return true;
    return false;
  }
  // --- its size, the same for all that shows
  get clientWidth() { return this.showing ? 300 : 0; }
  get clientHeight() { return this.showing ? 200 : 0; }
  get offsetWidth() { return this.clientWidth; }
  get offsetHeight() { return this.classList.contains("qmkit-buttons") && this.showing ? 44 : this.clientHeight; } // one row of them
  get offsetTop() { return 0; }
  get offsetLeft() { return 300 * this.parent.children.indexOf(this); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  // --- what happens to it
  focus() { document.activeElement = this; }
  setPointerCapture() {}
  setAttribute(k, v) {
    this.attributes[k] = v;
    if (k === "id") this.id = v;
  }
  addEventListener(type, f, { signal } = {}) {
    (this.listeners[type] ??= new Set()).add(f);
    signal?.addEventListener("abort", () => this.listeners[type].delete(f));
  }
  removeEventListener(type, f) { this.listeners[type]?.delete(f); }
  /** Tells this element's listeners and then its parents', as a browser does. */
  fire(type, more = {}) {
    const event = { type, target: this, preventDefault() { this.stopped = this.defaultPrevented = true; }, ...more };
    for (let e = this; e; e = e.parent) for (const f of e.listeners[type] ?? []) f(event);
    return event;
  }
  click() { if (!this.disabled && !this.fire("click").stopped && this.tag === "a") go(this.href ?? this.attributes.href); }
  getContext(kind) {
    if (kind !== "2d") return null;
    return (this.context ??= new Context(this));
  }
}
/** Notes what is drawn and draws nothing. */
class Context {
  constructor(canvas) {
    Object.assign(this, { canvas, rects: 0, images: [], put: null, words: [] });
    for (const f of ["transform", "save", "restore", "beginPath", "closePath", "moveTo", "lineTo", "arc", "fill", "stroke", "clearRect", "rect", "clip", "ellipse", "translate", "rotate", "scale", "quadraticCurveTo", "bezierCurveTo", "setLineDash", "strokeRect"]) this[f] = () => {};
    for (const f of ["createLinearGradient", "createRadialGradient"]) this[f] = () => ({ addColorStop() {} });
  }
  setTransform(...how) { this.how = how; }
  getTransform() { return Object.fromEntries([..."abcdef"].map((k, i) => [k, (this.how ?? [1, 0, 0, 1, 0, 0])[i]])); }
  fillRect() { this.rects++; }
  strokeRect() {}
  fillText(text) { this.words.push(text); }
  measureText(text) { return { width: 7 * String(text).length }; }
  drawImage(image) { this.images.push(image); }
  createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(4 * width * height) }; }
  putImageData(image) { this.put = image; }
}
export function parse(html) {
  const document = new Element("#document");
  let at = document;
  for (const [, close, tag, rest, text] of html.matchAll(/<(\/?)([a-z]\w*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>([^<]*)/g)) {
    if (close) {
      at = at.parent;
      continue;
    }
    const e = new Element(tag, Object.fromEntries([...rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, v ?? ""])));
    e.words = text.trim();
    at.append(e);
    if (!VOID.includes(tag)) at = e;
  }
  assert.equal(at, document, "every tag in the page is closed");
  top.replaceChildren(...document.children);
}

const top = new Element("#document");
export const all = () => [...top.walk()];
export const $ = (id) => all().find((e) => e.id === id) ?? null;
export const clock = { now: 0 };
export const frames = new Map();
export const observers = [];
export const heard = {};
export const past = []; // what Back goes to
const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set("document", {
  getElementById: $,
  createElement: (tag) => new Element(tag),
  createElementNS: (_, tag) => new Element(tag),
  createTextNode: (text) => Object.assign(new Element("#text"), { words: text }),
  querySelectorAll: (s) => top.querySelectorAll(s),
  querySelector: (s) => top.querySelector(s),
  get body() { return top.querySelector("body"); },
  addEventListener(type, f, { signal } = {}) {
    (heard[type] ??= []).push(f);
    signal?.addEventListener("abort", () => heard[type].splice(heard[type].indexOf(f), 1));
  },
});
set("devicePixelRatio", 1);
set("matchMedia", (query) => ({ matches: query.includes("reduced-motion") && process.env.QMKIT_STILL === "1" }));
set("sessionStorage", { kept: {}, getItem(k) { return this.kept[k] ?? null; }, setItem(k, v) { this.kept[k] = v; } });
set("addEventListener", (type, f) => (heard[type] ??= []).push(f));
set("dispatchEvent", (e) => (heard[e.type] ?? []).forEach((f) => f(e)));
set("history", { state: null, replaceState(_, __, to) { [location.pathname, location.search = ""] = to.split(/(?=\?)/); } });
set("location", { pathname: "/", search: "", hash: process.env.QMKIT_OPEN_AT ?? "", replace(hash) { go(hash, false); } });
set("scrollY", 0);
set("scrollTo", (x, y) => (globalThis.scrollY = y));
set("Worker", undefined);
set("IntersectionObserver", class {
  constructor(tell) { this.tell = tell; }
  observe(element) { observers.push((this.entry = { element, tell: this.tell })); }
  disconnect() { observers.splice(observers.indexOf(this.entry), 1); }
});
let next = 1;
set("requestAnimationFrame", (f) => (frames.set(next, f), next++));
set("cancelAnimationFrame", (id) => frames.delete(id));

/** Follows a link to a part of the page. */
export function go(hash, keep = true) {
  if (hash === location.hash) return;
  if (keep) past.push(location.hash);
  location.hash = hash;
  for (const f of heard.hashchange) f();
}
/** What a browser tells the page after its layout changed: which elements that it watches show any of these. */
export const settle = (seen) => {
  for (const o of [...observers]) o.tell([{ isIntersecting: o.element.showing && seen.some((e) => e.within(o.element) || o.element.within(e)) }]);
};
export const run = async (n, until = () => false) => {
  for (let i = 0; i < n && !until(); i++) {
    clock.now += 100;
    const due = [...frames.values()];
    frames.clear();
    for (const f of due) f(clock.now);
    await new Promise((done) => setTimeout(done, 1)); // the heavy demos answer on a timer
  }
};
