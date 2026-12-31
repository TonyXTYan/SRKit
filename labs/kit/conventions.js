// What books write differently for one and the same thing: whether the width of a packet is its standard deviation or its full width at half height, where the 2 of a Rabi frequency stands, and
// which sign time has in the interval between two events.
// Like units these change words alone. A setting that says `as: "width"` counts in the first convention of that name, or in another multiple of it: `as: ["width", Math.SQRT1_2]`, where 1 of the
// lab's is 0.71 standard deviations. A figure in tell() asks `say.as("rabi", value)`, and `say.called("rabi")` for the
// words that go with it. Every lab with such a number has a list to pick from, and what is picked holds for all of them.
// The numbers are those of `conventions.convert` in the library, docs/units.md, and tests/js/conventions.test.mjs compares them.

/** By name: `words` before the list, `convert`, the library's name of the quantity if it has one, and `options` as { words in the list, short behind a label, by: how many of it go into 1 of the first }. */
export const CONVENTIONS = {
  width: {
    words: "A packet's width is", convert: "gaussian_width",
    options: {
      sigma: { words: "σ, the standard deviation", short: "$\\sigma$", by: 1 },
      fwhm: { words: "FWHM, the full width at half height", short: "FWHM", by: 2 * Math.sqrt(2 * Math.LN2) },
      waist: { words: "The radius at 1/e² of the height", short: "radius at $1/e^2$", by: 2 },
      amplitude: { words: "The radius at 1/e of the height", short: "radius at $1/e$", by: Math.SQRT2 },
    },
  },
  rabi: {
    words: "The Rabi frequency Ω is", convert: "rabi",
    options: {
      full: { words: "Full: the chance is sin²(Ωt/2)", short: "$H = \\frac{1}{2}\\hbar\\Omega\\sigma_x$", by: 1 },
      half: { words: "Half: the chance is sin²(Ωt)", short: "$H = \\hbar\\Omega\\sigma_x$", by: 0.5 },
    },
  },
  signature: {
    words: "In the interval", // for SRKit and GRKit
    options: {
      time: { words: "time has the plus: (+ − − −)", short: "$(c\\Delta t)^2 - (\\Delta x)^2$", by: 1 },
      space: { words: "space has the plus: (− + + +)", short: "$-(c\\Delta t)^2 + (\\Delta x)^2$", by: -1 },
    },
  },
};
export const KEY = "physics-kits-conventions";

const nameOf = ({ as }) => (Array.isArray(as) ? as[0] : as);
/** The conventions that a lab has a number for: those of its settings, and `demo.conventions` for its figures. */
export const conventionsOf = (demo) => Object.keys(CONVENTIONS).filter((name) => demo.conventions?.includes(name) || Object.values(demo.params).some((p) => nameOf(p) === name));

/** What was picked, by name, as far as there is such a thing. The first of each is what a lab counts in, and goes without saying. */
export const valid = (picked) => Object.fromEntries(Object.entries(picked ?? {}).filter(([name, id]) => Object.hasOwn(CONVENTIONS, name) && Object.hasOwn(CONVENTIONS[name].options, id) && id !== first(name)));
export const first = (name) => Object.keys(CONVENTIONS[name].options)[0];
/** The one that holds for `name` among what was picked, as { words, short, by }. */
export const now = (name, picked) => CONVENTIONS[name].options[picked?.[name] ?? first(name)];
/** How much a setting's number has to be multiplied by to be read in what was picked. */
export const times = (p, picked) => (p.as ? now(nameOf(p), picked).by * (Array.isArray(p.as) ? p.as[1] : 1) : 1);
/** A label with the convention that its number is in, as somebody reads it who has never seen the list. */
export const labelled = (label, p, picked) => (p.as ? `${label}, ${now(nameOf(p), picked).short}` : label);

/** "width-fwhm+rabi-half", as an address has it, and back. */
export const asText = (picked, demo) => conventionsOf(demo).map((name) => `${name}-${picked[name] ?? first(name)}`).join("+");
export const fromText = (text) => Object.fromEntries(String(text).split(/[+\s]+/).filter(Boolean).map((it) => it.split("-")));

/** Checks what a lab says of its conventions. */
export function checkedConventions(demo) {
  for (const name of [...(demo.conventions ?? []), ...Object.values(demo.params).map(nameOf).filter(Boolean)]) {
    if (Object.values(demo.params).some((p) => p.as && p.exact)) throw new TypeError(`lab ${demo.name}: a number that is typed stays in the lab's own convention`);
    if (!Object.hasOwn(CONVENTIONS, name)) throw new TypeError(`lab ${demo.name}: there is no convention called "${name}". There are ${Object.keys(CONVENTIONS).join(", ")}`);
  }
}

/** What somebody picked in any lab of any kit in this browser. */
export function chosenConventions() {
  try {
    return valid(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return {}; // no storage here, or something else in it
  }
}
/** Keeps a pick for all labs, those included that this one has nothing of. */
export function keepConventions(picked, demo) {
  try {
    const rest = Object.entries(chosenConventions()).filter(([name]) => !conventionsOf(demo).includes(name));
    localStorage.setItem(KEY, JSON.stringify(valid({ ...Object.fromEntries(rest), ...picked })));
  } catch { /* no storage here */ }
}
