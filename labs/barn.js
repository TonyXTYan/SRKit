// A pole that is too long for a barn and yet inside it with both doors shut. The reader rides from the barn to the pole and sees the order of the
// two doors change.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, polyline, signed } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { sizeOf } from "./kit/words.js";
import { inside } from "./parts/draw.js";
import { Slice, diagram, layout, rail, railHand, riding, straight } from "./parts/slice.js";
import { METRES, fast } from "./parts/units.js";

const BARN = 15; // metres, at rest
const SHUT = 1.6; // metres of light time for a door to come down, and as long to go up. It is drawn so, and is shut for an instant only
const ENDS = ["with the barn", "with the pole"];

export function build({ speed: v, pole }) {
  const gamma = 1 / Math.sqrt(1 - v * v);
  const [b, p] = [BARN / 2, pole / (2 * gamma)]; // by the barn's now
  return {
    top: v,
    lines: { entry: straight([0, -b], 0), exit: straight([0, b], 0), tail: straight([0, -p], v), nose: straight([0, p], v) },
    events: { entry: [0, -b], exit: [0, b] },
    half: Math.max(gamma * v * b + 5, (b + p) / v + 1),
  };
}
const more = ({ lines, events }) => ({
  barn: Math.abs(lines.exit.x - lines.entry.x),
  pole: Math.abs(lines.nose.x - lines.tail.x),
  early: events.entry.s - events.exit.s, // how much sooner the exit door shuts
  held: lines.tail.x >= lines.entry.x - 1e-9 && lines.nose.x <= lines.exit.x + 1e-9,
});
const fits = ({ speed, pole }) => pole * Math.sqrt(1 - speed * speed) <= BARN + 1e-9;

export default define({
  name: "barn",
  title: "The pole in the barn",
  tab: "Pole in the barn",
  line: "A 25 metre pole in a 15 metre barn, with both doors shut. Ride with either one.",
  backends: ["js"],
  params: {
    ride: range("You go", [0, 1, 0.01], 0, riding((p) => p.speed, ENDS)),
    speed: range("Speed of the pole", [0.3, 0.95, 0.01], 0.8, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    pole: range("Length of the pole at rest", [10, 40, 1], 25, { of: "length", text: (v) => `${v} m` }),
    show: choice("The spacetime diagram shows", [["all", "The barn and the pole"], ["doors", "Only the doors"]], "all", { look: true }),
  },
  presets: {
    "With the barn": { ride: 0 },
    "With the pole": { ride: 1 },
    "A pole that is too long": { speed: 0.6, pole: 30, ride: 0 },
  },
  units: METRES,
  clock: { unit: "m of light time", real: { unit: "m of light time", of: "time", per: () => 1 }, pace: (p, run) => run.end / 9, rest: 1.2, step: 1 },
  still: (p) => build(p).half,
  simulate: (p) => new Slice(p, (q) => ({ ...build(q), more })),
  readings: ({ s, u, barn, pole, early }) => ({ time: s, you: u, barn, pole, early }),

  pictures: { stage: canvas(draw, {
    numbers: true,
    hint: "Drag the handle from one frame to the other.",
    label: "Above, a barn seen from the side with a pole going through it, as you measure it now. Below, the same in a spacetime diagram, with your now as a line across. A handle takes you from the barn to the pole.",
    cursor: "default",
    hand: railHand((state) => layout(state, 60).rail, (ride) => ({ ride })),
  }) },
  sound: {
    says: "A knock for each door as it shuts, by your own now.",
    hear: ({ frame, t }, was) => Object.values(frame.events).filter((e) => e.s + frame.half > was.t && e.s + frame.half <= t).map((e) => ({ body: "tone", pitch: 180, seconds: 0.18, loud: 0.3, t: e.s + frame.half })),
  },
  words: [
    STORY,
    "Being inside with both doors shut is a claim about two places at one time. Whoever rides with the pole takes other events as being at one time, so for them the doors never were shut together, and a barn of 9 metres lets a pole of 25 through.",
    "Whether a door hits the pole is another kind of claim: it is about one place and one time. Everybody agrees on that one.",
  ],
  tell: ({ u, s, barn, pole, early, events, held }, p, say) => {
    const long = (it, n) => say(it, "time", `${it.toFixed(n)} m of light time`);
    const ok = fits(p);
    const apart = Math.abs(early) < 0.005 ? "Both doors shut at once" : `The far door shuts ${long(early, 1)} before the near one`;
    const told = events.entry.done && events.exit.done;
    return {
      story: !ok
        ? `At ${fast(say, p.speed)} this pole is still ${(p.pole * Math.sqrt(1 - p.speed ** 2)).toFixed(1)} m long to the barn, so the doors come down on it. They do for every rider, at the same two events.`
        : events.exit.done && !events.entry.done
          ? "The far door has shut and opened again, before the front of the pole gets to it. The near door waits until the back of the pole is in."
          : told
            ? `${apart}, by your now, and neither touched the pole.`
            : `By your now the barn is ${barn.toFixed(1)} m long and the pole ${pole.toFixed(1)} m.${held ? " All of the pole is inside." : ""}`,
      figure: [early < 0.005 ? "0" : long(early, 1), "from the far door's shutting to the near one's"],
      rows: [
        ["You go at", fast(say, u)],
        ["The barn, by your now", `${barn.toFixed(2)} m`],
        ["The pole, by your now", `${pole.toFixed(2)} m`],
        ["The pole is all inside", held ? "yes" : "no"],
        ["Your clock", `${signed(s / 0.299792458, 0)} ns`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit carries the two events, each a door shutting, into your frame, and cuts the four worldlines, of the doors and of the pole's ends, at your now. The strip on top is that cut through the diagram, and nothing else."],
    ["The order of the doors", "Two events at one time for the barn, $L$ apart, are $\\gamma vL/c^2$ apart for the pole. No signal could go from one to the other, so no rider's order can upset what caused what."],
    ["What is left out", "If the far door stayed shut the front of the pole would hit it, and the rest would go on until the news came from the front, at the speed of light at best. The pole would be squeezed for real. The doors here open again at once."],
  ],
  slide: {
    words: { pole: "pole", barn: "barn", near: "near door shuts", far: "far door shuts", now: "now" },
    at: { speed: 0.8, pole: 25 },
    steps: [
      { ride: 0, time: 8, say: "A 25\\,m pole at $0.8\\,c$ measures 15\\,m in the barn's frame. It just fits." },
      { time: 19.75, seconds: 4, say: "With the barn, both doors shut at one time." },
      { ride: 1, seconds: 4, say: "With the pole, the barn is only 9\\,m long, and the far door shuts first." },
    ],
    controls: { ride: { caption: "From the barn's frame to the pole's" } },
    notes: "The slider rides from the barn to the pole. The line called now is what the rider takes as one time.",
  },
});

function draw(c, state) {
  const { frame, params, theme, w, slide } = state;
  const place = layout(state, 60);
  const { lines, events, s } = frame;
  const { x, small, strip: [top, bottom] } = place;
  const high = bottom - top;
  const size = small ? 11 : 12;
  const more = sizeOf("barn", size) - size; // what the words on a slide need besides
  const [roof, floor] = [top + high * 0.2, bottom - 14 - more];
  const mid = (roof + floor) / 2 + 4;

  // The barn, its walls and doors.
  const [a, b] = [x(lines.entry.x), x(lines.exit.x)];
  c.fillStyle = theme.veil(0.07);
  c.fillRect(a, roof, b - a, floor - roof);
  polyline(c, [[a - 6, roof], [(a + b) / 2, top + 2], [b + 6, roof], [a - 6, roof]], theme.soft, 1.6);
  polyline(c, [[0, floor], [w, floor]], theme.line, 1.4);
  for (const [name, at] of [["entry", a], ["exit", b]]) {
    const down = Math.max(0, 1 - Math.abs(s - events[name].s) / SHUT);
    polyline(c, [[at, roof], [at, roof + 5]], theme.soft, 5);
    if (down > 0) polyline(c, [[at, roof], [at, roof + (floor - roof) * down]], down > 0.9 ? theme.strong : theme.soft, 5);
  }
  // The pole, with a mark for each fifth of it, which are nearer to each other when it is measured short.
  const [p, q] = [x(lines.tail.x), x(lines.nose.x)];
  polyline(c, [[p, mid], [q, mid]], theme.ink, small ? 7 : 9);
  for (let i = 1; i < 5; i++) polyline(c, [[p + ((q - p) * i) / 5, mid - 4], [p + ((q - p) * i) / 5, mid + 4]], theme.paper, 1.5);
  c.font = `12px ${SANS}`;
  // LaTeX can't write a number that changes under way, so on a slide these two are names.
  inside(c, theme, slide ? "pole" : `pole ${frame.pole.toFixed(1)} m`, (p + q) / 2, mid - 11, w, { align: "center", size, colour: theme.ink, name: "pole" });
  inside(c, theme, slide ? "barn" : `barn ${frame.barn.toFixed(1)} m`, (a + b) / 2, floor + 13 + more, w, { align: "center", size, colour: theme.soft, name: "barn" });

  const all = params.show === "all";
  diagram(c, state, place, {
    bands: all ? [["entry", "exit", theme.veil(0.08)], ["tail", "nose", theme.veil(0.2)]] : [],
    lines: all ? [["entry", theme.soft, 1.6], ["exit", theme.soft, 1.6], ["tail", theme.strong, 2], ["nose", theme.strong, 2]] : [["entry", theme.line, 1.4], ["exit", theme.line, 1.4]],
    events: [{ e: events.entry, name: "near door shuts", id: "near" }, { e: events.exit, name: "far door shuts", id: "far" }],
  });
  rail(c, state, place.rail, params.ride, small ? ["barn", "pole"] : ENDS);
}
