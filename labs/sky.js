// All the sky as a ship sees it that speeds up at a steady pull: the stars crowd ahead, turn blue and brighten there, redden and fade behind.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import { key, shift } from "./kit/shift.js";
import { rail, railHand } from "./parts/slice.js";
import { YEARS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const STARS = 1000;
const RINGS = [30, 60, 90, 120, 150]; // degrees from dead ahead, at rest
const DEGREE = Math.PI / 180;
const SUN = 5800; // kelvin, near enough

/** The angle from dead ahead at which a ship at rapidity `phi` sees what stands at `angle` for one at rest, and the light's Doppler factor. */
export function seenAt(phi, angle) {
  const { n, D } = SR.optics.aberrate([phi, 0, 0], [Math.cos(angle), Math.sin(angle), 0]);
  return { angle: Math.atan2(Math.hypot(n[1], n[2]), n[0]), D };
}

class Sky {
  t = 0;
  constructor(params, random) {
    // Evenly over the sphere, and with many more faint stars than bright ones, as in any even spread of stars in space.
    this.stars = Float64Array.from(Array.from({ length: STARS }, () => {
      const [z, a] = [2 * random() - 1, 2 * Math.PI * random()];
      const r = Math.sqrt(1 - z * z);
      return [z, r * Math.cos(a), r * Math.sin(a)];
    }).flat());
    this.flux = Float64Array.from({ length: STARS }, () => (random() * 0.985 + 0.015) ** (-2 / 3));
    this.set(params);
  }
  set(params) {
    const share = this.params ? this.t / this.end : 0;
    this.params = params;
    this.a = params.pull * SR.units.G_PER_YEAR;
    this.t = share * this.end;
    return true;
  }
  get end() { return Math.atanh(this.params.top) / this.a; }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const phi = this.a * this.t;
    const out = SR.optics.aberrateMany([phi, 0, 0], this.stars);
    let ahead = 0;
    for (let i = 0; i < out.length; i += 4) if (out[i] > 0) ahead++;
    const front = seenAt(phi, 0);
    return {
      // The proper acceleration a is in inverse years. Integrate dt/dτ = cosh(aτ) from rest.
      t: this.t, home: Math.sinh(phi) / this.a, phi, speed: Math.tanh(phi), clockRate: 1 / Math.cosh(phi),
      seen: out, stars: this.stars, flux: this.flux, half: seenAt(phi, Math.PI / 2).angle, ahead: ahead / STARS,
      D: front.D, bright: SR.optics.searchlight(front.D).pointFlux, rings: RINGS.map((r) => seenAt(phi, r * DEGREE)), share: this.t / this.end,
    };
  }
}
const place = ({ w, h, room, params }) => {
  const small = w < 560;
  const bottom = h - room - (small ? 34 : 38);
  const legendY = !small && w < 610 ? 56 : 12;
  const legend = params.count === "links" && w >= 240 && bottom >= legendY + 50;
  const top = legend ? legendY + 14 : 6;
  const clocks = bottom >= 155 && w >= 260;
  const height = Math.max(0, bottom - top - (clocks ? 27 : 6));
  const r = Math.max(Math.min(height / 2, w / 2 - 10), 20);
  return { small, clocks, legend, legendY, r, x0: w / 2, y0: top + height / 2, rail: { x0: w * 0.2, x1: w * 0.8, y: bottom + (small ? 17 : 19) } };
};

export default define({
  name: "sky",
  title: "The sky at nearly the speed of light",
  tab: "Sky at speed",
  line: "Speed up, and the stars crowd together ahead of you.",
  backends: ["js"],
  params: {
    top: range("Maximum speed", [0.5, 0.99, 0.01], 0.95, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$ (rapidity ${Math.atanh(v).toFixed(2)})` }),
    pull: range("Pull of the engine", [0.5, 3, 0.1], 1, { of: "pull", text: (v) => `${v.toFixed(1)} g` }),
    count: choice("What to show", [["all", "All of it"], ["links", "Compare directions"], ["place", "Only where stars are"], ["light", "Only what light does"]], "all", { look: true }),
    rings: choice("Circles that stay with the stars", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "Half the speed of light": { top: 0.5 },
    "$0.95\\,c$": { top: 0.95 },
    "$0.99\\,c$": { top: 0.99 },
  },
  units: YEARS,
  clock: { unit: "years aboard", real: { unit: "years aboard", of: "time", per: () => 1 }, pace: (p, run) => run.end / 10, rest: 2.5, step: 0.1 },
  still: (p) => (0.86 * Math.atanh(p.top)) / (p.pull * SR.units.G_PER_YEAR),
  simulate: (p, { random }) => new Sky(p, random),
  readings: ({ speed, phi, clockRate, t, home, D, bright, half, ahead }) => ({ speed, rapidity: phi, clockRate, aboard: t, home, D, bright, half: half / DEGREE, ahead }),

  pictures: { stage: canvas(draw, {
    hint: "Drag the handle along the trip.",
    label: "The whole sky as one round map. The middle is straight ahead and the rim straight behind. As the ship speeds up the stars draw together towards the middle, bluer and brighter there, redder and fainter elsewhere. In linked view, a fine line joins selected stars at rest to the directions in which the ship sees them. Drag the rail or press left and right to change rapidity and compare elapsed times.",
    cursor: "default",
    hand: {
      ...railHand((state) => place(state).rail, (share, state, view) => { view.pause(); view.seek(share * view.end); }),
      key(key, { frame }, view) {
        const to = { Home: 0, End: 1, ArrowLeft: frame.share - 0.01, ArrowRight: frame.share + 0.01 };
        if (!Object.hasOwn(to, key)) return false;
        view.pause();
        view.seek(Math.min(1, Math.max(0, to[key])) * view.end);
        return true;
      },
    },
  }) },
  words: [
    STORY,
    "Walk through rain that falls straight down and it comes at you from the front. Light does the same, by a rule that keeps its speed. What was beside you is seen ahead, and at last nearly all the sky is.",
    "While you speed up the stars ahead shrink towards one point, as if you were backing away from them. It is what going forward looks like.",
    "Choose “Compare directions” to follow a sample of the same stars: an outlined point marks its direction at rest, and a filled point marks where its light comes from aboard the ship.",
  ],
  tell: ({ speed, phi, clockRate, D, bright, half, ahead, t, home }, params, say) => ({
    story: speed < 0.01
      ? "The ship is at rest. The stars are spread evenly, half of them ahead and half behind."
      : `At ${fast(say, speed)} everything that was ahead of you is within ${(half / DEGREE).toFixed(0)}° of dead ahead, and ${Math.round(100 * ahead)}% of the stars are in the front half of your sky.`,
    figure: [`${(half / DEGREE).toFixed(0)}°`, "from dead ahead is where you see what is really beside you"],
    rows: [
      ["Speed", fast(say, speed, 3)],
      ["Rapidity", `$${phi.toFixed(3)}$`],
      ["Ship-clock rate at this instant", `${clockRate.toFixed(3)} of the home-clock rate`],
      ["Elapsed time aboard", say(t, "time", `${t.toFixed(2)} years`)],
      ["Elapsed time in the home frame", say(home, "time", `${home.toFixed(2)} years`)],
      ["Pitch of light from ahead", `${D.toFixed(2)}×`],
      ["A star like the Sun ahead looks", `${(Math.round((SUN * D) / 10) * 10).toLocaleString("en-AU")} K hot`],
      ["and brighter by", `${bright.toFixed(1)}×`],
    ],
  }),
  notes: [
    ["What is computed", "SRKit gives, for each of 1,000 stars, the direction in which the ship sees it and the Doppler factor $D$ of its light. A star is a point, so the light that it sends the ship goes up as $D^2$, and that sets the size of its dot. The picture gets used to the light as an eye does, so sizes compare the stars with each other, and the panel has the true factor. Its colour is $D$, as in every lab here."],
    ["The map", "Distance from the middle is the angle from dead ahead, so the whole sky fits on one disc. The circles are 30° apart for a ship at rest, and go with the stars. In linked view, fine lines connect selected rest-frame directions (outlined points) to their aberrated directions aboard (filled points). Comparison markers stay visible even when the light is too faint to draw as a star."],
    ["Rapidity and clocks", "The speed control shows a fraction of light speed and also gives rapidity $\\phi=\\mathrm{artanh}(v/c)$, which adds along a straight line. At the current instant the ship's clock runs at $1/\\gamma=\\sqrt{1-(v/c)^2}$ times the home-clock rate. Drag the rail to compare the years elapsed on board and in the home frame. The clock rate changes as the ship accelerates."],
    ["What is left out", "The stars are made up and all alike, at every distance in the same numbers. Nobody's eye sees all the sky at once, or all colours of light: a real star's light would leave the visible at one end while other light came in at the other. The glow of the early universe is not drawn."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w } = state;
  const { small, clocks, legend, legendY, r, x0, y0, rail: at } = place(state);
  const { seen, stars, flux, speed, share } = frame;
  const still = params.count === "light"; // the light as it is at speed, and the places as if they stayed
  const rings = frame.rings.map((one, i) => (still ? { ...one, angle: RINGS[i] * DEGREE } : one));
  const go = (n0, n1, n2) => { // the angle from dead ahead as a distance from the middle
    const across = Math.hypot(n1, n2);
    const far = (r * Math.atan2(across, n0)) / Math.PI;
    return across < 1e-12 ? [x0, y0] : [x0 + (far * n1) / across, y0 - (far * n2) / across];
  };
  disc(c, x0, y0, r, theme.light ? theme.veil(0.05) : null, theme.rule, 1.2);
  if (params.count === "links") {
    // Keep the same star identity on both ends. A sparse subset makes the
    // correspondence readable without hiding the full transformed starfield.
    for (let k = 7; k < STARS; k += 29) {
      const [sx, sy] = go(stars[3 * k], stars[3 * k + 1], stars[3 * k + 2]);
      const [vx, vy] = go(seen[4 * k], seen[4 * k + 1], seen[4 * k + 2]);
      polyline(c, [[sx, sy], [vx, vy]], theme.veil(0.32), 0.8);

    }
  }
  const size = Math.min(1.45, r / 240 + 0.35);
  const exposure = params.count === "place" ? 1 : frame.D ** -0.75; // as an eye gets used to the light, or the stars ahead would run together
  for (let i = 0, k = 0; i < seen.length; i += 4, k++) {
    const D = params.count === "place" ? 1 : seen[i + 3];
    const light = flux[k] * D * D;
    // What is too faint to draw as a smaller dot is drawn fainter.
    const dot = Math.sqrt(light) * 0.62 * size * exposure;
    const [x, y] = still ? go(stars[3 * k], stars[3 * k + 1], stars[3 * k + 2]) : go(seen[i], seen[i + 1], seen[i + 2]);
    if (dot < 0.12) continue;
    disc(c, x, y, Math.min(Math.max(dot, 0.7), 5.5), shift(D, theme, { alpha: Math.min(1, Math.max(0.12, (dot / 0.7) ** 2)) }));
  }
  if (params.rings === "yes") {
    rings.forEach(({ angle, D }, i) => {
      const beside = RINGS[i] === 90;
      disc(c, x0, y0, (r * angle) / Math.PI, null, params.count === "place" ? (beside ? theme.soft : theme.line) : shift(D, theme, { alpha: beside ? 0.9 : 0.4 }), beside ? 1.6 : 1);
    });
  }
  const text = small ? 11 : 12;
  if (params.rings === "yes") {
    const beside = rings[RINGS.indexOf(90)];
    inside(c, theme, speed < 0.01 || still ? "beside you" : "really beside you", x0, y0 + (r * beside.angle) / Math.PI + 14, w, { align: "center", size: text, colour: theme.ink });
  }
  if (params.count === "links") {
    // Keep comparison markers visible independently of the physical brightness threshold.
    for (let k = 7; k < STARS; k += 29) {
      const [sx, sy] = go(stars[3 * k], stars[3 * k + 1], stars[3 * k + 2]);
      const [vx, vy] = go(seen[4 * k], seen[4 * k + 1], seen[4 * k + 2]);
      disc(c, sx, sy, 3.2, null, theme.soft, 1.2);
      disc(c, vx, vy, 1.8, theme.ink, theme.paper, 0.6);
    }
  }
  polyline(c, [[x0 - 5, y0], [x0 + 5, y0]], theme.ink, 1);
  polyline(c, [[x0, y0 - 5], [x0, y0 + 5]], theme.ink, 1);
  if (!small) {
    label(c, theme, "middle: ahead", 12, 20, { size: 12, colour: theme.soft });
    label(c, theme, "rim: behind", 12, 38, { size: 12, colour: theme.soft });
    if (params.count !== "place") key(c, theme, [w - 132, 14, 118]);
  }
  if (legend) {
    const y = legendY;
    disc(c, x0 - 96, y, 3.2, null, theme.soft, 1.2);
    label(c, theme, "direction at rest", x0 - 88, y + 4, { size: 11, colour: theme.soft });
    disc(c, x0 + 13, y, 1.8, theme.ink, theme.paper, 0.6);
    label(c, theme, "seen aboard", x0 + 21, y + 4, { size: 11, colour: theme.soft });
  }
  if (clocks) {
    const y = at.y - (small ? 27 : 30), font = { size: small ? 11 : 13 };
    const gap = Math.min(w / 3, 150);
    label(c, theme, `Aboard ${frame.t.toFixed(2)} y`, x0 - gap, y, { ...font, align: "center" });
    label(c, theme, `Home ${frame.home.toFixed(2)} y`, x0 + gap, y, { ...font, align: "center" });
    label(c, theme, `${w < 330 ? "φ" : "Rapidity"} ${frame.phi.toFixed(2)}`, x0, y, { ...font, align: "center", colour: theme.soft });
  }
  c.font = `12px ${SANS}`;
  rail(c, state, at, share, ["at rest", `${params.top.toFixed(2)} c`]);
}
