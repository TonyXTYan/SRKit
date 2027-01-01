// How finely a picture is drawn on this computer: four levels, and what moves between them while a lab plays. It is made coarser where the frames come too slowly, and finer again
// where they keep up. No level changes the physics, a number or a word. No drawing, no DOM and no storage: mount.js draws by it, and a page keeps what it has found.

export const LEVELS = Object.freeze(["lowest", "low", "medium", "high"]);
export const CHOICES = Object.freeze(["auto", ...LEVELS]);
/** Where automatic starts on a computer that it knows nothing about. */
export const START = "medium";

/**
 * What a level means for a picture: `pixels` to a point, and whether it is `coarse`, with fewer corners in a surface and fewer steps through a cloud. `screen` is how many pixels the screen has to a
 * point, and `dense` the most that the picture is drawn with on medium. High takes all that the screen has, up to 3. One with `words` in it keeps a pixel to a point, or nobody could read them.
 */
export function drawn(level, { screen = 1, dense = 2, words = false }) {
  const most = { lowest: 0.5, low: Math.min(1, 0.65 * dense), medium: dense, high: Math.max(3, 1.5 * dense) }[level];
  return { pixels: Math.min(screen, words ? Math.max(most, Math.min(1, dense)) : most), coarse: level === "lowest" && !words };
}

const SLOW = 1000 / 45; // ms from one frame to the next, above which a picture gets coarser
const WINDOW = { frames: 6, ms: 600, few: 3, long: 1500 }; // a judgement goes by the median of what came in this time and of so many frames at least, or of a few very slow ones
const CALM = 10; // judgements in a row that kept up before a finer picture is tried
const LONG = 40; // and where a finer one has been too much before
const WARM = 1000; // ms at the start, and after a change, that say nothing: shaders are compiled then
const ASLEEP = 5000; // ms between two frames that tell of a computer that slept. A page tells itself when it was hidden, by pause()

/**
 * Watches the frames of one picture and says which level it should have. `same(a, b)` says whether two levels come to the same for this picture on this screen: it never moves between such. `vain` is
 * the time of a frame, in ms, that no coarser picture made shorter on an earlier visit.
 */
export class Pace {
  #times = [];
  #sum = 0;
  #warm = WARM;
  #late = 0; // judgements in a row that did not keep up
  #calm = 0; // and that did
  #wait;
  #falls = new Map(); // how often it had to go down from each level
  #from = null; // where a way down began: { level, time }
  #stuck = 0; // the time of a frame at the lowest level there is, where that is still slow
  #raise = null; // what a finer picture has to hold: { level, time }
  constructor({ level = START, vain = 0, same = () => false } = {}) {
    Object.assign(this, { level, vain, same });
    this.#wait = level === START ? CALM : LONG;
    this.settled = false; // whether it has judged this level and stayed
  }
  /** Something else than the picture may take time for a moment: a new size, new settings, a start. */
  pause(ms = WARM) {
    [this.#times, this.#sum] = [[], 0];
    this.#warm = Math.max(this.#warm, ms);
  }
  /** Tells it that a frame came `ms` after the last, while the lab played. True if the level changed. */
  frame(ms) {
    if (!(ms > 0) || ms > ASLEEP) {
      if (ms > ASLEEP) this.pause(300);
      return false;
    }
    if (this.#warm > 0) {
      this.#warm -= ms;
      return false;
    }
    this.#times.push(ms);
    this.#sum += ms;
    const n = this.#times.length;
    if ((n < WINDOW.frames || this.#sum < WINDOW.ms) && (n < WINDOW.few || this.#sum < WINDOW.long)) return false;
    const time = this.#times.sort((a, b) => a - b)[n >> 1];
    [this.#times, this.#sum] = [[], 0];
    const was = this.level;
    this.#judge(time);
    if (this.level !== was) this.#warm = 150; // the first frames at another size are slower
    return this.level !== was;
  }
  /** The next level in a direction that looks any different, or null. */
  #next(step) {
    for (let i = LEVELS.indexOf(this.level) + step; i >= 0 && i < LEVELS.length; i += step) if (!this.same(LEVELS[i], this.level)) return LEVELS[i];
    return null;
  }
  #judge(time) {
    // A finer picture has to come as fast as the one before it did, also on a screen that shows 120 frames a second.
    if (this.#raise) {
      const { level, time: before } = this.#raise;
      if (time > SLOW || time > 1.3 * before) {
        this.#falls.set(this.level, (this.#falls.get(this.level) ?? 0) + 1);
        this.level = level;
        [this.#raise, this.#calm, this.#wait, this.settled] = [null, 0, Math.max(LONG, 2 * this.#wait), true];
        return;
      }
      if (this.#calm >= 2) this.#raise = null;
    }
    if (time > SLOW) {
      this.#calm = 0;
      if (time < 1.6 * Math.max(this.vain, this.#stuck)) return void (this.settled = true);
      if (++this.#late < 2 && !this.#from) return; // one late moment is no slow computer
      return this.#down(time);
    }
    [this.#late, this.#from, this.settled] = [0, null, true];
    this.#calm++;
    const up = this.#next(1);
    if (this.#calm >= 3) this.vain = 0; // it keeps up again, so what didn't help once may help the next time
    if (up && this.#calm >= this.#wait && (this.#falls.get(up) ?? 0) < 2) {
      this.#raise = { level: this.level, time };
      [this.level, this.#calm, this.#stuck, this.settled] = [up, 0, 0, false];
    }
  }
  #down(time) {
    this.#from ??= { level: this.level, time };
    const { level, time: first } = this.#from;
    const lower = this.#next(-1);
    if (lower && (this.level === level || time < 0.9 * first || LEVELS.indexOf(level) - LEVELS.indexOf(this.level) < 2)) {
      this.#falls.set(this.level, (this.#falls.get(this.level) ?? 0) + 1);
      [this.level, this.settled, this.#wait] = [lower, false, Math.max(LONG, this.#wait)];
      return;
    }
    // As coarse as it gets, or two levels down and no faster. Then something else sets the pace, such as the sums or a phone that saves its battery, and the picture may as well look its best.
    if (level !== this.level && time > 0.9 * first) {
      this.vain = time;
      this.level = LEVELS[Math.max(LEVELS.indexOf(level), LEVELS.indexOf(START))]; // where it began may itself have been a guess from another lab
      this.#falls.clear();
    } else this.#stuck = time;
    this.#from = null;
    this.settled = true;
  }
}

const TURNS = 240; // of the browser's own frames, the most that a judgement looks at
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
/**
 * Tells whether a lab is slow because of what it works out, and not because of what it draws. Then fewer pixels help nothing. It compares what each new frame of the simulation took to work out
 * with the time that went by since the one before it, while the lab plays.
 */
export class Load {
  #gaps = [];
  #works = [];
  #turns = [];
  #sum = 0;
  #votes = 0;
  sums = false;
  gap = 0; // ms from one new frame to the next, as the last judgement found it
  judged = 0; // how many there have been
  /** What came before says nothing about what comes now. */
  clear() {
    this.#votes = 0;
    this.#begin();
  }
  #begin() {
    [this.#gaps, this.#works, this.#turns, this.#sum] = [[], [], [], 0];
  }
  /** The browser drew a frame `ms` after the last, whether there was anything new in it or not. */
  turn(ms) {
    if (this.#turns.push(ms) >= 2 * TURNS) this.#turns = this.#turns.slice(-TURNS); // only the last ones count, however long there is nothing new
  }
  /** A new frame of the simulation came `ms` after the last and took `work` ms, `apart` from the page's own thread or on it. True if the verdict changed. */
  news(ms, work, apart) {
    this.#gaps.push(ms);
    this.#works.push(work);
    this.#sum += ms;
    if (this.#gaps.length < 3 || this.#sum < 800) return false;
    const [gap, share, turn] = [middle(this.#gaps), middle(this.#works) / middle(this.#gaps), middle(this.#turns.length ? this.#turns : [Infinity])];
    this.gap = gap;
    this.judged++;
    this.#begin();
    // On the page's own thread the sums hold up the drawing too. In a worker they don't, so frames that come in time there say that the drawing is quick.
    const now = gap > SLOW && (apart ? share > 0.5 && turn <= SLOW : share > 0.75);
    this.#votes = now === this.sums ? 0 : this.#votes + 1;
    if (this.#votes < 2) return false;
    [this.sums, this.#votes] = [now, 0];
    return true;
  }
}
