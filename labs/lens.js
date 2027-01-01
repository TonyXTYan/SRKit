// A star in front of a galaxy, as someone sees it whose light has to pass the star: SRKit's correction to special relativity on one side, and
// general relativity on the other to check it by. Their own speed towards the star turns and tints the same light, which is the special part.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, pixels, polyline } from "./kit/draw.js";
import { gentle, touching } from "./kit/gentle.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import { key, shades, shift } from "./kit/shift.js";
import * as exact from "./parts/exact.js";
import { graze, sight } from "./parts/gravity.js";
import { angle, doubt, percent, verdict } from "./parts/trust.js";
import { SECONDS } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const WAY = 1.9; // how far to either side the galaxy starts and ends, in sizes of the picture's middle
const STARS = 2600;
const WIDE = 14; // and how far out there are stars
const LEVELS = 40;

/** What a ray says on a list of angles from the star, in between its entries: the place on the sky that is seen there. */
function between({ angle, from }, at) {
  let [lo, hi] = [0, angle.length - 1];
  if (at >= angle[hi]) return at;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (angle[mid] > at) hi = mid;
    else lo = mid;
  }
  return from[lo] + ((from[hi] - from[lo]) * (at - angle[lo])) / (angle[hi] - angle[lo]);
}
/** The other way: where the light from `from` is seen. A list goes up in both. */
const backwards = ({ angle, from }, at) => (at < from[0] ? null : between({ angle: from, from: angle }, at));

/**
 * All that the star does to the sky behind it, for someone at rest `far` radii off: `weight` is GM/(Rc²). `patch`, `exact` and `none` each have the
 * angles from the star's middle, from its edge on, and the place on the sky that is seen there. Below zero is light that came round the other side.
 */
export function sky({ weight, far }) {
  const bare = Math.asin(1 / far);
  const none = { angle: [bare, Math.PI], from: [bare, Math.PI] };
  if (!weight) return { patch: none, exact: none, none, ring: { patch: 0, exact: 0 }, b: null };
  const [R, D] = [1 / weight, far / weight];
  const b = graze(R);
  const patch = { angle: [], from: [] };
  const add = (one) => { patch.angle.push(one.angle); patch.from.push(one.from); };
  const past = 46;
  for (let i = 0; i <= past; i++) add(sight(b * (((0.97 * D) / b) ** (i / past)), D));
  for (let a = 105; a < 180; a += 15) add(sight(D * Math.sin(a * DEGREE), D, false));
  add({ angle: Math.PI, from: Math.PI });
  const edge = exact.angle(exact.graze(exact.areal(R)), exact.areal(D));
  const angle = [edge, ...patch.angle.filter((a) => a > edge * 1.0001)];
  const true_ = { angle, from: angle.map((a) => exact.from(a, exact.areal(D))) };
  return { patch, exact: true_, none, ring: { patch: backwards(patch, 0), exact: backwards(true_, 0) }, b };
}
/** The angle from the star at which someone who goes towards it at rapidity `phi` sees what one at rest there sees at `angle`, and its Doppler factor. */
const seen = (phi, angle) => {
  const { n, D } = SR.optics.aberrate([phi, 0, 0], [Math.cos(angle), Math.sin(angle), 0]);
  return { angle: Math.atan2(n[1], n[0]), D };
};
const atRest = (phi, angle) => {
  const it = seen(-phi, angle);
  return { angle: it.angle, D: 1 / it.D };
};

class Lens {
  t = 0;
  end = 100;
  constructor(params, random) {
    this.stars = Array.from({ length: STARS }, () => ({ x: WIDE * (2 * random() - 1), y: WIDE * (2 * random() - 1), light: (random() * 0.985 + 0.015) ** (-2 / 3) }));
    this.set(params);
  }
  set(params) {
    if (params.weight !== this.params?.weight || params.far !== this.params?.far) {
      this.sky = sky(params);
      // The picture's middle: as wide as the ring would be by 4GM/(bc²), or as the star if that is wider.
      this.size = Math.max(Math.sqrt((4 * params.weight) / params.far), 1.3 * Math.asin(1 / params.far));
    }
    this.params = params;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { sky: { patch, exact: true_, ring, b }, size, stars, params } = this;
    const phi = Math.atanh(params.speed);
    const has = (list, one) => (one !== null && one > list.angle[0] ? one : null); // else the star is in front of it
    const rings = { patch: has(patch, ring.patch), exact: has(true_, ring.exact) };
    const edge = { patch: patch.angle[0], exact: true_.angle[0] };
    const bent = { patch: edge.patch - patch.from[0], exact: true_.angle[0] - true_.from[0] };
    const off = params.weight ? bent.patch / bent.exact - 1 : 0; // where it is most wrong: next to the star
    const eye = (a) => (a === null ? null : seen(phi, a).angle);
    return {
      t: this.t, x: WAY * (this.t / 50 - 1), y: params.off, phi, size, stars, sky: this.sky, rings, edge, bent, off, b,
      eye: { ring: eye(rings.patch), true: eye(rings.exact), edge: eye(edge.patch) }, D: seen(phi, 0).D,
    };
  }
}

/** Which rays make the picture on its left and on its right. */
const SIDES = { patch: ["patch", "patch"], exact: ["exact", "exact"], split: ["patch", "exact"], none: ["none", "none"] };
const NAMES = { patch: "SRKit's correction", exact: "general relativity", none: "special relativity alone" };

function place({ w, h, room, frame: { size } }) {
  const small = w < 560;
  const high = h - room;
  return { small, x0: w / 2, y0: high / 2, high, scale: high / 2 / (2.3 * size) }; // points for a radian
}

export default define({
  name: "lens",
  about: "gravity",
  title: "A star that bends light",
  tab: "Star as a lens",
  line: "A galaxy goes behind a heavy star, and is seen all round it.",
  backends: ["js"],
  params: {
    show: choice("Light goes by", [["patch", "SRKit's correction"], ["split", "Half and half"], ["exact", "General relativity"], ["none", "Special relativity alone"]], "patch"),
    weight: range("Weight of the star, $GM/(Rc^2)$", [0, 0.2, 0.002], 0.03, { text: (v) => v.toFixed(3), note: "How strong gravity is at the star's surface, from its mass $M$ and its radius $R$. Light that grazes the star is bent by about $4GM/(Rc^2)$ radians: 7° at 0.03. The Sun has 0.000002, and a neutron star about 0.17." }),
    far: range("You are away from it by", [4, 400, 1], 40, { text: (v) => `${v.toFixed(0)} of its radii`, log: true }),
    speed: range("You fly towards it at", [0, 0.8, 0.01], 0, { of: "speed", text: (v) => (v ? `$${v.toFixed(2)}\\,c$` : "rest") }),
    off: range("The galaxy goes by", [-2, 2, 0.02], 0.14, { text: (v) => (Math.abs(v) < 0.005 ? "right behind the star" : `${Math.abs(v).toFixed(2)} ${v > 0 ? "above" : "below"}`) }),
    behind: choice("Behind the star", [["galaxy", "A galaxy"], ["net", "A net of squares"]], "galaxy", { look: true }),
  },
  presets: {
    "Right behind it": { off: 0, weight: 0.03, far: 40, speed: 0 },
    "Fly at it at $0.6\\,c$": { speed: 0.6, weight: 0.03, far: 40 },
    "Where it goes wrong": { weight: 0.17, far: 12, show: "split", behind: "net", speed: 0 },
  },
  units: SECONDS,
  clock: { unit: "% of the way past", pace: () => 100 / 16, rest: 1.5, step: 1 },
  still: 50,
  thumb: { params: { off: 0.1 } },
  simulate: (p, { random }) => new Lens(p, random),
  readings: ({ rings, edge, bent, off, D }) => ({
    ring: rings.patch && rings.patch / DEGREE, ring_exact: rings.exact && rings.exact / DEGREE, edge: edge.patch / DEGREE, bent: bent.patch / DEGREE, bent_exact: bent.exact / DEGREE, off, D,
  }),

  pictures: { stage: canvas(draw, {
    hint: "Drag the galaxy past the star.",
    label: "A star in the middle with a galaxy passing behind it. The galaxy is seen twice, stretched into arcs on both sides of the star, and as a ring when it is right behind.",
    cursor: "grab",
    hand: gentle({
      down(p, state, view) { state.keep.held = true; pull(p, state, view); },
      move: pull,
      up(p, state) { state.keep.held = false; },
      cancel(p, state) { state.keep.held = false; },
    }, {
      takes: () => true,
      near(p, state) {
        const { x0, y0, scale } = place(state);
        const { x, y, size } = state.frame;
        return touching(p, { x: x0 + x * scale * size, y: y0 - y * scale * size });
      },
    }),
  }) },
  words: [
    STORY,
    "Light that passes a mass is turned a little towards it. From behind, light can then reach you round both sides, so you see one galaxy twice, and all round the star once the three of you are in line.",
    "Special relativity alone has none of this. SRKit adds gravity to it as a force in flat space, with Newton's pull and the first correction to that. For light the correction is as large as the pull itself, which is why light bends twice as much as Newton's would.",
    "Drag the galaxy about.",
  ],
  tell: (f, params) => {
    const { weight, show, speed } = params;
    const lone = show === "none" || !weight;
    const which = show === "exact" ? "exact" : "patch";
    const ring = f.rings[which];
    const ringed = (a) => (a === null ? "hidden by the star" : angle(a));
    return {
      story: lone
        ? `Without gravity the galaxy just goes behind the star.${speed ? " Flying at it draws the sky together ahead of you, and turns it blue." : ""}`
        : ring === null
          ? "Light is bent, but the star is so near and so wide that it hides the ring. Go further away to see it."
          : `Light from right behind the star comes to you from all round it, on a ring ${angle(2 * (which === "exact" ? f.eye.true : f.eye.ring))} across.${show === "split" ? ` ${Math.abs(f.off) >= 0.05 ? "Next to the star the halves don't meet. Gravity is too strong there for the correction, on the left." : "The left half is SRKit's correction and the right is general relativity. Look for the seam."}` : ""}`,
      figure: lone ? ["0°", "is how far special relativity bends light"] : [ring === null ? angle(f.bent[which]) : angle(ring), ring === null ? "is how far light is bent at the star's edge" : "from the star's middle is the ring, for someone at rest"],
      rows: lone ? [["Radius of the star", angle(f.edge.patch)]] : [
        ["The ring by SRKit's correction", ringed(f.rings.patch)],
        ["The ring by general relativity", ringed(f.rings.exact)],
        ["Light at the star's edge is bent by", angle(f.bent.patch)],
        ["That, by general relativity", angle(f.bent.exact)],
        ["So there the correction is off by", percent(f.off)],
        ["Can it be trusted here?", verdict(f.off)],
        ...(speed ? [["Pitch of light from ahead", `${f.D.toFixed(2)}×`]] : []),
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit sends about 50 rays past the star. Each is a body of no mass that starts at the speed of light, under Newton's pull and the first post-Newtonian terms, in flat space. They say which place on the sky is seen at each angle from the star, and every point of the picture is looked up there. If you fly, SRKit's aberration and Doppler factor turn and tint what someone at rest there would see."],
    ["A correction, not general relativity", "Space is flat here and gravity is a force. The ring comes out right to 0.2% from 12 radii away, because its light keeps well away from the star, and to 2% from anywhere here. Light that grazes the star is right to 1% up to a weight of 0.085. At 0.17, about a neutron star's, it is bent 11% too little."],
    ["How it is checked", "The other half is Schwarzschild's solution of general relativity for a round star that doesn't spin, worked out in the page and checked against GRKit. It is there to compare, and SRKit doesn't use it."],
    ["What is left out", "The star doesn't move or spin, and the sky is very far behind it. The gravity where you are makes all light a little bluer, by $GM/(rc^2)$, and that isn't shown. The galaxy and the stars are made up."],
  ],
});
function pull(p, state, view) {
  const { x0, y0, scale } = place(state);
  const { size } = state.frame;
  view.seek(50 * (1 + Math.min(Math.max((p.x - x0) / (scale * size) / WAY, -1), 1)));
  view.set({ off: Math.min(Math.max((y0 - p.y) / (scale * size), -2), 2) });
}

/** How bright the sky is at [x, y] from the middle of the galaxy, in sizes of the picture's middle: a bulge, a disc and two arms. */
function galaxy(x, y) {
  const [u, v] = [(x * 0.87 + y * 0.5) * 0.7, (y * 0.87 - x * 0.5) * 1.25];
  const r2 = u * u + v * v;
  if (r2 > 1.2) return 0;
  const r = Math.sqrt(r2);
  const arm = Math.cos(2 * (Math.atan2(v, u) - 3.1 * Math.log(r + 0.06)));
  return 1.15 * Math.exp(-r2 / 0.012) + Math.exp(-r / 0.21) * (0.62 + 0.55 * arm) * Math.min(1, (1.2 - r2) * 3);
}
/** Lines 0.5 apart, about `fine` wide, with a stronger one through the middle. */
function net(x, y, fine) {
  const line = (v, gap) => Math.max(0, 1 - Math.abs(v - gap * Math.round(v / gap)) / fine);
  const middle = Math.max(line(x, 1e3), line(y, 1e3));
  return Math.max(0.5 * Math.max(line(x, 0.5), line(y, 0.5)), middle);
}

function draw(c, state) {
  const { frame, params, theme, w, keep, still, ratio } = state;
  const { small: tight, x0, y0, high, scale } = place(state);
  const { sky: all, size, phi, x: gx, y: gy } = frame;
  const sides = SIDES[params.show].map((one) => all[one]);
  const same = sides[0] === sides[1];

  // What is seen depends only on how far from the star one looks: a table of it, then the pixels.
  const far = Math.min(Math.hypot(w / 2, high / 2) / scale, Math.PI);
  const N = 700;
  const made = `${params.show} ${params.weight} ${params.far} ${params.speed} ${w} ${high} ${theme.name}`;
  if (keep.made !== made) {
    keep.made = made;
    const steps = Array.from({ length: N + 1 }, (_, i) => atRest(phi, (far * i) / N));
    keep.tables = sides.map((one) => Float64Array.from(steps, ({ angle }) => (angle < one.angle[0] ? NaN : between(one, angle) / size)));
    const near = steps[0].D;
    keep.colours = steps.map(({ D }) => ({ D, bright: (D / near) ** 4 }));
    const tints = new Map();
    keep.tints = keep.colours.map(({ D }) => {
      const id = Math.round(12 * Math.log2(D));
      if (!tints.has(id)) tints.set(id, shades(2 ** (id / 12), theme, LEVELS));
      return tints.get(id);
    });
  }
  const fine = still ? Math.min(1, Math.sqrt((w * high < 2e5 ? 5e4 : 4e5) / (w * high))) : Math.min(ratio || 1, 1.5, Math.sqrt(2.6e5 / (w * high)));
  const [nx, ny] = [Math.max(2, Math.round(w * fine)), Math.max(2, Math.round(high * fine))];
  const step = 1 / (fine * scale * size); // of a pixel, on a sky with no star
  pixels(c, {
    width: nx, height: ny, at: [0, 0, w, high], keep: (keep.sky ??= {}), key: `${made} ${gx} ${gy} ${params.behind} ${nx}`,
    fill: (out) => {
      const [paper] = keep.tints[0];
      const lattice = params.behind === "net";
      for (let j = 0, q = 0; j < ny; j++) {
        const y = y0 - (j + 0.5) / fine;
        for (let i = 0; i < nx; i++, q += 4) {
          const x = (i + 0.5) / fine - x0;
          const r = Math.sqrt(x * x + y * y);
          const k = (r / scale / far) * N;
          let light = 0;
          let tint = keep.tints[0];
          if (k < N) {
            const n = k | 0;
            const table = keep.tables[x < 0 ? 0 : 1];
            const from = table[n] + (table[n + 1] - table[n]) * (k - n);
            if (from === from) { // else the star is there
              const [u, v] = [(from * x) / r - gx, (from * y) / r - gy];
              light = lattice ? net(u, v, 2.2 * step) : galaxy(u, v);
              light *= keep.colours[n].bright;
              tint = keep.tints[n];
            }
          }
          const rgb = light > 0.004 ? tint[Math.min(LEVELS - 1, Math.round((LEVELS - 1) * light * 0.8))] : paper;
          out[q] = rgb[0];
          out[q + 1] = rgb[1];
          out[q + 2] = rgb[2];
          out[q + 3] = 255;
        }
      }
    },
  });

  // The stars behind it, each at both of its places, as much brighter as it is larger there.
  if (params.behind === "galaxy") {
    c.save();
    c.beginPath();
    c.rect(0, 0, w, high);
    c.clip();
    for (const { x, y, light } of frame.stars) {
      const [u, v] = [x + gx, y + gy];
      const beta = Math.hypot(u, v) * size;
      if (beta > Math.PI * 0.95 || beta < 1e-9) continue;
      for (const way of [1, -1]) {
        const one = sides[u * way < 0 ? 0 : 1];
        const angle = backwards(one, way * beta);
        if (angle === null || angle <= one.angle[0]) continue;
        const d = 1e-3 * size;
        const larger = Math.abs((Math.sin(angle) * (backwards(one, way * beta + d) - angle)) / (Math.sin(beta) * d)) || 0;
        const eye = seen(phi, angle);
        const r = scale * eye.angle;
        const at = [x0 + (way * r * u) / (beta / size), y0 - (way * r * v) / (beta / size)];
        if (at[0] < -4 || at[0] > w + 4 || at[1] < -4 || at[1] > high + 4) continue;
        const dot = 0.34 * Math.sqrt(light * Math.min(larger, 60)) * (eye.D / frame.D) * (tight ? 0.8 : 1);
        if (dot < 0.1) continue;
        disc(c, ...at, Math.min(Math.max(dot, 0.6), 4), shift(eye.D, theme, { alpha: Math.min(1, Math.max(0.15, dot / 0.6)) }));
      }
    }
    c.restore();
  }

  // The star itself.
  const edges = sides.map((one) => scale * seen(phi, one.angle[0]).angle);
  const body = (r, from, to) => { // darker towards its rim, as the Sun is
    const light = c.createRadialGradient(x0, y0, 0, x0, y0, Math.max(r, 0.1));
    for (const [at, much] of [[0, 1.15], [0.6, 1.02], [0.88, 0.8], [1, 0.5]]) light.addColorStop(at, shift(frame.D, theme, { light: much * (theme.light ? 0.6 : 1) }));
    c.beginPath();
    c.arc(x0, y0, r, from, to);
    c.closePath();
    c.fillStyle = light;
    c.fill();
  };
  if (same) body(edges[0], 0, 2 * Math.PI);
  else {
    body(edges[0], Math.PI / 2, (3 * Math.PI) / 2);
    body(edges[1], -Math.PI / 2, Math.PI / 2);
  }
  const text = tight ? 11 : 12;
  if (!same) {
    const ends = Math.max(...edges) + 6;
    polyline(c, [[x0, 0], [x0, y0 - ends]], theme.soft, 1, [3, 5]);
    polyline(c, [[x0, y0 + ends], [x0, high]], theme.soft, 1, [3, 5]);
    inside(c, theme, NAMES.patch, x0 - 10, high - 12, w, { align: "right", size: text });
    label(c, theme, NAMES.exact, x0 + 10, high - 12, { size: text });
  } else inside(c, theme, NAMES[params.show], 12, high - 12, w, { size: text, colour: theme.soft });

  // Where the galaxy would be seen without the star, while a hand has it.
  if (state.hands && keep.held) disc(c, x0 + scale * size * gx, y0 - scale * size * gy, 7, null, theme.strong, 1.5);

  // How large all this is, and a word if the correction is not to be trusted.
  const bar = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].findLast((d) => d * DEGREE * scale < w * 0.2) ?? 0.1;
  const long = bar * DEGREE * scale;
  polyline(c, [[w - 14 - long, 18], [w - 14, 18]], theme.ink, 1.5);
  for (const x of [w - 14 - long, w - 14]) polyline(c, [[x, 14], [x, 22]], theme.ink, 1.5);
  c.font = `${text}px ${SANS}`;
  inside(c, theme, `${bar}°`, w - 14 - long / 2, 37, w, { align: "center", size: text, colour: theme.ink });
  if (params.speed && !tight) key(c, theme, [w - 132, 52, 118]);
  if (params.show !== "none" && params.show !== "exact") doubt(c, theme, w, frame.off, "Next to the star");
}
