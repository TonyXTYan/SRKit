#!/usr/bin/env node
'use strict';

// Browser checks for srkit-views.js, the Navigator's panels as components:
//  - every panel mounts, draws something and updates as ship time moves, with no page errors;
//  - a view draws the same pixels as the same panel in the Navigator page, given the same ride and size;
//  - on the same ride, a change of chart or scale morphs and ends where a fresh view starts;
//  - destroy() removes the view.
// Run after building navigator/srkit-views.js and navigator/relativistic-navigator.html. Needs Playwright, as
// browser-smoke.js does (SRG_CHROMIUM selects a browser executable). With VIEWS_SHOTS=<dir> it saves screenshots.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const shots = process.env.VIEWS_SHOTS || '';
let checks = 0;
const failures = [];
function check(condition, message) { assert.ok(condition, message); checks++; }
function soft(condition, message) { if (condition) checks++; else { failures.push(message); console.log(`FAIL ${message}`); } }   // go on, to see the rest

const TEST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#fff}
.box{position:relative;margin:8px;border:1px solid #ccc}</style></head><body>
<div id="views"></div><script src="/srkit-views.js"></script></body></html>`;

function startServer() {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname === '/views-test.html') { response.setHeader('Content-Type', 'text/html'); response.end(TEST_PAGE); return; }
    const requested = path.resolve(root, `.${pathname === '/' ? '/relativistic-navigator.html' : pathname}`);
    if (!requested.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
    fs.readFile(requested, (error, content) => {
      if (error) { response.writeHead(404).end(); return; }
      response.setHeader('Content-Type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(requested)] || 'application/octet-stream');
      response.end(content);
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve(server)); });
}

// statistics of a canvas: how much of it is lit, and its pixels for comparison
const canvasPixels = (cv) => {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const x = c.getContext('2d'); x.drawImage(cv, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
  return { w: c.width, h: c.height, lit: lit / (d.length / 4), data: Array.from(d) };
};
// the same for an SVG panel: its size on screen, whether it has a drawing, and a checksum of it
const svgShape = (sv) => {
  const r = sv.getBoundingClientRect(), n = sv.querySelectorAll('*').length, t = sv.innerHTML;
  let sum = 0; for (let i = 0; i < t.length; i++) sum = (sum * 31 + t.charCodeAt(i)) | 0;
  return { w: Math.round(r.width), h: Math.round(r.height), lit: n > 20 ? 1 : 0, data: [sum] };
};

async function main() {
  for (const f of ['srkit-views.js', 'relativistic-navigator.html']) check(fs.existsSync(path.join(root, f)), `build ${f} first`);
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const server = await startServer(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    ...(process.env.SRG_CHROMIUM ? { executablePath: process.env.SRG_CHROMIUM } : {}),
    headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());   // the same fallback fonts in both
    const errors = [];
    const views = await context.newPage();
    views.on('pageerror', (e) => errors.push(e.message));
    views.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`views console ${m.type()}: ${m.text()}`); });
    await views.goto(`${base}/views-test.html`, { waitUntil: 'load', timeout: 120000 });
    await views.waitForFunction(() => window.SRKitViews, null, { timeout: 120000 });
    check(await views.evaluate(() => window.SRKitViews.panels.join()) === 'sky,look,map,spacetime,spacetime3d,histories', 'the six panels are offered');

    // every panel: mounts, draws, follows ship time
    const cases = [
      { panel: 'sky', w: 640, h: 320, p: { preset: 1, tau: 0.5 } },
      { panel: 'look', w: 360, h: 360, p: { preset: 1, tau: 0.5, yaw: 0, pitch: 0, fov: 100 } },
      { panel: 'map', w: 400, h: 400, p: { preset: 0, tau: 0.5 } },
      { panel: 'spacetime', w: 640, h: 380, p: { preset: 9, tau: 0.5 } },
      { panel: 'spacetime3d', w: 640, h: 400, p: { preset: 13, tau: 0.6 } },
      { panel: 'histories', w: 640, h: 220, p: { preset: 2, tau: 0.5 } },
    ];
    for (const c of cases) {
      const before = await views.evaluate(async ({ c, f, g }) => {
        const box = document.createElement('div'); box.className = 'box'; box.id = `v-${c.panel}`;
        box.style.width = `${c.w}px`; box.style.height = `${c.h}px`; document.getElementById('views').appendChild(box);
        window[`view_${c.panel}`] = window.SRKitViews.mount(box, { panel: c.panel, ...c.p });
        await new Promise((r) => setTimeout(r, 300));
        const cv = box.querySelector('.srkit-views').shadowRoot.querySelector('.srkit-view > *');
        const s = (new Function(`return ${cv.tagName === 'svg' ? g : f}`))()(cv); return { lit: s.lit, w: s.w, h: s.h, cw: cv.clientWidth, ch: cv.clientHeight, sum: s.data.reduce((a, b) => a + b, 0) };
      }, { c, f: canvasPixels.toString(), g: svgShape.toString() });
      if (shots) await views.locator(`#v-${c.panel}`).screenshot({ path: path.join(shots, `view-${c.panel}.png`) });
      console.log(`${c.panel}: canvas ${before.w} x ${before.h}, ${(100 * before.lit).toFixed(2)}% lit; state`, await views.evaluate((k) => {
        const v = window[`view_${k}`], S = v.navigator.S; return JSON.stringify({ tau: S.tau, mode: S.mode, sel: S.sel, panels: v.navigator.PANEL });
      }, c.panel), errors.length ? `errors: ${errors.join('; ')}` : '');
      soft(before.w > 0 && before.h > 0, `${c.panel}: the canvas has a size (${before.w} x ${before.h})`);
      soft(before.lit > 0.001, `${c.panel}: something is drawn (${(100 * before.lit).toFixed(2)}% of pixels lit)`);
      soft(before.cw > 0 && before.ch > 0 && before.cw <= c.w + 1 && before.ch <= c.h + 1, `${c.panel}: the canvas fits its box (${before.cw} x ${before.ch} in ${c.w} x ${c.h})`);
      const after = await views.evaluate(async ({ c, f, g }) => {
        window[`view_${c.panel}`].update({ tau: 0.1 });
        await new Promise((r) => setTimeout(r, 300));
        const cv = document.querySelector(`#v-${c.panel} .srkit-views`).shadowRoot.querySelector('.srkit-view > *');
        const s = (new Function(`return ${cv.tagName === 'svg' ? g : f}`))()(cv); return s.data.reduce((a, b) => a + b, 0);
      }, { c, f: canvasPixels.toString(), g: svgShape.toString() });
      soft(after !== before.sum, `${c.panel}: moving ship time changes the drawing`);
    }
    soft(errors.length === 0, `no page errors in views: ${errors.join('; ')}`);

    // a view draws what the page draws: the same panel, ride and size
    const navPage = await context.newPage();
    navPage.on('pageerror', (e) => errors.push(e.message));
    for (const [panel, id, preset] of [['sky', 'pano', 1], ['map', 'map', 0], ['spacetime', 's1c', 9]]) {
      // a fresh page each time: a preset leaves some settings (such as the chart's zoom) as the ride before had them
      await navPage.goto(`${base}/`, { waitUntil: 'load', timeout: 120000 });
      await navPage.waitForFunction(() => window.__navigatorTest, null, { timeout: 120000 });
      const pageShot = await navPage.evaluate(async ({ id, preset, f }) => {
        const H = window.__navigatorTest; H.stopPlay();
        document.querySelector(`[data-preset="${preset}"]`).click();
        await new Promise((r) => setTimeout(r, 1500)); H.stopPlay();
        document.getElementById(id).scrollIntoView({ block: 'center' });   // off-screen panels are not drawn
        for (let i = 0; i < 50 && (H.S1.snap || H.S1.anim || H.S1.anim3); i++) { H.drawDynamic(true); await new Promise((r) => setTimeout(r, 100)); }   // the change of chart has finished
        H.drawDynamic(true);
        await new Promise((r) => setTimeout(r, 300));
        const cv = document.getElementById(id), s = (new Function(`return ${f}`))()(cv);
        const r = cv.getBoundingClientRect(), X = H.S1; return { cw: r.width, ch: r.height, s1: JSON.stringify(Object.fromEntries(['view', 'vmode', 'chart', 'across', 'lock', 'stretch', 'target', 'only1D'].map((k) => [k, X[k]]))), ...s };   // fractional: a chart is laid out to its exact box
      }, { id, preset, f: canvasPixels.toString() });
      const viewShot = await views.evaluate(async ({ panel, preset, cw, ch, f }) => {
        const box = document.createElement('div'); box.className = 'box'; box.id = `same-${panel}`;
        box.style.cssText = `width:${cw}px;height:${ch}px;border:0`; document.getElementById('views').appendChild(box);
        const v = window.SRKitViews.mount(box, { panel, preset });
        const S1 = v.navigator.S1;
        for (let i = 0; i < 50 && (S1.snap || S1.anim || S1.anim3); i++) { v.navigator.drawDynamic(true); await new Promise((r) => setTimeout(r, 100)); }
        v.navigator.drawDynamic(true);
        await new Promise((r) => setTimeout(r, 300));
        const cv = box.querySelector('.srkit-views').shadowRoot.querySelector('.srkit-view canvas'), X = S1;
        return { s1: JSON.stringify(Object.fromEntries(['view', 'vmode', 'chart', 'across', 'lock', 'stretch', 'target', 'only1D'].map((k) => [k, X[k]]))), ...(new Function(`return ${f}`))()(cv) };
      }, { panel, preset, cw: pageShot.cw, ch: pageShot.ch, f: canvasPixels.toString() });
      soft(viewShot.w === pageShot.w && viewShot.h === pageShot.h, `${panel}: same canvas size as the page (${viewShot.w} x ${viewShot.h} and ${pageShot.w} x ${pageShot.h})`);
      let diff = 0, n = 0;
      for (let i = 0; i < pageShot.data.length; i += 4) { const d = Math.abs(pageShot.data[i] - viewShot.data[i]) + Math.abs(pageShot.data[i + 1] - viewShot.data[i + 1]) + Math.abs(pageShot.data[i + 2] - viewShot.data[i + 2]); if (d > 24) diff++; n++; }
      console.log(`${panel}: ${(100 * diff / n).toFixed(3)}% of pixels differ from the page`);
      if (panel === 'spacetime') console.log(`spacetime chart state: page ${pageShot.s1}; view ${viewShot.s1}`);
      soft(diff / n < 0.01, `${panel}: the view draws what the page draws (${(100 * diff / n).toFixed(3)}% of pixels differ)`);
      if (shots) {
        await navPage.locator(`#${id}`).screenshot({ path: path.join(shots, `page-${panel}.png`) });
        await views.locator(`#same-${panel}`).screenshot({ path: path.join(shots, `same-${panel}.png`) });
        if (diff / n >= 0.01 && process.env.VIEWS_SHOTS_LOG) {   // for runs whose artifacts can't be downloaded
          for (const k of ['page', 'same']) console.log(`SHOT ${k}-${panel} ${fs.readFileSync(path.join(shots, `${k}-${panel}.png`)).toString('base64')}`);
        }
      }
    }

    // on the same ride, a change of chart or scale morphs (frozen halfway with the test hook S1.fz), and ends where a fresh view
    // with those settings starts
    const morph = await views.evaluate(async ({ f }) => {
      const mk = (id, p) => { const box = document.createElement('div'); box.className = 'box'; box.id = id; box.style.cssText = 'width:640px;height:380px;border:0';
        document.getElementById('views').appendChild(box); return [box, window.SRKitViews.mount(box, { panel: 'spacetime', ...p })]; };
      const px = (box) => (new Function(`return ${f}`))()(box.querySelector('.srkit-views').shadowRoot.querySelector('.srkit-view canvas'));
      const wait = () => new Promise((r) => setTimeout(r, 300));
      const out = {};
      for (const [k, a, b] of [['scale', 'lin', 'penrose'], ['chart', 'gal', 'mcrf']]) {
        const [box, v] = mk(`morph-${k}`, { preset: 11, [k]: a }); await wait();
        const S1 = v.navigator.S1, p0 = px(box);
        S1.fz = 0.5; v.update({ [k]: b }); const A = S1.anim; v.navigator.drawDynamic(true); await wait();
        const pm = px(box);
        S1.fz = null; for (let i = 0; i < 50 && (S1.anim || S1.snap); i++) { v.navigator.drawDynamic(true); await wait(); }
        v.navigator.drawDynamic(true); await wait();
        const p1 = px(box);
        const [box2, v2] = mk(`fresh-${k}`, { preset: 11, [k]: b }); await wait(); v2.navigator.drawDynamic(true); await wait();
        const p2 = px(box2);
        const d = (x, y) => { let n = 0; for (let i = 0; i < x.data.length; i += 4) if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) n++; return n / (x.data.length / 4); };
        out[k] = { anim: !!A, warp: !!(A && A.warp), state: S1[k], midFromStart: d(pm, p0), midFromEnd: d(pm, p1), endFromFresh: d(p1, p2) };
        v.destroy(); v2.destroy();
      }
      return out;
    }, { f: canvasPixels.toString() });
    console.log('morphs:', JSON.stringify(morph));
    soft(morph.scale.anim && morph.scale.warp && morph.scale.state === 'penrose', 'a change of scale on the same ride morphs from the old warp');
    soft(morph.chart.anim && morph.chart.state === 'mcrf', 'a change of chart on the same ride morphs');
    for (const k of ['scale', 'chart']) {
      soft(morph[k].midFromStart > 0.005 && morph[k].midFromEnd > 0.005, `${k}: halfway through, the chart is neither the old one nor the new one`);
      soft(morph[k].endFromFresh < 0.01, `${k}: after the morph the view draws what a fresh view does (${(100 * morph[k].endFromFresh).toFixed(3)}% differ)`);
    }

    // destroy removes the view
    const left = await views.evaluate(() => { window.view_sky.destroy(); return document.querySelectorAll('#v-sky .srkit-views').length; });
    check(left === 0, 'destroy removes the view');
    check(errors.length === 0, `no page errors: ${errors.join('; ')}`);
    check(failures.length === 0, `${failures.length} checks failed:\n${failures.join('\n')}`);
    console.log(`SRKit views browser smoke: ${checks} checks passed.`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
