/* srkit.js: SRKit for JavaScript. Special relativity from closed forms, computed in WebAssembly.
   This file is the source; tools/build_js.py embeds the compiled module and writes dist/srkit.js.

   One classic script, no imports and no network: it runs in a browser page, a worker, Node (require) and a
   Node vm context. The module is instantiated synchronously from the bytes embedded below, so `SRKit` is ready
   as soon as the script has run. To use a module fetched separately, call SRKit.create(bytes).

   UNITS. Natural units, c = 1: choose a unit of time and measure lengths in the distance light covers in it
   (Julian years and light-years in the game). Velocities are fractions of c; accelerations are rates of change
   of rapidity. SRKit.units holds the exact SI constants.

   SEGMENTS are plain objects, so they can be stored, copied and serialised:
     { kind: 'rest', t0, t1, P }                         at rest at P
     { kind: 'lin',  t0, t1, P0, V }                     constant velocity
     { kind: 'hyp',  t0, t1, P0, n, al, ph0 }            proper acceleration al (signed) along unit n, rapidity ph0 at t0
     { kind: 'circ', t0, t1, C, r, w, e1, e2, a0 }       circle about C in the plane (e1, e2), angle a0 + w (t - t0)
     { kind: 'null', t0, t1, P0, n, P1 }                 a light-like jump from P0 to P1
     { kind: 'steer', t0, t1, P0, U0, thrust, al }       proper acceleration al at any angle: thrust is fixed aboard, U0 = gamma v
     { kind: 'burn', t0, t1, P0, n, ph0, al0, w }        constant thrust as the mass falls; exhaust speed w, starting acceleration al0
   Positions and directions are arrays [x, y, z].

   Code AI-generated (Claude). */
(function (root) {
  'use strict';
  const EMBEDDED = '/*WASM_BASE64*/';
  const META = { version: '/*VERSION*/', sha256: '/*WASM_SHA256*/', bytes: /*WASM_BYTES*/0 };
  const ABI = 5, SEG = 21, HEADER = 24, PIECE = 24;
  const KIND = { rest: 0, lin: 1, hyp: 2, circ: 3, null: 4, steer: 5, burn: 6 };
  const KIND_NAME = ['rest', 'lin', 'hyp', 'circ', 'null', 'steer', 'burn'];
  const PHASE_NAME = ['rest', 'boost', 'coast', 'brake', 'orbit', 'jump'];
  const ZERO = [0, 0, 0];

  // base64 without atob or Buffer (neither exists in a bare vm context)
  function decode(b64) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', lut = new Uint8Array(128);
    for (let i = 0; i < 64; i++) lut[A.charCodeAt(i)] = i;
    let n = b64.length; while (n && b64[n - 1] === '=') n--;
    const out = new Uint8Array(Math.floor(n * 3 / 4));
    let acc = 0, bits = 0, k = 0;
    for (let i = 0; i < n; i++) { acc = (acc << 6) | lut[b64.charCodeAt(i)]; bits += 6; if (bits >= 8) { bits -= 8; out[k++] = (acc >> bits) & 255; } }
    return out;
  }

  function create(bytes) {
    if (typeof WebAssembly === 'undefined') throw new Error('SRKit needs WebAssembly, which this environment does not provide');
    const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports, mem = x.memory;
    if (x.srkit_abi_version() !== ABI) throw new Error('SRKit: the WebAssembly module (ABI ' + x.srkit_abi_version() + ') does not match this loader (ABI ' + ABI + ')');
    let I, O, TX, calls = 0;
    function views() { const b = mem.buffer; I = new Float64Array(b, x.srkit_in(), 64); O = new Float64Array(b, x.srkit_out(), 192); TX = [0, 1, 2, 3].map(s => new Uint8Array(b, x.srkit_text(s), 320)); }
    views();
    // Memory growth detaches all three views (length 0). Check before writing input and before reading
    // output on calls without buffered input. A push, history update or another handle can grow memory.
    const live = () => { if (I.length === 0) views(); };
    const status = (code, what) => { if (code === 2) throw new RangeError('SRKit: invalid input to ' + what); if (code === 3) throw new RangeError('SRKit: the result of ' + what + ' does not fit a double'); return code === 0; };
    const nn = (v) => v !== v ? null : v;   // NaN means "no answer"

    // ---- segments ----
    const mk = {
      rest: (t0, t1, P) => ({ kind: 'rest', t0, t1, P }),
      lin: (t0, t1, P0, V) => ({ kind: 'lin', t0, t1, P0, V, ig: Math.sqrt(Math.max(0, 1 - (V[0] * V[0] + V[1] * V[1] + V[2] * V[2]))) }),
      hyp: (t0, t1, P0, n, al, ph0) => ({ kind: 'hyp', t0, t1, P0, n, al, ph0 }),
      circ: (t0, t1, C, r, w, e1, e2, a0) => ({ kind: 'circ', t0, t1, C, r, w, e1, e2, a0, ig: Math.sqrt(Math.max(0, 1 - r * r * w * w)) }),
      null: (t0, t1, P0, n) => ({ kind: 'null', t0, t1, P0, n, P1: [P0[0] + n[0] * (t1 - t0), P0[1] + n[1] * (t1 - t0), P0[2] + n[2] * (t1 - t0)], ig: 0 }),
      steer: (t0, t1, P0, U0, thrust, al) => ({ kind: 'steer', t0, t1, P0, U0, thrust, al }),
      burn: (t0, t1, P0, n, ph0, al0, w) => ({ kind: 'burn', t0, t1, P0, n, ph0, al0, w }),
    };
    // write segment g into the input buffer at offset o
    function put(g, o) {
      let a, b;
      I[o + 1] = g.t0; I[o + 2] = g.t1;
      switch (g.kind) {
        case 'rest': I[o] = 0; a = g.P; I[o + 3] = a[0]; I[o + 4] = a[1]; I[o + 5] = a[2]; return;
        case 'lin': I[o] = 1; a = g.P0; b = g.V; break;
        case 'hyp': I[o] = 2; a = g.P0; b = g.n; I[o + 9] = g.al; I[o + 10] = g.ph0; break;
        case 'circ': { I[o] = 3; a = g.C; I[o + 3] = a[0]; I[o + 4] = a[1]; I[o + 5] = a[2]; I[o + 6] = g.r; I[o + 7] = g.w;
          a = g.e1; I[o + 8] = a[0]; I[o + 9] = a[1]; I[o + 10] = a[2]; a = g.e2; I[o + 11] = a[0]; I[o + 12] = a[1]; I[o + 13] = a[2]; I[o + 14] = g.a0; return; }
        case 'null': { I[o] = 4; a = g.P0; b = g.n; const p = g.P1; I[o + 9] = p[0]; I[o + 10] = p[1]; I[o + 11] = p[2]; break; }
        case 'steer': { I[o] = 5; a = g.P0; b = g.U0; const p = g.thrust; I[o + 9] = p[0]; I[o + 10] = p[1]; I[o + 11] = p[2]; I[o + 12] = g.al; break; }
        case 'burn': I[o] = 6; a = g.P0; b = g.n; I[o + 9] = g.ph0; I[o + 10] = g.al0; I[o + 11] = g.w; break;
        default: throw new Error('segment kind ' + g.kind);
      }
      I[o + 3] = a[0]; I[o + 4] = a[1]; I[o + 5] = a[2]; I[o + 6] = b[0]; I[o + 7] = b[1]; I[o + 8] = b[2];
    }
    // read a segment from the output buffer at offset o
    function take(o) {
      const k = KIND_NAME[O[o]], t0 = O[o + 1], t1 = O[o + 2], v = (i) => [O[o + i], O[o + i + 1], O[o + i + 2]];
      switch (k) {
        case 'rest': return mk.rest(t0, t1, v(3));
        case 'lin': return mk.lin(t0, t1, v(3), v(6));
        case 'hyp': return mk.hyp(t0, t1, v(3), v(6), O[o + 9], O[o + 10]);
        case 'circ': return mk.circ(t0, t1, v(3), O[o + 6], O[o + 7], v(8), v(11), O[o + 14]);
        case 'null': { const g = mk.null(t0, t1, v(3), v(6)); g.P1 = v(9); return g; }
        case 'steer': return mk.steer(t0, t1, v(3), v(6), v(9), O[o + 12]);
        case 'burn': return mk.burn(t0, t1, v(3), v(6), O[o + 9], O[o + 10], O[o + 11]);
      }
      throw new Error('segment kind code ' + O[o]);
    }
    function segAt(g, t) {
      if (g.kind === 'rest') return { X: g.P, V: ZERO };
      live(); put(g, 0); calls++; x.seg_at(t);
      return { X: [O[0], O[1], O[2]], V: [O[3], O[4], O[5]] };
    }
    function segDTau(g, t) { if (g.kind === 'rest') return t - g.t0; live(); put(g, 0); calls++; return x.seg_dtau(t); }
    function segTOf(g, s) { if (g.kind === 'rest') return g.t0 + s; live(); put(g, 0); calls++; return x.seg_t_of_tau(s); }
    function tauState() { const r = { t: O[0], X: [O[1], O[2], O[3]], V: [O[4], O[5], O[6]], phi: O[7], acc: O[8] }; if (O[9]) r.jump = true; return r; }
    function segAtTau(g, s) {
      if (g.kind === 'rest') return { t: g.t0 + s, X: g.P, V: ZERO, phi: 0, acc: 0 };
      live(); put(g, 0); calls++; x.seg_at_tau(s);
      const r = tauState(); if (g.kind === 'null') { r.X = g.P1; r.V = ZERO; } return r;
    }
    function segVmax(g) { if (g.kind === 'rest') return 0; live(); put(g, 0); calls++; return x.seg_vmax(); }
    function segRecv(g, tE, XE, lo, hi) { live(); put(g, 0); calls++; return nn(x.seg_recv(tE, XE[0], XE[1], XE[2], lo, hi)); }
    function segSend(g, tE, XE, lo, hi) { live(); put(g, 0); calls++; return nn(x.seg_send(tE, XE[0], XE[1], XE[2], lo, hi)); }
    const seg = { mk, at: segAt, dtau: segDTau, tOf: segTOf, atTau: segAtTau, vmax: segVmax, recv: segRecv, send: segSend,
      horizonMargin: (g, tE, XE, past) => { live(); put(g, 0); calls++; return nn(x.seg_horizon_margin(tE, XE[0], XE[1], XE[2], past ? 1 : 0)); },
      properDuration: (g) => { live(); put(g, 0); calls++; return x.seg_proper_duration(); } };

    // ---- worldlines owned by the module ----
    const registry = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry((h) => { x.wl_free(h); }) : null;
    function build(segs, anchored, anchorT, anchorTau) {
      live(); x.wl_begin();
      for (let i = 0; i < segs.length; i++) { const g = segs[i]; put(g, 0); I[20] = g.tau0 || 0; calls++; if (!x.wl_push()) throw new RangeError('SRKit: invalid segment ' + i + ' (' + g.kind + ')'); live(); }
      calls++; const h = x.wl_finish(anchored ? 0 : 1, anchorT, anchorTau); live();
      if (!h) throw new RangeError('SRKit: a worldline needs at least one segment, in order of t0');
      return h;
    }
    class Worldline {
      /* Worldline.from(segs, anchorT = segs[0].t0, anchorTau = 0): proper time is anchorTau at anchorT.
         Call free() when done, or let the garbage collector release it. */
      constructor(h, n) { this.h = h; this.length = n; if (registry) registry.register(this, h, this); }
      static from(segs, anchorT, anchorTau = 0) { return new Worldline(build(segs, false, anchorT == null ? segs[0].t0 : anchorT, anchorTau), segs.length); }
      static fromAnchored(segs) { return new Worldline(build(segs, true, 0, 0), segs.length); }
      free() { if (this.h) { x.wl_free(this.h); if (registry) registry.unregister(this); this.h = 0; } }
      /* push(g): append a segment that starts no earlier than the last; proper time carries on from the chain */
      push(g) { live(); put(g, 0); calls++; const n = x.wl_append(this.h); if (!n) throw new RangeError('SRKit: Worldline.push refused a segment (' + g.kind + ')'); this.length = n; return this; }
      /* prune(t): drop the segments that end before t, keeping at least one; returns how many went */
      prune(t) { calls++; const k = x.wl_prune(this.h, t); this.length -= k; return k; }
      at(t) { calls++; x.wl_at(this.h, t); live(); return { X: [O[0], O[1], O[2]], V: [O[3], O[4], O[5]], tau: O[6] }; }
      tau(t) { calls++; return x.wl_tau(this.h, t); }
      tOfTau(s) { calls++; return x.wl_t_of_tau(this.h, s); }
      atTau(s) { calls++; x.wl_at_tau(this.h, s); live(); return tauState(); }
      find(t) { calls++; return x.wl_find(this.h, t); }
      recv(tE, XE) { calls++; return x.wl_recv(this.h, tE, XE[0], XE[1], XE[2]); }
      send(tE, XE) { calls++; return x.wl_send(this.h, tE, XE[0], XE[1], XE[2]); }
      vmax() { calls++; return x.wl_vmax(this.h); }
      continuous(positionTol = 1e-9, velocityTol = 1e-9) { calls++; return x.wl_check(this.h, positionTol, velocityTol) === 0; }
      radar(tE, XE) { calls++; x.wl_radar(this.h, tE, XE[0], XE[1], XE[2]); live(); return { tauSend: O[0], tauRecv: O[1] }; }
      segment(i) { calls++; if (x.wl_segment(this.h, i)) return null; live(); const g = take(0); g.tau0 = O[20]; return g; }
      /* atBatch(ts): one call for many times. Returns a Float64Array of 7 numbers per time: x, y, z, vx, vy, vz, tau. */
      atBatch(ts) {
        const n = ts.length, p = x.srkit_batch(7 * n); live();
        const B = new Float64Array(mem.buffer, p, 7 * n); B.set(ts); calls++;
        if (x.wl_at_batch(this.h, n)) throw new RangeError('SRKit: batch failed'); return B.slice();
      }
      /* coneBatch(events, send): events is a flat array of t, x, y, z. Returns the times on this worldline:
         when each event's light arrives (send false), or whose light reaches each event (send true). */
      coneBatch(events, send = false) {
        const n = events.length >> 2, p = x.srkit_batch(4 * n); live();
        const B = new Float64Array(mem.buffer, p, 4 * n); B.set(events); calls++;
        if (x.wl_cone_batch(this.h, n, send ? 1 : 0)) throw new RangeError('SRKit: batch failed');
        const out = new Float64Array(n); for (let i = 0; i < n; i++) out[i] = B[4 * i]; return out;
      }
    }

    // ---- worldlines as plain objects { segs, t0s, tau0s }: the module holds a copy and answers from it ----
    // make() registers the copy; a worldline built by hand (just { segs }) is answered segment by segment instead.
    const handles = new WeakMap();
    const wlOpt = { handles: !!registry };
    function lastLE(arr, v) { let lo = 0, hi = arr.length - 1; if (v < arr[0]) return 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= v) lo = m; else hi = m - 1; } return lo; }
    function handleOf(W) {
      if (!wlOpt.handles) return 0;
      const e = handles.get(W); if (!e) return 0;
      const S = W.segs; return S.length === e.n && S[e.n - 1] === e.last ? e.h : 0;   // rebuilt or extended since: fall back
    }
    function wlMake(segs, anchorT, anchorTau = 0) {
      if (!segs.length) throw new Error('empty worldline');
      if (anchorT == null) anchorT = segs[0].t0;
      const W = { segs, t0s: segs.map(g => g.t0) };
      const h = build(segs, false, anchorT, anchorTau);
      for (let i = 0; i < segs.length; i++) { calls++; x.wl_segment(h, i); segs[i].tau0 = O[20]; }
      W.tau0s = segs.map(g => g.tau0);
      calls++; W.vmax = x.wl_vmax(h);
      W.hasNull = segs.some(g => g.kind === 'null');
      if (wlOpt.handles) { handles.set(W, { h, n: segs.length, last: segs[segs.length - 1] }); registry.register(W, h); } else x.wl_free(h);
      return W;
    }
    const wlFind = (W, t) => lastLE(W.t0s || W.segs.map(g => g.t0), t);
    const wlFindTau = (W, s) => lastLE(W.tau0s, s);
    function wlAt(W, t) {
      const S = W.segs; if (S.length === 1 && S[0].kind === 'rest') return { X: S[0].P, V: ZERO };
      const h = handleOf(W); if (!h) return segAt(S[wlFind(W, t)], t);
      calls++; x.wl_at(h, t); live(); return { X: [O[0], O[1], O[2]], V: [O[3], O[4], O[5]] };
    }
    function wlTau(W, t) { const h = handleOf(W); if (h) { calls++; return x.wl_tau(h, t); } const g = W.segs[wlFind(W, t)]; return g.tau0 + segDTau(g, t); }
    function wlAtTau(W, s) {
      const h = handleOf(W); if (!h) { const g = W.segs[wlFindTau(W, s)]; return segAtTau(g, s - g.tau0); }
      calls++; x.wl_at_tau(h, s); live(); const r = tauState(); if (r.jump) r.V = ZERO; return r;
    }
    const hasNullSeg = (W) => W.hasNull !== undefined ? W.hasNull : W.segs.some(g => g.kind === 'null');
    function wlRecv(W, tE, XE) {
      const h = handleOf(W); if (h) { calls++; return x.wl_recv(h, tE, XE[0], XE[1], XE[2]); }
      const S = W.segs, n = S.length, strict = hasNullSeg(W);
      const f = (i) => { const p = segAt(S[i], S[i].t0).X; return S[i].t0 - tE - Math.hypot(p[0] - XE[0], p[1] - XE[1], p[2] - XE[2]); };
      let a = Math.max(0, wlFind(W, tE)), b = n - 1;
      while (a < b) { const m = (a + b + 1) >> 1; if (strict ? f(m) < 0 : f(m) <= 0) a = m; else b = m - 1; }
      for (let i = a; i < n; i++) { const g = S[i], r = segRecv(g, tE, XE, i === 0 ? -Infinity : g.t0, i + 1 < n ? S[i + 1].t0 : Infinity); if (r != null) return r; }
      return Infinity;
    }
    function wlSend(W, tE, XE) {
      const h = handleOf(W); if (h) { calls++; return x.wl_send(h, tE, XE[0], XE[1], XE[2]); }
      const S = W.segs, n = S.length;
      const f = (i) => { const p = segAt(S[i], S[i].t0).X; return S[i].t0 + Math.hypot(XE[0] - p[0], XE[1] - p[1], XE[2] - p[2]) - tE; };
      let a = 0, b = wlFind(W, tE);
      while (a < b) { const m = (a + b + 1) >> 1; if (f(m) <= 0) a = m; else b = m - 1; }
      for (let i = a; i >= 0; i--) { const g = S[i], r = segSend(g, tE, XE, i === 0 ? -Infinity : g.t0, i + 1 < n ? S[i + 1].t0 : Infinity); if (r != null) return r; }
      return -Infinity;
    }
    const wl = { make: wlMake, find: wlFind, findTau: wlFindTau, at: wlAt, tau: wlTau, atTau: wlAtTau, recv: wlRecv, send: wlSend, options: wlOpt, live: () => x.wl_live() };

    // ---- itineraries ----
    const put3 = (o, v) => { I[o] = v[0]; I[o + 1] = v[1]; I[o + 2] = v[2]; };
    function takePiece(o) { const g = take(o + 3); g.tau0 = O[o + 1]; return { g, dtau: O[o + 2], phase: PHASE_NAME[O[o]] }; }
    const takeEnd = () => ({ t: O[1], tau: O[2], X: [O[3], O[4], O[5]], V: [O[6], O[7], O[8]], phi: O[9], acc: O[10] });
    function takePieces() { const n = O[0], ps = []; for (let k = 0; k < n; k++) ps.push(takePiece(HEADER + k * PIECE)); return ps; }
    function onePiece(kind, start, p1, p2, p3, p4) { calls++; x.plan_piece(kind, start.t, start.tau, p1, p2, p3, p4); return takePiece(HEADER); }
    const PHASE = { boost: 1, coast: 2, brake: 3 };
    const plan = {
      /* a start is { t, tau, X }; a piece is { g (a segment with tau0), dtau, phase } */
      rest: (start, dtau) => { live(); put3(0, start.X); return onePiece(0, start, dtau, 0, 0, 0); },
      hypPiece: (start, n, al, ph0, ph1, phase) => { live(); put3(0, start.X); put3(3, n); const p = onePiece(1, start, al, ph0, ph1, PHASE[phase] || 2); p.phase = phase; return p; },
      linPiece: (start, V, dtau) => { live(); put3(0, start.X); put3(3, V); return onePiece(2, start, dtau, 0, 0, 0); },
      nullPiece: (start, X1) => { live(); put3(0, start.X); put3(3, X1); return onePiece(3, start, 0, 0, 0, 0); },
      circPiece: (start, orb, dtau) => { live(); put3(0, start.X); put3(3, orb.C); put3(6, orb.e1); put3(9, orb.e2); return onePiece(4, start, orb.r, orb.w, orb.a0, dtau); },
      pieceEnd: (p) => { const e = segAtTau(p.g, p.dtau); e.tau = p.g.tau0 + p.dtau; return e; },
      /* line(start, X1, a, phCap, ph0, ph1, aBrake, nDefault) -> { pieces, end, n, dphi, L, phPeak, coastL } | null */
      line(start, X1, a, phCap = Infinity, ph0 = 0, ph1 = 0, aBrake = a, nDefault = null) {
        live(); put3(0, start.X); put3(3, X1); if (nDefault) put3(6, nDefault); calls++;
        if (!status(x.plan_line(start.t, start.tau, a, phCap, ph0, ph1, aBrake, nDefault ? 1 : 0), 'plan.line')) return null;
        return { pieces: takePieces(), end: takeEnd(), n: [O[11], O[12], O[13]], dphi: O[14], L: O[15], phPeak: O[16], coastL: O[17] };
      },
      brake(start, n, ph0, a) { live(); put3(0, start.X); put3(3, n); calls++; x.plan_brake(start.t, start.tau, ph0, a); return { pieces: takePieces(), end: takeEnd(), dphi: O[14] }; },
      orbitExit(start, V, a) { live(); put3(0, start.X); put3(3, V); calls++; x.plan_orbit_exit(start.t, start.tau, a); return { pieces: takePieces(), end: takeEnd(), dphi: O[14] }; },
      planeThrough(C, X, e1Default) { live(); put3(0, C); put3(3, X); if (e1Default) put3(6, e1Default); calls++; x.plan_plane_through(e1Default ? 1 : 0); return { e1: [O[0], O[1], O[2]], e2: [O[3], O[4], O[5]], nrm: [O[6], O[7], O[8]] }; },
      /* orbitEntry(start, C, r, beta, a, phCap, { e1, a0, aTangent }) -> { pieces, end, orb: { C, r, w, e1, e2, a0, beta }, dphi, fromInside } | null */
      orbitEntry(start, C, r, beta, a, phCap = Infinity, opts = {}) {
        live(); put3(0, start.X); put3(3, C); if (opts.e1) put3(6, opts.e1); calls++;
        const flags = (opts.e1 ? 1 : 0) | (opts.a0 != null ? 2 : 0) | (opts.aTangent ? 4 : 0);
        if (!status(x.plan_orbit_entry(start.t, start.tau, r, beta, a, phCap, opts.a0 || 0, opts.aTangent || 0, flags), 'plan.orbitEntry')) return null;
        return { pieces: takePieces(), end: takeEnd(), dphi: O[11], orb: { C: C.slice(), r: O[20], w: O[19], e1: [O[12], O[13], O[14]], e2: [O[15], O[16], O[17]], a0: O[18], beta: O[21] }, fromInside: !!O[22] };
      },
    };

    // ---- rides in null coordinates ----
    const tripKeys = new WeakMap();
    const keyOf = (p) => { const k = tripKeys.get(p); if (!k) throw new TypeError('SRKit: expected a ride made by SRKit.trip.plan'); return k; };
    const tripState = () => ({ tau: O[0], u: O[1], v: O[2], t: O[3], x: O[4], phi: O[5], dir: O[6], gamma: O[7], Dh: O[8], Dd: O[9] });
    const trip = {
      /* plan(d, a, cap = Infinity, stops = 0, rt = false): a ride of rest-to-rest legs at proper acceleration a */
      plan(d, a, cap = Infinity, stops = 0, rt = false) {
        const k = [d, a, cap, stops, rt ? 1 : 0]; calls++;
        status(x.trip_plan(k[0], k[1], k[2], k[3], k[4]), 'trip.plan'); live();
        const p = { d: O[0], a: O[1], n: O[2], nOut: O[3], rt: !!O[4], legTau: O[5], tau: O[6], du: O[7], dv: O[8], uEnd: O[9], vEnd: O[10], tEnd: O[11], tOut: O[12], xEnd: O[13],
          lag: O[14], gPeak: O[15], phc: O[16], leg: { a: O[17], phc: O[18], ta: O[19], tc: O[20] } };
        tripKeys.set(p, k); return p;
      },
      at(p, tau) { const k = keyOf(p); calls++; x.trip_state(k[0], k[1], k[2], k[3], k[4], tau, 0); live(); return tripState(); },
      atClamped(p, tau) { const k = keyOf(p); calls++; x.trip_state(k[0], k[1], k[2], k[3], k[4], tau, 1); live(); return tripState(); },
      tauU(p, u) { const k = keyOf(p); calls++; return x.trip_tau_of(k[0], k[1], k[2], k[3], k[4], u, 0); },
      tauV(p, v) { const k = keyOf(p); calls++; return x.trip_tau_of(k[0], k[1], k[2], k[3], k[4], v, 1); },
      /* cone(p, t, along, across, send): the ship's proper time when it meets a light cone of the event */
      cone(p, t, along, across, send = false) { const k = keyOf(p); calls++; return x.trip_light_cone(k[0], k[1], k[2], k[3], k[4], t, along, across, send ? 1 : 0); },
      flipBurn(d, a) { calls++; status(x.flip_burn(d, a), 'trip.flipBurn'); live(); return { d, a, t: O[0], tau: O[1], phiPeak: O[2], gammaPeak: O[3], lag: O[4] }; },
      /* reach(phi, a, budget, heading) -> [along, across] | null */
      reach(phi, a, budget, heading) { calls++; if (!status(x.reach_point(phi, a, budget, heading), 'trip.reach')) return null; live(); return [O[0], O[1]]; },
    };

    // ---- orbits, optics, rockets ----
    const takeOrbit = () => ({ r: O[0], beta: O[1], gamma: O[2], phi: O[3], omega: O[4], period: O[5], lapTau: O[6], acc: O[7], sagnac: O[8], thomas: O[9] });
    const orbit = {
      ofSpeed(r, beta) { calls++; x.orbit_from_speed(r, beta); live(); return takeOrbit(); },
      ofAcceleration(r, acc) { calls++; status(x.orbit_from_acceleration(r, acc), 'orbit.ofAcceleration'); live(); return takeOrbit(); },
      /* at(r, acc, a0, tau): on a circle about the origin in the xy plane */
      at(r, acc, a0, tau) { calls++; x.orbit_state(r, acc, a0, tau); live(); return { t: O[0], X: [O[1], O[2], O[3]], V: [O[4], O[5], O[6]], heading: [O[7], O[8], O[9]], al: O[10] }; },
      cone(r, acc, a0, t, X, send = false) { calls++; return x.orbit_light_cone(r, acc, a0, t, X[0], X[1], X[2], send ? 1 : 0); },
    };
    const optics = {
      /* observe(phi, a, br, bu, aberration): direction towards the source in the observer's forward, right, up axes */
      observe(phi, a, br, bu, aberration = true) { calls++; status(x.observe(phi, a, br, bu, aberration ? 1 : 0), 'optics.observe'); live(); return { D: O[0], th: O[1], thp: O[2], f: O[3], r: O[4], u: O[5] }; },
      /* aberrate(w, n): an observer of rapidity vector w sees a source in rest-frame direction n along the returned n, Doppler factor D */
      aberrate(w, n) { live(); put3(0, w); put3(3, n); calls++; status(x.aberrate(0), 'optics.aberrate'); return { n: [O[0], O[1], O[2]], D: O[3] }; },
      /* deaberrate(w, seen): the rest-frame direction of the ray seen along `seen`, and the Doppler factor it arrives with */
      deaberrate(w, seen) { live(); put3(0, w); put3(3, seen); calls++; status(x.aberrate(1), 'optics.deaberrate'); return { n: [O[0], O[1], O[2]], D: O[3] }; },
      /* aberrateMany(w, dirs, inverse = false): aberrate (or deaberrate) a flat array of directions (x, y, z each) for one observer.
         Returns a Float64Array of 4 numbers per direction: n x, y, z and D (NaN for a zero or non-finite direction) */
      aberrateMany(w, dirs, inverse = false) {
        const n = (dirs.length / 3) | 0, p = x.srkit_batch(4 * n); live(); put3(0, w);
        const B = new Float64Array(mem.buffer, p, 4 * n); B.set(dirs.subarray ? dirs.subarray(0, 3 * n) : dirs.slice(0, 3 * n)); calls++;
        status(x.aberrate_batch(n, inverse ? 1 : 0), 'optics.aberrateMany'); return B.slice(0, 4 * n);
      },
      /* searchlight(D): frequency D, specific intensity D^3, surface brightness D^4, point flux D^2, solid angle D^-2 */
      searchlight(D) { const D2 = D * D; return { frequency: D, specificIntensity: D2 * D, surfaceBrightness: D2 * D2, pointFlux: D2, solidAngle: 1 / D2 }; },
      /* emissionDistance(lightAge, D): how far back, and how far away, the observer's own frame puts the emission */
      emissionDistance: (lightAge, D) => lightAge * D,
      playback(V, n, VB) { live(); put3(0, V); put3(3, n); put3(6, VB); calls++; return x.playback(); },
      basis(V) { live(); put3(0, V); calls++; x.basis(); return { f: [O[0], O[1], O[2]], u: [O[3], O[4], O[5]], r: [O[6], O[7], O[8]] }; },
      boost(w, dt, dX) { calls++; x.boost(w[0], w[1], w[2] || 0, dt, dX[0], dX[1], dX[2] || 0); live(); return { t: O[3], X: [O[0], O[1], O[2]] }; },
      compose(v, u) { calls++; status(x.compose_velocities(v[0], v[1], v[2], u[0], u[1], u[2]), 'optics.compose'); live(); return [O[0], O[1], O[2]]; },
      resolution: (aperture, wavelength, distance) => { calls++; return x.rayleigh_resolution(aperture, wavelength, distance); },
      friis: (power, dT, dR, wavelength, distance) => { calls++; return x.friis_received_power(power, dT, dR, wavelength, distance); },
      bitRate: (powerW, wavelengthM, bitsPerPhoton = 1) => { calls++; return x.photon_bit_rate(powerW, wavelengthM, bitsPerPhoton); },
      luminosity: (radiusM, temperatureK) => { calls++; return x.black_body_luminosity(radiusM, temperatureK); },
    };
    const rocket = {
      massRatio: (dphi, w = 1) => { calls++; return x.rocket_mass_ratio(dphi, w); },
      phiOf: (MR, w = 1) => { calls++; return x.rocket_rapidity(MR, w); },
      /* energy(dphi, w, efficiency): propellant energy per unit of dry rest energy; times m c^2 for joules */
      energy: (dphi, w = 1, efficiency = 1) => { calls++; return x.rocket_energy(dphi, w, efficiency); },
      sailPhi: (energyPerRestEnergy) => { calls++; return x.sail_rapidity(energyPerRestEnergy); },
    };
    const kepler = (M, e) => { calls++; return x.kepler_eccentric_anomaly(M, e); };

    // ---- exact time: whole ticks as decimal strings or BigInt. A clock is a width (384, 512, 768 or 1024 bits), a
    //      tick (ticksPerSecond) and a grid (gridPerMetre); the default is 384 bits, milliseconds and metres. ----
    const WIDTHS = [384, 512, 768, 1024];
    function exact(width, tps = 1000, gpm = 1, cms = 299792458) {
      const setC = () => { if (x.srkit_clock_set_c(cms)) throw new RangeError('SRKit: time.clock takes cMetresPerSecond a whole number from 1 to 299792458'); };
      const putText = (slot, v) => { const s = String(v); if (s.length > 320) throw new RangeError('SRKit: number too long'); live(); for (let i = 0; i < s.length; i++) TX[slot][i] = s.charCodeAt(i); return s.length; };
      const takeText = (len, what) => { if (len < 0) throw new RangeError('SRKit: ' + what + (len === -3 ? ' is out of range' : ' has invalid input')); live(); let s = ''; for (let i = 0; i < len; i++) s += String.fromCharCode(TX[2][i]); return s; };
      const like = (ref, s) => typeof ref === 'bigint' ? BigInt(s) : s;
      /* a displacement is three numbers of metres (rounded to the grid) or three BigInts or decimal strings of grid steps (exact) */
      const disp = (dX, what) => {
        const kinds = [dX[0], dX[1], dX[2]].map(v => typeof v === 'number' ? 0 : 1);
        if (kinds[0] !== kinds[1] || kinds[0] !== kinds[2]) throw new TypeError('SRKit: ' + what + ' takes a displacement of three numbers (metres) or three BigInts (grid steps), not a mixture');
        return kinds[0] === 0 ? [0, dX[0], dX[1], dX[2]] : [putText(3, dX[0] + ',' + dX[1] + ',' + dX[2]), 0, 0, 0];
      };
      const text = (op, what, la = 0, lb = 0, d = [0, 0, 0, 0]) => { calls++; setC(); return takeText(x.srkit_clock_text(op, width, tps, gpm, la, lb, d[0], d[1], d[2], d[3]), what); };
      const num = (op, la = 0, lb = 0, d = [0, 0, 0, 0]) => { calls++; setC(); return x.srkit_clock_num(op, width, tps, gpm, la, lb, d[0], d[1], d[2], d[3]); };
      const steps = num(5);
      if (!WIDTHS.includes(width) || steps !== steps) throw new RangeError('SRKit: time.clock takes bits of 384, 512, 768 or 1024, ticksPerSecond a whole number from 1 to 1e12 and gridPerMetre a whole number from 1 to 1e6');
      return {
        bits: width, ticksPerSecond: tps, gridPerMetre: gpm, cMetresPerSecond: cms,
        /* grid steps light covers in one tick: keep it in the hundreds or more, or rounding a position to the grid moves an arrival by whole ticks */
        lightStepsPerTick: steps,
        /* log10 of the longest time the clock holds, in years; and that time in ticks */
        reachLog10Years: num(4), max: text(5, 'time.max'),
        /* add(t, d): time plus signed duration, both in ticks */
        add: (t, d) => like(t, text(0, 'time.add', putText(0, t), putText(1, d))),
        /* diff(a, b): a - b as a signed duration in ticks */
        diff: (a, b) => like(a, text(1, 'time.diff', putText(0, a), putText(1, b))),
        cmp: (a, b) => { const r = num(0, putText(0, a), putText(1, b)); if (r !== r) throw new RangeError('SRKit: time.cmp has invalid input'); return r; },
        /* mod(t, period): the exact phase of t in a period of whole ticks; a number, or a BigInt if the period is one. null if invalid */
        mod: (t, period) => {
          const big = typeof period === 'bigint';
          if (big ? period < 1n : !(Number.isSafeInteger(period) && period >= 1)) return null;
          calls++; setC(); const len = x.srkit_clock_text(2, width, tps, gpm, putText(0, t), putText(1, period), 0, 0, 0, 0);
          if (len < 0) return null;
          const r = takeText(len, 'time.mod'); return big ? BigInt(r) : Number(r);
        },
        /* seconds(a, b): a - b in seconds, subtracted exactly first; null beyond 2^53 ticks */
        seconds: (a, b) => nn(num(1, putText(0, a), putText(1, b))),
        /* lightTicks(dX): light-travel time over dX, rounded up to whole ticks */
        lightTicks: (dX) => text(3, 'time.lightTicks', 0, 0, disp(dX, 'time.lightTicks')),
        firstArrival: (emission, dX) => like(emission, text(4, 'time.firstArrival', putText(0, emission), 0, disp(dX, 'time.firstArrival'))),
        /* arrived(emission, now, dX): has the signal crossed dX by tick now? exact */
        arrived: (emission, now, dX) => { const r = num(2, putText(0, emission), putText(1, now), disp(dX, 'time.arrived')); if (r !== r) throw new RangeError('SRKit: time.arrived has invalid input'); return r === 1; },
        /* classify(dt, dX): 'timelike' | 'null' | 'spacelike', exact */
        classify: (dt, dX) => { const r = num(3, putText(0, dt), 0, disp(dX, 'time.classify')); if (r !== r) throw new RangeError('SRKit: time.classify has invalid input'); return r === 1 ? 'timelike' : r === 0 ? 'null' : 'spacelike'; },
      };
    }
    /* time.clock({ bits, ticksPerSecond, gridPerMetre, cMetresPerSecond }): any width with any tick and grid, and
       optionally a slower speed of light (whole metres per second) for a slow-c world */
    const clock = ({ bits = 384, ticksPerSecond = 1000, gridPerMetre = 1, cMetresPerSecond = 299792458 } = {}) => Object.freeze(exact(bits, ticksPerSecond, gridPerMetre, cMetresPerSecond));
    const U = (i) => x.unit_constant(i);
    const units = Object.freeze({ C: U(0), YEAR: U(1), LY: U(2), AU: U(3), PC: U(4), G0: U(5), H: U(6), HBAR: U(7), KB: U(8), G: U(9), SIGMA: U(10), L_SUN: U(11), R_SUN: U(12), GM_SUN: U(13),
      G_PER_YEAR: U(14), AU_LY: U(15), PC_LY: U(16) });

    // ---- cosmology (srkit-flrw): flat matter-plus-Lambda universe seen from inside ----
    // Times in years since the Big Bang, lengths in light-years; comoving lengths are proper lengths today.
    // SRKit.flrw is the Planck 2018 universe; SRKit.flrw.cosmology(h0PerYear, omegaM) makes another.
    function cosmology(h0PerYear = x.flrw_planck_2018(0), omegaM = x.flrw_planck_2018(1)) {
      const f = (code, a = 0, b = 0, c = 0) => { calls++; return x.flrw(code, h0PerYear, omegaM, a, b, c); };
      return {
        h0: h0PerYear, omegaM,
        age: () => f(0), scaleFactor: (t) => f(1, t), timeAtScaleFactor: (a) => f(2, a), hubble: (t) => f(3, t),
        conformalTime: (t) => f(4, t), conformalTimeLimit: () => f(5),
        eventHorizon: (t) => f(6, t), eventHorizonProper: (t) => f(7, t), particleHorizon: (t) => f(8, t), particleHorizonProper: (t) => f(9, t),
        /* how far (comoving) light sent at t can ever get; and the last time to signal a target, or to signal it and hear back: null if already too late */
        reach: (t) => f(10, t), lastContactTime: (chi) => nn(f(11, chi)), lastReplyTime: (chi) => nn(f(12, chi)),
        /* light cones in an expanding universe: null if the light never arrives */
        lightArrivalTime: (tEmitted, chi) => nn(f(13, tEmitted, chi)), lightEmissionTime: (tReceived, chi) => nn(f(14, tReceived, chi)),
        comovingDistance: (tFrom, tTo) => f(15, tFrom, tTo), lookbackTime: (z) => f(16, z), timeAtRedshift: (z) => f(17, z), redshiftBetween: (tEmitted, tReceived) => f(18, tEmitted, tReceived),
        /* Hubble drag: a coasting body's gamma beta falls as 1 / a; a rocket's gamma saturates where thrust balances drag */
        coastingProperVelocity: (u, tFrom, tTo) => f(19, u, tFrom, tTo), dragLimitedGamma: (alpha) => f(20, alpha),
        hLambda: () => f(21), deSitterHorizon: () => f(22), deSitterTemperature: () => f(23),
        cmbTemperature: (t, tCmb0 = 2.7255) => f(24, t, tCmb0), cmbCrossoverTime: (tCmb0 = 2.7255) => f(25, tCmb0),
        reachMass: (t) => f(26, t), reachableShare: (t) => f(27, t),
      };
    }
    const flrw = Object.freeze(Object.assign(cosmology(), { cosmology, fromKmSMpc: (h0KmSMpc, omegaM) => cosmology(h0KmSMpc * 1e3 / (1e6 * units.PC) * units.YEAR, omegaM) }));

    // ---- gravity (srkit-gr): closed-form scalars. SI: kg, m, s, K, W; a spin is a*, negative for a retrograde orbit ----
    const G = (code, a = 0, b = 0, c = 0, d = 0) => { calls++; return x.gr(code, a, b, c, d); };
    const gr = Object.freeze({
      /* Kerr, by spin alone: the innermost stable circular orbit in units of GM/c^2, a clock's rate on it, what accretion releases */
      kerrIscoRadius: (spin) => G(0, spin), kerrIscoDtDtau: (spin) => G(1, spin), accretionEfficiency: (spin) => G(2, spin),
      kerrHorizonRadius: (spin) => G(12, spin), extractableEnergyFraction: (spin) => G(17, spin),
      zamoDtauDt: (massKg, spin, r, polarAngle = Math.PI / 2) => G(13, massKg, spin, r, polarAngle),
      schwarzschildRadius: (massKg) => G(6, massKg), staticDtauDt: (massKg, r) => G(7, massKg, r), circularOrbitDtDtau: (massKg, r) => G(8, massKg, r),
      redshift: (massKg, rEmitter, rObserver) => G(11, massKg, rEmitter, rObserver),
      shapiroDelay: (massKg, rEmitter, rReceiver, impactParameter) => G(9, massKg, rEmitter, rReceiver, impactParameter),
      deflectionAngle: (massKg, impactParameter) => G(10, massKg, impactParameter),
      /* Hawking radiation. The lifetime depends on what is emitted: 'photons' (a black body over the horizon area, the oracle's model) or 'page' (Page 1976, photons and gravitons) */
      hawkingTemperature: (massKg) => G(3, massKg), hawkingPower: (massKg) => G(5, massKg), hawkingEntropy: (massKg) => G(15, massKg),
      hawkingLifetime: (massKg, model = 'photons') => G(model === 'page' ? 14 : 4, massKg), hawkingMassForLifetime: (seconds) => G(16, seconds),
    });

    // ---- Lorentz transformations and rigid bodies (first-person views) ----
    // An attitude is { w: rapidity vector in world axes, q: [w, x, y, z] quaternion from body to world axes after the boost }.
    const putAtt = (a) => { put3(0, a.w); I[3] = a.q[0]; I[4] = a.q[1]; I[5] = a.q[2]; I[6] = a.q[3]; };
    const takeAtt = () => ({ w: [O[0], O[1], O[2]], q: [O[3], O[4], O[5], O[6]] });
    const lorentz = Object.freeze({
      /* wigner(w1, w2): B(w1) B(w2) = B(w) R; returns { w, r } with r the Wigner rotation vector */
      wigner(w1, w2) { live(); put3(0, w1); put3(3, w2); calls++; status(x.lorentz_wigner(), 'lorentz.wigner'); return { w: [O[0], O[1], O[2]], r: [O[3], O[4], O[5]] }; },
      rest: () => ({ w: [0, 0, 0], q: [1, 0, 0, 0] }),
      /* thrust(att, d): change velocity by rapidity vector d given in body axes (a tau held along n gives d = a tau n), exactly */
      thrust(att, d) { live(); putAtt(att); put3(7, d); calls++; status(x.attitude_change(0), 'lorentz.thrust'); return takeAtt(); },
      /* turn(att, r): rotate the body by rotation vector r given in body axes */
      turn(att, r) { live(); putAtt(att); put3(7, r); calls++; status(x.attitude_change(1), 'lorentz.turn'); return takeAtt(); },
      /* toWorld(att, t, X): a four-vector in body axes, in world axes */
      toWorld(att, t, X) { live(); putAtt(att); I[7] = t; put3(8, X); calls++; x.attitude_to_world(); return { t: O[0], X: [O[1], O[2], O[3]] }; },
    });
    // A body is { kind: 'inertial', t0, X0, w, q } or { kind: 'born', pivot: { t, X }, n, alpha, qa, qb, q }; q (body to rest-frame axes) defaults to no rotation.
    const putBody = (b) => {
      const q = b.q || [1, 0, 0, 0];
      I[0] = b.kind === 'born' ? 1 : 0; I[1] = q[0]; I[2] = q[1]; I[3] = q[2]; I[4] = q[3];
      if (b.kind === 'born') { I[5] = b.pivot.t; put3(6, b.pivot.X); put3(9, b.n); I[12] = b.alpha; I[13] = b.qa; I[14] = b.qb; }
      else { I[5] = b.t0; put3(6, b.X0); put3(9, b.w); }
    };
    const body = Object.freeze({
      /* bornFromRest(t0, X0, n, alpha, phiEnd = Infinity, q): at rest until t0, then Born-rigid acceleration of the origin at alpha along n until rapidity phiEnd */
      bornFromRest: (t0, X0, n, alpha, phiEnd = Infinity, q = [1, 0, 0, 0]) => {
        const l = Math.hypot(n[0], n[1], n[2]); const u = [n[0] / l, n[1] / l, n[2] / l];
        return { kind: 'born', pivot: { t: t0, X: [X0[0] - u[0] / alpha, X0[1] - u[1] / alpha, X0[2] - u[2] / alpha] }, n: u, alpha, qa: 0, qb: phiEnd, q };
      },
      /* pointAt(b, xi, t): where the point with body offset xi is at world time t: { X, w, tau }, or null past a Born horizon */
      pointAt(b, xi, t) { live(); putBody(b); put3(15, xi); calls++; const r = x.body_point_at(t); if (r === 1) return null; status(r, 'body.pointAt'); return { X: [O[0], O[1], O[2]], w: [O[3], O[4], O[5]], tau: O[6] }; },
      /* seenBatch(b, xis, tE, XE): xis is a flat array of body offsets (x, y, z each). Returns a Float64Array of 8 numbers per point:
         emission t, x, y, z, Doppler factor (observer at rest in the world frame), the point's proper time, its rapidity, and 1 (0 and NaN if out of sight) */
      seenBatch(b, xis, tE, XE) {
        const n = (xis.length / 3) | 0, p = x.srkit_batch(8 * n); live(); putBody(b);
        const B = new Float64Array(mem.buffer, p, 8 * n); B.set(xis.subarray ? xis.subarray(0, 3 * n) : xis.slice(0, 3 * n)); calls++;
        status(x.body_seen_batch(n, tE, XE[0], XE[1], XE[2]), 'body.seenBatch'); return B.slice(0, 8 * n);
      },
    });

    // ---- collisions: proper velocities u = gamma v (c = 1) ----
    const putBall = (o, b) => { I[o] = b.t; put3(o + 1, b.X); put3(o + 4, b.u); I[o + 7] = b.m; I[o + 8] = b.r; };
    const collide = Object.freeze({
      /* contact(a, b): balls { t, X, u, m, r } on straight worldlines from event (t, X). The first touch (centres r_a + r_b
         apart in the pair's zero-momentum frame, closing), or null: { ea: {t, X}, eb, ua, ub, normal, cmTime, immediate }; immediate: already within reach at the start and closing, so at once */
      contact(a, b) {
        live(); putBall(0, a); putBall(9, b); calls++; const r = x.collide_contact(); if (r === 1) return null; status(r, 'collide.contact');
        return { ea: { t: O[0], X: [O[1], O[2], O[3]] }, eb: { t: O[4], X: [O[5], O[6], O[7]] }, ua: [O[8], O[9], O[10]], ub: [O[11], O[12], O[13]], normal: [O[14], O[15], O[16]], cmTime: O[17], immediate: O[18] === 1 };
      },
      /* elastic(m1, u1, m2, u2, n): new proper velocities [u1', u2'] for zero-momentum-frame normal n (1 towards 2), or null if not closing */
      elastic(m1, u1, m2, u2, n) {
        live(); put3(0, u1); put3(3, u2); put3(6, n); calls++; const r = x.collide_elastic(m1, m2); if (r === 1) return null; status(r, 'collide.elastic');
        return [[O[0], O[1], O[2]], [O[3], O[4], O[5]]];
      },
      /* toFrame(w, u): world proper velocity u as measured in the frame with proper velocity w */
      toFrame(w, u) { live(); put3(0, w); put3(3, u); calls++; status(x.collide_frame(1), 'collide.toFrame'); return [O[0], O[1], O[2]]; },
      /* fromFrame(w, u): proper velocity u measured in the frame with proper velocity w, in the world (velocity composition) */
      fromFrame(w, u) { live(); put3(0, w); put3(3, u); calls++; status(x.collide_frame(0), 'collide.fromFrame'); return [O[0], O[1], O[2]]; },
      /* reflect(u, n): bounce off a wall at rest with normal n */
      reflect(u, n) { const l = Math.hypot(n[0], n[1], n[2]), d = 2 * (u[0] * n[0] + u[1] * n[1] + u[2] * n[2]) / (l * l); return [u[0] - d * n[0], u[1] - d * n[1], u[2] - d * n[2]]; },
    });
    // ---- shots (srkit_core::shoot), c = 1: a projectile or light from a moving shooter, light meeting a moving
    //      body, the front of a pulse seen by its scatter off air at rest, and entering a moving sphere ----
    const shoot = Object.freeze({
      /* World proper velocity of a projectile fired at speed w (< 1) along dir in the frame of proper velocity u. */
      projectile(u, dir, w) { live(); put3(0, u); put3(3, dir); calls++; status(x.shoot_fire(w), 'shoot.projectile'); return [O[0], O[1], O[2]]; },
      /* World unit direction of light sent along dir in the frame of proper velocity u. */
      lightDirection(u, dir) { live(); put3(0, u); put3(3, dir); calls++; status(x.shoot_fire(1), 'shoot.lightDirection'); return [O[0], O[1], O[2]]; },
      /* Light from event (t, X) meeting the body at (tb, Xb) moving at v: { t, X }. */
      lightIntercept(t, X, tb, Xb, v) { live(); I[0] = t; put3(1, X); I[4] = tb; put3(5, Xb); put3(8, v); calls++; status(x.shoot_intercept(), 'shoot.lightIntercept'); return { t: O[0], X: [O[1], O[2], O[3]] }; },
      /* The pulse from (t, X) along n as the observer at (T, Xo) sees it: { s, speed } (s infinite: all at once), or null before its start is seen. */
      scatterFront(t, X, n, T, Xo) { live(); I[0] = t; put3(1, X); put3(4, n); I[7] = T; put3(8, Xo); calls++; const r = x.shoot_scatter(); if (r === 1) return null; status(r, 'shoot.scatterFront'); return { s: O[0], speed: O[1] }; },
      /* A shot from (t, X) at world velocity v (|v| <= 1) entering a sphere of rest radius r whose centre is at (tc, Xc) with proper velocity u, solved in its rest frame: { t, X }, or null on a miss. */
      sphereEntry(t, X, v, tc, Xc, u, r) { live(); I[0] = t; put3(1, X); put3(4, v); I[7] = tc; put3(8, Xc); put3(11, u); I[14] = r; calls++; const k = x.shoot_sphere(); if (k === 1) return null; status(k, 'shoot.sphereEntry'); return { t: O[0], X: [O[1], O[2], O[3]] }; },
    });

    // ---- dynamics (srkit-gravity): N-body gravity in one global frame, any consistent units (g, c chosen by the caller).
    //      Gravity is instantaneous (Newtonian), with the first post-Newtonian (EIH) terms if order is 1. What an
    //      observer sees is computed from the recorded history: retarded time, aberration and Doppler. ----
    const gravReg = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry((h) => { x.grav_free(h); }) : null;
    const SCHEME = { leapfrog: 0, yoshida4: 1 }; const PROPAGATION = { instant: 0, retarded: 1, extrapolated: 2 };
    class Nbody {
      /* new SRKit.gravity.Nbody({ g, c, softening = 0, order = 0, propagation = 'instant' }): order 1 adds the 1PN terms.
         A gravity patch on special relativity, not general relativity: flat spacetime, Newtonian (+1PN) forces.
         propagation 'extrapolated' makes the field travel at c (a kick reaches another body after r/c) with stable orbits;
         'retarded' pulls toward retarded positions, which unbinds orbits by 4 pi v/c per orbit (for showing why). Call free() when done. */
      constructor({ g, c, softening = 0, order = 0, propagation = 'instant' } = {}) {
        if (!(propagation in PROPAGATION)) throw new RangeError('SRKit: gravity.Nbody propagation is instant, retarded or extrapolated');
        calls++; const h = x.grav_new(g, c, softening, order);
        if (!h) throw new RangeError('SRKit: gravity.Nbody takes g >= 0, c > 0, softening >= 0 and order 0 or 1');
        this.h = h; if (gravReg) gravReg.register(this, h, this);
        if (propagation !== 'instant') { calls++; x.grav_propagation(h, PROPAGATION[propagation]); }
      }
      /* propagation = 'instant' | 'retarded' | 'extrapolated', from the next step */
      set propagation(p) { if (!(p in PROPAGATION)) throw new RangeError('SRKit: gravity propagation is instant, retarded or extrapolated'); calls++; x.grav_propagation(this.h, PROPAGATION[p]); }
      /* place({ V, t0 = 0, X0 = [0, 0, 0], dt, scheme = 'yoshida4' }): the bodies are now in their own rest frame, which moves at V
         through the global frame with its origin (t' = 0, x' = 0) at the global event (t0, X0). global(t) reads them off by a Lorentz
         boost, stepping by dt as needed: orbits run slow by gamma and contract along V. Adding a body removes the placement. */
      place({ V, t0 = 0, X0 = ZERO, dt, scheme = 'yoshida4' } = {}) {
        if (!(scheme in SCHEME)) throw new RangeError('SRKit: gravity.place scheme is leapfrog or yoshida4');
        calls++; if (x.grav_place(this.h, V[0], V[1], V[2], t0, X0[0], X0[1], X0[2], dt, SCHEME[scheme]) !== 0) throw new RangeError('SRKit: gravity.place takes |V| < c, dt > 0 and finite t0, X0');
        return this;
      }
      unplace() { calls++; x.grav_unplace(this.h); return this; }
      /* global(t): a Float64Array of 7 numbers per body (m, x, y, z, vx, vy, vz) in the global frame at global time t, each body
         where its worldline crosses t (so at different stages of the orbit: relativity of simultaneity). null if t is before the kept history. */
      global(t) {
        const n = this.length, p = x.srkit_batch(7 * n); live(); calls++;
        if (x.grav_global(this.h, t) !== 0) return null;
        return new Float64Array(mem.buffer, p, 7 * n).slice();
      }
      free() { if (this.h) { x.grav_free(this.h); if (gravReg) gravReg.unregister(this); this.h = 0; } }
      /* add(m, X, V): returns the body's index; clears the recorded history */
      add(m, X, V) { calls++; const i = x.grav_add(this.h, m, X[0], X[1], X[2], V[0], V[1], V[2]); if (i === 0xffffffff) throw new RangeError('SRKit: gravity.add takes m >= 0 and finite X, V'); return i; }
      set(i, m, X, V) { calls++; return status(x.grav_set(this.h, i, m, X[0], X[1], X[2], V[0], V[1], V[2]), 'gravity.set'); }
      get length() { calls++; return x.grav_len(this.h); }
      get t() { calls++; return x.grav_time(this.h); }
      /* step(dt, steps = 1, { scheme: 'leapfrog' | 'yoshida4', record: false }): record keeps each state for seen() */
      step(dt, steps = 1, { scheme = 'yoshida4', record = false } = {}) {
        if (!(scheme in SCHEME)) throw new RangeError('SRKit: gravity.step scheme is leapfrog or yoshida4');
        calls++; status(x.grav_step(this.h, dt, steps, SCHEME[scheme], record ? 1 : 0), 'gravity.step'); return this;
      }
      /* advance(dt, { tol: 1e-10, maxEvals: 1e6, record: false }): by exactly dt, in steps of its own choosing, each good to tol
         relative to the distance between neighbours: for close passes, very eccentric orbits and precise 1PN runs. Not for a delayed
         field. Returns { done, evals, steps, t }; done is false if it stopped early (maxEvals, or a collision of points), at time t. */
      advance(dt, { tol = 1e-10, maxEvals = 1e6, record = false } = {}) {
        calls++; const done = status(x.grav_advance(this.h, dt, tol, maxEvals, record ? 1 : 0), 'gravity.advance'); live();
        return { done, evals: O[0], steps: O[1], t: O[2] };
      }
      /* record(): keep the current state for seen(); false if its time is not after the last one kept */
      record() { calls++; return x.grav_record(this.h) === 0; }
      forgetBefore(t) { calls++; x.grav_forget_before(this.h, t); }
      get historyLength() { calls++; return x.grav_history_len(this.h); }
      /* state(): a Float64Array of 7 numbers per body: m, x, y, z, vx, vy, vz */
      state() {
        const n = this.length, p = x.srkit_batch(7 * n); live(); calls++;
        status(x.grav_state(this.h), 'gravity.state'); return new Float64Array(mem.buffer, p, 7 * n).slice();
      }
      /* invariants(): energy (1PN energy if the 1PN terms are on), momentum P, angular momentum L, centre of mass Xc and its velocity Vc */
      invariants() { calls++; status(x.grav_invariants(this.h), 'gravity.invariants'); live(); return { energy: O[0], P: [O[1], O[2], O[3]], L: [O[4], O[5], O[6]], Xc: [O[7], O[8], O[9]], Vc: [O[10], O[11], O[12]] }; }
      /* seen(i, t, X, V): body i as seen at event (t, X) by an observer moving at V. null if its light left outside the recorded span.
         dirGlobal has no aberration; dir is in the observer's frame; doppler is received over emitted frequency (NaN at or past c). */
      seen(i, t, X, V = ZERO) {
        calls++; if (!status(x.grav_seen(this.h, i, t, X[0], X[1], X[2], V[0], V[1], V[2]), 'gravity.seen')) return null; live();
        return { tEmit: O[0], X: [O[1], O[2], O[3]], V: [O[4], O[5], O[6]], dirGlobal: [O[7], O[8], O[9]], dir: [O[10], O[11], O[12]], distance: O[13], doppler: O[14] };
      }
    }
    const gravity = Object.freeze({
      Nbody,
      /* kepler(mu, X, V, dt): the exact two-body step for relative position X and velocity V; mu = G (m1 + m2) */
      kepler(mu, X, V, dt) { live(); put3(0, X); put3(3, V); calls++; status(x.grav_kepler(mu, dt), 'gravity.kepler'); return { X: [O[0], O[1], O[2]], V: [O[3], O[4], O[5]] }; },
      /* elements(mu, X, V): a, e, p (semi-latus rectum), period (Infinity if unbound), periapsis and normal unit vectors */
      elements(mu, X, V) { live(); put3(0, X); put3(3, V); calls++; status(x.grav_elements(mu), 'gravity.elements'); return { a: O[0], e: O[1], p: O[2], period: O[3], periapsis: [O[4], O[5], O[6]], normal: [O[7], O[8], O[9]] }; },
      live: () => x.grav_live(),
    });

    return Object.freeze({
      info: Object.freeze({ backend: 'srkit-wasm', version: META.version, abi: ABI, sha256: META.sha256, bytes: META.bytes || bytes.length }),
      calls: () => calls, units, seg, wl, Worldline, plan, trip, orbit, optics, rocket, kepler, lorentz, body, collide, shoot,
      time: Object.freeze(Object.assign(exact(384), { u384: clock({ bits: 384 }), u512: clock({ bits: 512 }), u768: clock({ bits: 768 }), u1024: clock({ bits: 1024 }), clock })),
      flrw, gr, gravity,
      raw: x, create,
    });
  }

  let api = null;
  if (EMBEDDED.length > 64) api = create(decode(EMBEDDED));
  else api = Object.freeze({ create });   // no module embedded: call SRKit.create(bytes)
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.SRKit = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
