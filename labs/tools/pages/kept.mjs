// For the tests of a kit: runs the worker of a built site, sw.js, against the files of that site, with just enough of a browser, and says what it keeps and
// what it misses. So a kit can show that each of its labs has all that it needs without a network. pages/offline.test.mjs tries the worker itself.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const AT = "https://kits.example/Kit/";
const TYPES = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html; charset=utf-8", svg: "image/svg+xml", webp: "image/webp", wasm: "application/wasm" };

/** A request as a cache gives it back. A cache takes such a one or an address, and reads anything else as text. */
class Asked { constructor(url) { this.url = url; } }
const address = (it) => (it instanceof Asked ? it.url : String(it));

/** What is wrong with the files that a visitor fetches once, after lasting.mjs: each address with a mark of its own, in the pages and styles of the site at `site`, has to have the mark of what is there,
 *  and has to come again from the worker with no network, and a film in ranges. Every page but frames, documentation and those that lead on has to ask for the worker. Gives `all`, the addresses, and `wrong`. */
export async function held(site) {
  const wrong = [], all = new Map(), sw = started(site);
  for (const it of readdirSync(site, { recursive: true }).map((name) => String(name).replaceAll("\\", "/")).filter((name) => /\.(?:html|css)$/.test(name)).sort()) {
    const text = readFileSync(join(site, it), "utf8");
    for (const [, address] of text.matchAll(/["'(\s]([^"'()\s]+\?c=[0-9a-f]{10})\b/g)) all.set(new URL(address.replaceAll("&amp;", "&"), AT + it).href, it);
    if (it.endsWith(".html") && !/^(?:embed|docs)\//.test(it) && !/http-equiv="refresh"/.test(text) && text.includes("</body>") && !text.includes("serviceWorker.register(")) wrong.push(`${it} does not ask for the worker`);
  }
  for (const [url, from] of all) {
    const [name, mark] = url.slice(AT.length).split("?c="), file = join(site, decodeURIComponent(name));
    const say = (what) => wrong.push(`${name} in ${from}: ${what}`);
    if (!url.startsWith(AT) || !existsSync(file)) { say("is not there"); continue; }
    const bytes = readFileSync(file), film = /\.(?:mp4|webm)$/.test(name), first = film ? "bytes=0-" : null;
    if (!createHash("sha256").update(bytes).digest("hex").startsWith(mark)) say("has the mark of something else");
    const same = async (answer, its) => !!answer && Buffer.from(await answer.arrayBuffer()).equals(its);
    if (!(await same(await sw.ask(url, first), bytes))) say("does not come");
    await sw.settled();
    sw.up = false;
    if (!(await same(await sw.ask(url, first).catch(() => null), bytes))) say("is fetched again");
    if (film && !(await same(await sw.ask(url, "bytes=2-5").catch(() => null), bytes.subarray(2, 6)))) say("does not come in ranges");
    sw.up = true;
  }
  return { all: [...all.keys()].map((url) => url.slice(AT.length)), wrong };
}

/** The worker of a built site, at work in just enough of a browser. */
function started(site) {
  const heard = {}, stores = new Map(), rest = [], its = { heard, stores, up: true };
  const bare = (url) => url.replace(/\?.*$/, "");
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const its = stores.get(name);
    return {
      match: async (it) => its.get(address(it))?.clone(), put: async (it, answer) => void its.set(address(it), answer), delete: async (it) => its.delete(address(it)),
      keys: async (it) => [...its.keys()].filter((url) => !it || bare(url) === bare(address(it))).map((url) => new Asked(url)),
    };
  };
  const fetch = async (it) => {
    if (!its.up) throw new TypeError("no network");
    const url = it.url ?? it;
    if (!url.startsWith(AT)) return new Response("", { headers: { "content-type": "text/css" } }); // the fonts of another site
    const file = join(site, decodeURIComponent(url.slice(AT.length).replace(/[?#].*$/, "")).replace(/(^|\/)$/, "$1index.html"));
    if (!existsSync(file) || !statSync(file).isFile()) return new Response("", { status: 404 });
    return new Response(readFileSync(file), { headers: { "content-type": TYPES[/\.(\w+)$/.exec(file)?.[1]] ?? "application/octet-stream", "content-length": String(statSync(file).size) } });
  };
  const self = { registration: { scope: AT }, clients: { matchAll: async () => [] }, addEventListener: (type, f) => (heard[type] = f) };
  vm.runInNewContext(readFileSync(join(site, "sw.js"), "utf8"), { self, caches: { open }, fetch, crypto, URL, Response, Headers, TextEncoder, TextDecoder, Promise, Set, Map, setTimeout, clearTimeout });
  /** What a page gets for an address, or null where the worker leaves it to the browser. */
  its.ask = async (url, range) => {
    let answer = null;
    heard.fetch({ request: { url, mode: "no-cors", method: "GET", headers: new Headers(range ? { range } : {}) }, respondWith: (it) => (answer = it), waitUntil: (it) => rest.push(it) });
    return answer && (await answer);
  };
  its.settled = async () => { while (rest.length) await rest.shift(); };
  return its;
}

/** `site` is the folder of the built site. Addresses here are the way from its top: "lab/orbits/", and "" for the front page. */
export function kept(site) {
  const { heard, stores } = started(site);
  const NAME = "physics-kits-offline /Kit/", its = (stores.set(NAME, new Map()), stores.get(NAME)); // what is kept for a time without a network
  const way = (url) => url.slice(AT.length).replace(/\?.*$/, "");
  return {
    /** Asks for these pages as offline.js does, and gives the last count: { kept, of, failed }. */
    async keep(pages) {
      const all = [], waits = [];
      heard.message({ data: { keep: pages.map((page) => AT + page) }, ports: [{ postMessage: (it) => all.push(it) }], waitUntil: (it) => waits.push(it) });
      await Promise.all(waits);
      return { ...all.at(-2) };
    },
    /** Every address of the site that is kept, without the mark of its version. */
    names: () => new Set([...its.keys()].filter((url) => url.startsWith(AT)).map(way)),
    /** What the kept pages and scripts name and that is not kept, each with the file that names it. */
    async lost() {
      const gone = [];
      for (const [url, answer] of its) {
        if (!/javascript|html/.test(answer.headers.get("content-type"))) continue;
        for (const [, a, b, c] of (await answer.clone().text()).matchAll(/(?:from|import\(?|URL\()\s*["'](\.[^"']+)["']|<link rel="modulepreload" href="([^"]+)"|<script[^>]* src="([^"]+)"/g)) {
          const it = new URL(a ?? b ?? c, url).href;
          if (it.startsWith(AT) && !its.has(it)) gone.push(`${way(it)} in ${way(url)}`);
        }
      }
      return gone;
    },
    /** All of it, in MB. */
    weight: async () => (await Promise.all([...its.values()].map(async (it) => (await it.clone().arrayBuffer()).byteLength))).reduce((n, it) => n + it, 0) / 1e6,
  };
}
