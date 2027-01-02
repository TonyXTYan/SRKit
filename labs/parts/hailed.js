// What the lab "hail" looks like: the map, the ships as they are seen, the pulses, and what happened in the last moments. Everything is drawn from a frame, so a still and a film have it too.
//
// Hue is the Doppler shift of a ship's light and nothing else.

import { SANS, disc, polyline } from "../kit/draw.js";
import { shift } from "../kit/shift.js";
import { calm } from "../kit/style.js";
import { inside, label, names } from "./draw.js";
import { CELLS, FLASH, GOALS, LEVELS, REACH, WIDE, behind } from "./hailing.js";
import { corners, path, shown, spot } from "./mirrors.js";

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
  const rows = w < 560 ? 2 : 1;
  const each = Math.ceil(all.length / rows);
  const step = Math.min(42, (w - 16) / each);
  return all.map((it, i) => {
    const row = Math.floor(i / each);
    const many = Math.min(each, all.length - row * each);
    return { ...it, x: w / 2 + ((i % each) - (many - 1) / 2) * step, y: h - room - 78 - 46 * (rows - 1 - row), r: Math.min(16, step * 0.42) };
  });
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
  if (params.stars !== "no") stars(c, state, at);
  rings(c, state, at);
  for (const rock of frame.rocks ?? []) boulder(c, theme, at, rock);
  const open = (params.help !== "no" && !frame.over) || frame.open || !frame.playing;
  if (open) present(c, state, at);
  aim(c, state, at);
  for (const p of frame.pulses) pulse(c, state, at, p);
  for (const m of frame.missiles ?? []) missile(c, state, at, m);
  const beside = names(c, theme, w, h - (state.room ?? 0));
  beside.keep([at.x0, at.y0, SELF]);
  for (const s of frame.ships) ship(c, state, at, s, beside);
  player(c, state, at);
  for (const m of frame.marks) mark(c, state, at, m);
  if (params.legend !== "no") legend(c, state, at);
  if (frame.many) {
    board(c, state, at);
    if (!frame.playing || frame.over) state.hands && card(c, state, at);
    else banner(c, state, at);
  } else single(c, state, at);
}

const SPECKS = Array.from({ length: 170 }, (_, i) => { // evenly enough, and the same each time
  const [x, y, z] = [0.7548776662 * (i + 1), 0.5698402909 * (i + 1), 0.3819660113 * (i + 1)].map((v) => v % 1);
  return [x - 0.5, y - 0.5, z ** 3];
});
/** Stars, far behind the map, for the look of it alone. They are smaller than anything that counts. */
function stars(c, { theme, w, h }, { x0, y0 }) {
  const long = 2 * Math.max(x0, w - x0, y0, h - y0);
  for (const [x, y, bright] of SPECKS) {
    const [px, py] = [x0 + x * long, y0 + y * long];
    if (px > 0 && px < w && py > 0 && py < h) disc(c, px, py, 0.5 + 0.7 * bright, theme.veil((theme.light ? 0.1 : 0.16) + 0.4 * bright));
  }
}
/** Rings a light-second apart, or as far apart as somebody wants them. The picture of a pulse takes one beat from each light-second to the next. */
function rings(c, { theme, w, params }, { x0, y0, scale }) {
  const small = w < 560;
  const every = params.rings ?? 1;
  if (every > 0) for (let r = every; r < REACH; r += every) {
    const whole = Number.isInteger(r);
    disc(c, x0, y0, r * scale, null, theme.line, whole ? 0.8 : 0.4);
    if (whole && (!small || r % 2 === 0)) label(c, theme, String(r), x0 + r * scale * 0.7071 - 3, y0 + r * scale * 0.7071 + 4, { size: 11, colour: theme.rule });
  }
  disc(c, x0, y0, REACH * scale, null, theme.rule, 1.2);
}
/** What the marks on the map mean, with the scale of it, in the corner that the round map leaves free. */
function legend(c, { frame, theme, w, h, room = 0, hands }, { y0, scale }) {
  const small = w < 560 || h < 300;
  if (h < 150 || (hands && frame.many && (!frame.playing || frame.over) && small)) return; // the levels to pick from are there
  const rows = [["1 light-second", (x, y) => {
    const long = Math.min(scale, 40);
    polyline(c, [[x - long / 2, y], [x + long / 2, y]], theme.ink, 1.5);
    for (const k of [-1, 1]) polyline(c, [[x + (k * long) / 2, y - 4], [x + (k * long) / 2, y + 4]], theme.ink, 1.5);
  }]];
  if (!small) {
    rows.push(["where it was, every 2 s", (x, y) => [-12, 0, 12].forEach((d, i) => disc(c, x + d, y, 2.2, theme.veil(0.25 + 0.25 * i)))]);
    rows.push(["comes nearer", (x, y) => craft(c, [x, y], [1, 0, 0], shift(1.7, theme), theme.paper, 0.8)], ["goes away", (x, y) => craft(c, [x, y], [1, 0, 0], shift(0.6, theme), theme.paper, 0.8)]);
    rows.push(["your light, as you see it", (x, y) => polyline(c, [[x, y - 7], [x, y + 7]], theme.strong, 3.5)]);
    if (frame.ships.some((s) => s.wary)) rows.push(["wary: it turns away", (x, y) => wary(c, [x, y], [1, 0, 0], shift(1, theme), 0.8)]);
    if (frame.arms) rows.push(["missile, 0.8 c", (x, y) => dart(c, [x, y], [1, 0], theme)]);
  }
  const beside = (w / 2 - REACH * scale) > 60 || h - room > w; // whether the corner is free
  const shownRows = beside ? rows : rows.slice(0, 1);
  const bottom = h - room - (small && frame.playing && frame.t / frame.pace < 9 ? 58 : 14); // over what a level says as it begins
  shownRows.toReversed().forEach(([text, sign], i) => {
    const y = bottom - 19 * i;
    sign(small ? 30 : 36, y);
    label(c, theme, text, small ? 56 : 64, y + 4, { size: 12, colour: theme.soft });
  });
}
function boulder(c, theme, { at, scale }, rock) {
  const { X, r } = rock;
  const [x, y] = at(X);
  const cut = corners(rock)?.map(at);
  if (cut) { // its faces are mirrors, and shine
    c.beginPath();
    cut.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...p));
    c.closePath();
    c.fillStyle = theme.well;
    c.fill();
    cut.forEach((p, i) => {
      const q = cut[(i + 1) % cut.length];
      polyline(c, [p, [x, y]], theme.line, 1);
      polyline(c, [p, q], theme.strong, 2.6);
      const inner = (a, k) => [a[0] + k * (x - a[0]), a[1] + k * (y - a[1])];
      polyline(c, [inner(p, 0.14), inner(q, 0.14)], theme.veil(0.3), 1);
    });
    return;
  }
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
function present(c, { frame, theme, params }, { at, x0, y0 }) {
  for (const s of frame.ships) {
    if (s.got !== null && s.got !== undefined) continue;
    craft(c, at(s.now), s.V, null, theme.rule, 0.8);
    if (!s.comes || frame.done) continue;
    const [x, y] = at(s.aim);
    const helps = frame.playing && params.help !== "no" && !behind(frame.rocks ?? [], s.aim);
    polyline(c, [[x0, y0], [x, y]], helps ? theme.veil(0.45) : theme.rule, 1, [2, 5]);
    disc(c, x, y, helps ? 9 : 4, null, helps ? theme.strong : theme.soft, helps ? 1.8 : 1.4);
    if (helps) disc(c, x, y, 2, theme.strong);
  }
  for (const p of frame.pulses) { // where its light has really got to
    const r = frame.t - p.t;
    if (!p.way || r > p.end) continue;
    const legs = legsOf(p);
    const [X, u] = [spot(legs, r), legs.find((it) => r <= it.s1).way];
    polyline(c, [-1, 1].map((k) => at([X[0] - k * WIDE * u[1], X[1] + k * WIDE * u[0]])), theme.rule, 1.4);
  }
}

/** The stretches of a pulse. In the game of one ship there is one. */
const legsOf = (p) => p.legs ?? [{ from: [0, 0, 0], way: p.way, s0: 0, s1: p.end }];
/** A strip of a beam between two lengths of its way, `a` and `b` of its width wide at the ends. */
function strip(c, at, legs, [s, a], [e, b], style) {
  for (const { from, way: u, s0, s1 } of legs) {
    const [lo, hi] = [Math.max(s, s0), Math.min(e, s1)];
    if (hi <= lo) continue;
    const wide = (v) => WIDE * (a + ((b - a) * (v - s)) / Math.max(e - s, 1e-9));
    const side = (k, v) => at([from[0] + u[0] * (v - s0) - k * wide(v) * u[1], from[1] + u[1] * (v - s0) + k * wide(v) * u[0]]);
    c.beginPath();
    for (const [i, p] of [side(-1, lo), side(-1, hi), side(1, hi), side(1, lo)].entries()) c[i ? "lineTo" : "moveTo"](...p);
    c.closePath();
    c.fillStyle = style;
    c.fill();
  }
}
/** The beam that a press would send, as wide as it is, with what mirrors make of it. */
function aim(c, state, { at, from, scale }) {
  const { frame, theme, keep, hands, params } = state;
  if (!hands || !(keep.aim || keep.turn) || !frame.playing || frame.over || frame.done) return;
  const [x, y] = keep.aim ? from(...keep.aim) : [Math.cos(keep.turn.angle), Math.sin(keep.turn.angle)];
  const long = Math.hypot(x, y);
  if (long * scale < SELF && keep.aim) return;
  const near = SELF / scale;
  if (frame.armed) { // the ship that a missile would go for
    const it = nearest(frame, [x, y]);
    if (!it) return;
    const p = at(it.X);
    for (let i = 0; i < 4; i++) arc(c, ...p, 20, (i + 0.15) * (TURN / 4), (i + 0.85) * (TURN / 4), theme.strong, 2);
    return;
  }
  const u = params.help === "lock" ? locked(frame, [x, y]) : [x / long, y / long, 0];
  const legs = path(frame.rocks ?? [], u, REACH);
  const end = legs.at(-1).s1;
  strip(c, at, legs, [near, 1], [end, 1], theme.veil(frame.ready ? 0.07 : 0.03));
  polyline(c, [at([near * u[0], near * u[1]]), ...legs.map((it) => at(spot([it], it.s1)))], theme.veil(frame.ready ? 0.4 : 0.15), 1, [1, 5]);
}
const turn = (a, b) => Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
/** The ship that is seen nearest to a way, for a missile. */
export const nearest = (frame, way) => frame.ships.filter((s) => s.got === null && !s.hidden && !s.chased).toSorted((a, b) => turn(a.X, way) - turn(b.X, way))[0] ?? null;
/** The way that gets to the ship nearest to where somebody aims, for who wants that done for them. It is the way itself if there is no ship to be had. */
export function locked(frame, way) {
  const of = (v) => v.map((x) => x / Math.hypot(v[0], v[1])).concat(0).slice(0, 3);
  const near = (s) => Math.min(turn(s.X, way), turn(s.aim, way));
  const taken = (s) => frame.pulses.some((p) => !p.told && p.way && turn(p.way, s.aim) < 0.03);
  const it = frame.ships.filter((s) => s.got === null && s.comes && !behind(frame.rocks ?? [], s.aim) && !taken(s)).toSorted((a, b) => near(a) - near(b))[0];
  return of(it ? it.aim : way);
}

/** A pulse as the dust shows it: it is seen at `r` at the time 2r after it was sent. */
function pulse(c, { frame, theme }, { at, x0, y0, scale }, p) {
  const age = frame.t - p.t;
  const legs = p.way && legsOf(p);
  const r = p.way ? shown(legs, age) : Math.min(age / 2, p.end);
  const past = age - (p.dim === undefined ? 2 * p.end : p.dim - p.t);
  const fade = Math.max(0, 1 - Math.max(0, past) / (0.4 * frame.pace)) * (p.told && !p.got ? 0.45 : 1);
  if (r <= 0 || fade <= 0) return;
  if (!p.way) { // every way at once
    const weak = 1 - 0.6 * (r / FLASH);
    disc(c, x0, y0, r * scale, theme.veil(0.05 * fade), theme.veil(0.9 * weak * fade), 3);
    disc(c, x0, y0, Math.max(r - 0.3, 0) * scale, null, theme.veil(0.25 * weak * fade), 1.5);
    return;
  }
  const rocks = frame.rocks ?? [];
  const wake = Math.max(r - 1.8, 0);
  const parts = 6;
  const thin = (s) => 0.25 + (0.75 * (s - wake)) / Math.max(r - wake, 1e-6);
  for (let i = 0; i < parts; i++) {
    const [a, b] = [wake + ((r - wake) * i) / parts, wake + ((r - wake) * (i + 1)) / parts];
    if (legs.length > 1 && a > legs[0].s1 && behind(rocks, spot(legs, a))) continue; // nobody sees round a corner
    strip(c, at, legs, [a, thin(a)], [b, thin(b)], theme.veil(0.28 * fade * ((i + 1) / parts) ** 2));
  }
  const X = spot(legs, r);
  if (legs.length > 1 && r > legs[0].s1 + 1e-6 && behind(rocks, X)) return;
  const u = (legs.find((it) => r <= it.s1) ?? legs.at(-1)).way;
  polyline(c, [-1, 1].map((k) => at([X[0] - k * WIDE * u[1], X[1] + k * WIDE * u[0]])), theme.veil(fade), 3.5);
}
/** A missile, small and white: it has no light of its own that could shift. */
function dart(c, [x, y], [u, v], theme) {
  c.beginPath();
  for (const [i, [f, g]] of [[9, 0], [-5, 4], [-3, 0], [-5, -4]].entries()) c[i ? "lineTo" : "moveTo"](x + f * u - g * v, y + f * v + g * u);
  c.closePath();
  c.fillStyle = theme.strong;
  c.fill();
}
/** A missile where it is seen, with the way that it has come. */
function missile(c, { frame, theme }, { at }, m) {
  if (m.hidden) return;
  const all = m.trail.map(at);
  for (let i = 1; i < all.length; i++) polyline(c, [all[i - 1], all[i]], theme.veil(0.7 * (1 - i / all.length)), 2);
  const [p, q] = all;
  const long = q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0;
  dart(c, p, long > 0.01 ? [(p[0] - q[0]) / long, (p[1] - q[1]) / long] : [0, -1], theme);
  if (m.left < 0.3) label(c, theme, "fuel low", p[0] + 12, p[1] - 8, { size: 11, colour: theme.soft });
}
/** The look of a ship that looks out: two feelers. */
function wary(c, p, V, colour, size) {
  craft(c, p, V, colour, colour, size);
  const a = Math.atan2(-V[1], V[0]);
  for (const k of [-1, 1]) polyline(c, [[p[0] + 8 * size * Math.cos(a), p[1] + 8 * size * Math.sin(a)], [p[0] + 19 * size * Math.cos(a + 0.5 * k), p[1] + 19 * size * Math.sin(a + 0.5 * k)]], colour, 1.6);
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
  if (s.wary && !answered) wary(c, p, s.V, colour, size);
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
  if (m.kind === "launch" && a < 0.3 && !still()) disc(c, x0, y0, 14 + 8 * ease(a / 0.3), null, theme.veil(0.5 * (1 - a / 0.3)), 2);
  if (["turned", "crash", "spent", "late"].includes(m.kind)) {
    const [x, y] = at(m.X);
    say({ turned: "it turns", crash: "into a rock", spent: "out of fuel", late: "too late" }[m.kind], [x, y - 16], { size: 12, colour: theme.ink, weight: "", up: 8, last: 1.2 });
  }
  if (m.kind === "empty") say(m.missile ? "a missile takes three pulses and a ship" : "no pulse stored", [x0, y0 + 36], { last: 0.7, up: 0, size: 12, colour: theme.soft, weight: "" });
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
    const more = [m.missile && "caught", m.corner && "round a corner, twice", m.dead && "dead on, twice", m.through > 1 && `through ${m.through}, times ${m.through}`, m.early && "before you saw it"].filter(Boolean).join(", ");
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
  if (frame.armed && frame.playing && !frame.over) inside(c, theme, "Missile: press near a ship", w / 2, top, w, { align: "center", size: 14, colour: theme.strong, weight: "600" });
  if (keep?.helped && frame.playing) put("aim assist", right + 6, top + 33, 12, theme.soft, "right", "400");
  const count = frame.endless ? `${frame.hits} answered` : `${frame.hits + frame.lost} of ${frame.count}`;
  put(count, right + 6, top + 17, 12, theme.soft, "right", "400");
}
function banner(c, { frame, theme, w, h, room = 0, params }, { y0, scale }) {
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
  lines(c, frame.idea, w < 560 || params.legend === "no" ? w - 24 : w - 440, w < 560 ? 13 : 15).forEach((text, i, all) => inside(c, theme, text, w / 2, h - room - 12 - 19 * (all.length - 1 - i), w, { align: "center", size: w < 560 ? 13 : 15, colour: theme.ink }));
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
    add(`${frame.points.toLocaleString("en-AU")} points${keep.helped ? ", with aim assist, so not kept" : keep.record ? ", your best" : short > 0 ? `, ${short.toLocaleString("en-AU")} short of your best` : ""}`, 16, theme.ink, keep.record ? "600" : "", 10);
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
