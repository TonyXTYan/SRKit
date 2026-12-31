// The colours of spacetime, for SRKit's and GRKit's labs, which take this file: colour is the Doppler factor D, by which the pitch of light has gone up on its way. Blue for light that
// arrives higher than it left, red for lower, grey for what has not changed. It goes by the logarithm, so twice and half are equally strong.
// It is a scale and not what an eye would see: that depends on the light, and most of it would leave the visible.
//
// The hues have one OKLCH lightness for each kind of paper, so none looks brighter than another.

const FULL = 2; // doublings at which the colour is as strong as it gets
const HUES = { up: (255 * Math.PI) / 180, down: (28 * Math.PI) / 180 };
const mix = (a, b, s) => a.map((v, k) => v + (b[k] - v) * s);
const hexed = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
const byte = (v) => Math.round(255 * Math.min(Math.max(v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055, 0), 1));

/** Red, green and blue from 0 to 255 of an OKLCH colour. */
export function oklch(L, C, hue) {
  const [a, b] = [C * Math.cos(hue), C * Math.sin(hue)];
  const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(byte);
}
/** The colour of light with Doppler factor `D`. `light` moves its lightness from 0, the paper, to 1, the usual, and on; `alpha` is its opacity. */
export function shift(D, theme, { light = 1, alpha = 1 } = {}) {
  const x = Math.min(Math.max(Math.log2(D) / FULL, -1), 1);
  const usual = theme.light ? 0.56 : 0.75;
  const paper = theme.light ? 1 : 0;
  const L = Math.min(Math.max(paper + (usual - paper) * light, 0), 1);
  const [r, g, b] = oklch(L, 0.17 * Math.abs(x) ** 0.55 * Math.min(light, 1), x > 0 ? HUES.up : HUES.down);
  return `rgb(${r} ${g} ${b}${alpha === 1 ? "" : ` / ${+alpha.toFixed(3)}`})`;
}
/** The same colours as bytes for a picture made of pixels: `n` steps of light, from none to `most`, three numbers each. */
export function shades(D, theme, n, most = 1.25) {
  const x = Math.min(Math.max(Math.log2(D) / FULL, -1), 1);
  const [paper, usual] = theme.light ? [1, 0.56] : [0, 0.75];
  return Array.from({ length: n }, (_, i) => {
    const light = (most * i) / (n - 1);
    return oklch(Math.min(Math.max(paper + (usual - paper) * light, 0), 1), 0.17 * Math.abs(x) ** 0.55 * Math.min(light, 1), x > 0 ? HUES.up : HUES.down);
  });
}
/** The same colour as light on a solid thing, whose lightness goes from 0 to 1 whatever the paper is, as in a photograph. */
export function lit(D, lightness) {
  const x = Math.min(Math.max(Math.log2(D) / FULL, -1), 1);
  const [r, g, b] = oklch(Math.min(Math.max(lightness, 0), 1), 0.17 * Math.abs(x) ** 0.55 * Math.min(1, 4 * lightness * (1.15 - lightness)), x > 0 ? HUES.up : HUES.down);
  return `rgb(${r} ${g} ${b})`;
}
/** A key to the colours: a strip from D = 1/4 to 4 at [x, y], `w` wide, with its numbers under it. */
export function key(c, theme, [x, y, w], h = 7) {
  const n = 24;
  for (let i = 0; i < n; i++) {
    c.fillStyle = shift(2 ** (FULL * ((2 * (i + 0.5)) / n - 1)), theme);
    c.fillRect(x + (i * w) / n, y, w / n + 0.6, h);
  }
  c.fillStyle = theme.soft;
  c.textBaseline = "alphabetic";
  for (const [at, words, align] of [[0, "÷4", "left"], [0.5, "pitch", "center"], [1, "×4", "right"]]) {
    c.textAlign = align;
    c.fillText(words, x + at * w, y + h + 13);
  }
}
/** A pitch that can be heard for a Doppler factor: an octave for every doubling, as for real sound. */
export const pitch = (D, at = 440) => Math.min(Math.max(at * D, 70), 4000);
/** A clock that runs at `rate` against one far away: the ink itself at 1, through amber to a dark red where it all but stands. */
export function rated(theme, rate) {
  const amber = hexed(theme.apart[1]);
  const red = theme.light ? [150, 16, 22] : [226, 44, 44];
  const s = Math.min(Math.max(rate, 0), 1);
  const c = s > 0.6 ? mix(amber, hexed(theme.ink), (s - 0.6) / 0.4) : mix(red, amber, s / 0.6);
  return `rgb(${c.map(Math.round).join(" ")})`;
}
