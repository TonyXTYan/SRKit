// One colour rule for the whole gallery: hue is the phase of ψ, brightness its size. The hues share one OKLCH lightness and
// chroma, so no phase looks brighter than another. The GLSL and JavaScript versions are the same function.

const LIGHTNESS = 0.76;
const CHROMA = 0.125;

export const GLSL_COLOUR = `
vec3 phaseColour(vec2 z) {
  float r = max(length(z), 1e-9);
  float a = ${CHROMA} * z.x / r, b = ${CHROMA} * z.y / r;
  float l = ${LIGHTNESS} + 0.3963377774 * a + 0.2158037573 * b;
  float m = ${LIGHTNESS} - 0.1055613458 * a - 0.0638541728 * b;
  float s = ${LIGHTNESS} - 0.0894841775 * a - 1.2914855480 * b;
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
  const a = (CHROMA * re) / r;
  const b = (CHROMA * im) / r;
  const l = (LIGHTNESS + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (LIGHTNESS - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (LIGHTNESS - 0.0894841775 * a - 1.291485548 * b) ** 3;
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
export const COLOUR = ["Colour", "Colour is the phase of $\\psi$, and brightness its size. The colours run once round the wheel as the phase turns by $2\\pi$, so stripes that lie closer together mean a shorter wavelength."];
