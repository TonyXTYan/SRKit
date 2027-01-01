// Einstein's train: a lamp in its middle, or lightning at its two ends, for somebody on the platform, somebody aboard and anyone between.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside } from "./parts/draw.js";
import { pitch, shift } from "./kit/shift.js";
import { Slice, diagram, layout, pitchIn, rail, railHand, riding, round, straight } from "./parts/slice.js";
import { METRES, fast } from "./parts/units.js";

const ENDS = ["on the platform", "on the train"];
const WIDE = 80; // metres that the picture shows at least

export function build({ what, speed: v, long }) {
  const gamma = 1 / Math.sqrt(1 - v * v);
  const h = long / 2;
  // An event by the train's own clocks and distances from its middle, as the platform has it.
  const aboard = (t, x) => [gamma * (t + v * x), gamma * (x + v * t)];
  const lines = {
    // The clocks aboard read 0 together, by the train's now.
    rear: straight(aboard(0, -h), v, 0), front: straight(aboard(0, h), v, 0), middle: straight([0, 0], v, 0), platform: straight([0, 0], 0, 0),
  };
  if (what === "lamp") {
    const [rear, front] = [aboard(h, -h), aboard(h, h)];
    const events = { flash: [0, 0], rear, front };
    return { top: v, lines, events, rays: [["flash", "rear", -1], ["flash", "front", 1]], source: v, ...round(events, v, 1.3) };
  }
  // Lightning strikes both ends at one time for the platform, just as the middles are level.
  const x = h / gamma;
  const strike = { rear: [0, -x], front: [0, x] };
  const events = { rear: strike.rear, front: strike.front, both: [x, 0], first: [x / (1 + v), (x * v) / (1 + v)], second: [x / (1 - v), (x * v) / (1 - v)] };
  return {
    top: v, lines, events, source: 0, ...round(events, v),
    rays: [["rear", "both", 1], ["front", "both", -1], ["front", "first", -1], ["rear", "second", 1]],
  };
}
const more = ({ lines, events, u, s }, it, what) => ({
  train: Math.abs(lines.front.x - lines.rear.x),
  ahead: lines.rear.tau - lines.front.tau, // the rear clock against the front one, by this now
  gap: events.front.s - events.rear.s,
  light: it.rays.map(([a, b, way]) => ({ a, b, way, D: pitchIn(u, way, it.source), on: s >= events[a].s && s <= events[b].s })),
  what,
});

export default define({
  name: "train",
  title: "Lightning and the train",
  tab: "Einstein's train",
  line: "Two flashes at the same time. Get on the train, and they are not.",
  backends: ["js"],
  params: {
    ride: range("You are", [0, 1, 0.01], 0, riding((p) => p.speed, ENDS)),
    what: choice("What flashes", [["strikes", "Lightning at both ends"], ["lamp", "A lamp in the middle"]], "strikes"),
    speed: range("Speed of the train", [0.1, 0.9, 0.01], 0.6, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    long: range("Length of the train at rest", [20, 60, 1], 40, { of: "length", text: (v) => `${v} m` }),
    clocks: choice("Clocks at its ends", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "Lightning, from the platform": { what: "strikes", ride: 0 },
    "Lightning, from the train": { what: "strikes", ride: 1 },
    "The lamp, from the platform": { what: "lamp", ride: 0 },
  },
  units: METRES,
  clock: { unit: "m of light time", real: { unit: "m of light time", of: "time", per: () => 1 }, pace: (p, run) => run.end / 10, rest: 1.2, step: 1 },
  still: (p) => build(p).half * 1.15,
  simulate: (p) => new Slice(p, (q) => {
    const it = build(q);
    return { ...it, more: (base) => more(base, it, q.what) };
  }),
  readings: ({ s, u, train, ahead, gap }) => ({ time: s, you: u, train, ahead, gap }),

  pictures: { stage: canvas(draw, {
    numbers: true,
    hint: "Drag the handle from one frame to the other.",
    label: "Above, a train beside a platform as you measure it now, with light on its way along it. Below, the same in a spacetime diagram, with your now as a line across. A handle takes you from the platform to the train.",
    cursor: "default",
    hand: railHand((state) => layout(state, WIDE).rail, (ride) => ({ ride })),
  }) },
  sound: {
    says: "A note for each flash of light that gets where it is going. Its pitch is that of the light as you measure it.",
    hear: ({ frame, t }, was) => frame.light.map(({ b, D }) => ({ at: frame.events[b].s + frame.half, D })).filter(({ at }) => at > was.t && at <= t).map(({ at, D }) => ({ body: "tone", pitch: pitch(D), seconds: 0.3, loud: 0.2, t: at })),
  },
  words: [
    STORY,
    "All that goes in is that light has one speed for everybody. If two flashes meet in the middle of the platform they came from equally far and left together. If the same flashes do not meet in the middle of the train, then for the train they did not leave together.",
    "The clocks at the ends of the train were set by the lamp in its middle. From the platform the rear one is ahead by $vL/c^2$, and a passenger finds nothing wrong with either.",
  ],
  tell: ({ u, events, train, ahead, gap, what, s }, { long, ride }, say) => {
    const g = Math.abs(gap);
    const wait = (it, n) => say(it, "time", `${it.toFixed(n)} m of light time`);
    const same = g < 0.005;
    const order = same ? "both at once" : gap > 0 ? `the rear one first, by ${wait(g, 1)}` : `the front one first, by ${wait(g, 1)}`;
    return {
      story: what === "strikes"
        ? events.second.done
          ? `The one in the middle of the train has seen the front flash before the rear one, and everybody agrees on that. ${same ? "You say that the train ran towards the front flash." : `${ride >= 1 ? "Aboard" : "For you"} the front really was struck first, by ${wait(g, 1)}.`}`
          : events.front.done || events.rear.done
            ? `Lightning has struck: by your now, ${order}.`
            : "Lightning is about to strike both ends of the train, and it leaves its marks on the platform too."
        : events.front.done && events.rear.done
          ? `The light has got to both ends: by your now, ${order}.`
          : s > events.flash.s
            ? same ? "The light goes both ways at $c$, and the ends are equally far." : "The light goes both ways at $c$. The rear of the train comes to meet it, and the front runs away."
            : "A lamp in the middle of the train is about to flash.",
      figure: [same ? "0" : wait(g, 1), `between ${what === "strikes" ? "the two strikes" : "its getting to the two ends"}, by your now`],
      rows: [
        ["You go at", fast(say, u)],
        ["The train, by your now", `${train.toFixed(2)} m of its ${long} m`],
        ["Its rear clock is ahead of its front one", Math.abs(ahead) < 0.005 ? "0" : wait(ahead, 2)],
      ],
    };
  },
  leavesOut: "How the train got up to speed. It has always moved like this, and its clocks were set while it did. There is no gravity.",
  notes: [
    ["What is computed", "SRKit carries every event into your frame and cuts the worldlines of the train at your now. The strip on top is that cut through the diagram. Light goes at 45° in the diagram whichever frame you pick."],
    ["The colours", "White is measured. Light is coloured by its pitch in your frame against that where it was made: on the platform light that goes forwards from a lamp aboard is bluer, and light that goes back is redder."],
    ["Seeing and being", "Your now is worked out, from clocks and distances. It is not what your eyes would see from where you stand, which has the light's delay in it as well."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w } = state;
  const place = layout(state, WIDE);
  const { lines, events, paths, s, light } = frame;
  const { x, small, strip: [top, bottom] } = place;
  const high = bottom - top;
  const floor = bottom - 18;
  const roof = top + high * 0.36;
  const size = small ? 11 : 12;

  // The platform, whose marks are five metres apart at rest.
  polyline(c, [[0, floor], [w, floor]], theme.soft, 1.6);
  const slow = Math.sqrt(1 - frame.u ** 2);
  for (let i = -40; i <= 40; i++) polyline(c, [[x(lines.platform.x + 5 * i * slow), floor], [x(lines.platform.x + 5 * i * slow), floor + 5]], theme.rule, 1);
  // The train, with its windows.
  const [a, b] = [x(lines.rear.x), x(lines.front.x)];
  c.fillStyle = theme.veil(0.16);
  c.fillRect(a, roof, b - a, floor - 5 - roof);
  polyline(c, [[a, roof], [b, roof], [b, floor - 5], [a, floor - 5], [a, roof]], theme.strong, 1.8);
  for (let i = 0; i < 8; i++) disc(c, a + ((b - a) * (i + 0.5)) / 8, floor - 3, 2.6, theme.paper, theme.ink, 1.2);
  person(c, x(lines.middle.x), floor - 7, theme.strong, theme.strong, high * 0.18);
  if (params.clocks === "yes") {
    for (const [one, at, align] of [[lines.rear, a, "right"], [lines.front, b, "left"]]) inside(c, theme, `${one.tau < -0.05 ? "−" : ""}${Math.abs(one.tau).toFixed(1)}`, at + (align === "left" ? 7 : -7), roof + (floor - roof) * 0.5, w, { align, size, colour: theme.ink });
  }
  person(c, x(lines.platform.x), floor + 1, theme.paper, theme.ink, high * 0.24);
  // Flashes, and the light on its way.
  const lamp = roof + (floor - 5 - roof) * 0.24;
  for (const [name, e] of Object.entries(events)) {
    const age = (s - e.s) / (frame.half * 0.12);
    if (age < 0 || age > 1 || (params.what === "strikes" && !["rear", "front"].includes(name))) continue;
    if (params.what === "strikes") bolt(c, x(e.x), top + 2, roof, theme.veil(1 - age));
    else disc(c, x(e.x), lamp, 6 + 16 * age, null, theme.veil(1 - age), 2);
  }
  for (const { a: from, b: to, way, D, on } of light) if (on) {
    const at = x(events[from].x + way * (s - events[from].s));
    const y = params.what === "strikes" && to === "both" ? floor - (high * 0.16) * 0.8 + 6 : lamp;
    polyline(c, [[at - way * 16, y], [at, y]], shift(D, theme), 3);
    disc(c, at, y, 4, shift(D, theme));
  }
  inside(c, theme, `train ${frame.train.toFixed(1)} m`, (a + b) / 2, roof - 6, w, { align: "center", size, colour: theme.ink });

  const label = params.what === "strikes" ? { rear: "strikes the rear", front: "strikes the front", both: small ? "" : "platform sees both", first: small ? "" : "passenger sees the front", second: small ? "" : "passenger sees the rear" } : { flash: "lamp", rear: "at the rear", front: "at the front" };
  diagram(c, state, place, {
    bands: [["rear", "front", theme.veil(0.1)]],
    lines: [["platform", theme.soft, 1.4], ["rear", theme.strong, 1.8], ["front", theme.strong, 1.8], ["middle", theme.soft, 1.4]],
    light: light.map(({ a: from, b: to, D }) => ({ from: [events[from].s, events[from].x], to: [events[to].s, events[to].x], style: shift(D, theme) })),
    events: Object.entries(events).map(([k, e]) => ({ e, name: label[k] })),
  });
  rail(c, state, place.rail, params.ride, small ? ["platform", "train"] : ENDS);
}
function person(c, x, y, fill, edge, high) {
  polyline(c, [[x, y], [x, y - high * 0.62]], edge, 3);
  disc(c, x, y - high * 0.82, Math.max(2.6, high * 0.17), fill, edge, 1.5);
}
function bolt(c, x, y0, y1, style) {
  const d = (y1 - y0) / 4;
  polyline(c, [[x + d * 0.5, y0], [x - d * 0.35, y0 + 2 * d], [x + d * 0.3, y0 + 1.9 * d], [x, y1]], style, 2.6);
}
