// The shader that draws what goes past and its street on a graphics card. trace.js has the same sums in plain JavaScript, with the reasons for them, and is what this is held against.

import { NAMES, PATTERNS, STREET, LOW, DIAL } from "./things.js";
import { GRID, RGB } from "./spectrum.js";

const f = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
const P = (name) => NAMES.indexOf(name);
export const MOST = 24; // solids in one thing

export const CORNERS = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;

export const SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 result;
uniform sampler2D uTable;
uniform vec4 uA[${MOST}], uB[${MOST}], uC[${MOST}];
uniform int uCount, uPaint, uSamples;
uniform vec3 uHalf;
uniform vec4 uPaints[${NAMES.length}];
uniform vec4 uEyeS, uEyeB;       // the camera's event: time, place
uniform vec2 uToS, uToB, uSB;    // cosh and sinh of the rapidities from the camera to the street and to the thing, and from the street to the thing
uniform vec3 uRight, uUp, uAhead;
uniform vec4 uLens;              // pixels to a slope of 1, the middle in pixels, how much of light's delay counts
uniform vec4 uMore;              // distance of the track, turning speed of wheels, and whether the near and the far side of the street stand
uniform vec3 uSun, uLight;       // where the lamp is, and how bright: lamp, fill, sky
uniform mat3 uRest;              // linear red, green and blue of the three paints at rest

const float EPS = 2e-3, NONE = 1e9;
struct Hit { float s; vec3 p; vec3 n; vec4 w; vec3 u; float glow; };

vec4 boost(vec4 K, vec2 cs) { return vec4(cs.x * K.x + cs.y * K.y, cs.x * K.y + cs.y * K.x, K.zw); }
vec3 whole(vec3 d) { return mix(d, vec3(1e-6), lessThan(abs(d), vec3(1e-6))); }
uint hash(int k, int row) {
  uint h = uint(k + 4096) * 374761393u + uint(row) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
float part(uint h, int i) { return float((h >> (8 * i)) & 255u) / 255.0; }
float cover(float edge, float px) { return clamp(0.5 - edge / px, 0.0, 1.0); } // how much of a pixel is inside an edge, below zero inside

// --- solids, each about its own middle: the way to the front of it, or NONE
float onBox(vec3 o, vec3 d, vec3 a, float r, out vec3 n) {
  vec3 m = 1.0 / d, q = m * o, k = abs(m) * (a + r);
  vec3 t1 = -q - k, t2 = -q + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  if (tn > tf || tn < 0.0) return NONE;
  float t = tn;
  if (r > 0.0) {
    vec3 p = o + t * d, s = sign(p);
    vec3 ro = o * s, rd = d * s;
    p = p * s - a;
    p = max(p, p.yzx);
    if (min(min(p.x, p.y), p.z) >= 0.0) {
      vec3 oc = ro - a, dd = rd * rd, oo = oc * oc, od = oc * rd;
      float rr = r * r;
      t = NONE;
      float b = od.x + od.y + od.z, h = b * b - (oo.x + oo.y + oo.z - rr);
      if (h > 0.0) t = -b - sqrt(h);
      float e = dd.y + dd.z; b = od.y + od.z; h = b * b - e * (oo.y + oo.z - rr);
      if (h > 0.0) { h = (-b - sqrt(h)) / e; if (h > 0.0 && h < t && abs(ro.x + rd.x * h) < a.x) t = h; }
      e = dd.z + dd.x; b = od.z + od.x; h = b * b - e * (oo.z + oo.x - rr);
      if (h > 0.0) { h = (-b - sqrt(h)) / e; if (h > 0.0 && h < t && abs(ro.y + rd.y * h) < a.y) t = h; }
      e = dd.x + dd.y; b = od.x + od.y; h = b * b - e * (oo.x + oo.y - rr);
      if (h > 0.0) { h = (-b - sqrt(h)) / e; if (h > 0.0 && h < t && abs(ro.z + rd.z * h) < a.z) t = h; }
      if (t >= NONE) return NONE;
    }
    p = o + t * d;
    n = sign(p) * normalize(max(abs(p) - a, 1e-6));
  } else n = -sign(d) * step(vec3(tn), t1);
  return t;
}
float onBall(vec3 o, vec3 d, float r) {
  float b = dot(o, d), h = b * b - dot(o, o) + r * r;
  if (h < 0.0) return NONE;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : NONE;
}
/** A closed cylinder whose axis is z. */
float onTin(vec3 o, vec3 d, float r, float half_, out vec3 n) {
  float t = NONE, a = dot(d.xy, d.xy), b = dot(o.xy, d.xy), h = b * b - a * (dot(o.xy, o.xy) - r * r);
  if (h > 0.0) {
    float s = (-b - sqrt(h)) / a;
    if (s > 0.0 && abs(o.z + s * d.z) < half_) { t = s; n = vec3((o.xy + s * d.xy) / r, 0.0); }
  }
  float s = (-half_ * sign(d.z) - o.z) / d.z;
  vec2 q = o.xy + s * d.xy;
  if (s > 0.0 && s < t && dot(q, q) < r * r) { t = s; n = vec3(0.0, 0.0, -sign(d.z)); }
  return t;
}
vec3 turned(vec3 v, int axis) { return axis == 2 ? v : axis == 0 ? v.yzx : v.zxy; }
vec3 back(vec3 v, int axis) { return axis == 2 ? v : axis == 0 ? v.zxy : v.yzx; }

// --- what is painted on them
vec3 dial(vec2 q, float time, float px) { // q from -1 to 1, up is up, as it is read
  float r = length(q);
  vec3 c = mix(uPaints[${P("ink")}].xyz, uPaints[${P("cream")}].xyz, cover(r - 0.92, px));
  float a = atan(q.x, q.y) * ${f(12 / (2 * Math.PI))}, near = abs(a - floor(a + 0.5)) * ${f((2 * Math.PI) / 12)} * r;
  c = mix(c, uPaints[${P("ink")}].xyz, cover(max(near - 0.03, abs(r - 0.8) - 0.07), px));
  float w = time * ${f((2 * Math.PI) / DIAL)};
  vec2 way = vec2(sin(w), cos(w));
  float along = dot(q, way), side = abs(q.x * way.y - q.y * way.x);
  c = mix(c, uPaints[${P("red")}].xyz, cover(max(side - 0.045, abs(along - 0.28) - 0.48), px));
  return mix(c, uPaints[${P("ink")}].xyz, cover(r - 0.09, px));
}
vec3 pips(vec3 p, vec3 a, vec3 base, float px) {
  vec3 q = p / a, m = abs(q);
  int axis = m.x > m.y && m.x > m.z ? 0 : m.y > m.z ? 1 : 2;
  float s = axis == 0 ? sign(q.x) : axis == 1 ? sign(q.y) : sign(q.z);
  vec2 c = axis == 0 ? q.yz : axis == 1 ? q.zx : q.xy;
  c.x *= s;
  int n = axis == 0 ? (s > 0.0 ? 1 : 6) : axis == 1 ? (s > 0.0 ? 5 : 2) : (s > 0.0 ? 3 : 4);
  float e = 9.0;
  if (n == 1 || n == 3 || n == 5) e = length(c);
  if (n > 1) e = min(e, length(abs(c.x + c.y) > abs(c.x - c.y) ? abs(c) - 0.5 : vec2(9.0)));
  if (n > 3) e = min(e, length(abs(c) - 0.5));
  if (n == 6) e = min(e, length(vec2(c.x, abs(c.y) - 0.5)));
  float r = n == 1 ? 0.24 : 0.16;
  return mix(base, uPaints[n == 1 ? ${P("red")} : ${P("ink")}].xyz, cover(e - r, px / a.x));
}

/** The first solid of the thing along a ray in its own frame. Its time goes on by kt for each unit of the way. */
bool onThing(vec3 o, vec3 d, float t0, float kt, float pix, bool any, inout Hit hit) {
  vec3 m = 1.0 / d, k = abs(m) * (uHalf + 0.02), q = m * o;
  float tn = max(max(-q.x - k.x, -q.y - k.y), -q.z - k.z), tf = min(min(-q.x + k.x, -q.y + k.y), -q.z + k.z);
  if (tn > tf || tf < 0.0) return false;
  float best = hit.s;
  vec3 n = vec3(0.0), normal = vec3(0.0);
  int which = -1, sub = 0;
  float rim = 0.0;
  for (int i = 0; i < uCount; i++) {
    int kind = int(uA[i].x);
    vec3 p = o - uB[i].xyz;
    float t = NONE;
    int kindOf = 0;
    if (kind == 0) t = onBox(p, d, uC[i].xyz, uC[i].w, n);
    else if (kind == 1) { t = onBall(p, d, uC[i].x); if (t < NONE) n = (p + t * d) / uC[i].x; }
    else if (kind == 2) {
      int axis = int(uB[i].w);
      t = onTin(turned(p, axis), turned(d, axis), uC[i].x, uC[i].y, n);
      n = back(n, axis);
    } else if (kind == 3) {
      float apart = uB[i].w, r = uC[i].x, h = uC[i].y, in_ = r - uC[i].z;
      for (int side = -1; side < 2; side += 2) {
        if (apart == 0.0 && side > 0) break;
        vec3 c = p - vec3(0.0, apart * float(side), 0.0);
        float a = d.x * d.x + d.z * d.z, b = c.x * d.x + c.z * d.z, e = c.x * c.x + c.z * c.z;
        float s = (-h * sign(d.y) - c.y) / d.y; // the face turned to the ray: tyre and hub
        vec2 g = c.xz + s * d.xz;
        float l = length(g);
        if (s > 0.0 && s < t && l < r && (l > in_ || l < uA[i].w)) { t = s; n = vec3(0.0, -sign(d.y), 0.0); kindOf = l > in_ ? 1 : 2; }
        s = -c.y / d.y; // the spokes, in the middle of it
        g = c.xz + s * d.xz;
        l = length(g);
        if (s > 0.0 && s < t && l < in_) {
          float turn = atan(g.y, g.x) + uMore.y / r * (t0 + kt * s);
          float each = ${f(2 * Math.PI)} / uA[i].z, off = turn / each;
          int spoke = int(floor(off + 0.5));
          float aside = abs(off - floor(off + 0.5)) * each * l;
          if (aside < 0.022 + 0.03 * (r - l) * (1.0 - l / r)) { t = s; n = vec3(0.0, -sign(d.y), 0.0); kindOf = (spoke % int(uA[i].z)) == 0 ? 4 : 3; }
        }
        float w = b * b - a * (e - r * r);
        if (w > 0.0) { // the tread
          s = (-b - sqrt(w)) / a;
          if (s > 0.0 && s < t && abs(c.y + s * d.y) < h) { t = s; n = vec3(c.x + s * d.x, 0.0, c.z + s * d.z) / r; kindOf = 1; }
          w = b * b - a * (e - in_ * in_);
          if (w > 0.0) { // and the inner side of the tyre, across the gaps
            s = (-b + sqrt(w)) / a;
            if (s > 0.0 && s < t && abs(c.y + s * d.y) < h) { t = s; n = -vec3(c.x + s * d.x, 0.0, c.z + s * d.z) / in_; kindOf = 1; }
          }
        }
      }
    } else { // the lattice, from cell to cell
      float step_ = uA[i].w, rod = uC[i].x, node = uC[i].y;
      vec3 count = uB[i].xyz, half_ = (count - 1.0) * 0.5;
      float s = max(tn, 0.0);
      vec3 at = (o + s * d) / step_ + half_ + 0.5;
      vec3 cell = clamp(floor(at), vec3(0.0), count - 1.0);
      for (int j = 0; j < 14; j++) {
        vec3 mid = (cell - half_) * step_, c = o - mid;
        float one = onBall(c, d, node);
        if (one < t) { t = one; n = (c + t * d) / node; kindOf = 5; }
        vec3 lo = -0.5 * step_ * step(0.5, cell), hi = 0.5 * step_ * step(cell, count - 1.5);
        for (int axis = 0; axis < 3; axis++) {
          vec3 e = vec3(axis == 0, axis == 1, axis == 2), width = mix(vec3(rod), 0.5 * (hi - lo), e), n1;
          one = onBox(c - 0.5 * (hi + lo) * e, d, width, 0.0, n1);
          if (one < t) { t = one; n = n1; kindOf = 6 + axis; }
        }
        vec3 ends = ((cell - half_ + 0.5 * sign(d)) * step_ - o) * m;
        float next = min(min(ends.x, ends.y), ends.z);
        if (t < next + node) break;
        cell += sign(d) * step(ends, vec3(next));
        if (any_outside(cell, count)) break;
      }
    }
    if (t < best) {
      if (any) return true;
      best = t; which = i; normal = n; sub = kindOf;
    }
  }
  if (which < 0) return false;
  hit.s = best;
  hit.p = o + best * d;
  hit.n = normal;
  hit.u = vec3(0.0);
  hit.glow = 0.0;
  vec4 A = uA[which], C = uC[which];
  int name = int(A.y), pattern = int(A.z), kind = int(A.x);
  vec3 p = hit.p - uB[which].xyz;
  float px = max(best * pix, 1e-4);
  hit.w = uPaints[name];
  if (name == ${P("lamp")}) hit.glow = 1.0;
  if (kind == 3) {
    vec3 g = vec3(p.x, 0.0, p.z);
    hit.u = vec3(p.z, 0.0, -p.x) * uMore.y / C.x;
    if (sub == 1) hit.w = uPaints[${P("steel")}];
    if (sub == 2) hit.w = uPaints[${P("ink")}];
    if (sub == 4) hit.w = uPaints[${P("red")}];
  } else if (kind == 4) hit.w = uPaints[sub == 5 ? ${P("ivory")} : sub == 6 ? ${P("red")} : sub == 7 ? ${P("green")} : ${P("blue")}];
  else if (pattern == ${PATTERNS.pips}) hit.w.xyz = pips(p, C.xyz + C.w, hit.w.xyz, px);
  else if (pattern == ${PATTERNS.checks}) {
    int i = int(floor(atan(p.y, p.x) * ${f(6 / Math.PI)} + 12.0)), j = int(floor(acos(clamp(p.z / C.x, -1.0, 1.0)) * ${f(6 / Math.PI)}));
    if ((i + j) % 2 == 1) hit.w = uPaints[${P("ivory")}];
  } else if (pattern == ${PATTERNS.dial}) {
    if (abs(normal.y) > 0.5) hit.w.xyz = dial(vec2(-sign(normal.y) * p.x, p.z) / C.x, t0 + kt * best, px / C.x);
    else hit.w = uPaints[${P("brass")}];
  } else if (pattern == ${PATTERNS.windows}) {
    vec3 a = C.xyz + C.w;
    if (normal.z > 0.6) hit.w = uPaints[${P("slate")}];
    else if (abs(normal.y) > 0.6) {
      float n_ = A.w > 0.0 ? 1.0 : 5.0, each = 1.8 * a.x / n_, off = p.x / each + 0.5 * (n_ - 1.0);
      float aside = abs(off - clamp(floor(off + 0.5), 0.0, n_ - 1.0)) * each;
      hit.w = mix(hit.w, uPaints[${P("glass")}], cover(max(aside - 0.34 * each, abs(p.z - 0.3 * a.z) - 0.3 * a.z), px));
      hit.w = mix(hit.w, uPaints[${P("cream")}], cover(abs(p.z + 0.2 * a.z) - 0.02, px));
    } else if (A.w == 0.0) hit.w = uPaints[${P("slate")}];
  } else if (pattern == ${PATTERNS.ends}) {
    if (abs(normal.x) > 0.5) hit.w = mix(uPaints[${P("ink")}], uPaints[${P("brass")}], cover(abs(length(p.yz) - 0.72 * C.x) - 0.015, px));
    else hit.w = mix(hit.w, uPaints[${P("brass")}], cover(abs(p.x - 0.34 * floor(p.x / 0.34 + 0.5)) - 0.018, px));
  }
  return true;
}

/** From where to where along a ray a wall of the street's rows can be met. */
vec2 between(vec3 o, vec3 m, vec3 lo, vec3 hi) {
  vec3 a = (lo - o) * m, b = (hi - o) * m, n = min(a, b), x = max(a, b);
  return vec2(max(max(n.x, n.y), max(n.z, 0.0)), min(min(x.x, x.y), x.z));
}
bool onStreet(vec3 o, vec3 d, float t0, float kt, float pix, bool any, inout Hit hit) {
  vec3 m = 1.0 / d, n;
  float far = uMore.x, best = hit.s;
  int what = 0;
  vec4 w = vec4(0.0);
  vec3 normal = vec3(0.0), at = vec3(0.0);
  uint mark = 0u;
  if (!any) {
    float s = (${f(LOW)} - o.z) / d.z;
    if (s > 0.0 && s < best) { best = s; what = 1; normal = vec3(0.0, 0.0, 1.0); }
  }
  for (int side = -1; side < 2; side += 2) { // the rails
    vec3 p = o - vec3(0.0, far + float(side) * ${f(STREET.rail)}, ${f(LOW + 0.05)});
    vec2 in_ = between(p, m, vec3(-${f(STREET.reach)}, -0.035, -0.05), vec3(${f(STREET.reach)}, 0.035, 0.05));
    if (in_.x < in_.y && in_.x > EPS && in_.x < best) {
      if (any) return true;
      best = in_.x; what = 2; vec3 q = abs(p + best * d) - vec3(0.0, 0.035, 0.05); normal = q.z > q.y ? vec3(0.0, 0.0, 1.0) : vec3(0.0, -sign(d.y), 0.0);
    }
  }
  for (int row = 0; row < 6; row++) {
    bool near_ = (row & 1) == 1;
    if ((near_ ? uMore.z : uMore.w) < 0.5) continue;
    float y = row < 2 ? ${f(STREET.house)} : row < 4 ? ${f(STREET.tree)} : ${f(STREET.post)};
    float deep = row < 2 ? ${f(STREET.deep)} : row < 4 ? 0.62 : 0.06, tall = row < 2 ? 5.2 : row < 4 ? 2.1 : 2.6, shift = row < 2 ? 0.0 : row < 4 ? 0.0 : ${f(STREET.step / 2)};
    if (near_) y = -y;
    vec3 p = o - vec3(-shift, far + y, ${f(LOW)});
    vec2 in_ = between(p, m, vec3(-${f(STREET.reach)}, -deep, 0.0), vec3(${f(STREET.reach)}, deep, tall));
    if (in_.x >= in_.y || in_.x > best) continue;
    float cell = floor((p.x + in_.x * d.x) / ${f(STREET.step)} + 1e-4 * sign(d.x)), go = sign(d.x);
    for (int j = 0; j < 31; j++) {
      vec3 c = p - vec3((cell + 0.5) * ${f(STREET.step)}, 0.0, 0.0);
      uint h = hash(int(cell), row);
      float t = NONE;
      int kind = 3;
      if (row < 2) {
        float a = 1.3 + 0.55 * part(h, 0), z = 1.9 + 1.7 * part(h, 1);
        float from = -NONE, to = NONE;
        vec3 on = vec3(0.0);
        float s1 = (-go * a - c.x) * m.x, s2 = (go * a - c.x) * m.x;
        if (s1 > from) { from = s1; on = vec3(-go, 0.0, 0.0); }
        to = min(to, s2);
        float gy = sign(d.y);
        s1 = (-gy * ${f(STREET.deep)} - c.y) * m.y; s2 = (gy * ${f(STREET.deep)} - c.y) * m.y;
        if (s1 > from) { from = s1; on = vec3(0.0, -gy, 0.0); }
        to = min(to, s2);
        for (int slope = -1; slope < 2; slope += 2) {
          vec3 pn = vec3(0.0, 0.591364 * float(slope), 0.806405);
          float rest = dot(pn, vec3(0.0, ${f(STREET.deep)} * float(slope), z)) - dot(pn, c), turn = dot(pn, d);
          if (turn < 0.0) { if (rest / turn > from) { from = rest / turn; on = pn; } } else to = min(to, rest / max(turn, 1e-7));
        }
        if (from < to && from > EPS) { t = from; n = on; }
      } else if (row < 4) {
        float size = 0.44 + 0.16 * part(h, 0);
        t = onBall(c - vec3(0.0, 0.0, 1.35), d, size);
        if (t < NONE) n = (c - vec3(0.0, 0.0, 1.35) + t * d) / size;
        vec3 n1;
        float s = onTin(c - vec3(0.0, 0.0, 0.5), d, 0.06, 0.5, n1);
        if (s < t) { t = s; n = n1; kind = 4; }
      } else {
        t = onTin(c - vec3(0.0, 0.0, 1.0), d, 0.035, 1.0, n);
        kind = 5;
        vec3 n1, q = c - vec3(0.0, 0.0, 2.25);
        float s = onTin(turned(q, 1), turned(d, 1), 0.32, 0.05, n1);
        if (s < t) { t = s; n = back(n1, 1); kind = 6; }
      }
      if (t < NONE && t > EPS) {
        if (t < best) {
          if (any) return true;
          best = t; what = row < 2 ? 7 : kind; normal = n; at = c + t * d; mark = h;
        }
        break;
      }
      float next = ((cell + 0.5 + 0.5 * go) * ${f(STREET.step)} - p.x) * m.x;
      if (next > in_.y || next > best) break;
      cell += go;
    }
  }
  if (what == 0 || any) return false;
  hit.s = best;
  hit.p = o + best * d;
  hit.n = normal;
  hit.u = vec3(0.0);
  hit.glow = 0.0;
  float px = max(best * pix, 1e-4), flat_ = px / max(abs(d.z), 0.02);
  if (what == 1) {
    float y = hit.p.y - far, x = hit.p.x, off = abs(x - floor(x + 0.5));
    if (abs(y) < 0.85) {
      float every = mod(floor(x + 0.5), 5.0) < 0.5 ? 1.7 : 1.0;
      w = mix(uPaints[${P("gravel")}], uPaints[${P("wood")}] * every, cover(max(off - 0.13, abs(y) - 0.62), flat_));
    } else if (abs(y) < ${f(STREET.paved)}) {
      float across = abs(y - floor(y + 0.5)), odd = mod(floor(x + 0.5) + floor(y + 0.5), 2.0);
      w = uPaints[${P("stone")}] * (0.94 + 0.1 * odd * min(1.0, 0.4 / flat_));
      w *= 1.0 - 0.45 * max(cover(0.5 - off - 0.02, flat_), cover(0.5 - across - 0.02, flat_));
    } else w = uPaints[${P("grass")}] * (0.9 + 0.2 * part(hash(int(floor(x)), int(floor(y)) + 64), 1) * min(1.0, 0.5 / flat_));
    w.w = 0.0;
  } else if (what == 2) w = uPaints[${P("steel")}];
  else if (what == 3) w = uPaints[${P("leaf")}] * (0.8 + 0.5 * part(mark, 2));
  else if (what == 4) w = uPaints[${P("wood")}];
  else if (what == 5) w = uPaints[${P("slate")}];
  else if (what == 6) {
    if (abs(normal.y) > 0.5) w.xyz = dial(vec2(-sign(normal.y) * at.x, at.z - 2.25) / 0.32, t0 + kt * best, px / 0.32);
    else w = uPaints[${P("slate")}];
  } else {
    int pick = int(mark >> 24) % 4;
    w = uPaints[pick == 0 ? ${P("brick")} : pick == 1 ? ${P("cream")} : pick == 2 ? ${P("stone")} : ${P("brick")}] * (0.85 + 0.25 * part(mark, 2));
    w.w = 0.0;
    if (normal.z > 0.1) w = uPaints[${P("slate")}] * (0.8 + 0.7 * part(mark, 2)) * (0.92 + 0.08 * step(0.5, fract(at.z * 4.0)));
    else if (abs(normal.y) > 0.5) {
      float col = at.x / 0.85, up = at.z / 1.1, floor_ = floor(up);
      float aside = abs(col - clamp(floor(col + 0.5), -1.0, 1.0)) * 0.85, over_ = abs(up - floor_ - 0.55) * 1.1;
      bool door = floor_ < 0.5 && abs(col) < 0.5;
      float wall = 1.9 + 1.7 * part(mark, 1);
      if (door) w = mix(w, uPaints[${P("wood")}], cover(max(abs(at.x) - 0.2, at.z - 0.95), px));
      else if (floor_ * 1.1 + 0.95 < wall) {
        w = mix(w, uPaints[${P("ivory")}], cover(max(aside - 0.22, over_ - 0.33), px));
        w = mix(w, uPaints[${P("glass")}], cover(max(aside - 0.18, over_ - 0.29), px));
      }
    }
  }
  hit.w = w;
  return true;
}

// --- light
vec3 shone(vec3 w, float D, float hot) {
  vec2 at = clamp((log2(vec2(D, hot)) - vec2(${f(GRID.d[0])}, ${f(GRID.hot[0])})) / vec2(${f(GRID.d[1])}, ${f(GRID.hot[1])}), vec2(0.0), vec2(${f(GRID.d[2] - 1.001)}, ${f(GRID.hot[2] - 1.001)}));
  ivec2 i = ivec2(at);
  vec2 s = at - vec2(i);
  vec3 xyz = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    ivec2 q = i + ivec2(0, k * ${GRID.hot[2]});
    vec3 a = mix(texelFetch(uTable, q, 0).xyz, texelFetch(uTable, q + ivec2(1, 0), 0).xyz, s.x), b = mix(texelFetch(uTable, q + ivec2(0, 1), 0).xyz, texelFetch(uTable, q + ivec2(1, 1), 0).xyz, s.x);
    xyz += w[k] * exp(mix(a, b, s.y));
  }
  return vec3(dot(vec3(${RGB.slice(0, 3).map(f).join(", ")}), xyz), dot(vec3(${RGB.slice(3, 6).map(f).join(", ")}), xyz), dot(vec3(${RGB.slice(6).map(f).join(", ")}), xyz));
}
vec3 tint(float D, float L) {
  float x = clamp(log2(D) * 0.5, -1.0, 1.0), l = clamp(L, 0.0, 1.0);
  float C = 0.17 * pow(abs(x), 0.55) * min(1.0, 4.0 * l * (1.15 - l)), hue = x > 0.0 ? ${f((255 * Math.PI) / 180)} : ${f((28 * Math.PI) / 180)};
  vec2 ab = C * vec2(cos(hue), sin(hue));
  vec3 q = vec3(l + 0.3963377774 * ab.x + 0.2158037573 * ab.y, l - 0.1055613458 * ab.x - 0.0638541728 * ab.y, l - 0.0894841775 * ab.x - 1.291485548 * ab.y);
  q = q * q * q;
  return vec3(4.0767416621 * q.x - 3.3077115913 * q.y + 0.2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - 0.3413193965 * q.z, -0.0041960863 * q.x - 0.7034186147 * q.y + 1.707614701 * q.z);
}
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
/** Brought within what a screen can show: bright light bends towards white and keeps its hue as long as it can. */
vec3 shown(vec3 c) {
  float Y = max(dot(c, LUM), 1e-9), to = Y < 0.7 ? Y : 0.7 + 0.3 * (1.0 - exp((0.7 - Y) / 0.3));
  c *= to / Y;
  float low = min(min(c.x, c.y), c.z), high = max(max(c.x, c.y), c.z);
  if (low < 0.0) c = mix(c, vec3(to), low / (low - to));
  if (high > 1.0) c = mix(c, vec3(to), (high - 1.0) / max(high - to, 1e-6));
  return clamp(c, 0.0, 1.0);
}
/** A surface's own light or the sky's, and the lamp's off it. */
vec3 paintOf(vec3 w, float own, float lamp, float shine, float D, float Din) {
  if (uPaint < 3) {
    vec3 c = uRest * w * (own + lamp) + shine;
    if (uPaint == 0) return c;
    float L = 0.93 * pow(max(dot(c, LUM), 0.0), 0.3333333);
    if (uPaint == 2) L *= clamp(0.6 + 0.16 * 1.7371779 * log(D), 0.14, 0.92) / 0.7;
    return tint(D, L);
  }
  float hot = D * Din;
  vec3 a = shone(w * own, D, D), b = shone(w * lamp + shine, D, hot);
  if (uPaint == 3) return a + b / (Din * Din);
  return a / max(dot(shone(vec3(1.0), D, D), LUM), 1e-20) + b / max(dot(shone(vec3(1.0), D, hot), LUM), 1e-20);
}
vec3 sky(vec3 d, float D) {
  float up = clamp(d.z * 1.6 + 0.02, 0.0, 1.0);
  return paintOf(mix(uPaints[${P("sky")}].xyz, uPaints[${P("zenith")}].xyz, sqrt(up)), uLight.z, 0.0, 0.0, D, 1.0);
}

vec3 look(vec2 at) {
  float delay = uLens.w, pix = 1.0 / uLens.x;
  vec2 q = (at - uLens.yz) * pix;
  vec4 K = vec4(-delay, normalize(uAhead + q.x * uRight + q.y * uUp));
  vec4 Ks = boost(K, uToS), Kb = boost(K, uToB);
  float ls = length(Ks.yzw), lb = length(Kb.yzw);
  vec3 ds = whole(Ks.yzw / ls), db = whole(Kb.yzw / lb);
  Hit hit = Hit(NONE, vec3(0.0), vec3(0.0), vec4(0.0), vec3(0.0), 0.0), other = hit;
  bool street = onStreet(uEyeS.yzw, ds, uEyeS.x, Ks.x / ls, pix / ls, false, hit);
  other.s = street ? hit.s / ls * lb : NONE;
  bool thing = onThing(uEyeB.yzw, db, uEyeB.x, Kb.x / lb, pix / lb, false, other);
  float Dsky = delay > 0.5 ? 1.0 / abs(Ks.x) : 1.0;
  if (!street && !thing) return sky(ds, Dsky);
  if (thing) hit = other;
  vec4 from = thing ? Kb : Ks;
  vec4 lamp = vec4(-1.0, uSun), own = thing ? boost(lamp, vec2(uSB.x, -uSB.y)) : lamp; // from the surface back to the lamp, in its own frame
  float g = 1.0 / sqrt(max(1.0 - dot(hit.u, hit.u), 1e-4));
  float in_ = g * (-own.x + dot(own.yzw, hit.u)), out_ = delay > 0.5 ? g * (abs(from.x) + dot(from.yzw, hit.u)) : 1.0;
  float facing = dot(hit.n, own.yzw) / in_, lit = 0.0;
  if (facing > 0.0) {
    Hit none = Hit(NONE, vec3(0.0), vec3(0.0), vec4(0.0), vec3(0.0), 0.0);
    vec3 db2 = whole(normalize(own.yzw));
    bool dark;
    if (thing) dark = onThing(hit.p + hit.n * EPS, db2, uEyeB.x + Kb.x / lb * hit.s, -1.0, pix, true, none);
    else {
      vec3 p = hit.p + hit.n * EPS;
      vec4 e = boost(vec4(uEyeS.x + Ks.x / ls * hit.s, p - vec3(0.0, uMore.x, 0.0)), vec2(uSB.x, -uSB.y)), back_ = boost(lamp, vec2(uSB.x, -uSB.y));
      dark = onThing(e.yzw, whole(normalize(back_.yzw)), e.x, -1.0, pix, true, none) || onStreet(p, whole(uSun), 0.0, -1.0, pix, true, none);
    }
    if (!dark) lit = facing;
  }
  float shine = 0.0;
  if (lit > 0.0 && hit.w.w > 0.0) {
    vec3 half_ = normalize(normalize(own.yzw) - normalize(from.yzw));
    shine = 0.5 * hit.w.w * uLight.x * pow(max(dot(half_, hit.n), 0.0), 70.0);
  }
  float D = 1.0 / out_, Din = delay > 0.5 ? in_ : 1.0;
  float fill = uLight.y * (0.72 + 0.28 * hit.n.z) + hit.glow;
  vec3 c = paintOf(hit.w.xyz, fill, uLight.x * lit, shine, D, Din);
  if (!thing) {
    float off = length(hit.p.xy - uEyeS.yz) / 42.0;
    c = mix(sky(vec3(ds.xy, 0.0), Dsky), c, exp(-off * off));
  }
  return c;
}
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uSamples; i++) {
    vec2 off = uSamples == 1 ? vec2(0.0) : (vec2(float(i) + 0.5, float((i * 3 + 1) % uSamples) + 0.5) / float(uSamples) - 0.5);
    sum += shown(look(gl_FragCoord.xy + off));
  }
  vec3 c = sum / float(uSamples);
  result = vec4(mix(12.92 * c, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0);
}`.replace("float cover(", "bool any_outside(vec3 c, vec3 n) { return any(lessThan(c, vec3(-0.5))) || any(greaterThan(c, n - 0.5)); }\nfloat cover(");
