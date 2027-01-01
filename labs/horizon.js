// A ship that pulls on for ever leaves some of home's light behind for good: it has a horizon behind it, without any gravity. Let it stop its
// engine, and the light comes. SRKit's light cones decide what gets there. The diagram can go over to the ship's frame, parts/frames.js, where home
// comes to hang at the horizon.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, dial, inside, label, years } from "./parts/draw.js";
import { CHARTS, FRAME, along, byRadar, curve, gliding, nearest, parts, pieces, pings, rideOf, screens, selecting, selector, state as stateAt, states, until } from "./parts/frames.js";
import { pitch, shift } from "./kit/shift.js";
import { YEARS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const O = [0, 0, 0];
const FAR = 1e5;
const FLASHES = 14;

/** The ship, and when home's flashes get to it: `Infinity` for one that never does. */
export function flight({ engine, pull, stop }) {
  const a = pull * SR.units.G_PER_YEAR;
  const reach = 3.2 / a; // years aboard that are shown
  const off = engine === "on" ? Infinity : stop; // which can be later than what is shown
  const segs = [];
  if (off === Infinity) segs.push(SR.seg.mk.hyp(0, FAR, O, [1, 0, 0], a, 0));
  else {
    const phi = a * off;
    const [t, x, v] = [Math.sinh(phi) / a, (Math.cosh(phi) - 1) / a, Math.tanh(phi)];
    segs.push(SR.seg.mk.hyp(0, t, O, [1, 0, 0], a, 0), SR.seg.mk.lin(t, FAR, [x, 0, 0], [v, 0, 0]));
  }
  const ship = SR.Worldline.from(segs, 0, 0);
  const every = Math.max(0.05, Math.round(20 / a / 5) / 20); // years between two flashes, about five of them before the horizon
  const flashes = Array.from({ length: FLASHES }, (_, i) => {
    const sent = every * (i + 1);
    const t = ship.recv(sent, O);
    if (!Number.isFinite(t) || (off === Infinity && t > FAR / 2)) return { sent, t: null, tau: null, D: null };
    const { X, V } = ship.at(t);
    return { sent, t, tau: ship.tau(t), X: X[0], D: SR.optics.aberrate([Math.atanh(V[0]), 0, 0], [-1, 0, 0]).D };
  });
  // For the ship's own frame: at rest at home before the start, and with no end to the pull if the engine is never turned off.
  const mine = pieces(segs, { before: 0, ever: off === Infinity });
  const way = Array.from({ length: 33 }, (_, i) => stateAt(mine, (reach * i) / 32));
  const away = Object.fromEntries(["nows", "radar"].map((chart) => [chart, Math.max(...way.map((it) => homeIn(mine, it, 1 / a, chart).away))]));
  return { ship, a, off, edge: 1 / a, flashes, every, reach, last: ship.tOfTau(reach), pieces: mine, away };
}
/** Home by one of the ship's frames at a moment of its own: the event there that is at the same time, and how far away that is. Past `edge` a pull without end has no event of home's. */
export function homeIn(list, { tau, t, x, phi }, edge, chart) {
  if (chart !== "radar") return { now: t - x * Math.tanh(phi), away: x / Math.cosh(phi) };
  const ever = list.at(-1).g !== 0;
  let [lo, hi] = [0, ever ? Math.min(t, edge) : t]; // home's clock is behind by every one of the ship's nows
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const { sent, back } = pings(list, [mid, 0]);
    if (sent + back < 2 * tau) lo = mid;
    else hi = mid;
  }
  const { sent, back } = pings(list, [lo, 0]);
  return { now: lo, away: (back - sent) / 2 };
}
/** What there is when the ship's clock reads `tau`. */
export function moment({ ship }, tau) {
  const { t, X, V } = ship.atTau(tau);
  const seen = ship.length && X[0] > 0 ? t - X[0] : t;
  return { t, x: X[0], V: V[0], phi: Math.atanh(V[0]), seen, D: SR.optics.aberrate([Math.atanh(V[0]), 0, 0], [-1, 0, 0]).D, watched: t > 0 ? ship.tau(ship.send(t, O)) : 0 };
}

class Flight {
  t = 0;
  constructor(params) { this.#open(params); }
  #open(params) {
    this.destroy();
    this.it = flight(params);
  }
  destroy() { this.it?.ship.free(); }
  get end() { return this.it.reach; }
  set(params) {
    const share = this.t / this.end;
    this.#open(params);
    this.t = share * this.end;
    this.path = null;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { ship, edge, flashes, off, every, last, reach, pieces: mine, away } = this.it;
    this.path ??= Array.from({ length: 81 }, (_, i) => {
      const { t, X } = ship.atTau((reach * i) / 80);
      return [X[0], t];
    });
    const now = moment(this.it, this.t);
    const by = Object.fromEntries(["nows", "radar"].map((chart) => [chart, homeIn(mine, { tau: this.t, ...now }, edge, chart)]));
    return { tau: this.t, ...now, by, pieces: mine, away, edge, flashes, off: off === Infinity ? null : off, reach, every, last, path: this.path };
  }
}

const onPick = selecting((state) => layout(state).pick);
const NAMES = ["Home's frame", "The ship's frame"];
/** What there is to say in the ship's frame. Null in home's. */
function aboardStory({ x, D, edge, off, tau, by }, { chart, frame }, say) {
  if (frame !== "ship") return null;
  const far = (it, n = 2) => say(it, "length", `${it.toFixed(n)} light-years`);
  const pulls = off === null || tau < off;
  const { away } = by[chart === "radar" ? "radar" : "nows"];
  if (chart === "nows") {
    return pulls
      ? `Every level line is one of the ship's nows. By them home is ${far(away, 3)} behind, and ${off === null ? `never gets as far as ${far(edge, 3)}` : `doesn't get as far as ${far(edge, 3)} while the engine runs`}. There its clock would stand still.`
      : `The engine is off, and by the ship's nows home's clock goes on. Home is ${far(away)} behind and goes away at a steady speed.`;
  }
  if (chart === "radar") {
    return pulls
      ? `Home is put half way between a ping and its echo. That makes it ${far(away)} away, and ${off === null ? "there is no end to it: the later the ping, the longer the echo takes, and none comes back from after the horizon" : "more and more, as the echoes take longer and longer"}.`
      : `Home is put half way between a ping and its echo, and is ${far(away)} away. Now that the engine is off, every ping will have an echo.`;
  }
  if (chart === "seen") return `Home is put where its light comes from, by how long that took for the ship. It looks ${far(x * D, 3)} away${off === null ? `, and will never look further than ${far(edge / 2, 3)}` : ""}. What the ship hasn't seen yet is put by its rest frame.`;
  return pulls
    ? `At rest with the ship as it goes now. The horizon is light that runs after the ship and never gains on it: by its nows it is always ${far(edge)} behind.`
    : "At rest with the ship, which coasts. This frame is its own from now on, and every flash in it comes nearer.";
}

export default define({
  name: "horizon",
  title: "Out of light's reach",
  line: "Keep the engine on, and home's light from next year will never catch you.",
  backends: ["js"],
  params: {
    engine: choice("The engine", [["on", "Is never turned off"], ["off", "Is turned off"]], "on"),
    stop: range("It is turned off after", [0.5, 3, 0.1], 1.8, { of: "time", text: (v) => `${v.toFixed(1)} years aboard`, when: (p) => p.engine === "off" }),
    pull: range("Pull of the engine", [0.5, 3, 0.1], 1, { of: "pull", text: (v) => `${v.toFixed(1)} g` }),
    frame: FRAME(NAMES),
    chart: choice("The ship's frame is made of", CHARTS, "radar", { look: true, waits: (p) => p.frame !== "ship" }),
  },
  presets: {
    "For ever at one $g$": { engine: "on", pull: 1 },
    "Engine off after 1.8 years": { engine: "off", stop: 1.8, pull: 1 },
    "At three $g$": { engine: "on", pull: 3 },
    "By the ship's radar": { engine: "on", pull: 1, frame: "ship", chart: "radar" },
    "By the ship's nows": { engine: "on", pull: 1, frame: "ship", chart: "nows" },
  },
  units: YEARS,
  clock: { unit: "years aboard", real: { unit: "years aboard", of: "time", per: () => 1 }, pace: (p, run) => run.end / 12, rest: 2, step: 0.1 },
  still: (p) => (2.35 / (p.pull * SR.units.G_PER_YEAR)),
  scrub: { label: "Time aboard", step: 0.01, text: (t, p, say) => say(t, "time", years(t)) },
  simulate: (p) => new Flight(p),
  readings: ({ tau, t, x, V, seen, D, watched, edge, by: { nows, radar } }) => ({ aboard: tau, home: t, x, V, seen, D, watched, edge, now: nows.now, away: nows.away, radar: radar.now, radar_away: radar.away }),

  pictures: { stage: gliding(canvas(draw, {
    numbers: true,
    hint: null,
    label: "Home's time goes up and distance to the right. A ship speeds away on a curve that draws near a slanting line and never crosses it. Home's flashes from below that line reach the ship, later and redder each time. Those from above it run after the ship and never get there. Two names below pick the frame, and in the ship's the ship is a straight line and home goes away behind it. The ship can be dragged along its way, and a slider beside the picture does the same.",
    cursor: "default",
    hand: {
      ...onPick,
      over(p, state) {
        const now = Boolean(onShip(p, state));
        const was = Boolean(state.keep.over);
        state.keep.over = now;
        return onPick.over(p, state) !== false || now !== was;
      },
      leave(p, state) {
        state.keep.over = false;
        onPick.leave(p, state);
      },
      down(p, state, view) {
        const pull = onShip(p, state);
        if (!pull) return onPick.down(p, state, view);
        state.keep.grip = pull;
        view.hold(true); // it plays on from where the ship is let go
        view.seek(pull(p));
      },
      move(p, state, view) { if (state.keep.grip) view.seek(state.keep.grip(p)); },
      up(p, state, view) {
        if (state.keep.grip) view.hold(false);
        state.keep.grip = null;
      },
      cancel(p, state, view) {
        if (state.keep.grip) view.hold(false);
        state.keep.grip = null;
      },
    },
  })) },
  sound: {
    says: "A note for each of home's flashes that reaches the ship. They come more slowly and lower each time, and there is a last one.",
    hear: ({ frame, t }, was) => frame.flashes.filter((f) => f.tau !== null && f.tau > was.t && f.tau <= t).map((f) => ({ body: "tone", pitch: pitch(f.D), seconds: 0.35, loud: 0.25, t: f.tau })),
  },
  words: [
    STORY,
    "Light is always faster than the ship, and yet it needn't catch it. The ship has a head start, and gains speed so that the gap closes by less and less. With a pull of $g$ the head start that is enough is $c^2/g$, a bit under a light-year at one $g$.",
    "Take hold of the ship and drag it along its way to go to any moment. Pick the ship's frame under the diagram, or with the key F. By the ship's nows home comes to hang a little short of $c^2/g$ behind. By its radar the same home goes away without end. Both are right, as they are two ways to measure a distance.",
    "It works one way only. Home goes on seeing the ship for as long as it likes, though redder all the time. And the horizon is there only for as long as the engine is to run.",
  ],
  tell: (frame, params, say) => {
    const { tau, t, seen, D, V, edge, off, reach, watched, flashes } = frame;
    const byEcho = params.chart === "radar";
    const mine = frame.by[byEcho ? "radar" : "nows"];
    const time = (it, n, own = " years") => say(it, "time", `${it.toFixed(n)}${own}`);
    const got = flashes.filter((f) => f.tau !== null && f.tau <= tau).length;
    const never = flashes.filter((f) => f.tau === null && f.sent <= t).length;
    return {
      story: aboardStory(frame, params, say) ?? (off !== null && tau >= off
        ? "The engine is off, and there is no horizon any more. Every flash that home has ever sent will get here."
        : off !== null && off > reach
          ? `The engine goes off at ${time(off, 1)} aboard, later than this picture goes. Light that home sends after ${time(edge, 2)} can't get to the ship before that.`
          : seen <= 0.9 * edge
            ? `Home's flashes come in more and more slowly, and ${D.toFixed(2)} times as high as they were sent.`
            : `The ship sees home at ${time(seen, 3)} after the start${off === null
              ? ` and will never see it at ${time(edge, 2, "")}. Home's clock seems to stop there.`
              : `. If it never turned its engine off, it would never see it at ${time(edge, 2, "")}.`}`),
      figure: [time(seen, 3), "after the start is how home looks from the ship"],
      rows: [
        [off === null ? "Home will never look older than" : "Behind the ship while it pulls", off === null ? time(edge, 3) : `a horizon ${say(edge, "length", `${edge.toFixed(2)} light-years`)} back`],
        ["Aboard, and at home", `${time(tau, 2, "")} and ${time(t, 2)}`],
        [byEcho ? "Home, by the ship's radar" : "Home, by the ship's now", time(mine.now, 3)],
        ["How far home is, by that", say(mine.away, "length", `${mine.away.toFixed(3)} light-years`)],
        ["Speed", fast(say, V, 4)],
        ["Flashes that have come", String(got)],
        ["Sent, and never to come", String(never)],
        ["The ship, as home sees it", `${time(watched, 2)} on`],
      ],
    };
  },
  notes: [
    ["What is computed", "The ship is an SRKit worldline of constant pull, and coasting if the engine is turned off. Whether and when a flash gets to it is where the flash's light cone meets that line. SRKit says never for the ones past the horizon, and that is what is drawn."],
    ["The ship's frame", "One that speeds up has no single frame. \"Its nows, one on another\" takes each of its moments with all that is then at one time for it. While it pulls with $g$ they all go through one event, $c^2/g$ behind the ship, where time stands still by them, and home comes ever closer to that distance. What home does after the horizon is on none of them: for the ship, home has yet to send the flashes that will never come. \"Its radar\" puts an event half way between a ping and its echo. It has the same nows here and other distances: $\\ln\\cosh(g\\tau/c)\\,c^2/g$ for home, which grows without end, as echoes take longer and longer. \"Its rest frame now\" is the one frame of its velocity at the moment. It has all of spacetime in it, the horizon and what lies behind it too. \"What it sees\" puts an event back along its light by the time that the light took. The ship is taken to be at rest at home before the start."],
    ["On the way from one frame to the other", "For its rest frame now the diagram goes over by rapidity, and each picture on the way is a frame that somebody has. For the others each point goes straight from its one place to its other, which is a drawing and no frame. What has no place in the ship's frame fades on the way."],
    ["No gravity in it", "There is nothing at the horizon, and home notices nothing as the ship's horizon goes by. It is a matter of what the ship is going to do. The horizon of a black hole looks much the same to somebody who hovers just outside it, and there it is a matter of the place."],
    ["What is left out", "No engine could do this. One $g$ for three years aboard needs about 21 times the ship's mass in fuel, even with light for exhaust."],
  ],
});

/** Where things stand: time goes up and distance goes right, on one scale, so that light goes at 45 degrees. */
export function layout(state) {
  const { frame: { last, path, pieces: mine, tau, t, x, phi, edge, reach, away, off }, was, w, h, room, params } = state;
  const { chart } = params;
  const ride = rideOf(params);
  const small = w < 560;
  const low = h - room - (small ? 30 : 34); // over the selector
  const [top, bottom] = [small ? 18 : 26, low - (small ? 20 : 26)];
  const side = small ? 92 : Math.min(190, w * 0.22);
  const left = small ? 34 : Math.max(54, w * 0.07);
  const far = path.at(-1)[0];
  const wide = w - left - side - 16;
  // Home's diagram begins at the left, and the ship's, which can be narrow, is in the middle.
  const area = { top: bottom - 1.02 * (bottom - top), bottom, wide, start: (width, share) => left + share * Math.max(wide - width, 0) * 0.5 };
  const ends = [[0, 0], [last, far]];
  const shows = (kind, [time, place]) => {
    if (kind === "nows" || kind === "radar") return [[0, reach], [-1.1 * Math.max(away[kind], off === null ? edge : 0), 0.3 * edge]];
    // So much round the ship that the horizon and home are in it, and the last of what has come from there.
    const behind = Math.max(1.6 * edge, 1.15 * away.nows);
    return [[time - 1.3 * behind, time + 0.6 * edge], [place - behind, place + 0.9 * edge]];
  };
  const at = screens({ pieces: mine, now: { tau, t, x, phi }, chart, was, ride, outline: [ends], shows, area });
  return { small, low, left, side, scale: at.scale, clocks: w - side / 2 - 8, at, pick: { x: w / 2, y: low + (small ? 13 : 15), wide: small ? Math.min(w * 0.36, 130) : 130, size: 12 } };
}
/**
 * The ship can be dragged along its way, and a press on the way brings it there. This gives the time aboard for a point of the picture, or null where there is no ship to take hold of.
 * Two of its frames change with the time, and its line with them: there the hand goes up for later, as in the twins lab.
 */
export function onShip(p, state) {
  const { frame: { tau, t, x, reach, pieces: mine }, params } = state;
  const { at, low } = layout(state);
  const [sx, sy] = at([t, x]);
  const held = Math.hypot(p.x - sx, p.y - sy) < (p.touch ? 34 : 20);
  if (rideOf(params) > 0 && ["rest", "seen"].includes(params.chart)) return held ? ({ y }) => Math.min(Math.max(tau + ((p.y - y) / low) * reach, 0), reach) : null;
  return held || nearest(mine, reach, at, p).off <= (p.touch ? 14 : 8) ? (q) => nearest(mine, reach, at, q).tau : null;
}

function draw(c, state) {
  const { frame, params, theme, w, was, keep } = state;
  const { small, low, side, clocks, at, pick } = layout(state);
  const { t, x, tau, seen, D, edge, flashes, last, off, reach, pieces: mine, by } = frame;
  const { chart } = params;
  const ride = rideOf(params);
  // By its nows and by radar a ship that never stops has no place for anything after the horizon.
  const covers = (it) => off !== null || it === "rest" || it === "seen";
  const whole = ride <= 0 || (covers(chart) && (!was || covers(was.chart)));
  const ship = at([t, x]);
  const now = by[chart === "radar" ? "radar" : "nows"];
  /** The way between two events: all of it, or what has happened by the now of the frame that is drawn. Gives its points. */
  const trace = ([a, b], style, width, { dash = [], all = true } = {}) => {
    const events = along(a, b, at);
    const points = all ? events.map(at) : until(events.map(at), ship[1]);
    for (const it of parts(events, points)) polyline(c, it.points, style, it.gap ? 1 : width, it.gap ? [1, 5] : dash);
    return points;
  };
  c.font = `12px ${SANS}`;
  c.save();
  c.beginPath();
  c.rect(0, 0, clocks - side / 2 + 4, low);
  c.clip();

  // Home's flashes: on their way, come, and never to come.
  const fading = whole ? 0 : Math.max(0, 1 - 3 * ride); // what has no place in the ship's frame stays where it was while it fades
  for (const f of flashes) {
    const lost = f.t === null;
    if (lost && !whole) {
      if (!fading || f.sent > t) continue;
      c.globalAlpha = fading;
      const [p, q] = [at.home([f.sent, 0]), at.home([t, t - f.sent])];
      polyline(c, [p, q], theme.soft, 1.3, [2, 4]);
      disc(c, ...q, 2.6, theme.soft);
      c.globalAlpha = 1;
      continue;
    }
    const start = at([f.sent, 0]);
    if (ride > 0 ? start[1] < ship[1] - 1e-6 : f.sent > t) continue;
    const come = !lost && f.tau <= tau;
    const to = lost ? 2 * last : f.t;
    const points = trace([[f.sent, 0], [to, to - f.sent]], come ? shift(f.D, theme) : lost ? theme.soft : theme.rule, come ? 2 : 1.3, { dash: lost ? [2, 4] : [], all: come });
    if (!come && points.length) disc(c, ...points.at(-1), 2.6, lost ? theme.soft : theme.ink);
  }
  if (off === null || tau < off) horizon(c, state, at, { whole, room: w - side });
  // Home and the ship: the way that lies ahead is thin.
  const until_ = whole ? last : edge * Math.tanh((1.05 * reach) / edge); // where its line leaves the picture of the ship's frame
  const home = [[0, 0], [until_, 0]];
  trace(home, theme.line, 2);
  trace(home, theme.soft, 3, { all: false });
  if (fading) {
    c.globalAlpha = fading;
    polyline(c, [at.home([until_, 0]), at.home([last, 0])], theme.line, 2);
    if (t > until_) polyline(c, [at.home([until_, 0]), at.home([t, 0])], theme.soft, 3);
    c.globalAlpha = 1;
  }
  const went = (b) => curve((s) => { const it = stateAt(mine, s); return [it.t, it.x]; }, [0, ...new Set(states(mine).map((s) => s.tau).filter((s) => s > 1e-9 && s < b - 1e-9)), b], at).map(at);
  polyline(c, went(reach), theme.line, 2);
  if (tau > 0) polyline(c, went(tau), theme.strong, 3);
  if (off !== null && off < reach) {
    const it = stateAt(mine, off);
    disc(c, ...at([it.t, it.x]), 4, theme.paper, theme.strong, 1.6);
  }
  // What the ship calls now, in its own frame, and the light by which it sees home.
  if (ride > 0 && x > 1e-6) {
    const line = chart === "radar"
      ? curve((d) => byRadar(mine, tau, -d), [now.away, ...states(mine).map((s) => Math.abs(s.tau - tau)).filter((d) => d > 0 && d < now.away).sort((p, q) => q - p), 0], at)
      : along([now.now, 0], [t, x], at);
    c.globalAlpha = Math.min(1, 3 * ride);
    polyline(c, line.map(at), theme.ink, 1.6, [7, 5]);
    disc(c, ...at([now.now, 0]), 4.5, theme.paper, theme.ink, 2);
    c.globalAlpha = 1;
  }
  if (x > 1e-6) {
    const line = along([seen, 0], [t, x], at).map(at);
    polyline(c, line.slice(0, -1), shift(D, theme), 2.6);
    arrow(c, ...line.slice(-2), shift(D, theme), 2.6, 11);
    disc(c, ...at([seen, 0]), 4.5, shift(D, theme));
  }
  if (state.hands) disc(c, ...ship, keep.grip || keep.over ? 15 : 11, theme.sheer(0.4), keep.grip || keep.over ? theme.strong : theme.rule, 1.5);
  disc(c, ...ship, 6.5, theme.strong, theme.paper, 2);
  // Home's calendar: its years, and in the ship's frame, which stretches the first of them, when it sends its flashes.
  if (ride > 0.9) {
    c.textAlign = "right";
    c.textBaseline = "middle";
    c.fillStyle = theme.soft;
    let last_ = Infinity;
    for (const { sent } of flashes) {
      if (sent > until_) break;
      const [px, py] = at([sent, 0]);
      polyline(c, [[px, py], [px - 6, py]], theme.rule, 1);
      if (last_ - py > 13) {
        c.fillText(sent.toFixed(2), px - 10, py);
        last_ = py;
      }
    }
  }
  const step = at.scale > 26 || ride > 0.5 ? 1 : at.scale > 12 ? 2 : 5;
  for (let n = step; n <= until_; n += step) {
    const [px, py] = at([n, 0]);
    polyline(c, [[px, py], [px - 6, py]], theme.rule, 1);
  }
  c.restore();
  const [hx, hy] = at([0, 0]);
  if (hy < low + 4) label(c, theme, "home", hx - 14, Math.min(hy + 18, low - 2), { size: 12, colour: theme.soft });
  if (!small && ride <= 0) label(c, theme, "one year up is one light-year across, so light goes at 45°", hx + 40, hy + 18, { size: 12, colour: theme.soft });

  const list = [
    { value: tau, name: "aboard", colour: theme.strong },
    { value: seen, digits: 3, name: small ? "home, as seen" : "home, as the ship sees it", colour: shift(D, theme) },
    ride > 0 ? { value: now.now, digits: 3, name: chart === "radar" ? (small ? "home, its radar" : "home, by the ship's radar") : small ? "home, its now" : "home, by the ship's now", colour: theme.ink }
      : { value: t, name: small ? "home, at home" : "home, by its own clocks", colour: theme.soft },
  ];
  const each = (low - (small ? 6 : 10)) / list.length;
  const r = Math.max(12, Math.min(small ? 26 : 46, (each - (small ? 38 : 44)) / 2));
  list.forEach((one, i) => dial(c, theme, [clocks, each * i + r + (small ? 10 : 18), r], { ...one, text: one.value.toFixed(one.digits ?? 2), round: 1 }));
  selector(c, state, pick, ride, NAMES);
}
/** The horizon: the first light that never gets there. By the ship's nows all of it is at one distance, c²/g behind, and by radar it is nowhere. */
function horizon(c, state, at, { whole, room }) {
  const { frame: { edge, last, off, reach, away, pieces: mine }, params, theme } = state;
  const { chart } = params;
  const ride = rideOf(params);
  const words = off === null ? "horizon" : "horizon, if it never stops";
  const far = last - edge;
  if (whole) {
    const line = along([edge, 0], [edge + 2 * far, 2 * far], at).map(at);
    polyline(c, line, theme.strong, 1.6, [8, 5]);
    const p = at([edge + 0.42 * far, 0.42 * far]);
    const [a, b] = [line[0], line.at(-1)];
    const high = (Math.max(a[1], 30) + 30) / 2; // half way up what shows of it in the ship's frame
    const q = [a[0] + ((b[0] - a[0]) * (high - a[1])) / (b[1] - a[1]), high];
    const s = [0, 1].map((k) => p[k] + ride * (q[k] - p[k]));
    inside(c, theme, words, s[0] - 10, s[1] - 6, room, { align: "right", size: 12, colour: theme.ink });
    return;
  }
  // All of it lies on one line of light, which the event in which the nows cross is on too, left of home. By radar it is out of the picture, as there is no place for it.
  const out = chart === "nows" ? edge : 6 * away.radar;
  const line = Array.from({ length: 41 }, (_, i) => {
    const tau = (reach * i) / 40;
    const { t } = stateAt(mine, tau);
    return [t, at.spot([t, t - edge], [tau, -out])];
  });
  c.globalAlpha = ride;
  polyline(c, line.filter(([t], i) => i < 1 || line[i - 1][0] < edge).map(([, p]) => p), theme.strong, 1.6, [8, 5]);
  c.globalAlpha = 1;
  polyline(c, line.filter(([t]) => t >= edge).map(([, p]) => p), theme.strong, 1.6, [8, 5]);
  const p = line[Math.round(40 * (1 - 0.3 * ride - 0.28 * (1 - ride)))][1];
  if (p[0] < 90 && ride > 0.5 && chart === "nows") inside(c, theme, words, line[2][1][0] + 8, line[2][1][1], room, { size: 12, colour: theme.ink });
  else if (p[0] > 90) inside(c, theme, words, p[0] - 10, p[1] - 6, room, { align: "right", size: 12, colour: theme.ink });
}
