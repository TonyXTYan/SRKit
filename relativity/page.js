import { CATCH, path, raised, short, turn } from "./light.js";

/* --- the labs: a picture for each from the kit that has it, and how many there are --- */

const at = /^(.*\/(SRKit|GRKit)\/)lab\/([\w-]+)\/$/;
for (const a of document.querySelectorAll(".labs a")) {
  const [, site, kit, name] = at.exec(a.href) ?? [];
  // SRKit has stills in both styles, and GRKit recordings on black.
  const pictures = kit === "SRKit" ? ["dark", "light"].map((theme) => [`${site}lab/stills/${name}-${theme}.svg`, `when-${theme}`])
    : [[kit ? `${site}media/labs/${name}.webp` : a.dataset.picture, ""]];
  const box = Object.assign(document.createElement("span"), { className: "picture" });
  for (const [src, className] of pictures) {
    const img = Object.assign(document.createElement("img"), { alt: "", loading: "lazy", decoding: "async", width: 480, height: 300, className });
    img.addEventListener("error", () => box.remove()); // its words are enough
    img.src = src;
    box.append(img);
  }
  a.prepend(box);
}
for (const it of document.querySelectorAll("[data-count]")) {
  const kit = it.dataset.count;
  const n = [...it.closest(".part").querySelectorAll(".labs a")].filter((a) => at.exec(a.href)?.[2] === kit).length;
  it.textContent = n ? `${n} ${n === 1 ? "lab" : "labs"} from ${kit}.` : "";
}

/* --- light passing a mass. Lengths are in units of a twentieth of the picture's height --- */

const canvas = document.getElementById("light");
const c = canvas.getContext("2d");
const dial = document.getElementById("mass");
const says = document.getElementById("says");
const button = document.querySelector(".motion");
const root = document.documentElement;

const MARKED = 4; // how far off centre the marked light is aimed
const MOST = 1.3; // the mass at the end of the dial
const APART = 1.7; // from one front to the next
const PACE = 4.2; // how far light goes in a second

let wide = 0, high = 0, unit = 1, left = 0, right = 0; // the picture, and what it shows from the mass at 0
let mass = 0;
let lines = [], fronts = [], marked;
let clock = 0;

/** The mass for a place on the dial. The weak end has more room, because less mass does more there than anyone expects. */
const massAt = (s) => MOST * s * s;

/** The kits' colour for light raised D times in frequency, as SRKit's labs/parts/doppler.js has it: one OKLCH lightness, stronger with |log D|. */
function shift(D, light) {
  const x = Math.min(Math.log2(D) / 2, 1);
  const L = light ? 0.56 : 0.75;
  const C = 0.17 * x ** 0.55;
  const hue = (255 * Math.PI) / 180;
  const [a, b] = [C * Math.cos(hue), C * Math.sin(hue)];
  const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(255 * Math.min(Math.max(v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055, 0), 1))).join(" ");
}
const COLOURS = 8, FADES = 8;
const colours = Object.fromEntries(["dark", "light"].map((theme) => [theme, Array.from({ length: COLOURS }, (_, i) => shift(4 ** (i / (COLOURS - 1)), theme === "light"))]));

/** Every path for this mass. Those that make up the fronts lie closest where light is nearly caught, because there they part the most. */
function trace() {
  mass = massAt(+dial.value);
  const from = Math.max(80, 20 - left);
  const far = Math.hypot(Math.max(-left, right), 10) + 4;
  const top = 10 + 12 * mass; // light from above the picture is bent into it
  const edge = CATCH * mass;
  const aims = new Set([0, top]);
  for (let b = 0.3; b < top; b += 0.3) aims.add(b);
  if (mass > 0) for (let i = 0; i < 44; i++) {
    const near = 0.6 * edge * 0.82 ** i;
    aims.add(edge - near);
    if (edge + near < top) aims.add(edge + near);
  }
  const half = [...aims].sort((a, b) => a - b).map((b) => path(b || 1e-6, mass, from, far));
  const mirror = (it) => ({ ...it, b: -it.b, y: it.y.map((y) => -y) });
  fronts = [...half.map(mirror).reverse(), ...half];
  lines = [1.25, 2.75, 5.5, 7, 8.5].flatMap((b) => { const it = path(b, mass, from, far); return [it, mirror(it)]; });
  lines.push(mirror(path(MARKED, mass, from, far)));
  marked = path(MARKED, mass, from, far);

  const [whole, brief] = [turn(MARKED, mass), short(MARKED, mass)].map((v) => (v * 180) / Math.PI);
  const deg = (v) => `${v < 10 ? v.toFixed(1) : v.toFixed(0)}°`;
  const off = (MARKED / mass).toFixed(MARKED / mass < 100 ? 1 : 0);
  let words;
  if (mass === 0) words = "<b>Flat spacetime.</b> Light goes straight. All that is strange here comes from moving.";
  else if (whole === Infinity) words = `<b>Black hole.</b> The marked light, aimed ${off} GM/c² off centre, falls in. The weak-field formula would have let it pass.`;
  else if (brief > 0.9 * whole) words = `<b>Weak field.</b> The marked light turns by ${deg(whole)}. The weak-field formula, 4GM/c²b, gives ${deg(brief)}, which is close enough.`;
  else words = `<b>${brief > 0.75 * whole ? "Not so weak any more" : "Strong field"}.</b> The marked light turns by ${deg(whole)}. The weak-field formula, 4GM/c²b, gives ${deg(brief)}, ${Math.round(100 * (1 - brief / whole))}% too little.`;
  says.innerHTML = words;
  dial.setAttribute("aria-valuetext", says.textContent);
}

/** Where the light of `it` is at time t: its place and r, or null before or after. */
const place = [0, 0, 0];
function when(it, t) {
  const { t: times } = it;
  let [lo, hi] = [0, times.length - 1];
  if (!(t >= times[0] && t < times[hi])) return null;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const s = (t - times[lo]) / (times[hi] - times[lo]);
  place[0] = it.x[lo] + s * (it.x[hi] - it.x[lo]);
  place[1] = it.y[lo] + s * (it.y[hi] - it.y[lo]);
  place[2] = it.r[lo] + s * (it.r[hi] - it.r[lo]);
  return place;
}
const X = (x) => (x - left) * unit;
const Y = (y) => high / 2 - y * unit;
function trail(it) {
  c.beginPath();
  it.x.forEach((x, i) => c.lineTo(X(x), Y(it.y[i])));
  c.stroke();
}

function draw() {
  const theme = root.dataset.theme === "light" ? "light" : "dark";
  const style = getComputedStyle(root);
  const [paper, ink, strong, soft, line] = ["paper", "ink", "strong", "soft", "line"].map((name) => style.getPropertyValue(`--${name}`).trim());
  c.fillStyle = paper;
  c.fillRect(0, 0, wide, high);
  c.lineJoin = "round";

  c.lineWidth = 1;
  c.strokeStyle = line;
  lines.forEach(trail);

  // The fronts, piece by piece. A piece is as bright as the light in it is dense, and drawn with all others of its colour and brightness.
  const heaps = new Map();
  const first = -Math.ceil((right - left + 14 * mass + 30) / APART);
  for (let k = first; k <= 0; k++) {
    const t = left - 1 + clock - k * APART - APART;
    let was = null;
    for (const it of fronts) {
      const now = when(it, t);
      if (!now) {
        was = null;
        continue;
      }
      const here = [now[0], now[1], now[2], it.b];
      if (was) {
        const long = Math.hypot(here[0] - was[0], here[1] - was[1]);
        const dense = Math.min((here[3] - was[3]) / long, 1);
        const r = (here[2] + was[2]) / 2;
        const fade = Math.round(FADES * Math.sqrt(dense) * (mass > 0 ? Math.min((r / mass - 2) * 2.5, 1) : 1));
        if (fade > 0 && long < 6) {
          const blue = mass > 0 ? Math.min(Math.round((COLOURS - 1) * Math.log2(raised(r, mass)) / 2), COLOURS - 1) : 0;
          const key = blue * 100 + fade;
          if (!heaps.has(key)) heaps.set(key, []);
          heaps.get(key).push(was[0], was[1], here[0], here[1]);
        }
      }
      was = here;
    }
  }
  c.lineWidth = 1.4;
  for (const [key, it] of heaps) {
    c.strokeStyle = `rgb(${colours[theme][Math.floor(key / 100)]} / ${(0.9 * (key % 100)) / FADES})`;
    c.beginPath();
    for (let i = 0; i < it.length; i += 4) {
      c.moveTo(X(it[i]), Y(it[i + 1]));
      c.lineTo(X(it[i + 2]), Y(it[i + 3]));
    }
    c.stroke();
  }

  // the marked light, and what b is
  c.strokeStyle = strong;
  c.lineWidth = 2.2;
  trail(marked);
  c.strokeStyle = soft;
  c.lineWidth = 1;
  const at = left + 34 / unit;
  c.setLineDash([4, 5]);
  c.beginPath();
  c.moveTo(X(left), Y(0));
  c.lineTo(X(0), Y(0));
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  c.moveTo(X(at), Y(0));
  c.lineTo(X(at), Y(MARKED));
  c.stroke();
  c.font = "italic 18px 'STIX Two Text', 'Times New Roman', serif";
  c.textBaseline = "middle";
  c.lineWidth = 6;
  c.strokeStyle = paper;
  c.strokeText("b", X(at) + 9, Y(MARKED / 2));
  c.fillStyle = ink;
  c.fillText("b", X(at) + 9, Y(MARKED / 2));

  if (mass > 0) {
    c.beginPath();
    c.arc(X(0), Y(0), Math.max(2 * mass * unit, 2.5), 0, 2 * Math.PI);
    c.fillStyle = 2 * mass * unit > 3 ? "#000000" : ink;
    c.fill();
    c.strokeStyle = soft;
    c.lineWidth = 1;
    c.stroke();
  }
}

/* --- running it --- */

let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let shown = true, last = 0, frame = 0;
let opening = playing ? 0 : null; // seconds into the first slide of the dial by itself, until someone takes it
const OPENS = [1.2, 6, 0.76]; // it waits, moves this long, and stops here

function tick(now) {
  frame = 0;
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  clock = (clock + PACE * dt) % APART;
  if (opening !== null) {
    opening += dt;
    const s = Math.min(Math.max((opening - OPENS[0]) / OPENS[1], 0), 1);
    dial.value = OPENS[2] * s * s * (3 - 2 * s);
    if (s > 0) trace();
    if (s === 1) opening = null;
  }
  draw();
  run();
}
function run() {
  if (playing && shown && !frame) frame = requestAnimationFrame(tick);
}
function size() {
  const { clientWidth, clientHeight } = canvas;
  if (!clientWidth) return;
  const dense = Math.min(devicePixelRatio || 1, 2);
  [wide, high] = [clientWidth, clientHeight];
  canvas.width = wide * dense;
  canvas.height = high * dense;
  c.setTransform(dense, 0, 0, dense, 0, 0);
  unit = high / 20;
  left = (-0.56 * wide) / unit;
  right = (0.44 * wide) / unit;
  trace();
  draw();
}
const label = () => { button.textContent = playing ? "Pause" : "Play"; };
button.addEventListener("click", () => {
  playing = !playing;
  if (!playing) opening = null;
  last = performance.now();
  label();
  run();
});
dial.addEventListener("input", () => {
  opening = null;
  trace();
  if (!playing) draw();
});
new ResizeObserver(size).observe(canvas);
new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
new IntersectionObserver(([it]) => {
  shown = it.isIntersecting;
  last = performance.now();
  run();
}).observe(canvas);

if (!playing) dial.value = OPENS[2];
document.querySelector(".live").hidden = false;
label();
size();
last = performance.now();
run();
document.fonts?.ready.then(draw);
