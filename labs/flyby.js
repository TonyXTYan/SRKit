// A die, a ball or a row of dice that goes past a camera at nearly the speed of light: what the camera sees, against what is measured.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import { key, lit, shift } from "./kit/shift.js";
import { camera, going, measured, seen, shape } from "./parts/solid.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const EYE = [0, 0, 0];
const REACH = 2.2; // how far along its track it is followed on either side, in distances of the track
const DEGREE = Math.PI / 180;

/** The clock of the camera when it sees the middle at `x` on a track `far` away. */
const when = (x, speed, far) => x / speed + Math.hypot(x, far);

/** All that there is at one moment of the camera's clock `T`. */
export function moment({ speed, far, what }, T) {
  const it = shape(what);
  const body = going(speed, [0, far, 0]);
  const middle = seen(body, [0, 0, 0], T, EYE);
  const [X] = middle.at;
  const D = middle.D[0];
  const w = [Math.atanh(speed), 0, 0];
  const long = Math.hypot(...X);
  const out = X.map((v) => -v / long); // from it to the camera, as the camera's frame has the light's way
  const own = SR.optics.aberrate(w.map((v) => -v), out).n; // and as its own frame has it
  const angle = (n) => Math.atan2(-n[0], -n[1]);
  const now = SR.body.pointAt(body, [0, 0, 0], T).X;
  return {
    T, X, D, now, left: middle.t[0], points: seen(body, it.flat, T, EYE),
    turned: angle(own) - angle(out), gamma: Math.cosh(w[0]),
    seenSpeed: speed / (1 + speed * (X[0] / long)), // how fast the picture of it moves along the track
    bright: SR.optics.searchlight(D).surfaceBrightness,
  };
}

class Flyby {
  t = 0;
  constructor(params) { this.#open(params); }
  #open(params) {
    this.params = params;
    this.from = when(-REACH * params.far, params.speed, params.far);
  }
  get end() { return when(REACH * this.params.far, this.params.speed, this.params.far) - this.from; }
  set(params) {
    const share = this.t / this.end;
    this.#open(params);
    this.t = share * this.end;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { points, ...rest } = moment(this.params, this.from + this.t);
    const flat = measured(going(this.params.speed, rest.now), shape(this.params.what).points, 0).map((p) => p.map((v, i) => v - rest.now[i]));
    return { ...rest, points, flat };
  }
}

export default define({
  name: "flyby",
  title: "A die at nearly the speed of light",
  tab: "Fast die",
  line: "It is measured squashed. It is seen turned, and shows the side it is leaving behind.",
  backends: ["js"],
  params: {
    speed: range("Speed", [0.02, 0.99, 0.01], 0.9, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    what: choice("What goes past", [["die", "A die"], ["ball", "A ball"], ["row", "Five dice"]], "die"),
    ghost: choice("The dashed outline is", [["flat", "As it is measured"], ["turned", "At rest, but turned"], ["none", "Left out"]], "flat", { look: true }),
    paint: choice("Colour", [["shift", "Doppler shift"], ["beam", "And brightness"], ["plain", "Plain"]], "shift", { look: true }),
    follow: choice("The camera", [["yes", "Turns with it"], ["no", "Looks straight ahead"]], "yes", { look: true }),
    far: range("Distance of its track", [2, 12, 0.5], 4, { text: (v) => `${v} edges` }),
  },
  presets: {
    "A train of dice": { what: "row", speed: 0.9, follow: "yes", far: 5 },
    "The ball stays round": { what: "ball", speed: 0.95, ghost: "flat", follow: "yes" },
    "Only turned": { what: "die", speed: 0.7, ghost: "turned", far: 12, follow: "yes" },
  },
  units: SECONDS,
  clock: { unit: "s", pace: (p, run) => run.end / 9, rest: 1 },
  still: ({ speed, far }) => when(0, speed, far) - when(-REACH * far, speed, far),
  simulate: (p) => new Flyby(p),
  readings: ({ D, turned, gamma, seenSpeed, bright, X, now, left, T }) => ({ D, turned: turned / DEGREE, gamma, seenSpeed, bright, x: X[0], now: now[0], light_age: T - left }),

  pictures: { stage: canvas(draw, {
    label: "A die flies past above a track with sleepers. It is drawn where the light of each of its points left it. A small map from above shows where it is seen and where it is by now.",
  }) },
  scrub: { label: "Camera's clock", step: 0.01, text: (t) => `${t.toFixed(2)} s` },

  words: [
    STORY,
    "A camera takes in light that arrives together, and light from the far parts of a die left earlier, when the die was further back. That stretches the picture along the way it goes, by just as much as makes a contracted die look like a whole one that is turned.",
    "On a die opposite sides add up to seven. The one is in front and the six at the back.",
  ],
  tell: ({ D, turned, gamma, seenSpeed, bright, X, T, left }, { speed, what, far }, say) => {
    const side = X[0] < -0.35 * far ? "coming" : X[0] < 0.35 * far ? "beside" : "going";
    return {
      story: what === "ball"
        ? `A ball is measured ${gamma.toFixed(2)} times thinner than it is long, and yet its outline stays a circle at any speed. Its pattern shows that it is seen turned.`
        : side === "coming"
          ? `It comes in a rush: its picture moves at ${fast(say, seenSpeed, 1)}, because it follows close behind its own light. Its light arrives ${D.toFixed(2)} times as high in pitch.`
          : side === "beside"
            ? `Right beside the camera, and the six on its back is in full view. It is seen turned by ${(turned / DEGREE).toFixed(0)}°, not squashed.`
            : `Going away, its picture crawls at ${fast(say, seenSpeed)} and its light arrives at ${D.toFixed(2)} of its pitch. You see its back.`,
      figure: [`${(turned / DEGREE).toFixed(0)}°`, "is how far it is seen turned"],
      rows: [
        ["Length it is measured to have", `${(1 / gamma).toFixed(3)} of its own`],
        ["Speed of its picture", fast(say, seenSpeed)],
        ["Doppler factor", D.toFixed(3)],
        ["Brightness of its surface", `${bright >= 100 ? bright.toFixed(0) : bright.toPrecision(3)}×`],
        ["Age of the light", `${(T - left).toFixed(2)} s`],
        ["Since then it has gone on by", `${(speed * (T - left)).toFixed(2)} edges`],
      ],
    };
  },
  leavesOut: "Shadows, and any light but its own: every patch shines alike. It doesn't turn, bend or speed up on its way.",
  notes: [
    ["What is computed", "The die is cut into patches. For each corner SRKit finds the one place on its way from which light reaches the camera now, and the Doppler factor of that light. The picture is the ordinary perspective of those places. The dashed outline is where all points are at one instant, moved to where the die is seen."],
    ["How exact “turned” is", "The rays that reach the camera are those that a die at rest would send in another direction, so a small or distant die looks exactly like one at rest that is turned (Terrell and Penrose, 1959). Near the camera its edges also bend. Pick “At rest, but turned” and move the track away to see the two agree."],
    ["Units and colours", "Lengths are in edges of the die, and light covers one edge in a second. Colour is the Doppler factor on a scale of its own. With “And brightness” each patch is as bright as D⁴ says, which is right for the whole of its light and not for one colour, on a scale of powers of ten."],
  ],
});

/** Light and dark of a side, so that a die looks like a solid thing. */
const SHADE = [0.94, 0.78, 1, 0.8, 1.12, 0.7, 1];

function draw(c, state) {
  const { frame, params, theme, w, h, room } = state;
  const it = shape(params.what);
  const { X, now, points, flat, D, turned } = frame;
  const small = w < 560;
  const follow = params.follow === "yes";
  const look = camera(EYE, follow ? [X[0], X[1], 0] : [0, 1, 0]);
  const high = h - room;
  const zoom = follow ? 0.4 * Math.min(high, w * 0.8) * params.far * 0.9 / (params.what === "row" ? 1.9 : 1) : Math.min(w / 3.4, high * 1.2);
  const [cx, cy] = [w / 2, high * (follow ? 0.5 : 0.55)];
  const place = (P) => {
    const [a, b, z] = look(P);
    return z > 0.05 ? [cx + a * zoom, cy - b * zoom] : null;
  };
  const line = (P, Q, style, width, dash) => {
    const [a, b] = [place(P), place(Q)];
    if (a && b) polyline(c, [a, b], style, width, dash);
  };

  // The track, which is at rest: rails and sleepers an edge apart.
  const { far } = params;
  const low = -0.85;
  const [first, last] = [-Math.ceil(REACH * far) - 3, Math.ceil(REACH * far) + 3];
  for (let x = first; x <= last; x++) line([x, far - 0.5, low], [x, far + 0.5, low], x % 5 ? theme.line : theme.rule, 1);
  for (const y of [far - 0.4, far + 0.4]) for (let x = first; x < last; x++) line([x, y, low], [x + 1, y, low], theme.rule, 1.2);

  // The thing itself, patch by patch: what faces the camera goes round the right way in the picture. Of several, the far ones first.
  const at = points.at.map(place);
  const paint = (face) => {
    let [d, n] = [0, 0];
    for (const i of face.corners) { d += Math.log(points.D[i]); n++; }
    const own = Math.exp(d / n);
    const usual = params.paint === "beam" ? Math.min(Math.max(0.6 + 0.16 * Math.log10(SR.optics.searchlight(own).surfaceBrightness), 0.14), 0.92) : 0.7;
    return lit(params.paint === "plain" ? 1 : own, usual * SHADE[face.side] * (face.dim ? 0.72 : 1));
  };
  const fill = (corners, style, edge) => {
    const p = corners.map((i) => at[i]);
    if (p.some((q) => !q)) return;
    let area = 0;
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i], p[(i + 1) % p.length]];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area >= 0) return;
    c.beginPath();
    p.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y));
    c.closePath();
    c.fillStyle = style;
    c.fill();
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = 0.8;
      c.stroke();
    }
  };
  const bodies = [...new Set(it.faces.map(({ body }) => body))].sort((a, b) => Math.hypot(b[0] + X[0], far) - Math.hypot(a[0] + X[0], far));
  for (const body of bodies) {
    for (const face of it.faces) {
      if (face.body !== body) continue;
      const style = face.mark ? theme.paper : paint(face);
      fill(face.corners, style, face.mark ? null : style);
    }
  }
  if (params.what !== "ball") for (const { corners } of it.lines) fill(corners, "rgb(0 0 0 / 0)", theme.paper);

  // In grey, over it: the same thing as it is at one instant, or at rest and turned, in the place where this one is seen.
  if (params.ghost !== "none") {
    const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
    const ghost = (i) => {
      const [x, y, z] = params.ghost === "flat" ? flat[i] : [cos * it.points[i][0] - sin * it.points[i][1], sin * it.points[i][0] + cos * it.points[i][1], it.points[i][2]];
      return place([x + X[0], y + X[1], z + X[2]]);
    };
    const style = theme.strong;
    if (params.what === "ball") {
      const rim = outline(it.points.map((_, i) => ghost(i)).filter(Boolean));
      polyline(c, [...rim, rim[0]], style, 1.6, [6, 5]);
    } else {
      for (const { corners } of it.lines) {
        const p = corners.map(ghost);
        if (p.every(Boolean)) polyline(c, [...p, p[0]], style, 1.3, [6, 5]);
      }
    }
  }

  // The map from above: the track, the camera, the light that arrives now, and where the thing is by now.
  const wide = small ? 150 : 250;
  const scale = wide / (2 * REACH * far + 2);
  const [mx, my] = [w - wide / 2 - (small ? 10 : 24), (small ? 12 : 22)];
  const tall = far * scale;
  const top = ([x, y]) => [mx + x * scale, my + 16 + (far - y) * scale];
  c.fillStyle = theme.sheer(0.7);
  c.fillRect(mx - wide / 2 - 6, my - 6, wide + 12, tall + 48);
  polyline(c, [top([-REACH * far - 1, far]), top([REACH * far + 1, far])], theme.rule, 1);
  const eye = top([0, 0]);
  polyline(c, [top(X), eye], shift(D, theme), 1.8);
  const s = Math.max(4, 0.5 * scale);
  const inMap = Math.abs(now[0]) <= REACH * far + 1;
  if (inMap) {
    const [x, y] = top(now);
    c.strokeStyle = theme.ink;
    c.lineWidth = 1.3;
    c.strokeRect(x - s / frame.gamma, y - s, (2 * s) / frame.gamma, 2 * s);
    label(c, theme, "now", x, y - s - 5, { align: "center", size: 11, colour: theme.soft });
  }
  disc(c, ...top(X), s, shift(D, theme));
  disc(c, ...eye, 3.5, theme.strong);
  if (!inMap || Math.abs(top(X)[0] - top(now)[0]) > 34) label(c, theme, "seen", top(X)[0], top(X)[1] - s - 5, { align: "center", size: 11, colour: shift(D, theme) });
  label(c, theme, "camera", eye[0], eye[1] + 16, { align: "center", size: 11, colour: theme.soft });

  c.font = `12px ${SANS}`;
  if (params.paint !== "plain") key(c, theme, [small ? 12 : 28, small ? 14 : 26, small ? 96 : 130]);
  if (params.ghost !== "none") inside(c, theme, params.ghost === "flat" ? "dashed: as it is measured" : `dashed: at rest, turned by ${(turned / DEGREE).toFixed(0)}°`, small ? 12 : 28, high - (small ? 8 : 16), w, { size: 12, colour: theme.soft });
}
/** The smallest outline round some points of the picture that bulges nowhere inwards. */
export function outline(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (q[1] - out.at(-2)[1]) - (out.at(-1)[1] - out.at(-2)[1]) * (q[0] - out.at(-2)[0]) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.toReversed())];
}
