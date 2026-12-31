// One colour rule for the whole gallery: hue is the phase of ψ, brightness its size. The hues share one OKLCH lightness and
// chroma, so no phase looks brighter than another. The GLSL and JavaScript versions are the same function. There is a second wheel for the colour-blind.

const LIGHTNESS = 0.76;
const CHROMA = 0.125;
// To the colour-blind some phases of that wheel a quarter turn apart are the same colour. The safe one runs from light at 0 over orange to dark at π and back over blue: light and dark are there
// for everyone, and orange and blue for all but a few, who still have the red in the one and the green in the other. So brightness has a part in the phase, and the size of ψ is a little harder to read.
const SAFE = { lightness: 0.72, swing: 0.13, a: 0.05, b: 0.11 };
let safe = globalThis.document?.documentElement?.dataset?.wheel === "safe"; // a page has it from its reader, or a frame from its address
const tables = [];
/** Which wheel there is now: "usual" or "safe". What keeps a picture has to keep this with it: `pixels`, `layer` and `stamps` in draw.js do. */
export const wheel = () => (safe ? "safe" : "usual");
/** Takes another wheel, for every picture on the page that is drawn from now on. */
export function turnTo(name) {
  if (safe === (name === "safe")) return;
  safe = !safe;
  for (const fill of tables) fill();
}
/** Runs `fill` now, and again whenever there is another wheel: for a table of phase colours that is worked out once. */
export function tabled(fill) {
  fill();
  tables.push(fill);
}

/** A program that draws phases gives `safeWheel` 1 for the safe wheel. Left alone it is 0, for the usual one. */
export const GLSL_COLOUR = `
uniform float safeWheel;
vec3 phaseColour(vec2 z) {
  float r = max(length(z), 1e-9);
  float light = mix(${LIGHTNESS}, ${SAFE.lightness} + ${SAFE.swing} * z.x / r, safeWheel);
  float a = mix(${CHROMA} * z.x, ${SAFE.a} * z.y, safeWheel) / r, b = mix(${CHROMA}, ${SAFE.b}, safeWheel) * z.y / r;
  float l = light + 0.3963377774 * a + 0.2158037573 * b;
  float m = light - 0.1055613458 * a - 0.0638541728 * b;
  float s = light - 0.0894841775 * a - 1.2914855480 * b;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return max(vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                  -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                  -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s), 0.0);
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}`;

/** Linear-light RGB of the phase of re + i·im. */
export function phaseColour(re, im) {
  const r = Math.max(Math.hypot(re, im), 1e-9);
  const a = safe ? (SAFE.a * im) / r : (CHROMA * re) / r;
  const b = ((safe ? SAFE.b : CHROMA) * im) / r;
  const light = safe ? SAFE.lightness + (SAFE.swing * re) / r : LIGHTNESS;
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.max(v, 0));
}

export function css(linear, gain = 1) {
  const f = (v) => {
    const c = Math.min(Math.max(v * gain, 0), 1);
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  };
  return `rgb(${f(linear[0])} ${f(linear[1])} ${f(linear[2])})`;
}

/** For the notes of a lab that draws a wave this way. */
export const COLOUR = ["Colour", "Colour is the phase of $\\psi$, and brightness its size. The colours run once round the wheel as the phase turns by $2\\pi$, so stripes that lie closer together mean a shorter wavelength. The view menu has a second wheel, whose phases the colour-blind can tell apart. On that one brightness has a part in the phase too: it is light at $0$, orange at $\\pi/2$, dark at $\\pi$ and blue at $3\\pi/2$."];
