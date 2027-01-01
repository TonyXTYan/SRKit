// Pictures and films of a demo to keep, made in the page that shows it. Nothing is sent anywhere.
//
// There are two ways to a film. `film` works a run out again, frame by frame, from its settings and its seed: none is dropped, however
// slow the demo or large the picture. `recording` takes what a view shows while it shows it, for what a hand has done.

import { settle } from "./define.js";
import { NAME } from "./brand.js";
import { DEFAULT, themeOf } from "./style.js";
import { connect } from "./line.js";
import { mp4 } from "./mp4.js";
import { LARGEST, Turntable, letter } from "./pictures.js";
import { Zip } from "./zip.js";
import { plain } from "./tex.js";

const MOST = 20000; // frames
const LONGEST = 600; // seconds of a recording, which would otherwise go on in a page that was left alone
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** Lets the page answer to its reader. A timer would do it too, but those are held back in a page that is out of sight. */
const breathe = () => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => (port1.close(), done());
  port2.postMessage(0);
});
const sheet = (width, height) => Object.assign(document.createElement("canvas"), { width, height });
/** A size in pixels that a film can have: whole and even. */
const sized = ({ width = 1920, height = 1080 }) => [width, height].map((v) => {
  if (!(v >= 16 && v <= LARGEST)) throw new RangeError(`A picture can be from 16 to ${LARGEST} pixels wide and high, not ${v}.`);
  return 2 * Math.round(v / 2);
});

/** One of a demo's pictures on a canvas of its own, which is on no page, drawn as on the screen but without anything for a hand. */
class Easel {
  constructor(demo, { picture = "stage", points, theme = DEFAULT, yaw = null, pitch = null, above = 0, closer = 1, ...size }) {
    this.picture = demo.pictures[picture];
    if (!this.picture) throw new RangeError(`lab ${demo.name}: its pictures are ${Object.keys(demo.pictures).join(", ")}, not "${picture}"`);
    const [width, height] = sized(size);
    this.theme = themeOf(theme);
    // Laid out so that the shorter side is 540 points long: words then have about the size they have on a page.
    this.w = points ?? (540 * width) / Math.min(width, height);
    this.ratio = width / this.w;
    this.h = height / this.ratio;
    this.canvas = sheet(width, height);
    this.drawn = this.picture.live(this.canvas, () => {});
    this.keep = {};
    if (!this.picture.home) return;
    this.table = Object.assign(new Turntable(this.picture), { yaw, pitch, closer, above: +above, goal: +above });
    this.front = sheet(width, height); // a 3D picture's letters go over it, as they do on a page
  }
  /** Draws `shown`, `seconds` after the one before. */
  draw(shown, seconds = 0) {
    const { w, h, theme, ratio, picture, table, canvas, front, drawn } = this;
    const state = { ...shown, w, h, theme, ratio, keep: this.keep, still: false, hands: false, room: 0, head: 0 };
    if (table) {
      if (picture.spin && !drawn.flat) table.turn(seconds * picture.spin, 0);
      state.home = picture.home(w / h, state);
      state.angle = table.angles(state.home);
    }
    const pins = drawn.draw(state) ?? [];
    if (drawn.failed) throw new Error("This picture's graphics did not start in this browser.");
    if (!front) return canvas;
    over(front.getContext("2d"), canvas, pins, { ...state, ratio });
    return front;
  }
  close() {
    this.drawn.destroy();
    for (const it of [this.canvas, this.front]) if (it) it.width = it.height = 1;
  }
}
/** A picture and its letters on one canvas. */
function over(c, canvas, pins, state) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(canvas, 0, 0, c.canvas.width, c.canvas.height);
  const k = c.canvas.width / state.w;
  c.setTransform(k, 0, 0, k, 0, 0);
  letter(c, pins, state);
}
const png = (canvas) => new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("This browser cannot make a picture that large."))), "image/png"));

/** One frame, `shown`, as a PNG picture `width` by `height` pixels in a Blob. `points` is how many points wide it is laid out: fewer make its words larger. */
export async function picture(demo, shown, options = {}) {
  if (!shown) throw new Error(`lab ${demo.name}: there is nothing to see yet`);
  const easel = new Easel(demo, options);
  try {
    return await png(easel.draw(shown));
  } finally {
    easel.close();
  }
}

/** A run's frames one by one, evenly spaced in the time of a film, for as long as `seconds` or up to the time `to`. */
async function* frames(demo, { params, seed, from = 0, to = null, seconds = null, fps, speed, worker, signal }) {
  let answer;
  const line = connect(demo, (message) => answer(message), worker);
  const ask = (message) => new Promise((done, fail) => {
    answer = (it) => (it.failed ? fail(new Error(it.failed)) : done(it));
    line(message);
  });
  try {
    let it = await ask({ open: { name: demo.name, params, seed, fixed: true }, seek: from });
    const last = Math.min(to ?? Infinity, it.end);
    // Where neither it nor the run itself says when to stop, ten seconds.
    const least = seconds ?? (it.pace > 0 && last < Infinity ? null : 10);
    for (let i = 0, at = it.t; ; i++) {
      if (i === MOST) throw new RangeError(`That is more than ${MOST} frames. Make it shorter, faster, or with fewer frames a second.`);
      yield { shown: it, i, done: least === null ? Math.min((at - from) / (last - from || 1), 1) : (i + 1) / Math.round(least * fps) };
      signal?.throwIfAborted();
      if (least !== null && i + 1 >= Math.round(least * fps)) return;
      if (at >= last && it.pace > 0) return;
      at += (it.pace * speed) / fps;
      if (at > last * (1 - 1e-9)) at = last;
      it = await ask({ seek: at });
      await breathe();
    }
  } finally {
    line.close();
  }
}

/** The numbers of each frame as a table: its time, and every reading that is a number. */
const csv = (rows, unit) => {
  const names = [...new Set(rows.flatMap(([, readings]) => Object.keys(readings).filter((k) => typeof readings[k] === "number")))];
  const cell = (v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return [["seconds", unit ? `t (${unit})` : "t", ...names], ...rows.map(([at, readings, t]) => [at, t, ...names.map((k) => readings[k] ?? "")])]
    .map((row) => row.map((v) => cell(typeof v === "number" ? String(+v.toPrecision(9)) : v)).join(",")).join("\n").concat("\n");
};

/**
 * A film of a run from its settings, frame by frame. All of it optional:
 *   as              "film", an MP4 file where the browser can make one; "frames", a ZIP archive with a PNG picture for each frame, their
 *                   numbers and the settings; or "numbers", a table of the readings alone, for which nothing is drawn
 *   params, seed    as in mount(). Without a seed it is a sample of its own
 *   from, to        times in the demo's own unit. From the start to the end, if left out
 *   seconds         how long the film lasts, instead of `to`: ten where neither says when to stop
 *   fps, speed      frames a second, 30, and how fast it plays against its usual pace
 *   width, height   in pixels, 1920 by 1080; `points`, how many points wide it is laid out
 *   theme, picture, yaw, pitch, above, closer, worker   as in mount()
 *   progress        called with the share that is done, from 0 to 1
 *   signal          an AbortSignal that stops it
 * Gives { blob, name, type, frames, seconds, codec }.
 */
export async function film(demo, options = {}) {
  const { as = "film", params: given, seed = Math.floor(Math.random() * 2 ** 32), fps = 30, speed = 1, progress = () => {}, signal, worker = true } = options;
  if (!["film", "frames", "numbers"].includes(as)) throw new RangeError(`a film can be saved as film, frames, numbers, not "${as}"`);
  if (!(fps > 0 && fps <= 120)) throw new RangeError(`A film can have up to 120 frames a second, not ${fps}.`);
  if (!(speed > 0)) throw new RangeError(`A film cannot play at ${speed} times its usual pace.`);
  const params = settle(demo, given);
  const easel = as === "numbers" ? null : new Easel(demo, options);
  const [width, height] = easel ? [easel.canvas.width, easel.canvas.height] : [];
  const rows = [];
  let to = null;
  try {
    if (as === "film") to = await reel({ width, height, fps });
    if (as === "frames") to = archive(demo);
    for await (const { shown, i, done } of frames(demo, { ...options, params, seed, fps, speed, worker })) {
      rows.push([i / fps, demo.readings(shown.frame, shown.params), shown.t]);
      if (easel) await to.add(easel.draw(shown, i ? 1 / fps : 0), i / fps);
      progress(done);
    }
    const about = { frames: rows.length, seconds: rows.length / fps };
    const numbers = csv(rows, plain(demo.clock.unit));
    const name = (end) => `${NAME}-${demo.name}${easel ? `-${width}x${height}` : ""}.${end}`;
    if (as === "numbers") return { blob: new Blob([numbers], { type: "text/csv" }), name: name("csv"), type: "text/csv", ...about };
    if (as === "frames") {
      const { from = 0, theme = DEFAULT, picture: which = "stage" } = options;
      await to.zip.add("numbers.csv", numbers);
      await to.zip.add("settings.json", `${JSON.stringify({ demo: demo.name, params, seed, from, speed, fps, theme: themeOf(theme).name, picture: which, width, height, ...about }, null, 2)}\n`);
    }
    const { blob, end, codec } = await to.end(rows.length / fps);
    return { blob, name: name(end), type: blob.type, codec, ...about };
  } finally {
    to?.close?.();
    easel?.close();
  }
}
/** Pictures into an archive. */
function archive(demo) {
  const zip = new Zip();
  let n = 0;
  return {
    zip,
    async add(canvas) {
      await zip.add(`${demo.name}-${String(++n).padStart(5, "0")}.png`, await png(canvas));
    },
    end: () => ({ blob: zip.end(), end: "zip" }),
  };
}

// --- films ----------------------------------------------------------------------------------------------------------------------
// H.264 first, which plays everywhere, by the least of its levels that holds the picture, and then VP9, which browsers and VLC play.
// Chrome has had encoders for a page since 94, Safari since 16.4 and Firefox on a computer since 130, and which formats they make depends on the
// system too. So each is asked, and where there is none at all MediaRecorder takes the film down as it plays.
const LEVELS = [[3600, 108000, "1f"], [8192, 245760, "28"], [8704, 522240, "2a"], [36864, 983040, "33"], [36864, 2073600, "34"], [139264, 4177920, "3c"], [139264, 16711680, "3e"]]; // blocks in a frame, and in a second
export function codecs({ width, height, fps }) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level = LEVELS.find(([frame, second]) => blocks <= frame && blocks * fps <= second)?.[2];
  const h264 = level ? ["6400", "4d00", "4200"].map((profile) => `avc1.${profile}${level}`) : [];
  return [...h264, `vp09.00.${blocks * fps > 522240 ? 52 : 41}.08`];
}
async function encoder({ width, height, fps }) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  // Thin lines on black and slow colours: more than a camera's film needs, so that neither smears.
  const bitrate = Math.round(Math.min(Math.max(0.16 * width * height * fps, 3e6), 80e6));
  for (const codec of codecs({ width, height, fps })) {
    const config = { codec, width, height, bitrate, framerate: fps, latencyMode: "quality", ...(codec.startsWith("avc1") && { avc: { format: "avc" } }) };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch { /* it has not heard of this one */ }
  }
  return null;
}
/** What turns canvases into a film: `await add(canvas, at)` with its time in seconds, then `end(until)`. */
async function reel(size) {
  const config = await encoder(size);
  if (config) return coded(config);
  const type = typeof MediaRecorder !== "undefined" && HTMLCanvasElement.prototype.captureStream
    && ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((it) => MediaRecorder.isTypeSupported(it));
  if (!type) throw new Error("This browser cannot make films. It can still save the frames.");
  return taken(type, size);
}
function coded(config) {
  const chunks = [];
  let [read, wrong, key] = [null, null, -Infinity];
  const it = new VideoEncoder({
    output(chunk, about) {
      if (about?.decoderConfig) read = about.decoderConfig;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, key: chunk.type === "key", at: chunk.timestamp / 1e6 });
    },
    error: (e) => (wrong = e),
  });
  it.configure(config);
  return {
    get busy() {
      return it.encodeQueueSize > 4;
    },
    async add(canvas, at) {
      const keyFrame = at - key >= 2; // so that a player can jump to any place
      if (keyFrame) key = at;
      const frame = new VideoFrame(canvas, { timestamp: Math.round(at * 1e6) });
      try {
        if (wrong) throw wrong;
        it.encode(frame, { keyFrame });
      } finally {
        frame.close();
      }
      while (this.busy && !wrong) await pause(2);
      if (wrong) throw wrong;
    },
    async end(until) {
      if (!wrong) await it.flush();
      if (wrong) throw wrong;
      return { blob: mp4({ chunks, until, width: config.width, height: config.height, config: { codec: config.codec, ...read } }), end: "mp4", codec: config.codec };
    },
    close() {
      if (it.state !== "closed") it.close();
    },
  };
}
/** The older way, for a browser without encoders of its own for a page: it records a canvas while the film plays on it, at its true pace. */
function taken(type, { width, height, fps }) {
  const canvas = sheet(width, height);
  const c = canvas.getContext("2d");
  c.fillRect(0, 0, width, height);
  const stream = canvas.captureStream(fps);
  const it = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.min(0.16 * width * height * fps, 40e6) });
  const parts = [];
  it.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const over = new Promise((done, fail) => {
    it.onstop = done;
    it.onerror = (e) => fail(e.error ?? new Error("The recording stopped by itself."));
  });
  over.catch(() => {});
  let start = null;
  const until = async (at) => {
    const wait = start + 1000 * at - performance.now();
    if (wait > 0) await pause(wait);
  };
  return {
    busy: false,
    async add(from, at) {
      if (start !== null) await until(at);
      c.drawImage(from, 0, 0);
      if (start !== null) return;
      it.start(1000);
      start = performance.now() - 1000 * at;
    },
    async end(at) {
      await until(at);
      it.stop();
      await over;
      return { blob: new Blob(parts, { type: type.split(";")[0] }), end: type.includes("mp4") ? "mp4" : "webm", codec: it.mimeType || type };
    },
    close() {
      if (it.state !== "inactive") it.stop();
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}

/**
 * Films what `view` shows from now on, whatever is done with it: `await recording(view)`, then `stop()`, which gives what film() gives. The
 * picture has the size it has on the screen of a computer that keeps up, or `width` pixels at most, however finely it is drawn here. Buttons and the pointer are not on it, and neither is sound. It
 * ends by itself after `longest` seconds, 600, or when the view does, which the signal `gone` tells.
 */
export async function recording(view, { width: most = 1920, fps = 60, longest = LONGEST, gone } = {}) {
  const { main, demo } = view;
  const [width, height] = main.usual, k = Math.min(1, most / width);
  const size = Object.fromEntries(Object.entries({ width, height }).map(([side, v]) => [side, Math.max(16, 2 * Math.round((k * v) / 2))]));
  const to = await reel({ ...size, fps });
  if (gone?.aborted) {
    to.close();
    gone.throwIfAborted();
  }
  const canvas = sheet(size.width, size.height);
  const c = canvas.getContext("2d");
  const start = performance.now();
  const now = () => (performance.now() - start) / 1000;
  let [n, last, wrong, given, final] = [0, -1, null, null, false];
  let ended;
  const stopped = new Promise((done) => (ended = done));
  const it = {
    /** Seconds so far. */
    get seconds() {
      return now();
    },
    /** Kept when it ends, also by itself: after ten minutes, or because something went wrong or the view is gone. */
    stopped,
    stop() {
      return (given ??= (async () => {
        final = true;
        clearTimeout(limit);
        gone?.removeEventListener("abort", quit);
        if (!wrong && view.shown && !gone?.aborted) main.draw(); // where it stands, however long it has stood there
        main.seen = null;
        try {
          if (wrong) throw wrong;
          const seconds = now();
          const { blob, end, codec } = await to.end(seconds);
          return { blob, name: `${NAME}-${demo.name}-recording.${end}`, type: blob.type, codec, frames: n, seconds };
        } finally {
          to.close();
          ended();
        }
      })());
    },
  };
  // A picture that stands still is not drawn again, so the end does not wait for one.
  const quit = () => void it.stop().catch(() => {});
  const limit = setTimeout(quit, 1000 * longest);
  gone?.addEventListener("abort", quit);
  main.seen = (from, pins, state) => {
    const at = now();
    if (at <= last || (!final && (to.busy || at - last < 0.7 / fps))) return; // it takes the next one instead
    over(c, from, pins, state);
    last = at;
    n++;
    to.add(canvas, at).catch((e) => {
      wrong ??= e;
      it.stop().catch(() => {});
    });
  };
  if (view.shown) main.draw();
  return it;
}
