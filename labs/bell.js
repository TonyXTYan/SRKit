// Bell's spaceships: two ships that start together and pull alike, with a string between them that breaks. SRKit gives their worldlines and what
// any rider's now makes of them.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline, signed } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside } from "./parts/draw.js";
import { Slice, cut, diagram, into, layout, rail, railHand, riding, round } from "./parts/slice.js";
import { YEARS } from "./parts/units.js";
import SR from "./srkit.js";

const ENDS = ["left behind", "with the ships"];
const wide = 5.4; // light-years that the picture shows at least

/** At rest until 0, then with the pull `a` until the speed `v`, and on at that speed. */
function ship(x, a, v) {
  const phi = Math.atanh(v);
  const [t, far] = [Math.sinh(phi) / a, 1e3];
  const out = x + (Math.cosh(phi) - 1) / a;
  return {
    line: SR.Worldline.from([SR.seg.mk.lin(-far, 0, [x, 0, 0], [0, 0, 0]), SR.seg.mk.hyp(0, t, [x, 0, 0], [1, 0, 0], a, 0), SR.seg.mk.lin(t, far, [out, 0, 0], [v, 0, 0])], 0, 0),
    start: [0, x], stop: [t, out],
  };
}
export function build({ engines, speed: v, gap, pull, give }) {
  const a = pull * SR.units.G_PER_YEAR;
  const rear = ship(0, a, v);
  const front = ship(gap, engines === "alike" ? a : a / (1 + a * gap), v);
  /** How far the front ship is from the rear one by the rear one's now, at the time `t` of the start's frame, and that now itself. */
  const apart = (t) => {
    const { X, V } = rear.line.at(t);
    const [s, x] = into(V[0], [t, X[0]]);
    const it = cut(front.line, V[0], s);
    return { length: it.x - x, t: it.t, X: it.X };
  };
  // The string breaks when it has been drawn out by more than it gives. It only ever gets longer, so halving finds when.
  const most = gap * (1 + give);
  let snap = null;
  let [lo, hi] = [0, 60];
  if (apart(hi).length > most) {
    for (let i = 0; i < 60; i++) {
      const t = (lo + hi) / 2;
      if (apart(t).length > most) hi = t;
      else lo = t;
    }
    snap = [hi, rear.line.at(hi).X[0]];
  }
  const events = { rearOn: rear.start, frontOn: front.start, rearOff: rear.stop, frontOff: front.stop };
  return { top: v, bent: true, lines: { rear: rear.line, front: front.line }, events: snap ? { ...events, snap } : events, apart, snap, final: apart(rear.stop[0] + 1).length, ...round(events, v, 1.2) };
}
const more = ({ lines, events, u }, { apart, snap, final }) => ({
  distance: lines.front.x - lines.rear.x, // by your now
  string: apart(lines.rear.t).length, // by the rear ship's
  broken: Boolean(snap) && events.snap.done,
  final,
  speeds: [lines.rear.V, lines.front.V],
  u,
});

export default define({
  name: "bell",
  title: "Bell's spaceships",
  line: "Two ships set off together and pull alike, with a string between them. It breaks.",
  backends: ["js"],
  params: {
    ride: range("You are", [0, 1, 0.01], 0, riding((p) => p.speed, ENDS)),
    engines: choice("Their engines", [["alike", "Pull alike"], ["rigid", "The front one pulls less"]], "alike"),
    speed: range("They stop the engines at", [0.3, 0.95, 0.01], 0.9, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    gap: range("Distance at the start", [0.4, 2, 0.1], 1, { of: "length", text: (v) => `${v.toFixed(1)} light-years` }),
    pull: range("Pull of the rear engine", [0.6, 2, 0.1], 1, { of: "pull", text: (v) => `${v.toFixed(1)} g`, advanced: true, note: "1 g is as strong as gravity on the Earth. At that pull it takes about a year to get near the speed of light. A harder one gets there sooner, and the string breaks sooner." }),
    give: range("The string can be stretched by", [0.05, 1.5, 0.05], 0.5, { text: (v) => `${Math.round(100 * v)}%`, advanced: true, note: "How much longer than at rest it can get before it breaks. At 50% a string of one light-year breaks when it has to reach one and a half." }),
  },
  presets: {
    "Left behind": { engines: "alike", ride: 0 },
    "With the ships": { engines: "alike", ride: 1 },
    "So that the string holds": { engines: "rigid", ride: 0 },
  },
  units: YEARS,
  clock: { unit: "years", real: { unit: "years", of: "time", per: () => 1 }, pace: (p, run) => run.end / 11, rest: 1.5, step: 0.1 },
  still: (p) => build(p).half * 1.5,
  simulate: (p) => new Slice(p, (q) => {
    const it = build(q);
    return { ...it, more: (base) => more(base, it) };
  }),
  readings: ({ s, u, distance, string, final, lines, broken }) => ({ time: s, you: u, distance, string, final, rear: lines.rear.tau, front: lines.front.tau, broken: Number(broken) }),

  pictures: { stage: canvas(draw, {
    numbers: true,
    hint: "Drag the handle from one frame to the other.",
    label: "Above, two ships with a string between them, as you measure them now. Below, the same in a spacetime diagram, with your now as a line across. A handle takes you from the frame where they started to the one where they end up.",
    cursor: "default",
    hand: railHand((state) => layout(state, wide).rail, (ride) => ({ ride })),
  }) },
  sound: {
    says: "A twang when the string breaks.",
    hear: ({ frame, t }, was) => Object.entries(frame.events).filter(([k, e]) => k === "snap" && e.s + frame.half > was.t && e.s + frame.half <= t).map(([, e]) => ({ body: "tone", pitch: 660, seconds: 0.5, loud: 0.3, t: e.s + frame.half })),
  },
  words: [
    STORY,
    "To those left behind, nothing seems to pull the string: the ships are as far apart as ever. But a string on the move is shorter than at rest. To span the same distance it has to be stretched, by γ, and at last it breaks.",
    "The riders tell it another way, and agree that it breaks. By their now the front ship sets off first and stops its engine first, and so gets away from the rear one. To keep their distance the front ship has to pull less, $a/(1 + aL/c^2)$, and its clock then runs ahead of the rear one's.",
  ],
  tell: ({ distance, string, broken, final, lines, events, u }, { engines, gap, give }, say) => {
    const far = (it) => say(it, "length", `${it.toFixed(2)} light-years`);
    const time = (it, its = signed(it, 2)) => say(it, "time", its);
    const early = events.rearOn.s - events.frontOn.s;
    return {
      story: engines === "rigid"
        ? `By the rear ship's own now the front one is always ${far(string)} away, so the string is never stretched. By yours the two are ${far(distance)} apart.`
        : broken
          ? `The string is broken. ${u < 0.005 ? `You still measure the ships ${far(distance)} apart, as they were at the start.` : `By your now the front ship set off ${time(early, `${early.toFixed(2)} years`)} before the rear one, and drew ahead.`}`
          : events.rearOn.done || events.frontOn.done // not their speeds, which a rider's own takes away from
            ? `You measure the ships ${far(distance)} apart. The rear one finds ${far(string)}, and the string has to be that long.`
            : "Two ships with a string between them, which keep still beside each other. They are about to start their engines.",
      figure: [`${(string / gap).toFixed(2)}×`, "is how far the string has to reach, against its length at rest"],
      rows: [
        ["Apart, by your now", far(distance)],
        ["Apart, by the rear ship's now", far(string)],
        ["Apart in the end, by their own", far(final)],
        ["Clocks aboard, by your now", `${time(lines.rear.tau)} and ${time(lines.front.tau, `${signed(lines.front.tau, 2)} years`)}`],
        ["The string", broken ? "broken" : `whole, up to ${(1 + give).toFixed(2)}×`],
      ],
    };
  },
  leavesOut: "Gravity, and the string's own weight: it pulls on neither ship, and no wave runs along it.",
  notes: [
    ["What is computed", "Each ship is an SRKit worldline: rest, a burn of constant pull, and coasting. The strip on top cuts both at your now. How long the string has to be is the distance by the now of the rear ship, whose speed changes all the way."],
    ["When it breaks", "The string is taken to break when that distance is more than it can be stretched. A real one would break first where it is most strained, and the news of the pull would run along it more slowly than light."],
    ["The size of it", "A string a light-year long is only there because one $g$ needs about a year to get near the speed of light. A string of ten metres would be stretched just as much, over the same year."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w } = state;
  const place = layout(state, wide);
  const { lines, events, s, string, broken } = frame;
  const { x, small, scale, strip: [top, bottom] } = place;
  const y = (top + bottom) / 2 + 6;
  const size = small ? 11 : 12;
  const long = Math.max(Math.min(scale * 0.34, 46), 20);
  const [a, b] = [x(lines.rear.x), x(lines.front.x)];

  // The string goes from nose to tail in the picture; the distance is from one middle to the other.
  const [from, to] = [a + long / 2, b - long / 2];
  const pulled = Math.min((string / params.gap - 1) / params.give, 1);
  if (!broken && to > from) polyline(c, [[from, y], [to, y]], theme.strong, 3.4 - 2.4 * pulled);
  else if (broken) {
    const age = Math.min((s - events.snap.s) / (frame.half * 0.16), 1);
    const half = (to - from) / 2;
    for (const [end, way] of [[from, 1], [to, -1]]) {
      const n = 14;
      const left = half * (1 - 0.72 * age);
      polyline(c, Array.from({ length: n + 1 }, (_, i) => [end + (way * left * i) / n, y + Math.sin(i * 1.3) * 5 * age * (i / n)]), theme.soft, 1.4);
    }
    if (age < 1) disc(c, (from + to) / 2, y, 5 + 16 * age, null, theme.veil(1 - age), 2);
  }
  for (const [name, at] of [["rear", a], ["front", b]]) {
    const on = events[`${name}On`].done && !events[`${name}Off`].done;
    rocket(c, theme, at, y, long, on, frame.s);
    // The two readings stand under their ships, and on either side of the middle where those are close together.
    const near = b - a < 64;
    const middle = (a + b) / 2;
    inside(c, theme, `${signed(lines[name].tau, 2)} y`, near ? middle + (name === "rear" ? -4 : 4) : at, y + long * 0.3 + 18, w, { align: near ? (name === "rear" ? "right" : "left") : "center", size, colour: theme.soft });
  }
  const over = y - long * 0.3 - 12;
  polyline(c, [[a, over + 5], [a, over], [b, over], [b, over + 5]], theme.rule, 1);
  inside(c, theme, `${frame.distance.toFixed(2)} light-years`, (a + b) / 2, over - 6, w, { align: "center", size, colour: theme.ink });

  diagram(c, state, place, {
    bands: broken ? [] : [["rear", "front", theme.veil(0.07)]],
    lines: [["rear", theme.strong, 2.2], ["front", theme.strong, 2.2]],
    events: [
      { e: events.rearOn, name: "rear starts" }, { e: events.frontOn, name: "front starts" },
      { e: events.rearOff, name: small ? "" : "rear stops its engine" }, { e: events.frontOff, name: small ? "" : "front stops its engine" },
      ...(events.snap ? [{ e: events.snap, name: "string breaks" }] : []),
    ],
  });
  rail(c, state, place.rail, params.ride, small ? ["behind", "ships"] : ENDS);
}
function rocket(c, theme, x, y, long, on, s) {
  const [h, r] = [long / 2, long * 0.17];
  if (on) polyline(c, [[x - h, y], [x - h - long * (0.45 + 0.12 * Math.sin(40 * s)), y]], theme.veil(0.55), r * 0.9);
  c.beginPath();
  const side = Array.from({ length: 9 }, (_, i) => [h - (2 * h * i) / 8, r * Math.sin(Math.min((1.9 * i) / 8, 1.35)) * 1.05]);
  [...side, ...side.map(([a, b]) => [a, -b]).reverse()].forEach(([a, b], i) => c[i ? "lineTo" : "moveTo"](x + a, y + b));
  c.closePath();
  c.fillStyle = theme.ink;
  c.fill();
}
