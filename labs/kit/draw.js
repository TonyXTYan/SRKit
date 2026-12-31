// What pictures drawn with a 2D context share: the styles of style.js, a few strokes, and a context that writes SVG instead of pixels, so that
// the code that draws a demo on the screen also draws its still.

export { NIGHT, SANS, SERIF, themeOf, themes } from "./style.js";
import { wheel } from "./colour.js";
import { SANS } from "./style.js";

export const percent = (p) => `${(100 * Math.min(Math.max(p, 0), 1)).toFixed(1)}%`;
export const count = (n) => n.toLocaleString("en-AU");
/** A number with a real minus sign, and none where it rounds to zero. */
export const signed = (v, digits, plus = "") => {
  const size = Math.abs(v).toFixed(digits);
  return `${Number(size) === 0 ? "" : v < 0 ? "−" : plus}${size}`;
};
/** The lowest value of a map that can go below zero. */
export const lowestOf = (v) => (v > -5e-4 ? "nowhere negative" : signed(v, v > -0.0995 ? 3 : 2));

export function polyline(c, points, style, width = 2, dash = []) {
  c.beginPath();
  points.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y));
  c.setLineDash(dash);
  c.strokeStyle = style;
  c.lineWidth = width;
  c.stroke();
  c.setLineDash([]);
}
/** Many lines as one: a canvas needs a tenth of the time for that. Where they cross they do not add up. */
export function polylines(c, lines, style, width = 2) {
  if (!lines.length) return;
  c.beginPath();
  for (const points of lines) points.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y));
  c.strokeStyle = style;
  c.lineWidth = width;
  c.stroke();
}
export function disc(c, x, y, r, fill, edge = null, width = 1.5) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (!edge) return;
  c.strokeStyle = edge;
  c.lineWidth = width;
  c.stroke();
}
/** A soft light, such as a source of particles. */
export function glow(c, x, y, r, theme) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, theme.veil(0.9));
  g.addColorStop(0.25, theme.veil(0.35));
  g.addColorStop(1, theme.veil(0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

/**
 * Pixels made by a function: `fill(data)` gets the RGBA bytes, row by row from the top. It draws on any context that pictures are
 * drawn on, the SVG one included. `keep`, an object of the caller's, spares a new canvas for every frame, and with a `key` even the
 * work of filling it for as long as that stays the same.
 */
export function pixels(c, { width, height, fill, at: [x, y, w, h], smooth = true, keep = {}, key = null }) {
  if (c instanceof Recorder) {
    const data = new Uint8ClampedArray(4 * width * height);
    fill(data);
    c.picture(png(width, height, data), x, y, w, h, smooth);
    return;
  }
  if (keep.canvas?.width !== width || keep.canvas.height !== height) {
    keep.canvas = Object.assign(document.createElement("canvas"), { width, height });
    keep.context = keep.canvas.getContext("2d");
    keep.image = keep.context.createImageData(width, height);
    keep.key = null;
  }
  const now = key === null ? null : `${key} ${wheel()}`;
  if (now === null || now !== keep.key) {
    keep.key = now;
    fill(keep.image.data);
    keep.context.putImageData(keep.image, 0, 0);
  }
  c.imageSmoothingEnabled = smooth;
  c.drawImage(keep.canvas, x, y, w, h);
  c.imageSmoothingEnabled = true;
}

/**
 * Part of a picture that is drawn once and then only copied, for as long as `key` stays the same: `paint(c)` draws on a canvas of its own, in the coordinates of the whole picture, and nothing of it
 * shows more than `spill` points outside `at`. `keep` is an object of the caller's. For a still it simply draws.
 */
export function layer(c, { at: [x, y, w, h], spill = 8, keep, key, theme }, paint) {
  if (c instanceof Recorder || typeof document === "undefined") return void paint(c);
  const { a, d, e, f } = c.getTransform();
  const [left, top] = [Math.floor((x - spill) * a + e), Math.floor((y - spill) * d + f)];
  const [width, height] = [Math.ceil((x + w + spill) * a + e) - left, Math.ceil((y + h + spill) * d + f) - top];
  if (width < 1 || height < 1) return;
  const whole = [key, left, top, width, height, a, d].join(" ");
  prepared(c, keep, theme, whole, width, height, [a, 0, 0, d, e - left, f - top], paint);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(keep.canvas, left, top);
  c.restore();
}
/**
 * The same small thing at many places: drawn once, then stamped. `paint(c, x, y)` draws it around a point, and none of it is further from there than `half`, [across, down]. A canvas on a graphics card
 * does hundreds of these in the time of a few strokes.
 */
export function stamps(c, places, { half: [across, down], keep, key, theme }, paint) {
  if (c instanceof Recorder || typeof document === "undefined") {
    for (const [x, y] of places) paint(c, x, y);
    return;
  }
  const { a, d } = c.getTransform();
  const [width, height] = [Math.ceil(2 * across * a), Math.ceil(2 * down * d)];
  prepared(c, keep, theme, [key, width, height, a, d].join(" "), width, height, [a, 0, 0, d, 0, 0], (on) => paint(on, across, down));
  for (const [x, y] of places) c.drawImage(keep.canvas, x - across, y - down, width / a, height / d);
}
function prepared(c, keep, theme, key, width, height, how, paint) {
  key += wheel();
  if (keep.key === key && keep.theme === theme) return;
  const canvas = (keep.canvas ??= document.createElement("canvas"));
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  const on = canvas.getContext("2d");
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.clearRect(0, 0, width, height);
  on.setTransform(...how);
  for (const name of ["lineJoin", "lineCap", "textAlign", "textBaseline", "font"]) on[name] = c[name];
  paint(on);
  Object.assign(keep, { key, theme });
}

// --- SVG ----------------------------------------------------------------------------------------------------------------------
const n = (v) => String(Math.round(v * 100) / 100);
const escape = (s) => String(s).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** "rgb(1 2 3 / 0.4)" is newer than some of what reads SVG, so opacity goes in an attribute of its own. */
function paint(style, attribute, alpha) {
  const m = /^rgb\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?: *[/,] *([\d.]+))?\)$/.exec(style);
  const colour = m ? `#${m.slice(1, 4).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}` : style;
  const a = alpha * (m?.[4] ?? 1);
  return ` ${attribute}="${escape(colour)}"${a < 1 ? ` ${attribute}-opacity="${n(a)}"` : ""}`;
}
/**
 * The part of a canvas's 2D context that the demos draw with, as SVG. Anything else a picture calls is missing here, so it fails
 * in the tests rather than leave a hole in a still.
 */
export class Recorder {
  #body = [];
  #defs = [];
  #path = "";
  #dash = [];
  #stack = [];
  fillStyle = "#000";
  strokeStyle = "#000";
  lineWidth = 1;
  globalAlpha = 1;
  font = `13px ${SANS}`;
  textAlign = "start";
  textBaseline = "alphabetic";
  lineJoin = "miter";
  lineCap = "butt";
  imageSmoothingEnabled = true;
  constructor(id = "q") {
    this.id = id;
  }
  static #kept = ["fillStyle", "strokeStyle", "lineWidth", "globalAlpha", "font", "textAlign", "textBaseline", "lineJoin", "lineCap"];
  save() {
    this.#stack.push([Recorder.#kept.map((k) => this[k]), this.#dash, 0]);
  }
  restore() {
    const [kept, dash, groups] = this.#stack.pop();
    Recorder.#kept.forEach((k, i) => (this[k] = kept[i]));
    this.#dash = dash;
    this.#body.push("</g>".repeat(groups));
  }
  #group(attributes) {
    if (!this.#stack.length) throw new Error("save() before moving, turning or clipping a still");
    this.#stack.at(-1)[2]++;
    this.#body.push(`<g ${attributes}>`);
  }
  translate(x, y) {
    this.#group(`transform="translate(${n(x)} ${n(y)})"`);
  }
  rotate(a) {
    this.#group(`transform="rotate(${n((a * 180) / Math.PI)})"`);
  }
  scale(x, y) {
    this.#group(`transform="scale(${x} ${y})"`);
  }
  clip() {
    const id = `${this.id}${this.#defs.length}`;
    this.#defs.push(`<clipPath id="${id}"><path d="${this.#path}"/></clipPath>`);
    this.#group(`clip-path="url(#${id})"`);
  }
  beginPath() {
    this.#path = "";
  }
  closePath() {
    this.#path += "Z";
  }
  moveTo(x, y) {
    this.#path += `M${n(x)} ${n(y)}`;
  }
  lineTo(x, y) {
    this.#path += `${this.#path ? "L" : "M"}${n(x)} ${n(y)}`;
  }
  quadraticCurveTo(a, b, x, y) {
    this.#path += `Q${n(a)} ${n(b)} ${n(x)} ${n(y)}`;
  }
  bezierCurveTo(a, b, c, d, x, y) {
    this.#path += `C${n(a)} ${n(b)} ${n(c)} ${n(d)} ${n(x)} ${n(y)}`;
  }
  rect(x, y, w, h) {
    this.#path += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  }
  arc(x, y, r, from, to, back = false) {
    this.ellipse(x, y, r, r, 0, from, to, back);
  }
  ellipse(x, y, rx, ry, turn, from, to, back = false) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (a) => {
      const [u, v] = [rx * Math.cos(a), ry * Math.sin(a)];
      return `${n(x + u * c - v * s)} ${n(y + u * s + v * c)}`;
    };
    // An arc of SVG cannot be a whole turn, so every arc goes in two halves.
    const full = 2 * Math.PI;
    let sweep = to - from;
    if (Math.abs(sweep) >= full) sweep = Math.sign(sweep) * full;
    else if (back) sweep = -((((-sweep % full) + full) % full));
    else sweep = ((sweep % full) + full) % full;
    const half = `A${n(rx)} ${n(ry)} ${n((turn * 180) / Math.PI)} 0 ${sweep < 0 ? 0 : 1}`;
    this.#path += `${this.#path && !this.#path.endsWith("Z") ? "L" : "M"}${at(from)}${half} ${at(from + sweep / 2)}${half} ${at(from + sweep)}`;
  }
  setLineDash(dash) {
    this.#dash = dash;
  }
  #ink(style, attribute) {
    return paint(typeof style === "string" ? style : style.url(), attribute, this.globalAlpha);
  }
  fill() {
    this.#body.push(`<path d="${this.#path}"${this.#ink(this.fillStyle, "fill")}/>`);
  }
  stroke() {
    const dash = this.#dash.length ? ` stroke-dasharray="${this.#dash.map(n).join(" ")}"` : "";
    this.#body.push(`<path d="${this.#path}" fill="none"${this.#ink(this.strokeStyle, "stroke")} stroke-width="${n(this.lineWidth)}" stroke-linejoin="${this.lineJoin}" stroke-linecap="${this.lineCap}"${dash}/>`);
  }
  fillRect(x, y, w, h) {
    if (w <= 0 || h <= 0) return;
    this.#body.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${this.#ink(this.fillStyle, "fill")}/>`);
  }
  strokeRect(x, y, w, h) {
    this.beginPath();
    this.rect(x, y, w, h);
    this.stroke();
  }
  measureText(text) {
    return { width: 0.52 * parseFloat(/([\d.]+)px/.exec(this.font)[1]) * [...String(text)].length }; // near enough to lay words out by
  }
  fillText(text, x, y) {
    const [, style, weight, size, family] = /^(italic )?(?:(\d+|bold) )?([\d.]+)px (.*)$/.exec(this.font);
    const anchor = { center: "middle", right: "end", end: "end" }[this.textAlign] ?? "start";
    // Not every reader of SVG knows dominant-baseline, so the line is moved by hand.
    const drop = { middle: 0.34, top: 0.78, hanging: 0.78, bottom: -0.2 }[this.textBaseline] ?? 0;
    this.#body.push(`<text x="${n(x)}" y="${n(y + drop * size)}" font-family="${escape(family)}" font-size="${size}"${style ? ' font-style="italic"' : ""}${weight ? ` font-weight="${weight}"` : ""} text-anchor="${anchor}"${this.#ink(this.fillStyle, "fill")}>${escape(text)}</text>`);
  }
  #gradient(kind, place) {
    const stops = [];
    const id = `${this.id}${this.#defs.length}`;
    const slot = this.#defs.push("") - 1;
    return {
      addColorStop: (at, colour) => stops.push(`<stop offset="${n(at)}"${paint(colour, "stop-color", 1).replace("stop-color-opacity", "stop-opacity")}/>`),
      url: () => {
        this.#defs[slot] = `<${kind} id="${id}" gradientUnits="userSpaceOnUse" ${place}>${stops.join("")}</${kind}>`;
        return `url(#${id})`;
      },
    };
  }
  createLinearGradient(x1, y1, x2, y2) {
    return this.#gradient("linearGradient", `x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"`);
  }
  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    return this.#gradient("radialGradient", `cx="${n(x1)}" cy="${n(y1)}" r="${n(r1)}"`);
  }
  /** A picture given as a data address, such as `png` makes. */
  picture(address, x, y, w, h, smooth = true) {
    const alpha = this.globalAlpha < 1 ? ` opacity="${n(this.globalAlpha)}"` : "";
    this.#body.push(`<image x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none"${smooth ? "" : ' image-rendering="pixelated"'}${alpha} xlink:href="${address}"/>`);
  }
  svg(width, height, { title = "", paper = null } = {}) {
    const back = paper ? `<rect width="${n(width)}" height="${n(height)}" fill="${paper}"/>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}">${title && `<title>${escape(title)}</title>`}<defs>${this.#defs.join("")}</defs>${back}${this.#body.join("")}</svg>`;
  }
}

// --- PNG ----------------------------------------------------------------------------------------------------------------------
const TABLE = Uint32Array.from({ length: 256 }, (_, k) => {
  for (let i = 0; i < 8; i++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1;
  return k;
});
function base64(bytes) {
  const digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const out = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out.push(digits[v >> 18] + digits[(v >> 12) & 63] + (i + 1 < bytes.length ? digits[(v >> 6) & 63] : "=") + (i + 2 < bytes.length ? digits[v & 63] : "="));
  }
  return out.join("");
}
/** RGBA bytes as a PNG in a data address. Not compressed: that needs nothing from the page or from Node, and a PDF packs it anyway. */
export function png(width, height, rgba) {
  const row = 3 * width + 1;
  const raw = new Uint8Array(row * height); // opaque, so three bytes a pixel, after one that says the row is as it is
  for (let j = 0, q = 0; j < height; j++) {
    for (let i = 0, p = j * row + 1; i < width; i++, q += 4) {
      raw[p++] = rgba[q];
      raw[p++] = rgba[q + 1];
      raw[p++] = rgba[q + 2];
    }
  }
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const packed = new Uint8Array(raw.length + 5 * blocks + 6);
  packed.set([0x78, 0x01]);
  let at = 2;
  for (let b = 0; b < blocks; b++) {
    const part = raw.subarray(65535 * b, 65535 * (b + 1));
    packed.set([b === blocks - 1 ? 1 : 0, part.length & 255, part.length >> 8, ~part.length & 255, (~part.length >> 8) & 255], at);
    packed.set(part, at + 5);
    at += 5 + part.length;
  }
  let [a, b] = [1, 0];
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    b = (b + a) % 65521;
  }
  const big = (v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  packed.set(big(((b << 16) | a) >>> 0), at);
  const chunk = (name, data) => {
    const body = new Uint8Array(4 + data.length);
    body.set(Array.from(name, (ch) => ch.charCodeAt(0)));
    body.set(data, 4);
    let crc = 0xffffffff;
    for (const v of body) crc = TABLE[(crc ^ v) & 255] ^ (crc >>> 8);
    return [big(data.length), body, big((crc ^ 0xffffffff) >>> 0)];
  };
  const parts = [[137, 80, 78, 71, 13, 10, 26, 10], ...chunk("IHDR", [...big(width), ...big(height), 8, 2, 0, 0, 0]), ...chunk("IDAT", packed), ...chunk("IEND", [])];
  const file = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let from = 0;
  for (const p of parts) {
    file.set(p, from);
    from += p.length;
  }
  return `data:image/png;base64,${base64(file)}`;
}
