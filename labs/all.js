// Every lab, in the order of the grid, which has a part for each `kind`. A new one is a file of its own, called by its name, and a line in
// each list here; its page follows by itself. A page that shows one lab loads that one alone: open.js.

import twins from "./twins.js";
import flyby from "./flyby.js";
import hail from "./hail.js";
import barn from "./barn.js";
import train from "./train.js";
import bell from "./bell.js";
import sky from "./sky.js";
import speeds from "./speeds.js";
import turn from "./turn.js";
import horizon from "./horizon.js";
import ring from "./ring.js";
import billiards from "./billiards.js";
import jets from "./jets.js";
import bend from "./bend.js";
import lens from "./lens.js";
import radar from "./radar.js";
import orbiter from "./orbiter.js";
import orbit from "./orbit.js";
import laplace from "./laplace.js";
import muons from "./muons.js";
import diagram from "./diagram.js";
import clock from "./clock.js";
import { know } from "./kit/known.js";

export const demos = [twins, flyby, barn, train, clock, bell, diagram, speeds, turn, horizon, sky, jets, muons, ring, billiards, bend, lens, radar, orbiter, orbit, laplace, hail];
demos.forEach(know);
export const find = (name) => demos.find((demo) => demo.name === name);
