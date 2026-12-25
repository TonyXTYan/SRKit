// Every lab, in the order of the grid, which has a part for each `kind`. A new one is a file of its own, called by its name, and a line in
// each list here; its page follows by itself. A page that shows one lab loads that one alone: open.js.

import twins from "./twins.js";
import flyby from "./flyby.js";
import hail from "./hail.js";
import { know } from "./kit/known.js";

export const demos = [twins, flyby, hail];
demos.forEach(know);
export const find = (name) => demos.find((demo) => demo.name === name);
