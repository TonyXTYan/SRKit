#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const url = pathToFileURL(path.resolve(__dirname, '../relativistic-navigator.html')).href;
const glArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
function launch(args = []) {
  return chromium.launch({
    ...(process.env.SRG_CHROMIUM ? { executablePath: process.env.SRG_CHROMIUM } : {}),
    headless: true, args: ['--no-sandbox', ...args],
  });
}
async function pageFor(browser, abortFirst = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const errors = [];
  let loads = 0;
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    // Use the app's full-window mode to test embedded sizes without browser fullscreen chrome.
    Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined, configurable: true });
  });
  await page.route('**/fonts.googleapis.com/**', route => route.abort());
  await page.route('**/three.min.js', route => {
    loads++;
    if (abortFirst && loads === 1) return route.abort();
    if (process.env.SRG_THREE) return route.fulfill({ path: process.env.SRG_THREE, contentType: 'application/javascript' });
    return route.continue();
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__navigatorTest);
  return { page, errors };
}
async function click(page, selector) { await page.locator(selector).dispatchEvent('click'); }
async function focus(page, selector) { await page.locator(selector).focus(); }
function active(page) { return page.evaluate(() => document.activeElement.id); }

async function unavailable() {
  const b = await launch(['--disable-webgl', '--disable-webgl2']);
  try {
    const { page, errors } = await pageFor(b);
    await focus(page, '#open360');
    await page.keyboard.press('Enter');
    await page.getByText('WebGL could not start.', { exact: false }).waitFor({ state: 'visible' });
    assert.equal(await active(page), 'vrexit', 'broken renderer does not leave focus in the page');
    await page.keyboard.press('Tab');
    assert.equal(await active(page), 'vrexit', 'only Exit is actionable during failure');
    await page.keyboard.press('Escape');
    await page.locator('#vr').waitFor({ state: 'hidden' });
    assert.equal(await active(page), 'open360', 'Escape restores focus to the opener');
    assert.deepEqual(errors, [], 'WebGL unavailability is handled without an exception');
    console.log('PASS WebGL unavailable: explanatory fallback, keyboard containment, focus restored');
  } finally { await b.close(); }
}
async function healthy() {
  const b = await launch(glArgs);
  try {
    const { page, errors } = await pageFor(b, true);
    // An offscreen scrub should not meter; the exact latest exposure snapshot catches up on approach.
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const N = window.__navigatorTest;
      N.S.tau = N.curTrip().tau * 0.47;
      N.drawDynamic(true);
    });
    await page.waitForTimeout(100);
    const offscreen = await page.evaluate(() => window.__navigatorTest.skyMeter());
    assert.equal(offscreen.busy, false);
    assert.notEqual(offscreen.current, offscreen.settled);
    await page.locator('#look').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const m = window.__navigatorTest.skyMeter();
      return m.settled === m.current && !m.busy;
    }, null, { timeout: 30000 });
    await page.waitForFunction(() => document.getElementById('look').width === 520);
    const previewWidth = await page.evaluate(() => {
      const N = window.__navigatorTest;
      N.S.tau = N.curTrip().tau * 0.49;
      N.drawDynamic(true);
      return document.getElementById('look').width;
    });
    assert.equal(previewWidth, 320, 'time change first draws a cheaper preview');
    await page.waitForFunction(() => document.getElementById('look').width === 520);
    await click(page, '[data-look="fit"]');
    assert.match(await page.locator('#lookcap').textContent(), /^Fitted:/);
    await click(page, '[data-look="port"]');
    assert.doesNotMatch(await page.locator('#lookcap').textContent(), /^Fitted:/);
    await click(page, '[data-look="fit"]');
    await page.locator('#look').dispatchEvent('wheel', { deltaY: 5 });
    assert.doesNotMatch(await page.locator('#lookcap').textContent(), /^Fitted:/);
    await click(page, '#play');
    await page.waitForFunction(() => document.getElementById('look').width === 320);
    await page.waitForTimeout(215);
    await click(page, '#play');
    await page.waitForFunction(() => !window.__navigatorTest.S.playing && document.getElementById('look').width === 520);
    // Camera sky mode is shared with the overlay.
    await click(page, '#skyview');
    await page.locator('#vrsplat').selectOption('points', { force: true });
    await click(page, '#bgstars');  // controls and restoration do not require diffuse galaxy processing
    await click(page, '#open360');
    await page.getByText('The 3D library could not load.', { exact: false }).waitFor({ state: 'visible' });
    await click(page, '#vrexit');
    await click(page, '#open360');
    await page.locator('#vr[data-ready="true"]').waitFor({ state: 'visible', timeout: 30000 });
    assert.equal(await page.locator('#vrsplat').inputValue(), 'points');
    await page.setViewportSize({ width: 320, height: 240 });
    await click(page, '#vrview');
    assert.equal(await active(page), 'vrsplat');
    const box = await page.locator('#vrsplat').boundingBox();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 240,
      'Galaxy renderer fits the short viewport');
    await page.locator('#vrsplat').selectOption('splats', { force: true });
    await page.keyboard.press('Escape');
    assert.equal(await active(page), 'vrview', 'closing options restores focus to its button');
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => !!document.activeElement.closest('#vr')), 'Tab stays inside 360');
    }
    const injected = await page.evaluate(() => {
      const cv = document.querySelector('#vrstage canvas');
      const gl = cv.getContext('webgl2') || cv.getContext('webgl');
      const loss = gl?.getExtension('WEBGL_lose_context');
      if (!loss) return false;
      window.__restoreSky = () => loss.restoreContext();
      loss.loseContext();
      return true;
    });
    if (injected) {
      await page.getByText('The graphics context was lost.', { exact: false }).waitFor({ state: 'visible' });
      await click(page, '#vrexit');
      await click(page, '#open360');
      await page.getByText('WebGL is still recovering.', { exact: false }).waitFor({ state: 'visible' });
      await page.evaluate(() => window.__restoreSky());
      await page.locator('#vr[data-ready="true"]').waitFor({ state: 'visible', timeout: 30000 });
      assert.equal(await page.locator('#vrsplat').inputValue(), 'splats', 'restore retains the renderer selection');
    } else console.log('SKIP explicit context loss: browser does not expose WEBGL_lose_context');
    await click(page, '#vrmode');
    await page.waitForFunction(() => document.getElementById('vrinfo').textContent.includes('Spacetime in 3D'));
    await click(page, '#vrexit');
    assert.equal(await active(page), 'open360');
    await click(page, '#skyview');
    assert.equal(await page.locator('#vrsplat').inputValue(), 'splats', 'selection persists after leaving 360');
    assert.deepEqual(errors, []);
    console.log('PASS offscreen metering, catch-up, transient preview, sky camera caption, CDN retry, 320×240 picker, focus, renderer persistence, 3D transition' + (injected ? ', WebGL restore' : ''));
  } finally { await b.close(); }
}

(async () => { await unavailable(); await healthy(); })().catch(err => { console.error(err); process.exitCode = 1; });
