// Lets the labs of a kit work without a network: the service worker of a kit's site, the same file for every kit. A builder writes it to the top of the
// site as sw.js, and offline.js in the pages asks for it.
//
// The rule that everything here follows: a page is kept only once all that it needs has arrived, so what works offline works whole. Every style and
// script of a kit has the version of its site in its address, ?v= and ten digits, so parts of two versions can never be taken for each other. With a
// network a page always comes from there, and only a marked file is taken from what is kept.
//
// Apart from that it holds the marked files that a visitor has fetched anyway, in a second store with a limit: "Files as they come" below. They save a visit its downloads, and
// promise nothing about a page without a network.
// All sites of tonyxtyan.github.io share one storage. What is kept here is under this site's own name, and nothing else is ever touched.

const SCOPE = self.registration.scope;
const NAME = `physics-kits-offline ${new URL(SCOPE).pathname}`;
const FILES = `physics-kits-files ${new URL(SCOPE).pathname}`;
const ROOM = 64e6; // the most, in bytes, that the files of one site may take as they come
const PATIENCE = 4000; // how long a page may take, in ms, before the one that is kept is shown
const MARK = /[?&]v=([0-9a-f]{10})\b/; // of a style, a script or a module: the version of the site
const OWN = /[?&]c=([0-9a-f]{10})\b/; // of a picture, a film or a font: made from what the file holds, by lasting.mjs
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const LEFT_OUT = /^(embed|xr|claude-dev|demos)\//; // frames on other pages, scenes for a headset and previews

const mark = (url) => MARK.exec(url)?.[1];
const PLAIN = /\?v=(?![0-9a-f]{10}\b)/; // a place for a version with none in it
const marked = (url) => MARK.test(url) || OWN.test(url);
/** The address that something is kept under. A page has its settings in its address, and is the same page for all of them. */
const plain = (url) => {
  const it = new URL(url, SCOPE);
  it.hash = "";
  if (!marked(it.href) && !FONTS.test(it.href)) it.search = "";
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
  for (const [, it] of script.matchAll(/["'](\.\.?\/[\w./-]+\.(?:js|mjs|wasm|json|webp|png|jpg|svg|bin|woff2)(?:\?[vc]=[0-9a-f]{10})?)["']/g)) add(it);
  if (type.includes("css")) for (const [, it] of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (!it.startsWith("data:")) add(it);
  return found.filter(([it]) => (here(it) && !isPage(it) && !/\.(?:mp4|webm|pdf)(?:\?|$)/.test(it)) || FONTS.test(it));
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
    let answer = marked(url) || /fonts\.gstatic/.test(url) ? await store.match(url, { ignoreVary: true }) : undefined;
    if (answer && marked(url) && (await right(url, await answer.clone().arrayBuffer())) === false) answer = undefined; // kept by a worker that did not look
    if (!answer) {
      answer = marked(url) ? await came(url) ?? await again(url) : undefined;
      if (!answer) {
        try {
          answer = await fetch(url, FONTS.test(url) ? { mode: "cors", credentials: "omit" } : { cache: marked(url) ? "default" : "no-cache" });
        } catch (error) { if (needed) throw error; return; }
        if (!answer.ok) { if (needed) throw new Error(`${url}: ${answer.status}`); return; }
        answer = await copy(answer);
        // Just after an update the site may still have another file there than the one that the mark stands for, or have one already. Where the sums can't be had just now, nothing
        // new is kept either, and the next visit tries again. Only a site that has none, built without lasting.mjs, is kept as it comes.
        const fits = !marked(url) || (await right(url, await answer.clone().arrayBuffer()));
        if (!fits && fits !== null) { if (needed) throw new Error(`${url}: ${fits === false ? "another version" : "nothing says whether it is the right one"}`); return; }
      }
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
  await inTurn(async () => { for (const url of arrived.keys()) await drop(url); }).catch(() => {}); // once is enough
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
  // A picture that has changed has a new address, and the one from before goes once nothing that is kept asks for it.
  const bare = (url) => url.replace(/\?.*$/, ""), all = (await store.keys()).map(({ url }) => url), its = all.filter((url) => !mark(url) && !isPage(url) && !FONTS.test(url));
  const twice = its.filter((url) => its.some((other) => other !== url && bare(other) === bare(url)));
  if (!twice.length) return;
  const asked = new Set();
  for (const url of all) {
    const answer = await store.match(url, { ignoreVary: true }), type = answer.headers.get("content-type") ?? "";
    if (TEXT.test(type)) for (const [it] of parts(url, type, await answer.text())) asked.add(it);
  }
  await Promise.all(twice.filter((url) => !asked.has(url)).map((url) => store.delete(url)));
}

/* --- Files as they come ---
   GitHub Pages lets a browser keep a file for ten minutes, and tells it after every update of a site that all of its files are new. So whatever has a mark and is fetched here once
   is held under that address, and the next visit takes it from there, however often the site was built since. Nothing is fetched for this that the page did not ask for, but for
   files.json, a small list of sums that lasting.mjs writes.
   A file is only held if it is the one that its mark stands for. So nobody can be left with a wrong one, however an update and a visit fall together. Where a browser has no room
   or no storage, everything comes from the network, as if this were not here. */
const files = () => caches.open(FILES);
const frugal = () => self.navigator?.connection?.saveData === true;
let refused = false; // whether the browser would not hold something: then this worker stops trying

const came = async (url) => { try { return await (await files()).match(plain(url), { ignoreVary: true }); } catch { /* no storage */ } };
const had = async (url) => { try { return (await kept(url)) ?? (await (await files()).match(plain(url), { ignoreVary: true })); } catch { refused = true; } };
const sumOf = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].slice(0, 8).map((n) => n.toString(16).padStart(2, "0")).join("");

const lists = new Map();
/** The sums of the scripts, styles and modules of version `v`, by their way from the top of the site: `false` where the site is at another version now, `null` where it has no list, and nothing
 *  where that can't be told just now, as the network or the server failed. */
async function sums(v) {
  const last = lists.get(v);
  if (last && (Date.now() - last.at < 30e3 || (await last.its))) return last.its; // another version may be there in a moment, or an answer
  const its = fetch(`${SCOPE}files.json?v=${v}`, { cache: "no-cache" }).then(async (it) => {
    if (it.status === 404) return null; // only this says that there is none
    const { marks, files: its } = await it.json();
    return it.ok ? marks.includes(v) && its : undefined;
  }).catch(() => {});
  lists.set(v, { at: Date.now(), its });
  return its;
}
/** The file of an address, by its way from the top of the site, as the list names it. */
const fileOf = (url) => { const way = plain(url).slice(SCOPE.length).replace(/\?.*$/, ""); try { return decodeURIComponent(way); } catch { return way; } };
const textOf = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes); // every byte of it counts, those that some editors put first too
/** Whether these bytes are what the mark in the address stands for: `null` where the site has no list, and nothing where that can't be told just now or the list
 *  leaves it out. The sum of a script leaves out the versions in the addresses that it names, `inner`, of which there can be several, as where a library goes by one of its own:
 *  then each leaves its place in that row behind, and two that changed places are not right. Nor is a file with such a place written in it, as lasting.mjs leaves no versions out of one. */
async function right(url, bytes) {
  const own = OWN.exec(url)?.[1];
  if (own) return (await sumOf(bytes)).startsWith(own);
  const v = mark(url), its = await sums(v);
  if (!its) return its;
  const [sum, ...inner] = its[fileOf(url)]?.split(" ") ?? [];
  if (!sum) return;
  if (inner.length && PLAIN.test(textOf(bytes))) return false;
  return sum === (await sumOf(inner.length ? new TextEncoder().encode(inner.reduce((text, it, i) => text.replaceAll(`?v=${it}`, `?v=${i || ""}`), textOf(bytes))) : bytes));
}
/** A script, style or module of this version, made from one that is here from an earlier version and is the same but for the marks in it. */
async function again(url) {
  const v = mark(url);
  if (!v || !url.startsWith(SCOPE) || frugal()) return; // files.json is not worth a download to someone who saves data
  try {
    for (const store of [await open(), await files()]) for (const { url: it } of await store.keys(url, { ignoreSearch: true })) {
      const old = mark(it);
      if (!old || old === v) continue;
      const answer = await store.match(it, { ignoreVary: true }), type = answer.headers.get("content-type") ?? "";
      const bytes = TEXT.test(type) ? new TextEncoder().encode(textOf(await answer.arrayBuffer()).replaceAll(`?v=${old}`, `?v=${v}`)) : await answer.arrayBuffer();
      if (await right(url, bytes)) return new Response(bytes, { status: 200, headers: { "content-type": type } });
    }
  } catch { /* then from the network */ }
}

let turn = Promise.resolve();
const inTurn = (work) => (turn = turn.then(work, work));
let held; // what is there: address and size, the oldest first
async function ledger() {
  const store = await files();
  return (held ??= new Map(await Promise.all((await store.keys()).map(async ({ url }) => [url, Number((await store.match(url, { ignoreVary: true }))?.headers.get("x-size")) || 0]))));
}
async function drop(url) {
  if ((await ledger()).delete(url)) await (await files()).delete(url);
}
/** Holds a file that has come, if it is the right one. The oldest make room for it, and another version of itself goes first. */
async function hold(url, blob) {
  if (refused || blob.size > ROOM / 4 || (frugal() && !OWN.test(url))) return;
  const bytes = await blob.arrayBuffer();
  if (!(await right(url, bytes))) return;
  await inTurn(async () => {
    if (await had(url)) return;
    const its = await ledger(), bare = (it) => it.replace(/\?.*$/, "");
    for (const it of [...its.keys()]) if (bare(it) === bare(url)) await drop(it);
    const { quota } = (await self.navigator?.storage?.estimate?.().catch(() => null)) ?? {}, room = Math.min(ROOM, quota ? quota / 10 : ROOM);
    const full = () => [...its.values()].reduce((n, it) => n + it, blob.size) > room;
    while (its.size && full()) await drop(its.keys().next().value);
    if (full()) return;
    await (await files()).put(url, new Response(bytes, { status: 200, headers: { "content-type": blob.type, "x-size": String(blob.size) } }));
    its.set(url, blob.size);
  });
}
const tryToHold = (url, blob) => hold(url, blob).catch(() => { refused = true; held = undefined; });

/** The part of a file that a range asks for, as a browser asks for films. Safari plays none without it. */
function part(range, blob) {
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(range.replace(/\s/g, "")) ?? [], { size, type } = blob;
  if (!a && !b) return new Response(blob, { status: 200, headers: { "content-type": type } });
  const from = a ? Number(a) : Math.max(0, size - Number(b)), to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  return new Response(blob.slice(from, to + 1, type), { status: 206, headers: { "content-type": type, "content-length": String(to - from + 1), "content-range": `bytes ${from}-${to}/${size}`, "accept-ranges": "bytes" } });
}
/** Whether an answer is all of a file. A browser whose own store has a film from a page that asked by its range may answer with
 *  all of that range, though no range was asked for here. */
const entire = ({ status, headers }) => {
  if (status !== 206) return status === 200;
  const [, last, size] = /^bytes 0-(\d+)\/(\d+)$/.exec(headers.get("content-range") ?? "") ?? [];
  return !!size && Number(last) + 1 === Number(size);
};
const coming = new Map(); // files on their way, so that several ranges of one are one download
/** A marked file: from what is here, or from the network, and then held. A film is fetched whole, which a browser does with a short one anyway, and plays while it comes. */
async function lasting(event) {
  const { request } = event, { url } = request, range = request.headers.get("range");
  const it = await had(url);
  if (it) return range ? part(range, await it.blob()) : it;
  const made = range ? undefined : await again(url);
  if (made) {
    event.waitUntil(made.clone().blob().then((blob) => tryToHold(plain(url), blob)));
    return made;
  }
  if (range && (refused || frugal())) return fetch(request);
  if (range && coming.has(url)) {
    const blob = await coming.get(url);
    return blob ? part(range, blob) : fetch(request);
  }
  const asked = range ? fetch(url, { credentials: "same-origin" }) : fetch(request);
  const whole = asked.then((it) => (entire(it) ? it.clone().blob() : null)).catch(() => null);
  if (range) coming.set(url, whole);
  event.waitUntil(whole.then((blob) => blob && tryToHold(plain(url), blob)).finally(() => { if (range) coming.delete(url); }));
  const answer = await asked;
  if (!range) return answer;
  if (!entire(answer)) return answer.status === 206 ? fetch(request) : answer;
  const size = Number(answer.headers.get("content-length"));
  if (!/^bytes=0-$/.test(range) || !size || answer.headers.has("content-encoding")) {
    const blob = await whole;
    return blob ? part(range, blob) : fetch(request);
  }
  return new Response(answer.body, { status: 206, headers: { "content-type": answer.headers.get("content-type") ?? "", "content-length": String(size), "content-range": `bytes 0-${size - 1}/${size}`, "accept-ranges": "bytes" } });
}
/** What a page had fetched before this worker was there, out of the browser's own store, where that still has it. This never goes to the network. */
async function settle(urls) {
  for (const url of new Set(urls.map(String))) {
    if (!url.startsWith(SCOPE) || !marked(url) || (await had(url))) continue;
    const answer = await fetch(url, { cache: "only-if-cached", mode: "same-origin" }).catch(() => null);
    if (answer && entire(answer)) await tryToHold(plain(url), await answer.blob());
  }
}

// One thing at a time, so that two pages that are opened together do not undo each other's work.
let line = Promise.resolve();
const inLine = (work) => (line = line.then(work, work));

// A new worker waits, as a browser has it do of itself, until no page of this site is open any more. It must not ask for its turn sooner, by skipWaiting(): a page that was just loading
// when the workers changed places could wait half a minute for its styles and scripts, and was blank until then. The one from before does well meanwhile, as pages come from the network.
// The first worker of a site has nobody to wait for, and takes the pages that are open at once.
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// A page sends { seen: [addresses] } for the files that it came with. It sends { keep: [addresses], marks: [its own] } for itself, or for all labs, and hears { kept, of, failed } as they come, and at the end the names of all pages that are kept.
self.addEventListener("message", (event) => {
  const { data, ports: [port] } = event;
  const tell = (it) => port?.postMessage(it);
  if (Array.isArray(data?.seen)) event.waitUntil(inLine(() => settle(data.seen)));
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
  const mine = await kept(request.url).catch(() => undefined); // a browser may refuse its storage
  if (!mine) return fetch(request);
  let timer;
  const network = fetch(request).then((it) => (it.status >= 500 ? mine : it), () => mine);
  try { return await Promise.race([network, new Promise((go) => { timer = setTimeout(() => go(mine), PATIENCE); })]); } finally { clearTimeout(timer); }
}
self.addEventListener("fetch", (event) => {
  const { request } = event, { url } = request;
  if (request.method !== "GET") return;
  if (url.startsWith(SCOPE) && marked(url) && request.mode !== "navigate" && (OWN.test(url) || !request.headers.has("range"))) { event.respondWith(lasting(event)); return; }
  if (request.headers.has("range")) return;
  if (request.mode === "navigate") { if (here(url)) event.respondWith(page(request)); return; }
  if (!url.startsWith(SCOPE) && !FONTS.test(url)) return;
  // A marked file is there with that mark or not at all, as above: one without it may be of another version.
  const last = async (error) => { const it = await kept(url).catch(() => undefined); if (it) return it; throw error; };
  event.respondWith(fetch(request).catch(last));
});
