// The 3D pictures without a graphics card, a browser or a hurry: the shaders of surface.js and volume.js worked out in plain
// JavaScript, for stills. A second or two for each, and the same picture as on the screen.

import { phaseColour } from "./colour.js";
import { themes } from "./style.js";
import { camera, glass, GREY, MESH, project, turnedBody } from "./surface.js";
import { Cloud, GAIN } from "./volume.js";

const encode = (v) => 255 * (v <= 0.0031308 ? 12.92 * Math.max(v, 0) : 1.055 * Math.min(v, 1) ** (1 / 2.4) - 0.055);
const mix = (a, b, t) => a + (b - a) * t;
const unit = (v) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};

/** ψ between the grid's points, by Catmull-Rom through sixteen of them as in the shader. `u` counts along y and `v` along x. */
function sampler({ nx, ny }, data) {
  const w = (t) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];
  const keep = (i, n) => Math.min(Math.max(i, 0), n - 1);
  return (u, v) => {
    const [j0, i0] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [w(u - j0), w(v - i0)];
    let re = 0;
    let im = 0;
    for (let i = 0; i < 4; i++) {
      const row = keep(i0 - 1 + i, nx) * ny;
      for (let j = 0; j < 4; j++) {
        const q = 2 * (row + keep(j0 - 1 + j, ny));
        const weight = a[j] * b[i];
        re += weight * data[q];
        im += weight * data[q + 1];
      }
    }
    return [re, im];
  };
}

/** What Surface.draw draws, into the RGBA bytes `out`. */
export function softSurface(out, { width, height, view, relief, gain, look = themes.dark.look, dotSize, grid, data, solids = [], screen = null, dots = null, cut = 1e9, lines = 10, signed = false, part = false, hue = 0 }) {
  const { matrix: m } = view;
  const at = sampler(grid, data);
  const [x0, y0, sx, sy] = [grid.x[0], grid.y[0], grid.nx * grid.dx, grid.ny * grid.dy];
  const field = (p, q) => at(q * grid.ny, p * grid.nx);
  const tall = (z) => (signed || part ? z[0] : Math.hypot(z[0], z[1]));
  const own = phaseColour(Math.cos(hue), Math.sin(hue));
  const tone = (z) => (part ? own.map((v, k) => mix(GREY[k], v, Math.min(Math.max(z[1], 0), 1))) : phaseColour(z[0], z[1]));
  /** Pixel across, pixel down, 1/w (largest for what is nearest), for a point of the scene. */
  const put = (x, y, z) => {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * (width / 2), (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * (height / 2), 1 / w];
  };
  const near = new Float32Array(width * height); // 1/w of what shows at each pixel
  const place = new Float32Array(2 * width * height).fill(-1); // where on the floor that is, as shares of the field
  const triangle = (a, b, c, each) => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (!area) return;
    const from = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5));
    const to = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    const left = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5));
    const right = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
    for (let j = from; j <= to; j++) {
      for (let i = left; i <= right; i++) {
        const [x, y] = [i + 0.5, j + 0.5];
        const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
        const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        each(j * width + i, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), u, v);
      }
    }
  };

  // The surface: first which part of it shows at each pixel, then its colour there, once.
  const [mx, my] = MESH;
  const corners = [];
  for (let i = 0; i <= mx; i++) {
    for (let j = 0; j <= my; j++) corners.push(put(x0 + (i / mx) * sx, y0 + (j / my) * sy, relief * tall(field(i / mx, j / my))));
  }
  for (let i = 0; i < mx; i++) {
    for (let j = 0; j < my; j++) {
      const q = i * (my + 1) + j;
      for (const [a, b, c] of [[[i, j], [i + 1, j], [i, j + 1]], [[i, j + 1], [i + 1, j], [i + 1, j + 1]]]) {
        const [A, B, C] = [a, b, c].map(([k, l]) => corners[q + (k - i) * (my + 1) + (l - j)]);
        triangle(A, B, C, (pixel, d, u, v) => {
          if (d <= near[pixel]) return;
          const along = (n, k) => (a[n] * A[2] * (1 - u - v) + b[n] * B[2] * u + c[n] * C[2] * v) / d / k;
          const p = along(0, mx);
          if (x0 + p * sx > cut) return;
          near[pixel] = d;
          place[2 * pixel] = p;
          place[2 * pixel + 1] = along(1, my);
        });
      }
    }
  }
  const { paper, strength, shadow } = look;
  const rgb = new Float32Array(3 * width * height);
  for (let i = 0; i < rgb.length; i++) rgb[i] = encode(paper[i % 3]);
  const light = unit([-0.35, 0.55, 0.9]);
  const flat = Math.min(relief, 1);
  const [dp, dq] = [1 / grid.nx, 1 / grid.ny];
  const world = (pixel) => [x0 + place[2 * pixel] * sx, y0 + place[2 * pixel + 1] * sy];
  for (let j = 0, pixel = 0; j < height; j++) {
    for (let i = 0; i < width; i++, pixel++) {
      if (!near[pixel]) continue;
      const [p, q] = [place[2 * pixel], place[2 * pixel + 1]];
      const z = field(p, q);
      const size = part ? Math.abs(z[0]) : Math.hypot(z[0], z[1]);
      const shown = 1 - Math.exp(-gain * look.gain * size);
      const [x, y] = world(pixel);
      const normal = unit([
        (-relief * (tall(field(p + dp, q)) - tall(field(p - dp, q)))) / (2 * dp * sx),
        (-relief * (tall(field(p, q + dq)) - tall(field(p, q - dq)))) / (2 * dq * sy), 1,
      ]);
      const look_ = unit([view.eye[0] - x, view.eye[1] - y, view.eye[2] - relief * tall(z)]);
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const lit = mix(1, (signed ? 0.6 : 0.35) + (signed ? 0.7 : 0.85) * Math.max(dot(normal, light), 0), flat * shadow);
      const shine = flat * Math.max(dot(normal, unit(light.map((v, k) => v + look_[k]))), 0) ** 60;
      // How far a pixel reaches on the floor, for floor lines one pixel wide.
      const beside = i + 1 < width && near[pixel + 1] ? pixel + 1 : pixel - 1;
      const below = j + 1 < height && near[pixel + width] ? pixel + width : pixel - width;
      const steps = [beside, below].map((o) => (near[o] ? world(o) : [x, y]));
      const reach = [0, 1].map((k) => Math.abs(steps[0][k] - [x, y][k]) + Math.abs(steps[1][k] - [x, y][k]) || 1e-6);
      const g = [x, y].map((v, k) => (Math.abs(v / lines - Math.round(v / lines)) * lines) / reach[k]);
      const line = (look.light ? -0.16 : 0.022) * (1 - Math.min(g[0], g[1], 1));
      tone(z).forEach((v, k) => (rgb[3 * pixel + k] = encode(mix(paper[k] + line, v * lit * strength + 0.45 * shine, shown))));
    }
  }

  // Glass and light on top, tested against the surface but not hiding one another. The tints are the screen's own values.
  const lay = (pixel, tint, a) => {
    for (let k = 0; k < 3; k++) rgb[3 * pixel + k] = mix(rgb[3 * pixel + k], 255 * tint[k], a);
  };
  const face = (points, tint, a) => {
    const q = points.map((p) => put(...p));
    for (let i = 2; i < q.length; i++) triangle(q[0], q[i - 1], q[i], (pixel, d) => d >= near[pixel] && lay(pixel, tint, a));
  };
  const thick = Math.max(1, Math.round(width / 900));
  const edge = (from, to, tint, a) => {
    const [p, q] = [put(...from), put(...to)];
    const n = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), 1));
    const steep = Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0]);
    for (let i = 0; i < n; i++) {
      const [x, y, d] = p.map((v, k) => mix(v, q[k], (i + 0.5) / n));
      for (let o = 0; o < thick; o++) {
        const [X, Y] = [Math.floor(x) + (steep ? o : 0), Math.floor(y) + (steep ? 0 : o)];
        const pixel = Y * width + X;
        if (X >= 0 && Y >= 0 && X < width && Y < height && d >= near[pixel] * 0.9995) lay(pixel, tint, a);
      }
    }
  };
  for (const { outline, height: h, light: own = 0.1, ...body } of solids) {
    const tint = glass(look, own);
    if (body.lathe) {
      const { faces, rims } = turnedBody(body);
      const point = (a, i) => a.slice(3 * i, 3 * i + 3);
      for (let i = 0; i < faces.length / 3; i += 3) face([point(faces, i), point(faces, i + 1), point(faces, i + 2)], tint, own);
      for (let i = 0; i < rims.length / 3; i += 2) edge(point(rims, i), point(rims, i + 1), look.rim, 0.55);
      continue;
    }
    const n = outline.length;
    face(outline.map((p) => [...p, h]), tint, own);
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % n];
      face([[...p, 0], [...q, 0], [...q, h], [...p, h]], tint, own);
      edge([...p, h], [...q, h], look.rim, 0.55);
      edge([...p, 0], [...q, 0], look.rim, 0.55);
      if (n <= 8) edge([...p, 0], [...p, h], look.rim, 0.55);
    });
  }
  if (screen) {
    const { x, y0: a, y1: b, height: h } = screen;
    const corners4 = [[x, a, 0], [x, b, 0], [x, b, h], [x, a, h]];
    face(corners4, look.glass.map((v) => 0.86 * v), 0.07);
    corners4.forEach((p, i) => edge(p, corners4[(i + 1) % 4], look.rim, 0.45));
  }
  const r = dotSize / 2;
  for (let i = 0; i < (dots?.length ?? 0); i += 3) {
    const [x, y] = put(dots[i], dots[i + 1], dots[i + 2]);
    for (let Y = Math.max(0, Math.floor(y - r)); Y <= Math.min(height - 1, y + r); Y++) {
      for (let X = Math.max(0, Math.floor(x - r)); X <= Math.min(width - 1, x + r); X++) {
        const s = Math.min(Math.max((Math.hypot(X + 0.5 - x, Y + 0.5 - y) / r - 0.55) / 0.45, 0), 1);
        if (s < 1) lay(Y * width + X, look.dot, 0.8 * (1 - s * s * (3 - 2 * s)));
      }
    }
  }
  spread(rgb, out);
}
function spread(rgb, out) {
  for (let i = 0, n = rgb.length / 3; i < n; i++) {
    for (let k = 0; k < 3; k++) out[4 * i + k] = rgb[3 * i + k];
    out[4 * i + 3] = 255;
  }
}

/** ψ of one or two hydrogen states, from the tables of an Atom. */
function fromTables(atom, beat) {
  const [m1, m2] = [atom.states[0][2], atom.states[1]?.[2] ?? 0];
  const [c, s] = [Math.cos(beat), Math.sin(beat)];
  const table = (t, u) => {
    const i = Math.min(Math.floor(u), t.length / 2 - 2);
    return [mix(t[2 * i], t[2 * i + 2], u - i), mix(t[2 * i + 1], t[2 * i + 3], u - i)];
  };
  return (x, y, z) => {
    const r = Math.min(Math.hypot(x, y, z), 1);
    const R = table(atom.radial, r * 1023);
    const T = table(atom.polar, (0.5 + (0.5 * z) / Math.max(r, 1e-6)) * 511);
    const phi = Math.atan2(y, x);
    const [a, b] = [(R[0] * T[0]) / atom.scale, (R[1] * T[1]) / atom.scale];
    const [cu, su] = [Math.cos(m2 * phi), Math.sin(m2 * phi)];
    return [a * Math.cos(m1 * phi) + b * (c * cu - s * su), a * Math.sin(m1 * phi) + b * (c * su + s * cu)];
  };
}
/** ψ out of a Fog's block, between its values as a graphics card reads them. */
function fromBlock(block, n) {
  const place = (v) => (0.5 + 0.5 * Math.sign(v) * Math.cbrt(v * v)) * (n - 1);
  const [across, up] = [2 * n, 2 * n * n];
  return (x, y, z) => {
    const [u, v, w] = [place(x), place(y), place(z)];
    const [i, j, k] = [Math.min(Math.floor(u), n - 2), Math.min(Math.floor(v), n - 2), Math.min(Math.floor(w), n - 2)];
    const [a, b, c] = [u - i, v - j, w - k];
    const q = 2 * i + across * j + up * k;
    const row = (p) => (1 - a) * block[p] + a * block[p + 2];
    const plane = (p) => (1 - b) * row(p) + b * row(p + across);
    return [(1 - c) * plane(q) + c * plane(q + up), (1 - c) * plane(q + 1) + c * plane(q + up + 1)];
  };
}

/** What Cloud.draw or Fog.draw draws, into the RGBA bytes `out`. */
export function softCloud(out, { width, height, atom, block, n, yaw, pitch, closer = 1, beat, gain = GAIN, cut = 0, look = themes.dark.look }) {
  const back = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const right = [Math.cos(yaw), Math.sin(yaw), 0];
  const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch)];
  const { distance, lens: whole } = Cloud.frame(width / height);
  const lens = whole.map((v) => v / closer);
  const eye = back.map((v) => v * distance);
  const psi = block ? fromBlock(block, n) : fromTables(atom, beat);
  const lampward = unit(up.map((v, k) => 0.55 * v + 0.35 * back[k] - 0.75 * right[k])).map((v) => 0.07 * v);
  const { paper, strength } = look;
  const STEPS = 72;
  const axis = (0.0015 * 900) / Math.min(width, height); // about as wide on paper as a pixel's line on a screen
  for (let j = 0, q = 0; j < height; j++) {
    for (let i = 0; i < width; i++, q += 4) {
      const [u, v] = [(2 * i + 1) / width - 1, 1 - (2 * j + 1) / height];
      const ray = unit([0, 1, 2].map((k) => u * lens[0] * right[k] + v * lens[1] * up[k] - back[k]));
      const b = eye[0] * ray[0] + eye[1] * ray[1] + eye[2] * ray[2];
      const d = b * b - distance * distance + 1;
      const light = [0, 0, 0];
      let clear = 1;
      if (d > 0) {
        const half = Math.sqrt(d);
        const stride = (2 * half) / STEPS;
        const grain = 52.9829189 * ((i * 0.06711056 + j * 0.00583715) % 1);
        let at = -b - half + stride * (grain % 1);
        for (let n = 0; n < STEPS && clear > 0.01; n++, at += stride) {
          const [x, y, z] = [eye[0] + at * ray[0], eye[1] + at * ray[1], eye[2] + at * ray[2]];
          if (x * x + y * y + z * z > 1) continue;
          const [re, im] = psi(x, y, z);
          const here = Math.max(re * re + im * im - cut, 0);
          const shown = 1 - Math.exp(-gain * here * stride);
          if (shown < 0.002) continue;
          const lamp = psi(x + lampward[0], y + lampward[1], z + lampward[2]);
          const open = 1 - Math.max(lamp[0] ** 2 + lamp[1] ** 2 - cut, 0) / (here + 0.02);
          const f = clear * shown * strength * Math.min(Math.max(0.62 + 0.55 * open, 0.16), 1.25);
          phaseColour(re, im).forEach((hue, k) => (light[k] += f * hue));
          clear *= 1 - shown;
        }
      }
      const side = [ray[1], -ray[0], 0];
      const across = Math.max(Math.hypot(side[0], side[1]), 1e-6);
      const miss = Math.abs(eye[0] * side[0] + eye[1] * side[1]) / across;
      const along = (eye[2] - ray[2] * b) / across ** 2;
      const line = Math.abs(along) < 1 && miss < axis ? (look.light ? -0.45 : 0.06) * clear : 0;
      for (let k = 0; k < 3; k++) out[q + k] = encode(light[k] + line + clear * paper[k]);
      out[q + 3] = 255;
    }
  }
}
export { camera, project };
