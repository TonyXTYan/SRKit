/* SRKit views: the Relativistic Navigator's panels as components for other pages. AI-generated code.

   SRKitViews.mount(element, params) draws one Navigator panel inside element and returns { update, destroy }.
   Each view runs the Navigator's own page logic (navigator-core.js) on the same WebAssembly engine, in a shadow root of
   its own, with every other panel switched off: a view is drawn by exactly the code that draws the Navigator, so the
   two always agree, and any number of views can share a page.

   params (all optional; update() takes any of them and leaves the rest as they are):
     panel   'sky' (the 360-degree panorama), 'look' (look-around), 'map' (the maps), 'spacetime' (the spacetime
             chart with light cones, worldlines and grids), 'spacetime3d' (the classic 2+1D chart) or 'histories'
             (the ride strip: what you see of home and the destination, day by day aboard). Fixed at mount.
     preset  one of the Navigator's "Things to try", by its place in that list from 0
     dest    a destination by name ('Proxima Centauri', 'Galactic centre', 'Andromeda', ...) or catalogue key
     mode    'transit' (a ride) or 'loop' (a circular orbit); loopR the orbit (0, 1, 2)
     g       drive in g; rt true for a round trip
     frame   the maps' frame: 'origin', 'gal' or 'ship'
     chart, across, scale, grid, target   the spacetime chart's settings ('gal', 'mcrf', 'lc', 'radar'; 'dist',
             'axis', 'plane'; 'lin', 'log', 'mixed', 'penrose'; ...), as in the Navigator's presets
     tau     ship time as a fraction of the ride (or of one lap): 0 at launch, 1 on arrival. Tween it to fly the ride.
             After the first update, a change of chart, across or scale alone morphs from the old chart to the new one, as
             the page's buttons do; any other change of the ride (preset, dest, ...) sets it up at once.
     yaw, pitch (degrees), fov (degrees)   where the look-around view looks
     theme   'dark' (default) or 'light'
     marks   'off': the spacetime chart leaves out its own names of the Penrose diagram's corners and edges, for a page
             that puts its own there (see points() below)

   The object mount returns also has points(): where the spacetime chart's Penrose diagram has its corners and edges
   now, as fractions of the element's width and height from its top left: { iplus, iminus, izero, izeroleft, scriplus,
   scriminus, scripleft, scrimleft } (those drawn; none when the scale is not Penrose). Read it each frame to keep a
   label on a corner while the chart moves or morphs.

   The fonts are the page's own; without them a view uses the system's. This file is built by build_views.py, which
   puts SRKit's engine, the star table, the page's styles and markup and navigator-core.js in front of it. */
(function (root) {
  'use strict';
  const D2R = Math.PI / 180;
  const PANELS = {   // canvas id, the core's panel switch, the canvas's shape (null: any shape)
    sky: { id: 'pano', key: 'pano', aspect: 2 },
    look: { id: 'look', key: 'look', aspect: 1 },
    map: { id: 'map', key: 'chart', aspect: 1 },
    spacetime: { id: 's1c', key: 'st1', aspect: null },
    spacetime3d: { id: 'stc', key: 'st', aspect: 16 / 10 },
    histories: { id: 'strip', key: 'strip', aspect: 1000 / 330 },   // an SVG, not a canvas
  };
  const RIDE = ['preset', 'dest', 'mode', 'loopR', 'g', 'rt', 'frame', 'chart', 'across', 'scale', 'grid', 'target'];
  const LIVE = ['across', 'scale', 'chart'];   // switches that morph on the same ride, in this order
  const STYLE = root.SRKitViewsPage.css, MARKUP = root.SRKitViewsPage.html, STARS = root.SRKitViewsPage.stars;

  // the page's styles, aimed at the shadow root's host instead of the document
  const hostCSS = STYLE
    .replace(/:root:not\(\[data-theme="dark"\]\)/g, ':host(:not([data-theme="dark"]))')
    .replace(/:root\[data-theme="(\w+)"\]/g, ':host([data-theme="$1"])')
    .replace(/:root/g, ':host');
  const viewCSS = `:host { display: block; position: relative; width: 100%; height: 100%; overflow: hidden; }
.srkit-page { display: none; }
.srkit-view { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; container-type: size; background: var(--bg); }
.srkit-view > * { display: block; margin: 0; min-width: 0; max-width: none; border-radius: 0; }`;
  const fitCSS = (P) => P.aspect ? `.srkit-view > * { width: min(100cqw, ${100 * P.aspect}cqh); height: auto; aspect-ratio: ${P.aspect}; }`
    : '.srkit-view > * { width: 100%; height: 100%; aspect-ratio: auto; }';
  const fixCSS = '.srkit-view #strip { min-width: 0; }';   // the page's own rules that would not fit a box

  let fontsAdded = false;
  function addFonts() {   // the page's fonts; a shadow root cannot load fonts itself
    if (fontsAdded || typeof document === 'undefined' || !document.head) return;
    fontsAdded = true;
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&family=Saira+Condensed:wght@500;600;700&display=swap';
    document.head.appendChild(l);
  }

  // the document the core sees: lookups stay inside the view's shadow root; everything else is the real document
  function scopedDocument(shadow, host, page) {
    const own = {
      getElementById: (id) => id === 'stars' ? { textContent: STARS } : shadow.getElementById(id),
      querySelector: (s) => shadow.querySelector(s),
      querySelectorAll: (s) => shadow.querySelectorAll(s),
      documentElement: host,
      body: page,
    };
    return new Proxy(document, {
      get(t, p) { if (Object.prototype.hasOwnProperty.call(own, p)) return own[p]; const v = Reflect.get(t, p); return typeof v === 'function' ? v.bind(t) : v; },
    });
  }

  function mount(element, params = {}) {
    const P = PANELS[params.panel || 'sky'];
    if (!P) throw new Error(`SRKit views: unknown panel "${params.panel}" (one of ${Object.keys(PANELS).join(', ')})`);
    addFonts();
    const host = document.createElement('div'); host.className = 'srkit-views';
    host.style.cssText = 'position:relative;width:100%;height:100%';
    element.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${hostCSS}\n${viewCSS}\n${fitCSS(P)}\n${fixCSS}</style><div class="srkit-page">${MARKUP}</div><div class="srkit-view"></div>`;
    const page = shadow.querySelector('.srkit-page'), view = shadow.querySelector('.srkit-view');
    view.appendChild(shadow.getElementById(P.id));   // the one panel shown; the rest of the page stays hidden
    host.dataset.theme = params.theme || 'dark';
    const panels = { chart: false, card: false, strip: false, st: false, st1: false, pano: false, look: false, plane: false, notes: false, debug: false };
    panels[P.key] = true;
    const stop = new AbortController();
    const nav = root.SRKitNavigatorCore(scopedDocument(shadow, host, page), { persist: false, lazy: false, panels, signal: stop.signal });
    nav.theme(params.theme || 'dark');
    const now = {};
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => nav.drawDynamic(true)) : null;
    if (ro) ro.observe(view);

    let drawn = false;
    function update(p) {
      // a new ride (or the first update) is set up at once; on the same ride, a change of chart, way across or scale morphs
      // as it does on the page, so a tweened step that switches one of them animates
      let ride = false; const live = [];
      for (const k of RIDE) if (k in p && p[k] !== now[k]) { if (drawn && LIVE.includes(k)) live.push(k); else ride = true; }
      Object.assign(now, p);
      if (!ride) for (const k of LIVE.filter((q) => live.includes(q))) {
        if (k === 'across') nav.s1SetAcross(now.across); else if (k === 'scale') nav.s1SetScale(now.scale); else nav.s1SetChart(now.chart);
      }
      if (ride) {
        const base = now.preset != null && now.preset !== '' ? nav.PRESETS[+now.preset] : {};
        if (!base) throw new Error(`SRKit views: no preset ${now.preset}`);
        const s1 = { ...(base.s1 || {}) };
        for (const k of ['chart', 'across', 'scale', 'grid', 'target']) if (now[k] != null) s1[k] = now[k];
        nav.applyPreset({ ...base, ...(now.dest != null ? { dest: now.dest } : {}), ...(now.mode != null ? { mode: now.mode } : {}),
          ...(now.loopR != null ? { loopR: +now.loopR } : {}), ...(now.g != null ? { g: +now.g } : {}),
          ...(now.rt != null ? { rt: now.rt === true || now.rt === 'true' || now.rt === 1 } : {}),
          ...(now.frame != null ? { view: now.frame } : {}), s1, panel: null, tau: now.tau != null ? +now.tau : base.tau });
      }
      if ('theme' in p) { host.dataset.theme = p.theme || 'dark'; nav.theme(p.theme || 'dark'); }
      if ('marks' in p) nav.S1.quiet = p.marks === 'off' || p.marks === false || p.marks === 0;
      if (now.yaw != null || now.pitch != null || now.fov != null) nav.S.autofit = false;   // else the view fits itself to the sky
      if (now.yaw != null) nav.S.yaw = +now.yaw * D2R;
      if (now.pitch != null) nav.S.pitch = +now.pitch * D2R;
      if (now.fov != null) nav.S.fov = +now.fov * D2R;
      if (now.tau != null) { const f = Math.max(0, Math.min(1, +now.tau)); nav.S.tau = f * nav.tauMax(); }
      nav.drawDynamic(true);
      drawn = true;
    }
    update(params);
    return {
      update,
      destroy() { nav.stopPlay(); stop.abort(); if (ro) ro.disconnect(); host.remove(); },
      points() {   // the Penrose diagram's corners and edges, as fractions of the element from its top left
        const cv = shadow.getElementById(P.id), m = nav.S1.marks || {}, out = {};
        if (!cv || !cv.clientWidth) return out;
        const hr = host.getBoundingClientRect(), cr = cv.getBoundingClientRect(), k = cr.width / cv.clientWidth;
        if (!hr.width || !hr.height) return out;
        for (const [n, q] of Object.entries(m)) out[n] = [(cr.left - hr.left + q[0] * k) / hr.width, (cr.top - hr.top + q[1] * k) / hr.height];
        return out;
      },
      navigator: nav,
    };
  }

  root.SRKitViews = Object.freeze({
    version: root.SRKitViewsPage.version,   // SRKit's version: the views are released with the engine
    panels: Object.keys(PANELS),
    mount,
  });
})(typeof window !== 'undefined' ? window : globalThis);
