// The demos that a worker can open by their names: those of this collection that are loaded here. One that somebody else wrote is not
// among them, even if it is called the same.

const own = new Set();
/** Says so of a demo, and gives it back. */
export const know = (demo) => (own.add(demo), demo);
export const knows = (demo) => own.has(demo);
