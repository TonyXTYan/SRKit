// A die, a train, a wheel or a clock that goes past a camera at nearly the speed of light: what the camera sees against what is measured, why the two differ, and the same street from aboard.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { gentle } from "./kit/gentle.js";
import { key, shift } from "./kit/shift.js";
import { inside, label } from "./parts/draw.js";
import { mix, over } from "./parts/over.js";
import { into } from "./parts/slice.js";
import { going, measured, seen, shape } from "./parts/solid.js";
import { staged } from "./parts/stage.js";
import { LOW } from "./parts/things.js";
import { axes, find, scene } from "./parts/trace.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const REACH = 2.2; // how far along its track it is followed on either side, in distances of the track
const POSTS = 4; // edges from one clock in the street to the next
const STREET = 24; // and how far the street goes past somebody aboard, on either side
const DEGREE = Math.PI / 180;
const length = (v) => Math.hypot(...v);
const less = (a, b) => a.map((v, i) => v - b[i]);

/** Where a camera stands that goes round the middle of the track: `turn` and `height` in degrees, 0 and 0 being straight across from it and level with it. Never under the ground. */
export function eyeOf({ far, turn = 0, height = 0 }) {
  const [a, b] = [turn * DEGREE, height * DEGREE];
  if (!a && !b) return [0, 0, 0];
  return [-far * Math.sin(a) * Math.cos(b), far - far * Math.cos(a) * Math.cos(b), Math.max(far * Math.sin(b), LOW + 0.12)];
}
/** The clock of a camera straight across when it sees the middle at `x` on a track `far` away. */
const when = (x, speed, far) => x / speed + Math.hypot(x, far);

/** All that there is for the camera beside the track at one moment `T` of its clock. */
export function moment({ speed, far, what, turn, height }, T) {
  const it = shape(what);
  const eye = eyeOf({ far, turn, height });
  const body = going(speed, [0, far, 0]);
  const middle = seen(body, [0, 0, 0], T, eye);
  const [X] = middle.at;
  const D = middle.D[0];
  const w = [Math.atanh(speed), 0, 0];
  const sight = less(X, eye);
  const long = length(sight);
  const out = sight.map((v) => -v / long); // from it to the camera, as the camera's frame has the light's way
  const own = SR.optics.aberrate(w.map((v) => -v), out).n; // and as its own frame has it
  const angle = (n) => Math.atan2(-n[0], Math.hypot(n[1], n[2]));
  const now = SR.body.pointAt(body, [0, 0, 0], T).X;
  const from = SR.optics.boost(w, T, less(eye, [0, far, 0])).X[0]; // where the camera is along the thing's own length, for the thing
  return {
    T, X, D, now, eye, from, left: middle.t[0], points: seen(body, it.flat, T, eye),
    turned: angle(own) - angle(out), leaves: angle(own), gamma: Math.cosh(w[0]),
    seenSpeed: speed / (1 + speed * (sight[0] / long)), // how fast the picture of it moves along the track
    bright: SR.optics.searchlight(D).surfaceBrightness,
  };
}

const shareOf = ({ frame }) => (frame === "own" ? 1 : 0);
/**
 * The small map, from above, as the frame at `share` of the way from the camera's to the die's has it: where the die was when the light left it, where it is when the light gets to the camera, and where the camera
 * is then. Places along the track, by SRKit's boost of the two events. `thin` is how much shorter the die is along its way.
 */
export function above({ T, X, left, eye: [at] = [0] }, speed, share) {
  const u = Math.tanh(share * Math.atanh(speed));
  const own = Math.tanh((1 - share) * Math.atanh(speed));
  const [[sent, was], [got, eye]] = [into(u, [left, X[0]]), into(u, [T, at])];
  return { was, eye, now: was + own * (got - sent), thin: Math.sqrt(1 - own * own) };
}

/** Where somebody aboard is at their own time `tau`, the street's way: their event, and where they look from in their own frame. */
export function aboard({ speed, far, what, turn, height }, tau) {
  const { half } = shape(what);
  const away = 1.7 + 1.25 * half[0];
  const [a, b] = [turn * DEGREE, height * DEGREE];
  const own = [-away * Math.sin(a) * Math.cos(b), -away * Math.cos(a) * Math.cos(b), Math.max(away * Math.sin(b) + 0.15, LOW + 0.15)];
  const { t, X } = SR.optics.boost([-Math.atanh(speed), 0, 0], tau, own);
  const ahead = SR.optics.aberrate([Math.atanh(speed), 0, 0], [1, 0, 0]).D;
  const beside = SR.optics.aberrate([Math.atanh(speed), 0, 0], [0, 1, 0]);
  return { own, event: [t, X[0], X[1] + far, X[2]], ahead, beside: Math.acos(beside.n[0]), gamma: Math.cosh(Math.atanh(speed)) };
}
/** One photograph and the light that made it: when and where each ray left, and when it was taken. */
export function photograph({ speed, far, what, shot }) {
  const T = when(shot * far, speed, far);
  const params = { speed, far, what };
  const it = moment(params, T);
  const { rays } = shape(what);
  const t = rays.map((i) => it.points.t[i]);
  const [first, last] = [Math.min(...t), Math.max(...t)];
  return { ...it, first, last, from: first - 0.12 * (T - first), until: T + 0.28 * (T - first) };
}

class Flyby {
  t = 0;
  constructor(params) { this.#open(params); }
  #open(params) {
    const { far, speed, seat } = (this.params = params);
    this.photo = seat === "light" ? photograph(params) : null;
    if (seat === "light") [this.from, this.end] = [this.photo.from, this.photo.until - this.photo.from];
    else if (seat === "aboard") {
      const half = STREET / (speed * Math.cosh(Math.atanh(speed)));
      [this.from, this.end] = [-half, 2 * half];
    } else {
      this.from = when(-REACH * far, speed, far);
      this.end = when(REACH * far, speed, far) - this.from;
    }
  }
  set(params) {
    const same = params.seat === this.params.seat;
    const share = same ? this.t / this.end : params.seat === "light" ? 0 : 0.5; // it goes on where the thing is near
    this.#open(params);
    this.t = share * this.end;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { params } = this;
    const { seat, speed, far, what } = params;
    const now = this.from + this.t;
    if (seat === "aboard") return { seat, T: now, ...aboard(params, now), D: 1, x: speed * now * Math.cosh(Math.atanh(speed)) };
    const it = seat === "light" ? this.photo : moment(params, now);
    const flat = measured(going(speed, it.now), shape(what).points, 0).map((p) => less(p, it.now));
    return seat === "light" ? { ...it, seat, flat, at: now, left: it.left, gone: shape(what).rays.filter((i) => it.points.t[i] <= now).length } : { ...it, seat, flat };
  }
}

/** What each example starts from, so that none keeps what the one before it had changed. */
const PLAIN = { what: "die", speed: 0.9, far: 4, seat: "street", show: "pair", split: 0.5, paint: "plain", ghost: "none", follow: "yes", turn: 0, height: 8, zoom: 1, shot: 0, street: "yes", frame: "camera" };
const VIEWS = { street: { turn: 0, height: 8 }, aboard: { turn: 68, height: 18 }, light: { turn: 24, height: 38 } };
const isSeat = (...all) => (p) => all.includes(p.seat);
/** How low the camera can go: not under the ground, and above it where it watches the light. */
const lowest = ({ seat, far }) => (seat === "light" ? 4 : seat === "street" ? Math.max(-10, Math.ceil(Math.asin((LOW + 0.12) / far) / DEGREE)) : -10);
const degrees = (v) => `${Math.round(v)}°`;

export default define({
  name: "flyby",
  title: "A die at nearly the speed of light",
  tab: "Fast die",
  line: "It is measured squashed. It is seen turned, and shows the side it is leaving behind.",
  backends: ["js"],
  modes: "seat",
  groups: [["camera", "Camera"], ["colour", "Colour"], ["marks", "Lines"]],
  params: {
    speed: range("Speed", [0.02, 0.99, 0.01], 0.9, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    what: choice("What goes past", [["die", "A die"], ["ball", "A ball"], ["row", "Five dice"], ["train", "A train"], ["wheel", "A wheel"], ["clock", "A clock"], ["lattice", "A lattice"]], "die"),
    seat: choice("The camera", [["street", "Stands by the track"], ["aboard", "Rides along"], ["light", "Watches the light"]], "street", { brings: (seat) => VIEWS[seat] }),
    show: choice("The picture", [["pair", "Side by side"], ["wipe", "With a divider"], ["seen", "Only what is seen"], ["measured", "Only what is measured"]], "pair", { look: true, when: isSeat("street", "aboard") }),
    split: range("The divider", [0, 1, 0.01], 0.5, { look: true, when: (p) => p.seat !== "light" && p.show === "wipe", text: (v) => `${Math.round(100 * v)}% seen` }),

    turn: range("Round it by", [-180, 180, 1], 0, { group: "camera", text: degrees }),
    height: range("From above by", [-10, 85, 1], 8, { group: "camera", text: degrees, limits: (p) => [lowest(p), 85] }),
    zoom: range("Zoom", [0.5, 4, 0.05], 1, { group: "camera", look: true, log: true, text: (v) => `${v.toFixed(1)}×` }),
    far: range("Distance of its track", [2, 12, 0.5], 4, { group: "camera", when: isSeat("street", "light"), text: (v) => `${v} edges` }),
    follow: choice("It looks", [["yes", "At what goes past"], ["no", "Straight at the track"]], "yes", { group: "camera", look: true, when: isSeat("street") }),
    shot: range("The picture is of it", [-1.5, 1.5, 0.05], 0, { group: "camera", when: isSeat("light"), text: (v, p) => (Math.abs(v) < 0.03 ? "right across" : `${Math.abs(v * (p?.far ?? 1)).toFixed(1)} edges ${v < 0 ? "before" : "after"} that`) }),
    street: choice("Houses and trees", [["yes", "Shown"], ["no", "Hidden"]], "yes", { group: "camera", look: true }),

    paint: choice("Colour", [["plain", "As it is painted"], ["shift", "Doppler shift"], ["beam", "Shift and brightness"], ["true", "True light"], ["hue", "True colour, evened out"]], "plain", { look: true, group: "colour" }),

    ghost: choice("The dashed outline is", [["flat", "As it is measured"], ["turned", "At rest, but turned"], ["none", "Left out"]], "none", { look: true, group: "marks", when: isSeat("street") }),
    frame: choice("The small map is for", [["camera", "The camera"], ["own", "What goes past"]], "camera", { look: true, group: "marks", when: isSeat("street") }),
    names: choice("Names on the picture", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true, group: "marks" }),
  },
  // Until January 2027 there was one flat drawing from one place, with the outline of what is measured over it. Links from then have no `seat`, and every link since says it.
  named: () => ["seat"],
  older: (given, own = {}) => {
    const bare = [...Object.values(given), own.time, own.seed].every((it) => it === undefined);
    return bare || given.seat !== undefined ? given : { seat: "street", show: "seen", ghost: "flat", paint: "shift", turn: 0, height: 0, ...given };
  },
  presets: {
    "Seen against measured": { ...PLAIN },
    "Why it looks turned": { ...PLAIN, seat: "light", ...VIEWS.light },
    "Riding along": { ...PLAIN, seat: "aboard", show: "wipe", ...VIEWS.aboard },
    "Riding, in true colour": { ...PLAIN, seat: "aboard", show: "seen", ...VIEWS.aboard, paint: "hue" },
    "The ball stays round": { ...PLAIN, what: "ball", speed: 0.95, ghost: "flat", show: "seen" },
    "A train that bends": { ...PLAIN, what: "train", far: 5, height: 14 },
    "A wheel that rolls": { ...PLAIN, what: "wheel", speed: 0.8 },
    "Two kinds of clock": { ...PLAIN, what: "clock", speed: 0.8 },
    "Through a lattice": { ...PLAIN, what: "lattice", far: 5, height: 16 },
    "In true light": { ...PLAIN, what: "row", show: "seen", paint: "true", speed: 0.5, far: 5 },
    "Only turned": { ...PLAIN, speed: 0.7, ghost: "turned", far: 12, show: "seen", height: 0 },
  },
  units: SECONDS,
  clock: { unit: "s", pace: (p, run) => run.end / (p.seat === "street" ? 9 : 12), rest: 1 },
  still: ({ speed, far, seat }) => (seat === "street" ? when(0, speed, far) - when(-REACH * far, speed, far) : Infinity),
  simulate: (p) => new Flyby(p),
  readings: (f) => (f.seat === "aboard"
    ? { own_time: f.T, x: f.x, gamma: f.gamma, D_ahead: f.ahead, beside: f.beside / DEGREE }
    : { D: f.D, turned: f.turned / DEGREE, gamma: f.gamma, seenSpeed: f.seenSpeed, bright: f.bright, x: f.X[0], now: f.now[0], light_age: f.T - f.left, ...(f.seat === "light" && { first: f.first, last: f.last, rays_gone: f.gone }) }),

  pictures: { stage: over(staged(draw, {
    hint: "Drag the picture to go round it. The buttons on top put the camera somewhere else.",
    label: "A street with a railway track, drawn in three dimensions, and a die that flies past along it. One half of the picture shows what a camera sees, each point where its light left it. The other half shows the same moment as it is measured. The camera can be taken round the track, ride along with the die, or watch the light on its way.",
    cursor: "grab",
    hand: hand(),
  }), shareOf) },
  scrub: { label: "Time", step: 0.01, text: (t) => `${t.toFixed(2)} s` },

  words: [
    STORY,
    "A camera takes in light that arrives together, and light from the far parts of a die left earlier, when the die was further back. That stretches the picture along the way it goes, by just as much as makes a contracted die look like a whole one that is turned.",
    "On a die opposite sides add up to seven. The one is in front and the six at the back.",
  ],
  tell: (frame, params, say) => TELL[frame.seat](frame, params, say),
  leavesOut: "Whatever goes past keeps its speed and its way, and nothing is heard. One lamp far away lights everything, with a little even light that goes with each thing so that no side is black. Light goes from the lamp to a surface and from there to the camera, and is not thrown back a second time. Air, mist and the eye's own limits are left out, but for a haze that hides where the street ends.",
  notes: [
    ["What is computed", "The picture is worked out ray by ray. The light that comes in at a pixel is followed back into the past, and SRKit's boost takes that one ray into the rest frame of what goes past and into that of the street. In each of them things stand still and keep their shape, so it is plain geometry where the ray ends. The delay of light, the contraction, the bending of straight edges and the Doppler factor all come from that one step. What is measured is the same picture with no delay: all points at one instant of the camera's frame."],
    ["What it is held to", "For the corners of each thing SRKit also finds the one place on its way from which light reaches the camera now. The tests send a ray to each of those places and ask that it ends at that corner, with the same Doppler factor. The graphics card does the sums in single precision, and its pictures were held against the same sums in double precision: fewer than one pixel in a thousand differs by more than 3%, nearly all of them on an edge. The dashed outline and every number in the table come from double precision."],
    ["How exact “turned” is", "The rays that reach the camera are those that a die at rest would send in another direction, so a small or distant die looks exactly like one at rest that is turned (Terrell and Penrose, 1959). Near the camera its edges also bend. Pick “At rest, but turned” and move the track away to see the two agree."],
    ["Side by side", "The two halves show one camera at one place. The left one is what comes in at this moment of its clock. The right one is where everything is at the instant at which the light from the middle of the die left, so that the die stands in the same place in both. By the time the light is here the die has gone on, as the small map shows. For somebody aboard nothing of that is needed, and both are for their own now."],
    ["Watching the light", "This view is nobody's: it shows where everything is at one instant of the street's time, light included, which no eye could see from there. The thin lines are light on its way to the camera that stands straight across, each from one point of the die. What is further away sends its light first. The wire figure that stays behind joins the places that the light left from, and that is what the camera gets a picture of."],
    ["Riding along", "Somebody aboard sees the die at rest and as it is, and the street comes at them. Light that came from beside them comes from ahead, which draws the houses together in front, and straight edges bend. What is measured from aboard is a street that is shorter along its way, with straight walls. Its clocks don't agree by that now: each post further ahead is $v$ times 4 seconds further on."],
    ["The small map", "It can be drawn for what goes past as well. That stands square and still, as long as it is wide, and the camera flies by. The light that makes the picture leaves it slanting backwards, and so from its back as well. Where the camera sees it squarely beside, the slant is $\\mathrm{arcsin}(v/c)$, which is 64 degrees at $0.9\\,c$, and by just that it looks turned. Late in the flight the camera is far outside the map when it gets the light. The big picture is what one camera takes in at one moment, and no change of frame changes that."],
    ["Which wheel it is", "A wheel can't be set rolling this fast and stay rigid: its rim would have to get shorter and its spokes would not. This one is round with straight spokes for somebody who goes along with its axle, while it turns. It rolls without slipping, so the rim stands still where it touches the rail and its top goes at $2v/(1+v^2)$ of light's speed. For the street its spokes are bent and crowd together on top, which is measured and no trick of the light."],
    ["The clocks", "A hand goes round once in 12 seconds, a mark for each second, in which light goes one edge. Every clock showed 12 when the middle of what goes past was at the middle of the track, straight across from where the camera starts. Each point of the hand is where it was when its light left, so a clock further down the street looks late. The clock that goes past runs slow, and as measured its two sides don't agree on the time, by $v$ times its length."],
    ["Where the light comes from", "A lamp that is far off and high up, and at rest in the street. Where the camera starts, the lamp is behind it and to its left. What goes past gets that light from further ahead, and above about six tenths of the speed of light also higher in pitch. Its shadow falls where its light is missing when the ground gets it. None of that is drawn by hand: each point sends a ray back to the lamp to ask whether anything was in the way."],
    ["True light", "The lamp shines like a black body at 5,772 K, as the Sun does nearly. For whoever moves that is a hotter or a colder black body, by the Doppler factor. Each paint throws back a part of the red, the middle and the blue of the light, and beyond what an eye sees it goes on as at that end: that is an assumption, as real paints differ there. The eye is the standard observer of 1931. “True light” also has the brightness, with the exposure set for the street, so what comes at you is soon too bright and what goes away nearly black. “Evened out” shows white paint as bright everywhere as it is at rest, and leaves the colour."],
    ["Units and colours", "Lengths are in edges of the die, and light covers one edge in a second. “Doppler shift” is the Doppler factor on a scale of its own, blue above 1, red below and grey at 1. With “Shift and brightness” each patch is as bright as D⁴ says, which is right for the whole of its light and not for one colour. That scale goes by powers of ten, from about a thousandth to a hundred times, and stays there beyond."],
  ],
});

// --- the words beside it

const thing = (what) => shape(what).called;
const It = (what) => thing(what).replace(/^t/, "T");
const many = (what) => what === "row";
/** How much of the back can be seen: of the die, of the train, or how many of the five dice show theirs. */
const backs = ({ from }, what) => (many(what) ? [-2, -1, 0, 1, 2].filter((i) => from < 1.4 * i - 0.35).length : +(from < -shape(what).half[0]));
const close = (say, V) => (V > 0.9995 ? "just under the speed of light" : fast(say, V, 3));
/** What is measured, in words. */
function flat({ gamma }, { speed, what }, say) {
  const short = (1 / gamma).toFixed(2);
  return {
    wheel: `For the street the wheel is ${short} as long along its way as it is high. Its rim stands still on the rail and its top goes at ${close(say, (2 * speed) / (1 + speed * speed))}, so the spokes ${speed < 0.3 ? "stand a little closer" : "crowd"} together on top.`,
    clock: `It is measured ${short} as long along its way as it is high, and it runs ${gamma.toFixed(2)} times slower than the clocks in the street. It isn't turned.`,
  }[what] ?? `At one instant ${thing(what)} ${many(what) ? "are" : "is"} ${short} as long along the track as at rest. Nothing is turned, and no light is late.`;
}
/** What is seen, in words, from how it stands to the camera now. */
function sight(frame, { speed, what, far }, say) {
  const { D, turned, gamma, seenSpeed, X, eye } = frame;
  const [along, degree, back] = [X[0] - eye[0], `${Math.abs(turned / DEGREE).toFixed(0)}°`, backs(frame, what)];
  const [they, their, s] = many(what) ? ["they", "their", ""] : ["it", "its", "s"];
  if (what === "ball") return `A ball is measured ${(1 / gamma).toFixed(2)} as long along its way as it is high, and yet its outline stays a circle at any speed. Its pattern shows that it is seen turned.`;
  if (along < -0.35 * far) {
    const light = D > 1.005 ? `That light arrives ${D.toFixed(2)} times as high in pitch.` : D < 0.995 ? `By now ${they} no longer come${s} straight at the camera, and ${their} light arrives at ${D.toFixed(2)} of its pitch.` : "Its light arrives at the pitch that it left with.";
    return seenSpeed > 1
      ? `${It(what)} come${s} in a rush: ${their} picture moves at ${fast(say, seenSpeed)}, because ${they} follow${s} close behind ${their} own light. ${light}`
      : `${It(what)} come${s} closer, and ${their} picture moves at ${fast(say, seenSpeed)}. ${light}`;
  }
  if (along >= 0.35 * far) return `Going away, the picture moves at only ${fast(say, seenSpeed)} and the light arrives at ${D.toFixed(2)} of its pitch.${back ? ` You see ${many(what) ? "their backs" : "its back"}.` : ""}`;
  return {
    die: `Right beside the camera. It is seen turned by ${degree}, not squashed${back ? ", and the six on its back is in view" : ". That is not enough yet to show its back"}.`,
    row: `Right beside the camera. The middle one is seen turned by ${degree}, and ${back === 5 ? "all five show" : back ? `${back} of the five show${back === 1 ? "s" : ""}` : "none shows"} the six on the back. The row as a whole is still nearly as short as it is measured.`,
    train: `Right beside the camera. It is measured ${(1 / gamma).toFixed(2)} of its length at rest${back ? ", and the back of its last coach is in view" : ""}.`,
    wheel: `The rim stands still where it touches the rail, and the top goes at ${close(say, (2 * speed) / (1 + speed * speed))}. So the spokes ${speed < 0.3 ? "stand a little closer" : "crowd"} together on top.`,
    clock: `Right beside the camera. It runs ${gamma.toFixed(2)} times slower than the clocks in the street, and is seen turned by ${degree}.`,
    lattice: "Right beside the camera. The rods that stand upright are seen bent, because light from their ends has further to go.",
  }[what];
}
const TELL = {
  street(frame, params, say) {
    const { D, turned, leaves, gamma, seenSpeed, bright, X, T, left, eye } = frame;
    const { speed, what, far, show } = params;
    return {
      story: show === "measured" ? flat(frame, params, say) : sight(frame, params, say),
      figure: show === "measured" ? [(1 / gamma).toFixed(2), "of its own length is what it is measured to have"] : [`${Math.abs(turned / DEGREE).toFixed(0)}°`, "is how far it is seen turned"],
      rows: [
        ["Length it is measured to have", `${(1 / gamma).toFixed(3)} of its own`],
        ["Speed of its picture", fast(say, seenSpeed)],
        ["Doppler factor", D.toFixed(3)],
        ["Brightness of its surface", `${bright >= 100 ? bright.toFixed(0) : bright.toPrecision(3)}×`],
        ["Age of the light", `${(T - left).toFixed(2)} s`],
        params.frame === "own" ? ["For itself, its light leaves", `${Math.abs(leaves / DEGREE).toFixed(0)}° ${leaves < 0 ? "ahead of" : "behind"} straight across`] : ["Since then it has gone on by", `${(speed * (T - left)).toFixed(2)} edges`],
      ],
    };
  },
  aboard({ gamma, ahead, beside, T, x }, { speed, what, show }, say) {
    return {
      story: show === "measured"
        ? `For somebody aboard ${thing(what)} stand${many(what) ? "" : "s"} still and the street goes past at ${fast(say, speed)}. They measure each house ${(1 / gamma).toFixed(2)} as wide as it is, with straight walls. By their now the street's clocks don't agree: each post further ahead is ${say((speed * POSTS), "time", `${(speed * POSTS).toFixed(1)} s`)} further on.`
        : `Aboard, it is the street that comes at you. What is straight beside you is seen ${(90 - beside / DEGREE).toFixed(0)}° further ahead, so the houses crowd in front and lean. A house that you have just passed still shows ahead of you, with its far side.`,
      figure: [`${(beside / DEGREE).toFixed(0)}°`, "from dead ahead is where you see what is straight beside you"],
      rows: [
        ["Width of a house, measured from aboard", `${(1 / gamma).toFixed(3)} of its own`],
        ["Pitch of light from ahead", `${ahead.toFixed(2)}×`],
        ["Pitch of light from behind", `${(1 / ahead).toPrecision(3)}×`],
        ["Time aboard", `${T.toFixed(2)} s`],
        ["Place along the street", `${x.toFixed(1)} edges`],
      ],
    };
  },
  light({ at, first, last, T, gone, turned, X, now }, { speed, what }) {
    const all = shape(what).rays.length;
    const spread = last - first;
    return {
      story: at < first
        ? `The picture will be taken in ${(T - at).toFixed(1)} s. The light for it is about to set out, first from what is furthest away.`
        : gone < all
          ? `${gone} of ${all} rays ${gone === 1 ? "is" : "are"} on the way. What is further from the camera had to send its light first, and meanwhile ${thing(what)} go${many(what) ? "" : "es"} on.`
          : at < T && spread < 0.1
            ? `All ${all} rays set out at almost the same time, since the whole face of ${thing(what)} is about equally far from the camera. So the camera sees it at nearly its measured length, and that looks just as if it were turned.`
            : at < T
              ? `All ${all} rays are on their way, the last ${spread.toFixed(2)} s after the first. In that time ${thing(what)} went on by ${(speed * spread).toFixed(2)} edges, so the places that they left from lie further along the track the later they left.`
              : `All ${all} arrive together, and that is the picture. The wire figure is what it shows, and from the camera ${["row", "train", "lattice"].includes(what) ? "its middle looks" : "it looks"} turned by ${Math.abs(turned / DEGREE).toFixed(0)}°.`,
      figure: [`${spread.toFixed(2)} s`, "between the first ray to leave and the last"],
      rows: [
        ["On their way or there", `${gone} of ${all}`],
        ["It goes on meanwhile by", `${(speed * spread).toFixed(2)} edges`],
        ["Until the picture", at < T ? `${(T - at).toFixed(2)} s` : "taken"],
        ["Gone on by then, from where it is seen", `${(now[0] - X[0]).toFixed(2)} edges`],
        ["Seen turned by", `${Math.abs(turned / DEGREE).toFixed(0)}°`],
      ],
    };
  },
};

// --- the picture

/** Where the picture goes, in one piece or in two, with what each piece shows. `line` is where a divider stands. */
function panes({ params, w, h, room, head = 0 }) {
  const [low, high] = [head, h - room];
  const whole = { at: [0, 0, w, h], middle: [w / 2, (low + high) / 2], size: [w, high - low], top: low };
  if (params.seat === "light") return { all: [{ ...whole, delay: 0 }] };
  if (params.show === "seen" || params.show === "measured") return { all: [{ ...whole, delay: params.show === "seen" ? 1 : 0 }] };
  if (params.show === "wipe") {
    const x = Math.round(params.split * w);
    return { line: x, all: [{ ...whole, at: [0, 0, x, h], delay: 1, edge: 0 }, { ...whole, at: [x, 0, w - x, h], delay: 0, edge: x }].filter(({ at }) => at[2] > 0) };
  }
  if (w > 1.1 * (high - low)) return { all: [1, 0].map((delay, i) => ({ at: [(i * w) / 2, 0, w / 2, h], middle: [((i + 0.5) * w) / 2, (low + high) / 2], size: [w / 2, high - low], top: low, delay, edge: (i * w) / 2 })), gap: [[w / 2, 0], [w / 2, h]] };
  const half = (high - low) / 2;
  const cut = low + half;
  return { all: [1, 0].map((delay, i) => ({ at: i ? [0, cut, w, h - cut] : [0, 0, w, cut], middle: [w / 2, low + (i + 0.5) * half], size: [w, half], top: low + i * half, delay, edge: 0 })), gap: [[0, cut], [w, cut]] };
}
/** What trace.js needs for each piece. */
function scenes(state) {
  const { frame, params, theme } = state;
  const { seat, what, speed, far, zoom, paint, street } = params;
  const { room: wants, half } = shape(what);
  const plan = panes(state);
  const usual = { what, speed, far, paint, street: street === "yes", dusk: theme.light ? 1 : 0.5 };
  for (const it of plan.all) {
    const { size: [wide, tall], middle, delay } = it;
    if (seat === "aboard") {
      it.scene = scene({ ...usual, eye: frame.event, ride: speed, way: less([0.3 * half[0], 0, 0.3], frame.own), lens: [0.6 * Math.min(tall * 1.15, wide) * zoom, middle], delay });
      continue;
    }
    if (seat === "light") {
      const { eye, way, lens } = aside(state, it);
      it.scene = scene({ ...usual, eye: [frame.at, ...eye], way, lens: [lens * zoom, middle], delay: 0 });
      continue;
    }
    const { X, eye, T, left } = frame;
    const follow = params.follow === "yes";
    const lens = (follow ? 0.36 * Math.min(tall, wide * 0.8) * far / wants : Math.min(wide / 3.4, tall * 1.2)) * zoom;
    it.scene = scene({ ...usual, eye: [delay ? T : left, ...eye], way: less(follow ? X : [0, far, 0], eye), lens: [lens, middle], delay });
  }
  return plan;
}
/** Where the light is watched from: so that the whole way of the die and of its light is in the picture. */
function aside({ frame, params: { turn, height, speed, far, what } }, { size: [wide, tall] }) {
  const { half } = shape(what);
  const places = [frame.eye, ...[frame.from, frame.until].flatMap((t) => [-1, 1].map((s) => [speed * t + s * half[0], far, 0])), frame.X];
  const ends = [0, 1].map((k) => [Math.min(...places.map((p) => p[k])), Math.max(...places.map((p) => p[k]))]);
  const middle = [(ends[0][0] + ends[0][1]) / 2, (ends[1][0] + ends[1][1]) / 2, 0];
  const [a, b] = [turn * DEGREE, height * DEGREE];
  const out = [-Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)];
  const [right, up] = axes(out.map((v) => -v));
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const reach = (k) => Math.max(...places.map((p) => Math.abs(dot(less(p, middle), k))));
  const away = 2.6 * Math.max(reach(right), reach(up), 2);
  return { eye: out.map((v, k) => middle[k] + away * v), way: out.map((v) => -v), lens: 0.92 * away * Math.min(wide / 2 / reach(right), tall / 2 / (reach(up) + 0.8)) };
}
/** From a place in the street to one in the picture, for a camera that stands. Null behind it. */
function onto({ eyeS, right, up, ahead, zoom, cx, cy }) {
  return ([x, y, z]) => {
    const d = [x - eyeS[1], y - eyeS[2], z - eyeS[3]];
    const deep = d[0] * ahead[0] + d[1] * ahead[1] + d[2] * ahead[2];
    return deep > 0.05 ? [cx + (zoom * (d[0] * right[0] + d[1] * right[1] + d[2] * right[2])) / deep, cy - (zoom * (d[0] * up[0] + d[1] * up[1] + d[2] * up[2])) / deep] : null;
  };
}

function draw(c, state) {
  const { frame, params, theme, w, h, room, head = 0 } = state;
  const small = w < 560;
  const plan = scenes(state);
  state.scenes(plan.all);
  const names = params.names === "yes";
  for (const it of plan.all) if (params.seat === "street" && it.delay && params.ghost !== "none") ghost(c, state, it, plan.all.length > 1);
  if (params.seat === "light") light(c, state, plan.all[0]);

  if (plan.gap) polyline(c, plan.gap, theme.paper, 3);
  if (plan.line !== undefined) {
    polyline(c, [[plan.line, 0], [plan.line, h]], theme.paper, 4);
    polyline(c, [[plan.line, 0], [plan.line, h]], theme.strong, 1.5);
    if (state.hands) {
      const y = h - room - 34;
      disc(c, plan.line, y, 13, theme.paper, theme.strong, 1.5);
      for (const s of [-1, 1]) polyline(c, [[plan.line + s * 4, y - 4], [plan.line + s * 8, y], [plan.line + s * 4, y + 4]], theme.strong, 1.5);
    }
  }
  const left = small ? 10 : 20;
  if (names && params.seat !== "light") for (const { delay, edge = 0, top, at } of plan.all) {
    if (at[2] > 90) label(c, theme, delay ? "Seen" : "Measured", edge + left, top + (small ? 22 : 30), { size: small ? 14 : 16, weight: 600, name: delay ? "seen" : "measured" });
  }
  if (names && params.seat === "street") marks(c, state, plan);
  if (params.seat === "street" && (w >= 760 || params.show === "seen") && params.show !== "measured") map(c, state, head);

  c.font = `12px ${SANS}`;
  const high = h - room;
  if (params.paint === "shift" || params.paint === "beam") {
    c.fillStyle = theme.sheer(0.72);
    c.fillRect(left - 6, high - 60, (small ? 96 : 130) + 12, 32);
    key(c, theme, [left, high - 54, small ? 96 : 130]);
  }
  if (params.seat === "street" && params.ghost !== "none" && params.show !== "measured") {
    inside(c, theme, params.ghost === "flat" ? "dashed: as it is measured" : `dashed: at rest, turned by ${Math.abs(frame.turned / DEGREE).toFixed(0)}°`, left, high - (small ? 8 : 14), w, { size: 12, colour: theme.soft });
  }
}

/** Over what is seen: the same thing as it is at one instant, or at rest and turned, in the place where this one is seen. */
function ghost(c, { frame, params, theme }, { scene: view, at: [x0, y0, wide, tall] }, cut) {
  const { X, eye, flat, turned } = frame;
  const it = shape(params.what);
  const place = onto(view);
  // It is turned about the line that stands square on its way and on the line of sight.
  const across = [0, X[1] - eye[1], X[2] - eye[2]];
  const m = across.map((v) => v / length(across));
  const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
  const spot = (i) => {
    if (params.ghost === "flat") return place(flat[i].map((v, k) => v + X[k]));
    const [x, y, z] = it.points[i];
    const [b, o] = [y * m[1] + z * m[2], z * m[1] - y * m[2]];
    const [a1, b1] = [cos * x - sin * b, sin * x + cos * b];
    return place([a1 + X[0], b1 * m[1] - o * m[2] + X[1], b1 * m[2] + o * m[1] + X[2]]);
  };
  if (cut) {
    c.save();
    c.beginPath();
    c.rect(x0, y0, wide, tall);
    c.clip();
  }
  const lines = it.round ? [outline(it.points.map((_, i) => spot(i)).filter(Boolean))] : it.lines.map((line) => line.map(spot));
  for (const p of lines) if (p.length && p.every(Boolean)) {
    polyline(c, [...p, p[0]], theme.sheer(0.75), 3.4);
    polyline(c, [...p, p[0]], theme.strong, 1.4, [6, 5]);
  }
  if (cut) c.restore();
}

/** Names at places of the thing that can be seen: each with the point in its own frame. */
const MARKS = {
  die: [["its back", [-0.5, 0, 0]], ["its front", [0.5, 0, 0]]],
  train: [["the back of the last coach", [-4.15, 0, 0]]],
  wheel: [["stands still here", [0, -0.07, LOW + 0.1]]],
};
function marks(c, { frame, params, theme, w, h }, plan) {
  const it = plan.all.find(({ delay }) => delay);
  if (!it || !MARKS[params.what]) return;
  const place = onto(it.scene);
  const body = going(params.speed, [0, params.far, 0]);
  for (const [words, own] of MARKS[params.what]) {
    const [P] = seen(body, own, frame.T, frame.eye).at;
    const p = place(P);
    if (!p || p[0] < it.at[0] || p[0] > it.at[0] + it.at[2] || p[1] < 0 || p[1] > h) continue;
    const { on, hit } = find(it.scene, p[0], p[1] - 0.02 * it.scene.zoom / length(less(P, frame.eye))); // a little above it, as it can be the last of an edge
    if (on !== "thing" || length(less(hit.p, own)) > 0.1) continue;
    const y = p[1] + 0.5 * it.scene.zoom / length(less(P, frame.eye)) + 24;
    polyline(c, [p, [p[0], y - 13]], theme.sheer(0.8), 3);
    polyline(c, [p, [p[0], y - 13]], theme.strong, 1);
    disc(c, ...p, 2.5, theme.strong);
    inside(c, theme, words, p[0], y, it.at[0] + it.at[2] || w, { align: "center", size: 12 });
  }
}

/** The light that makes one picture, on its way, and the figure that it is a picture of. */
function light(c, state, { scene: view }) {
  const { frame, params, theme, w, head = 0 } = state;
  const { points, eye, at, T, first, last } = frame;
  const it = shape(params.what);
  const place = onto(view);
  const camera = place(eye);
  const small = w < 560;
  const names = params.names === "yes";
  // What stays behind: lines between the places from which light has left by now.
  for (const line of it.lines) for (let i = 0; i < line.length; i++) {
    const [a, b] = [line[i], line[(i + 1) % line.length]];
    if (points.t[a] > at || points.t[b] > at) continue;
    const [p, q] = [place(points.at[a]), place(points.at[b])];
    if (!p || !q) continue;
    polyline(c, [p, q], theme.paper, 3.6);
    polyline(c, [p, q], shift(frame.D, theme), 2);
  }
  for (const i of it.rays) {
    const [t, from] = [points.t[i], points.at[i]];
    const share = Math.min(Math.max((at - t) / (T - t), 0), 1);
    const [a, b] = [place(from), place(from.map((v, k) => v + share * (eye[k] - v)))];
    if (at < t || !a || !b) continue;
    polyline(c, [a, b], theme.sheer(0.7), 3);
    polyline(c, [a, b], shift(points.D[i], theme), 1.3);
    disc(c, ...a, 3, shift(points.D[i], theme));
    if (share < 1) disc(c, ...b, 4.5, theme.strong, theme.paper, 1.5);
  }
  if (camera) {
    const box = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const way = less(frame.X, eye);
      const [right, up, f] = axes(way);
      return place(eye.map((v, k) => v + 0.5 * f[k] + 0.26 * a * right[k] + 0.18 * b * up[k]));
    });
    if (box.every(Boolean)) {
      for (const style of [[theme.paper, 4], [theme.strong, 1.8]]) {
        polyline(c, [...box, box[0]], ...style);
        for (const p of box) polyline(c, [camera, p], ...style);
      }
    }
    disc(c, ...camera, 5, theme.strong, theme.paper, 2);
    if (names) inside(c, theme, "camera", camera[0], camera[1] + 22, w, { align: "center", size: 12 });
  }
  if (names) {
    const order = [...it.rays].sort((a, b) => points.t[a] - points.t[b]);
    for (const [i, words, up] of [[order[0], "leaves first", -12], [order.at(-1), "leaves last", 22]]) {
      const p = place(points.at[i]);
      if (p && at >= points.t[i] && last - first > 0.02) inside(c, theme, words, p[0], p[1] + up, w, { align: "center", size: 12 });
    }
  }
  // The photograph, once it is taken.
  const wide = Math.min(small ? 120 : 230, w * 0.34);
  const tall = wide * 0.72;
  const gap = small ? 10 : 20;
  const taken = [camera, ...it.rays.map((i) => place(points.at[i]))].some((p) => p && p[0] > w - wide - 2 * gap && p[1] < head + tall + 60);
  const [x, y] = [taken ? gap : w - wide - gap, head + (small ? 10 : 18)];
  c.fillStyle = theme.paper;
  c.fillRect(x - 4, y - 4, wide + 8, tall + 8);
  if (at >= T) {
    const { room: wants } = shape(params.what);
    state.scenes([{ at: [0, 0, wide, tall], scene: scene({ what: params.what, speed: params.speed, far: params.far, eye: [T, ...eye], way: less(frame.X, eye), lens: [0.36 * Math.min(tall, wide * 0.8) * params.far / wants, [wide / 2, tall / 2]], paint: params.paint, street: params.street === "yes", dusk: theme.light ? 1 : 0.5 }) }], [x, y, wide, tall]);
  } else {
    c.fillStyle = theme.well;
    c.fillRect(x, y, wide, tall);
    c.font = `12px ${SANS}`;
    c.fillStyle = theme.soft;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("no light yet", x + wide / 2, y + tall / 2);
  }
  c.strokeStyle = theme.strong;
  c.lineWidth = 1.2;
  c.strokeRect(x, y, wide, tall);
  if (names) inside(c, theme, "what the camera gets", x + wide / 2, y + tall + 20, w, { align: "center", size: 12 });
}

/** The small map from above: the track, the camera, and the light that arrives now. */
function map(c, state, head) {
  const { frame, params, theme, w, over: to } = state;
  const { far, speed, what } = params;
  const { eye: [, across], D } = frame;
  const small = w < 560;
  const wide = small ? 150 : params.show === "seen" ? 250 : 190;
  const half = REACH * far + 1;
  const scale = wide / (2 * half);
  const [mx, my] = [w - wide / 2 - (small ? 10 : 24), head + (small ? 12 : 22)];
  const tall = far * scale;
  const side = across > far ? -1 : 1; // the camera's side of the track is down
  // For itself the die stands still, at the right, as the camera gets its light mostly when it has gone by.
  const there = above(frame, speed, to);
  const off = mix(0, there.now - speed * (half - 1.5), to);
  const top = (x, y) => [mx + (x - off) * scale, my + 16 + side * (far - y) * scale];
  c.fillStyle = theme.sheer(0.78);
  c.fillRect(mx - wide / 2 - 6, my - 6, wide + 12, tall + 48);
  if (to > 0) { // on the way from one map to the other what is late can be off it for a moment, at either end of the light
    c.save();
    c.beginPath();
    c.rect(mx - wide / 2 - 6, my - 6, wide + 12, tall + 48);
    c.clip();
  }
  polyline(c, [[mx - half * scale, top(0, far)[1]], [mx + half * scale, top(0, far)[1]]], theme.rule, 1);
  const inMap = (x) => Math.abs(x - off) <= half;
  const [eye, was, by] = [top(there.eye, across), top(there.was, far), top(there.now, far)];
  if (to > 0) { // the camera has a way too, and can be outside the map
    c.globalAlpha = to;
    polyline(c, [[mx - half * scale, eye[1]], [mx + half * scale, eye[1]]], theme.rule, 1);
    c.globalAlpha = 1;
  }
  const edge = Math.sign(there.eye - off) * half;
  const cut = inMap(there.eye) ? eye : [mx + edge * scale, was[1] + ((eye[1] - was[1]) * (mx + edge * scale - was[0])) / (eye[0] - was[0])];
  polyline(c, [was, cut], shift(D, theme), 1.8);
  const s = Math.max(4, 0.5 * scale);
  const square = () => c.strokeRect(by[0] - s * there.thin, by[1] - s, 2 * s * there.thin, 2 * s);
  if (inMap(there.now)) {
    c.strokeStyle = theme.ink;
    c.lineWidth = 1.3;
    if (to < 1) square();
    label(c, theme, to > 0.5 ? thing(what) : "now", by[0], by[1] - s - 5, { align: "center", size: 11, colour: theme.soft });
  }
  disc(c, ...was, to < 1 ? s : s * 0.55, shift(D, theme));
  if (to === 1) square();
  if (inMap(there.eye)) disc(c, ...eye, 3.5, theme.strong);
  if (to <= 0.5 && (to === 0 || inMap(there.was)) && (!inMap(there.now) || Math.abs(was[0] - by[0]) > 34)) label(c, theme, "seen", was[0], was[1] - s - 5, { align: "center", size: 11, colour: shift(D, theme) });
  if (to < 1 && inMap(there.eye)) label(c, theme, "camera", eye[0], eye[1] + 16, { align: "center", size: 11, colour: theme.soft });
  else inside(c, theme, inMap(there.eye) ? "camera, as it gets the light" : "to the camera", Math.min(Math.max(cut[0], mx - wide / 2 + 76), mx + wide / 2 - 76), eye[1] + 16, w, { align: "center", size: 11, colour: theme.soft });
  if (to > 0) c.restore();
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

// --- the hand

/** A drag takes the camera round, or moves the divider where there is one under it. Two fingers, or the wheel with Ctrl, zoom. */
function hand() {
  const turned = ({ turn, height }, dx, dy) => ({ turn: ((((turn - 0.32 * dx + 180) % 360) + 360) % 360) - 180, height: Math.min(Math.max(height + 0.25 * dy, -10), 85) });
  const onLine = ({ x, touch }, state) => {
    const { line } = panes(state);
    return line !== undefined && Math.abs(x - line) < (touch ? 24 : 12);
  };
  const zoomed = ({ zoom }, by) => ({ zoom: Math.min(Math.max(zoom * by, 0.5), 4) });
  return {
    cursor: "grab",
    zoom({ by = 1, dx = 0, dy = 0 }, state, view) { view.set({ ...zoomed(state.params, by), ...turned(state.params, dx, dy) }); },
    key(name, { params }, view) {
      const by = { ArrowLeft: [16, 0], ArrowRight: [-16, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[name];
      if (by) return view.set(turned(params, ...by));
      const near = { "+": 1.2, "=": 1.2, "-": 1 / 1.2 }[name];
      return near ? view.set(zoomed(params, near)) : false;
    },
    ...gentle({
      down(p, state) { state.keep.hold = { ...p, line: onLine(p, state), was: state.params }; },
      move(p, state, view) {
        const { hold } = state.keep;
        if (!hold) return false;
        view.set(hold.line ? { split: Math.min(Math.max(p.x / state.w, 0), 1) } : turned(hold.was, p.x - hold.x, p.touch ? 0 : p.y - hold.y));
      },
      up(p, { keep }) { keep.hold = null; },
      cancel(p, { keep }) { keep.hold = null; },
    }, { takes: () => true, near: onLine }),
  };
}
