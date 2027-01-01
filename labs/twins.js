// The twin paradox, with the ship's "now" and what the ship sees drawn at once. SRKit's worldlines give every number: the ship's and home's
// clocks, the light between them, and the slope of the ship's line of simultaneity. The diagram can go over from home's frame to the ship's, and
// parts/frames.js has what that can mean.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline, signed } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, dial, inside, label, years } from "./parts/draw.js";
import { CHARTS, FRAME, along, byRadar, curve, folds, gliding, parts, pieces, rideOf, screens, selecting, selector, state as stateAt, states, until } from "./parts/frames.js";
import { SCALES, scaled } from "./parts/scales.js";
import { pitch, shift } from "./kit/shift.js";
import { changes, colours, direction, engine, pulling, tag, thorns } from "./parts/engine.js";
import { YEARS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const O = [0, 0, 0];
const FAR = 1e4; // years that home was there before, and will be after
const SHOW = { both: ["now", "seen"], now: ["now"], seen: ["seen"], none: [] };
const [LEAST, MOST] = [0.1, 0.95];
const MOSTZOOM = 50;

/** The Doppler factor of light between home and a ship at rapidity `phi` away from it. It is the same both ways. */
const doppler = (phi) => SR.optics.aberrate([phi, 0, 0], [-1, 0, 0]).D;
/** The ship at a time of its own, with its rapidity along x, away from home: below 0 on the way back. */
const aboard = (ship, tau) => {
  const { t, X, V, phi } = ship.atTau(tau);
  return { t, X, V: V[0], phi: V[0] < 0 ? -Math.abs(phi) : Math.abs(phi) };
};
/** The whole trip: its two worldlines, how long it takes on each clock, and when the birthday flashes of each arrive at the other. */
export function trip({ way, distance: d, speed, pull }) {
  const cap = way === "always" ? Infinity : Math.atanh(speed); // an engine that is never off turns round half way there, and the speed comes to what it comes to
  let segs;
  if (way === "sharp") {
    const T = d / speed;
    segs = [SR.seg.mk.lin(0, T, O, [speed, 0, 0]), SR.seg.mk.lin(T, 2 * T, [d, 0, 0], [-speed, 0, 0])];
  } else {
    const a = pull * SR.units.G_PER_YEAR;
    const out = SR.plan.line({ t: 0, tau: 0, X: O }, [d, 0, 0], a, cap);
    const back = SR.plan.line(out.end, O, a, cap);
    segs = [...out.pieces, ...back.pieces].map(({ g }) => g);
  }
  const ship = SR.Worldline.from(segs);
  const home = SR.Worldline.from([SR.seg.mk.rest(-FAR, FAR, O)], -FAR, -FAR);
  const T = segs.at(-1).t1;
  const tau = ship.tau(T);
  const turn = segs.length === 2 ? segs[1].t0 : SR.plan.line({ t: 0, tau: 0, X: O }, [d, 0, 0], pull * SR.units.G_PER_YEAR, cap).end.t;
  const fromHome = Array.from({ length: Math.floor(T + 1e-9) }, (_, i) => {
    const t = Math.min(ship.recv(i + 1, O), T);
    return { n: i + 1, t, tau: ship.tau(t), X: ship.at(t).X, D: doppler(aboard(ship, ship.tau(t)).phi) };
  });
  const fromShip = Array.from({ length: Math.floor(tau + 1e-9) }, (_, i) => {
    const { t, X, phi } = aboard(ship, i + 1);
    return { n: i + 1, t, X, at: home.recv(t, X), D: doppler(phi) };
  });
  // For the ship's own frame, the ship is at rest at home before the trip and after it.
  const whole = SR.Worldline.from([SR.seg.mk.rest(-FAR, 0, O), ...segs, SR.seg.mk.rest(T, T + FAR, O)], 0, 0);
  const mine = pieces(segs, { before: 0, after: 0 });
  const pulls = engine(mine).map((it) => ({ ...it, g: it.g / SR.units.G_PER_YEAR }));
  return { ship, home, whole, T, tau, turn, fromHome, fromShip, peak: ship.vmax(), pieces: mine, swing: swing(mine), pulls };
}
/** The turn: the ship when it begins to pull for home and when it stops, each with its now at home, and how far behind a ship that is pulled, on a hard pull hardly at all, its nows cross. */
function swing(list) {
  const turning = list.filter((p) => p.g < 0 || p.to < p.phi);
  const [a, b] = [turning[0], turning.at(-1)];
  const ends = [{ tau: a.tau, t: a.t, x: a.x, phi: a.phi }, b.to === undefined ? stateAt(list, b.tau + b.hi) : { tau: b.tau, t: b.t, x: b.x, phi: b.to }];
  return { ends, home: ends.map(({ t, x, phi }) => t - x * Math.tanh(phi)), cross: a.g ? 1 / Math.abs(a.g) : 0 };
}
/** Home by the ship's radar at a time of the ship's own: the event at home whose ping and echo lie evenly round it, and how far away that makes home. */
export function radarOf({ whole, T }, tau) {
  let [lo, hi] = [0, T];
  for (let i = 0; i < 60; i++) {
    const t = (lo + hi) / 2;
    const { tauSend, tauRecv } = whole.radar(t, O);
    if ((tauSend + tauRecv) / 2 < tau) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  const { tauSend, tauRecv } = whole.radar(t, O);
  return { now: t, away: (tauRecv - tauSend) / 2 };
}
/** What there is at one moment of the ship's own time. */
export function moment({ ship, home, T }, tau) {
  const { t, X, V, phi } = aboard(ship, tau);
  // A step along the ship's own line of "now", taken to home's axes, gives the slope of that line there.
  const step = SR.optics.boost([-phi, 0, 0], 0, [1, 0, 0]);
  const now = t - X[0] * (step.t / step.X[0]);
  const seen = Math.min(home.send(t, X), t);
  return {
    t, x: X[0], phi, V, gamma: Math.cosh(phi), now, seen, away: X[0] / Math.cosh(phi), slope: step.t / step.X[0],
    D: doppler(phi),
    watched: t <= T ? ship.tau(Math.max(Math.min(ship.send(t, O), T), 0)) : null, // the ship's clock as home sees it at t
  };
}

class Trip {
  t = 0;
  constructor(params) {
    this.#open(params);
  }
  #open(params) {
    this.destroy();
    this.trip = trip(params);
  }
  destroy() {
    this.trip?.ship.free();
    this.trip?.home.free();
    this.trip?.whole.free();
  }
  get end() { return this.trip.tau; }
  /** It stays at the same share of the way, so that a star can be dragged with the ship still under way. */
  set(params) {
    const share = this.t / this.end;
    this.#open(params);
    this.t = share * this.end;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { T, tau, turn, fromHome, fromShip, peak, pieces: mine, swing: turning, pulls } = this.trip;
    return { ...moment(this.trip, this.t), tau: this.t, radar: radarOf(this.trip, this.t), pieces: mine, swing: turning, pulls, pull: pulling(pulls, this.t), total: { home: T, ship: tau, turn, peak }, fromHome, fromShip };
  }
}

/** Where things stand in the picture: time goes up and distance goes right, on one scale, so that light goes at 45 degrees. */
export function layout(state) {
  const { frame: { total: { home: T, turn }, pieces: mine, tau, t, x, phi }, was, w, h, room, params } = state;
  const { chart, distance, zoom = 1 } = params;
  const warp = scaled(params);
  const ride = rideOf(params);
  const small = w < 560;
  const low = h - room - (small ? 30 : 34); // over the selector
  const [top, bottom] = [small ? 22 : 30, low - (small ? 20 : 26)];
  const side = small ? 92 : Math.min(190, w * 0.22);
  const left = small ? 40 : Math.max(60, w * 0.08);
  const start = (width) => (small ? left : Math.max(left, (w - side * 1.75 - width) / 2));
  const area = { top, bottom, start, wide: w - left - side - 40, least: 1 };
  const far = [turn, distance];
  const outline = [[[0, 0], [T, 0]], [[0, 0], far], [far, [T, 0]], ...(ride > 0 && chart === "nows" && !small && !warp ? [[[0, distance], [T, distance]]] : [])];
  const at = screens({ pieces: mine, now: { tau, t, x, phi }, chart, was, ride, outline, area, warp, zoom: { by: zoom, to: [(w - (small ? 92 : side)) / 2, (top + bottom) / 2], pan: state.keep?.pan } });
  const width = warp ? at.width : (at.scale / zoom) * Math.max(distance, 1);
  const beside = Math.min(start(width) + width + side * 1.4, w - side / 2 - 12);
  const clocks = small ? w - side / 2 - 2 : beside + ride * (w - side / 2 - 12 - beside);
  return { small, low, clocks, at, warp, zoom, pick: { x: w / 2, y: low + (small ? 13 : 15), wide: small ? Math.min(w * 0.36, 130) : 130, size: 12 } };
}
/** What there is to say in the ship's frame. Null in home's. */
function aboardStory({ tau, x, D, phi, swing: { ends: [a, b], home, cross }, radar, pulls }, { way, chart, frame }, long, say) {
  if (frame !== "ship") return null;
  const far = (it, n = 2) => say(it, "length", `${it.toFixed(n)} light-years`);
  const back = tau >= (a.tau + b.tau) / 2;
  if (chart === "nows") {
    return `Every level line is one of the ship's nows. Before the turn and after it home's clock runs slow. ${way === "sharp" ? `In the turn ${long(home[1] - home[0], 1)} of home go by in no time aboard` : `While the ship pulls for home, ${long(b.tau - a.tau, 1)} aboard, ${long(home[1] - home[0], 1)} go by there`}. ${way === "sharp" ? "Beyond the star its nows go" : `In the dark parts, more than ${far(cross)} from the ship on the side that its engine pushes from, its nows go`} back over events that they have been at.${way === "sharp" ? "" : ` The corners are where the engine ${changes(pulls)[0].does === "flips" ? "flips, half way there and half way back, and not at the star" : "starts or stops"}.`}`;
  }
  if (chart === "radar") {
    return `Home is put half way between a ping and its echo. Nothing leaps and nothing comes twice: ${way === "sharp" ? "while pings go out before the turn and come back after it, home stands still and its clock runs fast" : "home's fast years are spread over a longer time than the turn"}. It is ${far(radar.away)} away now.`;
  }
  if (chart === "seen") {
    return `Home is put where its light comes from, by how long that took for the ship. ${back ? `Since the turn it looks far off, ${far(x * D)} now, and comes nearer fast.` : `It looks close, ${far(x * D)} away.`} What the ship hasn't seen yet is put by its rest frame.`;
  }
  return `At rest with the ship as it goes now, ${back ? "on its way back" : "on its way out"}. This is one frame, for all of spacetime, and ${back ? "it took the place of another at the turn" : "another takes its place at the turn"}, which redraws everything.`;
}
const onPick = selecting((state) => layout(state).pick);
const NAMES = ["Home's frame", "The ship's frame"];

export default define({
  name: "twins",
  title: "Twin paradox",
  line: "The traveller comes home younger. Drag the ship or the star and see where the years went.",
  backends: ["js"],
  params: {
    way: choice("The ship turns", [["always", "With its engine on all the way"], ["burn", "With its engine, and coasts between"], ["sharp", "At once"]], "always"),
    distance: range("Distance of the star", [1, 12, 0.1], 4, { of: "length", text: (v) => `${v.toFixed(1)} light-years` }),
    speed: range((p) => (p.way === "sharp" ? "Speed" : "Speed at which it stops the engine"), [LEAST, MOST, 0.01], 0.8, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$`, when: (p) => p.way !== "always" }),
    pull: range("Pull of the engine", [0.5, 6, 0.1], 1, { of: "pull", text: (v) => `${v.toFixed(1)} g`, when: (p) => p.way !== "sharp" }),
    frame: FRAME(NAMES),
    chart: choice("The ship's frame is made of", CHARTS, "radar", { look: true, waits: (p) => p.frame !== "ship" }),
    show: choice("Lines from home to the ship", [["both", "Both lines"], ["now", "The ship's now"], ["seen", "What it sees"], ["none", "Neither"]], "both", { look: true }),
    flashes: choice("A flash every birthday, from", [["home", "Home"], ["ship", "The ship"], ["both", "Both"], ["none", "Nobody"]], "both", { look: true }),
    zoom: range("Zoom", [1, MOSTZOOM, 0.1], 1, { look: true, log: true, text: (v) => `${v.toFixed(1)}×` }),
    ...SCALES,
    thorns: choice("Triangles for the way the engine pulls", [["on", "Shown"], ["off", "Hidden"]], "on", { look: true, when: (p) => p.way !== "sharp" }),
  },
  // Until January 2027 the lab started with a turn at once, 2 g, the ship's now and home's flashes alone, and its links left out what was as the lab started. So a link now always says these, and one that
  // does not is an old one. A bare address is not, and starts the lab as it is now.
  named: ({ way }) => (way === "sharp" ? ["way", "chart", "flashes"] : ["way", "pull", "chart", "flashes"]),
  older: (given, own = {}) => {
    const bare = [...Object.values(given), own.time, own.seed].every((it) => it === undefined);
    return bare || given.way === "always" ? given : { way: "sharp", chart: "nows", flashes: "home", ...(given.way === "burn" && { pull: 2 }), ...given };
  },
  presets: {
    "The textbook trip": { way: "sharp", distance: 4, speed: 0.8, chart: "nows" },
    "Proxima at one $g$": { way: "always", distance: 4.2, pull: 1 },
    "At a tenth of $c$": { way: "sharp", distance: 4, speed: 0.1 },
    "As the ship has it": { way: "always", distance: 4, pull: 1, frame: "ship", chart: "nows", scale: "lin", zoom: 1 },
    "By the ship's radar": { way: "always", distance: 4, pull: 1, frame: "ship", chart: "radar", scale: "lin", zoom: 1 },
    "All that it sees": { way: "always", distance: 4, pull: 1, frame: "ship", chart: "seen", scale: "log45", zoom: 1 },
    "In a Penrose diagram": { way: "always", distance: 4, pull: 1, frame: "ship", chart: "radar", scale: "penrose", zoom: 1 },
  },
  units: YEARS,
  clock: { unit: "years aboard", real: { unit: "years aboard", of: "time", per: () => 1 }, pace: (p, run) => run.end / 11, rest: 2.5 },
  still: (p) => trip(p).tau * 0.68,
  scrub: { label: "Time aboard", step: 0.01, text: (t, p, say) => say(t, "time", years(t)) },
  simulate: (p) => new Trip(p),
  readings: ({ tau, t, now, seen, away, radar, D, gamma, V, pull, watched, total }) => ({ aboard: tau, home: t, now, seen, away, radar: radar.now, radar_away: radar.away, D, gamma, V, pull, watched, total_home: total.home, total_ship: total.ship }),

  pictures: { stage: gliding(canvas(draw, {
    numbers: true,
    hint: null,
    label: "Time goes up and distance to the right. In home's frame home is a straight line, and the ship goes out to a star and back. Two names below pick the frame, and in the ship's the ship is a straight line and home goes away and comes back. One line shows what the ship calls now at home, another the light by which it sees home. The ship can be dragged along its way, and a slider beside the picture does the same. It can be enlarged, and drawn on other scales.",
    cursor: "default",
    hand: {
      ...onPick,
      over(p, state) {
        const now = onShip(p, state) ? "ship" : nearStar(p, state) ? "star" : null;
        const was = state.keep.over ?? null;
        state.keep.over = now;
        return onPick.over(p, state) !== false || now !== was;
      },
      leave(p, state) {
        state.keep.over = null;
        onPick.leave(p, state);
      },
      down(p, state, view) {
        const pull = onShip(p, state);
        if (pull) {
          state.keep.grip = { ship: pull };
          view.hold(true); // it plays on from where the ship is let go
          view.seek(pull(p));
        } else if (nearStar(p, state)) state.keep.grip = { star: layout(state).at };
        else if (onPick.down(p, state, view) !== false) return;
        else if (state.params.zoom > 1 && !p.touch) state.keep.grip = { pan: [p.x - (state.keep.pan?.[0] ?? 0), p.y - (state.keep.pan?.[1] ?? 0)] };
        else return false;
      },
      move(p, state, view) {
        const { ship, star, pan } = state.keep.grip ?? {};
        if (ship) view.seek(ship(p));
        if (pan) state.keep.pan = [p.x - pan[0], p.y - pan[1]];
        if (!star) return;
        const [t, x] = star.from(p.x, p.y);
        if (Number.isNaN(t + x)) return; // outside of all spacetime, in a Penrose diagram
        const distance = Math.min(Math.max(x, 1), 12);
        view.set(state.params.way === "sharp" ? { distance, speed: Math.min(Math.max(distance / Math.max(t, 1e-6), LEAST), MOST) } : { distance });
      },
      up(p, state, view) {
        if (state.keep.grip?.ship) view.hold(false);
        state.keep.grip = null;
      },
      /** The wheel with Ctrl, two fingers that go apart, or a key: what is at the point stays there. */
      zoom({ x, y, by, dx = 0, dy = 0 }, state, view) {
        const { zoom } = state.params;
        const next = Math.min(Math.max(zoom * by, 1), MOSTZOOM);
        const before = layout(state).at;
        if (next === 1) state.keep.pan = null;
        else {
          const [px, py] = layout({ ...state, params: { ...state.params, zoom: next } }).at.near(before.far([x, y]));
          const [ox, oy] = state.keep.pan ?? [0, 0];
          state.keep.pan = [ox + x + dx - px, oy + y + dy - py];
        }
        if (next !== zoom) view.set({ zoom: next });
      },
      key(key, state, view) {
        const by = { "+": 1.25, "=": 1.25, "-": 0.8, 0: 0 }[key];
        if (by === undefined) return onPick.key(key, state, view);
        const { at } = layout(state);
        const [x, y] = at([state.frame.t, state.frame.x]);
        return this.zoom({ x, y, by }, state, view);
      },
      cancel(p, state, view) {
        if (state.keep.grip?.ship) view.hold(false);
        state.keep.grip = null;
      },
    },
  })) },

  sound: {
    says: "Each tick is one of home's birthday flashes reaching the ship. Its pitch is the Doppler factor, an octave for each doubling: low and slow on the way out, high and fast on the way back.",
    hear: ({ frame, params, t }, was) => (["home", "both"].includes(params.flashes) ? frame.fromHome.filter((f) => f.tau > was.t && f.tau <= t).map((f) => ({ body: "tone", pitch: pitch(f.D), seconds: 0.35, loud: 0.2, t: f.tau })) : []),
  },
  words: [
    STORY,
    "There are two ways to ask how old home is while the ship is away. One is what the ship calls now, which follows from how fast it goes. The other is what it sees, by light that left home earlier. They disagree all the way and agree at the end.",
    "Take hold of the ship and drag it along its way to go to any moment. Pick the ship's frame under the diagram, or with the key F. Then the ship stands still, while home goes away and comes back. What becomes of home's years at the turn depends on what the ship takes for its frame, and there is more than one way.",
    "The trip is not the same for both twins. Only the ship turns round, and a straight line between two events is the longest way through time.",
  ],
  tell: (frame, params, say) => {
    const { tau, t, x, seen, D, gamma, V, pull, pulls, total } = frame;
    const turns = changes(pulls);
    const { way, distance, chart } = params;
    const byEcho = chart === "radar";
    const { now, away } = byEcho ? frame.radar : frame;
    const long = (it, n = 2) => say(it, "time", years(it, n));
    const back = V < -1e-9;
    const done = tau >= total.ship - 1e-9;
    const jump = 2 * total.peak * distance; // v x on either side of the turn
    const got = Math.max(0, Math.floor(seen + 1e-9));
    return {
      story: aboardStory(frame, params, long, say) ?? (done
        ? `Together again. ${long(total.ship)} went by aboard and ${long(total.home)} at home. Both counts are right, and everybody can see them side by side.`
        : way === "sharp" && Math.abs(tau - total.ship / 2) < total.ship * 0.035
          ? byEcho ? "The turn. By the ship's radar nothing leaps at home: its clock has run fast for a while and goes on doing so, until the first ping that left after the turn has its echo back." : `The turn. The ship's now at home leaps by ${long(jump, 1)}, because its now tilts the other way. What it sees of home does not leap at all.`
          : back
            ? `On the way back the ship meets home's light head-on, so it sees home's clock run ${D.toFixed(2)} times as fast as its own.`
            : D < 1 - 1e-6
              ? `On the way out home's light has to catch up, so the ship sees home's clock run at ${D.toFixed(2)} of its own.${!byEcho && frame.pieces.some((p) => !p.g && p.to === undefined && tau > p.tau && tau < p.tau + p.hi) ? ` By its own now that clock runs slow too, at ${(1 / gamma).toFixed(2)}.` : ""}`
              : "The ship is at rest beside the star, or about to leave."),
      figure: [long(tau), `aboard, ${long(t)} at home by home's clocks`],
      rows: [
        [byEcho ? "Home, by the ship's radar" : "Home, by the ship's now", long(now)],
        ["How far home is, by that", say(away, "length", `${away.toFixed(2)} light-years`)],
        ["Home, as the ship sees it", long(seen)],
        ["Home's clock is seen to run", `${D.toFixed(2)}×`],
        ["Home's birthdays seen so far", String(got)],
        ["Distance, as home has it", say(x, "length", `${signed(x, 2)} light-years`)],
        ["How fast the ship goes, by home's clocks", Math.abs(V) < 0.005 ? "at rest" : `${fast(say, Math.abs(V))}, ${direction(V)}`],
        ["Pull of its engine, as felt aboard", pull ? `${say(Math.abs(pull), "pull", `${Math.abs(pull).toFixed(1)} g`)}, ${direction(pull)}` : way === "sharp" ? "none, but for the turn at once" : done ? "none" : "none, it coasts"],
        ...(turns.length ? [[turns[0].does === "flips" ? "The engine flips, by the ship's clock" : "The engine stops or starts, by the ship's clock", turns.map((it) => long(it.tau)).join(", ")]] : []),
        ["Whole trip", `${long(total.ship)} aboard, ${long(total.home)} at home`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit builds the trip as a worldline and gives its proper time, the light between ship and home as the crossing of a light cone with a worldline, and the ship's line of now from a boost. Nothing is stepped, so any time can be gone to at once."],
    ["The ship's frame", "One that changes its velocity has no single frame. \"Its nows, one on another\" takes each of its moments with all that is then at one time for it, and how far away that is. In a turn at once those nows swing round the ship: home's years between go by in no time, and past the ship they go over events again. With an engine they cross $c^2/g$ from the ship, on the side that its engine pushes from: home's side while the ship speeds up away from home, the far side while it pulls for home. Beyond that they go back, without end, and the dark parts of the picture fade only because it has an edge. Home is never in them. With an engine home's line and the light have a corner where the pull starts, stops or flips, because it changes at once. By those nows home goes away at $v(1+gX/c^2)$, with $g$ above 0 for a pull towards home and $X$ how far away home is, so its rate leaps with the pull. \"Its rest frame now\" is the one frame of its velocity at the moment. \"Its radar\" puts an event half way between a ping and its echo, with half the time between them as the distance. \"What it sees\" puts an event back along its light by the time that the light took. The ship is taken to be at rest at home before the trip and after it."],
    ["Speed and engine", "The speed is $dx/dt$ by home's clocks and distances, in either frame of the picture. The pull is what those aboard feel and a scale there would show. It stays the same while the engine is on, though by home's clocks the ship gains less and less speed from it, $dv/dt=g\\,(1-v^2/c^2)^{3/2}$. The orange triangles on the ship's line point the way it pulls, and can be hidden. With the engine on all the way it flips twice: half way there, to slow down, and half way back, to stop at home. At the star it does not flip. There the same pull towards home has stopped the ship and goes on to bring it back."],
    ["Zoom and scales", "The zoom is about the ship, which stays in its place while it goes on. Pinch or hold Ctrl and turn the wheel to zoom at the pointer, drag the picture to move it, and press 0 to have all of it back. The scales are those of SR Navigator. Each is about the twin whose frame it is, home or the ship, and about the ship's time now, and nearly linear within the distance that is set. So home's line is straight up in home's frame, and the ship's in the ship's by its nows and its radar. By its rest frame now only the piece where it is now is upright. \"Log axes\" draws far times and distances together, each by itself, so light bends. \"Log, light at 45°\" does it to time less distance and time plus distance, which every ray of light keeps one of. The Penrose scales do the same with arctan or tanh. All of spacetime is then inside a diamond round that twin, whose upper and lower corners are the far future and the far past."],
    ["On the way from one frame to the other", "For its rest frame now the diagram goes over by rapidity, and each picture on the way is a frame that somebody has. For the others each point goes straight from its one place to its other, which is a drawing and no frame. By radar light keeps to 45 degrees on the way as well."],
    ["Where the years are", "Turning at once at speed $v$ and distance $x$, the ship's now at home moves on by $2vx/c^2$. With an engine the same years go by during the burn, in no jump. Neither is something that happens at home: it is the ship that changes what it calls now."],
    ["What is left out", "A turn at once would need no time and no end of force. It is the limit of a hard burn, and the clocks go to the same values. The star and home are at rest with each other, and nothing here has gravity."],
  ],
});

/** The time aboard at which the ship's line in the picture, as `at` draws it, is nearest to a point, and how far that is. */
export function nearest({ frame: { pieces: list, total } }, at, { x, y }) {
  const off = (tau) => { const it = stateAt(list, tau); const [a, b] = at([it.t, it.x]); return Math.hypot(a - x, b - y); };
  const n = 120;
  const all = Array.from({ length: n + 1 }, (_, i) => off((total.ship * i) / n));
  const best = all.indexOf(Math.min(...all));
  let [lo, hi] = [Math.max(best - 1, 0), Math.min(best + 1, n)].map((i) => (total.ship * i) / n);
  for (let i = 0; i < 30; i++) {
    const [a, b] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (off(a) < off(b)) hi = b;
    else lo = a;
  }
  return { tau: (lo + hi) / 2, off: off((lo + hi) / 2) };
}
/**
 * The ship can be dragged along its way, and a press on the way brings it there. This gives the time aboard for a point of the picture, or null where there is no ship to take hold of.
 * Two of its frames change with the time, and its line with them, and so does every picture that goes along with the ship, on a scale of its own or larger: there the hand goes up for later, and
 * the whole trip is as long as the picture is high.
 */
export function onShip(p, state) {
  const { frame: { tau, t, x, total }, params } = state;
  const { at, low, warp, zoom } = layout(state);
  const [sx, sy] = at([t, x]);
  const off = Math.hypot(p.x - sx, p.y - sy);
  const star = at([total.turn, params.distance]);
  const held = off < (p.touch ? 34 : 20) && !(rideOf(params) <= 0 && Math.hypot(p.x - star[0], p.y - star[1]) < off);
  if ((rideOf(params) > 0 && ["rest", "seen"].includes(params.chart)) || warp || zoom > 1) return held ? ({ y }) => Math.min(Math.max(tau + ((p.y - y) / low) * (total.ship / zoom), 0), total.ship) : null;
  if (!held && (nearStar(p, state) || nearest(state, at, p).off > (p.touch ? 14 : 8))) return null;
  return (q) => nearest(state, at, q).tau;
}

/** The star can be dragged in home's frame only: in the ship's it stands where the ship does at the turn, wherever it is. */
function nearStar({ x, y, touch }, state) {
  const { frame: { total }, params } = state;
  if (rideOf(params) > 0) return false;
  const [sx, sy] = layout(state).at([total.turn, params.distance]);
  return Math.hypot(x - sx, y - sy) < (touch ? 34 : 22);
}

function draw(c, state) {
  const { frame, params, theme, w, h, keep } = state;
  const { at, small, clocks, low, pick, warp, zoom } = layout(state);
  const own = Boolean(warp) || zoom > 1; // the picture goes along with the ship, and there is more of it than shows
  const { x, t, seen, D, V, fromHome, fromShip, total, tau, pieces: mine } = frame;
  const { chart, distance } = params;
  const ride = rideOf(params);
  const T = total.home;
  const hands = state.hands && ride <= 0;
  const shown = SHOW[params.show];
  const byEcho = chart === "radar";
  const now = byEcho ? frame.radar.now : frame.now;
  const way = (a, b) => along(a, b, at).map(at);
  const ship = at([t, x]);
  const edges = [0, clocks - (small ? 30 : 70)]; // clear of the clocks' names
  /** The way between two events, all of it or what has happened by the now of the frame that is drawn. */
  const trace = ([a, b], style, width, { dash = [], all = true } = {}) => {
    const events = along(a, b, at);
    const points = events.map(at);
    for (const it of parts(events, all ? points : until(points, ship[1]))) polyline(c, it.points, style, it.gap ? 1 : width, it.gap ? [1, 5] : dash);
  };
  c.font = `12px ${SANS}`;
  const inView = ([px, py]) => !own || (px > 4 && px < edges[1] && py > 4 && py < low);
  const marks = homeMarks(c, state, at, shift(D, theme)).filter((m) => inView([m.x + 13, m.y]));
  const free = (x0, x1, y) => !marks.some((m) => x1 > m.x - m.wide - 4 && x0 < m.x + 4 && Math.abs(y - m.y) < 13);
  const year = (it) => {
    if (!it) return;
    c.fillStyle = theme.soft;
    const words = it.from === it.to ? String(it.from) : `${it.from} to ${it.to}`;
    const wide = c.measureText(words).width;
    if (!inView([it.x, it.y])) return;
    const [x1, y1] = [Math.max(it.x + 9 * it.nx + (wide / 2) * (1 + it.nx), wide + 3), it.y + 13 * it.ny];
    if (free(x1 - wide, x1, y1)) c.fillText(words, x1, y1);
  };
  c.save();
  c.beginPath();
  c.rect(0, 0, own ? edges[1] + 4 : clocks - 30, low);
  c.clip();
  if (warp && !state.was) beyond(c, state, at, warp, trace);

  if (chart === "nows" && ride > 0 && !state.was) sweeps(c, { ...state, params: { ...params, ride } }, at, way, edges, free, warp);

  // Home's calendar and the ship's, each on the side away from the other. The marks are drawn on the lines, further down.
  const calendars = [
    ticks((n) => at([n, 0]), T, calendar(T, zoom > 1 ? at.scale : 0), -1),
    ticks((n) => { const it = stateAt(mine, n); return at([it.t, it.x]); }, total.ship, calendar(total.ship, zoom > 1 ? at.unit : 0), 1),
  ];
  c.textBaseline = "middle";
  c.textAlign = "right";
  let row = null; // years that the frame puts at one time get one name
  const every = calendar(T, zoom > 1 ? at.scale : 0);
  for (const { n, p: [px, py], out: [nx, ny], minor } of calendars[0]) {
    if (minor) continue;
    const named = Boolean(warp) || every < 1 || n % (every * (at.scale * every < 14 ? 5 : 1)) === 0;
    if (row && Math.abs(py - row.y) < 3) Object.assign(row, { x: Math.min(row.x, px), to: n });
    else if (named && (!row || Math.abs(py - row.y) >= 12 || Math.abs(px - row.x) >= 24)) {
      year(row);
      row = { x: px, y: py, ...(n > 0 ? { nx, ny } : { nx: -1, ny: 0 }), from: n, to: n }; // the first stays clear of home's name
    }
  }
  year(row);

  // The light of home's birthdays or the ship's.
  const light = (from, to, arrived, f) => trace([from, to], arrived ? shift(f.D, theme) : theme.rule, arrived ? 1.6 : 1, { all: arrived, dash: f.at !== undefined && params.flashes === "both" ? [7, 4] : [] }); // the ship's are dashed where there are both
  if (["home", "both"].includes(params.flashes)) for (const f of fromHome) light([f.n, 0], [f.t, f.X[0]], f.tau <= tau, f);
  if (["ship", "both"].includes(params.flashes)) {
    for (const f of fromShip) {
      if (f.n > tau) break;
      light([f.t, f.X[0]], [f.at, 0], at([f.at, 0])[1] >= ship[1] - 1e-6, f);
    }
  }

  // Home and the ship: the way that lies ahead is thin.
  const home = [[0, 0], [T, 0]];
  trace(home, theme.line, 2);
  trace(home, theme.soft, 3, { all: false });
  const went = (a, b) => curve((s) => { const it = stateAt(mine, s); return [it.t, it.x]; }, [a, ...new Set(states(mine).map((s) => s.tau).filter((s) => s > a + 1e-9 && s < b - 1e-9)), b], at).map(at);
  polyline(c, went(0, total.ship), theme.line, 2);
  if (tau > 0) polyline(c, went(0, tau), theme.strong, 3);

  for (const { p, out: [nx, ny], minor } of calendars.flat()) {
    const [inner, outer] = minor ? [0, 4] : [4, 7];
    polyline(c, [[p[0] - inner * nx, p[1] - inner * ny], [p[0] + outer * nx, p[1] + outer * ny]], theme.soft, minor ? 1 : 1.5);
  }

  const rings = thorns(c, theme, mine, at, { clear: [ship, at([total.turn, distance]), ...calendars[1].filter(({ minor }) => !minor).map(({ p }) => [...p, 7])], shown: params.thorns === "on" });

  // The star can be taken hold of.
  trace([[0, distance], [T, distance]], theme.line, 1, { dash: [2, 5] });
  if (!own) c.restore();
  const s = at([total.turn, distance]);
  if (hands) disc(c, ...s, keep.grip?.star || keep.over === "star" ? 15 : 11, theme.sheer(0.6), keep.grip?.star || keep.over === "star" ? theme.strong : theme.rule, 1.5);
  disc(c, ...s, 5, theme.strong);
  // Its name stands clear of the line from which on the ship's nows go back.
  const turned = ride > 0.5 && !warp && chart === "nows" ? shades(mine, at, edges).find(({ side }) => side > 0)?.near[0][0] ?? Infinity : Infinity;
  const beside = s[0] + (hands ? 112 : 46) < clocks - 50; // on a narrow screen a far star has no room for its name on the right, so that goes on the left, where the two ways open
  let name = hands ? "star: drag me" : ride <= 0.5 ? "star" : small ? "turn" : "turn, at the star";
  let from = s[0] + (beside ? 18 + (zoom > 1 ? 22 : 8) * ride : -18);
  c.font = `12px ${SANS}`;
  const ends = (text) => from + c.measureText(text).width + 5;
  if (beside && ends(name) > turned) {
    if (ends("turn") <= turned) name = "turn";
    else from = Math.max(from, turned + 10);
  }
  if (inView(s)) inside(c, theme, name, from, s[1] + 4, clocks - 50, { align: beside ? "left" : "right", colour: theme.soft, size: 12 });

  // What the ship calls now, and the light by which it sees home.
  if (shown.includes("now") && x > 1e-6) {
    const line = byEcho ? echoes(mine, tau, frame.radar.away, at).map(at) : way([now, 0], [t, x]);
    polyline(c, line, theme.ink, 1.6, [7, 5]);
    disc(c, ...at([now, 0]), 4.5, theme.paper, theme.ink, 2);
  }
  if (shown.includes("seen") && x > 1e-6) {
    const line = way([seen, 0], [t, x]);
    polyline(c, line.slice(0, -1), shift(D, theme), 2.6);
    arrow(c, ...line.slice(-2), shift(D, theme), 2.6, 11);
    disc(c, ...at([seen, 0]), 4.5, shift(D, theme));
  }
  for (const { text, x: mx, y: my, colour } of marks) label(c, theme, text, mx, my + 4, { align: "right", colour, size: 12 });
  if (state.hands) disc(c, ...ship, keep.grip?.ship || keep.over === "ship" ? 15 : 11, theme.sheer(0.4), keep.grip?.ship || keep.over === "ship" ? theme.strong : theme.rule, 1.5);
  disc(c, ...ship, 6.5, theme.strong, theme.paper, 2);

  // How fast it goes and how its engine pulls, on the side of the ship away from the star, where its name is.
  const { pull } = frame;
  const paint = colours(theme);
  const box = !inView(ship) ? { top: -99, bottom: -99 } : tag(c, theme, ship, [
    { name: "speed", colour: paint.speed, along: V, size: Math.abs(V), value: Math.abs(V) < 0.005 ? "at rest" : `${Math.abs(V).toFixed(2)} c`, way: direction(V) },
    ...(params.way === "sharp" ? [] : [{ name: "engine", colour: paint.engine, along: pull, size: 0.7, value: pull ? `${Math.abs(pull).toFixed(1)} g` : "off", way: direction(pull) }]),
  ], { right: edges[1], top: 2, bottom: Math.min(at([0, 0])[1] + 2, low - 4), up: tau > frame.total.ship / 2 });
  if (!small) {
    for (const { does, at: [px, py] } of rings) {
      if (!inView([px, py]) || py > box.top - 12 && py < box.bottom + 12 || Math.abs(py - s[1]) < 18) continue;
      label(c, theme, `engine ${does}`, px + 34, py + 4, { colour: theme.soft, size: 12 });
    }
  }

  const [hx, hy] = at([0, 0]);
  // The ship's years, where nothing else has a name.
  c.font = `12px ${SANS}`;
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillStyle = theme.ink;
  let last = null;
  for (const { n, p, out, minor } of calendars[1]) {
    const [px, py] = [p[0] + 13 * out[0], p[1] + 13 * out[1]];
    if (minor || n === 0 || !inView(p) || (last && Math.hypot(px - last[0], py - last[1]) < 14)) continue;
    if (py > box.top - 7 && py < box.bottom + 7 && px > ship[0] - 10) continue;
    if ((Math.abs(py - s[1]) < 12 && px > s[0] + 2) || Math.hypot(px - ship[0], py - ship[1]) < 14) continue;
    c.fillText(String(n), px, py);
    last = [px, py];
  }
  if (own) {
    c.font = `12px ${SANS}`;
    c.fillStyle = theme.soft;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    if (inView([hx, hy + 17])) c.fillText("home", hx, hy + 17);
    if (ride <= 0 || ride >= 1) ruler(c, theme, at, warp, ride <= 0 || chart !== "nows", edges[1] - 6, low - 9);
    c.restore();
  }

  // The clocks, one above the other at the right.
  const list = [
    { value: tau, name: "aboard", colour: theme.strong },
    ...(shown.includes("now") ? [{ value: now, name: byEcho ? (small ? "home, its radar" : "home, by the ship's radar") : small ? "home, its now" : "home, by the ship's now", colour: theme.ink }] : []),
    ...(shown.includes("seen") ? [{ value: seen, name: small ? "home, as seen" : "home, as the ship sees it", colour: shift(D, theme) }] : []),
    ...(shown.length < 2 ? [{ value: t, name: small ? "home, at home" : "home, by its own clocks", colour: theme.soft }] : []),
  ];
  const room = low - (small ? 6 : 10);
  const each = room / list.length;
  const r = Math.max(12, Math.min(small ? 26 : 46, (each - (small ? 38 : 44)) / 2));
  list.forEach((one, i) => dial(c, theme, [clocks, each * i + r + (small ? 10 : 18), r], { ...one, text: one.value.toFixed(1), round: 12 }));

  c.font = `12px ${SANS}`;
  c.fillStyle = theme.soft;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  if (!own) c.fillText("home", hx, hy + 17);
  c.textAlign = "left";
  if (!own && !small && ride <= 0) c.fillText("light goes at 45°", hx + 40, hy + 17);
  selector(c, state, pick, ride, NAMES);
}
/**
 * The names of the two places on home's line that the lines from the ship go to, `{ text, x, y, wide, colour }`: its now, which is that of its radar where the frame is, and what it sees. They end
 * at `x`, left of the line, where no line goes, and keep off each other. Where home's line comes too near the edge at any time of the trip they are short.
 */
export function homeMarks(c, { frame: { x, now, seen, radar, total }, params: { show, chart }, theme }, at, light) {
  if (!(x > 1e-6)) return [];
  const byEcho = chart === "radar";
  const wanted = [
    { id: "now", when: byEcho ? radar.now : now, long: byEcho ? "its now, by radar" : "its now", brief: "now", colour: theme.ink },
    { id: "seen", when: seen, long: "what it sees", brief: "seen", colour: light },
  ].filter(({ id }) => SHOW[show].includes(id));
  const least = Math.min(...Array.from({ length: 25 }, (_, i) => at([(total.home * i) / 24, 0])[0]).filter(Number.isFinite));
  const out = wanted.map(({ when, long, brief, colour }) => {
    const [mx, my] = at([when, 0]);
    const [[px, py], [qx, qy]] = [-0.01, 0.01].map((d) => at([Math.min(Math.max(when + d, 0), total.home), 0]));
    const lean = (px - qx) / Math.max(Math.hypot(px - qx, py - qy), 1e-6); // how far home's line lies on its side there, and which way: the name goes below it or above
    const text = least - 13 - c.measureText(long).width > 6 ? long : brief;
    return { text, x: mx - 13, y: my + 10 * (Number.isFinite(lean) ? lean : 0), wide: c.measureText(text).width, colour };
  });
  if (out.length === 2 && out[1].y - out[0].y < 16) { // the now is the later of the two, and so the higher
    const floor = at([0, 0])[1];
    out[1].y = Math.min((out[0].y + out[1].y) / 2 + 8, floor);
    out[0].y = out[1].y - 16;
  }
  return out;
}
/** The ship's radar now from home to the ship: the events that lie evenly between a ping and its echo round the time `tau`. */
function echoes(list, tau, away, at) {
  const bends = states(list).map((it) => Math.abs(it.tau - tau)).filter((d) => d > 0 && d < away);
  return curve((d) => byRadar(list, tau, -d), [away, ...bends.sort((a, b) => b - a), 0], at);
}
/** What the ship's nows sweep over in the turn at home, and every place where they go back over events that they have been at, which has an edge at the ship's end and none further out. */
function sweeps(c, state, at, way, edges, free, warp) {
  const { frame: { pieces: list, swing: { ends: [a, b], home } }, params: { ride }, theme, w } = state;
  const shows = (px, py) => px > 4 && px < edges[1] - 4 && py > 12 && py < layout(state).low - 6;
  c.globalAlpha = Math.min(1, 4 * ride);
  const fill = (points, style) => {
    c.beginPath();
    points.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...p));
    c.closePath();
    c.fillStyle = style;
    c.fill();
    polyline(c, [...points, points[0]], style, 1);
  };
  const turning = states(list).filter((s) => s.tau >= a.tau && s.tau <= b.tau && s.phi <= a.phi + 1e-9 && s.phi >= b.phi - 1e-9);
  fill([...way([home[0], 0], [home[1], 0]), ...way([home[1], 0], [b.t, b.x]), ...turning.map((s) => at([s.t, s.x])).reverse(), ...way([a.t, a.x], [home[0], 0])], theme.veil(0.1));
  const back = warp ? [] : shades(list, at, edges);
  if (warp) for (const points of folded(list, at)) fill(points, theme.veil(0.13));
  for (const { near, far } of back) {
    const from = near.reduce((sum, [x]) => sum + x, 0) / near.length;
    const fade = c.createLinearGradient(from, 0, far[0][0], 0);
    fade.addColorStop(0, theme.veil(0.2));
    fade.addColorStop(1, theme.veil(0));
    fill([...near, ...far.slice().reverse()], fade);
  }
  c.globalAlpha = 1;
  if (ride < 0.9 || w < 560) return;
  const [hx] = at([home[0], 0]);
  const [sx, sy] = at([a.t, a.x]);
  if (!warp && sx - hx > 70 && shows((hx + sx) / 2, sy + 19)) label(c, theme, `${(home[1] - home[0]).toFixed(1)} years of home`, (hx + sx) / 2, sy + 19, { align: "center", colour: theme.ink, size: 12 });
  for (const { side, near, far } of back) {
    const [x, low, high] = [near[0][0], near[0][1], near.at(-1)[1]];
    if (Math.abs(far[0][0] - x) < 130) continue;
    const thin = low - high < (side > 0 ? 70 : 24); // the star's name is half way up on the right
    if (thin && side < 0) continue;
    const y = thin ? high - 14 : side > 0 ? high + 20 : (low + high) / 2 + 4;
    if (!shows(x + 10 * side, y) || (side < 0 && !free(x - 10 - c.measureText("here its nows go back").width, x - 10, y - 4))) continue;
    label(c, theme, "here its nows go back", x + 10 * side, y, { align: side > 0 ? "left" : "right", colour: theme.ink, size: 12 });
  }
}
/** The same on a scale of its own, where a now is no straight line: the outline of each place, out to where it ends in the picture or for good. */
export function folded(list, at) {
  const away = [0, ...Array.from({ length: 40 }, (_, i) => 0.02 * 1.6 ** i)];
  return folds(list).map(({ side, cross, states: all }) => {
    const spot = (s, d) => at.spot([s.t + side * d * Math.sinh(s.phi), s.x + side * d * Math.cosh(s.phi)], [s.tau, side * d]);
    const [first, last] = [all[0], all.at(-1)];
    const between = (a, b) => [0, 0.25, 0.5, 0.75].map((f) => ({ ...a, tau: a.tau + f * (b.tau - a.tau) }));
    const edge = all.length < 400 ? all.slice(1).flatMap((s, i) => between(all[i], s)) : all;
    const along = (s) => curve((d) => d, away.map((d) => cross + d), (d) => spot(s, d)).map((d) => spot(s, d));
    return [...edge.map((s) => spot(s, cross)), ...along(last), ...along(first).reverse()].filter((p) => p.every(Number.isFinite));
  });
}
/** The marks of a calendar on a line, `place(n)` for the time n up to `long`: `{ n, p, out, minor }` with the way out from the line, to the left for `side` −1 and to the right for 1. Between two of them there are smaller ones, as many as there is room for. */
export function ticks(place, long, step, side) {
  const list = [];
  const mark = (n, minor) => {
    const p = place(n);
    let [a, b] = [place(Math.max(n - 0.01, 0)), place(Math.min(n + 0.01, long))];
    // Where the line is torn or bent at the mark, or ends there, go by the side that the mark is on.
    const [before, after] = [Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
    if (after > 1e-6 && (before <= 1e-6 || before > 1.5 * after)) a = p;
    else if (before > 1e-6 && (after <= 1e-6 || after > 1.5 * before)) b = p;
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const on = a[1] >= b[1] ? side : -side; // also where the line runs down the page
    const out = far > 1e-6 ? [(on * (a[1] - b[1])) / far, (on * (b[0] - a[0])) / far] : [side, 0];
    list.push({ n, p, out, minor });
  };
  for (let i = 0; i * step <= long + 1e-9; i++) {
    const n = rounded(i * step);
    mark(n, false);
    const [p, q] = [place(n), place(Math.min(n + step, long))];
    const room = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const parts = room >= 70 ? 4 : room >= 26 ? 2 : 1;
    for (let k = 1; k < parts; k++) if (n + (k * step) / parts < long) mark(n + (k * step) / parts, true);
  }
  return list.filter(({ p }) => p.every(Number.isFinite));
}
/** The years, or the parts of one, that have a mark on a line of `long` years: from a large number of them to a small one, and finer where a year is `scale` points long in an enlarged picture. */
const calendar = (long, scale) => [0.05, 0.1, 0.2, 0.5].find((step) => scale * step >= 45) ?? (long > 60 ? 10 : long > 24 ? 5 : 1);
const rounded = (n) => Math.round(n * 100) / 100;
/** What lies before and after the trip, which a scale of its own has room for, and the edge of everything where that scale has one. */
function beyond(c, { theme, frame: { total: { home: T } }, params: { distance } }, at, warp, trace) {
  for (const [place, dash] of [[0, []], [distance, [2, 5]]]) for (const ends of [[-FAR, 0], [T, T + FAR]]) trace(ends.map((when) => [when, place]), theme.line, 1, { dash });
  const [x0, y0] = at.middle;
  const [up, out] = warp.ends.map((end) => end * at.unit);
  if (warp.diamond) polyline(c, [[x0, y0 - up], [x0 + out, y0], [x0, y0 + up], [x0 - out, y0], [x0, y0 - up]], theme.rule, 1);
}
/** A rule for an enlarged picture, or a word on what a scale does to light. */
function ruler(c, theme, at, warp, even, x, y) {
  c.textAlign = "right";
  c.fillStyle = theme.soft;
  if (warp) return void (even && c.fillText(warp.light ? "light goes at 45°" : "light bends on this scale", x, y));
  const long = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20].findLast((it) => it * at.unit <= 110) ?? 0.01;
  const [from, to] = [x - long * at.unit, x];
  polyline(c, [[from, y - 5], [from, y], [to, y], [to, y - 5]], theme.soft, 1.5);
  c.fillText(`${long} light-year${long === 1 ? "" : "s"}`, x, y - 9);
}
/** The places in the picture where the ship's nows go back, `{ side, near, far }` for each pull: the line in which they cross, from below upwards, and the edge of the picture, `edges` being the two. */
export function shades(list, at, [left, right]) {
  return folds(list).flatMap(({ side, cross, states: along }) => {
    const ends = along.map((s) => {
      const spot = (d) => at.spot([s.t + d * Math.sinh(s.phi), s.x + d * Math.cosh(s.phi)], [s.tau, d]);
      const [p, q] = [spot(side * cross), spot(side * (cross + 1))];
      const more = ((side > 0 ? right : left) - p[0]) / (q[0] - p[0]);
      return [p, [p[0] + more * (q[0] - p[0]), p[1] + more * (q[1] - p[1])], more];
    });
    return ends.some(([, , more]) => !(more > 0)) ? [] : [{ side, near: ends.map(([p]) => p), far: ends.map(([, q]) => q) }];
  });
}
