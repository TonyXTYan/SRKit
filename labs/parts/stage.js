// A picture drawn with a 2D context that has scenes of trace.js under its lines and words. The graphics card draws them where there is WebGL 2, and trace.js itself where there is none and for a still.
// While things move the scenes have as many pixels as the graphics card does in time, and once they stand still every pixel, several times over. Only the drawing depends on that.

import { Recorder, pixels } from "../kit/draw.js";
import { canvas } from "../kit/pictures.js";
import { trace } from "./trace.js";
import { Tracer } from "./trace.gl.js";

const REST = 180; // ms after the last picture was done, when a sharp one is due
const GOOD = { moving: 7, rest: 150 }; // ms that a picture may take
const FEWEST = 2.5e5; // pixels that a moving picture keeps if it can, and what it may take for that
const SLOWEST = 30;
const PLAIN = { moving: 9e3, rest: 9e4, still: 6e4 }; // pixels that JavaScript draws
const FINE = { pixels: 3e6, samples: 4 }; // and what a still has where there is a card after all

/** The same scene in a picture `k` times as large. */
const larger = (scene, k) => ({ ...scene, zoom: scene.zoom * k, cx: scene.cx * k, cy: scene.cy * k });
/** What a whole picture of so many pixels is drawn with: a share of them on a side, and how many rays for each, for a card that takes `cost` ms for a million rays. */
export function afford(all, cost, moving) {
  const million = all / 1e6;
  if (!moving) {
    const rays = GOOD.rest / (cost * million);
    return rays >= 1 ? { share: 1, samples: [8, 5, 4, 2, 1].find((n) => n <= rays) } : { share: Math.sqrt(rays), samples: 1 };
  }
  const time = cost * million;
  if (time <= GOOD.moving) return { share: 1, samples: 2 * time <= GOOD.moving ? 2 : 1 };
  const few = Math.min(FEWEST / all, 1);
  const share = Math.max(GOOD.moving / time, few);
  return { share: Math.sqrt(share * time > SLOWEST ? SLOWEST / time : share), samples: 1 };
}

class Stage {
  #tracer;
  #last = -Infinity;
  #timer = null;
  #moving = false;
  #seen = 0;
  cost = 8; // ms for a million rays, until it is known
  constructor() { this.#tracer = Tracer.make(); }
  /**
   * Draws `[{ scene, at: [x, y, w, h] }, …]`, in points, and asks for a sharper picture once nothing has changed for a while. With `at` they go in a picture of their own, in that place of the whole one, and count from
   * its corner.
   */
  paint(c, { w: across, h: down, ratio, again, keep }, parts, at = null) {
    const [left, top, w, h] = at ?? [0, 0, across, down];
    const now = performance.now();
    const moving = at ? this.#moving : now - this.#last < REST;
    this.#moving = moving;
    clearTimeout(this.#timer);
    const all = w * h * ratio * ratio;
    if (this.#tracer) this.#tracer.again = again;
    const tracer = this.#tracer?.lost ? null : this.#tracer;
    const { share, samples } = tracer ? afford(all, this.cost, moving) : { share: Math.min(Math.sqrt((moving ? PLAIN.moving : PLAIN.rest) / all), 1), samples: 1 };
    const k = ratio * share;
    const [width, height] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
    const on = parts.map(({ scene, at: [x, y, wide, high] }) => {
      const [x0, y0] = [Math.round(x * k), Math.round(y * k)];
      return { scene: larger(scene, k), at: [x0, y0, Math.round((x + wide) * k) - x0, Math.round((y + high) * k) - y0] };
    });
    if (tracer) {
      const from = performance.now();
      tracer.draw(width, height, on, samples);
      // Now and then it waits for the card, to know what it can do. The first picture waits for the shader too, and says nothing.
      // A small one that follows on the big one is not asked: what it waits for would be mostly the other.
      if (!at && (this.#seen++ % 12 === 1 || !moving)) {
        const time = tracer.wait(from);
        if (this.#seen > 1) this.cost = 0.5 * this.cost + (0.5 * time * 1e6) / (width * height * samples);
      }
      c.imageSmoothingEnabled = true;
      c.drawImage(tracer.canvas, left, top, w, h);
    } else pixels(c, { width, height, at: [left, top, w, h], fill: (out) => soft(out, width, height, on), keep: (keep[at ? "small" : "soft"] ??= {}) });
    this.#last = performance.now(); // so that the time that a sharp one took doesn't count as rest
    if (moving && again) this.#timer = setTimeout(again, REST + 20);
  }
  destroy() {
    clearTimeout(this.#timer);
    this.#tracer?.destroy();
    this.#tracer = null;
  }
}
const soft = (out, width, height, parts) => trace(out, width, height, (i, j) => parts.findLast(({ at: [x, y, w, h] }) => i >= x && j >= y && i < x + w && j < y + h)?.scene ?? null);

/** A picture of the kind `canvas` whose `draw(c, state)` can call `state.scenes(parts)` for what lies under everything else, and `state.scenes(parts, at)` for a small one in a place of its own. */
export const staged = (draw, more = {}) => {
  const picture = canvas((c, state) => draw(c, { ...state, scenes: (parts, at) => under(c, state, parts, at) }), more);
  return {
    ...picture,
    live(element, redraw) {
      const stage = new Stage();
      const it = picture.live(element, redraw);
      return {
        ...it,
        draw: (state) => it.draw({ ...state, stage, again: redraw }),
        destroy() {
          stage.destroy();
          it.destroy();
        },
      };
    },
  };
};
function under(c, state, parts, place) {
  if (state.stage) return state.stage.paint(c, state, parts, place);
  if (!(c instanceof Recorder)) return undefined; // a test that only counts lines
  const [left, top, w, h] = place ?? [0, 0, state.w, state.h];
  const tracer = Tracer.make();
  const k = Math.min(2, Math.sqrt((tracer ? FINE.pixels : PLAIN.still) / (w * h)));
  const [width, height] = [Math.round(w * k), Math.round(h * k)];
  const on = parts.map(({ scene, at }) => {
    const [x0, y0, x1, y1] = [at[0], at[1], at[0] + at[2], at[1] + at[3]].map((v) => Math.round(v * k));
    return { scene: larger(scene, k), at: [x0, y0, x1 - x0, y1 - y0] };
  });
  pixels(c, {
    width, height, at: [left, top, w, h],
    fill(out) {
      if (!tracer) return void soft(out, width, height, on);
      tracer.draw(width, height, on, FINE.samples);
      tracer.read(out, width, height);
      tracer.destroy();
    },
  });
}
