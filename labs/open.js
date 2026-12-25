// One demo by its name, without the others: what a page that shows one loads, and its worker. all.js has them all. The file of a demo has
// the demo's name. In a bundle, which has them all anyway, tools/bundle.mjs puts another in its place.

import { know } from "./kit/known.js";

/** A promise of the demo called `name`. Its address has the mark that tools/fresh.mjs gave this file, as an import that is written out has. */
export const open = async (name) => know((await import(new URL(`./${name}.js${new URL(import.meta.url).search}`, import.meta.url).href)).default);
