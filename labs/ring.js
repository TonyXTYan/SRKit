// A ring that turns, with light sent both ways round its rim, clocks set from neighbour to neighbour, and rulers laid end to end. SRKit gives the
// rim's numbers; the light goes at c along the rim, led by mirrors or a pipe.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline, signed } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import { pitch, shift } from "./kit/shift.js";
import { over } from "./parts/over.js";
import { pitchIn } from "./parts/slice.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const TURN = 2 * Math.PI;
const CLOCKS = 12;
const RULERS = 24; // as many as fit round the rim at rest

/** What there is to know of a rim of radius `r` light-seconds whose speed is `v`. */
export function rim(v, r = 1) {
  const orbit = SR.orbit.ofSpeed(r, Math.max(v, 1e-9));
  const [there, back] = [(TURN * r) / (1 - v), (TURN * r) / (1 + v)]; // when light that goes with the ring, and against it, meets its lamp again
  return { gamma: orbit.gamma, there, back, late: there - back, gap: v < 1e-6 ? 0 : orbit.sagnac, round: TURN * r * orbit.gamma, period: orbit.period, thomas: orbit.thomas };
}
const shareOf = ({ frame }) => (frame === "ring" ? 1 : 0);

class Ring {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    const share = this.it ? this.t / this.end : 0;
    this.params = params;
    this.it = rim(params.speed);
    this.t = share * this.end;
    return true;
  }
  get end() { return this.params.look === "light" ? this.it.there * 1.1 : 14; }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { t, it, params: { speed: v } } = this;
    return {
      ...it, t, lamp: v * t, with: Math.min(t, it.there), against: -Math.min(t, it.back), home: [t >= it.there, t >= it.back],
      D: [pitchIn(0, 1, v), pitchIn(0, -1, v)],
      // Set by light from its neighbour a clock that is `φ` further along reads less by vγφ, by the now of the middle.
      clocks: Array.from({ length: CLOCKS + 1 }, (_, k) => t / it.gamma - (it.gap * k) / CLOCKS),
    };
  }
}

export default define({
  name: "ring",
  title: "Light round a spinning ring",
  tab: "Spinning ring",
  line: "Light goes both ways round at one speed. It doesn't get back at one time.",
  backends: ["js"],
  params: {
    look: choice("Round the rim", [["light", "Light, both ways"], ["clocks", "Clocks"], ["rulers", "Rulers"]], "light"),
    speed: range("Speed of the rim", [0, 0.9, 0.01], 0.5, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    frame: choice("The picture is for", [["middle", "The middle, which stands still"], ["ring", "The ring, which turns"]], "middle", { look: true }),
  },
  presets: {
    "Light both ways": { look: "light", speed: 0.5 },
    "As the ring has it": { look: "light", speed: 0.5, frame: "ring" },
    "Clocks that cannot agree": { look: "clocks", speed: 0.5 },
    "More rulers than at rest": { look: "rulers", speed: 0.8 },
  },
  units: SECONDS,
  clock: { unit: "s", pace: (p, run) => run.end / (p.look === "light" ? 11 : 14), rest: 1.5, step: 0.5 },
  still: (p) => (p.look === "light" ? rim(p.speed).there * 0.62 : 5),
  simulate: (p) => new Ring(p),
  readings: ({ t, gamma, late, gap, round, home, there, back }) => ({ t, gamma, late, late_aboard: late / gamma, gap, round, back_with: there, back_against: back, returned: home.filter(Boolean).length }),

  pictures: { stage: over(canvas(draw, {
    numbers: true,
    label: "A ring seen from above, turning. Two pulses of light leave a lamp on its rim and go round, one with the ring and one against it. The one against the ring meets the lamp first. The picture can also turn with the ring, so that the lamp stands still and one pulse goes round faster than the other.",
  }), shareOf) },
  sound: {
    says: "A note as each pulse gets back to the lamp. The lamp finds both at the pitch that they were sent with.",
    hear: ({ frame, params, t }, was) => (params.look === "light" ? [frame.back, frame.there].filter((at) => at > was.t && at <= t).map((at) => ({ body: "tone", pitch: pitch(1), seconds: 0.4, loud: 0.25, t: at })) : []),
  },
  words: [
    STORY,
    "Light doesn't care how fast its lamp goes. But the lamp moves on while the light is under way: it runs away from one pulse and comes to meet the other. The gap in time tells you that you turn, with no need to look outside. That is how a ring laser or a fibre gyroscope works in an aircraft.",
    "The clocks tell the same story. Each is set by its neighbour, by light, with all the care you like. Go once round, and the last does not agree with the first. On something that turns there is no one now for all of it.",
  ],
  tell: ({ late, gamma, gap, round, home, t }, { look, speed, frame }, say) => ({
    story: speed < 0.005
      ? "The ring is at rest. Light needs as long either way, clocks agree, and the rulers fit."
      : look === "light"
        ? home[0]
          ? `Both are back. The pulse that went with the ring came ${late.toFixed(2)} s after the other one.`
          : frame === "ring" ? `The lamp stands still here. By the clock in the middle one pulse goes round at ${fast(say, 1 - speed)} and the other at ${fast(say, 1 + speed)}, so they come back apart.`
          : home[1] ? "The pulse against the ring is back at the lamp. The other one is still chasing it." : "Both pulses go at $c$, as seen from the middle. The lamp goes to meet one of them."
        : look === "clocks"
          ? `Each clock agrees with its neighbours, as light between them shows. Yet once round the last is ${gap.toFixed(2)} s behind the first, and those two stand side by side.`
          : `${RULERS} rulers go round the ring at rest. Now each is shorter, as it moves along its length, and there is room for ${(RULERS * gamma).toFixed(1)}. The way across is not shorter. So the rim is more than π times as long as it is wide, for those who ride it.`,
    figure: look === "light" ? [`${late.toFixed(2)} s`, "between the two pulses' getting back"] : look === "clocks" ? [`${gap.toFixed(2)} s`, "is what the clocks are out by, once round"] : [`${(round / 2).toFixed(3)}`, `times as long as wide, where π is ${Math.PI.toFixed(3)}`],
    rows: [
      ["Radius of the ring", say(1, "length", "1 light-second")],
      ["Between the pulses, on the lamp's clock", `${(late / gamma).toFixed(3)} s`],
      ["Clocks out, once round", `${gap.toFixed(3)} s`],
      ["Length of the rim, by its own rulers", say(round, "length", `${round.toFixed(3)} light-seconds`)],
      ["Time since the start", `${t.toFixed(2)} s`],
    ],
  }),
  leavesOut: "Gravity, the strain in the ring, and how it was brought to turn. The light follows the rim as if mirrors led it, and none is lost.",
  notes: [
    ["What is computed", "SRKit gives the rim's γ and by how much clocks set round the rim fail to close. Light led along the rim meets a lamp at speed $v$ after $2\\pi r/(c - v)$ or $2\\pi r/(c + v)$, by the clock in the middle, and the tests check that against SRKit and its oracle."],
    ["As the ring has it", "That picture turns with the ring and keeps the clock of the middle. A frame that turns is no frame of somebody who keeps one velocity, and light need not have one speed in it. For whoever stands on the rim, with a clock and a short ruler at hand, each pulse goes by at $c$ all the same. It is only once all the way round that the two differ. The pictures on the way turn at a part of the ring's rate."],
    ["Getting it to turn", "The ring is taken as turning already, with a radius of one light-second. To spin up a solid disc without straining it is not possible: its rim would have to stretch, as the rulers show. Ehrenfest asked about that in 1909."],
    ["The Earth", "It turns as well. Clocks set from one to the next round the equator would be out by 207 billionths of a second, and satellite navigation has to put that right."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w, h, room, over: to } = state;
  const small = w < 560;
  const bottom = h - room - (small ? 8 : 12);
  const r = Math.max(Math.min((bottom - 40) / 2, w / 2 - 34) - (params.look === "clocks" ? 14 : 0), 16);
  const [x0, y0] = [w / 2, (bottom + 8) / 2 + 4];
  const at = (a, k = 1) => [x0 + r * k * Math.sin(a), y0 - r * k * Math.cos(a)]; // it starts at the top and turns clockwise
  const { D, home } = frame;
  const turned = to * frame.lamp; // how far the picture has turned with the ring
  const lamp = frame.lamp - turned;
  const arc = (a, b, k) => {
    const n = Math.max(2, Math.ceil(Math.abs(b - a) * 24));
    return Array.from({ length: n + 1 }, (_, i) => at(a + ((b - a) * i) / n, k));
  };
  const text = small ? 11 : 12;
  c.font = `${text}px ${SANS}`;
  disc(c, x0, y0, r, theme.veil(0.04), theme.soft, params.look === "rulers" ? 1 : 3);
  for (let i = 0; i < 6; i++) polyline(c, [[x0, y0], at(lamp + (i * TURN) / 6, 0.985)], theme.line, 1.4);
  disc(c, x0, y0, 4, theme.soft);

  if (params.look === "light") {
    // The ways that the two have gone lie a little outside and a little inside the rim.
    const ways = [[frame.with, 1.07, D[0], home[0]], [frame.against, 0.93, D[1], home[1]]].map(([gone, ...more]) => [gone - to * params.speed * Math.abs(gone), ...more]); // light has gone as far as it has been under way
    for (const [to, k, d, back] of ways) {
      polyline(c, arc(0, to, k), shift(d, theme, { alpha: back ? 0.45 : 1 }), 3);
      if (!back) disc(c, ...at(to, k), 5, shift(d, theme));
    }
    disc(c, ...at(lamp), 8, theme.strong, theme.paper, 2);
    polyline(c, [at(-turned, 0.88), at(-turned, 1.12)], theme.soft, 1.4);
    const p = at(lamp, 0.8);
    inside(c, theme, home[0] ? "lamp: both back" : home[1] ? "lamp: one back" : "lamp", p[0], p[1] + 4, w, { align: "center", size: text, colour: theme.ink });
    label(c, theme, `${frame.t.toFixed(1)} s`, x0, y0 + 26, { align: "center", size: 15, colour: theme.ink });
  } else if (params.look === "clocks") {
    const small2 = Math.max(9, r * 0.13);
    frame.clocks.forEach((value, k) => {
      const last = k === CLOCKS;
      const a = lamp + (k * TURN) / CLOCKS;
      const [x, y] = at(a, last ? 1 - (2.5 * small2) / r : 1);
      const hot = k === 0 || last;
      disc(c, x, y, small2, theme.paper, hot ? theme.strong : theme.soft, hot ? 2 : 1.4);
      const hand = (TURN * value) / 12;
      polyline(c, [[x, y], [x + small2 * 0.8 * Math.sin(hand), y - small2 * 0.8 * Math.cos(hand)]], hot ? theme.strong : theme.ink, 2);
      if (hot) {
        const q = at(a, last ? 1 - (5.2 * small2) / r : 1 + (1.9 * small2) / r);
        const top = to > 0.5 && !last; // it stays at the top there, with no room over it
        inside(c, theme, `${last ? "last" : "first"} ${signed(value, 1)}`, top ? x + small2 + 7 : q[0], top ? y : q[1] + 4, w, { align: top ? "left" : "center", size: text, colour: theme.strong });
      }
    });
    label(c, theme, small ? "each is set by" : "each is set by the one before it", 12, 20, { size: text, colour: theme.soft });
    if (small) label(c, theme, "the one before", 12, 35, { size: text, colour: theme.soft });
  } else {
    const n = RULERS * frame.gamma;
    const each = TURN / n;
    for (let i = 0; i < Math.floor(n + 1e-9); i++) {
      const extra = i >= RULERS;
      polyline(c, arc(lamp + i * each + each * 0.06, lamp + (i + 1) * each - each * 0.06, 1), extra ? theme.strong : theme.soft, extra ? 11 : 7);
    }
    const p = at(lamp + (RULERS + (n - RULERS) / 2) * each, 0.82);
    if (n >= RULERS + 1) inside(c, theme, `room for ${(n - RULERS).toFixed(1)} more`, p[0], p[1] + 4, w, { align: "center", size: text, colour: theme.strong });
    polyline(c, [at(lamp + Math.PI / 6 + Math.PI, 1), at(lamp + Math.PI / 6, 1)], theme.rule, 1, [4, 5]);
    label(c, theme, "straight across: as at rest", x0, y0 + 26, { align: "center", size: text, colour: theme.soft });
  }
}
