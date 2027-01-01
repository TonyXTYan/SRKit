// Turns modules into the text of one plain script. tools/bundle.mjs makes QMKit's own with it, and the other kits have it for theirs.
// No dependencies: it knows only the forms of import and export that these repositories use, and stops at any other.

import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

// The licence asks to travel with every copy, and these scripts are copied one at a time.
const commented = (licence) => licence.trimEnd().split("\n").map((line) => `// ${line}`.trimEnd()).join("\n");

// A worker cannot be started from a file here, so it is started from this script's own text.
export const THREAD = `
import { knows } from "./known.js";
export function worker(demo) {
  if (typeof Worker === "undefined" || typeof Blob === "undefined" || !knows(demo)) return null;
  const url = URL.createObjectURL(new Blob(["(" + BUNDLE + ")()"], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } catch {
    return null;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}`;

// Nor are there files beside it, so nothing can be fetched later: every lab is in it.
export const OPEN = `
import { find } from "./all.js";
export const open = async (name) => find(name);`;
export const LATER = `
import * as it from "./film.js";
export const film = async () => it;`;

/**
 * `entry`, a module, and all that it imports as the text of one script, which puts what it exports on the page as `name`. `note` is the first line of it, and `by` the file that made it.
 *   root      the folder that every path counts from
 *   licence   the text of the licence, which then stands once at the top
 *   swap      { "demos/open.js": the text that stands for that file }
 *   also      more modules that go in, whether anything imports them or not
 */
export function script(entry, name, note, { root, by, licence, swap = {}, also = [] }) {
  const LICENCE = commented(licence);
  const order = [];
  const seen = new Map();
  const visit = (file) => {
    if (seen.has(file)) {
      if (!seen.get(file)) throw new Error(`${relative(root, file)} imports itself, by way of others`);
      return;
    }
    seen.set(file, false);
    const id = `m_${relative(root, file).replace(/\W/g, "_")}`;
    const source = (swap[relative(root, file)] ?? readFileSync(file, "utf8")).replace(LICENCE, ""); // once, at the top, is enough
    const from = (path) => {
      const other = resolve(dirname(file), path);
      visit(other);
      return `m_${relative(root, other).replace(/\W/g, "_")}`;
    };
    const names = (list) => list.split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.split(/\s+as\s+/));
    const out = []; // what it exports, as members of an object
    const spread = [];
    const body = source
      .replace(/^import \* as (\w+) from "(.+?)";$/gm, (_, as, path) => `const ${as} = ${from(path)};`)
      .replace(/^import \{([^}]*)\} from "(.+?)";$/gm, (_, list, path) => `const { ${names(list).map(([a, b]) => (b ? `${a}: ${b}` : a)).join(", ")} } = ${from(path)};`)
      .replace(/^import (\w+) from "(.+?)";$/gm, (_, as, path) => `const ${as} = ${from(path)}.default;`)
      .replace(/^export \* from "(.+?)";$/gm, (_, path) => (spread.push(`...${from(path)}`), ""))
      .replace(/^export \{([^}]*)\} from "(.+?)";$/gm, (_, list, path) => {
        const it = from(path);
        for (const [a, b = a] of names(list)) out.push(`${b}: ${it}.${a}`);
        return "";
      })
      .replace(/^export \{([^}]*)\};$/gm, (_, list) => {
        for (const [a, b = a] of names(list)) out.push(a === b ? a : `${b}: ${a}`);
        return "";
      })
      .replace(/^export default /gm, () => (out.push("default: it_"), "const it_ = "))
      .replace(/^export (const|let|class|function\*?|async function) (\w+)/gm, (_, kind, what) => (out.push(what), `${kind} ${what}`))
      .replace(/^export const \{/gm, () => {
        throw new Error(`${relative(root, file)}: export each name by itself`);
      });
    const left = /^(import|export)\b.*$|\bimport\.meta\b.*$/m.exec(body.replace(/^\s*\/\/.*$/gm, ""));
    if (left) throw new Error(`${relative(root, file)}: ${by} does not know "${left[0]}"`);
    order.push(`// ${relative(root, file)}\nconst ${id} = (() => {\n${body.trim()}\nreturn { ${[...spread, ...out].join(", ")} };\n})();`);
    seen.set(file, true);
    return id;
  };
  visit(resolve(root, entry));
  for (const more of also) visit(resolve(root, more));
  const last = [entry, ...also].map((f) => `...m_${f.replace(/\W/g, "_")}`).join(", ");
  const code = `"use strict";\n${order.join("\n\n")}\n\nreturn { ${last} };`;
  return `// ${note}\n// Made by ${by} from ${entry}. Change that, not this.\n//\n${LICENCE}\n(function () {\nconst BUNDLE = function QMKitBundle() {\nconst BUNDLE = QMKitBundle;\n${code}\n};\nglobalThis.${name} = BUNDLE();\n})();\n`;
}
