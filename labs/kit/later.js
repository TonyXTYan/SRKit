// What makes pictures and films to keep, fetched when somebody first asks for one: most visits to a demo never do. In a bundle, which is
// one file by itself, tools/bundle.mjs puts another in its place.

/** A promise of film.js. */
export const film = () => import("./film.js");
