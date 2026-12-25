// A picture of a lab without a browser, to look at while working on it: node labs/tools/shot.mjs PACKAGES OUT.png NAME WIDTH HEIGHT TIME THEME '{"speed":0.5}'
import { createRequire } from "node:module";
import { globSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { find } from "../all.js";
import { still } from "../kit/still.js";

const [packages, out, name, w = 900, h = 560, time, theme = "dark", params = "{}"] = process.argv.slice(2);
const at = join(packages, "node_modules");
const { Resvg } = createRequire(join(at, "x.js"))("@resvg/resvg-js");
const svg = still(find(name), { width: +w, height: +h, time: time === undefined || time === "-" ? undefined : +time, theme, params: JSON.parse(params) });
writeFileSync(out, new Resvg(svg, { fitTo: { mode: "width", value: Math.min(2 * w, 1400) }, font: { defaultFontFamily: "Inter", sansSerifFamily: "Inter", fontFiles: globSync(join(at, "@expo-google-fonts/*/400Regular*/*.ttf")) } }).render().asPng());
