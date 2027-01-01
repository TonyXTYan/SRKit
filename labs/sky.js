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
// A small stable subset of the same seeded stars, in both coordinate views.
const LINKED = Array.from({ length: 35 }, (_, i) => 7 + 29 * i);
const degrees = (n0, n1, n2) => Math.atan2(Math.hypot(n1, n2), n0) / DEGREE;
const followed = (frame, params) => {
  const k = LINKED[(params.star ?? 1) - 1];
  const { stars, seen } = frame;
  return {
    rest: degrees(stars[3 * k], stars[3 * k + 1], stars[3 * k + 2]),
    aboard: degrees(seen[4 * k], seen[4 * k + 1], seen[4 * k + 2]),
    D: seen[4 * k + 3],
  };
};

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
/** Reserve the rail and its labels first, then fit the complete angular maps. */
export const skyLayout = ({ w, h, room = 0, head = 0, params }) => {
  const small = w < 560;
  const available = Math.max(0, h - room);
  const bottom = Math.max(0, available - (small ? 34 : 38));
  const links = params.count === "links";
  const paired = links && w >= 680 && bottom - head >= 220;
  const legendY = head + (!small ? 54 : 12);
  const legend = links && w >= 240 && bottom >= legendY + 50;
  const mapKey = small && w >= 200 && bottom - head >= 135;
  const top = head + (legend ? legendY - head + (mapKey ? 30 : 14) : small ? (mapKey ? 24 : 6) : 44);
  const clocks = bottom - head >= 155 && w >= 260;
  const mapBottom = bottom - (clocks ? 27 : 6);
  const height = Math.max(0, mapBottom - top);
  const r = Math.max(0, Math.min(height / 2 - 8, w / (paired ? 4 : 2) - 10));
  const railY = bottom + (small ? 17 : 19);
  // rail() draws a 13px hover/held halo plus stroke. Reserve its full radius and
  // keep it clear of the top controls and any room reserved below the drawing.
  const rail = { x0: Math.max(56, w * 0.2), x1: Math.min(w - 62, w * 0.8),
    y: railY - 14 >= head && railY + 14 <= available && w >= 200 ? railY : -100 };
  return { small, clocks, legend, legendY, mapKey, paired, r, x0: w / 2, restX: paired ? w / 4 : w / 2,
    shipX: paired ? 3 * w / 4 : w / 2, y0: top + height / 2, mapBottom, bottom, rail, available };
};
const place = skyLayout;

export default define({
  name: "sky",
  title: "The sky at nearly the speed of light",
  tab: "Sky at speed",
  line: "Speed up, and the stars crowd together ahead of you.",
  backends: ["js"],
  params: {
    top: range("Maximum speed", [0.5, 0.99, 0.01], 0.95, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$ (rapidity ${Math.atanh(v).toFixed(2)})` }),
    pull: range("Pull of the engine", [0.5, 3, 0.1], 1, { of: "pull", text: (v) => `${v.toFixed(1)} g` }),
    count: choice("What to show", [["all", "All of it"], ["links", "Compare directions"], ["place", "Only where stars are"], ["light", "Only what light does"]], "links", { look: true }),
    star: range("Follow a linked star", [1, LINKED.length, 1], 1, { whole: true, look: true, when: (p) => p.count === "links", text: (v) => `Star ${v}` }),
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
  readings: (frame, params) => {
    const { speed, phi, clockRate, t, home, D, bright, half, ahead } = frame;
    const probe = followed(frame, params);
    return { speed, rapidity: phi, clockRate, aboard: t, home, D, bright, half: half / DEGREE, ahead,
      selectedStar: params.star, selectedRestAngle: probe.rest, selectedAboardAngle: probe.aboard, selectedD: probe.D };
  },

  pictures: { stage: canvas(draw, {
    // The shared floating hint sits over the rail on a narrow picture. Put the words
    // on the picture itself, above the map, and keep the rail visible from the start.
    hint: null,
    label: "The whole sky as one round map. The middle is straight ahead and the rim straight behind. As the ship speeds up the stars draw together towards the middle, bluer and brighter there, redder and fainter elsewhere. In comparison view the same stars are marked at rest and aboard, side by side where room permits. The highlighted linked star can be selected in the settings. Drag the rail or press left and right to change rapidity and compare elapsed times; Home and End go to the start and the maximum speed.",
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
    "Drag the rail from rest towards maximum speed, or use the Left and Right arrows while the picture has focus. Home and End go to the two ends.",
    "Walk through rain that falls straight down and it comes at you from the front. Light does the same, by a rule that keeps its speed. What was beside you is seen ahead, and at last nearly all the sky is.",
    "While you speed up the stars ahead shrink towards one point, as if you were backing away from them. It is what going forward looks like.",
    "Compare directions starts with the same stars at rest and aboard: an outlined point marks its direction at rest, and a filled point marks where its light comes from aboard the ship.",
    "Try this: drag the trip back to rest, choose a linked star, and predict where it will appear at the maximum speed. Drag to the far end and compare the angles and Doppler factor. Then choose another star and see whether its light is blue- or redshifted.",
  ],
  tell: (frame, params, say) => {
    const { speed, phi, clockRate, D, bright, half, ahead, t, home } = frame;
    const probe = params.count === "links" ? followed(frame, params) : null;
    const angles = probe ? `${probe.rest.toFixed(1)}° → ${probe.aboard.toFixed(1)}°` : "";
    const story = speed < 0.01
      ? params.count === "light"
        ? "The ship is at rest. Drag towards maximum speed to see the light change while the positions stay at rest."
        : params.count === "place"
        ? "The ship is at rest. Drag towards maximum speed to see the stars move while colour and brightness stay as at rest."
        : params.count === "links"
        ? "The ship is at rest. Drag towards maximum speed and compare the two directions."
        : "The ship is at rest. Drag towards maximum speed to see the stars move and their light change."
      : params.count === "light"
      ? "The positions are held at rest so that only the colour and brightness change."
      : params.count === "place"
      ? "Only the apparent directions change; colour and brightness are held as at rest."
      : `At ${fast(say, speed)} stars that were beside the ship are seen only ${(half / DEGREE).toFixed(0)}° from dead ahead; ${Math.round(100 * ahead)}% of the stars are in the front half of its sky.`;
    return {
      story,
      figure: probe ? [angles, `Star ${params.star}: direction at rest → aboard`]
        : params.count === "light" ? [`${D.toFixed(2)}×`, "Doppler factor for light from dead ahead"]
        : [`${(half / DEGREE).toFixed(0)}°`, "from dead ahead is where you see what is really beside you"],
      rows: [
        ["Speed", fast(say, speed, 3)],
        ["Rapidity", `$${phi.toFixed(3)}$`],
        ["Ship-clock rate at this instant", `${clockRate.toFixed(3)} of the home-clock rate`],
        ["Elapsed time aboard", say(t, "time", `${t.toFixed(2)} years`)],
        ["Elapsed time in the home frame", say(home, "time", `${home.toFixed(2)} years`)],
        ...(probe ? [
          [`Star ${params.star} Doppler factor`, `${probe.D.toFixed(3)}× (${probe.D < 0.9995 ? "redshift" : probe.D > 1.0005 ? "blueshift" : "unchanged to shown precision"})`],
          [`Star ${params.star} point-source flux ratio`, `${(probe.D ** 2).toFixed(3)}×`],
        ] : []),
        ...(params.count !== "place" ? [
          ["Pitch of light from ahead", `${D.toFixed(2)}×`],
          ["A star like the Sun ahead looks", `${(Math.round((SUN * D) / 10) * 10).toLocaleString("en-AU")} K hot`],
          ["and brighter by", `${bright.toFixed(1)}×`],
        ] : []),
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit gives, for each of 1,000 stars, the direction in which the ship sees it and the Doppler factor $D$ of its light. A star is a point, so the light that it sends the ship goes up as $D^2$, and that sets the size of its dot. The picture gets used to the light as an eye does, so sizes compare the stars with each other, and the panel has the true factor. Its colour is $D$, as in every lab here."],
    ["The map", "Distance from the middle is the angle from dead ahead, so the whole sky fits on one disc. The circles are 30° apart for a ship at rest, and go with the stars. The comparison view shows the same sampled stars at rest and aboard, side by side when there is room, or overlaid in a smaller picture. Fine lines connect matching outlined and filled points. Choose a linked star to highlight it and read its Doppler factor and point-source flux ratio, even when its light is too faint to draw."],
    ["Rapidity and clocks", "The speed control shows a fraction of light speed and also gives rapidity $\\phi=\\mathrm{artanh}(v/c)$, which adds along a straight line. At the current instant the ship's clock runs at $1/\\gamma=\\sqrt{1-(v/c)^2}$ times the home-clock rate. Drag the rail to compare the years elapsed on board and in the home frame. The clock rate changes as the ship accelerates."],
    ["What is left out", "The stars are made up and all alike, at every distance in the same numbers. Nobody's eye sees all the sky at once, or all colours of light: a real star's light would leave the visible at one end while other light came in at the other. The glow of the early universe is not drawn."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w } = state;
  const { small, clocks, legend, legendY, mapKey, paired, r, x0, restX, shipX, y0, mapBottom, bottom, rail: at } = place(state);
  const { seen, stars, flux, speed, share } = frame;
  const links = params.count === "links";
  const still = params.count === "light"; // the light as it is at speed, and the places as if they stayed
  const rings = frame.rings.map((one, i) => (still ? { ...one, angle: RINGS[i] * DEGREE } : one));
  const go = (centre, n0, n1, n2) => { // the angle from dead ahead as a distance from the middle
    const across = Math.hypot(n1, n2);
    const far = (r * Math.atan2(across, n0)) / Math.PI;
    return across < 1e-12 ? [centre, y0] : [centre + (far * n1) / across, y0 - (far * n2) / across];
  };
  // Do not force a minimum radius outside a short viewport (e.g. a landscape phone).
  // The normal controls and readouts are still available while the maps have no room.
  if (r < 18) {
    if (bottom - (state.head ?? 0) >= 18 && w >= 200) label(c, theme, "More height for the sky map", x0, (state.head ?? 0) + Math.min(bottom - (state.head ?? 0) - 5, 15), { size: 11, align: "center", colour: theme.soft });
    if (at.y >= 0) rail(c, state, at, share, ["at rest", `${params.top.toFixed(2)} c`]);
    return;
  }
  const restAt = (k) => go(restX, stars[3 * k], stars[3 * k + 1], stars[3 * k + 2]);
  const aboardAt = (k) => go(shipX, seen[4 * k], seen[4 * k + 1], seen[4 * k + 2]);
  const target = LINKED[(params.star ?? 1) - 1];
  const circles = paired ? [restX, shipX] : [shipX];
  for (const centre of circles) disc(c, centre, y0, r, theme.light ? theme.veil(0.05) : null, theme.rule, 1.2);
  if (links) {
    // Faint correspondence lines leave the selected star as the focus.
    for (const k of LINKED) if (k !== target) polyline(c, [restAt(k), aboardAt(k)], theme.veil(paired ? 0.13 : 0.25), 0.8);
  }
  const size = Math.min(1.45, r / 240 + 0.35);
  const exposure = params.count === "place" ? 1 : frame.D ** -0.75; // as an eye gets used to the light
  function starDot([x, y], D, k, adapted) {
    const light = flux[k] * D * D;
    const dot = Math.sqrt(light) * 0.62 * size * adapted;
    if (dot < 0.12) return;
    disc(c, x, y, Math.min(Math.max(dot, 0.7), 5.5), shift(D, theme, { alpha: Math.min(1, Math.max(0.12, (dot / 0.7) ** 2)) }));
  }
  for (let i = 0, k = 0; i < seen.length; i += 4, k++) {
    if (paired) starDot(restAt(k), 1, k, 1);
    const D = params.count === "place" ? 1 : seen[i + 3];
    starDot(still ? restAt(k) : aboardAt(k), D, k, exposure);
  }
  if (params.rings === "yes") {
    if (paired) RINGS.forEach((angle, i) => disc(c, restX, y0, r * angle / 180, null, i === 2 ? theme.soft : theme.line, i === 2 ? 1.6 : 1));
    rings.forEach(({ angle, D }, i) => {
      const beside = RINGS[i] === 90;
      disc(c, shipX, y0, (r * angle) / Math.PI, null, params.count === "place" ? (beside ? theme.soft : theme.line) : shift(D, theme, { alpha: beside ? 0.9 : 0.4 }), beside ? 1.6 : 1);
    });
    if (r >= 45) {
      const beside = rings[RINGS.indexOf(90)];
      const y = Math.min(mapBottom - 7, y0 + (r * beside.angle) / Math.PI + 14);
      inside(c, theme, speed < 0.01 || still ? "beside you" : "really beside you", shipX, y, w, { align: "center", size: small ? 11 : 12, colour: theme.ink });
    }
  }
  if (links) {
    // Keep comparison markers visible independently of physical brightness. The extra
    // accent halo identifies one star in both views, and the same star goes in the readout.
    polyline(c, [restAt(target), aboardAt(target)], theme.strong, 1.5);
    for (const k of LINKED) {
      const [sx, sy] = restAt(k), [vx, vy] = aboardAt(k);
      disc(c, sx, sy, 3.2, null, theme.soft, 1.2);
      disc(c, vx, vy, 1.8, theme.ink, theme.paper, 0.6);
    }
    for (const [x, y] of [restAt(target), aboardAt(target)]) disc(c, x, y, 6, null, theme.strong, 1.8);
  }
  for (const centre of circles) {
    polyline(c, [[centre - 5, y0], [centre + 5, y0]], theme.ink, 1);
    polyline(c, [[centre, y0 - 5], [centre, y0 + 5]], theme.ink, 1);
  }
  if (!small) {
    const top = state.head ?? 0;
    label(c, theme, "middle: ahead", 12, top + 20, { size: 12, colour: theme.soft });
    label(c, theme, at.y >= 0 ? "rim: behind · drag the rail" : "rim: behind", 12, top + 38, { size: 12, colour: theme.soft });
    if (paired) {
      label(c, theme, "At rest", restX, top + 20, { size: 13, align: "center" });
      label(c, theme, "Aboard", shipX, top + 20, { size: 13, align: "center" });
    }
    if (params.count !== "place") key(c, theme, [w - 132, top + 14, 118]);
  }
  if (legend) {
    const y = legendY;
    disc(c, x0 - 96, y, 3.2, null, theme.soft, 1.2);
    label(c, theme, "direction at rest", x0 - 88, y + 4, { size: 11, colour: theme.soft });
    disc(c, x0 + 13, y, 1.8, theme.ink, theme.paper, 0.6);
    label(c, theme, "seen aboard", x0 + 21, y + 4, { size: 11, colour: theme.soft });
    if (w >= 680) label(c, theme, `Star ${params.star} · D ${followed(frame, params).D.toFixed(3)}×`, x0 + 106, y + 4, { size: 11, colour: theme.strong });
    else if (w >= 390) label(c, theme, `Star ${params.star}`, x0 + 106, y + 4, { size: 11, colour: theme.strong });
  }
  if (mapKey) label(c, theme, at.y >= 0 ? (w >= 260 ? "Drag the rail · centre ahead · rim behind" : "Drag the rail · centre ahead") : "Centre: ahead", x0, legend ? legendY + 18 : (state.head ?? 0) + 15, { size: 11, align: "center", colour: theme.soft });
  if (clocks) {
    const y = at.y - (small ? 27 : 30), font = { size: small ? 11 : 13 };
    const gap = Math.min(w / 3, 150);
    label(c, theme, `Aboard ${frame.t.toFixed(2)} y`, x0 - gap, y, { ...font, align: "center" });
    label(c, theme, `Home ${frame.home.toFixed(2)} y`, x0 + gap, y, { ...font, align: "center" });
    label(c, theme, `Rate ${frame.clockRate.toFixed(2)}×`, x0, y, { ...font, align: "center", colour: theme.soft });
  }
  c.font = `12px ${SANS}`;
  if (at.y >= 0) rail(c, state, at, share, ["at rest", `${params.top.toFixed(2)} c`]);
}
