// A cloud of gas thrown out nearly towards us seems to cross the sky faster than light. SRKit's light cones give when each picture of it gets here.

import { STORY, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, inside, label } from "./parts/draw.js";
import { shift } from "./kit/shift.js";
import { YEARS as IN_YEARS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const YEARS = 10; // that the cloud is followed for
const EVERY = 1; // years between two pictures
const AWAY = 1e7; // light-years to whoever looks

/** The cloud goes at `speed`, `angle` from the way to us, which is along y. What we see of it: how it goes across, and how its clock runs. */
export function look(speed, angle) {
  const V = [speed * Math.sin(angle), speed * Math.cos(angle), 0];
  const cloud = SR.Worldline.from([SR.seg.mk.lin(0, 1e3, [0, 0, 0], V)], 0, 0);
  const us = [0, AWAY, 0];
  const { X } = cloud.at(YEARS);
  cloud.free();
  // When the last light gets to us, counted from when the first did. The way it has less to go is |us − X| − AWAY, written so that it keeps its digits.
  const last = YEARS + (X[0] ** 2 + X[1] ** 2 - 2 * X[1] * AWAY) / (Math.hypot(us[0] - X[0], us[1] - X[1]) + AWAY);
  const across = X[0] / last;
  return { V, last, across, D: SR.optics.playback([0, 0, 0], [0, -1, 0], V) };
}

class Jet {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    const share = this.it ? this.t / this.end : 0;
    this.params = params;
    this.it = look(params.speed, params.angle * DEGREE);
    this.t = share * this.end;
    return true;
  }
  /** Years by our calendar, from the first picture on, that it takes for all to come, after a drawn way of `gap`. */
  get end() { return YEARS + 6.5; }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { t, it, params: { speed, angle } } = this;
    const { V, last, across, D } = it;
    const now = Math.min(t, YEARS);
    const flashes = Array.from({ length: YEARS / EVERY + 1 }, (_, i) => ({ t: i * EVERY, X: V.map((v) => v * i * EVERY) }));
    return { t, X: V.map((v) => v * now), V, across, D, flashes, last, speed, angle };
  }
}

export default define({
  name: "jets",
  title: "Faster than light, to look at",
  tab: "Faster than light?",
  line: "This cloud crosses the sky at five times the speed of light. Nothing in it does.",
  backends: ["js"],
  params: {
    speed: range("Speed of the cloud", [0.3, 0.99, 0.01], 0.98, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    angle: range("Angle between its path and the line to us", [2, 120, 1], 12, { text: (v) => `${v}°` }),
  },
  presets: {
    "Nearly towards us": { speed: 0.98, angle: 12 },
    "Straight across": { speed: 0.98, angle: 90 },
    "The galaxy M87, about": { speed: 0.99, angle: 17 },
  },
  units: IN_YEARS,
  clock: { unit: "years", real: { unit: "years", of: "time", per: () => 1 }, pace: (p, run) => run.end / 11, rest: 2, step: 1 },
  still: 11.5,
  simulate: (p) => new Jet(p),
  readings: ({ t, across, D, last, X }) => ({ t, across, D, seen_in: last, went: X[0] }),

  pictures: { stage: canvas(draw, {
    label: "Seen from above: a cloud flies out from a galaxy, nearly in our direction, and sends out a flash every year. We are far off, downwards. The cloud keeps so close behind its own light that the flashes run down to us close together.",
  }) },
  words: [
    STORY,
    "The cloud nearly keeps up with its own light. What it sends in the tenth year has far less of the way left to go, and gets here soon after what it sent in the first. So we see ten years of flight in a few months, or a year or two.",
    "Jets from galaxies do look like this: M87's has knots that seem to go at up to six times $c$. Martin Rees worked it out in 1966, before anybody had seen one.",
  ],
  tell({ across, D, last, X, angle, t }, { speed }, say) {
    const time = (v, n) => say(v, "time", `${v.toFixed(n)} years`);
    return {
      story: t < YEARS
        ? `The cloud goes at ${fast(say, speed)}, ${angle}° off the way to us, and flashes once a year.`
        : across > 1
          ? `${time(YEARS, 0)} of flight reach us within ${time(last, 1)}. In that time we see it go ${say(X[0], "length", `${X[0].toFixed(1)} light-years`)} across, which looks like ${across.toFixed(1)} times the speed of light.`
          : `${time(YEARS, 0)} of flight reach us within ${time(last, 1)}, and it seems to cross the sky at ${fast(say, across)}.`,
      figure: [fast(say, across), "is how fast it seems to cross the sky"],
      rows: [
        ["It goes across at", fast(say, speed * Math.sin(angle * DEGREE))],
        ["A year of its flight is seen in", say(last / YEARS, "time", `${(last / YEARS).toFixed(2)} of a year`)],
        ["Most, at this speed", `${fast(say, speed / Math.sqrt(1 - speed * speed))}, at ${(Math.acos(speed) / DEGREE).toFixed(0)}°`],
        ["Pitch of its light", `${D.toFixed(2)}×`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit has the cloud as a worldline and the Doppler factor of its light. When a flash gets to somebody ten million light-years away is its time and its distance, and what counts is the difference between flashes."],
    ["The best angle", "At a speed $v$ the cloud seems fastest at an angle of $\\mathrm{arccos}(v/c)$, and then goes at $\\gamma v$. Straight towards us it doesn't seem to move at all, and it is brightest."],
    ["What is left out", "The jet on the other side goes away from us. Its light is redder and so much fainter that often it can't be seen."],
  ],
});

function draw(c, state) {
  const { frame, theme, w, h, room } = state;
  const { t, X, V, flashes, D, across } = frame;
  const small = w < 560;
  const text = small ? 11 : 12;
  const bottom = h - room - 10;
  c.font = `${text}px ${SANS}`;
  // The part near the galaxy above, to one scale, and the screen on which we see the pictures below.
  const screen = bottom - (small ? 44 : 56);
  const down = Math.max(V[1] * YEARS, 0);
  const up = Math.max(-V[1] * YEARS, 0);
  const deep = down + up + 5.5; // light-years from top to the screen, which is drawn near though we are far
  const scale = Math.min((screen - 34) / deep, (w * 0.8) / Math.max(V[0] * YEARS * 1.3, 4));
  const x0 = Math.max(w / 2 - (V[0] * YEARS * scale) / 2, 40);
  const y0 = 30 + up * scale;
  const at = ([x, y]) => [x0 + scale * x, y0 + scale * y];
  polyline(c, [at([0, 0]), at(V.map((v) => v * YEARS))], theme.line, 1.4, [3, 5]);

  // The flashes, as pieces of the rings that run out: near us they are flat, and only their way down matters.
  const seen = [];
  for (const f of flashes) {
    if (f.t > t) break;
    const [x, y] = at(f.X);
    const front = y + scale * (t - f.t);
    const got = front >= screen;
    if (got) seen.push(x);
    const r = scale * (t - f.t);
    if (!got && r > 1) {
      const half = Math.PI * 0.2;
      polyline(c, Array.from({ length: 25 }, (_, i) => {
        const a = Math.PI / 2 - half + (2 * half * i) / 24;
        return [x + r * Math.cos(a), y + r * Math.sin(a)];
      }), shift(D, theme, { alpha: Math.max(0.15, 1 - r / (scale * 16)) }), 1.6);
    }
    polyline(c, [[x, y], [x, Math.min(front, screen)]], shift(D, theme, { alpha: 0.35 }), 1);
    disc(c, x, y, 2.6, theme.soft);
    if (!got) disc(c, x, front, 3, shift(D, theme));
  }
  // The galaxy and the cloud.
  const g = at([0, 0]);
  disc(c, ...g, 9, theme.veil(0.25));
  disc(c, ...g, 5, theme.soft);
  inside(c, theme, "galaxy", g[0] - 14, g[1] + 4, w, { align: "right", size: text, colour: theme.soft });
  const p = at(X);
  disc(c, ...p, 7, theme.strong);
  if (t < YEARS) arrow(c, p, [p[0] + V[0] * 42, p[1] + V[1] * 42], theme.ink, 2, 9);

  // What we see: a picture for each flash that has got here.
  polyline(c, [[16, screen], [w - 16, screen]], theme.rule, 1.4);
  seen.forEach((x, i) => {
    const last = i === seen.length - 1;
    disc(c, x, screen + (small ? 13 : 16), last ? 6 : 3.5, shift(D, theme, { alpha: last ? 1 : 0.5 }));
  });
  label(c, theme, small ? "seen from here" : "seen from far below, one picture a flash", 16, screen + (small ? 34 : 42), { size: text, colour: theme.soft });
  if (seen.length > 1) inside(c, theme, `seems to go at ${across.toFixed(across > 1 ? 1 : 2)} c`, w - 16, screen + (small ? 34 : 42), w, { align: "right", size: text + 1, colour: theme.strong });
}
