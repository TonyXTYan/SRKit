// Runs the shader of trace.glsl.js: one picture of a scene or several in one canvas, each in a rectangle of its own.

import { table } from "./spectrum.js";
import { CORNERS, MOST, SHADER } from "./trace.glsl.js";
import { NAMES, PAINTS } from "./things.js";
import { LAMP, atRest } from "./trace.js";

/** What the shader is given for a scene of trace.js, in a picture `high` pixels high: each with how many numbers it has, "i" for a whole one and "m" for a matrix. */
export function given(v, high, samples = 1) {
  const list = (from) => Array.from({ length: MOST }, (_, i) => v.solids[i]?.slice(from, from + 4) ?? [0, 0, 0, 0]).flat();
  return {
    uTable: ["i", 0], uCount: ["i", v.solids.length], uPaint: ["i", v.paint], uSamples: ["i", samples],
    uA: ["4", list(0)], uB: ["4", list(4)], uC: ["4", list(8)], uHalf: ["3", v.half], uPaints: ["4", NAMES.flatMap((name) => PAINTS[name])],
    uEyeS: ["4", v.eyeS], uEyeB: ["4", v.eyeB], uToS: ["2", v.toS], uToB: ["2", v.toB], uSB: ["2", v.sb],
    uRight: ["3", v.right], uUp: ["3", v.up], uAhead: ["3", v.ahead], uLens: ["4", [v.zoom, v.cx, high - v.cy, v.delay]], uMore: ["4", [v.far, v.speed, +v.near, +v.away]],
    uSun: ["3", LAMP], uLight: ["3", v.light], uRest: ["m", atRest.flat()],
  };
}
const SET = { 2: "uniform2fv", 3: "uniform3fv", 4: "uniform4fv" };

/** A canvas out of sight that draws scenes, or null where there is no WebGL 2. */
export class Tracer {
  static make() {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
    if (!gl?.createShader) return null;
    try {
      return new Tracer(canvas, gl);
    } catch (e) {
      console.warn(e);
      return null;
    }
  }
  constructor(canvas, gl) {
    Object.assign(this, { canvas, gl, lost: false });
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.#make();
      this.lost = false;
      this.again?.();
    });
    this.#make();
  }
  #make() {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, CORNERS], [gl.FRAGMENT_SHADER, SHADER]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`the shader of the street: ${gl.getProgramInfoLog(program)} ${gl.getAttachedShaders(program).map((it) => gl.getShaderInfoLog(it)).join(" ")}`);
    this.program = program;
    this.at = new Map();
    const { width, height, data } = table();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.SCISSOR_TEST);
  }
  /** Draws `[{ scene, at: [x, y, w, h] }, …]`, in pixels from the top left, into a canvas of that size. */
  draw(width, height, parts, samples = 1) {
    const { gl, canvas, program, at } = this;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    for (const { scene, at: [x, y, w, h] } of parts) {
      gl.scissor(x, height - y - h, w, h);
      for (const [name, [kind, value]] of Object.entries(given(scene, height, samples))) {
        if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name));
        const place = at.get(name);
        if (kind === "i") gl.uniform1i(place, value);
        else if (kind === "m") gl.uniformMatrix3fv(place, false, value);
        else gl[SET[kind]](place, value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  /** Waits until all is drawn, and says how many ms that was from `from` on. */
  wait(from) {
    const { gl } = this;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return performance.now() - from;
  }
  /** The picture as RGBA bytes from the top left. */
  read(out, width, height) {
    const { gl } = this;
    const rows = new Uint8Array(4 * width * height);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rows);
    for (let j = 0; j < height; j++) out.set(rows.subarray(4 * width * (height - 1 - j), 4 * width * (height - j)), 4 * width * j);
  }
  destroy() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.width = this.canvas.height = 1;
  }
}
