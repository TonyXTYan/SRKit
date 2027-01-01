// A game: a ship is seen where it was, and the player has to send a pulse of light to where it will be. SRKit's light cones settle all of it.
//
// Light sent at time t from the player can meet the ship at one event only, the one where the ship's worldline leaves the light cone of the
// player's here and now. So a throw is judged there: how far does the beam pass from the ship at that event?

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { gentle } from "./kit/gentle.js";
import { canvas } from "./kit/pictures.js";
import { arrow, inside, label, names } from "./parts/draw.js";
import { pitch, shift } from "./kit/shift.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const O = [0, 0, 0];
const REACH = 9; // light-seconds from the player at which a ship comes and goes
const WIDE = 0.45; // light-seconds from the middle of the beam in which a ship still notices it
const TRIES = 3; // pulses for each ship
const SHIPS = 6; // in a game
const REST = 2.6; // seconds that the answer to a round stays
const DEGREE = Math.PI / 180;
const NUDGE = 2 * DEGREE; // that an arrow key turns the aim by. Half of that is less than the beam is wide, out to 25 light-seconds
const angle = (a, b) => {
  const d = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
  return Math.atan2(Math.sin(d), Math.cos(d));
};

/** Ways that a ship can go past, each from three numbers of chance and a time to come into view. */
const WAYS = {
  straight(speed, [a, b, side], t0) {
    const [turn, near] = [2 * Math.PI * a, (2 + 3 * b) * (side < 0.5 ? -1 : 1)];
    const [f, n] = [[Math.cos(turn), Math.sin(turn), 0], [-Math.sin(turn), Math.cos(turn), 0]];
    const half = Math.sqrt(REACH ** 2 - near ** 2);
    const at = (s) => f.map((v, i) => s * v + near * n[i]);
    return [SR.seg.mk.lin(t0 - 400, t0 + 800, at(-half - 400 * speed), f.map((v) => speed * v))];
  },
  round(speed, [a, b, side], t0) {
    const r = 3 + 1.6 * b;
    const middle = [(1.6 + a) * (side < 0.5 ? -1 : 1), (a - 0.5) * 3, 0];
    return [SR.seg.mk.circ(t0 - 200, t0 + 400, middle, r, (speed / r) * (side < 0.5 ? 1 : -1), [1, 0, 0], [0, 1, 0], 2 * Math.PI * b)];
  },
  // It brakes, stands for a moment and goes back the way it came, on a hyperbola of constant pull. Once it has its speed again it coasts: with the
  // pull for ever, light sent late enough would never catch it (a Rindler horizon), and no answer could come.
  back(speed, [a, b, side], t0) {
    const [turn, near] = [2 * Math.PI * a, (1.6 + 2 * b) * (side < 0.5 ? -1 : 1)];
    const [f, n] = [[Math.cos(turn), Math.sin(turn), 0], [-Math.sin(turn), Math.cos(turn), 0]];
    const phi = Math.atanh(speed);
    const half = Math.sqrt(REACH ** 2 - near ** 2);
    const pull = (Math.cosh(phi) - 1) / (half * 1.4); // so that it gets as far as 0.4 of the way beyond the middle
    const P0 = f.map((v, i) => -half * v + near * n[i]);
    const t1 = t0 + (2 * Math.sinh(phi)) / pull; // when it is back at P0, as fast as it came
    return [SR.seg.mk.lin(t0 - 400, t0, P0.map((v, i) => v - 400 * speed * f[i]), f.map((v) => speed * v)), SR.seg.mk.hyp(t0, t1, P0, f, -pull, phi),
      SR.seg.mk.lin(t1, t1 + 800, P0, f.map((v) => -speed * v))];
  },
};

export const WAYS_TO_GO = Object.keys(WAYS);

/** What becomes of light sent from the player at `t` along `way`: when and where it is as far away as the ship, and by how much it misses. */
export function send(ship, t, way) {
  const met = ship.recv(t, O);
  const X = ship.at(met).X;
  const off = angle(X, way);
  const far = Math.hypot(...X);
  const miss = Math.abs(off) < Math.PI / 2 ? far * Math.abs(Math.sin(off)) : far;
  return { t, way: way.map((v) => v / Math.hypot(...way)), met, X, far, off, miss, hit: miss <= WIDE, back: met + far };
}
/** The ship as the player sees it at `t`, where it is by then, and the way that light would have to be sent. */
export function look(ship, t) {
  const left = ship.send(t, O);
  const { X, V } = ship.at(left);
  const far = Math.hypot(...X);
  const met = ship.recv(t, O);
  const aim = ship.at(met).X;
  const D = SR.optics.playback(O, X.map((v) => v / far), V); // how fast its clock is seen to run, and so how its light is shifted
  return { left, X, V, D, far, now: ship.at(t).X, met, aim, lead: angle(X, aim) };
}

class Hail {
  t = 0;
  #random;
  constructor(params, random) {
    this.#random = random;
    this.params = params;
    this.playing = false; // nobody has touched it yet, so it shows how it is done
    this.#fresh();
  }
  #fresh() {
    Object.assign(this, { round: 0, points: 0, hits: 0, sent: 0, log: [], over: false });
    this.#next();
  }
  #next() {
    this.ship?.free();
    this.round++;
    this.from = this.t;
    this.ship = SR.Worldline.from(WAYS[this.params.way](this.params.speed, [this.#random(), this.#random(), this.#random()], this.t - REACH), -1e6, 0);
    Object.assign(this, { pulses: [], done: null, heard: null });
  }
  destroy() { this.ship?.free(); }
  set(params, changed) {
    this.params = params;
    if (changed.every((k) => k === "help")) return true;
    this.t = 0;
    this.#fresh();
    return true;
  }
  /** A pulse towards a point of the map, `[x, y]`. */
  hail(x, y) {
    if (!this.playing) this.begin(); // the first press only starts the game, because there is no ship to be seen yet
    else if (!this.over && this.ready && Math.hypot(x, y) > 0.2) this.#send([x, y, 0]);
  }
  #send(way) {
    this.pulses.push(send(this.ship, this.t, way));
    this.sent++;
  }
  begin() {
    this.playing = true;
    this.t = 0;
    this.#fresh();
  }
  /** Whether there is a pulse left and none under way. */
  get ready() {
    return this.pulses.length < TRIES && this.pulses.every(({ back }) => back <= this.t) && this.done === null;
  }
  advance(by) {
    const to = this.t + by;
    // From one thing that happens to the next, so that it is the same however the time is cut.
    for (let i = 0; i < 1e4; i++) {
      const at = this.#soon();
      if (at > to) break;
      this.t = Math.max(at, this.t);
      this.#happen();
    }
    this.t = to;
  }
  /** When something is next to happen: an answer that comes or does not, the ship out of sight, the end of a pause, or the show's own pulse. */
  #soon() {
    if (this.over) return Infinity;
    if (this.done !== null) return this.done + REST;
    const last = this.pulses.at(-1);
    if (last && last.back > this.t) return Math.min(last.back, this.late);
    if (!this.playing) return this.pulses.length ? this.t : this.from + 1.6;
    return Math.max(this.t, this.gone());
  }
  /** When the last answer from a ship still on the map would be here. A pulse that has to chase one further out is not waited for. */
  get late() { return this.gone() + 2 * REACH; }
  /** When the player sees it leave, or the end of the time for a ship that stays. */
  gone() {
    if (this.leaves?.ship !== this.ship) {
      let t = this.from + 30;
      if (this.params.way === "straight") {
        const { X, V } = this.ship.at(0);
        const [b, v2] = [X[0] * V[0] + X[1] * V[1], V[0] ** 2 + V[1] ** 2];
        t = (-b + Math.sqrt(b * b - v2 * (X[0] ** 2 + X[1] ** 2 - REACH ** 2))) / v2 + REACH;
      }
      this.leaves = { ship: this.ship, t };
    }
    return this.leaves.t;
  }
  #happen() {
    if (this.done !== null) {
      if (this.playing && this.round >= SHIPS) this.over = true;
      else this.#next();
      return;
    }
    const last = this.pulses.at(-1);
    if (last && last.back > this.t && this.t >= this.late) {
      last.late = true;
      return this.#close(false);
    }
    if (last && last.back >= this.t - 1e-12 && !last.told) {
      last.told = true;
      if (last.hit) {
        this.hits++;
        this.points += TRIES + 1 - this.pulses.length;
      }
      if (last.hit || this.pulses.length >= TRIES || this.t >= this.gone()) this.#close(last.hit);
      else if (!this.playing) this.#close(false);
      return;
    }
    if (!this.playing && !this.pulses.length) return this.#send(look(this.ship, this.t).aim);
    this.#close(false);
  }
  #close(hit) {
    this.done = this.t;
    this.log.push(hit ? this.pulses.length : 0);
  }
  frame() {
    const { ship, t, pulses, playing, round, points, hits, sent, done, over, log } = this;
    const now = look(ship, t);
    // The way that it has been seen to go in the last seconds, and for the answer the way that it really went.
    const trail = (n, span, f) => Array.from({ length: n }, (_, i) => f(t - (span * i) / (n - 1)));
    const told = done !== null || !playing;
    return {
      ...now, playing, round, points, hits, sent, done: done !== null, over, log: [...log], ready: this.ready, left_: TRIES - pulses.length,
      hit: done !== null && Boolean(pulses.at(-1)?.hit), pulses: pulses.map((p) => ({ ...p })),
      seen: trail(28, 6, (s) => ship.at(ship.send(Math.max(s, this.from), O)).X), path: trail(40, 10, (s) => ship.at(s + (told ? 5 : 0)).X),
      wait: pulses.at(-1) && pulses.at(-1).back > t ? pulses.at(-1).back - t : 0,
    };
  }
}

/** The way that the arrow keys have turned the aim to, as an angle. With each new ship it starts on the ship as it is seen, also where a new game has the same number for it. */
function turned({ frame, keep, t }) {
  if (keep.turn?.round !== frame.round || t < keep.turn.t) keep.turn = { round: frame.round, angle: Math.atan2(frame.X[1], frame.X[0]) };
  keep.turn.t = t; // it only goes back where a game begins
  return keep.turn;
}
/** How the keyboard plays: the left and right arrows turn the aim, and the space bar or Enter sends. */
function key(name, state, view) {
  const { frame, keep } = state;
  const by = { ArrowLeft: NUDGE, ArrowRight: -NUDGE }[name];
  if (!by && name !== " " && name !== "Enter") return false;
  if (by && frame.over) return false; // an arrow that is still held must not start the next game
  keep.aim = null;
  if (!frame.playing || frame.over) view.act("begin");
  else {
    const aim = turned(state);
    if (by) aim.angle += by;
    else view.act("hail", Math.cos(aim.angle), Math.sin(aim.angle));
  }
  view.play();
  return true;
}

/** The player in the middle, and `scale` points to a light-second. */
function layout({ w, h, room, head = 0 }) {
  const high = h - room - head;
  const scale = Math.min(high / 2, w / 2) / (REACH * 0.97);
  const [x0, y0] = [w / 2, head + high / 2];
  return { scale, x0, y0, at: ([x, y]) => [x0 + scale * x, y0 - scale * y], from: (x, y) => [(x - x0) / scale, (y0 - y) / scale] };
}

export default define({
  name: "hail",
  title: "Hail a ship with light",
  tab: "Hail a ship",
  kind: "games",
  line: "You see where it was. Send your light to where it will be.",
  backends: ["js"],
  params: {
    speed: range("Speed of the ships", [0.1, 0.95, 0.05], 0.6, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    way: choice("They go", [["straight", "Straight past"], ["round", "Round in a circle"], ["back", "In and back again"]], "straight"),
    help: choice("Show where they are now", [["no", "Only afterwards"], ["yes", "All the time"]], "no", { look: true }),
  },
  units: SECONDS,
  clock: { unit: "s", pace: () => 1.7, step: 0.5, hold: false },
  still: 5.4,
  simulate: (p, { random }) => new Hail(p, random),
  readings: ({ far, lead, points, hits, sent, round, D }) => ({ delay: far, lead: Math.abs(lead) / DEGREE, D, points, hits, sent, round }),
  again: { label: "New game", act: "begin", play: true },

  pictures: { stage: canvas(draw, {
    label: "A map with you in the middle and rings a light-second apart. A ship shows where its light left it. A press sends a pulse of light that way. The left and right arrow keys turn the aim, and the space bar sends.",
    hand: gentle({
      over(p, state) { Object.assign(state.keep, { aim: [p.x, p.y], turn: null }); },
      leave(p, state) { state.keep.aim = null; },
      down(p, state) { Object.assign(state.keep, { aim: [p.x, p.y], turn: null }); },
      move(p, state) { state.keep.aim = [p.x, p.y]; },
      up(p, state, view) {
        const [x, y] = layout(state).from(p.x, p.y);
        if (p.touch) state.keep.aim = null;
        view.act("hail", x, y);
        view.play();
      },
      cancel(p, state) { state.keep.aim = null; },
      key,
      lift(name, { keep }) {
        if (name !== null || !keep.turn) return false;
        keep.turn = null; // the keys belong to something else on the page now
      },
    }, { takes: () => true }),
    hint: "Press where a pulse of light should go.",
    numbers: true,
  }) },
  shape: "tall",

  sound: {
    says: "A tick is a pulse on its way out. The note that comes back is the ship's answer, and its pitch is the Doppler factor: higher if the ship comes nearer when it answers, lower if it goes away.",
    hear: ({ frame, t }, was) => [
      ...(frame.sent > was.frame.sent ? [{ body: "tick", pitch: 900, seconds: 0.12, loud: 0.2, t }] : []),
      ...(frame.hits > was.frame.hits ? [{ body: "tone", pitch: pitch(frame.D), seconds: 0.7, loud: 0.25, t }] : []),
    ],
  },
  words: [
    "Press on the map to send a pulse of light that way, or turn the aim with the left and right arrow keys and send with the space bar. The ship answers if your beam passes within half a light-second of it. Three pulses for each ship, six ships.",
    STORY,
    "Its light took a while to come, and yours takes a while to go. So the ship moves on for both, and you have to aim ahead by about twice what the age of the picture says.",
  ],
  tell: ({ far, lead, playing, points, round, done, hit, over, pulses, left_, wait, log }, { speed }, say) => {
    const long = (it) => say(it, "length", `${it.toFixed(1)} light-seconds`);
    const last = pulses.at(-1);
    const ahead = `${Math.abs(lead / DEGREE).toFixed(0)}°`;
    return {
      story: over
        ? `${points} of ${TRIES * SHIPS} points. ${log.filter(Boolean).length} of ${SHIPS} ships answered.`
        : !playing
          ? "This is how it is done, by a player who knows where the ship is. Press anywhere on the map to play."
          : done
            ? hit
              ? `It answers. You sent your light ${long(last.far)} out, to a place where there was nothing to see yet.`
              : last?.late ? "No answer. It was off the map before your light could catch it."
                : last ? `No answer. The last beam passed ${long(last.miss)} from it, ${last.off * lead > 0 ? "too far ahead" : "behind it"}.` : "It has gone without a word from you."
            : wait > 0
              ? `Your light is on its way. The answer cannot be here for another ${wait.toFixed(1)} s.`
              : last
                ? `Silence. That one passed ${last.off * lead > 0 ? "ahead of" : "behind"} it. ${left_} ${left_ === 1 ? "pulse is" : "pulses are"} left.`
                : `What you see is ${far.toFixed(1)} s old. Where is it now, and where will it be when your light gets there?`,
      figure: [String(points), playing ? `points, ship ${Math.min(round, SHIPS)} of ${SHIPS}` : "points. Press the map to play"],
      rows: [
        ["Age of what you see", `${far.toFixed(2)} s`],
        ["Speed of the ship", fast(say, speed)],
        ["Pulses left for this ship", String(left_)],
        ["The lead it needed", done || !playing ? ahead : "you are told afterwards"],
      ],
    };
  },
  notes: [
    ["What is computed", "Each ship is an SRKit worldline. Where you see it is where that line crosses your past light cone, and where light from you can meet it is where the line crosses your future one. There is always just one such place, because no ship is as fast as light. A pulse is judged there."],
    ["Aiming", "For a ship seen at right angles to its way at $0.6\\,c$ the lead is 62°, and the light needs 2.1 times the age of the picture to get there. SRKit's oracle has both numbers."],
    ["What is left out", "The beam has a width of 0.45 light-seconds on either side wherever it is, where a real one would spread. The ships are points, and nothing here is meant to be to scale."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w, h, hands, keep, t, room } = state;
  const { scale, at, x0, y0, from } = layout(state);
  const { X, V, D, now, aim, far, seen, path, pulses, done, playing, over, hit, ready, lead } = frame;
  const small = w < 560;
  const open = params.help === "yes" || done || !playing; // whether it may be told where the ship is by now
  c.font = `12px ${SANS}`;

  for (let r = 2; r <= REACH + 0.1; r += 2) {
    disc(c, x0, y0, r * scale, null, theme.line, 1);
    if (!small || r % 4 === 0) label(c, theme, `${r} s`, x0 + r * scale * 0.7071 + 3, y0 + r * scale * 0.7071 + 4, { size: 11, colour: theme.rule });
  }

  // What is true now, in grey, for those who may see it.
  if (open) {
    polyline(c, path.map(at), theme.rule, 1.2, [3, 5]);
    if (!done && (playing || !pulses.length)) {
      const [ax, ay] = at(aim);
      polyline(c, [[x0, y0], [ax, ay]], theme.rule, 1, [2, 5]);
      disc(c, ax, ay, 4, null, theme.soft, 1.4);
    }
    const p = at(now);
    ship(c, p, V, theme.paper, theme.soft);
  }

  // The way it has been seen to go, and the ship as it is seen.
  seen.forEach((p, i) => disc(c, ...at(p), 1.6, shift(D, theme, { alpha: 0.75 * (1 - i / seen.length) })));
  const s = at(X);
  polyline(c, [s, [x0, y0]], shift(D, theme, { alpha: 0.35 }), 1);
  ship(c, s, V, shift(D, theme), theme.paper);

  const beside = names(c, theme, w, h - room);
  beside.keep([...s, 9]);
  if (open) beside.keep([...at(now), 9]);

  // Pulses: known to the player, who sent them, at every moment.
  pulses.forEach((p, i) => {
    const latest = i === pulses.length - 1;
    const out = Math.min(t - p.t, REACH * 1.6);
    const tip = p.way.map((v) => v * out);
    polyline(c, [[x0, y0], at(tip)], latest ? theme.veil(0.55) : theme.veil(0.15), latest ? 1.8 : 1);
    if (latest && t < p.back + 0.01 && out < REACH * 1.6) disc(c, ...at(tip), 4, theme.strong);
    if (!(p.told && (done || !playing)) && !(open && t >= p.met)) return;
    if (!latest) return;
    const m = at(p.X);
    disc(c, ...m, WIDE * scale, null, p.hit ? theme.strong : theme.soft, p.hit ? 2 : 1.2);
    beside.keep([...m, WIDE * scale]);
    beside.put(p.hit ? "met here" : "was here", m, { gap: WIDE * scale + 3 });
    if (!p.hit) return;
    const home = Math.min(Math.max(t - p.met, 0), p.far); // the answer on its way in
    if (home < p.far) disc(c, ...at(p.X.map((v) => v * (1 - home / p.far))), 4, shift(1, theme));
  });

  beside.put(`seen, ${far.toFixed(1)} s old`, s, { colour: shift(D, theme) });
  if (open) beside.put("is now", at(now), { colour: theme.soft });

  // The player, and where the pointer aims.
  disc(c, x0, y0, 6, theme.strong, theme.paper, 2);
  if (hands && (keep.aim || keep.turn) && ready && playing) {
    const { angle } = keep.aim ? {} : turned(state);
    const to = keep.aim ? from(...keep.aim) : [REACH * Math.cos(angle), REACH * Math.sin(angle)];
    const long = Math.hypot(...to);
    if (long > 0.2) arrow(c, [x0, y0], at(to.map((v) => (v / long) * Math.min(long, REACH))), theme.veil(0.5), 1.4, 9);
  }
  if (done && lead && playing && pulses.length) inside(c, theme, hit ? "It answers" : "No answer", w / 2, 24, w, { align: "center", size: 17, colour: theme.strong });
  if (over) {
    label(c, theme, `${frame.points} of ${TRIES * SHIPS} points`, w / 2, y0 - 40, { align: "center", size: 22, colour: theme.strong });
    label(c, theme, "New game, below, starts another", w / 2, y0 - 16, { align: "center", colour: theme.soft });
  } else if (!playing && hands) label(c, theme, "Press the map to play", w / 2, h - room - 12, { align: "center", colour: theme.ink });
}
/** A small ship at a point of the picture that goes along `V`. */
function ship(c, [x, y], V, fill, edge) {
  const a = Math.atan2(-V[1], V[0]);
  c.beginPath();
  for (const [i, [r, b]] of [[15, 0], [11, 2.5], [5, Math.PI], [11, -2.5]].entries()) c[i ? "lineTo" : "moveTo"](x + r * Math.cos(a + b), y + r * Math.sin(a + b));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = edge;
  c.lineWidth = 1.4;
  c.stroke();
}
