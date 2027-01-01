// A choice between frames that the picture glides over to, so that the eye can follow what goes where. For frames that keep one velocity: those of a traveller who pulls are in frames.js.

import { calm } from "../kit/style.js";

const ease = (s) => s * s * (3 - 2 * s);

/**
 * A picture that finds in `state.over` how far it is from one frame to another. `where(params)` gives that as a number for what is chosen, such as 0 for the one and 1 for the other. A change of it
 * takes `seconds`. Small ones, as of a slider that it goes by as well, are taken at once, and so is every one for somebody who wants less motion. A still has what is chosen.
 */
export const over = (picture, where, seconds = 0.9) => ({
  ...picture,
  still: (c, state) => picture.still(c, { ...state, over: where(state.params) }),
  on: (share) => ({ ...picture, still: (c, state) => picture.still(c, { ...state, over: share }) }), // a still of the way there
  live(element, redraw) {
    const it = picture.live(element, redraw);
    let at = null;
    return {
      ...it,
      draw(state) {
        const goal = where(state.params);
        const time = performance.now() / 1000;
        at ??= { now: goal, goal, from: goal, since: -Infinity };
        if (goal !== at.goal) Object.assign(at, { goal, from: at.now, since: Math.abs(goal - at.now) < 0.15 || calm() ? -Infinity : time });
        const share = ease(Math.min((time - at.since) / seconds, 1));
        at.now = share === 1 ? goal : at.from + (goal - at.from) * share;
        const out = it.draw({ ...state, over: at.now });
        if (share < 1) redraw();
        return out;
      },
    };
  },
});
/** Between two numbers, or two points. */
export const mix = (a, b, s) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], s)) : a + s * (b - a));
