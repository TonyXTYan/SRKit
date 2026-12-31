// A scene without WebGL 2, on an ordinary 2D canvas: straight from above. PlainSurface takes the same calls as Surface in
// surface.js, so what uses them need not care which it has.

import { phaseColour, tabled, wheel } from "./colour.js";
import { Gathered } from "./gathered.js";
import { themes } from "./style.js";
import { GREY } from "./surface.js";

// Hue and brightness are looked up rather than computed: a frame has 65,000 points and this runs on the page's own thread.
export const HUES = 1024;
export const hues = new Float32Array(3 * HUES);
tabled(() => {
  for (let i = 0; i < HUES; i++) {
    const a = (2 * Math.PI * i) / HUES;
    hues.set(phaseColour(Math.cos(a), Math.sin(a)), 3 * i);
  }
});
const LEVELS = 4096;
const encoded = new Uint8ClampedArray(LEVELS + 1);
for (let i = 0; i <= LEVELS; i++) {
  const c = i / LEVELS;
  encoded[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
}
export const level = (c) => encoded[Math.min(LEVELS, Math.round(c * LEVELS))];

/** Colours `data` (re, im pairs) into the bytes `out`. `size` turns |ψ|² into what brightness follows.
 * With a `hue`, `data` is a height and the share of it that has that phase, as in a `part` surface. */
export function paint(data, out, { gain, size = Math.sqrt, phase = true, hue = null, look = themes.dark.look }) {
  const turn = HUES / (2 * Math.PI);
  const { paper, strength } = look;
  gain *= look.gain;
  const grey = look.light ? [0.03, 0.03, 0.05] : [0.92, 0.94, 1];
  const own = hue === null ? null : phaseColour(Math.cos(hue), Math.sin(hue));
  for (let i = 0, n = data.length / 2; i < n; i++) {
    const re = data[2 * i];
    const im = data[2 * i + 1];
    if (own) {
      const glow = 1 - Math.exp(-gain * Math.abs(re));
      const share = Math.min(Math.max(im, 0), 1);
      for (let k = 0; k < 3; k++) out[4 * i + k] = level(paper[k] * (1 - glow) + (GREY[k] * (1 - share) + own[k] * share) * strength * glow);
      out[4 * i + 3] = 255;
      continue;
    }
    const glow = 1 - Math.exp(-gain * size(re * re + im * im));
    if (phase) {
      const h = 3 * ((Math.round(Math.atan2(im, re) * turn) + HUES) % HUES);
      for (let k = 0; k < 3; k++) out[4 * i + k] = level(paper[k] * (1 - glow) + hues[h + k] * strength * glow);
    } else {
      for (let k = 0; k < 3; k++) out[4 * i + k] = level(paper[k] * (1 - glow) + grey[k] * glow);
    }
    out[4 * i + 3] = 255;
  }
}

function layer(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext("2d") };
}
/** A hidden canvas with one pixel per value of a field `width` across and `height` down. */
function sheet(old, width, height) {
  if (old?.canvas.width === width && old.canvas.height === height) return old;
  const it = layer(width, height);
  return { ...it, image: it.context.createImageData(width, height) };
}

/**
 * The map from the floor to a `width` by `height` canvas, as setTransform's six numbers. `yaw` turns the view as the camera's
 * does: at 0 x runs to the right, at -π/2 it runs up. `bounds` is what must fit: x min, x max, y min, y max.
 */
export function fromAbove([x0, x1, y0, y1], { width, height, yaw, margin = 0.94 }) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const across = Math.abs(c) * (x1 - x0) + Math.abs(s) * (y1 - y0);
  const up = Math.abs(s) * (x1 - x0) + Math.abs(c) * (y1 - y0);
  const k = margin * Math.min(width / across, height / up);
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return [k * c, k * s, k * s, -k * c, width / 2 - k * (c * mx + s * my), height / 2 - k * (s * mx - c * my)];
}

/** What a body of revolution covers on the floor: a disc, or a strip as long as it is tall once it lies down. */
function shadow({ lathe, at: [x, y], lean = 0, toward = 0 }) {
  const wide = Math.max(...lathe.map(([r]) => r));
  const long = lathe.at(-1)[1] * Math.sin(lean);
  const [c, s] = [Math.cos(toward), Math.sin(toward)];
  return Array.from({ length: 24 }, (_, i) => {
    const a = (2 * Math.PI * (i + 0.5)) / 24;
    const u = wide * Math.cos(a) + (Math.cos(a) > 0 ? long : 0);
    const v = wide * Math.sin(a);
    return [x + u * c - v * s, y + u * s + v * c];
  });
}

const rgb = (tint) => tint.map((v) => Math.round(255 * v)).join(" ");

export class PlainSurface {
  flat = true;
  constructor(context, { cut = 1e9, lines = 10, part = false } = {}) {
    Object.assign(this, { context, cut, lines, part });
    this.solids = [];
    this.dots = { xyz: null, count: 0, drawn: 0, layer: null, key: "", gathered: new Gathered() };
  }
  setField(grid, data) {
    this.grid = grid;
    this.data = data;
    this.stale = true;
  }
  setSolids(prisms) {
    this.solids = prisms;
  }
  setScreen(x, y0, y1, height) {
    this.screen = { x, y0, y1, height };
  }
  setDots(xyz, count) {
    if (this.dots.gathered.known(xyz, count) < this.dots.count) this.dots.key = ""; // others than before, so start the layer again
    Object.assign(this.dots, { xyz, count });
  }
  draw({ width, height, yaw, points, gain = 2.2, dotSize = 3, hue = 0, look = themes.dark.look }) {
    const { context: c, grid, screen } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = look.sheet;
    c.fillRect(0, 0, width, height);
    if (!grid) return;
    if (this.stale || this.look !== look || this.hue !== hue || this.wheel !== wheel()) {
      this.stale = false;
      this.wheel = wheel();
      this.look = look;
      this.hue = hue;
      // The field's rows are x and its columns y, so the sheet has y across and x down.
      this.field = sheet(this.field, grid.ny, grid.nx);
      paint(this.data, this.field.image.data, { gain, hue: this.part ? hue : null, look });
      this.field.context.putImageData(this.field.image, 0, 0);
    }
    const [xs, ys] = [0, 1].map((i) => points.map((p) => p[i]));
    // The upright screen is a line from here, so it is laid on its back, away from the slits.
    const bounds = [Math.min(...xs), Math.max(...xs, screen ? screen.x + screen.height : -Infinity), Math.min(...ys), Math.max(...ys)];
    const at = fromAbove(bounds, { width, height, yaw });
    this.at = at;
    const pixel = 1 / Math.hypot(at[0], at[1]);
    c.setTransform(...at);

    const rows = Math.min(grid.nx, Math.ceil((this.cut - grid.x[0]) / grid.dx));
    c.save();
    c.transform(0, grid.dy, grid.dx, 0, grid.x[0] - grid.dx / 2, grid.y[0] - grid.dy / 2);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.field.canvas, 0, 0, grid.ny, rows, 0, 0, grid.ny, rows);
    c.restore();

    // Floor lines, only where the wave is fainter than they are.
    const [xa, xb] = [grid.x[0], grid.x[0] + rows * grid.dx];
    const [ya, yb] = [grid.y[0], grid.y[0] + grid.ny * grid.dy];
    c.globalCompositeOperation = look.light ? "darken" : "lighten";
    c.beginPath();
    const { lines } = this;
    for (let x = lines * Math.ceil(xa / lines); x < xb; x += lines) c.moveTo(x, ya), c.lineTo(x, yb);
    for (let y = lines * Math.ceil(ya / lines); y < yb; y += lines) c.moveTo(xa, y), c.lineTo(xb, y);
    c.lineWidth = pixel;
    c.strokeStyle = look.floor;
    c.stroke();
    c.globalCompositeOperation = "source-over";

    const outline = (corners, fill, stroke) => {
      c.beginPath();
      corners.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y));
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.lineWidth = 1.5 * pixel;
      c.strokeStyle = stroke;
      c.stroke();
    };
    for (const s of this.solids) outline(s.outline ?? shadow(s), `rgb(${rgb(look.glass)} / ${0.15 + (s.light ?? 0.1)})`, `rgb(${rgb(look.rim)} / 0.7)`);
    if (screen) {
      const { x, y0, y1, height: tall } = screen;
      outline([[x, y0], [x + tall, y0], [x + tall, y1], [x, y1]], `rgb(${rgb(look.glass)} / 0.09)`, `rgb(${rgb(look.rim)} / 0.55)`);
      this.#dots(width, height, at, dotSize, `rgb(${rgb(look.dot)} / 0.8)`);
    } else if (this.dots.count) { // over the floor, where they may be others in every picture. What stands beside the map would tell nothing from here
      c.fillStyle = `rgb(${rgb(look.dot)} / 0.8)`;
      const { xyz, count } = this.dots;
      const wide = dotSize * pixel;
      for (let i = 0; i < count; i++) if (xyz[3 * i + 1] >= ya) c.fillRect(xyz[3 * i] - wide / 2, xyz[3 * i + 1] - wide / 2, wide, wide);
    }
  }
  /** Dots stay where they land, so each is drawn once, on a layer of its own. */
  #dots(width, height, at, size, style) {
    const { dots, screen, context: c } = this;
    const key = [width, height, style, ...at].join();
    if (dots.key !== key) {
      dots.key = key;
      dots.drawn = 0;
      dots.layer = layer(width, height);
      dots.layer.context.fillStyle = style;
    }
    const { context: l, canvas } = dots.layer;
    for (let i = dots.drawn; i < dots.count; i++) {
      const x = screen.x + dots.xyz[3 * i + 2];
      const y = dots.xyz[3 * i + 1];
      l.fillRect(at[0] * x + at[2] * y + at[4] - size / 2, at[1] * x + at[3] * y + at[5] - size / 2, size, size);
    }
    dots.drawn = dots.count;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(canvas, 0, 0);
  }
}
