// Lets the labs of a kit work without a network: the service worker of a kit's site, the same file for every kit. A builder writes it to the top of the
// site as sw.js, and offline.js in the pages asks for it.
//
// The rule that everything here follows: a page is kept only once all that it needs has arrived, so what works offline works whole. Every style and
// script of a kit has the version of its site in its address, ?v= and ten digits, so parts of two versions can never be taken for each other. With a
// network a page always comes from there, and only a marked file is taken from what is kept.
// All sites of tonyxtyan.github.io share one storage. What is kept here is under this site's own name, and nothing else is ever touched.

const SCOPE = self.registration.scope;
const NAME = `physics-kits-offline ${new URL(SCOPE).pathname}`;
const PATIENCE = 4000; // how long a page may take, in ms, before the one that is kept is shown
const MARK = /[?&]v=([0-9a-f]{10})\b/;
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const LEFT_OUT = /^(embed|xr|claude-dev|demos)\//; // frames on other pages, scenes for a headset and previews

const mark = (url) => MARK.exec(url)?.[1];
/** The address that something is kept under. A page has its settings in its address, and is the same page for all of them. */
const plain = (url) => {
  const it = new URL(url, SCOPE);
  it.hash = "";
  if (!mark(it.href) && !FONTS.test(it.href)) it.search = "";
  return it.href.replace(/\/index\.html$/, "/");
};
const isPage = (url) => url.endsWith("/");
const here = (url) => url.startsWith(SCOPE) && !LEFT_OUT.test(url.slice(SCOPE.length));
const open = () => caches.open(NAME);
const kept = async (url) => (await open()).match(plain(url), { ignoreVary: true });

const ONLINE = /<meta name="offline" content="none">/; // a lab that says so fetches too much as it runs, and is never kept
const EXPLAINED = /<a class="read" href="explained\/"/; // a lab with a page that explains it, which is kept with the lab
/** The tags of a page, without what is inside its scripts, whose words may look like tags. */
const tagsOf = (text) => text.replace(/(<script\b[^>]*>)[\s\S]*?(?=<\/script\b[^>]*>)/gi, "$1");

/** What a file asks for, as [whole address, whether nothing works without it]: the styles, scripts and pictures of a page, what a script imports or runs beside itself, and what a
 *  style names. A page says itself what can't be seen in that: a script whose name is put together in <link rel="modulepreload">, and other files that its lab
 *  can't do without in <meta name="offline" content="a.wasm b.json">, each with its mark if the script asks for it with one. */
function parts(url, type, text) {
  const found = [];
  const add = (it, must = false) => {
    try { it = plain(new URL(it.replaceAll("&amp;", "&"), url)); } catch { return; /* no address after all */ }
    found.push([it, must || (/\.(?:js|mjs|css)(?:\?|$)/.test(it) && !FONTS.test(it))]);
  };
  if (type.includes("html")) for (const [tag] of tagsOf(text).matchAll(/<(?:link|script|img|video|source|meta)\b[^>]*>/gi)) {
    if (/^<meta/i.test(tag)) {
      if (/\bname="offline"/.test(tag)) /\bcontent="([^"]*)"/.exec(tag)?.[1].split(/\s+/).filter(Boolean).forEach((it) => add(it, true));
      continue;
    }
    if (/^<link/i.test(tag) && !/\brel="(?:stylesheet|modulepreload|preload|icon|manifest)"/.test(tag)) continue;
    for (const [, it] of tag.matchAll(/\b(?:href|src|poster)="([^"#]+)"/g)) add(it);
  }
  const script = type.includes("html") ? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)].map(([, it]) => it).join("\n") : type.includes("javascript") ? text : "";
  for (const [, it] of script.matchAll(/["'](\.\.?\/[\w./-]+\.(?:js|mjs|wasm|json|webp|png|jpg|svg|bin|woff2)(?:\?v=[0-9a-f]{10})?)["']/g)) add(it);
  if (type.includes("css")) for (const [, it] of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (!it.startsWith("data:")) add(it);
  return found.filter(([it]) => (here(it) && !isPage(it) && !/\.(?:mp4|webm|pdf)$/.test(it)) || FONTS.test(it));
}
const TEXT = /html|javascript|css/;
/** A copy that a page may be answered with. One that came by way of another address can't be. */
const copy = async (answer) => new Response(await answer.blob(), { status: 200, headers: { "content-type": answer.headers.get("content-type") ?? "" } });

/** Fetches a page with all that it needs and keeps it, or changes nothing. A picture or a font may be missing. A script, a style or what the page says it needs may not. Does nothing where the page is as it was. */
async function keep(page) {
  const store = await open(), arrived = new Map(), asked = new Set();
  const had = await (await store.match(page, { ignoreVary: true }))?.text();
  const get = async (url, needed) => {
    if (asked.has(url)) return;
    asked.add(url);
    let answer = mark(url) || /fonts\.gstatic/.test(url) ? await store.match(url, { ignoreVary: true }) : undefined;
    if (!answer) {
      try {
        answer = await fetch(url, FONTS.test(url) ? { mode: "cors", credentials: "omit" } : { cache: mark(url) ? "default" : "no-cache" });
      } catch (error) { if (needed) throw error; return; }
      if (!answer.ok) { if (needed) throw new Error(`${url}: ${answer.status}`); return; }
      answer = await copy(answer);
      arrived.set(url, answer);
    }
    const type = answer.headers.get("content-type") ?? "";
    if (!TEXT.test(type)) return;
    const text = await answer.clone().text();
    if (url === page && ONLINE.test(tagsOf(text))) { await store.delete(url); throw new Error(`${url} needs the network`); }
    if (url === page && text === had) return;
    const its = new Map();
    for (const [it, must] of parts(url, type, text)) its.set(it, must || its.get(it));
    await Promise.all([...its].map(([it, must]) => get(it, must)));
  };
  await get(page, true);
  const first = arrived.get(page);
  arrived.delete(page);
  await Promise.all([...arrived].map(([url, answer]) => store.put(url, answer)));
  await store.put(page, first); // the last of them, so a page that is there has everything
  if (EXPLAINED.test(await (await store.match(page, { ignoreVary: true })).text())) await keep(`${page}explained/`).catch(() => {}); // the lab works without it
}
const pagesKept = async () => (await (await open()).keys()).map(({ url }) => url).filter(isPage);
const marksIn = (text) => [...new Set([...text.matchAll(/[?&]v=([0-9a-f]{10})\b/g)].map(([, it]) => it))];
const marksOf = async (page) => marksIn(await (await kept(page)).text());

/** Brings what is kept to the version that `page` has, and then drops the files that no kept page asks for any more, once no other tab is open. One that was opened with the old
 *  version may ask for the rest of that only later. `open` are the marks of the page that asks for this, which may be older too. */
async function renew(page, { open: own = [], alone }) {
  const [now] = marksIn((await (await kept(page)).text()).replace(/<meta name="offline"[^>]*>/g, "")); // that of the site: another file may have one of its own
  if (!now) return;
  const old = [];
  for (const it of await pagesKept()) if (!(await marksOf(it)).includes(now)) old.push(it);
  for (const it of old) await keep(it).catch(() => {}); // it stays as it was, and works
  if (!(await alone())) return;
  const used = new Set([...(await Promise.all((await pagesKept()).map(marksOf))).flat(), ...own]), store = await open();
  await Promise.all((await store.keys()).filter(({ url }) => mark(url) && !used.has(mark(url))).map((it) => store.delete(it)));
}

// One thing at a time, so that two pages that are opened together do not undo each other's work.
let line = Promise.resolve();
const inLine = (work) => (line = line.then(work, work));

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// A page sends { keep: [addresses], marks: [its own] } for itself, or for all labs, and hears { kept, of, failed } as they come, and at the end the names of all pages that are kept.
self.addEventListener("message", (event) => {
  const { data, ports: [port] } = event;
  const tell = (it) => port?.postMessage(it);
  if (data?.list) event.waitUntil(pagesKept().then((pages) => tell({ pages })));
  if (!Array.isArray(data?.keep)) return;
  const wanted = [...new Set(data.keep.map(plain))].filter((it) => here(it) && isPage(it));
  event.waitUntil(inLine(async () => {
    let [done, failed, last] = [0, 0, null];
    for (const page of wanted) {
      await keep(page).then(() => { done++; last = page; }, () => failed++);
      tell({ kept: done, of: wanted.length, failed });
    }
    const alone = async () => (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).every(({ id, url }) => id === event.source?.id || !url.startsWith(SCOPE));
    if (last) await renew(last, { open: Array.isArray(data.marks) ? data.marks : [], alone }).catch(() => {});
    tell({ pages: await pagesKept() });
  }));
});

/** A page: from the network, or the one that is kept where that fails or takes too long. */
async function page(request) {
  const mine = await kept(request.url);
  if (!mine) return fetch(request);
  let timer;
  const network = fetch(request).then((it) => (it.status >= 500 ? mine : it), () => mine);
  try { return await Promise.race([network, new Promise((go) => { timer = setTimeout(() => go(mine), PATIENCE); })]); } finally { clearTimeout(timer); }
}
self.addEventListener("fetch", (event) => {
  const { request } = event, { url } = request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  if (request.mode === "navigate") { if (here(url)) event.respondWith(page(request)); return; }
  if (!url.startsWith(SCOPE) && !FONTS.test(url)) return;
  // A marked file is there with that mark or not at all: one without it may be of another version.
  const last = async (error) => { const it = await kept(url); if (it) return it; throw error; };
  if (mark(url)) event.respondWith(kept(url).then((it) => it ?? fetch(request)));
  else event.respondWith(fetch(request).catch(last));
});
