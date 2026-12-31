// A finger on a picture where a press sets something: a map, a lattice to cut, a lane to aim down. The same stroke may be meant to scroll the page, and until it is
// plain which, nothing is set. A mouse is as it was.

const STILL = 10; // points that a tap may wander

/**
 * `hand` as in pictures.js, for a finger that has to be told from one that scrolls:
 *
 *     hand: gentle({ down, move, up }, { takes: (p, state) => …, near: (p, state) => … })
 *
 * `takes` says whether a press there would do anything. Near the mark, where `near` is true, the finger has hold of it at once. Elsewhere a tap does what a press does, a stroke
 * sideways goes on from where it began, and one up or down is the page's.
 */
export const gentle = (hand, { takes, near = () => false }) => {
  const far = (p, from) => [Math.abs(p.x - from.x), Math.abs(p.y - from.y)];
  return {
    ...hand,
    down(p, state, view) {
      if (state.keep) state.keep.finger = null;
      if (!p.touch || near(p, state) || !takes(p, state)) return hand.down(p, state, view);
      state.keep.finger = { from: p, scrolls: false };
      return "loose";
    },
    move(p, state, view) {
      const finger = state.keep?.finger;
      if (!finger) return hand.move ? hand.move(p, state, view) : false;
      const [x, y] = far(p, finger.from);
      if (finger.scrolls || Math.max(x, y) < STILL) return true;
      // What it means is settled once: a stroke that began up or down stays the page's, wherever it goes from there.
      const took = x > y && hand.down(finger.from, state, view);
      if (took === false) {
        finger.scrolls = true;
        return true;
      }
      state.keep.finger = null;
      hand.move?.(p, state, view);
      return took === "loose" ? took : "held";
    },
    up(p, state, view) {
      const finger = state.keep?.finger;
      if (!finger) return hand.up ? hand.up(p, state, view) : false;
      state.keep.finger = null;
      if (finger.scrolls || Math.max(...far(p, finger.from)) >= STILL) return true;
      hand.down(finger.from, state, view);
      hand.up?.(p, state, view);
      return true;
    },
    cancel(p, state, view) {
      if (state.keep?.finger) {
        state.keep.finger = null;
        return true;
      }
      return hand.cancel ? hand.cancel(p, state, view) : false;
    },
  };
};
/** Whether two points of a picture are within a fingertip of each other. */
export const touching = (a, b, by = 26) => Math.hypot(a.x - b.x, a.y - b.y) <= by;
