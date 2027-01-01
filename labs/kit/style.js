// The look of everything here, in one place: the colours of each style and the fonts, for the pictures, the pages and the documentation.
// A new style is one more entry in `styles`, and docs/demos.md says what else to look at. No other file names a colour, but for the hues
// of a phase in colour.js and of real light in light.js, which mean something. tests/js/style.test.mjs sees to that.

// A canvas and an SVG take the first two. The pages have longer lists, and what mount() writes on a page that is not ours has a short one.
export const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
export const SERIF = "'STIX Two Text', 'Times New Roman', serif";
export const PLAIN = "system-ui, sans-serif";
export const PAGE_FONTS = Object.freeze({
  serif: '"STIX Two Text", "STIX Two Text Regular", "Times New Roman", serif',
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
  maths: '"STIX Two Math", "STIXTwoMath", "Cambria Math", math',
  tex: '"Physics Kits Math", "Latin Modern Math", "STIX Two Math", "Cambria Math", math, serif',
});

/**
 * Greys only: colour always means phase. Each name says what it is for, never how light it is, so that every style works. Needed:
 *   paper   the background             ink     words and values          strong  the brightest line, the result itself
 *   soft    secondary words and lines  bar     counted things             rule    axes, and the edges of buttons
 *   line    the faintest line          well    a slightly raised box
 *   called  a word for its background
 * What an entry leaves out, `usual` below fills in from those.
 */
const styles = {
  dark: {
    called: "Black",
    paper: "#000000", ink: "#f1eff6", strong: "#ffffff", soft: "#a9a6b6", bar: "#8b8798", rule: "#5d5a6b", line: "#34323f", well: "#0d0c11",
    text: "#cfccd9", panel: "#131219", code: "#1b1a23", mid: "#6d6a7b", trough: "#2b2935",
    grain: "#c9c6d4", plate: "#26242f", opening: "#b9b5c6",
  },
  light: {
    called: "White",
    paper: "#ffffff", ink: "#1b1a21", strong: "#000000", soft: "#5d5a6b", bar: "#9a96a8", rule: "#8b8798", line: "#d4d2dc", well: "#f3f2f6",
    text: "#35333f", code: "#eceaf1", mid: "#a5a1b2",
  },
  // For whoever asks for more contrast: words at 10 to 1 or more against the paper, and lines at 3 to 1. A page has the same in tools/pages/contrast.css.
  "dark-contrast": {
    called: "Black, more contrast",
    paper: "#000000", ink: "#ffffff", strong: "#ffffff", soft: "#d6d3e0", bar: "#b4b0c0", rule: "#b4b0c0", line: "#817e90", well: "#0d0c11",
    code: "#1b1a23", trough: "#5d5a6b", grain: "#ffffff", plate: "#3a3747", opening: "#d6d3e0",
  },
  "light-contrast": {
    called: "White, more contrast",
    paper: "#ffffff", ink: "#000000", strong: "#000000", soft: "#35333f", bar: "#4a4756", rule: "#4a4756", line: "#7b7788", well: "#f3f2f6",
    code: "#eceaf1", trough: "#928ea2", grain: "#35333f",
  },
};
/** The style of whatever asks for none: a page, a frame, mount(). Pages elsewhere count on it, so it stays as it is. */
export const DEFAULT = "dark";

/**
 *   text    a page of running text     panel   a block of code            code    a word of it in a line
 *   mid     the lesser of two bars     trough  what a bar fills           cover   how well a button on a picture hides it, from 0 to 1
 *   grain   single dots by the thousand        plate, opening             a sheet with holes, lit from behind
 *   apart   three hues for a picture that has to tell three things apart and says that they are no phases
 *   matter, carriers   three hues and four more, for a picture that needs seven, those of one group further apart than the two groups are
 *   colours the three charges of the strong force, which physicists call red, green and blue
 *           The hues of each of these are as far apart as their number allows for the colour-blind too, mostly by being lighter or darker.
 *   steps   three steps of one hue, for how much there is of something, the most of it furthest from the paper
 */
const usual = (light, { paper, ink, soft, bar, rule, line, well }) => ({
  text: ink, panel: well, code: line, mid: bar, trough: line, cover: light ? 0.7 : 0.55,
  grain: light ? rule : ink, plate: light ? soft : line, opening: light ? paper : soft,
  apart: light ? ["#0370a1", "#b06415", "#1d4f3b"] : ["#65b4dc", "#e89450", "#90efbb"],
  matter: light ? ["#23368c", "#75000e", "#007a66"] : ["#2a7cd6", "#af6500", "#34d6b2"],
  carriers: light ? ["#9a7819", "#d04399", "#8266d7", "#4c6200"] : ["#e3d428", "#eb4589", "#cb94f7", "#76b520"],
  colours: light ? ["#a80d0e", "#1f9d69", "#364dc0"] : ["#e55353", "#75ed7c", "#6c8bf9"],
  steps: light ? ["#3a7fd6", "#1a50ac", "#0a2a80"] : ["#2b6fd0", "#5ba3f6", "#a4dcff"],
});
/** Linear light of what a 3D picture has besides its wave, and how strong colours, shadows and brightness are on its paper. */
const depth = (light) => (light
  ? { strength: 0.88, shadow: 0.55, gain: 1.6, floor: "#ececef", glass: [0.3, 0.33, 0.42], rim: [0.2, 0.22, 0.28], dot: [0.06, 0.05, 0.09] }
  : { strength: 1, shadow: 1, gain: 1, floor: "#282828", glass: [0.72, 0.76, 0.86], rim: [0.85, 0.88, 0.95], dot: [1, 1, 1] });

const bytes = (hex) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new RangeError(`a style's colours are written as #rrggbb, not "${hex}"`);
  return m.slice(1).map((v) => parseInt(v, 16));
};
/** Linear light of a colour, each part from 0 to 1. */
export const linear = (hex) => bytes(hex).map((v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));

const made = new WeakSet();
/**
 * A style as the pictures use it. Added to its colours: `light`, whether its paper is; `ground`, the paper in linear light, for pictures
 * made of pixels; `veil(a)`, the strong colour at an opacity, and `sheer(a)`, the paper at one; `tone(k, s)`, red, green or blue from 0 to
 * 255 at the share `s` of the way from the paper to the strong colour; `look`, for a picture in 3D.
 */
function make(name, { called = name, look, ...given }) {
  const paper = linear(given.paper);
  const light = 0.2126 * paper[0] + 0.7152 * paper[1] + 0.0722 * paper[2] > 0.18;
  const it = { ...usual(light, given), ...given, name, called, light, ground: Object.freeze(paper) };
  const [strong, sheet] = [bytes(it.strong), bytes(it.paper)];
  it.veil = (a) => `rgb(${strong.join(" ")} / ${a})`;
  it.sheer = (a) => `rgb(${sheet.join(" ")} / ${a})`;
  it.tone = (k, s) => sheet[k] * (1 - s) + strong[k] * s;
  it.look = Object.freeze({ ...depth(light), ...look, paper: it.ground, sheet: it.paper, back: Object.freeze(sheet.map((v) => v / 255)), light });
  made.add(it);
  return Object.freeze(it);
}
export const themes = Object.freeze(Object.fromEntries(Object.entries(styles).map(([name, it]) => [name, make(name, it)])));

const own = new WeakMap();
let count = 0;
/** Whether what plays by itself should rest: as the page says, where it has a choice for that, or else as the device does. */
export const calm = () => {
  const own = globalThis.document?.documentElement?.dataset?.motion;
  return own ? own === "less" : matchMedia("(prefers-reduced-motion: reduce)").matches;
};
/** A style by its name, or one of your own: an object with the colours above, for one `{ ...themes.light, paper: "#f6efe0" }`. */
export const themeOf = (it) => {
  if (it && typeof it === "object") {
    if (made.has(it)) return it;
    if (!own.has(it)) own.set(it, make(`own ${++count}`, it));
    return own.get(it);
  }
  if (!Object.hasOwn(themes, it)) throw new RangeError(`theme can be ${Object.keys(themes).join(" or ")}, not "${it}"`);
  return themes[it];
};

/** The style for a photograph, whose bright parts have to be the light ones: `theme` itself where it is dark, and otherwise the dark one. */
export const photo = (theme) => (theme.light ? themes.dark : theme);

/** For what is black whatever the page is: a camera's counts, a spectrum. */
export const NIGHT = Object.freeze({ black: "#000000", white: "#ffffff", grey: "#8b8798", veil: (a) => `rgb(0 0 0 / ${a})` });

/** The boards that hang in the room of a headset, which is always dark. */
export const ROOM = Object.freeze({
  ink: themes.dark.ink, soft: themes.dark.soft, dim: themes.dark.rule, line: themes.dark.line, words: "#b9b6c6",
  board: "rgb(10 9 14 / 0.82)", solid: "#0a090e", key: "#1b1922", hot: "#3a3747", mark: "#8f8c9c", faint: "rgb(241 239 246 / 0.35)",
});

/** The documentation on real paper. */
export const PRINT = Object.freeze({ paper: "#ffffff", ink: "#000000", text: "#111111", soft: "#444444", line: "#bbbbbb", panel: "#ffffff" });
