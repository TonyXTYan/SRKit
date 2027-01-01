// Draws a wavefunction in three dimensions as a glowing cloud: WebGL 2 walks a ray through it for every pixel. Cloud reads a hydrogen
// state, or two superposed, from two small tables, one along r and one along cos θ. Fog reads any ψ from a block of values.
// Both take a context, data and sizes, and know nothing about the page.

import { GLSL_COLOUR, wheel } from "./colour.js";
import { themes } from "./style.js";
import { buffer, program } from "./surface.js";

export const GAIN = 20;
const STEPS = 72; // along each ray
const COARSE = 40;

const VERTEX = `#version 300 es
in vec2 corner;
out vec2 at;
void main() { at = corner; gl_Position = vec4(corner, 0.0, 1.0); }`;

const FRAGMENT = (source) => `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler3D;
uniform vec3 eye, right, up, back; // the camera, with the edge of what there is at 1
uniform vec2 lens;         // half the picture's width and height at a distance of 1
uniform float gain;
uniform float cut;         // density below this does not show
uniform vec3 paper;        // the background, in linear light
uniform int steps;         // along the ray, 72 of them unless the computer is slow
uniform vec2 on;           // 1 if that is light and 0 if it is dark, and how strong colours are on it
in vec2 at;
out vec4 colour;
${GLSL_COLOUR}
${source}
void main() {
  vec3 ray = normalize(at.x * lens.x * right + at.y * lens.y * up - back);
  float b = dot(eye, ray);
  float d = b * b - dot(eye, eye) + 1.0;
  vec3 light = vec3(0.0);
  float clear = 1.0;           // the share of what lies behind that still shows
  if (d > 0.0) {
    float half_ = sqrt(d);
    float stride = 2.0 * half_ / float(steps);
    // Starting each ray at its own depth trades bands for fine grain.
    float s = -b - half_ + stride * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < steps && clear > 0.01; i++, s += stride) {
      vec3 p = eye + s * ray;
      if (dot(p, p) > 1.0) continue;
      vec2 z = psi(p);
      float here = max(dot(z, z) - cut, 0.0);
      float glow = 1.0 - exp(-gain * here * stride);
      if (glow < 0.002) continue;
      // Shaded by whether the cloud thins out or thickens towards the lamp, which gives it a body.
      vec2 lamp = psi(p + 0.07 * normalize(0.55 * up + 0.35 * back - 0.75 * right));
      float open_ = 1.0 - max(dot(lamp, lamp) - cut, 0.0) / (here + 0.02);
      light += clear * glow * on.y * phaseColour(z) * clamp(0.62 + 0.55 * open_, 0.16, 1.25);
      clear *= 1.0 - glow;
    }
  }
  // The z axis, one pixel wide, behind everything that glows.
  vec3 side = cross(ray, vec3(0.0, 0.0, 1.0));
  float miss = abs(dot(eye, side)) / max(length(side), 1e-6);
  float along = (eye.z - ray.z * dot(eye, ray)) / max(dot(side, side), 1e-6);
  if (abs(along) < 1.0) light += mix(0.06, -0.45, on.x) * clear * (1.0 - smoothstep(0.5, 1.5, miss / fwidth(miss)));
  colour = vec4(encode(light + clear * paper), 1.0);
}`;

const ATOM = `
uniform sampler2D radial;  // R₁, R₂ against r, up to the atom's edge
uniform sampler2D polar;   // Θ₁, Θ₂ against cos θ
uniform ivec2 turns;       // m₁, m₂
uniform vec2 beat;         // e^{−i(E₂−E₁)t}
vec2 times(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 around(vec2 e, int m) {   // e^{imφ} from e^{iφ}
  if (m < 0) e.y = -e.y;
  vec2 z = vec2(1.0, 0.0);
  for (int i = 0; i < abs(m); i++) z = times(z, e);
  return z;
}
vec2 psi(vec3 p) {
  float r = length(p);
  // Texel centres: the tables' first and last entries sit on the ends of their ranges.
  vec2 R = texture(radial, vec2((r * 1023.0 + 0.5) / 1024.0, 0.5)).rg;
  vec2 T = texture(polar, vec2(((0.5 + 0.5 * p.z / max(r, 1e-6)) * 511.0 + 0.5) / 512.0, 0.5)).rg;
  vec2 e = p.xy / max(length(p.xy), 1e-6);
  return R.x * T.x * around(e, turns.x) + R.y * T.y * times(beat, around(e, turns.y));
}
`;

/** ψ in a block of n × n × n values. The nucleus has more of them than the edge: a value at u from −1 to 1 sits at u·|u|^½. */
const BLOCK = `
uniform sampler3D block;
uniform float n;
vec2 psi(vec3 p) {
  vec3 u = sign(p) * pow(abs(p), vec3(2.0 / 3.0));
  return texture(block, (0.5 + 0.5 * u) * (1.0 - 1.0 / n) + 0.5 / n).rg;
}`;


function table(gl, width, data) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]]) {
    gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl[v]);
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, width, 1, 0, gl.RG, gl.FLOAT, data);
  return t;
}

class Volume {
  constructor(gl, source) {
    this.gl = gl;
    this.program = program(gl, VERTEX, FRAGMENT(source), "corner");
    this.quad = buffer(gl, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  }
  /** `own(at)` sets what is particular to the kind of volume. */
  render({ width, height, yaw, pitch, closer = 1, gain = GAIN, cut = 0, look = themes.dark.look, coarse = false }, own) {
    const { gl, program: { p, at } } = this;
    gl.viewport(0, 0, width, height);
    const back = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
    const right = [Math.cos(yaw), Math.sin(yaw), 0];
    const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch)];
    const { distance, lens } = Cloud.frame(width / height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    own(at);
    gl.uniform3fv(at("eye"), back.map((v) => v * distance));
    gl.uniform3fv(at("right"), right);
    gl.uniform3fv(at("up"), up);
    gl.uniform3fv(at("back"), back);
    gl.uniform2fv(at("lens"), lens.map((v) => v / closer));
    gl.uniform1f(at("gain"), gain);
    gl.uniform1f(at("cut"), cut);
    gl.uniform1i(at("steps"), coarse ? COARSE : STEPS);
    gl.uniform3fv(at("paper"), look.paper);
    gl.uniform1f(at("safeWheel"), wheel() === "safe" ? 1 : 0);
    gl.uniform2f(at("on"), look.light ? 1 : 0, look.strength);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** A camera that lets the outer sixth of the sphere, where there is next to nothing, run off the frame. */
  static frame(aspect) {
    const distance = 3.6;
    const edge = 0.84 / Math.sqrt(distance * distance - 1);
    return { distance, lens: aspect > 1 ? [edge * aspect, edge] : [edge, edge / aspect] };
  }
}

export class Cloud extends Volume {
  constructor(gl) {
    super(gl, ATOM);
  }
  setAtom(atom) {
    const { gl } = this;
    for (const t of [this.radial, this.polar]) if (t) gl.deleteTexture(t);
    // Half floats run out near 6e-8, so the radial table is sent in units of the picture's own scale.
    this.radial = table(gl, 1024, atom.radial.map((v) => v / atom.scale));
    this.polar = table(gl, 512, atom.polar);
    this.atom = atom;
  }
  /** `beat` is the phase of the second state against the first's, −(E₂ − E₁)t/ħ. */
  draw({ beat, ...state }) {
    const { gl, atom } = this;
    if (!atom) return;
    this.render(state, (at) => {
      [this.radial, this.polar].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.uniform1i(at("radial"), 0);
      gl.uniform1i(at("polar"), 1);
      gl.uniform2i(at("turns"), atom.states[0][2], atom.states[1]?.[2] ?? 0);
      gl.uniform2f(at("beat"), Math.cos(beat), Math.sin(beat));
    });
  }
}

/** Where along an axis, from −1 to 1, the values of a Fog's block sit. */
export const places = (n) => Float64Array.from({ length: n }, (_, i) => {
  const u = (2 * i) / (n - 1) - 1;
  return u * Math.sqrt(Math.abs(u));
});
export class Fog extends Volume {
  constructor(gl) {
    super(gl, BLOCK);
  }
  /** `data` has re, im pairs with x running fastest and z slowest, on `places(n)` along each axis. */
  setBlock(data, n) {
    const { gl } = this;
    if (!this.block) {
      this.block = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, this.block);
      for (const [k, v] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"], ["WRAP_R", "CLAMP_TO_EDGE"]]) {
        gl.texParameteri(gl.TEXTURE_3D, gl[`TEXTURE_${k}`], gl[v]);
      }
    }
    gl.bindTexture(gl.TEXTURE_3D, this.block);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (this.n === n) gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, n, n, n, gl.RG, gl.FLOAT, data);
    else gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG16F, n, n, n, 0, gl.RG, gl.FLOAT, data);
    this.n = n;
  }
  draw(state) {
    const { gl, block, n } = this;
    if (!block) return;
    this.render(state, (at) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_3D, block);
      gl.uniform1i(at("block"), 0);
      gl.uniform1f(at("n"), n);
    });
  }
}
