// A game: ships are seen where they were, and the player has to send pulses of light to where they will be. SRKit's light cones settle all of it.
//
// Light sent at time t from the player can meet a ship at one event only, the one where the ship's worldline leaves the light cone of the
// player's here and now. So a throw is judged there: how far does the beam pass from the ship at that event? parts/hailing.js has the game and its levels, parts/hailed.js what it looks like, and the game of one ship at a time,
// which old links ask for, is here.

import { STORY, choice, define, range } from "./kit/define.js";
import { scale as notes } from "./kit/effects.js";
import { gentle } from "./kit/gentle.js";
import { canvas } from "./kit/pictures.js";
import { pitch } from "./kit/shift.js";
import { best } from "./parts/best.js";
import { SELF, draw, layout, locked, places } from "./parts/hailed.js";
import { BEAT, Game, LATEST, LEVELS, O, REACH, angle, meet, seen } from "./parts/hailing.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const TRIES = 3; // pulses for each ship
const SHIPS = 6; // in a game
const REST = 2.6; // seconds that the answer to a round stays
const DEGREE = Math.PI / 180;
const TURN = 2 * Math.PI;
const NUDGE = 2 * DEGREE; // that an arrow key turns the aim by. Half of that is less than the beam is wide, out to 25 light-seconds
// --- one ship at a time ---------------------------------------------------------------------------------------------------------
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
export const send = (ship, t, way) => ({ way: way.map((v) => v / Math.hypot(...way)), ...meet(ship, t, way) });
/** The ship as the player sees it at `t`, where it is by then, and the way that light would have to be sent. */
export function look(ship, t) {
  const it = seen(ship, t);
  const met = ship.recv(t, O);
  const aim = ship.at(met).X;
  return { ...it, now: ship.at(t).X, met, aim, lead: angle(it.X, aim) };
}

class One {
  pace = 3;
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
    if (params.game !== "one") return false; // that is another simulation
    this.params = params;
    if (changed.every((k) => ["help", "rings", "legend", "stars"].includes(k))) return true;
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
    const to = Math.min(this.t + by, LATEST);
    // From one thing that happens to the next, so that it is the same however the time is cut.
    for (let i = 0; ; i++) {
      const at = this.#soon();
      if (at > to) break;
      if (i === 1e4) { // only a link can ask for a time so far off, and nobody has seen what was before it
        this.t = to;
        this.#fresh();
        break;
      }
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
    const told = done !== null || !playing; // whether it may be told where the ship is by now
    const first = Math.ceil(this.from / BEAT);
    const last = Math.floor(t / BEAT);
    const dots = Array.from({ length: Math.min(6, Math.max(0, last - first + 1)) }, (_, k) => ({ X: ship.at(ship.send((last - k) * BEAT, O)).X, age: t - (last - k) * BEAT }));
    return {
      ...now, t, playing, round, points, hits, sent, done: done !== null, over, log: [...log], ready: this.ready, left_: TRIES - pulses.length, most: TRIES * SHIPS, since: over ? (t - done) / this.pace : 0,
      hit: done !== null && Boolean(pulses.at(-1)?.hit), pulses: pulses.map((p) => ({ ...p, end: p.hit ? p.far : 1.6 * REACH, got: p.told && p.hit ? 1 : 0, told: Boolean(p.told) })),
      wait: pulses.at(-1) && pulses.at(-1).back > t ? pulses.at(-1).back - t : 0, open: told, pace: this.pace, marks: [],
      ships: [{ ...now, dots, guide: [], got: null, hidden: false, lamps: false, comes: true }],
    };
  }
}

// --- hands ----------------------------------------------------------------------------------------------------------------------
/** The way that the arrow keys have turned the aim to, as an angle. With one ship at a time it starts on each new ship as it is seen, also where a new game has the same number for it. */
function turned({ frame, keep, t }) {
  const X = frame.many ? frame.focus?.X ?? [0, 1] : frame.X;
  const round = frame.many ? 0 : frame.round;
  if (keep.turn?.round !== round || t < keep.turn.t) keep.turn = { round, angle: Math.atan2(X[1], X[0]) };
  keep.turn.t = t; // it only goes back where a game begins
  return keep.turn;
}
/** The next ship round the map from where the aim is, as it is seen. */
function hop({ frame }, from, way) {
  const turns = (s) => (((way * (Math.atan2(s.X[1], s.X[0]) - from)) % TURN) + TURN) % TURN;
  const open = frame.ships.filter((s) => s.got === null && !s.hidden && turns(s) > 0.02);
  const next = open.toSorted((a, b) => turns(a) - turns(b))[0];
  return next ? Math.atan2(next.X[1], next.X[0]) : from;
}
/** What a press does once a game is over: the next level after one that was finished, or the same again. */
function onward({ frame, params }, view) {
  if (frame.many && frame.won && params.level < LEVELS.length) view.set({ level: params.level + 1 });
  view.act("begin");
}
/** How the keyboard plays: the left and right arrows turn the aim, up and down go from ship to ship, and the space bar or Enter sends. */
function key(name, state, view) {
  const { frame, keep } = state;
  const by = { ArrowLeft: NUDGE, ArrowRight: -NUDGE }[name];
  const jump = frame.many && { ArrowUp: 1, ArrowDown: -1 }[name];
  const again = frame.many && frame.playing && (name === "r" || name === "R");
  const flash = frame.many && (name === "x" || name === "X");
  const arm = frame.many && frame.arms && (name === "m" || name === "M");
  if (!by && !jump && !again && !flash && !arm && name !== " " && name !== "Enter") return false;
  if ((by || jump || flash || arm) && frame.over) return false; // an arrow that is still held must not start the next game
  keep.aim = null;
  if (again || !frame.playing) view.act("begin");
  else if (frame.over) onward(state, view);
  else {
    const aim = turned(state);
    if (by) {
      const now = performance.now();
      keep.held = frame.many && keep.held?.name === name && now - keep.held.at < 80 && now > keep.held.at ? { name, at: now, n: keep.held.n + 1 } : { name, at: now, n: 0 }; // an arrow that stays down gets faster
      aim.angle += by * (1 + Math.min(keep.held.n / 6, 2));
    } else if (jump) aim.angle = hop(state, aim.angle, jump);
    else if (flash) view.act("flash");
    else if (arm) view.act("arm");
    else view.act("hail", ...assisted(state, [Math.cos(aim.angle), Math.sin(aim.angle)]));
  }
  view.play();
  return true;
}
/** Where a press sends light: that way, or to the ship nearest to it for who has the aim done for them. */
const assisted = ({ frame, params }, way) => (params.help === "lock" && frame.playing && !frame.armed && Math.hypot(...way) > 0.2 ? locked(frame, way).slice(0, 2) : way);
/** What a press or a tap at a point of the picture does. */
function press(p, state, view) {
  const { frame } = state;
  const at = layout(state);
  const spot = places(state).find(({ x, y, r }) => Math.hypot(p.x - x, p.y - y) < r + 5);
  if (spot) {
    view.set(spot.set);
    view.act("begin");
  } else if (frame.over) {
    if (frame.since < 0.6) return; // the last presses of a game must not start the next one
    onward(state, view);
  } else if (frame.many && !frame.armed && frame.flashes > 0 && Math.hypot(p.x - at.x0, p.y - at.y0) < SELF) view.act("flash");
  else view.act("hail", ...assisted(state, at.from(p.x, p.y)));
  view.play();
}
/** Keeps the best of each level once a game is over, on this computer alone. */
function keeping(c, state) {
  const { frame, keep, hands, params } = state;
  if (hands && keep && frame.many) {
    keep.best ??= best("hail");
    if (!frame.over || !frame.playing) Object.assign(keep, { noted: false, record: false, helped: frame.playing && (params.help !== "no" || (keep.helped && frame.t >= keep.at)), at: frame.t }); // once used it counts for the whole game
    else if (keep.helped) keep.noted = true;
    else if (!keep.noted) {
      const was = keep.best.get(frame.name);
      keep.noted = true;
      keep.record = frame.points > (was?.points ?? 0);
      const goals = Object.fromEntries(Object.entries(frame.goals).map(([id, had]) => [id, had || Boolean(was?.goals?.[id])]));
      keep.best.put(frame.name, { points: Math.max(frame.points, was?.points ?? 0), chain: Math.max(frame.longest, was?.chain ?? 0), goals });
    }
  }
  draw(c, state);
}

const one = (p) => p.game === "one";
const armed = (p) => p.game === "endless" || (p.game === "levels" && Boolean(LEVELS[p.level - 1].missiles));
export default define({
  name: "hail",
  title: "Hail a ship with light",
  tab: "Hail a ship",
  kind: "games",
  line: "You see where it was. Send your light to where it will be.",
  backends: ["js"],
  params: {
    game: choice("Play", [["levels", "Levels"], ["endless", "Without end"], ["one", "One ship at a time"]], "levels"),
    level: choice("Level", LEVELS.map(({ name }, i) => [i + 1, `${i + 1} ${name}`]), 1, { whole: true, when: (p) => p.game === "levels" }),
    speed: range("Speed of the ships", [0.1, 0.95, 0.05], 0.6, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$`, when: one }),
    way: choice("They go", [["straight", "Straight past"], ["round", "Round in a circle"], ["back", "In and back again"]], "straight", { when: one }),
    help: choice("Aim assist (cheat)", [["no", "Off"], ["yes", "Show where to aim"], ["lock", "Lock on"]], "no", { look: true }),
    rings: choice("Rings", [[0, "None"], [2, "Every 2 light-seconds"], [1, "Every light-second"], [0.5, "Every half"]], 1, { look: true, whole: true }),
    legend: choice("Legend", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
    stars: choice("Stars", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  // Until January 2027 there was the game of one ship at a time alone. So a link now always says which game it means, and one that does not is an old one: a link that was copied then had a seed, and a time where it stood still, even with every setting as it starts.
  named: () => ["game"],
  older: (given, { time, seed } = {}) => (given.game === undefined && given.level === undefined && [given.speed, given.way, given.help, time, seed].some((v) => v !== undefined) ? { game: "one", ...given } : given),
  units: SECONDS,
  clock: { unit: "s", pace: (p, game) => game.pace, step: 0.5, hold: false },
  still: (p) => (one(p) ? 5.4 : 61),
  simulate: (p, { random }) => (one(p) ? new One(p, random) : new Game(p, random)),
  readings: ({ many, focus, far, lead, D, points, hits, sent, round, chain, lost }) => {
    const it = many ? focus : { far, lead, D };
    return { delay: it?.far ?? null, lead: it ? Math.abs(it.lead) / DEGREE : null, D: it?.D ?? null, points, hits, sent, ...(many ? { chain, lost } : { round }) };
  },
  again: { label: "New game", act: "begin", play: true },
  buttons: [{ label: "Missile", act: "arm", when: armed, off: (f) => !f.many || !f.playing || f.over || (!f.armed && !f.loaded), key: "m", play: true }, { label: "Flash", act: "flash", when: (p) => !one(p), off: (f) => !f.many || !f.playing || f.over || f.flashes < 1, key: "x", play: true }],

  pictures: { stage: canvas(keeping, {
    label: "A map with you in the middle and rings a light-second apart. Ships show where their light left them. A press sends a pulse of light that way. The left and right arrow keys turn the aim, up and down go from ship to ship, and the space bar sends. M readies a missile where a level has them.",
    hand: gentle({
      over(p, state) { Object.assign(state.keep, { aim: [p.x, p.y], turn: null }); },
      leave(p, state) { state.keep.aim = null; },
      down(p, state, view) {
        Object.assign(state.keep, { aim: [p.x, p.y], turn: null });
        if (!p.touch) press(p, state, view); // a finger may still be looking for its aim
      },
      move(p, state) { state.keep.aim = [p.x, p.y]; },
      up(p, state, view) {
        if (!p.touch) return;
        state.keep.aim = null;
        press(p, state, view);
      },
      cancel(p, state) { state.keep.aim = null; },
      key,
      lift(name, { keep }) {
        if (name !== null || !keep.turn) return false;
        keep.turn = null; // the keys belong to something else on the page now
      },
    }, { takes: () => true }),
    hint: "Aim where a ship will be, not where you see it.",
    numbers: true,
  }) },
  shape: "tall",

  sound: {
    says: "A tick is a pulse on its way out. The note that comes back is a ship's answer, and its pitch is the Doppler factor: higher if the ship comes nearer when it answers, lower if it goes away. The small knock with it is only the game's: it climbs a scale with your chain. A falling note is a ship that got away.",
    hear: ({ frame, t }, was) => {
      if (!frame.many) return [
        ...(frame.sent > was.frame.sent ? [{ body: "tick", pitch: 900, seconds: 0.12, loud: 0.2, t }] : []),
        ...(frame.hits > was.frame.hits ? [{ body: "tone", pitch: pitch(frame.D), seconds: 0.7, loud: 0.25, t }] : []),
      ];
      return frame.marks.filter((m) => m.n >= (was.frame.made ?? 0)).flatMap((m) => ({
        sent: [{ body: "tick", pitch: 900, seconds: 0.1, loud: 0.16, t: m.t }],
        launch: [{ body: "tone", pitch: 140, to: 420, seconds: 0.6, loud: 0.16, t: m.t }],
        crash: [{ body: "knock", pitch: 110, seconds: 0.25, loud: 0.18, t: m.t }],
        flash: [{ body: "tone", pitch: 300, to: 900, seconds: 0.5, loud: 0.18, t: m.t }],
        answer: [{ body: "tone", pitch: pitch(m.D ?? 1), seconds: 0.7, loud: 0.24, t: m.t }, { body: "knock", pitch: notes(Math.min(m.chain, 16), 330), seconds: 0.18, loud: 0.14, t: m.t }],
        lost: [{ body: "tone", pitch: 260, to: 130, seconds: 0.6, loud: 0.2, t: m.t }],
        broken: [{ body: "knock", pitch: 140, seconds: 0.2, loud: 0.16, t: m.t }],
        won: [0, 2, 4].map((n, i) => ({ body: "tone", pitch: notes(n, 392), seconds: 0.9, loud: 0.16, after: 0.25 + 0.12 * i, t: m.t })),
        end: [2, 0].map((n, i) => ({ body: "tone", pitch: notes(n, 196), seconds: 0.9, loud: 0.16, after: 0.25 + 0.16 * i, t: m.t })),
      })[m.kind] ?? []);
    },
  },
  words: [
    "Press on the map to send a pulse of light that way. Or go from ship to ship with the up and down arrow keys, turn the aim with left and right, and send with the space bar. From level 10 on there are missiles: press Missile or the M key, and then near a ship.",
    STORY,
    "You see a ship where it was, and your light takes as long again to get there. Rings are a light-second apart, and the dots behind a ship are two seconds apart. Your pulse is seen to go out by one ring from one dot to the next, so lead a ship by as many dots as the ring that it will be on.",
  ],
  tell: (f, { speed }, say) => (f.many ? tellMany(f, say) : tellOne(f, speed, say)),
  notes: [
    ["What is computed", "Each ship is an SRKit worldline. Where you see it is where that line crosses your past light cone, and where light from you can meet it is where the line crosses your future one. There is always just one such place, because no ship is as fast as light. A pulse is judged there, and so is a flash."],
    ["Your own pulse", "A little dust sends some of your light back from everywhere on its way. Light that has got to the distance $r$ after the time $r$ is seen there at $2r$, so you see your pulse go out at half the speed of light. A ship that it meets is seen at that place at the same time as the pulse, which is when its answer is here. So where the two touch on the map is a hit, and nothing has to be told that you could not know yet."],
    ["Aiming", "For a ship seen at right angles to its way at $0.6\\,c$ the lead is 62°, and the light needs 2.1 times the age of the picture to get there. SRKit's oracle has both numbers."],
    ["Blue and red", "A ship that comes straight at you at $v$ is seen to come at $v/(1-v/c)$, which is more than $c$ from half the speed of light on, and one that goes straight away is seen to go at $v/(1+v/c)$, never more than half of $c$. Its colour is the Doppler shift of its light."],
    ["Lamps", "A lamp is lit for half of every four seconds of the ship's own clock. That clock runs slow, and you see it run faster or slower still while the ship comes or goes. What counts is whether the lamp is lit when your light gets there."],
    ["Mirrors", "A cut rock has flat faces that are mirrors. Light goes on from one as if it came from your image behind it, so SRKit finds the meeting on the future cone of that image. If you can see the ship, its answer comes straight back, and otherwise round the same corner."],
    ["Missiles", "A missile flies at $0.8\\,c$ and steers by the light that gets to it, so it too sees its ship where that was. It takes it that the ship goes straight on. Its fuel lasts eight seconds of its own clock, which are 13.3 of yours, and at $0.8\\,c$ you see it go out at $0.44\\,c$."],
    ["Wary ships", "Nothing can warn a ship of light, because no news is faster. So a pulse that hits is never dodged. A pulse that goes past within two light-seconds is noticed when its light gets there, and a missile is seen on its way, as its light is ahead of it. The ship then turns by 72°, and you see that only when its own light is here."],
    ["What is only the game's", "The points, which are the distance in light-seconds times ten and times the chain. Twice as many for a pulse that passes within 0.12 light-seconds, as many again for one round a corner, and twice or three times as many for the second or third ship on the way of one. Five pulses that fill up again, a flash for every five answers in a row, and three ships that may get away. A pulse that nobody answers ends the chain, but not one that gets to a ship right after another of yours. A missile takes three pulses, and a ship that it catches keeps your chain but adds nothing to it. Without an end, fifteen in a row bring one of the three back. The levels are the same for everybody. Your best is kept in your own browser, except with the aim assist, which reads what nobody can know yet."],
    ["What is left out", "The beam has a width of 0.45 light-seconds on either side wherever it is, where a real one would spread. A flash goes every way and is heard out to 4.5 light-seconds, which stands for light that thins out. The ships are points, rocks stop a beam or turn it by its middle, you do not see ships in the mirrors, a missile's end is seen also past a rock, the stars are only for the look of it, the dust is as bright as the game needs it, and nothing here is meant to be to scale."],
  ],
});

const long = (say, it) => say(it, "length", `${it.toFixed(1)} light-seconds`);
function tellMany(f, say) {
  const last = f.marks.findLast((m) => !["sent", "launch", "won", "end", "empty", "flash"].includes(m.kind));
  const it = f.focus;
  const now = {
    turned: () => "That one turns away. It has seen something.",
    crash: () => "The missile flew into a rock.",
    spent: () => "The missile ran out of fuel.",
    late: () => "The missile got there too late.",
    answer: () => last.missile ? `The missile has it, ${long(say, last.far)} away.` : `It answers from ${long(say, last.far)} ${last.corner ? "off, round a corner" : "away"}.${last.chain > 1 ? ` That makes ${last.chain} in a row.` : ""}`,
    ahead: () => `That one passed ${long(say, last.miss)} ahead of the ship.`,
    behind: () => `That one passed ${long(say, last.miss)} behind the ship.`,
    dark: () => "It got there, but the lamp was out.",
    lost: () => `One got away. ${f.lives === 1 ? "One more may not." : `${f.lives} lives are left.`}`,
    broken: () => "Nobody was there. The chain begins again.",
  };
  const story = f.over && f.playing
    ? `${f.points} points. ${f.hits} ships answered and ${f.lost} got away, with ${f.sent} ${f.sent === 1 ? "pulse" : "pulses"}.`
    : !f.playing ? "This is how it is done, by a player who knows where every ship is. Press the map to play."
      : last ? now[last.kind]() : it ? `The next one to go is seen ${it.far.toFixed(1)} s late. ${f.idea}` : f.idea;
  return {
    story,
    figure: [String(f.points), f.playing ? `points, ${f.chain} in a row` : "points. Press the map to play"],
    rows: [
      [f.endless ? "Answered" : "Ships", f.endless ? String(f.hits) : `${f.hits} answered, ${f.lost} gone, of ${f.count}`],
      ["Longest chain", String(f.longest)],
      ["Farthest answer", f.farthest ? long(say, f.farthest) : "none yet"],
      ["Pulses sent", String(f.sent)],
      ["Flashes stored", String(f.flashes)],
      ...(f.mirrors ? [["Round a corner", String(f.corners)]] : []),
      ...(f.arms ? [["Caught by missiles", String(f.caught)]] : []),
    ],
  };
}
function tellOne({ far, lead, playing, points, round, done, hit, over, pulses, left_, wait, log }, speed, say) {
  const last = pulses.at(-1);
  const ahead = `${Math.abs(lead / DEGREE).toFixed(0)}°`;
  return {
    story: over
      ? `${points} of ${TRIES * SHIPS} points. ${log.filter(Boolean).length} of ${SHIPS} ships answered.`
      : !playing
        ? "This is how it is done, by a player who knows where the ship is. Press anywhere on the map to play."
        : done
          ? hit
            ? `It answers. You sent your light ${long(say, last.far)} out, to a place where there was nothing to see yet.`
            : last?.late ? "No answer. It was off the map before your light could catch it."
              : last ? `No answer. The last beam passed ${long(say, last.miss)} from it, ${last.ahead ? "too far ahead" : "behind it"}.` : "It has gone without a word from you."
          : wait > 0
            ? `Your light is on its way. The answer cannot be here for another ${wait.toFixed(1)} s.`
            : last
              ? `Silence. That one passed ${last.ahead ? "ahead of" : "behind"} it. ${left_} ${left_ === 1 ? "pulse is" : "pulses are"} left.`
              : `What you see is ${far.toFixed(1)} s old. Where is it now, and where will it be when your light gets there?`,
    figure: [String(points), playing ? `points, ship ${Math.min(round, SHIPS)} of ${SHIPS}` : "points. Press the map to play"],
    rows: [
      ["Age of what you see", `${far.toFixed(2)} s`],
      ["Speed of the ship", fast(say, speed)],
      ["Pulses left for this ship", String(left_)],
      ["The lead it needed", done || !playing ? ahead : "you are told afterwards"],
    ],
  };
}
