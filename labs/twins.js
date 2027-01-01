// The twin paradox, with the ship's "now" and what the ship sees drawn at once. SRKit's worldlines give every number: the ship's and home's
// clocks, the light between them, and the slope of the ship's line of simultaneity.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline, signed } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, dial, inside, years } from "./parts/draw.js";
import { pitch, shift } from "./kit/shift.js";
import { YEARS } from "./parts/units.js";
import SR from "./srkit.js";

const O = [0, 0, 0];
const FAR = 1e4; // years that home was there before, and will be after
const SHOW = { both: ["now", "seen"], now: ["now"], seen: ["seen"], none: [] };
const [LEAST, MOST] = [0.1, 0.95];

/** The Doppler factor of light between home and a ship at rapidity `phi` away from it. It is the same both ways. */
const doppler = (phi) => SR.optics.aberrate([phi, 0, 0], [-1, 0, 0]).D;
/** The ship at a time of its own, with its rapidity along x, away from home: below 0 on the way back. */
const aboard = (ship, tau) => {
  const { t, X, V, phi } = ship.atTau(tau);
  return { t, X, V: V[0], phi: V[0] < 0 ? -Math.abs(phi) : Math.abs(phi) };
};
/** The whole trip: its two worldlines, how long it takes on each clock, and when the birthday flashes of each arrive at the other. */
export function trip({ way, distance: d, speed, pull }) {
  const cap = Math.atanh(speed);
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
  const path = Array.from({ length: 121 }, (_, i) => {
    const t = (T * i) / 120;
    return [ship.at(t).X[0], t];
  });
  if (way === "sharp") path.splice(61, 0, [d, turn]);
  return { ship, home, T, tau, turn, fromHome, fromShip, path, peak: ship.vmax() };
}
/** What there is at one moment of the ship's own time. */
export function moment({ ship, home, T }, tau) {
  const { t, X, V, phi } = aboard(ship, tau);
  // A step along the ship's own line of "now", taken to home's axes, gives the slope of that line there.
  const step = SR.optics.boost([-phi, 0, 0], 0, [1, 0, 0]);
  const now = t - X[0] * (step.t / step.X[0]);
  const seen = Math.min(home.send(t, X), t);
  return {
    t, x: X[0], phi, V, gamma: Math.cosh(phi), now, seen, slope: step.t / step.X[0],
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
    const { T, tau, turn, fromHome, fromShip, path, peak } = this.trip;
    return { ...moment(this.trip, this.t), tau: this.t, total: { home: T, ship: tau, turn, peak }, fromHome, fromShip, path };
  }
}

/** Where things stand in the picture: home's clock goes up and distance goes right, on one scale, so that light goes at 45 degrees. */
function layout({ frame: { total: { home: T }, path }, w, h, room, params }) {
  const small = w < 560;
  const [top, bottom] = [small ? 22 : 30, h - room - (small ? 26 : 34)];
  const most = Math.max(params.distance, 1);
  const side = small ? 92 : Math.min(190, w * 0.22);
  const left = small ? 40 : Math.max(60, w * 0.08);
  const scale = Math.min((bottom - top) / (T * 1.02), (w - left - side - 40) / most);
  const width = scale * most;
  const x0 = small ? left : Math.max(left, (w - side * 1.35 - width) / 2);
  const clocks = small ? w - side / 2 - 2 : Math.min(x0 + width + side * 0.95, w - side / 2 - 12);
  return { small, scale, clocks, side, at: (x, t) => [x0 + scale * x, bottom - scale * t], from: (px, py) => [(px - x0) / scale, (bottom - py) / scale] };
}

export default define({
  name: "twins",
  title: "Twin paradox",
  line: "The traveller comes home younger. Drag the star and see where the years went.",
  backends: ["js"],
  params: {
    way: choice("The ship turns", [["sharp", "At once"], ["burn", "With its engine"]], "sharp"),
    distance: range("Distance of the star", [1, 12, 0.1], 4, { of: "length", text: (v) => `${v.toFixed(1)} light-years` }),
    speed: range((p) => (p.way === "sharp" ? "Speed" : "Speed at which it stops the engine"), [LEAST, MOST, 0.01], 0.8, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    pull: range("Pull of the engine", [0.5, 6, 0.1], 2, { of: "pull", text: (v) => `${v.toFixed(1)} g`, when: (p) => p.way === "burn" }),
    show: choice("Lines from home to the ship", [["both", "Both lines"], ["now", "The ship's now"], ["seen", "What it sees"], ["none", "Neither"]], "both", { look: true }),
    flashes: choice("A flash every birthday, from", [["home", "Home"], ["ship", "The ship"], ["none", "Nobody"]], "home", { look: true }),
  },
  presets: {
    "The textbook trip": { way: "sharp", distance: 4, speed: 0.8 },
    "Proxima at one $g$": { way: "burn", distance: 4.2, speed: 0.95, pull: 1 },
    "At a tenth of $c$": { way: "sharp", distance: 4, speed: 0.1 },
  },
  units: YEARS,
  clock: { unit: "years aboard", real: { unit: "years aboard", of: "time", per: () => 1 }, pace: (p, run) => run.end / 11, rest: 2.5 },
  still: (p) => trip(p).tau * 0.68,
  simulate: (p) => new Trip(p),
  readings: ({ tau, t, now, seen, D, gamma, V, watched, total }) => ({ aboard: tau, home: t, now, seen, D, gamma, V, watched, total_home: total.home, total_ship: total.ship }),

  pictures: { stage: canvas(draw, {
    numbers: true,
    hint: null,
    label: "Home's time goes up and distance to the right. Home is a straight line, the ship goes out to a star and back. One line shows what the ship calls now at home, another the light by which it sees home.",
    cursor: "default",
    hand: {
      cursor: "default",
      over(p, state) {
        const near = Boolean(nearStar(p, state));
        if (near === Boolean(state.keep.near)) return false;
        state.keep.near = near;
      },
      leave(p, state) { state.keep.near = false; },
      down(p, state) {
        if (!nearStar(p, state)) return false;
        state.keep.held = layout(state);
      },
      move(p, state, view) {
        const [x, t] = state.keep.held.from(p.x, p.y);
        const distance = Math.min(Math.max(x, 1), 12);
        view.set(state.params.way === "sharp" ? { distance, speed: Math.min(Math.max(distance / Math.max(t, 1e-6), LEAST), MOST) } : { distance });
      },
      up(p, state) { state.keep.held = null; },
      cancel(p, state) { state.keep.held = null; },
    },
  }) },

  sound: {
    says: "Each tick is one of home's birthday flashes reaching the ship. Its pitch is the Doppler factor, an octave for each doubling: low and slow on the way out, high and fast on the way back.",
    hear: ({ frame, params, t }, was) => (params.flashes === "home" ? frame.fromHome.filter((f) => f.tau > was.t && f.tau <= t).map((f) => ({ body: "tone", pitch: pitch(f.D), seconds: 0.35, loud: 0.2, t: f.tau })) : []),
  },
  words: [
    STORY,
    "There are two ways to ask how old home is while the ship is away. One is what the ship calls now, which follows from how fast it goes. The other is what it sees, by light that left home earlier. They disagree all the way and agree at the end.",
    "The trip is not the same for both twins. Only the ship turns round, and a straight line between two events is the longest way through time.",
  ],
  tell: ({ tau, t, x, now, seen, D, gamma, V, total }, { way, distance }, say) => {
    const long = (it, n = 2) => say(it, "time", years(it, n));
    const back = V < -1e-9;
    const done = tau >= total.ship - 1e-9;
    const jump = 2 * total.peak * distance; // v x on either side of the turn
    const got = Math.max(0, Math.floor(seen + 1e-9));
    return {
      story: done
        ? `Together again. ${long(total.ship)} went by aboard and ${long(total.home)} at home. Both counts are right, and everybody can see them side by side.`
        : way === "sharp" && Math.abs(tau - total.ship / 2) < total.ship * 0.035
          ? `The turn. The ship's now at home leaps by ${long(jump, 1)}, because its now tilts the other way. What it sees of home does not leap at all.`
          : back
            ? `On the way back the ship meets home's light head-on, so it sees home's clock run ${D.toFixed(2)} times as fast as its own.`
            : D < 1 - 1e-6
              ? `On the way out home's light has to catch up, so the ship sees home's clock run at ${D.toFixed(2)} of its own. By its own now that clock runs slow too, at ${(1 / gamma).toFixed(2)}.`
              : "The ship is at rest beside the star, or about to leave.",
      figure: [long(tau), `aboard, ${long(t)} at home by home's clocks`],
      rows: [
        ["Home, by the ship's now", long(now)],
        ["Home, as the ship sees it", long(seen)],
        ["Home's clock is seen to run", `${D.toFixed(2)}×`],
        ["Home's birthdays seen so far", String(got)],
        ["Distance, as home has it", say(x, "length", `${signed(x, 2)} light-years`)],
        ["Whole trip", `${long(total.ship)} aboard, ${long(total.home)} at home`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit builds the trip as a worldline and gives its proper time, the light between ship and home as the crossing of a light cone with a worldline, and the ship's line of now from a boost. Nothing is stepped, so any time can be gone to at once."],
    ["Where the years are", "Turning at once at speed $v$ and distance $x$, the ship's now at home moves on by $2vx/c^2$. With an engine the same years go by during the burn, in no jump. Neither is something that happens at home: it is the ship that changes what it calls now."],
    ["What is left out", "A turn at once would need no time and no end of force. It is the limit of a hard burn, and the clocks go to the same values. The star and home are at rest with each other, and nothing here has gravity."],
  ],
});

function star(state) {
  const { frame: { total }, params } = state;
  return layout(state).at(params.distance, total.turn);
}
function nearStar({ x, y, touch }, state) {
  const [sx, sy] = star(state);
  return Math.hypot(x - sx, y - sy) < (touch ? 34 : 22);
}

function draw(c, state) {
  const { frame, params, theme, w, h, keep, hands } = state;
  const { at, scale, small, clocks } = layout(state);
  const { x, t, now, seen, D, V, fromHome, fromShip, path, total, tau } = frame;
  const T = total.home;
  const shown = SHOW[params.show];
  c.font = `12px ${SANS}`;

  // Home's calendar, and the light of its birthdays or the ship's.
  const every = T > 60 ? 10 : T > 24 ? 5 : 1;
  c.textBaseline = "middle";
  c.textAlign = "right";
  for (let n = 0; n <= T + 1e-9; n += every) {
    const [px, py] = at(0, n);
    polyline(c, [[px - 5, py], [px, py]], theme.rule, 1);
    if (n % (every * (scale * every < 14 ? 5 : 1)) === 0) {
      c.fillStyle = theme.soft;
      c.fillText(String(n), px - 9, py);
    }
  }
  if (params.flashes === "home") {
    for (const f of fromHome) {
      if (f.n > t) break;
      const arrived = f.tau <= tau;
      const here = arrived ? f.t : t; // how far this flash has come by now, as home has it
      const colour = arrived ? shift(f.D, theme) : theme.rule;
      polyline(c, [at(0, f.n), at(here - f.n, here)], colour, arrived ? 1.6 : 1);
    }
  } else if (params.flashes === "ship") {
    for (const f of fromShip) {
      if (f.t > t) break;
      const here = Math.min(f.at, t);
      const arrived = f.at <= t;
      polyline(c, [at(f.X[0], f.t), at(Math.max(f.X[0] - (here - f.t), 0), here)], arrived ? shift(f.D, theme) : theme.rule, arrived ? 1.6 : 1);
    }
  }

  // Home and the ship: the way that lies ahead is thin.
  polyline(c, [at(0, 0), at(0, T)], theme.line, 2);
  polyline(c, [at(0, 0), at(0, t)], theme.soft, 3);
  polyline(c, path.map((p) => at(...p)), theme.line, 2);
  polyline(c, [...path.filter((p) => p[1] < t), [x, t]].map((p) => at(...p)), theme.strong, 3);

  // The star can be taken hold of.
  const s = at(params.distance, total.turn);
  polyline(c, [at(params.distance, 0), at(params.distance, T)], theme.line, 1, [2, 5]);
  if (hands) disc(c, ...s, keep.held || keep.near ? 15 : 11, theme.sheer(0.6), keep.held || keep.near ? theme.strong : theme.rule, 1.5);
  disc(c, ...s, 5, theme.strong);
  const beside = s[0] + (hands ? 100 : 46) < clocks - 50; // on a narrow screen a far star has no room for its name on the right, so that goes on the left, where the two ways open
  if (beside) inside(c, theme, hands ? "star: drag me" : "star", s[0] + 18, s[1] + 4, clocks - 50, { colour: theme.soft, size: 12 });
  else inside(c, theme, hands ? "star: drag me" : "star", s[0] - 18, s[1] + 4, clocks - 50, { align: "right", colour: theme.soft, size: 12 });

  // What the ship calls now, and the light by which it sees home.
  const ship = at(x, t);
  if (shown.includes("now") && x > 1e-6) {
    polyline(c, [at(0, now), ship], theme.ink, 1.6, [7, 5]);
    disc(c, ...at(0, now), 4.5, theme.paper, theme.ink, 2);
  }
  if (shown.includes("seen") && x > 1e-6) {
    arrow(c, at(0, seen), ship, shift(D, theme), 2.6, 11);
    disc(c, ...at(0, seen), 4.5, shift(D, theme));
  }
  disc(c, ...ship, 6.5, theme.strong, theme.paper, 2);

  // The clocks, one above the other at the right.
  const list = [
    { value: tau, name: "aboard", colour: theme.strong },
    ...(shown.includes("now") ? [{ value: now, name: small ? "home, its now" : "home, by the ship's now", colour: theme.ink }] : []),
    ...(shown.includes("seen") ? [{ value: seen, name: small ? "home, as seen" : "home, as the ship sees it", colour: shift(D, theme) }] : []),
    ...(shown.length < 2 ? [{ value: t, name: small ? "home, at home" : "home, by its own clocks", colour: theme.soft }] : []),
  ];
  const room = h - state.room - (small ? 10 : 20);
  const each = room / list.length;
  const r = Math.max(12, Math.min(small ? 26 : 46, (each - (small ? 38 : 44)) / 2));
  list.forEach((one, i) => dial(c, theme, [clocks, each * i + r + (small ? 10 : 18), r], { ...one, text: one.value.toFixed(1), round: 12 }));

  c.font = `12px ${SANS}`;
  c.fillStyle = theme.soft;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const [hx, hy] = at(0, 0);
  c.fillText("home", hx, hy + 17);
  c.textAlign = "left";
  if (!small) c.fillText(`light goes at 45°, ${V < 0 ? "back" : "out"} at ${Math.abs(V).toFixed(2)} c`, hx + 40, hy + 17);
}
