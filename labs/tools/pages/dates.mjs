// When each lab was last changed, from the history of the kit in git, for the order "Last updated" of a list.
//
//     changes({ root, files: { twins: ["labs/twins.js"] } })     gives { twins: "2026-12-26T09:14:00.000Z" }
//
// It is the time of the newest commit that changed one of the lab's own files. A commit that went through many labs at once, new words for all of them say, or that
// took a new version of these shared pages into the kit, is no change to any one lab, so it counts only for a lab that it brought in. Without the whole history, as in a shallow clone, there are no dates and the list doesn't offer that order: a wrong date is worse.

//
//     version(root)     gives { commit, date, by, changed } of what a page is built from, for the line that says how to cite a lab
//
// `by` is whom the kit's LICENSE names. `changed` says that a file which git knows is not as that commit has it. Without git, or without that name, there is no version and no such line.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** A commit that touches this many labs is a sweep. */
const SWEEP = 8;
const PIN = /(^|\/)tools\/pages\/pin\.json$/;

export function changes({ root, files }) {
  const git = (...what) => execFileSync("git", ["-C", root, ...what], { encoding: "utf8", maxBuffer: 256e6, stdio: ["ignore", "pipe", "ignore"] });
  let log;
  try {
    if (git("rev-parse", "--is-shallow-repository").trim() !== "false") return {};
    log = git("log", "--no-renames", "--no-merges", "--format=%x00%at", "--name-status", "--", ...new Set(Object.values(files).flat()), ":(glob)**/tools/pages/pin.json");
  } catch {
    return {}; // no git, or no history
  }
  const own = Object.entries(files);
  const has = (all, path) => all.some((it) => path === it || path.startsWith(`${it}/`));
  const dates = {};
  for (const commit of log.split("\0").slice(1)) { // the newest first
    const [time, ...lines] = commit.trim().split("\n").filter(Boolean);
    const paths = lines.map((line) => line.split("\t"));
    const wide = paths.some(([, path]) => PIN.test(path));
    const its = own.filter(([, all]) => paths.some(([, path]) => has(all, path)));
    for (const [name, all] of its) {
      if (dates[name]) continue;
      if ((!wide && its.length < SWEEP) || paths.some(([how, path]) => how === "A" && has([all[0]], path))) dates[name] = new Date(time * 1000).toISOString();
    }
  }
  return dates;
}

const versions = new Map(); // git is asked once for all labs of a kit
export function version(root) {
  if (!versions.has(root)) {
    let it = null;
    try {
      const [commit, time] = execFileSync("git", ["-C", root, "log", "-1", "--format=%H %ct"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split(" ");
      const by = /^Copyright \(c\) [\d, -]+ (.+)$/m.exec(readFileSync(join(root, "LICENSE"), "utf8"))?.[1].trim();
      const changed = execFileSync("git", ["-C", root, "status", "--porcelain", "--untracked-files=no"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
      if (commit && by) it = { commit, by, date: new Date(time * 1000).toISOString(), changed };
    } catch { /* no git, no history or no licence */ }
    versions.set(root, it);
  }
  return versions.get(root);
}
