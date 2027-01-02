// The colours of kit/shift.js as linear light, for pictures that are worked out pixel by pixel. A test holds the two together.

const HUES = [(255 * Math.PI) / 180, (28 * Math.PI) / 180];
/** Linear red, green and blue for a Doppler factor at a lightness from 0 to 1, as `lit` has it. */
export function oklab(D, lightness) {
  const x = Math.min(Math.max(Math.log2(D) / 2, -1), 1);
  const L = Math.min(Math.max(lightness, 0), 1);
  const C = 0.17 * Math.abs(x) ** 0.55 * Math.min(1, 4 * L * (1.15 - L));
  const hue = HUES[x > 0 ? 0 : 1];
  const [a, b] = [C * Math.cos(hue), C * Math.sin(hue)];
  const [l, m, s] = [(L + 0.3963377774 * a + 0.2158037573 * b) ** 3, (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, (L - 0.0894841775 * a - 1.291485548 * b) ** 3];
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
