// A demo's simulation with its settings and its clock, and nothing to look at. It runs in a page, in a worker and in Node alike.

import { JS, backend } from "./backends.js";
import { settle } from "./define.js";
import { within } from "./qm.js";

/** Random numbers from 0 up to 1 that are the same every time for the same seed (mulberry32). */
export function randomFrom(seed) {
  let a = Math.floor(seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `new Run(demo, settings, { seed })`. The clock counts in the demo's own unit, `demo.clock.unit`: pairs, passes, turns.
 * With a seed, everything it does depends only on the settings, the seed and the time, however the time was cut into frames.
 * Without one, each start is another sample.
 *
 * `on` is what does the work, as `backend()` in backends.js gives it: JavaScript, if left out. On a graphics card nothing is there at
 * once: `ready` is then a promise of all that was asked for so far. `grid` is how fine a grid is that the settings leave to the device.
 */
export class Run {
  #sim;
  #frame = null;
  #past = [];
  #ready = null;
  constructor(demo, given = {}, { seed = null, on = JS, grid = "usual" } = {}) {
    Object.assign(this, { demo, seed, on, grid });
    this.params = settle(demo, given);
    this.reset();
  }
  /** Back to time 0. `sample` is the seed this start goes by, also where none was asked for: with it, anyone can have the same again. */
  reset() {
    this.sample = this.seed ?? Math.floor(Math.random() * 2 ** 32);
    this.close();
    this.#sim = this.#do(() => this.demo.simulate(this.#own, { random: randomFrom(this.sample), gpu: this.on.device, rows: this.on.rows, by: this.on.id }));
    this.#ready = this.#sim.ready ?? null;
    this.#frame = null;
    this.#past = [{ params: this.params }];
  }
  /** Where it stands and how it came there, for `Run.again`. */
  get place() {
    return { t: this.t, params: this.params, sample: this.sample, past: this.#past, count: this.#past.length };
  }
  /** A run on something else that has come to `place` by the same way: the same settings and acts, each at its time. */
  static again(demo, { t, params, sample, past, count }, on) {
    const [first, ...rest] = past.slice(0, count);
    const it = new Run(demo, first.params, { seed: sample, on });
    const to = (time) => Math.abs(time - it.t) > 1e-9 && it.seek(time); // a rounding error earlier is no way back
    for (const then of rest) {
      to(then.t);
      if (then.act) it.act(...then.act);
      else it.set(then.params);
    }
    to(t);
    it.set(params);
    return it;
  }
  /** Only what may have to be done once more elsewhere is written down. */
  #note(t, what) {
    if (this.on.id !== "js") this.#past.push({ t, ...what });
  }
  /** Gives back what it holds on a graphics card. */
  close() {
    this.#sim?.destroy?.();
  }
  #do(f) {
    return within(this.on.library, f);
  }
  /** The settings with the device's choice in place of an "auto". The finest grid is for a graphics card: a processor would need seconds for a frame. */
  get #own() {
    const { grid } = this.params;
    if (grid === "auto") return { ...this.params, grid: this.grid };
    return grid === "finest" && !this.on.device ? { ...this.params, grid: "fine" } : this.params;
  }
  /** How fine the grid is in the end, for a demo that has one. */
  get fineness() {
    return this.#own.grid;
  }
  get t() {
    return this.#sim.t;
  }
  /**
   * A promise of all that was asked for so far, or null where there is nothing to wait for. A simulation that goes anywhere at once, and works on a card, begins
   * on what its next frame needs when it is asked for `pending`.
   */
  get ready() {
    return this.#do(() => this.#sim.pending) ?? this.#ready;
  }
  /** What does the work if it is not what was picked, `{ backend, why }`: a simulation can have settings that a graphics card is no good for. */
  get instead() {
    return this.#sim.instead ?? null;
  }
  /** Where the run stops, or Infinity. */
  get end() {
    return this.#sim.end ?? this.demo.clock.end ?? Infinity;
  }
  /** How far the clock goes in a second when it plays. */
  get pace() {
    return this.demo.clock.pace(this.#own, this.#sim);
  }
  /** How many of `demo.clock.real.unit` go into one unit of the clock, for a clock that counts passes or periods whose length depends on the settings. */
  get real() {
    return this.demo.clock.real?.per(this.#own, this.#sim) || 1;
  }
  /**
   * Changes some settings. Says what it took: "look" if the simulation was not concerned, "kept" if it took the change in its
   * stride, and "fresh" if it started again from time 0. With `anew` a run with a history starts again whatever it could take, so that
   * all of it goes by the new settings.
   */
  set(given, { anew = false } = {}) {
    const before = this.params;
    this.params = settle(this.demo, given, before);
    const changed = Object.keys(this.params).filter((k) => this.params[k] !== before[k]);
    if (changed.length) this.#frame = null;
    const deep = changed.filter((k) => !this.demo.params[k].look);
    if (!deep.length) return "look";
    const t = this.t;
    if (this.#do(() => this.#sim.set?.(this.#own, deep))) {
      if (this.t < t && this.t === 0) {
        this.#past = [{ params: this.params }];
        return "fresh";
      }
      if (!anew || t === 0 || this.#sim.seek) {
        this.#note(t, { params: this.params });
        return "kept";
      }
    }
    this.reset();
    return "fresh";
  }
  advance(by) {
    const to = Math.min(this.t + by, this.end);
    if (to > this.t) {
      this.#ready = this.#do(() => this.#sim.advance(to - this.t)) ?? this.#ready;
      this.#frame = null;
    }
  }
  /** One of the demo's own steps on, a twentieth of the whole where it names none. */
  step(n = 1) {
    this.seek(this.t + n * stepOf(this.demo, this.end));
  }
  /** To a time, earlier or later. Going back starts again from 0, unless the simulation can go anywhere at once. */
  seek(t) {
    const to = Math.min(Math.max(t, 0), this.end);
    if (this.#sim.seek) {
      this.#do(() => this.#sim.seek(to));
      this.#frame = null;
      return;
    }
    if (to < this.t) this.reset();
    this.advance(to - this.t);
  }
  /** Does something the simulation offers by name, such as measuring what waits. */
  act(name, ...rest) {
    const { t } = this; // an act may set the clock back
    this.#do(() => this.#sim[name](...rest));
    this.#frame = null;
    this.#note(t, { act: [name, ...rest] });
  }
  /** What there is to draw and to read now, as plain data. */
  get frame() {
    return (this.#frame ??= this.#do(() => this.#sim.frame()));
  }
  /** Makes the next frame anew, because this one has been given away. */
  spend() {
    this.#frame = null;
  }
  /** The numbers behind the picture. */
  get readings() {
    return this.demo.readings(this.frame, this.params);
  }
}
export const stepOf = (demo, end) => demo.clock.step ?? (Number.isFinite(end) ? end / 20 : 1);

/** Works through a generator that yields what may be a promise. Whatever needs no waiting is done at once. */
function through(work, value, wrong = false) {
  for (;;) {
    const { done, value: next } = wrong ? work.throw(value) : work.next(value);
    if (done) return undefined;
    if (next?.then) return next.then((v) => through(work, v), (e) => through(work, e, true));
    [value, wrong] = [next, false];
  }
}

const FRAME = 1 / 60; // seconds
const LONG = { frame: 8, start: 350 }; // milliseconds that a grid finer than usual may take for a frame, and to start
const SLOW = { start: 25, frame: 4 }; // and where another backend is worth a trial
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/**
 * `find(name)` gives the demo, or a promise of it, and `send` takes the answers.
 *
 * A run at the other end of a line: it takes one message at a time and answers each with a frame. A view talks to one of these,
 * and it makes no difference to the view whether that is in the same thread or in a worker.
 *
 * Here "auto" is given a meaning, for the backend and for the grid, by what this device turns out to do in how long: see docs/demos.md. A
 * run whose seed was asked for is to be the same on every device, so there it means JavaScript and the usual grid.
 */
export function engine(find, send) {
  let run = null;
  let fixed = false;
  let best = null; // the backend that a trial has found, for a demo without a card
  let idle = false; // whether a trial found that these settings leave Rust nothing to do
  let fitted = null; // the grid that the card is good for
  let taken = []; // milliseconds for each of the last frames
  let start = 0; // and for the start
  let touched = false; // whether the run has a history that its settings and its seed do not tell
  let trying = null; // the backend that the first run is being made on
  let closed = false;
  const broken = new Map(); // why each backend that has failed here did, until the reader picks a backend or a grid again
  const now = () => performance.now();
  const { warn = () => {} } = globalThis.console ?? {};

  /** What does the work for these settings. */
  function* chosen(demo, { backend: wish = "js" }) {
    if (wish !== "auto") return yield* had(demo, wish);
    if (fixed) return JS;
    if (demo.backends.includes("webgpu") && !demo.easy) {
      const card = yield* had(demo, "webgpu");
      if (card.id === "webgpu" && !card.soft) return card;
    }
    return yield* had(demo, best ?? demo.backends[0]);
  }
  function* had(demo, id) {
    if (broken.has(id)) return { ...JS, why: broken.get(id) };
    return demo.backends.includes(id) ? yield backend(id) : JS;
  }
  /** Finds out how fine a grid the card can do in time, from the coarsest up, and leaves the run on that. */
  function* fit() {
    const { seed, sample, t: was } = run;
    run.seed = sample;
    let good = "usual";
    for (const grid of ["fine", "finest"]) {
      let t = now();
      let begin;
      try {
        run.grid = grid;
        run.reset();
        run.advance(run.pace * FRAME); // the first one also brings the shaders
        yield run.ready;
        begin = now() - t;
        t = now();
        for (let i = 0; i < 4; i++) {
          run.advance(run.pace * FRAME);
          yield run.ready;
          void run.frame;
        }
      } catch {
        break; // more than the card has room for
      }
      if (begin > LONG.start || (now() - t) / 4 > LONG.frame) break;
      good = grid;
    }
    fitted = run.grid = good;
    run.reset();
    run.seek(was); // where it stood, if somebody had gone on from the start already
    run.seed = seed;
    yield run.ready;
  }
  /** Lets JavaScript and Rust do the same start and the same few frames, and goes on with Rust if it is clearly faster. */
  function* race() {
    best = "js";
    const { demo, params, sample: seed, grid } = run;
    const rust = yield* had(demo, "rust");
    if (rust.id !== "rust") return;
    const time = (on) => {
      const t = now();
      const it = new Run(demo, params, { seed, on, grid });
      for (let i = 0; i < 5; i++) {
        it.advance(it.pace * FRAME);
        void it.frame;
      }
      const took = now() - t;
      idle = Boolean(it.instead);
      it.close();
      return took;
    };
    const js = time(JS);
    try {
      const [one, two] = [time(rust), time(rust)];
      if (idle) best = null; // other settings may give it some
      if (idle || Math.min(one, two) > 0.8 * js) return;
    } catch (e) { // it is only a trial: JavaScript goes on as it was
      broken.set("rust", e.message);
      return;
    }
    best = "rust";
    taken = []; // those were JavaScript's
    if (touched) return; // from the next start on
    const { seed: own, t } = run;
    Object.assign(run, { on: rust, seed });
    run.seek(0);
    run.reset();
    run.seek(t);
    run.seed = own;
  }

  function* work({ open, fixed: rule, seed, reset, set, anew, acts = [], seek, step, advance, again = false }) {
    const from = now();
    let fresh = Boolean(open || reset);
    if (open) {
      const demo = yield find(open.name);
      fixed = Boolean(open.fixed);
      const params = settle(demo, open.params);
      const on = yield* chosen(demo, params);
      if (closed) return;
      const t = now();
      trying = on.id;
      run = new Run(demo, params, { seed: open.seed, on });
      yield run.ready;
      start = now() - t;
    }
    if (rule !== undefined && rule !== fixed) { // a seed of the reader's own, or none any more: it always comes with a new start
      fixed = rule;
      [fitted, run.grid] = [null, "usual"];
      run.on = yield* chosen(run.demo, run.params);
    }
    if (seed !== undefined) run.seed = seed; // for the next start
    if (set) {
      const picked = "backend" in set || "grid" in set;
      if (picked && !again) broken.clear();
      const on = yield* chosen(run.demo, settle(run.demo, set, run.params));
      const other = on !== run.on && (on.id !== run.on.id || on.device !== run.on.device);
      const later = other && !picked && run.on.id === "js"; // what a trial has found waits for a start, so that no history is lost
      if (!later) run.on = on;
      if (fitted && on.id !== "webgpu") [fitted, run.grid] = [null, "usual"];
      const took = run.set(set, { anew });
      if (took === "kept" && run.t > 0) touched = true;
      fresh = took === "fresh" || fresh;
      if (later && took === "fresh") run.on = on;
      if (later ? took === "fresh" : other && !fresh) run.reset();
      fresh ||= other && !later;
    }
    if (reset) {
      run.on = yield* chosen(run.demo, run.params); // a trial may have found a better one meanwhile
      run.reset();
    }
    if (advance && run.on.id === "webgpu" && run.params.grid === "auto" && !fitted && !fixed && (fresh || !touched)) { // so the first picture need not wait for it
      fresh ||= run.t === 0;
      yield* fit();
    }
    if (fresh) [touched, taken, idle] = [false, [], false];
    if (acts.length) touched = true;
    for (const [name, ...rest] of acts) run.act(name, ...rest);
    if (seek !== undefined) run.seek(seek);
    if (step) run.step(step);
    if (advance) {
      const own = run.params.backend === "auto" && !fixed;
      if (own && best === null && !idle && run.on.id === "js" && (start > SLOW.start || (taken.length > 9 && median(taken) > SLOW.frame))) yield* race();
      const t = now();
      run.advance(advance);
      yield run.ready;
      void run.frame;
      taken = [...taken.slice(-29), now() - t];
    }
    yield run.ready;
    const { frame, params, t, end, pace, real, sample, on } = run;
    const using = { backend: on.id, why: on.why, grid: run.fineness, ...run.instead };
    send({ frame, params, t, end, pace, real, sample, fresh, using, took: now() - from });
    if (frame.spare) run.spend();
  }
  /** The same once more on JavaScript, if a graphics card or WebAssembly has let it down. */
  function* safely(message) {
    const before = run?.place;
    try {
      yield* work(message);
    } catch (e) {
      if (closed) return;
      const id = run ? run.on.id : trying;
      if (!id || id === "js") throw e;
      warn(`QMKit: ${id} failed, so JavaScript goes on. ${e.message}`);
      broken.set(id, e.message);
      if (!run) return void (yield* work({ ...message, again: true }));
      const { demo, params, seed } = run;
      const on = { ...JS, why: e.message };
      const { open, ...rest } = message;
      run.close();
      fitted = "usual";
      if (open || rest.reset) {
        run = new Run(demo, params, { seed, on });
        yield* work({ ...rest, reset: true, again: true });
      } else { // from where it was before this message, by the same way and with the same chances
        run = Run.again(demo, before, on);
        run.seed = seed;
        yield* work({ ...rest, again: true });
      }
    } finally {
      if (closed) run?.close(); // it was closed while this was on its way
    }
  }
  let tail = null; // what is still being waited for, if anything: messages are taken in turn
  const receive = (message) => {
    const failed = (e) => send({ failed: e.message }); // or whoever asked would wait for ever
    const go = () => {
      if (closed) return;
      try {
        return through(safely(message))?.catch(failed);
      } catch (e) {
        failed(e);
      }
    };
    const mine = tail ? tail.then(go) : go();
    if (!mine) return;
    tail = mine;
    mine.finally(() => tail === mine && (tail = null));
  };
  receive.close = () => {
    closed = true;
    run?.close();
  };
  return receive;
}
