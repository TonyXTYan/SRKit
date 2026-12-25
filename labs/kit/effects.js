// The sounds of demos, made here from sines and not from recordings. A note is plain data, and its samples are worked out in JavaScript, so
// the same notes give the same sound in a page, in Node and in a test. What a demo says of its own sound is in docs/demos.md.

import { device } from "./sound.js";

const { PI, exp, max, min, round, sin, sqrt } = Math;

/** What sounds, by `body`: how fast it sets in, how long it lasts by itself, and its partials as [ratio, size, how much faster it dies]. */
const BODIES = {
  tone: { attack: 0.008, seconds: 0.5, partials: [[1, 1, 1], [2, 0.22, 2], [3, 0.08, 3]] },
  tick: { attack: 0.001, seconds: 0.06, partials: [[1, 1, 1], [2.7, 0.35, 2.5]] },
  knock: { attack: 0.002, seconds: 0.2, partials: [[1, 1, 1], [1.59, 0.5, 1.6], [2.92, 0.35, 3]] },
};
const LEVEL = 2; // brings a demo to about the loudness of speech
/** The ear is dull to low notes and sharp to high ones, so those are helped and these held back. */
const even = (f) => min(max(sqrt(440 / f), 0.45), 1.6);

/**
 * The samples of one note, from −1 to 1:
 *   body      "tone", a soft bell, "tick", a counter's click, or "knock", on wood
 *   pitch     hertz, and `to` if it glides to another
 *   seconds   until it has died away
 *   loud      its size, 0.2 if left out
 * Where it sounds is for `mix` and `play`: `side` from −1, left, to 1, right, and `after` so many seconds.
 */
export function samples({ body = "tone", pitch, to = pitch, seconds = BODIES[body].seconds, loud = 0.2 }, rate) {
  const { attack, partials } = BODIES[body];
  const n = max(round(seconds * rate), 1);
  const out = new Float32Array(n);
  const whole = partials.reduce((s, [, size]) => s + size, 0);
  const top = (LEVEL * loud * even(sqrt(pitch * to))) / whole;
  const heard = partials.filter(([ratio]) => ratio * max(pitch, to) < 0.45 * rate);
  const bend = (to / pitch) ** (1 / n);
  let turns = 0; // of the lowest partial
  let f = pitch / rate;
  for (let i = 0; i < n; i++) {
    const s = i / n;
    let v = 0;
    for (const [ratio, size, fast] of heard) v += size * exp(-6.9 * fast * s) * sin(2 * PI * ratio * turns);
    out[i] = v * top * min(i / (attack * rate), 1) * min((n - i) / (0.004 * rate), 1); // both ends are at 0, so neither clicks
    turns += f;
    f *= bend;
  }
  return out;
}
/** How much of a note goes to the left and to the right. Its power is the same wherever it is. */
export const pan = (side = 0) => [Math.cos(((side + 1) * PI) / 4), sin(((side + 1) * PI) / 4)];

/** Notes put together as they would sound: [left, right], `seconds` long. */
export function mix(notes, seconds, rate = 24000) {
  const out = [0, 1].map(() => new Float32Array(round(seconds * rate)));
  for (const note of notes) {
    const from = round((note.after ?? 0) * rate);
    const wave = samples(note, rate);
    pan(note.side).forEach((share, k) => {
      for (let i = max(-from, 0); i < wave.length && from + i < out[k].length; i++) out[k][from + i] += share * wave[i];
    });
  }
  return out;
}

const kept = new Map(); // the last few notes as the audio device takes them, because most come again and again
function buffer(audio, note) {
  const key = [note.body, note.pitch, note.to, note.seconds].join();
  let it = kept.get(key);
  if (!it || it.sampleRate !== audio.sampleRate) {
    const wave = samples({ ...note, loud: 1 }, audio.sampleRate);
    it = new AudioBuffer({ length: wave.length, sampleRate: audio.sampleRate });
    it.copyToChannel(wave, 0);
    if (kept.size > 200) kept.clear();
    kept.set(key, it);
  }
  return it;
}
/** Plays notes now, if the reader has let anything sound. Those that come before that are lost, and not saved up. */
export function play(notes) {
  const { audio, out } = device() ?? {};
  if (audio?.state !== "running") return;
  for (const note of notes) {
    const source = new AudioBufferSourceNode(audio, { buffer: buffer(audio, note) });
    source.connect(new GainNode(audio, { gain: note.loud ?? 0.2 })).connect(new StereoPannerNode(audio, { pan: note.side ?? 0 })).connect(out);
    source.start(audio.currentTime + 0.01 + (note.after ?? 0));
  }
}

const STEPS = [0, 2, 4, 7, 9];
/** Hertz for the step `n` of a scale of five notes to the octave, in which nothing clashes. Step 0 is `from`. */
export const scale = (n, from = 262) => from * 2 ** (Math.floor(n / 5) + STEPS[((n % 5) + 5) % 5] / 12);
/** Notes one after another, `gap` seconds apart. */
export const inTurn = (pitches, { gap = 0.09, ...note } = {}) => pitches.map((pitch, i) => ({ ...note, pitch, after: (note.after ?? 0) + i * gap }));
