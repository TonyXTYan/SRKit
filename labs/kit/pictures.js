// The kinds of picture a demo can have. Each one draws on a canvas in a page and writes the same picture as SVG for a still, from
// the same state: { frame, params, t, w, h, theme, angle, keep, still, room, ratio, coarse }. None of them knows where its canvas is. `room` is
// how much of the height buttons take up at the bottom, `slide` whether it is part of a slide, which has sliders of its own, `ratio` how many pixels go to a point, and `coarse` is true where a slow computer needs less to draw: see quality.js.

import { Recorder, SANS, SERIF, pixels } from "./draw.js";
import { glowing } from "./glow.js";
import { PlainSurface } from "./plain.js";
import { softCloud, softSurface } from "./soft.js";
import { Surface, camera, fit, project } from "./surface.js";
import { Cloud, Fog } from "./volume.js";
import { taking, word } from "./words.js";

/*
 * What all of them may say about themselves:
 *   label      what the picture shows, for someone who cannot see it
 *   home       (aspect, state) => { yaw, pitch }, in radians: it can be turned, and this is how it starts
 *   low, high  how far it tips
 *   closer     true if it can also be brought closer, as a `surface` and a `cloud` can: `angle.closer` then says how many times
 *   hint       what a hand can do on it, in a few words or as a function of the settings, for a page to write on it until it has been done once. Null for a picture that says so itself
 *   above      true if it also has a view from straight above; `home` then gives the turn there too, as `above`
 *   touch      (x, y, state) => a time to go to, or null, for a press or a drag at that place
 *   hand       what a hand can do on it: functions `down`, `move`, `up`, `cancel`, `over` (no button pressed) and `leave`, each
 *              called with a point { x, y, touch } in the picture, `key` with a key's name, and
 *              `lift` with it when it comes up, or with null once the picture has lost sight of the keys. Then come the state, with
 *              `floor(x, y)` for the place on the floor of a 3D picture and the `angle` it is seen from, and the view, to `act` on or `set`. What they return false for goes on to
 *              turn the view as usual. A finger's up and down strokes scroll the
 *              page, but not one that `down` took hold with, unless `down` returns "loose": a press that may still become a scroll, for which gentle.js has a hand. `move` takes hold with such a finger by returning "held".
 *              With `scroll: true` they scroll it whatever `down` took hold of. What a hand is in the middle of belongs in `state.keep`, where `draw` finds it. `state.hands` is true there and for the hand if hands are allowed at all
 *   numbers    true where numbers in the lab's own units are written into it, which stay as they are when somebody picks others
 *   forget     (keep) => …, for a `canvas` picture that holds something in `state.keep` to give back
 *   dense      the most pixels it is drawn with for each point, 2 by default, on the level medium of quality.js. High has up to 3, and the levels below have fewer
 *   words      true where words are drawn into the picture itself, as in every `canvas`: it is then never coarser than a pixel to a point
 */

export const LARGEST = 4096; // pixels a side of a picture to keep: some phones draw nothing larger
/** The size of a picture on the screen, or as much of it as a film can have. */
export const within = (width, height) => {
  const by = Math.min(1, LARGEST / Math.max(width, height));
  return { width: Math.floor(width * by), height: Math.floor(height * by) };
};

/** Pixels to a point in the parts of a still that are pixels: about `fine`, but no more than programs that read SVG take in one picture. */
const density = (fine, { w, h }) => Math.min(fine, Math.sqrt(2.2e6 / (w * h)));

/**
 * A picture drawn with a 2D context: `draw(c, state)`, on `state.w` by `state.h` points. The background is there already. A
 * still is made by the same function on a context that writes SVG, which has the calls listed in draw.js.
 */
export const canvas = (draw, more = {}) => ({
  words: true, ...more,
  live(element, redraw) {
    const c = element.getContext("2d");
    const glow = more.glow ? glowing(element, redraw) : null; // light that is brighter than white: glow.js
    let keep = null;
    return {
      draw(state) {
        keep = state.keep;
        const [kx, ky] = [element.width / state.w, element.height / state.h];
        c.setTransform(kx, 0, 0, ky, 0, 0);
        c.globalAlpha = 1;
        c.fillStyle = state.theme.paper;
        c.fillRect(0, 0, state.w, state.h);
        begin(c);
        draw(c, glow ? { ...state, glow: glow.begin(state) } : state);
        glow?.show();
      },
      destroy() {
        glow?.destroy();
        if (keep) more.forget?.(keep);
      },
    };
  },
  still(c, state) {
    begin(c);
    draw(c, state);
  },
});
function begin(c) {
  c.lineJoin = "round";
  c.lineCap = "butt";
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.font = `13px ${SANS}`;
}

/** Keeps a WebGL 2 picture through a lost context, and gives a plain one instead where there is no WebGL 2. */
function graphics(element, { gpu, plain, again }) {
  const gl = element.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) return { flat: true, made: plain(element.getContext("2d", { alpha: false })), destroy() {} };
  const it = { flat: false, made: null, failed: false };
  const make = () => {
    try {
      it.made = gpu(gl);
    } catch (e) {
      console.error(e);
      it.failed = true;
    }
  };
  const lost = (e) => {
    e.preventDefault();
    it.made = null;
  };
  const back = () => {
    make();
    again();
  };
  element.addEventListener("webglcontextlost", lost);
  element.addEventListener("webglcontextrestored", back);
  make();
  it.destroy = () => {
    element.removeEventListener("webglcontextlost", lost);
    element.removeEventListener("webglcontextrestored", back);
    it.made = null;
    gl.getExtension("WEBGL_lose_context")?.loseContext(); // a page may only have a few of these, so it goes back at once
  };
  return it;
}

/**
 * A complex field over a floor, as a lit surface with glass standing in it. `scene(state)` says what there is now:
 *   field        { grid, data }: re, im pairs, and the grid they are on
 *   corners(up)  the points that must fit in the picture, with heights times `up`
 *   relief       the height of |ψ| = 1; `gain` is how fast brightness follows
 *   solids       prisms { outline, height, light }; `screen` an upright one { x, y0, y1, height }; `dots` x, y, z triples on it
 *   pins         words at points of the scene, [{ text, at }]. Those with a `rank` give way to a higher one that they would cover
 *   hue          for a `part` surface, the phase of the share that has one
 * `cut`, `lines`, `signed` and `part` are as in surface.js.
 */
export const surface = (scene, { cut, lines, signed, part, ...more }) => ({
  high: 1.45, low: 0.12, closer: true, ...more,
  live(element, again) {
    const g = graphics(element, {
      gpu: (gl) => new Surface(gl, { cut, lines, signed, part }),
      plain: (c) => new PlainSurface(c, { cut, lines, part }),
      again,
    });
    let [on, data, solids, screen] = [];
    let seen = null; // the camera of the last picture
    return {
      /** The point of the floor under a point of the picture, given as shares of its width and height. */
      floor(u, v) {
        if (g.flat) {
          const [a, b, c, d, e, f] = g.made?.at ?? [];
          const [x, y] = [u * element.width - e, v * element.height - f];
          return a === undefined ? null : [(d * x - c * y) / (a * d - b * c), (a * y - b * x) / (a * d - b * c)];
        }
        return seen && onFloor(seen, 2 * u - 1, 1 - 2 * v);
      },
      get at() { return g.made?.at; },
      get flat() { return g.flat; },
      get failed() { return g.failed; },
      get lost() { return !g.made && !g.failed; }, // until the browser gives the graphics card back
      draw(state) {
        if (!g.made) return [];
        if (on !== g.made) [on, data, solids, screen] = [g.made];
        const s = scene(state);
        if (data !== s.field.data) g.made.setField(s.field.grid, (data = s.field.data));
        const [now, wall] = [JSON.stringify(s.solids ?? []), JSON.stringify(s.screen ?? null)];
        if (now !== solids) g.made.setSolids(JSON.parse((solids = now)));
        if (wall !== screen) {
          screen = wall;
          if (s.screen) g.made.setScreen(s.screen.x, s.screen.y0, s.screen.y1, s.screen.height);
        }
        if (s.dots) g.made.setDots(s.dots, s.dots.length / 3);
        const { width, height } = element;
        const look = state.theme.look;
        const dotSize = (2.6 * width) / state.w;
        if (g.flat) {
          g.made.draw({ width, height, yaw: state.home.above ?? 0, points: s.corners(0), gain: s.gain, hue: s.hue, dotSize, look });
          const m = g.made.at;
          return (s.pins ?? []).map(({ text, at: [x, y] }) => ({ text, at: [(m[0] * x + m[2] * y + m[4]) / width, (m[1] * x + m[3] * y + m[5]) / height] }));
        }
        const { view, relief } = eye(s, state);
        seen = view.matrix;
        g.made.draw({ width, height, view, relief, gain: s.gain, hue: s.hue, dotSize, look, coarse: state.coarse });
        return pinned(s.pins, view.matrix, state);
      },
      destroy: g.destroy,
    };
  },
  still(c, state) {
    const s = scene(state);
    const { view, relief } = eye(s, state);
    const fine = density(2.4, state);
    const [width, height] = [state.w, state.h].map((v) => Math.round(v * fine));
    pixels(c, {
      width, height, at: [0, 0, state.w, state.h],
      fill: (out) => softSurface(out, {
        width, height, view, relief, gain: s.gain, look: state.theme.look, dotSize: 2.6 * fine,
        ...s.field, hue: s.hue, solids: s.solids, screen: s.screen, dots: s.dots, cut, lines, signed, part,
      }),
    });
    letter(c, pinned(s.pins, view.matrix, state), state);
  },
});
function eye(s, { angle: { yaw, pitch, flat, closer }, w, h }) {
  return { view: closely(fit(s.corners(1 - flat), { yaw, pitch, aspect: w / h }), closer), relief: s.relief * (1 - flat) };
}
/** The same camera with its picture `by` times as large, about the middle. */
function closely(view, by = 1) {
  if (by !== 1) for (const i of [0, 1, 4, 5, 8, 9, 12, 13]) view.matrix[i] *= by;
  return view;
}
/** Where the line of sight through (u, v), each from −1 to 1, meets the floor. Null where it does not. */
export function onFloor(m, u, v) {
  const [a, b, e] = [m[0] - u * m[3], m[4] - u * m[7], u * m[15] - m[12]];
  const [c, d, f] = [m[1] - v * m[3], m[5] - v * m[7], v * m[15] - m[13]];
  const det = a * d - b * c;
  const at = [(e * d - b * f) / det, (a * f - e * c) / det];
  return Math.abs(det) > 1e-12 && m[3] * at[0] + m[7] * at[1] + m[15] > 0 ? at : null;
}
const pinned = (pins = [], matrix, { w, h } = {}) => {
  const out = [];
  for (const { text, at, rank } of ranked(pins)) {
    const [x, y] = project(matrix, at);
    const it = { text, at: [(1 + x) / 2, (1 - y) / 2] };
    const covers = ({ text: other, at: [a, b] }) => Math.abs(a - it.at[0]) * w < 4.8 * (text.length + other.length) && Math.abs(b - it.at[1]) * h < 17;
    if (rank === undefined || !w || !out.some(covers)) out.push(it);
  }
  return out;
};
const ranked = (pins) => (pins.some(({ rank }) => rank !== undefined) ? [...pins].sort((a, b) => (b.rank ?? Infinity) - (a.rank ?? Infinity)) : pins);
/** Pins as words in a still or a film; on a page they are elements over the canvas. */
export function letter(c, pins, { w, h, theme }) {
  c.font = `italic 19px ${SERIF}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = theme.ink;
  for (const { text, at: [x, y] } of pins) if (Math.min(x, y, 1 - x, 1 - y) >= 0) word(c, text, text, x * w, y * h);
}

/**
 * A glowing cloud in three dimensions. `scene(state)` gives { atom, beat } for hydrogen states from the tables of an Atom, or, with
 * `block: true` among the rest, { block, n } for any ψ as a block of values (see Fog in volume.js). `slice(c, state, size)` draws a
 * plane of it where there is no WebGL 2. `cut` hides what is thinner than that, and `gain` is how fast the rest becomes solid.
 */
export const cloud = (scene, slice, more) => ({
  high: 1.45, low: -1.45, dense: 1.25, closer: true, ...more, // every pixel is a walk through the atom, so it is drawn a little coarser
  live(element, again) {
    const g = graphics(element, { gpu: (gl) => (more.block ? new Fog(gl) : new Cloud(gl)), plain: (c) => c, again });
    let [on, atom] = [];
    return {
      get flat() { return g.flat; },
      get failed() { return g.failed; },
      get lost() { return !g.made && !g.failed; }, // until the browser gives the graphics card back
      draw(state) {
        if (!g.made) return [];
        const { width, height } = element;
        const s = scene(state);
        const look = state.theme.look;
        if (g.flat) {
          const c = g.made;
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.fillStyle = state.theme.paper;
          c.fillRect(0, 0, width, height);
          return slice(c, { ...state, look }, [width, height]);
        }
        if (on !== g.made) [on, atom] = [g.made];
        if (s.block) {
          if (atom !== s.block) g.made.setBlock((atom = s.block), s.n);
        } else if (atom !== s.atom.radial) {
          atom = s.atom.radial;
          g.made.setAtom(s.atom);
        }
        const { yaw, pitch, closer } = state.angle;
        g.made.draw({ width, height, yaw, pitch, closer, beat: s.beat, gain: s.gain, cut: s.cut, look, coarse: state.coarse });
        return pinned(s.pins, across(state));
      },
      destroy: g.destroy,
    };
  },
  still(c, state) {
    const s = scene(state);
    const { yaw, pitch, closer } = state.angle;
    const [width, height] = [state.w, state.h].map((v) => Math.round(v * density(1.6, state)));
    pixels(c, { width, height, at: [0, 0, state.w, state.h], fill: (out) => softCloud(out, { width, height, ...s, yaw, pitch, closer, look: state.theme.look }) });
    letter(c, pinned(s.pins, across(state)), state);
  },
});
function across({ angle: { yaw, pitch, closer }, w, h }) {
  const { distance, lens } = Cloud.frame(w / h);
  return closely(camera({ target: [0, 0, 0], yaw, pitch, distance, aspect: lens[0] / lens[1], fov: 2 * Math.atan(lens[1]) }), closer).matrix;
}

/** Where a picture is seen from: its own first view, turned by hand or by the page, or straight from above. */
export class Turntable {
  yaw = null;
  pitch = null;
  above = 0; // on the way from 0, the turned view, to 1
  goal = 0;
  #closer = 1;
  touched = false; // whether it is turned another way than it starts, by a hand or by what somebody asked for
  constructor({ low = 0.12, high = 1.45 }) {
    Object.assign(this, { low, high });
  }
  turn(dx, dy) {
    if (this.yaw === null || this.above > 0) return false;
    this.yaw += dx;
    this.pitch = Math.min(Math.max(this.pitch + dy, this.low), this.high);
    return true;
  }
  /** How many times as large as it is at first, from 1 to 6 whatever it is given: an address can have anything in it. */
  get closer() {
    return this.#closer;
  }
  set closer(by) {
    this.#closer = by > 1.001 ? Math.min(by, 6) : 1;
  }
  /** Brings it `by` times as close. True if that changed anything. */
  nearer(by) {
    const was = this.closer;
    this.closer = was * by;
    return this.closer !== was;
  }
  /** Moves on towards the view it is going to. True while it is on the way. */
  advance(seconds) {
    if (this.above === this.goal) return false;
    const step = seconds / 0.7;
    this.above = this.goal > this.above ? Math.min(this.goal, this.above + step) : Math.max(this.goal, this.above - step);
    return true;
  }
  angles(home) {
    this.start ??= home;
    this.yaw ??= home.yaw;
    this.pitch ??= home.pitch;
    const s = this.above * this.above * (3 - 2 * this.above);
    return { yaw: this.yaw * (1 - s) + (home.above ?? 0) * s, pitch: this.pitch * (1 - s) + (Math.PI / 2 - 2e-4) * s, flat: s, closer: this.closer };
  }
}

/**
 * One of a demo's pictures as SVG text, drawn from a frame with no page and no graphics card. `width` and `height` are in points.
 * `yaw`, `pitch`, `above` and `closer` turn it as they do a live one, and `slide` takes its words as there.
 */
export function draw(demo, { frame, params, t }, { picture = "stage", width = 640, height = 360, theme, yaw = null, pitch = null, above = 0, closer = 1, slide = null }) {
  const p = demo.pictures[picture];
  const c = new Recorder(`${demo.name}-`);
  const state = { frame, params, t, w: width, h: height, theme, keep: {}, still: true, slide: Boolean(slide), room: 0, ratio: 1 };
  if (p.home) {
    const table = Object.assign(new Turntable(p), { yaw, pitch, above, closer });
    state.home = p.home(width / height, state);
    state.angle = table.angles(state.home);
  }
  taking(slide, () => p.still(c, state));
  return c.svg(width, height, { title: p.label, paper: theme.paper });
}
