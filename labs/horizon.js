// A ship that pulls on for ever leaves some of home's light behind for good: it has a horizon behind it, without any gravity. Let it stop its
// engine, and the light comes. SRKit's light cones decide what gets there.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, dial, inside, label } from "./parts/draw.js";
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
  return { ship, a, off, edge: 1 / a, flashes, every, reach, last: ship.tOfTau(reach) };
}
/** What there is when the ship's clock reads `tau`. */
export function moment({ ship }, tau) {
  const { t, X, V } = ship.atTau(tau);
  const seen = ship.length && X[0] > 0 ? t - X[0] : t;
  return { t, x: X[0], V: V[0], seen, D: SR.optics.aberrate([Math.atanh(V[0]), 0, 0], [-1, 0, 0]).D, watched: t > 0 ? ship.tau(ship.send(t, O)) : 0 };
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
    const { ship, edge, flashes, off, every, last, reach } = this.it;
    this.path ??= Array.from({ length: 81 }, (_, i) => {
      const { t, X } = ship.atTau((reach * i) / 80);
      return [X[0], t];
    });
    return { tau: this.t, ...moment(this.it, this.t), edge, flashes, off: off === Infinity ? null : off, reach, every, last, path: this.path };
  }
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
  },
  presets: {
    "For ever at one $g$": { engine: "on", pull: 1 },
    "Engine off after 1.8 years": { engine: "off", stop: 1.8, pull: 1 },
    "At three $g$": { engine: "on", pull: 3 },
  },
  units: YEARS,
  clock: { unit: "years aboard", real: { unit: "years aboard", of: "time", per: () => 1 }, pace: (p, run) => run.end / 12, rest: 2, step: 0.1 },
  still: (p) => (2.35 / (p.pull * SR.units.G_PER_YEAR)),
  simulate: (p) => new Flight(p),
  readings: ({ tau, t, x, V, seen, D, watched, edge }) => ({ aboard: tau, home: t, x, V, seen, D, watched, edge }),

  pictures: { stage: canvas(draw, {
    numbers: true,
    label: "Home's time goes up and distance to the right. A ship speeds away on a curve that draws near a slanting line and never crosses it. Home's flashes from below that line reach the ship, later and redder each time. Those from above it run after the ship and never get there.",
  }) },
  sound: {
    says: "A note for each of home's flashes that reaches the ship. They come more slowly and lower each time, and there is a last one.",
    hear: ({ frame, t }, was) => frame.flashes.filter((f) => f.tau !== null && f.tau > was.t && f.tau <= t).map((f) => ({ body: "tone", pitch: pitch(f.D), seconds: 0.35, loud: 0.25, t: f.tau })),
  },
  words: [
    STORY,
    "Light is always faster than the ship, and yet it needn't catch it. The ship has a head start, and gains speed so that the gap closes by less and less. With a pull of $g$ the head start that is enough is $c^2/g$, a bit under a light-year at one $g$.",
    "It works one way only. Home goes on seeing the ship for as long as it likes, though redder all the time. And the horizon is there only for as long as the engine is to run.",
  ],
  tell: ({ tau, t, seen, D, V, edge, off, reach, watched, flashes }, params, say) => {
    const time = (it, n, own = " years") => say(it, "time", `${it.toFixed(n)}${own}`);
    const got = flashes.filter((f) => f.tau !== null && f.tau <= tau).length;
    const never = flashes.filter((f) => f.tau === null && f.sent <= t).length;
    return {
      story: off !== null && tau >= off
        ? "The engine is off, and there is no horizon any more. Every flash that home has ever sent will get here."
        : off !== null && off > reach
          ? `The engine goes off at ${time(off, 1)} aboard, later than this picture goes. Light that home sends after ${time(edge, 2)} can't get to the ship before that.`
          : seen <= 0.9 * edge
            ? `Home's flashes come in more and more slowly, and ${D.toFixed(2)} times as high as they were sent.`
            : `The ship sees home at ${time(seen, 3)} after the start${off === null
              ? ` and will never see it at ${time(edge, 2, "")}. Home's clock seems to stop there.`
              : `. If it never turned its engine off, it would never see it at ${time(edge, 2, "")}.`}`,
      figure: [time(seen, 3), "after the start is how home looks from the ship"],
      rows: [
        [off === null ? "Home will never look older than" : "Behind the ship while it pulls", off === null ? time(edge, 3) : `a horizon ${say(edge, "length", `${edge.toFixed(2)} light-years`)} back`],
        ["Aboard, and at home", `${time(tau, 2, "")} and ${time(t, 2)}`],
        ["Speed", fast(say, V, 4)],
        ["Flashes that have come", String(got)],
        ["Sent, and never to come", String(never)],
        ["The ship, as home sees it", `${time(watched, 2)} on`],
      ],
    };
  },
  notes: [
    ["What is computed", "The ship is an SRKit worldline of constant pull, and coasting if the engine is turned off. Whether and when a flash gets to it is where the flash's light cone meets that line. SRKit says never for the ones past the horizon, and that is what is drawn."],
    ["No gravity in it", "There is nothing at the horizon, and home notices nothing as the ship's horizon goes by. It is a matter of what the ship is going to do. The horizon of a black hole looks much the same to somebody who hovers just outside it, and there it is a matter of the place."],
    ["What is left out", "No engine could do this. One $g$ for three years aboard needs about 21 times the ship's mass in fuel, even with light for exhaust."],
  ],
});

function layout({ frame: { last, path }, w, h, room }) {
  const small = w < 560;
  const [top, bottom] = [small ? 18 : 26, h - room - (small ? 26 : 34)];
  const side = small ? 92 : Math.min(190, w * 0.22);
  const left = small ? 34 : Math.max(54, w * 0.07);
  const far = path.at(-1)[0];
  const scale = Math.min((bottom - top) / last, (w - left - side - 16) / far);
  return { small, top, bottom, side, scale, clocks: w - side / 2 - 8, at: ([x, t]) => [left + scale * x, bottom - scale * t] };
}
function draw(c, state) {
  const { frame, params, theme, w, h } = state;
  const { small, side, clocks, at, scale } = layout(state);
  const { t, x, tau, seen, D, edge, flashes, path, last, off } = frame;
  c.font = `12px ${SANS}`;

  // Home's flashes: on their way, come, and never to come.
  for (const f of flashes) {
    if (f.sent > t) break;
    const come = f.t !== null && f.t <= t;
    const here = come ? f.t : t;
    const lost = f.t === null;
    polyline(c, [at([0, f.sent]), at([here - f.sent, here])], come ? shift(f.D, theme) : lost ? theme.soft : theme.rule, come ? 2 : 1.3, lost ? [2, 4] : []);
    if (!come) disc(c, ...at([here - f.sent, here]), 2.6, lost ? theme.soft : theme.ink);
  }
  // The horizon: the first light that never gets there.
  if (off === null || tau < off) {
    const to = last - edge;
    polyline(c, [at([0, edge]), at([to, last])], theme.strong, 1.6, [8, 5]);
    const p = at([to * 0.42, edge + to * 0.42]);
    inside(c, theme, off === null ? "horizon" : "horizon, if it never stops", p[0] - 10, p[1] - 6, w - side, { align: "right", size: 12, colour: theme.ink });
  }
  polyline(c, [at([0, 0]), at([0, last])], theme.line, 2);
  polyline(c, [at([0, 0]), at([0, t])], theme.soft, 3);
  polyline(c, path.map(at), theme.line, 2);
  polyline(c, [...path.filter((p) => p[1] < t), [x, t]].map(at), theme.strong, 3);
  if (off !== null) {
    const i = path.findIndex((_, k) => (frameEnd(params) * k) / 80 >= off);
    if (i > 0) disc(c, ...at(path[i]), 4, theme.paper, theme.strong, 1.6);
  }
  // The light by which the ship sees home now.
  if (x > 1e-6) {
    arrow(c, at([0, seen]), at([x, t]), shift(D, theme), 2.6, 11);
    disc(c, ...at([0, seen]), 4.5, shift(D, theme));
  }
  disc(c, ...at([x, t]), 6.5, theme.strong, theme.paper, 2);
  const [hx, hy] = at([0, 0]);
  label(c, theme, "home", hx - 14, hy + 18, { size: 12, colour: theme.soft });
  if (!small) label(c, theme, "one year up is one light-year across, so light goes at 45°", hx + 40, hy + 18, { size: 12, colour: theme.soft });
  const step = scale > 26 ? 1 : scale > 12 ? 2 : 5;
  for (let n = step; n <= last; n += step) polyline(c, [at([0, n]), [hx - 6, at([0, n])[1]]], theme.rule, 1);

  const list = [{ value: tau, name: "aboard", colour: theme.strong }, { value: seen, name: small ? "home, as seen" : "home, as the ship sees it", colour: shift(D, theme) }, { value: t, name: small ? "home, at home" : "home, by its own clocks", colour: theme.soft }];
  const each = (h - state.room - (small ? 10 : 20)) / list.length;
  const r = Math.max(12, Math.min(small ? 26 : 46, (each - (small ? 38 : 44)) / 2));
  list.forEach((one, i) => dial(c, theme, [clocks, each * i + r + (small ? 10 : 18), r], { ...one, text: one.value.toFixed(i === 1 ? 3 : 2), round: 1 }));
}
const frameEnd = ({ pull }) => 3.2 / (pull * SR.units.G_PER_YEAR);
