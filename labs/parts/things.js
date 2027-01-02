// What can go past the camera, and the street that it goes past, as solids that a ray can be tried on: each in its own rest frame, in edges of the die. trace.js draws them.
//
// A solid is twelve numbers: [kind, paint, pattern, more], [x, y, z, more], [a, b, c, round].

export const LOW = -0.85; // the ground, under the middle of whatever goes past
const KINDS = { box: 0, ball: 1, tin: 2, wheels: 3, lattice: 4 };
/** Paints: how much is thrown back of the red end, the middle and the blue end of the light, and how much they shine. */
export const PAINTS = {
  ivory: [0.86, 0.82, 0.72, 0.5], ink: [0.05, 0.05, 0.06, 0.5], red: [0.78, 0.09, 0.07, 0.5], green: [0.1, 0.5, 0.2, 0.3], blue: [0.1, 0.25, 0.72, 0.4],
  brass: [0.8, 0.56, 0.16, 0.9], steel: [0.5, 0.52, 0.55, 0.9], cream: [0.9, 0.84, 0.66, 0.3], glass: [0.1, 0.14, 0.2, 1], wood: [0.38, 0.24, 0.13, 0], stone: [0.56, 0.55, 0.52, 0],
  gravel: [0.34, 0.32, 0.3, 0], grass: [0.26, 0.4, 0.13, 0], leaf: [0.16, 0.36, 0.1, 0], slate: [0.24, 0.26, 0.31, 0], brick: [0.6, 0.3, 0.2, 0], lamp: [1, 0.9, 0.6, 0], sky: [0.62, 0.78, 0.96, 0], zenith: [0.18, 0.4, 0.86, 0],
};
export const NAMES = Object.keys(PAINTS);
const paint = (name) => NAMES.indexOf(name);
export const PATTERNS = { plain: 0, pips: 1, checks: 2, dial: 3, windows: 4, ends: 5, axes: 6 };

const box = (at, half, name, { round = 0, pattern = 0, more = 0 } = {}) => [KINDS.box, paint(name), pattern, more, ...at, 0, ...half.map((v) => v - round), round];
const ball = (at, r, name, pattern = 0) => [KINDS.ball, paint(name), pattern, 0, ...at, 0, r, 0, 0, 0];
/** A closed cylinder along `axis`, 0 for x, 1 for y and 2 for z. */
const tin = (at, r, half, axis, name, pattern = 0) => [KINDS.tin, paint(name), pattern, 0, ...at, axis, r, half, 0, 0];
/** Two wheels on an axle across the way, `apart` from the middle each, or one in the middle. They roll: for the axle each point of the rim goes at the speed of the whole. */
const wheels = (x, z, r, { apart = 0, half, tyre, hub, spokes, name }) => [KINDS.wheels, paint(name), spokes, hub, x, 0, z, apart, r, half, tyre, 0];
const lattice = (step, [nx, ny, nz], rod, node) => [KINDS.lattice, 0, 0, step, nx, ny, nz, 0, rod, node, 0, 0];

const coach = (x) => [
  box([x, 0, -0.02], [1.2, 0.4, 0.44], "green", { round: 0.07, pattern: PATTERNS.windows }),
  box([x, 0, -0.5], [1.12, 0.3, 0.05], "ink"),
  ...[-0.75, 0.75].map((dx) => wheels(x + dx, LOW + 0.32, 0.22, { apart: 0.4, half: 0.035, tyre: 0.05, hub: 0.06, spokes: 8, name: "steel" })),
];
const engine = (x) => [
  box([x - 0.05, 0, -0.45], [1.25, 0.32, 0.07], "ink"),
  tin([x + 0.3, 0, -0.06], 0.31, 0.85, 0, "red", PATTERNS.ends),
  box([x - 0.85, 0, 0.02], [0.38, 0.4, 0.48], "red", { round: 0.05, pattern: PATTERNS.windows, more: 1 }),
  tin([x + 0.88, 0, 0.36], 0.1, 0.17, 2, "ink"),
  ball([x + 0.2, 0, 0.25], 0.14, "brass"),
  ball([x + 1.15, 0, 0.12], 0.075, "lamp"),
  box([x + 1.22, 0, -0.45], [0.05, 0.4, 0.1], "red"),
  ...[-0.8, -0.1, 0.6].map((dx) => wheels(x + dx, LOW + 0.37, 0.27, { apart: 0.4, half: 0.035, tyre: 0.055, hub: 0.07, spokes: 10, name: "brass" })),
];
/** For each thing: its solids, half its size along, across and up, and how much room it wants in the picture against the die. */
export const THINGS = {
  die: { solids: [box([0, 0, 0], [0.5, 0.5, 0.5], "ivory", { round: 0.07, pattern: PATTERNS.pips })], half: [0.5, 0.5, 0.5], room: 1, called: "the die" },
  ball: { solids: [ball([0, 0, 0], 0.5, "red", PATTERNS.checks)], half: [0.5, 0.5, 0.5], room: 1, called: "the ball" },
  row: { solids: [-2, -1, 0, 1, 2].map((i) => box([1.4 * i, 0, 0], [0.35, 0.35, 0.35], "ivory", { round: 0.05, pattern: PATTERNS.pips })), half: [3.15, 0.35, 0.35], room: 1.9, called: "the dice" },
  train: { solids: [...engine(2.35), ...coach(-0.35), ...coach(-2.95)], half: [4.15, 0.46, 0.56], room: 2.5, called: "the train", base: LOW + 0.1 },
  wheel: { solids: [wheels(0, 0, -LOW - 0.1, { half: 0.07, tyre: 0.1, hub: 0.12, spokes: 12, name: "brass" })], half: [0.75, 0.07, 0.75], room: 1.3, called: "the wheel", base: LOW + 0.1 },
  clock: { solids: [tin([0, 0, 0], 0.72, 0.12, 1, "ink", PATTERNS.dial)], half: [0.72, 0.12, 0.72], room: 1.3, called: "the clock" },
  lattice: { solids: [lattice(0.7, [7, 3, 3], 0.03, 0.085)], half: [2.19, 0.79, 0.79], room: 1.8, called: "the lattice" },
};
export const DIAL = 12; // seconds in which a clock's hand goes round, one for each edge of light's way

/** The street at rest: how far from the middle of the track everything stands, and how far apart. */
export const STREET = { rail: 0.4, paved: 3, tree: 3.4, post: 1.7, house: 6.3, deep: 1.5, step: 4, reach: 60 };
