// The words in a picture, by name. On a page `word` writes them on the picture. A slide can take them instead: it gets the place of each, and
// LaTeX sets it there. So a lab says once where a word goes, and its page and its slide agree. Nothing in here knows what a slide is.

let taker = null;

/**
 * Draws with `f()` while `it` may take the words, and returns what `f` does. Without `it` they are written as ever.
 *   it.has(name)   whether it takes that word
 *   it.take(name, { text, x, y, align, line, clear })   here it is, in the points of the picture
 *   it.size        how high its letters are, in the same points, to keep room for them
 */
export function taking(it, f) {
  const was = taker;
  taker = it ?? null;
  try {
    return f();
  } finally {
    taker = was;
  }
}
/** Whether the word called `name` is somebody else's to write now. */
export const taken = (name) => Boolean(taker?.has(name));
/** The size to lay a word out by: `size`, or that of whoever writes it. */
export const sizeOf = (name, size) => (taken(name) ? taker.size : size);

/**
 * Writes `text` with the font, colour and alignment that `c` has, as fillText does. `clear`, from 0 to 1, is how clear it is, for a word whose colour says
 * that it is further back. `middle` is where its middle is, for a word that starts at `x` only because of how long it is.
 */
export function word(c, name, text, x, y, { clear = 1, middle = null } = {}) {
  if (!taken(name)) return void c.fillText(text, x, y);
  taker.take(name, { text, x: middle ?? x, y, align: middle === null ? c.textAlign : "center", line: c.textBaseline, clear: clear * c.globalAlpha });
}
