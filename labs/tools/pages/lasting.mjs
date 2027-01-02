// Gives the pictures, films and fonts of a built site an address that changes only when they do, so that a visitor's browser fetches each of them once.
//
//     lasting(out)                   the last step of a kit's builder, on the folder of the whole site
//     lasting(out, { alone: true })  the same for a site whose pages have no offline() and that has no sw.js: writes it
//     node lasting.mjs OUT           the first, for a builder that is a shell script
//
// GitHub Pages lets a browser keep a file for ten minutes, and after every build it calls all of them new. Here the address of a picture, a film or a font, in a page or a style, gains
// ?c= and ten digits made from what the file holds. worker.js holds every file that came by such an address, and the next visit takes it from there. So does it with the styles, scripts and
// modules, which have the version of the site in their address, ?v=, from fresh.mjs: files.json, which is written here, says what each of them holds, and one that is the same in the next
// version is not fetched again.
// A page without offline() gets holds.js, which has the worker there from the first visit on, whichever page that is. Frames and the documentation go without.
// A file over 6 MB stays as it is: a browser fetches such a film piece by piece, as far as somebody watches it, and worker.js fetches a marked one whole.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MOST = 6e6;
const LASTING = /\.(?:webp|png|jpe?g|gif|avif|svg|mp4|webm|woff2?|otf|ttf)$/;
const VERSION = /\?v=([0-9a-f]{10})\b/g;
const PLAIN = /\?v=(?![0-9a-f]{10}\b)/; // in worker.js too
const AT = "https://site.example/";
const sum = (it) => createHash("sha256").update(it).digest("hex");

/** Marks them in every page and style in `out`, and writes files.json where the site has versions. Runs once. Returns how many files have a mark, and those that were too large. */
export function lasting(out, { alone = false } = {}) {
  if (alone) writeFileSync(join(out, "sw.js"), readFileSync(new URL("worker.js", import.meta.url)));
  const worker = existsSync(join(out, "sw.js"));
  const all = readdirSync(out, { recursive: true }).map((it) => String(it).replaceAll("\\", "/")).filter((it) => statSync(join(out, it)).isFile()).sort();
  const text = new Map(), read = (it) => text.get(it) ?? text.set(it, readFileSync(join(out, it), "utf8")).get(it);
  const marks = new Map(), large = new Set();
  /** The address with the mark of its file, or as it was: another site's, one that has something after ? already, or no file of this one. */
  const marked = (address, from) => {
    if (/[?#]|^data:/.test(address)) return address;
    let way;
    try { way = new URL(address.replaceAll("&amp;", "&"), AT + from).href; } catch { return address; }
    const file = way.startsWith(AT) && decodeURIComponent(way.slice(AT.length));
    if (!file || !LASTING.test(file) || !existsSync(join(out, file))) return address;
    if (statSync(join(out, file)).size > MOST) { large.add(file); return address; }
    if (!marks.has(file)) marks.set(file, sum(readFileSync(join(out, file))).slice(0, 10));
    return `${address}?c=${marks.get(file)}`;
  };
  const style = (css, from) => css.replace(/(url\(\s*["']?)([^"')\s]+)(?=["']?\s*\))/g, (_, before, address) => before + marked(address, from));
  const page = (html, from) => html.replace(/(<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>)|(<style\b[^>]*>)([\s\S]*?)(?=<\/style\b[^>]*>)|<(?:img|video|source|link)\b[^>]*>/gi, (tag, script, open, css) => {
    if (script) return tag;
    if (open) return open + style(css, from);
    if (/^<link/i.test(tag) && !/\brel="(?:[^"]* )?(?:icon|preload|manifest|apple-touch-icon)"/.test(tag)) return tag;
    return tag.replace(/(\s(?:src|href|poster)=")([^"]+)(?=")/g, (_, before, address) => before + marked(address, from));
  });
  /** The page with holds.js at its end, unless it has offline() or something like it. One that only leads on to another has no use for it. */
  const holds = `<script data-up="UP">\n${readFileSync(new URL("holds.js", import.meta.url), "utf8").trim()}\n</script>\n`;
  const asking = (html, from) => {
    const end = html.lastIndexOf("</body>");
    if (!worker || end < 0 || html.includes("serviceWorker.register(") || /^(?:embed|docs)\//.test(from) || /http-equiv="refresh"/.test(html)) return html;
    return html.slice(0, end) + holds.replace("UP", "../".repeat(from.split("/").length - 1)) + html.slice(end);
  };
  const own = all.filter((it) => it !== "sw.js");
  const changed = [];
  for (const it of own) {
    if (!/\.(?:css|html)$/.test(it)) continue;
    const was = read(it), now = it.endsWith(".css") ? style(was, it) : asking(page(was, it), it);
    if (now === was) continue;
    text.set(it, now);
    if (it.endsWith(".css")) changed.push(`${it}\0${now}`);
    writeFileSync(join(out, it), now);
  }

  // A style whose font has changed has to have a new version too, and with it all that go by the same one.
  const texts = own.filter((it) => /\.(?:css|m?js|html)$/.test(it)), versions = new Set(), named = new Set();
  /** Each version in a text and the name of the file that has it: `change` gives the new one. Another site's are its own affair. An address is looked for backwards from its version: forwards it would
   *  take minutes in a script that holds a program as one long word. */
  const each = (text, change) => text.replace(VERSION, (all, v, at) => {
    const address = /[^"'`\s(=]*$/.exec(text.slice(Math.max(0, at - 200), at))[0];
    return /^(?:\w+:)?\/\//.test(address) ? all : `?v=${change(v, address.split("/").at(-1)) ?? v}`;
  });
  for (const it of texts) each(read(it), (v, name) => { versions.add(v); try { named.add(decodeURIComponent(name)); } catch { named.add(name); } });
  if (!versions.size) return { marked: marks.size, large: [...large] };
  if (changed.length) {
    const next = new Map([...versions].map((v) => [v, sum([v, ...changed].join("\0")).slice(0, 10)]));
    for (const it of texts) {
      const was = read(it), now = each(was, (v) => next.get(v));
      if (now !== was) writeFileSync(join(out, it), (text.set(it, now), now));
    }
    versions.clear();
    for (const v of next.values()) versions.add(v);
  }

  // What each of them holds, without the versions in it, and then those. Where there are several, each leaves its place in that row behind, so that no two can change places.
  // right() in worker.js works out the same. A file that has such a place written in it to begin with, `?v=` and no version, goes by all that it holds.
  // A file of data is one of them too, as fresh.mjs has it, and so is whatever else an address with a version names.
  const files = {};
  for (const it of own) {
    if (!/\.(?:css|m?js|wasm|json|bin)$/.test(it) && !named.has(it.split("/").at(-1))) continue;
    if (!/\.(?:css|m?js)$/.test(it)) { files[it] = sum(readFileSync(join(out, it))).slice(0, 16); continue; }
    const inner = new Set();
    each(read(it), (v) => void inner.add(v));
    if (PLAIN.test(read(it))) inner.clear(); // then the sum is of the file as it is
    files[it] = [sum([...inner].reduce((text, v, i) => text.replaceAll(`?v=${v}`, `?v=${i || ""}`), read(it))).slice(0, 16), ...inner].join(" ");
  }
  writeFileSync(join(out, "files.json"), JSON.stringify({ marks: [...versions].sort(), files }));
  return { marked: marks.size, large: [...large] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("usage: node lasting.mjs OUT");
  const { marked, large } = lasting(resolve(process.argv[2]));
  console.log(`${marked} pictures, films and fonts have an address of their own content${large.length ? `, and these are too large for it: ${large.join(", ")}` : ""}`);
}
