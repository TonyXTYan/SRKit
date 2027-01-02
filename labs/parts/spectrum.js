// Real colours of things in sunlight when the light's pitch has changed. Nothing here knows a place or a speed: it is given two factors, by how much the light has gone up on its way to the camera, and by how
// much the lamp's light has gone up altogether.
//
// The lamp is a black body as hot as the Sun's surface. Its light stays that of a black body for whoever moves, only hotter or colder by the Doppler factor. A paint is three shares from 0 to 1: how much it throws
// back of the blue end, of the middle and of the red end. Beyond the eye's range it goes on as at that end, so white stays white in the ultraviolet and in the infrared, and that is an assumption about paints.

export const SUN = 5772; // kelvin
const C2 = 1.438776877e7; // hc/k in nm K
const step = (a, b, x) => {
  const s = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return s * s * (3 - 2 * s);
};
/** How much of light of a wavelength in nm a paint of each of the three kinds throws back: red end, middle, blue end. They add up to 1 at every wavelength. */
export const bands = (nm) => {
  const [blue, red] = [1 - step(475, 515, nm), step(565, 605, nm)];
  return [red, 1 - red - blue, blue];
};
/** What the eye makes of a wavelength: the CIE's 1931 observer by the fit of Wyman, Sloan and Shirley (2013), good to about 1%. */
export const eye = (nm) => {
  const lobe = (at, left, right) => Math.exp(-0.5 * ((nm - at) / (nm < at ? left : right)) ** 2);
  return [
    1.056 * lobe(599.8, 37.9, 31) + 0.362 * lobe(442, 16, 26.7) - 0.065 * lobe(501.1, 20.4, 26.2),
    0.821 * lobe(568.8, 46.9, 40.5) + 0.286 * lobe(530.9, 16.3, 31.1),
    1.217 * lobe(437, 11.8, 36) + 0.681 * lobe(459, 26, 13.8),
  ];
};
/** A black body's light at a wavelength, for one `hot` times as hot as the Sun. */
export const glow = (nm, hot) => 1 / (nm ** 5 * Math.expm1(C2 / (nm * SUN * hot)));

const WHITE = [0.9505, 1, 1.089];
/** X, Y and Z of sunlight of `hot` times the Sun's heat off each of the three kinds of paint, when it came to the eye `D` times as high in pitch as it left the paint. White paint at rest is a screen's white. */
function weigh(D, hot, by = 4) {
  const out = [0, 1, 2].map(() => [0, 0, 0]);
  for (let nm = 380; nm <= 780; nm += by) {
    const [band, seen, light] = [bands(nm * D), eye(nm), glow(nm, hot)]; // what comes in at nm left the paint at nm·D
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) out[i][k] += band[i] * seen[k] * light;
  }
  return out;
}
const rest = [0, 1, 2].map((k) => weigh(1, 1).reduce((sum, one) => sum + one[k], 0));
export const colour = (D, hot, by = 4) => weigh(D, hot, by).map((one) => one.map((v, k) => (v * WHITE[k] * by) / (4 * rest[k])));

/** The same as a table by the logarithms of both, for a picture with a colour at every pixel. Each entry is the logarithm of X, Y, Z, and a 1, for the three kinds of paint one under another. */
export const GRID = { d: [-4, 1 / 8, 65], hot: [-5, 1 / 8, 105] };
let made = null;
export function table() {
  if (made) return made;
  const { d: [d0, dd, nd], hot: [h0, dh, nh] } = GRID;
  made = { width: nd, height: 3 * nh, data: new Float32Array(4 * nd * 3 * nh) };
  for (let j = 0; j < nh; j++) for (let i = 0; i < nd; i++) {
    weigh(2 ** (d0 + dd * i), 2 ** (h0 + dh * j), 10).forEach((one, k) => {
      const at = 4 * ((k * nh + j) * nd + i);
      for (let c = 0; c < 3; c++) made.data[at + c] = Math.log(Math.max((2.5 * one[c] * WHITE[c]) / rest[c], 1e-30));
      made.data[at + 3] = 1;
    });
  }
  return made;
}
export const RGB = [3.2406, -1.5372, -0.4986, -0.9689, 1.8758, 0.0415, 0.0557, -0.204, 1.057];
/** Linear red, green and blue from the table, for a paint and the two factors. */
export function shone(out, [r, g, b], D, hot) {
  const { d: [d0, dd, nd], hot: [h0, dh, nh] } = GRID;
  const { data } = table();
  const u = Math.min(Math.max((Math.log2(D) - d0) / dd, 0), nd - 1.001);
  const v = Math.min(Math.max((Math.log2(hot) - h0) / dh, 0), nh - 1.001);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [s, t] = [u - i, v - j];
  let [X, Y, Z] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const share = k === 0 ? r : k === 1 ? g : b;
    if (!share) continue;
    const a = 4 * ((k * nh + j) * nd + i);
    const c = a + 4 * nd;
    const at = (m) => Math.exp((1 - t) * ((1 - s) * data[a + m] + s * data[a + 4 + m]) + t * ((1 - s) * data[c + m] + s * data[c + 4 + m]));
    X += share * at(0);
    Y += share * at(1);
    Z += share * at(2);
  }
  for (let k = 0; k < 3; k++) out[k] = RGB[3 * k] * X + RGB[3 * k + 1] * Y + RGB[3 * k + 2] * Z;
  return out;
}
