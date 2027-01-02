// What the lab "hail" looks like: the map, the ships as they are seen, the pulses, and what happened in the last moments. Everything is drawn from a frame, so a still and a film have it too.
//
// Hue is the Doppler shift of a ship's light and nothing else.

import { SANS, disc, polyline } from "../kit/draw.js";
import { shift } from "../kit/shift.js";
import { calm } from "../kit/style.js";
import { inside, label, names } from "./draw.js";
import { CELLS, FLASH, GOALS, LEVELS, REACH, WIDE } from "./hailing.js";

const TURN = 2 * Math.PI;
const ease = (s) => 1 - (1 - Math.min(Math.max(s, 0), 1)) ** 3;
const still = () => typeof matchMedia === "undefined" || calm();

/** The player in the middle, and `scale` points to a light-second. */
export function layout({ w, h, room = 0, head = 0 }) {
  const high = h - room - head;
  const scale = Math.min(high / 2, w / 2) / (REACH * 0.99);
  const [x0, y0] = [w / 2, head + high / 2];
  return { scale, x0, y0, at: ([x, y]) => [x0 + scale * x, y0 - scale * y], from: (x, y) => [(x - x0) / scale, (y0 - y) / scale] };
}
/** How near to the player a press means the player, in points. */
export const SELF = 24;

/** The places that a press on the picture can choose between games. */
export function places({ frame, w, h, room = 0, hands }) {
  if (!frame.many || !hands || (frame.playing && !frame.over) || h < 300) return [];
  const all = [...LEVELS.map((_, i) => ({ set: { game: "levels", level: i + 1 }, text: String(i + 1) })), { set: { game: "endless" }, text: "∞" }];
  const step = Math.min(42, (w - 16) / all.length);
  return all.map((it, i) => ({ ...it, x: w / 2 + (i - (all.length - 1) / 2) * step, y: h - room - 78, r: Math.min(16, step * 0.42) }));
}

/** A small ship at a point of the picture that goes along `V`. */
function craft(c, [x, y], V, fill, edge, size = 1) {
  const a = Math.atan2(-V[1], V[0]);
  c.beginPath();
  for (const [i, [r, b]] of [[15, 0], [11, 2.5], [5, Math.PI], [11, -2.5]].entries()) c[i ? "lineTo" : "moveTo"](x + size * r * Math.cos(a + b), y + size * r * Math.sin(a + b));
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  c.strokeStyle = edge;
  c.lineWidth = 1.5;
  c.stroke();
}
function arc(c, x, y, r, from, to, style, width) {
  c.beginPath();
  c.arc(x, y, r, from, to);
  c.strokeStyle = style;
  c.lineWidth = width;
  c.stroke();
}

export function draw(c, state) {
  const { frame, theme, w, h, params } = state;
  const at = layout(state);
  c.font = `12px ${SANS}`;
  rings(c, state, at);
  for (const rock of frame.rocks ?? []) boulder(c, theme, at, rock);
  const open = params.help === "yes" || frame.open || !frame.playing;
  if (open) present(c, state, at);
  aim(c, state, at);
  for (const p of frame.pulses) pulse(c, state, at, p);
  const beside = names(c, theme, w, h - (state.room ?? 0));
  beside.keep([at.x0, at.y0, SELF]);
  for (const s of frame.ships) ship(c, state, at, s, beside);
  player(c, state, at);
  for (const m of frame.marks) mark(c, state, at, m);
  if (frame.many) {
    board(c, state, at);
    if (!frame.playing || frame.over) state.hands && card(c, state, at);
    else banner(c, state, at);
  } else single(c, state, at);
}

/** Rings a light-second apart. The picture of a pulse takes one beat from each to the next. */
function rings(c, { theme, w }, { x0, y0, scale }) {
  const small = w < 560;
  for (let r = 1; r <= REACH; r++) {
    disc(c, x0, y0, r * scale, null, r === REACH ? theme.rule : theme.line, r === REACH ? 1.2 : 0.8);
    if (!small || r % 2 === 0) label(c, theme, String(r), x0 + r * scale * 0.7071 - 3, y0 + r * scale * 0.7071 + 4, { size: 11, colour: theme.rule });
  }
}
function boulder(c, theme, { at, scale }, { X, r }) {
  const [x, y] = at(X);
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (TURN * i) / 40;
    const q = r * scale * (1 - 0.05 * (1 + Math.sin(3 * a + X[0]) * Math.cos(5 * a + X[1])));
    c[i ? "lineTo" : "moveTo"](x + q * Math.cos(a), y + q * Math.sin(a));
  }
  c.closePath();
  c.fillStyle = theme.trough;
  c.fill();
  c.strokeStyle = theme.rule;
  c.lineWidth = 1.5;
  c.stroke();
}

/** What is true now and nobody can see yet, in grey. */
function present(c, { frame, theme }, { at, x0, y0 }) {
  for (const s of frame.ships) {
    if (s.got !== null && s.got !== undefined) continue;
    craft(c, at(s.now), s.V, null, theme.rule, 0.8);
    if (!s.comes || frame.done) continue;
    const [x, y] = at(s.aim);
    polyline(c, [[x0, y0], [x, y]], theme.rule, 1, [2, 5]);
    disc(c, x, y, 4, null, theme.soft, 1.4);
  }
  for (const p of frame.pulses) { // where its light has really got to
    const r = frame.t - p.t;
    if (!p.way || r > p.end) continue;
    const [u, n] = [p.way, [-p.way[1], p.way[0]]];
    polyline(c, [-1, 1].map((k) => at([u[0] * r + k * WIDE * n[0], u[1] * r + k * WIDE * n[1]])), theme.rule, 1.4);
  }
}

/** The beam that a press would send, as wide as it is. */
function aim(c, state, { at, from, scale }) {
  const { frame, theme, keep, hands } = state;
  if (!hands || !(keep.aim || keep.turn) || !frame.playing || frame.over || frame.done) return;
  const [x, y] = keep.aim ? from(...keep.aim) : [Math.cos(keep.turn.angle), Math.sin(keep.turn.angle)];
  const long = Math.hypot(x, y);
  if (long * scale < SELF && keep.aim) return;
  const [u, n] = [[x / long, y / long], [-y / long, x / long]];
  const side = (k, r) => at([u[0] * r + k * WIDE * n[0], u[1] * r + k * WIDE * n[1]]);
  const near = SELF / scale;
  c.beginPath();
  for (const [i, p] of [side(-1, near), side(-1, REACH), side(1, REACH), side(1, near)].entries()) c[i ? "lineTo" : "moveTo"](...p);
  c.closePath();
  c.fillStyle = theme.veil(frame.ready ? 0.07 : 0.03);
  c.fill();
  polyline(c, [side(0, near), side(0, REACH)], theme.veil(frame.ready ? 0.4 : 0.15), 1, [1, 5]);
}

/** A pulse as the dust shows it: it is seen at `r` at the time 2r after it was sent. */
function pulse(c, { frame, theme }, { at, x0, y0, scale }, p) {
  const age = frame.t - p.t;
  const r = Math.min(age / 2, p.end);
  const fade = Math.max(0, 1 - Math.max(0, age / 2 - p.end) / (0.2 * frame.pace)) * (p.told && !p.got ? 0.45 : 1);
  if (r <= 0 || fade <= 0) return;
  if (!p.way) { // every way at once
    const weak = 1 - 0.6 * (r / FLASH);
    disc(c, x0, y0, r * scale, theme.veil(0.05 * fade), theme.veil(0.9 * weak * fade), 3);
    disc(c, x0, y0, Math.max(r - 0.3, 0) * scale, null, theme.veil(0.25 * weak * fade), 1.5);
    return;
  }
  const [u, n] = [p.way, [-p.way[1], p.way[0]]];
  const side = (k, s) => at([u[0] * s + k * WIDE * n[0], u[1] * s + k * WIDE * n[1]]);
  const wake = Math.max(r - 1.8, 0);
  const parts = 6;
  for (let i = 0; i < parts; i++) {
    const [a, b] = [wake + ((r - wake) * i) / parts, wake + ((r - wake) * (i + 1)) / parts];
    const thin = (s) => 0.25 + (0.75 * (s - wake)) / Math.max(r - wake, 1e-6);
    c.beginPath();
    for (const [k, q] of [side(-thin(a), a), side(-thin(b), b), side(thin(b), b), side(thin(a), a)].entries()) c[k ? "lineTo" : "moveTo"](...q);
    c.closePath();
    c.fillStyle = theme.veil(0.28 * fade * ((i + 1) / parts) ** 2);
    c.fill();
  }
  polyline(c, [side(-1, r), side(1, r)], theme.veil(fade), 3.5);
}

function ship(c, state, { at }, s, beside) {
  const { frame, theme, w } = state;
  if (s.hidden) return;
  const answered = s.got !== null && s.got !== undefined;
  const clear = answered ? Math.max(0.35, 1 - s.got / (2 * frame.pace)) : 1;
  const colour = shift(s.D, theme, { alpha: clear });
  const size = (w < 560 ? 0.95 : 1.15) * (answered ? 1 + 0.35 * Math.max(0, 1 - s.got / (0.35 * frame.pace)) : 1);
  if (!answered) {
    s.dots.forEach(({ X, age }) => disc(c, ...at(X), 2.2, shift(s.D, theme, { alpha: Math.max(0.12, 0.8 - age / 14) })));
    const off = s.guide.map((X, k) => Math.abs(Math.hypot(...X) - (k + 1)));
    s.guide.forEach((X, k) => {
      const p = at(X);
      const fits = off[k] < 0.8 && off[k] === Math.min(...off); // the dot whose number is its ring
      disc(c, ...p, fits ? 9 : 3, fits ? theme.veil(0.12) : null, fits ? theme.strong : theme.rule, fits ? 1.8 : 1);
      c.font = `${fits ? "600 " : ""}11px ${SANS}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = fits ? theme.strong : theme.soft;
      c.fillText(String(k + 1), p[0], fits ? p[1] + 0.5 : p[1] - 10);
      c.textAlign = "left";
      c.textBaseline = "alphabetic";
    });
  }
  const p = at(s.X);
  const dark = s.lamps && !s.lamp && !answered;
  craft(c, p, s.V, dark ? theme.paper : colour, dark ? colour : theme.paper, size);
  if (s.lamps && s.lamp && !answered) disc(c, ...p, 17 * size, shift(s.D, theme, { alpha: 0.14 }), shift(s.D, theme, { alpha: 0.7 }), 1.5);
  beside.keep([...p, 11]);
  if (answered && s.got < 1.6 * frame.pace) for (const k of [0, 1]) { // it calls back
    const a = s.got / (0.8 * frame.pace) - 0.35 * k;
    if (a > 0 && a < 1) disc(c, ...p, 12 + 20 * a, null, shift(s.D, theme, { alpha: 0.6 * (1 - a) }), 1.5);
  }
  if (!frame.many) beside.put(`seen, ${s.far.toFixed(1)} s old`, p, { colour: shift(s.D, theme) });
}

/** The player, with what is stored round it. */
function player(c, { frame, theme }, { x0, y0, scale }) {
  if (frame.flashes > 0 && !frame.over) {
    disc(c, x0, y0, SELF, theme.veil(0.1), theme.strong, frame.flashes > 1 ? 3 : 1.6);
    disc(c, x0, y0, FLASH * scale, null, theme.veil(0.22), 1);
  }
  disc(c, x0, y0, 6, theme.strong, theme.paper, 2);
  if (frame.stored === undefined) return;
  for (let i = 0; i < CELLS; i++) {
    const [from, to] = [-Math.PI / 2 + (TURN * (i + 0.08)) / CELLS, -Math.PI / 2 + (TURN * (i + 0.92)) / CELLS];
    arc(c, x0, y0, 14, from, to, theme.line, 4);
    const share = Math.min(Math.max(frame.stored - i, 0), 1);
    if (share > 0.02) arc(c, x0, y0, 14, from, from + (to - from) * share, share === 1 ? theme.strong : theme.soft, 4);
  }
}

/** Something that happened a moment ago. `a` is how many of the player's seconds ago. */
function mark(c, state, { at, x0, y0, scale }, m) {
  const { frame, theme, w } = state;
  const a = (frame.t - m.t) / frame.pace;
  const say = (text, [x, y], { size = 13, last = 1.3, up = 18, colour = theme.ink, weight = "600" } = {}) => {
    if (a > last) return;
    c.save();
    c.globalAlpha = Math.min(1, 3 * (1 - a / last));
    inside(c, theme, text, x, y - (still() ? 0 : up * ease(a / last)), w, { align: "center", size, colour, weight });
    c.restore();
  };
  if (m.kind === "sent" && a < 0.25 && !still()) disc(c, x0, y0, 14 + 14 * ease(a / 0.25), null, theme.veil(0.5 * (1 - a / 0.25)), 2);
  if (m.kind === "empty") say("no pulse stored", [x0, y0 + 36], { last: 0.7, up: 0, size: 12, colour: theme.soft, weight: "" });
  if (m.kind === "broken") say(`chain of ${m.chain} over`, [x0, y0 - 30], { colour: theme.soft, last: 1.1 });
  if (["ahead", "behind", "dark"].includes(m.kind)) {
    const [x, y] = at(m.X);
    if (a < 0.9) disc(c, x, y, WIDE * scale, null, theme.veil(0.5 * (1 - a / 0.9)), 1.2);
    say(m.kind === "dark" ? "its lamp was out" : `${m.miss < 0.8 ? "just " : ""}${m.kind}`, [x, y - 16], { size: 12, colour: theme.soft, weight: "", up: 8, last: 1 });
  }
  if (m.kind === "lost") {
    const [x, y] = at(m.X);
    if (a < 1.2) for (const k of [-1, 1]) polyline(c, [[x - 8, y - 8 * k], [x + 8, y + 8 * k]], theme.veil(0.8 * (1 - a / 1.2)), 2.5);
    say("got away", [x, y - 16], { size: 13, last: 1.6 });
  }
  if (m.kind === "answer") {
    const [x, y] = at(m.X);
    const tint = (alpha) => shift(m.D, theme, { alpha });
    for (const [k, long] of [[1, 0.75], [1.5, 1]]) {
      const s = a / long;
      if (s < 1) disc(c, x, y, (WIDE + 0.75 * k * (still() ? 0.4 : ease(s))) * scale, null, tint(0.9 * (1 - s)), 3 * (1 - s) + 0.5);
    }
    if (a < 0.6 && !still()) for (let i = 0; i < 10; i++) {
      const q = (TURN * (i + 0.37 * (m.chain % 3))) / 10;
      const [r, e] = [(0.5 + 1.2 * ease(a / 0.6)) * scale, 9 * (1 - a / 0.6)];
      polyline(c, [[x + r * Math.cos(q), y + r * Math.sin(q)], [x + (r + e) * Math.cos(q), y + (r + e) * Math.sin(q)]], tint(1 - a / 0.6), 2);
    }
    if (m.life || m.flash) say(m.life ? "one more may get away" : "flash ready: press yourself", [x0, y0 + 44], { size: 13, last: 2, up: 0, colour: theme.strong });
    if (m.points) say(`+${m.points}`, [x, y - 20], { size: Math.min(15 + m.chain, 24), colour: theme.strong });
    const more = [m.dead && "dead on, twice", m.through > 1 && `through ${m.through}, times ${m.through}`, m.early && "before you saw it"].filter(Boolean).join(", ");
    if (more) say(more, [x, y + 26], { size: 12, last: 1.5, up: 0, colour: theme.ink, weight: "" });
  }
}

/** Points, chain, and how many may still get away. */
function board(c, state) {
  const { frame, theme, w, keep } = state;
  const small = w < 560;
  const [top, left] = [(state.head ?? 0) + (small ? 26 : 34), small ? 12 : 20];
  const put = (text, x, y, size, colour, align = "left", weight = "600") => {
    c.font = `${weight} ${size}px ${SANS}`;
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    c.fillStyle = colour;
    c.fillText(text, x, y);
    c.textAlign = "left";
  };
  put(frame.points.toLocaleString("en-AU"), left, top, small ? 24 : 32, theme.strong);
  const had = keep?.best?.get(frame.name)?.points;
  if (had) put(`best ${had.toLocaleString("en-AU")}`, left, top + 17, 12, theme.soft, "left", "400");
  if (frame.chain > 1 && frame.playing) {
    const last = frame.marks.findLast((m) => m.kind === "answer");
    const fresh = last && !still() ? Math.max(0, 1 - (frame.t - last.t) / (0.3 * frame.pace)) : 0;
    put(`×${Math.min(frame.chain, 8)}`, left, top + (small ? 48 : 56), (small ? 22 : 28) + 9 * fresh, theme.strong);
    put(`${frame.chain} in a row`, left, top + (small ? 64 : 74), 12, theme.soft, "left", "400");
  }
  const right = w - (small ? 16 : 26);
  for (let i = 0; i < 3; i++) craft(c, [right - 24 * i, top - 8], [0, 1, 0], i < frame.lives ? theme.ink : null, theme.rule, 0.62);
  const count = frame.endless ? `${frame.hits} answered` : `${frame.hits + frame.lost} of ${frame.count}`;
  put(count, right + 6, top + 17, 12, theme.soft, "right", "400");
}
function banner(c, { frame, theme, w, h, room = 0 }, { y0, scale }) {
  const a = frame.t / frame.pace;
  if (a < 2.2) {
    c.save();
    c.globalAlpha = Math.min(1, 2.2 - a);
    label(c, theme, frame.name, w / 2, y0 - 2.6 * scale, { align: "center", size: w < 560 ? 22 : 28, weight: "600", colour: theme.strong });
    c.restore();
  }
  if (a > 9) return;
  c.save();
  c.globalAlpha = Math.min(1, 9 - a);
  lines(c, frame.idea, w - 24, w < 560 ? 13 : 15).forEach((text, i, all) => inside(c, theme, text, w / 2, h - room - 12 - 19 * (all.length - 1 - i), w, { align: "center", size: w < 560 ? 13 : 15, colour: theme.ink }));
  c.restore();
}
/** Words in as many lines as they need. */
function lines(c, text, wide, size) {
  c.font = `${size}px ${SANS}`;
  const out = [""];
  for (const word of text.split(" ")) {
    const more = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (c.measureText(more).width > wide && out.at(-1)) out.push(word);
    else out[out.length - 1] = more;
  }
  return out;
}

/** What stands over the map before a game and after it. */
function card(c, state, { y0 }) {
  const { frame, theme, w, keep, hands } = state;
  const spots = places(state);
  const wide = Math.min(w - 20, 400);
  const over = frame.playing && frame.over;
  const rows = [];
  const add = (text, size, colour = theme.ink, weight = "", gap = 7) => { lines(c, text, wide - 32, size).forEach((it, i, all) => rows.push({ text: it, size, colour, weight, gap: i < all.length - 1 ? 2 : gap })); };
  if (over) {
    if (frame.since < 0.25) return;
    add(frame.won ? (frame.goals.clean ? "Every ship answered" : "Through") : frame.endless ? "Three got away" : "Three got away. Once more?", w < 560 ? 20 : 24, theme.strong, "600", 8);
    const short = (keep.best?.get(frame.name)?.points ?? 0) - frame.points;
    add(`${frame.points.toLocaleString("en-AU")} points${keep.record ? ", your best" : short > 0 ? `, ${short.toLocaleString("en-AU")} short of your best` : ""}`, 16, theme.ink, keep.record ? "600" : "", 10);
    if (!frame.endless) for (const [id, words] of GOALS) add(`${frame.goals[id] ? "★" : "☆"} ${words}`, 14, frame.goals[id] ? theme.strong : theme.soft, "", 6);
    add(`${frame.hits} answers, longest chain ${frame.longest}, farthest ${frame.farthest.toFixed(1)} light-seconds`, 13, theme.soft, "", 10);
    if (hands) add(frame.won && frame.name !== LEVELS.at(-1).name ? "Press for the next level. New game plays this one again" : "Press to play again", 14, theme.ink, "600", 0);
  } else {
    add(frame.name, w < 560 ? 22 : 28, theme.strong, "600", 8);
    add(frame.idea, 15, theme.ink, "", 12);
    if (hands) add("Press to play", 15, theme.strong, "600", 0);
  }
  const high = rows.reduce((s, r) => s + r.size * 1.2 + r.gap, 0) + 26;
  const limit = (spots[0]?.y ?? state.h - (state.room ?? 0)) - 26;
  const top = over ? Math.min(y0 - high / 2, limit - high) : limit - high;
  c.fillStyle = theme.sheer(0.92);
  c.fillRect(w / 2 - wide / 2, top, wide, high);
  c.strokeStyle = theme.line;
  c.lineWidth = 1;
  polyline(c, [[w / 2 - wide / 2, top], [w / 2 + wide / 2, top], [w / 2 + wide / 2, top + high], [w / 2 - wide / 2, top + high], [w / 2 - wide / 2, top]], theme.line, 1);
  let y = top + 14;
  for (const { text, size, colour, weight, gap } of rows) {
    y += size;
    c.font = `${weight ? `${weight} ` : ""}${size}px ${SANS}`;
    c.textAlign = "center";
    c.fillStyle = colour;
    c.fillText(text, w / 2, y);
    c.textAlign = "left";
    y += size * 0.2 + gap;
  }
  for (const it of spots) {
    const now = it.set.game === "endless" ? frame.endless : frame.name === LEVELS[it.set.level - 1].name;
    disc(c, it.x, it.y, it.r, now ? theme.strong : theme.sheer(0.9), now ? theme.strong : theme.rule, 1.4);
    c.font = `600 ${it.text === "∞" ? 17 : 14}px ${SANS}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = now ? theme.paper : theme.ink;
    c.fillText(it.text, it.x, it.y + 1);
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const goals = it.set.level && keep.best?.get(LEVELS[it.set.level - 1].name)?.goals;
    if (it.set.level) for (let k = 0; k < GOALS.length; k++) disc(c, it.x + 7 * (k - 1), it.y + it.r + 8, 2.2, goals?.[GOALS[k][0]] ? theme.strong : null, theme.rule, 1);
  }
}

/** One ship at a time, the game as it was until January 2027. */
function single(c, state, { at, x0, y0, scale }) {
  const { frame, theme, w, h, room = 0, hands } = state;
  const last = frame.pulses.at(-1);
  if (last?.told && (frame.done || !frame.playing)) {
    const p = at(last.X);
    disc(c, ...p, WIDE * scale, null, last.hit ? theme.strong : theme.soft, last.hit ? 2 : 1.2);
    inside(c, theme, last.hit ? "met here" : "was here", p[0], p[1] + WIDE * scale + 15, w, { align: "center", size: 12 });
  }
  if (frame.done && frame.playing && last) inside(c, theme, last.hit ? "It answers" : "No answer", w / 2, (state.head ?? 0) + 24, w, { align: "center", size: 17, colour: theme.strong });
  if (frame.over) {
    label(c, theme, `${frame.points} of ${frame.most} points`, x0, y0 - 40, { align: "center", size: 22, colour: theme.strong });
    label(c, theme, hands ? "Press to play again" : "", x0, y0 - 16, { align: "center", colour: theme.soft });
  } else if (!frame.playing && hands) label(c, theme, "Press the map to play", w / 2, h - room - 12, { align: "center", colour: theme.ink });
}
