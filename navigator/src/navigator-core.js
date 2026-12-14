/* The Relativistic Navigator's page logic: controls, charts, sampling and drawing. AI-generated code.

   SRKitNavigatorCore(document, opts) runs the Navigator against a document: the page itself calls it with the real
   document; srkit-views.js calls it with a document scoped to one view's shadow root, so the same code draws the same
   panels wherever they appear. All physics is in SRKitNavigator (srkit-navigator.js, on SRKit's WebAssembly engine).
   opts: page (the full page: test hooks, scrolling to a preset's panel), persist (false: remember nothing in local
   storage), panels (which panels to draw), lazy (false: draw panels even when they are off screen), signal (an
   AbortSignal that removes the window listeners). Returns the handles a view needs. */
(function (root) {
  'use strict';
  function SRKitNavigatorCore(document, opts = {}) {
  const N = window.SRKitNavigator;
  // a view (opts.persist === false) remembers nothing between visits; the page keeps its panels, theme and settings
  const localStorage = opts.persist === false ? { getItem: () => null, setItem() {} }
    : { getItem: (k) => window.localStorage.getItem(k), setItem: (k, v) => window.localStorage.setItem(k, v) };
  const SIG = opts.signal ? { signal: opts.signal } : undefined;   // removes the window listeners when a view is destroyed
  if (!N) {
    const error = document.createElement('p');
    error.setAttribute('role', 'alert');
    error.textContent = 'The SRKit physics backend could not start. Rebuild this page with its WebAssembly backend.';
    document.body.prepend(error);
    throw new Error(error.textContent);
  }
  // ================= constants and data =================
  const YR = 365.25 * 86400, C = 299792458;
  const G_LY = 9.80665 * YR / C;            // 1 g in ly/yr^2 (c = 1 ly/yr)
  const KMS = 1 / 299792.458;               // beta per km/s
  const D2R = Math.PI / 180, NS = 'http://www.w3.org/2000/svg', KPC = 3261.56;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GC = [26000, 0, 0], V_ROT = 220;
  const vecLB = (l, b, d) => [d * Math.cos(b * D2R) * Math.cos(l * D2R), d * Math.cos(b * D2R) * Math.sin(l * D2R), d * Math.sin(b * D2R)];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const norm = (a) => { const n = len(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  function mulberry(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const EQ2GAL = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.4448296300, 0.7469822445], [-0.8676661490, -0.1980763734, 0.4559837762]];
  const eq2gal = (v) => EQ2GAL.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const eqVec = (raDeg, decDeg) => { const ra = raDeg * D2R, de = decDeg * D2R; return eq2gal([Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)]); };
  // Andromeda's frame, shared by its seeded disc and its waypoints: centre at (RA, Dec) = (10.6847, +41.2690) deg, 2.5 Mly,
  // inclination 77 deg, major-axis position angle 38 deg. A: major axis (toward PA 38, north-east); Bv: in the disc, across it; Cv: the disc normal
  const M31F = (() => {
    const ra = 10.6847 * D2R, de = 41.2690 * D2R, PA = 38 * D2R, inc = 77 * D2R;
    const n_ = [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)], N_ = [-Math.sin(de) * Math.cos(ra), -Math.sin(de) * Math.sin(ra), Math.cos(de)], E_ = [-Math.sin(ra), Math.cos(ra), 0];
    const maj = add3(scl(N_, Math.cos(PA)), scl(E_, Math.sin(PA))), mnr = add3(scl(N_, -Math.sin(PA)), scl(E_, Math.cos(PA)));
    const nrm = add3(scl(n_, Math.cos(inc)), scl(mnr, Math.sin(inc))), oth = cross(nrm, maj);
    return { cen: scl(eq2gal(n_), 2.5e6), A: eq2gal(maj), Bv: eq2gal(oth), Cv: eq2gal(nrm) };
  })();
  const RAW = JSON.parse(document.getElementById('stars').textContent);
  document.getElementById('allstars').textContent = 'All ' + RAW.stars.length.toLocaleString('en-GB');
  const bvT = (bv) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const LAND = [
    { key: 'earth', name: 'Earth', l: 0, b: 0, d: 0, land: true, earth: true, Mabs: 4.83, T: 5800, note: 'home (the Sun)' },
    { key: 'gc', name: 'Galactic centre', l: 0, b: 0, d: 26000, land: true, gal: true, note: 'Sgr A*' },
    { key: 'far', name: 'Far side', l: 0, b: 0, d: 100000, land: true, gal: true, note: 'outer disc, beyond the centre' },
    { key: 'lmc', name: 'LMC', l: 280.5, b: -32.9, d: 160000, land: true, xg: true, Mabs: -18.1, T: 6500, note: 'Large Magellanic Cloud' },
    { key: 'm31', name: 'Andromeda', l: 121.17, b: -21.57, d: 2.5e6, land: true, xg: true, note: 'M31; its seeded disc and bulge carry the light' },
    { key: 'plei', name: 'Pleiades', l: 166.6, b: -23.5, d: 444, land: true, note: 'open cluster' },
    { key: 'ori', name: 'Orion Nebula', l: 209.0, b: -19.4, d: 1344, land: true, note: 'M42' },
  ];
  // More landmarks, spread over both galaxies. Real objects first: positions rounded, distances from the literature
  // (most good to 5-15 %; the far-side maser G007.47+00.05 is a VLBA parallax, 20.4 +2.8/-2.2 kpc, Sanna et al. 2017).
  const lb = (key, name, l, b, d, x) => LAND.push({ key, name, l, b, d, land: true, ...x });
  lb('crab', 'Crab Nebula', 184.56, -5.78, 6500, { gal: true, note: 'M1, remnant of the supernova seen in 1054' });
  lb('car', 'Carina Nebula', 287.60, -0.63, 7500, { gal: true, note: 'NGC 3372, around η Carinae' });
  lb('m16', 'Eagle Nebula', 16.95, 0.79, 5700, { gal: true, note: 'M16, the Pillars of Creation' });
  lb('m8', 'Lagoon Nebula', 6.0, -1.2, 4100, { gal: true, note: 'M8' });
  lb('hchi', 'Double Cluster', 134.6, -3.6, 7500, { gal: true, note: 'h and χ Persei, in the Perseus Arm' });
  lb('casa', 'Cassiopeia A', 111.74, -2.13, 11000, { gal: true, note: 'supernova remnant, about 1680' });
  lb('cygx1', 'Cygnus X-1', 71.33, 3.07, 7200, { gal: true, note: 'black-hole X-ray binary' });
  lb('wd1', 'Westerlund 1', 339.55, -0.40, 13400, { gal: true, note: 'most massive young cluster known in the Milky Way (Gaia EDR3, about 4.1 kpc)' });
  lb('w49', 'W49', 43.17, 0.01, 36200, { gal: true, note: 'giant star-forming region; maser parallax of W49N, 11.1 kpc (Zhang et al. 2013)' });
  lb('g7', 'G007.47+00.05', 7.47, 0.05, 66500, { gal: true, note: 'star-forming region beyond the centre: the farthest parallax in the Milky Way, 20.4 kpc (Sanna et al. 2017)' });
  lb('ocen', 'Omega Centauri', 309.10, 14.97, 17700, { Mabs: -10.3, T: 5200, note: 'NGC 5139, the largest globular cluster' });
  lb('47tuc', '47 Tucanae', 305.89, -44.89, 14700, { Mabs: -9.4, T: 5000, note: 'NGC 104, globular cluster' });
  lb('m13', 'Hercules Cluster', 59.01, 40.91, 23000, { Mabs: -8.6, T: 5200, note: 'M13, globular cluster' });
  lb('n2419', 'NGC 2419', 180.37, 25.24, 269000, { Mabs: -9.4, T: 5200, note: 'globular cluster far out in the halo ("Intergalactic Wanderer")' });
  lb('sgr', 'Sagittarius Dwarf', 5.61, -14.09, 86000, { xg: true, Mabs: -13.5, T: 5000, note: 'satellite galaxy being torn apart; M54 is its core' });
  lb('smc', 'SMC', 302.8, -44.3, 200000, { xg: true, Mabs: -16.8, T: 6500, note: 'Small Magellanic Cloud' });
  lb('m33', 'Triangulum Galaxy', 133.61, -31.33, 2.73e6, { xg: true, Mabs: -18.8, T: 6500, note: 'M33, third-largest galaxy of the Local Group' });
  // Andromeda's own landmarks, by sky position; NGC 206 is placed in the disc, Mayall II at Andromeda's distance
  const rd = (key, name, ra, dec, d, x) => { const u = eqVec(ra, dec), dd = d === 'disc' ? dot(M31F.cen, M31F.Cv) / dot(u, M31F.Cv) : d; LAND.push({ key, name, p: scl(u, dd), land: true, xg: true, minor: true, ...x }); };
  rd('m32', 'M32', 10.6743, 40.8652, 2.49e6, { Mabs: -16.4, T: 4800, note: 'compact satellite of Andromeda' });
  rd('m110', 'M110', 10.0921, 41.6853, 2.69e6, { Mabs: -16.5, T: 5000, note: 'NGC 205, satellite of Andromeda' });
  rd('n206', 'NGC 206', 10.1292, 40.7392, 'disc', { note: "bright star cloud in Andromeda's disc" });
  rd('g1', 'Mayall II', 8.1938, 39.5781, 2.5e6, { Mabs: -10.9, T: 5000, note: "G1, Andromeda's brightest globular cluster" });
  // Schematic waypoints (navigation beacons, not real objects) to cover both discs evenly.
  // Milky Way: galactocentric radius in kpc and angle round from the Sun, in the direction of rotation.
  const wpMW = [[4, [0, 120, 240]], [8, [60, 120, 180, 240, 300]], [13, [0, 45, 90, 135, 180, 225, 270, 315]], [18, [0, 90, 180, 270]]];
  for (const [R, as] of wpMW) for (const a of as) { const r = R * KPC; LAND.push({ key: `wp${R}_${a}`, name: `Disc ${R} kpc · ${a}°`, p: [GC[0] - r * Math.cos(a * D2R), r * Math.sin(a * D2R), 0], land: true, wp: true, minor: true, gal: true,
    note: `reference point (schematic): ${R} kpc from the Galactic centre${R === 8 ? ' (the solar circle)' : ''}, ${a}° round from the Sun in the direction of rotation` }); }
  // Andromeda: radius in its disc and angle from the north-east end of its major axis
  const wpA = [[5, [0, 120, 240]], [10, [0, 60, 120, 180, 240, 300]], [18, [0, 90, 180, 270]]];
  for (const [R, as] of wpA) for (const a of as) { const r = R * KPC, pp = add3(M31F.cen, add3(scl(M31F.A, r * Math.cos(a * D2R)), scl(M31F.Bv, r * Math.sin(a * D2R)))), near = len(pp) < len(M31F.cen);
    LAND.push({ key: `wpa${R}_${a}`, name: `And ${R} kpc · ${a}°`, p: pp, land: true, wp: true, minor: true, xg: true,
      note: `reference point (schematic) in Andromeda's disc: ${R} kpc from its centre, ${a}° from the north-east end of its major axis, on its ${near ? 'near' : 'far'} side` }); }
  const OBJ = [];
  LAND.forEach(o => { if (!o.p) o.p = vecLB(o.l, o.b, o.d); else { o.d = len(o.p); o.l = ((Math.atan2(o.p[1], o.p[0]) / D2R) + 360) % 360; o.b = Math.asin(o.p[2] / o.d) / D2R; } o.rank = -1; OBJ.push(o); });
  RAW.stars.forEach((s, i) => {
    const [l, b, d, mag, ci, m, name, id, sp] = s;
    OBJ.push({ key: 's' + i, name: name || '', id, sp, l, b, d, mag, ci, mass: m, rank: i, T: bvT(ci),
      Mabs: mag - 5 * Math.log10(d / 32.6156), p: vecLB(l, b, d), near: d < 15 });
  });
  const byKey = new Map(OBJ.map(o => [o.key, o]));
  const STARS = OBJ.filter(o => !o.land);

  // ================= seeded galaxies: realistic density, each point ~10^6 Msun of stars =================
  function genProc(N_MW) {
    const rnd = mulberry(0x51a7f00d), N_A = 20000, N = N_MW + N_A;
    const X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N);
    const S = new Float32Array(N), MA = new Float32Array(N), T = new Float32Array(N), CP = new Uint8Array(N);
    const COMPS = [
      { name: 'Milky Way thin disc', M: 3.5e10, ML: 1.8 }, { name: 'Milky Way thick disc', M: 6e9, ML: 3 },
      { name: 'Milky Way bulge and bar', M: 1.5e10, ML: 3 }, { name: 'Milky Way stellar halo', M: 1e9, ML: 3 },
      { name: 'Andromeda disc', M: 7e10, ML: 2.5 }, { name: 'Andromeda bulge', M: 3e10, ML: 2.5 }];
    const MWtot = 5.75e10, mMW = MWtot / N_MW, mA = 1e11 / N_A;
    const thin = { hR: 2.6 * KPC, hz: 0.3 * KPC }, thick = { hR: 2.0 * KPC, hz: 0.9 * KPC };
    const bar = { a: 1.5 * KPC, b: 0.6 * KPC, c: 0.4 * KPC, ang: -27 * D2R }, ca = Math.cos(bar.ang), sa = Math.sin(bar.ang);
    const halo = { rin: 1 * KPC, rout: 100 * KPC };
    const ARM = { m: 4, pitch: 12 * D2R, amp: 0.4, Rref: 26000, ph: 0.8 * Math.PI };
    const armMod = (R, ph) => 1 + ARM.amp * Math.cos(ARM.m * (ph - Math.log(Math.max(R, 1) / ARM.Rref) / Math.tan(ARM.pitch)) + ARM.ph);
    const rhoDisc = (M, d, R, z) => M / (4 * Math.PI * d.hR * d.hR * d.hz) * Math.exp(-R / d.hR - Math.abs(z) / d.hz);
    const rhoBar = (x, y, z) => { const xb = x * ca + y * sa, yb = -x * sa + y * ca; return 1.5e10 / (8 * Math.PI * bar.a * bar.b * bar.c) * Math.exp(-Math.sqrt((xb / bar.a) ** 2 + (yb / bar.b) ** 2 + (z / bar.c) ** 2)); };
    const hk = 1e9 / (8 * Math.PI * (Math.pow(halo.rin, -0.5) - Math.pow(halo.rout, -0.5)));
    const rhoHalo = (x, y, z) => hk * Math.pow(Math.max(halo.rin, Math.hypot(x, y, z / 0.7)), -3.5);
    const rhoMW = (x, y, z) => { const R = Math.hypot(x, y); return rhoDisc(3.5e10, thin, R, z) * armMod(R, Math.atan2(y, x)) + rhoDisc(6e9, thick, R, z) + rhoBar(x, y, z) + rhoHalo(x, y, z); };
    const sphere = () => { const ct = 2 * rnd() - 1, st = Math.sqrt(1 - ct * ct), az = 2 * Math.PI * rnd(); return [st * Math.cos(az), st * Math.sin(az), ct]; };
    const lap = (h) => (rnd() < 0.5 ? -1 : 1) * -h * Math.log(1 - rnd());
    let i = 0;
    const putMW = (gx, gy, gz, c, Tk) => {
      if (Math.hypot(gx + 26000, gy, gz) < 300) return false;            // leave the catalogue's own neighbourhood to the catalogue
      X[i] = gx + 26000; Y[i] = gy; Z[i] = gz; S[i] = Math.cbrt(mMW / rhoMW(gx, gy, gz)); T[i] = Tk; CP[i] = c;
      MA[i] = 4.83 - 2.5 * Math.log10(mMW / COMPS[c].ML); i++; return true;
    };
    const count = (c) => Math.round(N_MW * COMPS[c].M / MWtot);
    for (let n = 0; n < count(0);) { const R = -thin.hR * Math.log((1 - rnd()) * (1 - rnd())); if (R > 25 * KPC) continue; const ph = 2 * Math.PI * rnd();
      if (rnd() > armMod(R, ph) / (1 + ARM.amp)) continue; const young = rnd() < 0.15;
      if (putMW(R * Math.cos(ph), R * Math.sin(ph), lap(young ? 0.1 * KPC : thin.hz), 0, young ? 7000 + 15000 * rnd() ** 2 : 4300 + 2200 * rnd())) n++; }
    for (let n = 0; n < count(1);) { const R = -thick.hR * Math.log((1 - rnd()) * (1 - rnd())); if (R > 25 * KPC) continue; const ph = 2 * Math.PI * rnd();
      if (putMW(R * Math.cos(ph), R * Math.sin(ph), lap(thick.hz), 1, 4000 + 1200 * rnd())) n++; }
    for (let n = 0; n < count(2);) { const r = -Math.log((1 - rnd()) * (1 - rnd()) * (1 - rnd())), u = sphere();
      const xb = bar.a * r * u[0], yb = bar.b * r * u[1]; if (putMW(xb * ca - yb * sa, xb * sa + yb * ca, bar.c * r * u[2], 2, 3900 + 900 * rnd())) n++; }
    const a5 = Math.pow(halo.rin, -0.5), b5 = Math.pow(halo.rout, -0.5);
    while (i < N_MW) { const r = Math.pow(a5 - rnd() * (a5 - b5), -2), u = sphere(); putMW(r * u[0], r * u[1], 0.7 * r * u[2], 3, 4200 + 800 * rnd()); }
    // Andromeda: inclination 77 deg, major-axis position angle 38 deg, at (RA, Dec) = (10.6847, +41.2690) deg, 2.5 Mly
    const { cen, A, Bv, Cv } = M31F;
    const hD = 5.3 * KPC, hzD = 0.3 * KPC, aB = 1.0 * KPC;
    const rhoA = (R, z, r) => 7e10 / (4 * Math.PI * hD * hD * hzD) * Math.exp(-R / hD - Math.abs(z) / hzD) + 3e10 / (8 * Math.PI * aB ** 3) * Math.exp(-r / aB);
    const putA = (lx, ly, lz, c, Tk) => { const p = add3(add3(add3(cen, scl(A, lx)), scl(Bv, ly)), scl(Cv, lz)); X[i] = p[0]; Y[i] = p[1]; Z[i] = p[2];
      S[i] = Math.cbrt(mA / rhoA(Math.hypot(lx, ly), lz, Math.hypot(lx, ly, lz))); T[i] = Tk; CP[i] = c; MA[i] = 4.83 - 2.5 * Math.log10(mA / COMPS[c].ML); i++; };
    const nAD = Math.round(N_A * 0.7);
    for (let n = 0; n < nAD; n++) { const R = Math.min(30 * KPC, -hD * Math.log((1 - rnd()) * (1 - rnd()))), ph = 2 * Math.PI * rnd(), young = rnd() < 0.1;
      putA(R * Math.cos(ph), R * Math.sin(ph), lap(hzD), 4, young ? 8000 + 12000 * rnd() ** 2 : 4600 + 1800 * rnd()); }
    while (i < N) { const r = -aB * Math.log((1 - rnd()) * (1 - rnd()) * (1 - rnd())), u = sphere(); putA(r * u[0], r * u[1], r * u[2], 5, 4000 + 700 * rnd()); }
    return { N, NMW: N_MW, X, Y, Z, S, MA, T, CP, COMPS, mPer: [mMW, mMW, mMW, mMW, mA, mA] };
  }
  let PROC = genProc(60000);
  // seeded cells the player picked: kept as fixed records, so they survive a change of point count
  const PINNED = [];
  function procObj(i) {
    const c = PROC.CP[i], m = PROC.mPer[c], x = PROC.X[i], y = PROC.Y[i], z = PROC.Z[i], d = Math.hypot(x, y, z);
    const l = ((Math.atan2(y, x) / D2R) + 360) % 360, b = Math.asin(z / d) / D2R;
    const name = `${c >= 4 ? 'And ' : ''}G${l.toFixed(2)}${b >= 0 ? '+' : '−'}${Math.abs(b).toFixed(2)}`;
    return { key: 'p' + i, proc: true, name, comp: PROC.COMPS[c].name, p: [x, y, z], d, T: PROC.T[i], mass: 1, rank: 1e9, gal: c <= 3, xg: c >= 4,
      note: `seeded star field: ${sci(m, 1)} M☉ (~${sci(m / 0.35, 1)} stars) in a cell about ${grp(PROC.S[i])} ly across` };
  }
  function pinProc(i) {
    const o = procObj(i), same = PINNED.find(q => q.p[0] === o.p[0] && q.p[1] === o.p[1] && q.p[2] === o.p[2]);
    if (same) return same;
    o.key = 'pin' + PINNED.length; o.pinned = true; PINNED.push(o); byKey.set(o.key, o); return o;
  }

  // ================= colour: blackbody temperature to RGB, as a lookup table =================
  function tempRGB(T) {
    T = Math.max(1000, Math.min(40000, T)) / 100; let r, g, b;
    r = T <= 66 ? 255 : 329.698727446 * Math.pow(T - 60, -0.1332047592);
    g = T <= 66 ? 99.4708025861 * Math.log(T) - 161.1195681661 : 288.1221695283 * Math.pow(T - 60, -0.0755148492);
    b = T >= 66 ? 255 : T <= 19 ? 0 : 138.5177312231 * Math.log(T - 10) - 305.0447927307;
    return [Math.max(0, Math.min(255, r)) / 255, Math.max(0, Math.min(255, g)) / 255, Math.max(0, Math.min(255, b)) / 255];
  }
  const LUTN = 512, LUT = new Float32Array(LUTN * 3), LT0 = Math.log(800), LT1 = Math.log(60000);
  for (let k = 0; k < LUTN; k++) { const c = tempRGB(Math.exp(LT0 + (LT1 - LT0) * k / (LUTN - 1))); LUT[3 * k] = c[0]; LUT[3 * k + 1] = c[1]; LUT[3 * k + 2] = c[2]; }
  const lutIdx = (T) => 3 * Math.max(0, Math.min(LUTN - 1, Math.round((Math.log(Math.max(T, 1)) - LT0) / (LT1 - LT0) * (LUTN - 1))));
  // a source far below 1000 K still glows dimly red in this schematic; its brightness carries the redshift
  const hexRGB = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  // ================= state =================
  const S = { mode: 'transit', view: 'origin', up: 'gal', radius: 'lin', zoom: 120000, g: 1, cap: Infinity, stops: 0,
    sel: 'gc', loopSel: null, loopR: 0, tau: null, playing: false, density: 'land', labels: 'auto', proc: true,
    aberr: true, bg: true, yaw: 0, pitch: 0, fov: 100 * D2R, autofit: true, rings: 'normal', depth: 'star', fut: false, c3: false, az3: 0, el3: 0.6, reach: 'round', rt: false, forever: false, speed: 1 };
  // panels the viewer has switched off are not drawn at all (remembered per browser)
  const LZ = { on: true, vis: {}, dirty: {}, stats: {}, frame: null, last: null };
  let s1AxisFn = null;   // set by the 1+1D panel: the axis it uses, when it uses one (the Maps panel draws it)
  LZ.run = (k, fn) => {
    const st = LZ.stats[k] || (LZ.stats[k] = { ms: undefined, n: 0, skip: 0, total: 0 });
    if (LZ.on && LZ.vis[k] === false) { LZ.dirty[k] = true; st.skip++; if (LZ.frame) LZ.frame.skipped++; return; }
    const t = performance.now(); fn(); const d = performance.now() - t;
    st.ms = d; st.n++; st.total += d; LZ.dirty[k] = false; if (LZ.frame) LZ.frame.drawn++;
  };
  const PANEL = { chart: true, card: true, strip: true, st: false, st1: true, pano: true, look: true, plane: true, notes: true, debug: true };
  try { const saved = JSON.parse(localStorage.getItem('nav.panels') || 'null'); if (saved) for (const k in PANEL) if (k in saved) PANEL[k] = !!saved[k]; } catch (e) { /* storage unavailable */ }
  if (opts.panels) for (const k in PANEL) PANEL[k] = !!opts.panels[k];
  function applyPanels() {
    document.querySelectorAll('[data-panel]').forEach(el2 => {
      const k = el2.dataset.panel;
      el2.hidden = !PANEL[k] || (el2.id === 'planepanel' && S.mode !== 'transit') || (el2.id === 'loopnotes' && S.mode !== 'loop');
    });
    document.querySelectorAll('#panels input').forEach(i => { i.checked = !!PANEL[i.value]; });
  }
  const LOOPS = [
    { r: 100, centre: [0, 0, 0], a0: 0, label: '100 ly around the Sun', centreKey: 'earth', zoom: 300 },
    { r: 26000, centre: GC, a0: Math.PI, label: '26,000 ly around the galactic centre', centreKey: 'gc', zoom: 120000 },
    { r: 50000, centre: GC, a0: Math.PI, label: '50,000 ly around the galactic centre', centreKey: 'gc', zoom: 120000 },
  ];

  // ================= transit physics: flip-and-burn legs, optional cruise cap, null coordinates =================
  // Plans and motion are evaluated by the embedded SRKit WebAssembly core.
  // The UI retains its light-year / Julian-year values and plan field names.
  const trip = (d, g, cap, stops = 0, rt = false) => N.trip(d, g, cap, stops, rt);
  const at = (p, tau) => N.at(p, tau);
  function tauAtDestFrac(p, f) {
    let lo = 0, hi = p.tau;
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (at(p, m).v < f * p.vEnd) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  const seatYears = (d) => d <= 0 ? 0 : trip(d, S.g, S.cap, 0).tau;
  function leadOf(o, p) {
    if (o.xg) return null;
    const span = o.d + p.tEnd;
    if (!o.gal) return { ly: 30 * KMS * span, model: 'typical 30 km/s relative to the Sun' };
    const tx = (q) => { const qx = q[0] - GC[0], qy = q[1], r = Math.hypot(qx, qy) || 1; return [qy / r * V_ROT, -qx / r * V_ROT]; };
    const vt = Math.hypot(o.p[0] - GC[0], o.p[1]) < 1 ? [0, 0] : tx(o.p), vs = tx([0, 0]);
    const rel = [vt[0] - vs[0], vt[1] - vs[1]], los = norm([o.p[0], o.p[1], 0]);
    const along = rel[0] * los[0] + rel[1] * los[1], perp = Math.hypot(rel[0] - along * los[0], rel[1] - along * los[1]);
    return { ly: perp * KMS * span, model: 'flat rotation, 220 km/s' };
  }

  // ================= loop physics: circle at constant gamma, (gamma beta)^2 = a r / c^2 =================
  function loopP() {
    const L = LOOPS[S.loopR];
    return { ...L, ...N.orbit(L.r, S.g) };
  }

  // ================= seat state at ship time tau (galactic frame) =================
  function curTrip() { const o = byKey.get(S.sel); return trip(o.d, S.g, S.cap, S.stops, S.rt); }
  function seat(tau) {
    if (S.mode === 'transit') {
      const o = byKey.get(S.sel), p = curTrip(), st = at(p, tau), m = norm(o.p);
      // on arrival the seat sits exactly at the destination (no 1e-11 ly rounding residue to light the sky)
      return { X: st.tau >= p.tau ? (p.rt ? [0, 0, 0] : o.p.slice()) : scl(m, st.x), v: scl(m, st.dir), phi: st.phi, beta: Math.tanh(st.phi), gamma: st.gamma, t: st.t, tau: st.tau, st, p, arrived: st.tau >= p.tau };
    }
    const L = loopP(), q = N.orbitAt(L, L.a0, tau);
    return { X: add3(L.centre, q.X), v: q.heading,
      phi: L.phi, beta: L.beta, gamma: L.gamma, t: q.t, tau, L, al: q.al };
  }
  // ship basis: forward = velocity (or heading at rest), up = galactic north projected, right = forward x up
  function basis(st) {
    const f = st.v; let u = sub([0, 0, 1], scl(f, f[2]));
    if (len(u) < 1e-9) u = [1, 0, 0];
    u = norm(u); return { f, u, r: cross(f, u) };
  }
  // what the seat sees of a source at p: galactic light age R, Doppler factor D, aberrated direction in the ship basis
  function observe(p, st, B, aberr = true) {
    const q = sub(p, st.X), R = len(q);
    if (R === 0) return null;
    const a = dot(q, B.f) / R, br = dot(q, B.r) / R, bu = dot(q, B.u) / R;
    const optics = N.observe(st.phi, a, br, bu, aberr);
    return { R, ...optics, ageShip: R * optics.D, q };
  }

  // ================= formatting =================
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const supE = (e) => String(e).split('').map(c => SUP[c]).join('');
  function sci(x, dg = 2) {
    if (!isFinite(x)) return '∞';
    if (x === 0) return '0';
    let e = Math.floor(Math.log10(Math.abs(x))), m = x / Math.pow(10, e);
    if (Math.abs(+m.toFixed(dg)) >= 10) { e += 1; m /= 10; }
    return `${m.toFixed(dg)} × 10${supE(e)}`;
  }
  const grp = (x, dp = 0) => x.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  function betaF(phi) {   // speed as a fraction of c (galactic frame, where the launch site is at rest), keeping the digits near c
    if (!(phi > 0)) return '0 c';
    const b = Math.tanh(phi);
    if (b < 0.9999) return `${num(b, 4)} c`;
    if (phi < 340) return `1 − ${sci(2 / (Math.exp(2 * phi) + 1), 1)} c`;   // 1 - tanh(phi), without cancellation
    const lg = Math.log10(2) - 2 * phi * Math.LOG10E, e = Math.floor(lg);
    return `1 − ${Math.pow(10, lg - e).toFixed(1)} × 10${supE(e)} c`;
  }
  function num(x, sig = 3) {
    const a = Math.abs(x);
    if (a === 0) return '0';
    if (a >= 1e7 || a < 1e-3) return sci(x, sig - 1);
    if (a >= 1000) return grp(x, 0);
    return Number(x.toPrecision(sig)).toString();
  }
  function yrs(y, opts = {}) {
    const a = Math.abs(y);
    if (a < 1 / 365.25 / 24) return `${grp(y * 365.25 * 24 * 60)} min`;
    if (a < 2 / 365.25) return `${num(y * 365.25 * 24, 2)} h`;
    if (a < 0.3) return `${num(y * 365.25, 2)} d`;
    if (a < 100) return `${num(y, 3)} yr`;
    if (a < 1e7) return `${grp(y, opts.dp ?? 1)} yr`;
    return `${sci(y, 2)} yr`;
  }
  function durF(y) {   // a duration given in years, in the unit that reads best, down to seconds and below
    const sec = Math.abs(y) * 365.25 * 86400;
    if (sec === 0) return '0';
    if (sec < 1e-3) return `${sci(sec, 2)} s`;
    if (sec < 60) return `${num(sec, 3)} s`;
    if (sec < 3600) return `${num(sec / 60, 3)} min`;
    if (sec < 2 * 86400) return `${num(sec / 3600, 3)} h`;
    if (Math.abs(y) < 0.3) return `${num(sec / 86400, 3)} d`;
    if (Math.abs(y) < 1e4) return `${num(y, 3)} yr`;
    return Math.abs(y) < 1e7 ? `${grp(y)} yr` : `${sci(y, 2)} yr`;
  }
  const lyF = (d) => d < 1e7 ? `${d >= 1000 ? grp(d) : num(d, 3)} ly` : `${sci(d, 2)} ly`;
  const rate = (D) => D >= 1000 || D < 1e-3 ? `${sci(D, 2)}×` : `${num(D, 3)}×`;
  const angF = (rad) => { const as = Math.abs(rad) / D2R * 3600; return as >= 3600 ? `${num(as / 3600, 3)}°` : as >= 60 ? `${num(as / 60, 3)}′` : `${num(as, 3)}″`; };
  const dispName = (o) => o.name || o.id;
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const siF = (v, unit) => { const a = Math.abs(v), sg = v < 0 ? '−' : ''; return sg + (a >= 1e9 ? `${num(a / 1e9, 3)} G${unit}` : a >= 1e6 ? `${num(a / 1e6, 3)} M${unit}` : a >= 1e3 ? `${num(a / 1e3, 3)} k${unit}` : `${num(a, 3)} ${unit}`); };
  const decLabel = (e, unit) => { const v = Math.pow(10, e); return e >= 9 ? `${num(v / 1e9)} G${unit}` : e >= 6 ? `${num(v / 1e6)} M${unit}` : e >= 3 ? `${num(v / 1e3)} k${unit}` : `${num(v)} ${unit}`; };

  // ================= svg helpers =================
  function el(tag, attrs = {}, parent) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, x, y, s, cls, extra = {}) { const t = el('text', { x, y, class: cls, ...extra }, parent); t.textContent = s; return t; }
  function niceStep(span, target = 5) {
    const raw = span / target, p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
    return 10 * p;
  }

  // ================= which catalogue objects are shown =================
  function visibleSet() {
    const lim = S.density === 'land' ? 0 : S.density === 'all' ? Infinity : +S.density;
    const out = [];
    for (const o of OBJ) { if (o.land) { out.push(o); continue; } if (o.rank < lim || o.near || o.key === S.sel || o.key === S.loopSel) out.push(o); }
    for (const o of PINNED) out.push(o);
    return out;
  }

  // ================= the chart: projections shared by all three frames =================
  // Launch point: galactic frame centred on the start (Earth or the loop centre).
  // Galactic frame, centred on you: what a relay station at rest in the galaxy, at the seat's position, measures.
  // Ship frame: the same photons measured aboard: aberrated directions, Doppler-shifted colours, light age x D.
  // At rest all three coincide (same orientation, same radius), so switching frames before launch changes nothing.
  const map = document.getElementById('map'), mctx = map.getContext('2d'), tip = document.getElementById('tip');
  let MAPW = 600, TR = null, HITS = [], PSX = new Float32Array(PROC.N), PSY = new Float32Array(PROC.N);
  const LOG0 = -1, LOG1 = 10;                          // fixed log range: 0.1 yr (centre) to 10 Gyr (edge), so rings never jump
  // ---- the map plane. For a transit it is the plane through the launch point that contains the destination and is tilted as
  // little as possible from the galactic plane (it holds the line of flight and the horizontal at right angles to it); for a
  // destination in the disc and for circular orbits it is the galactic plane. Every map frame is drawn seen from straight
  // above it, so reach contours (sections through the line of flight), rings and the plan's isochrone through the destination
  // all lie in it. Picking a new destination swings the plane round to the new one over 0.9 s (a true rotation).
  function mapPlaneTarget() {
    if (S.mode !== 'transit') return [0, 0, 1];
    const o = byKey.get(S.sel); if (!o || !(len(o.p) > 0)) return [0, 0, 1];
    const m = norm(o.p), h = Math.hypot(m[0], m[1]);
    const e2 = h > 1e-9 ? [-m[1] / h, m[0] / h, 0] : [0, 1, 0];   // horizontal, at right angles to the line of flight
    return norm(cross(m, e2));
  }
  function mapAxes(N) {   // galactic x and y turned by the smallest rotation that takes z to the plane's normal N
    const c = Math.max(-1, Math.min(1, N[2]));
    if (c > 1 - 1e-15) return { EX: [1, 0, 0], EY: [0, 1, 0], EN: [0, 0, 1] };
    const k = norm([-N[1], N[0], 0]), s = Math.sqrt(1 - c * c);
    const turn = (v) => { const kv = cross(k, v), kd = dot(k, v); return [v[0] * c + kv[0] * s + k[0] * kd * (1 - c), v[1] * c + kv[1] * s + k[1] * kd * (1 - c), v[2] * c + kv[2] * s + k[2] * kd * (1 - c)]; };
    return { EX: turn([1, 0, 0]), EY: turn([0, 1, 0]), EN: N.slice() };
  }
  const slerp3 = (a, b, t) => { const d = Math.max(-1, Math.min(1, dot(a, b))), om = Math.acos(d); if (om < 1e-12) return b.slice(); const sa = Math.sin((1 - t) * om) / Math.sin(om), sb = Math.sin(t * om) / Math.sin(om); return norm([a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb]); };
  const MAPP = { cur: null, to: null, from: null, t0: 0 };
  function mapPlaneStep() {   // advance the displayed plane toward the target; true while it is still turning
    const tgt = mapPlaneTarget();
    if (!MAPP.cur) { MAPP.cur = tgt; MAPP.to = tgt; return false; }
    if (dot(MAPP.to, tgt) < 1 - 1e-14) { MAPP.from = MAPP.cur.slice(); MAPP.to = tgt; MAPP.t0 = performance.now(); }
    if (!MAPP.from) return false;
    const f = reduce ? 1 : Math.min(1, (performance.now() - MAPP.t0) / 900);
    if (f >= 1) { MAPP.cur = MAPP.to.slice(); MAPP.from = null; return false; }
    MAPP.cur = slerp3(MAPP.from, MAPP.to, ease(f)); return true;
  }
  const mapTilt = (N) => Math.acos(Math.max(-1, Math.min(1, N[2]))) / D2R;
  const projParams = () => ({ view: S.view, up: S.up, radius: S.radius, zoom: S.zoom, rings: S.rings, fut: S.fut, mk: MV.k, mu: [MV.ux, MV.uy],
    nrm: MAPP.cur || mapPlaneTarget(), c3: S.c3, az: S.az3, el: S.el3 });
  function seatScale() { const t = seatYears(2.5e6) * 1.06, step = niceStep(t, 5); return { tmax: Math.ceil(t / step) * step, step }; }
  function makeProj(pp, st, B) {
    const W = MAPW, cx = W / 2, cy = W / 2, R = W / 2 - 22;
    // zoom and pan: k magnifies about the canvas centre; (ux, uy) is the unzoomed chart point (px from its centre) shown there
    const k = pp.mk || 1, ux = (pp.mu ? pp.mu[0] : 0) * R, uy = (pp.mu ? pp.mu[1] : 0) * R, ox = cx - k * ux, oy = cy - k * uy;
    const hx = W / 2 / k, vmin = Math.hypot(Math.max(0, Math.abs(ux) - hx), Math.max(0, Math.abs(uy) - hx)), vmax = Math.hypot(Math.abs(ux) + hx, Math.abs(uy) + hx);
    const AX = mapAxes(pp.nrm || [0, 0, 1]), EX = AX.EX, EY = AX.EY, EN = AX.EN, c3 = !!pp.c3, sEl = c3 ? Math.sin(pp.el) : 1, cEl = c3 ? Math.cos(pp.el) : 0;
    const head = Math.atan2(dot(st.v, EY), dot(st.v, EX));
    const rot = (pp.view !== 'origin' && pp.up === 'head' ? head : 0) + (c3 ? pp.az : 0);
    const O = pp.view === 'origin' ? (S.mode === 'transit' ? [0, 0, 0] : st.L.centre) : st.X;
    const ship = pp.view === 'ship', EP = Math.exp(st.phi), EM = Math.exp(-st.phi);
    // the ship frame's "now": where each object (at rest in the galaxy) is at this instant of your momentary rest frame.
    // Boost (dt, dx) by your velocity and keep t' = 0: dt = beta dx_par, so x'_par = dx_par / gamma and x'_perp = dx_perp.
    const nowV = pp.view === 'now' && st.phi > 0 ? st.v : null, nowK = nowV ? 1 / Math.cosh(st.phi) - 1 : 0;
    const rings = [];
    let rf;
    // ring labels: "seen N yr ago" only for the relay station at rest here (galactic frame, centred on you), whose clock really
    // waited that long; elsewhere light-years. In the ship frame "as seen" a ring is how far away a star looks: where its light
    // left it in your rest frame, which its apparent size confirms (aberration scales angular sizes by 1/D). Its light age in
    // that frame is the same number, but "N yr ago" there would read as your onboard clock, which it is not.
    const ageWord = pp.view === 'gal' ? 'galactic' : null;
    // ring density: Off / Sparse / Normal / Dense / Very dense; at most ~8 labels, counted from the outermost ring
    const dens = pp.rings || 'normal', linT = { sparse: 2, normal: 4, dense: 8, vdense: 16 }[dens] || 0, seatT = { sparse: 3, normal: 5, dense: 10, vdense: 20 }[dens] || 0;
    const pushSet = (vals, rOf, labOf) => { const every = Math.max(1, Math.ceil(vals.length / 8));
      vals.forEach((v, k) => { const major = (vals.length - 1 - k) % every === 0; rings.push({ r: rOf(v), v, label: major ? labOf(v) : '', minor: !major }); }); };
    let ringR = null;   // radius (unscaled px) of the ring of value v
    if (pp.radius === 'seat') {
      const sc = seatScale(); rf = (d) => seatYears(d) / sc.tmax * R; ringR = (t) => t / sc.tmax * R;
      if (seatT) { const step = niceStep(sc.tmax / k, seatT), t1 = vmax / R * sc.tmax, vals = []; for (let t = Math.max(step, Math.ceil(vmin / R * sc.tmax / step) * step); t <= t1 + 1e-9 && vals.length < 300; t += step) vals.push(t); pushSet(vals, (t) => t / sc.tmax * R, (t) => `${num(t, 3)} ship-yr`); }
    } else if (pp.radius === 'log') {
      rf = (d) => R * (Math.log10(Math.max(d, Math.pow(10, LOG0))) - LOG0) / (LOG1 - LOG0);
      if (dens !== 'off') {
        const mant = dens === 'vdense' || k >= 8 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : dens === 'dense' || k >= 3 ? [1, 2, 5] : [1];
        for (let e = 0; e <= 9; e += dens === 'sparse' && k < 3 ? 2 : 1) for (const m of mant) {
          const v = m * Math.pow(10, e); if (v > Math.pow(10, LOG1)) continue;
          rings.push({ r: rf(v), v, label: m === 1 ? (ageWord ? `seen ${decLabel(e, 'yr')} ago` : decLabel(e, 'ly')) : '', minor: m !== 1 });
        }
      }
    } else {
      rf = (d) => d / pp.zoom * R;
      if (linT) { const step = niceStep(pp.zoom / k, linT), r1 = vmax / R * pp.zoom, vals = []; for (let r = Math.max(step, Math.ceil(vmin / R * pp.zoom / step) * step); r <= r1 * 1.0001 && vals.length < 300; r += step) vals.push(r); pushSet(vals, (v) => v / pp.zoom * R, (v) => ageWord ? `seen ${siF(v, 'yr')} ago` : siF(v, 'ly')); }
    }
    const out = { x: 0, y: 0, r: 0, D: 1, dist: 0, h: 0, rho: 0, fx: 0, fy: 0 };
    // Every frame is drawn from straight above the galactic plane: bearing and radius both come from the position along the
    // plane, and the height above or below it is dropped (kept in out.h for the height-as-brightness option). The first
    // version used the 3D distance as the radius with a planar bearing, so a star 50 ly above Earth plotted beyond Earth on
    // the far side from you, and on a circular orbit round Earth such stars swung round it once a lap. The ship-years radius
    // keeps the 3D distance: it is a travel time, on a map centred on a fixed point.
    function projXYZ(x, y, z) {
      let qx = x - O[0], qy = y - O[1], qz = z - O[2], dist, D = 1, rho, h;
      if (ship) {
        const Rr = Math.sqrt(qx * qx + qy * qy + qz * qz);
        if (Rr === 0) { out.x = out.fx = ox; out.y = out.fy = oy; out.r = 0; out.D = 1; out.dist = 0; out.h = 0; return out; }
        const a = (qx * B.f[0] + qy * B.f[1] + qz * B.f[2]) / Rr, br = (qx * B.r[0] + qy * B.r[1] + qz * B.r[2]) / Rr, bu = (qx * B.u[0] + qy * B.u[1] + qz * B.u[2]) / Rr;
        const s = Math.hypot(br, bu), th = Math.atan2(s, a), thp = 2 * Math.atan(EM * Math.tan(th / 2));
        const ch = Math.cos(th / 2), sh = Math.sin(th / 2); D = EP * ch * ch + EM * sh * sh;
        const k = s > 0 ? Math.sin(thp) / s : 0, fp = Math.cos(thp), rp = br * k, up = bu * k;
        dist = Rr * D;   // the aberrated direction, scaled to where its light left it in your rest frame
        qx = (fp * B.f[0] + rp * B.r[0] + up * B.u[0]) * dist; qy = (fp * B.f[1] + rp * B.r[1] + up * B.u[1]) * dist; qz = (fp * B.f[2] + rp * B.r[2] + up * B.u[2]) * dist;
      } else {
        if (nowV) { const c2 = (qx * nowV[0] + qy * nowV[1] + qz * nowV[2]) * nowK; qx += c2 * nowV[0]; qy += c2 * nowV[1]; qz += c2 * nowV[2]; }
        dist = Math.sqrt(qx * qx + qy * qy + qz * qz);
      }
      const u = qx * EX[0] + qy * EX[1] + qz * EX[2], wv = qx * EY[0] + qy * EY[1] + qz * EY[2]; h = qx * EN[0] + qy * EN[1] + qz * EN[2]; rho = Math.hypot(u, wv);
      const bear = Math.atan2(wv, u) - rot;
      if (!c3) { const r = rf(pp.radius === 'seat' ? dist : rho); out.x = out.fx = ox - k * r * Math.sin(bear); out.y = out.fy = oy - k * r * Math.cos(bear); out.r = r; }
      else {   // 3D: each point keeps its direction at the scaled radius rf(distance); an orthographic camera tilted el above the map plane
        const f = dist > 0 ? rf(dist) / dist : 0, a = f * rho * Math.cos(bear), cq = f * rho * Math.sin(bear), hh = f * h;
        out.x = out.fx = ox - k * cq; out.y = oy - k * (a * sEl + hh * cEl); out.fy = oy - k * a * sEl; out.r = f * rho; }
      out.D = D; out.dist = dist; out.h = h; out.rho = rho; return out;
    }
    // Ship frame, outside view: galactic positions around you (as the galactic frame centred on you), with the ship's own
    // light-age contours. A source in direction theta from your velocity at galactic light age R has light age R D in your
    // rest frame, so the contour of age A is R = A / D(theta): an ellipse with you at a focus, eccentricity beta,
    // semi-major gamma A along your motion and semi-minor A. Drawn in the galactic plane through you.
    // any ring value drawn at bearing ps in the map plane: circles here (the galactic frame's light-age and future contours are
    // circles), the ship's ellipses on the outside view. Transitions move every ring point by point from one view to the next.
    if (!ringR) ringR = rf;
    let ringAt = (v, ps) => { const rr = ringR(v), bear = ps - rot; return { x: ox - k * rr * Math.sin(bear), y: oy - k * rr * Math.cos(bear) * sEl }; };
    if (pp.view === 'out') {
      rings.length = 0;
      const vh = st.phi > 0 ? st.v : [1, 0, 0], G = Math.cosh(st.phi), Ep = Math.exp(st.phi), Em = Math.exp(-st.phi);
      const Dof = (c) => 0.5 * (Ep * (1 + c) + Em * (1 - c));   // gamma (1 + beta cos theta), stably
      // sg = +1: the past cone (light reaching you now is A old). sg = -1: the future cone. A signal sent now reaches a source at
      // galactic distance R at galactic time +R; in your rest frame that event is at t' = R gamma (1 - beta cos theta), so the
      // contour of arrival time A is the past ellipse mirrored front to back (stretched ahead, squeezed astern).
      const vX = dot(vh, EX), vY = dot(vh, EY);   // in the map plane: directions cos(ps) EX + sin(ps) EY
      const at = (A, ps, sg = 1) => { const cp = Math.cos(ps), sp = Math.sin(ps), Rr = A / Dof(sg * (cp * vX + sp * vY)), d3 = [EX[0] * cp + EY[0] * sp, EX[1] * cp + EY[1] * sp, EX[2] * cp + EY[2] * sp], a = projXYZ(st.X[0] + d3[0] * Rr, st.X[1] + d3[1] * Rr, st.X[2] + d3[2] * Rr); return { ps, x: a.x, y: a.y }; };
      const off = (u, v) => (u.x < -40 && v.x < -40) || (u.x > W + 40 && v.x > W + 40) || (u.y < -40 && v.y < -40) || (u.y > W + 40 && v.y > W + 40);
      const contour = (A, sg = 1) => {   // sampled adaptively: halve the step wherever neighbours land more than 3 px apart on screen
        let list = []; for (let i = 0; i <= 96; i++) list.push(at(A, i / 96 * 2 * Math.PI, sg));
        for (let pass = 0; pass < 16 && list.length < 4000; pass++) { const out2 = [list[0]]; let added = 0;
          for (let i = 1; i < list.length; i++) { const u = list[i - 1], v = list[i]; if (!off(u, v) && Math.hypot(u.x - v.x, u.y - v.y) > 3 && v.ps - u.ps > 1e-12) { out2.push(at(A, (u.ps + v.ps) / 2, sg)); added++; } out2.push(v); }
          list = out2; if (!added) break; }
        return list; };
      const hv = Math.hypot(vX, vY) > 1e-9 ? Math.atan2(vY, vX) : 0;
      const psU = Math.atan2(-0.643, -0.766) + rot;   // the bearing of the circles' label spot (down and right on screen), so labels stagger
      const labsOf = (A) => [psU, hv + Math.PI / 2, hv - Math.PI / 2, hv].map(ps => { const q2 = at(A, ps); return [q2.x, q2.y]; });   // then abeam (R = A / gamma), then ahead
      // future labels: up and right on screen, then up and left, then straight ahead; never abeam, where the past label of the same age sits
      const psF = Math.atan2(-0.643, 0.766) + rot, psFL = Math.atan2(0.643, 0.766) + rot;
      const labsF = (A) => [psF, psFL, hv].map(ps => { const q2 = at(A, ps, -1); return [q2.x, q2.y]; });
      const vals = [];
      if (pp.radius === 'log') {
        if (dens !== 'off') { const mant = dens === 'vdense' || k >= 8 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : dens === 'dense' || k >= 3 ? [1, 2, 5] : [1], sh = st.phi / Math.LN10;
          // from the age whose front tip (A / gamma(1 + beta) = A e^-phi) clears the 0.1 ly centre, to the one whose tip reaches 10 Gly
          for (let e2 = Math.ceil(LOG0 + sh), eTop = LOG1 + Math.floor(sh); e2 <= eTop; e2 += dens === 'sparse' && k < 3 ? 2 : 1) for (const m of mant) vals.push({ A: m * Math.pow(10, e2), label: m === 1 ? `${decLabel(e2, 'yr')} old` : '', minor: m !== 1 }); }
      } else if (linT) {
        const r1 = vmax / R * pp.zoom; let step = niceStep(G * pp.zoom / k, linT); const Amax = Ep * r1;
        while (Amax / step > 120) step *= 2;
        const list2 = []; for (let A = step; A <= Amax * 1.0001; A += step) list2.push(A);
        const every = Math.max(1, Math.ceil(list2.length / 8)); list2.forEach((A, i) => { const major = (list2.length - 1 - i) % every === 0; vals.push({ A, label: major ? `${siF(A, 'yr')} old` : '', minor: !major }); });
      }
      for (const v of vals) rings.push({ r: 1, v: v.A, pts: contour(v.A), labs: v.label ? labsOf(v.A) : [], label: v.label, minor: v.minor });
      ringAt = (A, ps, fut) => at(A, ps, fut ? -1 : 1);
      if (pp.fut) for (const v of vals) rings.push({ r: 1, v: v.A, fut: true, pts: contour(v.A, -1), labs: v.label ? labsF(v.A) : [], label: v.label ? `+${v.label.replace(/ old$/, '')}` : '', minor: v.minor });
    }
    return { cx, cy, R, rings, projXYZ, rot, O, ship, pp, ox, oy, k, EX, EY, EN, c3, sEl, ringAt, unit: pp.radius === 'seat' ? 'seat' : 'ly' };
  }
  const ease = (f) => f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
  let MB = null;
  function mapBuffer(w, h) { if (!MB || MB.w !== w || MB.h !== h) MB = { w, h, buf: new Float32Array(w * h * 3), img: mctx.createImageData(w, h) }; else MB.buf.fill(0); return MB; }
  function addPx(B, x, y, k, v) { const xi = x | 0, yi = y | 0; if (xi < 0 || yi < 0 || xi >= B.w || yi >= B.h) return; const i = (yi * B.w + xi) * 3; B.buf[i] += LUT[k] * v; B.buf[i + 1] += LUT[k + 1] * v; B.buf[i + 2] += LUT[k + 2] * v; }
  function discPx(B, x, y, k, v, rad) {
    if (rad <= 0.9) { addPx(B, x, y, k, v); return; }
    const n = Math.ceil(rad), R2 = rad * rad;
    for (let dx = -n; dx <= n; dx++) for (let dy = -n; dy <= n; dy++) { const d2 = dx * dx + dy * dy; if (d2 <= R2) addPx(B, x + dx, y + dy, k, v * (1 - 0.6 * d2 / R2)); }
  }
  function blitBuf(ctx, B) {
    const d = B.img.data, n = B.w * B.h, buf = B.buf;
    for (let i = 0, j = 0, q = 0; i < n; i++, j += 3, q += 4) { d[q] = 255 * (1 - Math.exp(-buf[j])); d[q + 1] = 255 * (1 - Math.exp(-buf[j + 1])); d[q + 2] = 255 * (1 - Math.exp(-buf[j + 2])); d[q + 3] = 255; }
    ctx.putImageData(B.img, 0, 0);
  }
  function sizeCanvas(cv, aspect) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 600, h = Math.round(w / aspect);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    return { w, h, dpr };
  }
  // ---- reach from here: where a go-flip-burn at drive a can leave you at rest, n ship-years from now.
  // The family: burn on a fixed heading e (fixed in your current rest frame, so a straight hyperbolic burn there) for t1,
  // then flip and brake straight to rest in the galaxy. Total ship time t1 + phi1/a, phi1 the rapidity after the first burn;
  // it never decreases with t1 (|d phi/d tau| <= a), so t1 follows by bisection. At rest this is the plain flip-and-burn
  // (rings of the ship-years radius); along your velocity it is the time-optimal bang-bang; off-axis it is a lower bound on reach.
  // The overlay draws the reach set's section through your line of flight. At rest any heading would do, but the section
  // must contain the chart's centre (the chart plots bearing and 3D distance from it): so use the ride's heading, which
  // runs back through the launch point. (A fixed x heading put the section 2.6 ly above Earth on arrival at Procyon,
  // which is 13 deg out of the galactic plane, and bit a 2.6 ly hole out of every contour around Earth.)
  function reachState(st) {
    const v = st.v && len(st.v) > 0 ? norm(st.v) : [1, 0, 0], z = cross([0, 0, 1], v), e2 = len(z) > 1e-9 ? norm(z) : [0, 1, 0];
    return { X: st.X, v, e2, phi: st.phi, g0: Math.cosh(st.phi), gb0: Math.sinh(st.phi), a: S.g * G_LY };
  }
  function reachAS(R, n, ps) {   // end point for heading angle ps (0 = straight on) within budget n, as [along v, along e2] from you; null if n < the stopping time
    return N.reach(R.phi, R.a, n, ps);
  }
  function reachPoint(R, n, ps) { const r = reachAS(R, n, ps); return r && add3(R.X, add3(scl(R.v, r[0]), scl(R.e2, r[1]))); }
  // One contour, sampled adaptively: the heading step is halved wherever neighbouring points land more than 2.5 px apart on
  // screen. In the ship frame (and at high gamma in any frame) a sliver of headings near straight back sweeps the image round
  // the whole sky, so uniform sampling would draw chords. The set is mirror-symmetric about the velocity, so half is computed.
  function reachCurve(R, n, toScreen, w) {
    const pt = (ps) => { const r = reachAS(R, n, ps); if (!r) return null;
      return { ps, a: toScreen(add3(R.X, add3(scl(R.v, r[0]), scl(R.e2, r[1])))), b: toScreen(add3(R.X, add3(scl(R.v, r[0]), scl(R.e2, -r[1])))) }; };
    let list = []; for (let k = 0; k <= 48; k++) { const q2 = pt(k / 48 * Math.PI); if (!q2) return null; list.push(q2); }
    const off = (u, v) => (u.x < -40 && v.x < -40) || (u.x > w + 40 && v.x > w + 40) || (u.y < -40 && v.y < -40) || (u.y > w + 40 && v.y > w + 40);
    const need = (u, v) => !off(u, v) && Math.hypot(u.x - v.x, u.y - v.y) > 2.5;
    for (let pass = 0; pass < 40 && list.length < 2400; pass++) {
      const out = [list[0]]; let added = 0;
      for (let i = 1; i < list.length; i++) { const u = list[i - 1], v = list[i];
        if ((need(u.a, v.a) || need(u.b, v.b)) && v.ps - u.ps > 1e-12) { out.push(pt((u.ps + v.ps) / 2)); added++; }
        out.push(v); }
      list = out; if (!added) break;
    }
    return list.map(q2 => q2.a).concat(list.slice().reverse().map(q2 => q2.b));
  }
  // Stroke a polyline clipped to a rectangle (Liang-Barsky per segment). Off-screen parts of a contour can be millions of
  // pixels long, and the canvas then gives up dashing the whole path and strokes it solid; clipping keeps the dashes.
  function strokeClipped(ctx, pts, x0, y0, x1, y1) {
    let pen = null; ctx.beginPath();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y; let t0 = 0, t1 = 1, ok = true;
      for (const [pp, qq] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]]) {
        if (pp === 0) { if (qq < 0) { ok = false; break; } continue; }
        const r = qq / pp; if (pp < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; } }
      if (!ok || !(isFinite(a.x) && isFinite(b.x) && isFinite(a.y) && isFinite(b.y))) { pen = null; continue; }
      const sx = a.x + t0 * dx, sy = a.y + t0 * dy, ex = a.x + t1 * dx, ey = a.y + t1 * dy;
      if (!pen || Math.abs(pen.x - sx) > 1e-6 || Math.abs(pen.y - sy) > 1e-6) ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey); pen = { x: ex, y: ey };
    }
  }
  const tauFB = (d, a) => d <= 0 ? 0 : N.trip(d, a / G_LY, Infinity, 0, false).tau;   // non-stop flip-and-burn from rest
  // Dynamic density: budgets chosen so that contours cross three rays from the ship (ahead, abeam, astern) at evenly spaced
  // screen distances out to the map's edge, at every stage of the ride. Each ray's crossing distance grows with the budget,
  // so each target is a bisection in n. Astern uses the signed distance: small budgets end ahead of you (you cannot stop sooner).
  // The maps are seen from straight above the galactic plane, so the overlay is the reach set's section by the galactic plane
  // through you. The set is symmetric about your velocity v: a heading at angle ps from v ends at a(ps) along v and s(ps) off it,
  // in the plane of v and that heading, so the surface is the meridian curve (a, s) turned round v. Its points in the plane
  // z = z_ship satisfy a v_z + s cos(alpha) e1_z = 0, with e1 = v x e2 the "up" side of v: cos(alpha) = -a v_z / (s e1_z), and
  // the two signs of sin(alpha) give the two halves. With v in the plane this is the old section through the line of flight
  // (alpha = 90 deg). A section through a tilted line of flight looked like an ellipse from above, even at rest, where the
  // reach set is a sphere (a 1 g ride to upsilon PsA, 57 deg below the plane, showed it).
  function reachSection(R, n, toScreen, w, N = [0, 0, 1]) {   // N: the map plane's normal (the plane through you, at right angles to N)
    const vz = dot(R.v, N), c1 = Math.sqrt(Math.max(0, 1 - vz * vz)); if (c1 < 1e-9) return reachCurve(R, n, toScreen, w);
    const e2N = norm(cross(N, R.v));
    if (Math.abs(vz) < 1e-12 && Math.abs(dot(e2N, R.e2)) > 1 - 1e-9) return reachCurve(R, n, toScreen, w);   // the plane holds the line of flight
    if (!reachAS(R, n, 0)) return null;
    const e1 = cross(R.v, e2N), f = (ps) => { const r = reachAS(R, n, ps); return r[1] * c1 - Math.abs(r[0] * vz); };
    const M = 360, fs = []; for (let i = 0; i <= M; i++) fs.push(f(i / M * Math.PI));
    let i0 = fs.findIndex(v => v >= 0), i1 = M - [...fs].reverse().findIndex(v => v >= 0);
    if (i0 < 0) return null;   // the plane through you misses the reach set
    const edge = (a, b) => { let lo = a, hi = b; const fa = f(a) >= 0; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if ((f(m) >= 0) === fa) lo = m; else hi = m; } return fa ? lo : hi; };
    const ps0 = i0 > 0 ? edge((i0 - 1) / M * Math.PI, i0 / M * Math.PI) : 0, ps1 = i1 < M ? edge(i1 / M * Math.PI, (i1 + 1) / M * Math.PI) : Math.PI;
    const pt = (ps, sg) => { const [a, s] = reachAS(R, n, ps), ca = s > 0 ? Math.max(-1, Math.min(1, -a * vz / (s * c1))) : 0, sa = sg * Math.sqrt(1 - ca * ca);
      return { ps, a: toScreen(add3(R.X, add3(scl(R.v, a), add3(scl(e1, s * ca), scl(e2N, s * sa))))) }; };
    const off = (u, v) => (u.x < -40 && v.x < -40) || (u.x > w + 40 && v.x > w + 40) || (u.y < -40 && v.y < -40) || (u.y > w + 40 && v.y > w + 40);
    const branch = (sg) => {
      let list = []; for (let k = 0; k <= 64; k++) list.push(pt(ps0 + (ps1 - ps0) * k / 64, sg));
      for (let pass = 0; pass < 40 && list.length < 2400; pass++) { const out = [list[0]]; let added = 0;
        for (let i = 1; i < list.length; i++) { const u = list[i - 1], v = list[i]; if (!off(u.a, v.a) && Math.hypot(u.a.x - v.a.x, u.a.y - v.a.y) > 2.5 && v.ps - u.ps > 1e-12) { out.push(pt((u.ps + v.ps) / 2, sg)); added++; } out.push(v); }
        list = out; if (!added) break; }
      return list.map(q2 => q2.a); };
    return branch(1).concat(branch(-1).reverse());
  }
  function reachBudgetsDyn(R, toScreen, w, K) {
    const tb = R.phi / R.a, sq = toScreen(R.X), out = [];
    if (!(sq.x > 0 && sq.y > 0 && sq.x < w && sq.y < w)) return null;
    const S0 = toScreen(reachPoint(R, tb * (1 + 1e-12) + 1e-12, 0)), ah = [S0.x - sq.x, S0.y - sq.y], ahl = Math.hypot(ah[0], ah[1]);
    const edge = (dx, dy) => { const L2 = Math.hypot(dx, dy); if (!(L2 > 0)) return 0; const ux = dx / L2, uy = dy / L2; let t = Infinity;
      if (ux > 0) t = Math.min(t, (w - sq.x) / ux); if (ux < 0) t = Math.min(t, -sq.x / ux); if (uy > 0) t = Math.min(t, (w - sq.y) / uy); if (uy < 0) t = Math.min(t, -sq.y / uy); return t; };
    const rays = [
      { ps: 0, f: (n) => { const P = toScreen(reachPoint(R, n, 0)); return Math.hypot(P.x - sq.x, P.y - sq.y); } },
      { ps: Math.PI / 2, f: (n) => { const P = toScreen(reachPoint(R, n, Math.PI / 2)); return Math.hypot(P.x - sq.x, P.y - sq.y); } },
      { ps: Math.PI, f: (n) => { const P = toScreen(reachPoint(R, n, Math.PI)); return ahl > 0.5 ? -((P.x - sq.x) * ah[0] + (P.y - sq.y) * ah[1]) / ahl : Math.hypot(P.x - sq.x, P.y - sq.y); } }];
    for (const ray of rays) {
      let nh = tb + 1, k2 = 0; while (ray.f(nh) < 40 && k2++ < 40) nh = tb + 2 * (nh - tb);   // a budget that reaches 40 px, for the ray's direction
      const P = toScreen(reachPoint(R, nh, ray.ps)), De = ray.ps === Math.PI && ahl > 0.5 ? edge(-ah[0], -ah[1]) : edge(P.x - sq.x, P.y - sq.y);
      const f0 = ray.f(tb * (1 + 1e-12) + 1e-12);
      for (let k = 1; k <= K; k++) {
        const r = De * k / (K + 0.6); if (!(r > f0 + 10)) continue;
        let lo = tb, hi = tb + 1, g = 0; while (ray.f(hi) < r && g++ < 60) hi = tb + 2 * (hi - tb);
        if (ray.f(hi) < r) continue;
        for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; if (ray.f(m) < r) lo = m; else hi = m; }
        out.push((lo + hi) / 2);
      }
    }
    out.sort((a2, b2) => a2 - b2);
    return out.filter((n, i) => i === 0 || (n - out[i - 1]) > 0.004 * (n - tb) + 1e-9);
  }
  function reachBudgets(st, R) {
    const a = R.a, tb = R.phi / a, out = [];
    if (S.radius === 'log') {
      for (const m of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) { const d = 2 / a * (Math.cosh(a * m / 2) - 1); if (d > 0.1 && d < 1e10) out.push(tb + m); }
    } else {
      const rv = S.radius === 'seat' ? null : S.zoom / MV.k;
      if (S.radius === 'seat') { const T = seatScale().tmax / MV.k, step = niceStep(T, 5); for (let m = step; m <= 1.4 * T && out.length < 8; m += step) out.push(tb + m); }
      else { const n0 = tb + tauFB(0.1 * rv, a), n1 = tb + tauFB(1.4 * rv, a), step = niceStep(n1 - n0, 6); for (let n = Math.ceil(n0 / step) * step; n <= n1 && out.length < 8; n += step) if (n > tb) out.push(n); }
    }
    return out.slice(0, 10);
  }
  function drawMap() {
    if (!PANEL.chart) { TR = null; return; }
    const { w, dpr } = sizeCanvas(map, 1); MAPW = w;
    const st = seat(S.tau), B = basis(st), list = visibleSet(), turning = mapPlaneStep();
    const Pn = makeProj(projParams(), st, B);
    let Po = null, e = 1;
    if (TR) { const f = reduce ? 1 : Math.min(1, (performance.now() - TR.t0) / TR.dur); e = ease(f); if (f >= 1) TR = null; else Po = makeProj(TR.from, st, B); }
    const place = (x, y, z, res) => {
      const a = Pn.projXYZ(x, y, z); res.x = a.x; res.y = a.y; res.r = a.r; res.D = a.D; res.dist = a.dist; res.h = a.h; res.rho = a.rho; res.fx = a.fx; res.fy = a.fy;
      if (Po) { const b = Po.projXYZ(x, y, z); res.x = b.x + (res.x - b.x) * e; res.y = b.y + (res.y - b.y) * e; res.r = b.r + (res.r - b.r) * e; res.D = b.D + (res.D - b.D) * e; res.h = b.h + (res.h - b.h) * e;
        res.fx = b.fx + (res.fx - b.fx) * e; res.fy = b.fy + (res.fy - b.fy) * e; }
      return res;
    };
    const Bf = mapBuffer(map.width, map.height), q = { x: 0, y: 0, r: 0, D: 1, dist: 0, h: 0, rho: 0 }, R = Pn.R, cx = Pn.cx, cy = Pn.cy;
    // Brightness by height off the plane (option): full near the plane through the map's centre, dimmer above or below it.
    // The scale is an eighth of the view's radius on a linear map, and a quarter of the star's distance along the plane otherwise.
    const byH = S.depth === 'height', hEdge = S.radius === 'lin' ? S.zoom / MV.k / 8 : 0;
    const hW = (a) => { if (!byH) return 1; const sc = hEdge || Math.max(0.05, 0.25 * a.rho), u = a.h / sc; return Math.max(0.05, 1 / (1 + u * u)); };
    // seeded galaxies: one faint pixel each, real colour (Doppler-shifted in the ship frame)
    if (S.proc) {
      const P = PROC, mwI = 0.32 * Math.sqrt(60000 / P.NMW);
      for (let i = 0; i < P.N; i++) {
        place(P.X[i], P.Y[i], P.Z[i], q);
        if (q.x < -1 || q.y < -1 || q.x > w + 1 || q.y > w + 1) { PSX[i] = NaN; continue; }
        PSX[i] = q.x; PSY[i] = q.y;
        addPx(Bf, q.x * dpr, q.y * dpr, lutIdx(P.T[i] * q.D), (P.CP[i] < 4 ? mwI : 0.22) * hW(q));
      }
    }
    // catalogue stars
    HITS = [];
    const pts = [];
    for (const o of list) {
      place(o.p[0], o.p[1], o.p[2], q);
      if (q.x < -0.5 || q.y < -0.5 || q.x > w + 0.5 || q.y > w + 0.5) {   // off the chart: major landmarks get an arrow at the edge
        if (o.land && !o.earth && !o.minor) { const dx = q.x - cx, dy = q.y - cy, t = (cx - 12) / Math.max(Math.abs(dx), Math.abs(dy)); pts.push({ o, edge: true, x: cx + dx * t, y: cy + dy * t, D: q.D }); }
        continue; }
      const wt = hW(q); pts.push({ o, x: q.x, y: q.y, D: q.D, w: wt, fx: q.fx, fy: q.fy });
      if (!o.land || o.key === 'lmc' || o.earth) {
        const rad = o.land ? 2.2 : Math.min(2.6, 0.7 + 0.45 * Math.log2(1 + (o.mass || 1)));
        discPx(Bf, q.x * dpr, q.y * dpr, lutIdx((o.T || 5800) * q.D), (o.land ? 1.6 : 1.1 + 0.25 * Math.min(4, o.mass || 1)) * wt, rad * dpr);
      }
    }
    blitBuf(mctx, Bf);
    const ctx = mctx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const col = { ink: css('--space-ink'), muted: css('--space-muted'), grid: 'rgba(150,170,190,0.22)', seat: css('--seat'), home: css('--home'), dest: css('--dest') };
    ctx.font = `10px ${css('--font-data')}`; ctx.lineWidth = 1;
    const inViewR = (x, y) => x > 2 && y > 12 && x < w - 60 && y < w - 4 && !(x > w - 100 && y < 46);
    // during a transition: each ring value in either view is drawn from its old shape to its new one, point by point (as the
    // stars and reach contours move); a ring in only one of the views fades as it moves
    const drawRingsTween = (Po2, Pn2, e2) => {
      const key = (rg) => (rg.fut ? 'f' : 'p') + rg.v, mo = new Map(Po2.rings.map(r => [key(r), r])), mn = new Map(Pn2.rings.map(r => [key(r), r]));
      const NS = 180, psL = Math.atan2(-0.643, -0.766), psF = Math.atan2(-0.643, 0.766);
      for (const kk of new Set([...mo.keys(), ...mn.keys()])) {
        const ro = mo.get(kk), rn = mn.get(kk), rg = rn || ro, fut = !!rg.fut, v = rg.v; if (v === undefined) continue;
        const al = ro && rn ? 1 : ro ? 1 - e2 : e2; if (al <= 0.01) continue;
        const pts = []; for (let i = 0; i <= NS; i++) { const ps = i / NS * 2 * Math.PI, a = Po2.ringAt(v, ps, fut), b = Pn2.ringAt(v, ps, fut); pts.push({ x: a.x + (b.x - a.x) * e2, y: a.y + (b.y - a.y) * e2 }); }
        ctx.globalAlpha = al * (rg.minor ? 0.45 : 1);
        if (fut) { ctx.strokeStyle = 'rgba(242,166,62,0.5)'; ctx.fillStyle = 'rgba(242,166,62,0.85)'; ctx.setLineDash([4, 4]); } else { ctx.strokeStyle = col.grid; ctx.fillStyle = col.muted; ctx.setLineDash([]); }
        strokeClipped(ctx, pts, -20, -20, w + 20, w + 20); ctx.stroke();
        const label = (e2 < 0.5 ? (ro || rn) : (rn || ro)).label;
        if (label) { const ps0 = fut ? psF : psL, a = Po2.ringAt(v, ps0 + Po2.rot, fut), b = Pn2.ringAt(v, ps0 + Pn2.rot, fut), lx = a.x + (b.x - a.x) * e2 + 3, ly = a.y + (b.y - a.y) * e2 - 3; if (inViewR(lx, ly)) ctx.fillText(label, lx, ly); }
      }
      ctx.setLineDash([]); ctx.strokeStyle = col.grid; ctx.fillStyle = col.muted; ctx.globalAlpha = 1;
    };
    const drawRings = (P, alpha) => { ctx.globalAlpha = alpha; ctx.strokeStyle = col.grid; ctx.fillStyle = col.muted;
      const dn = Math.hypot(Math.max(0, -P.ox, P.ox - w), Math.max(0, -P.oy, P.oy - w)), df = Math.hypot(Math.max(P.ox, w - P.ox), Math.max(P.oy, w - P.oy));
      const inView = (x, y) => x > 2 && y > 12 && x < w - 60 && y < w - 4 && !(x > w - 100 && y < 46);   // not under the zoom buttons
      for (const rg of P.rings) {
        if (rg.pts) { ctx.globalAlpha = alpha * (rg.minor ? 0.45 : 1);   // the ship's light-age ellipses; the future cone's in orange dashes
          if (rg.fut) { ctx.strokeStyle = 'rgba(242,166,62,0.5)'; ctx.fillStyle = 'rgba(242,166,62,0.85)'; ctx.setLineDash([4, 4]); }
          strokeClipped(ctx, rg.pts, -20, -20, w + 20, w + 20); ctx.stroke();
          const lp = rg.label && rg.labs.find(([x, y]) => inView(x + 3, y - 3)); if (lp) ctx.fillText(rg.label, lp[0] + 3, lp[1] - 3);
          if (rg.fut) { ctx.strokeStyle = col.grid; ctx.fillStyle = col.muted; ctx.setLineDash([]); }
          continue; }
        const rr = rg.r * P.k, ry = rr * P.sEl; if (rr <= 0 || rr < dn || ry > df) continue; ctx.globalAlpha = alpha * (rg.minor ? 0.45 : 1); ctx.beginPath(); if (P.c3) ctx.ellipse(P.ox, P.oy, rr, ry, 0, 0, 2 * Math.PI); else ctx.arc(P.ox, P.oy, rr, 0, 2 * Math.PI); ctx.stroke();
        if (!rg.label) continue;
        let lx = P.ox + rr * 0.643 + 3, ly = P.oy + ry * 0.766 - 3;   // the usual spot, else where the ring crosses toward the middle of the view
        if (!inView(lx, ly)) { const a = Math.atan2((cy - P.oy) / Math.max(1e-6, P.sEl), cx - P.ox); lx = P.ox + rr * Math.cos(a) + 3; ly = P.oy + ry * Math.sin(a) - 3; }
        if (inView(lx, ly)) ctx.fillText(rg.label, lx, ly); }
      ctx.globalAlpha = 1; };
    if (Po && Po.unit === Pn.unit) drawRingsTween(Po, Pn, e);   // the same units: rings move and rescale
    else { if (Po) drawRings(Po, 1 - e); drawRings(Pn, e); }   // ship-years to light age (different units): a cross-fade
    // loop ring and the approach arc of the followed source
    if (S.mode === 'loop') {
      const L = st.L;
      ctx.strokeStyle = col.seat; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.beginPath();
      for (let i = 0; i <= 240; i++) { const al = i / 240 * 2 * Math.PI; place(L.centre[0] + L.r * Math.cos(al), L.centre[1] + L.r * Math.sin(al), 0, q); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
      ctx.stroke(); ctx.setLineDash([]);
      const o = byKey.get(S.loopSel);
      if (o) { ctx.strokeStyle = col.dest; ctx.lineWidth = 4; ctx.globalAlpha = 0.6; ctx.beginPath(); let pen = false;
        for (let i = 0; i <= 360; i++) { const al = i / 360 * 2 * Math.PI, X = [L.centre[0] + L.r * Math.cos(al), L.centre[1] + L.r * Math.sin(al), 0], v = [-Math.sin(al), Math.cos(al), 0];
          const appr = dot(sub(o.p, X), v) > 0; place(X[0], X[1], X[2], q); if (appr) { pen ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); pen = true; } else pen = false; }
        ctx.stroke(); ctx.globalAlpha = 1; }
    }
    // reach from here (go-flip-burn isochrones, n ship-years from now), drawn through the same projection as the stars
    if (S.reach !== 'off') {
      const R = reachState(st), toS = (P) => { const r = place(P[0], P[1], P[2], { ...q }); return { x: r.x, y: r.y }; }, green = 'rgba(126,214,160,0.85)';
      const K = { off: 3, sparse: 2, normal: 3, dense: 5, vdense: 7 }[S.rings] || 3, dyn = S.reach === 'dyn' ? reachBudgetsDyn(R, toS, w, K) : null;
      const budgets = (dyn || reachBudgets(st, R)).map(n => ({ n }));
      if (S.mode === 'transit' && st.tau < st.p.tau && S.stops === 0 && !isFinite(S.cap) && !st.p.rt) { const rem = st.p.tau - st.tau; if (rem > R.phi / R.a + 1e-9) { for (let i2 = budgets.length - 1; i2 >= 0; i2--) if (Math.abs(budgets[i2].n - rem) < 0.02 * rem) budgets.splice(i2, 1); budgets.push({ n: rem, plan: true }); } }
      {   // for the Debug panel: how many contours cross the ray astern of you inside the chart
        const sq = toS(R.X), S0 = R.phi > 0 ? toS(add3(R.X, scl(R.v, 2 * Math.sinh(R.phi / 2) ** 2 / R.a))) : null, ah = S0 ? [S0.x - sq.x, S0.y - sq.y] : null, al = ah ? Math.hypot(ah[0], ah[1]) : 0;
        let behind = 0; for (const B2 of budgets) { const P = reachPoint(R, B2.n, Math.PI); if (!P) continue; const E = toS(P), d = al > 0.5 ? -((E.x - sq.x) * ah[0] + (E.y - sq.y) * ah[1]) / al : Math.hypot(E.x - sq.x, E.y - sq.y);
          if (d > 5 && E.x >= 0 && E.y >= 0 && E.x <= w && E.y <= w) behind++; }
        LZ.reach = { count: budgets.length, behind, mode: S.reach };
      }
      ctx.font = `10px ${css('--font-data')}`;
      const rboxes = [], ns = budgets.map(B2 => B2.n).sort((a2, b2) => a2 - b2);
      let sig = 3; while (sig < 7 && ns.some((n, i) => i && num(n, sig) === num(ns[i - 1], sig))) sig++;
      for (const B2 of budgets) {
        const pts2 = reachSection(R, B2.n, toS, w, Pn.EN);
        if (!pts2 || pts2.length < 3) continue;
        ctx.strokeStyle = green; ctx.globalAlpha = B2.plan ? 0.95 : 0.7; ctx.lineWidth = B2.plan ? 1.6 : 1.2; ctx.setLineDash(B2.plan ? [] : [4, 4]); ctx.beginPath();
        strokeClipped(ctx, pts2, -20, -20, w + 20, w + 20); ctx.stroke(); ctx.setLineDash([]);
        // label: the lowest visible point of the contour, else its top-left or right-most one, avoiding earlier labels
        const text = B2.plan ? `plan: +${num(B2.n, sig)} ship-yr` : `+${num(B2.n, sig)} ship-yr`, tw = ctx.measureText(text).width;
        const vis = pts2.filter(a2 => a2.x > 4 && a2.y > 26 && a2.x < w - tw - 8 && a2.y < w - 8);
        const pick = (f) => vis.reduce((m, a2) => (!m || f(a2) > f(m) ? a2 : m), null);
        for (const lab of [pick(a2 => a2.y), pick(a2 => -a2.x - a2.y), pick(a2 => a2.x)]) {
          if (!lab) continue; const bx = { x0: lab.x + 2, y0: lab.y - 14, x1: lab.x + 6 + tw, y1: lab.y };
          if (rboxes.some(r => !(bx.x1 < r.x0 || bx.x0 > r.x1 || bx.y1 < r.y0 || bx.y0 > r.y1))) continue;
          rboxes.push(bx); ctx.fillStyle = green; ctx.globalAlpha = 1; ctx.fillText(text, lab.x + 4, lab.y - 3); break; }
        ctx.globalAlpha = 1; ctx.lineWidth = 1;
      }
      if (R.phi > 0) {   // the earliest place you can be at rest: brake now
        const Xs = add3(R.X, scl(R.v, 2 * Math.sinh(R.phi / 2) ** 2 / R.a)), sp = place(Xs[0], Xs[1], Xs[2], { ...q });
        if (sp.x > -20 && sp.y > -20 && sp.x < w + 20 && sp.y < w + 20) { ctx.strokeStyle = green; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(sp.x - 5, sp.y - 5); ctx.lineTo(sp.x + 5, sp.y + 5); ctx.moveTo(sp.x - 5, sp.y + 5); ctx.lineTo(sp.x + 5, sp.y - 5); ctx.stroke();
          ctx.fillStyle = green; ctx.fillText(`brake now: at rest here by +${num(R.phi / R.a, 3)} ship-yr`, sp.x + 8, sp.y + 12); ctx.lineWidth = 1; }
      }
    }
    // trip line (in the ship frame it is drawn from the seat to where the destination now appears)
    if (S.mode === 'transit') {
      const o = byKey.get(S.sel), a = place(0, 0, 0, { ...q }), b = place(o.p[0], o.p[1], o.p[2], { ...q });
      ctx.strokeStyle = col.seat; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    }
    // the 1+1D panel's axis, when it uses one: the line through you toward its target, in this map's projection
    const ax1 = s1AxisFn && s1AxisFn();
    if (ax1) {
      const lin = Pn.pp.radius === 'lin', Lx = lin ? 3 * Pn.pp.zoom : 0, pts1 = [];
      for (let i = -40; i <= 40; i++) { const f = i / 40, s = lin ? Math.sign(f) * Lx * Math.abs(f) ** 3 : (i === 0 ? 0 : Math.sign(f) * Math.pow(10, -2 + 11.5 * Math.abs(f))), a = place(st.X[0] + ax1.n[0] * s, st.X[1] + ax1.n[1] * s, st.X[2] + ax1.n[2] * s, { ...q }); pts1.push([a.x, a.y, i]); }
      ctx.strokeStyle = 'rgba(230,236,242,0.6)'; ctx.lineWidth = 1.1; ctx.setLineDash([2, 4]); ctx.beginPath(); pts1.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]);
      const lab = pts1.filter(([x, y, i]) => i > 0 && x > 30 && y > 30 && x < w - 160 && y < w - 20).pop();
      if (lab) { ctx.font = `11px ${css('--font-data')}`; ctx.fillStyle = 'rgba(230,236,242,0.85)'; ctx.fillText(`1+1D axis → ${ax1.name}`, lab[0] + 6, lab[1] - 6); }
    }
    // landmarks, selection, hits
    for (const it of pts) {
      const { o } = it;
      const isSel = (S.mode === 'transit' && o.key === S.sel) || (S.mode === 'loop' && o.key === S.loopSel);
      if (it.edge) { const ang = Math.atan2(it.y - cy, it.x - cx); ctx.fillStyle = col.muted; ctx.beginPath(); ctx.moveTo(it.x + 7 * Math.cos(ang), it.y + 7 * Math.sin(ang)); ctx.lineTo(it.x + 5 * Math.cos(ang + 1.6), it.y + 5 * Math.sin(ang + 1.6)); ctx.lineTo(it.x + 5 * Math.cos(ang - 1.6), it.y + 5 * Math.sin(ang - 1.6)); ctx.closePath(); ctx.fill(); }
      else if (o.wp) { ctx.strokeStyle = col.muted; ctx.globalAlpha = 0.75; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(it.x - 3.5, it.y); ctx.lineTo(it.x + 3.5, it.y); ctx.moveTo(it.x, it.y - 3.5); ctx.lineTo(it.x, it.y + 3.5); ctx.stroke(); ctx.globalAlpha = 1; }
      else if (o.land) { ctx.strokeStyle = o.earth ? col.home : col.ink; ctx.globalAlpha = 0.8; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(it.x, it.y, o.earth ? 4.5 : 5.5, 0, 2 * Math.PI); ctx.stroke(); ctx.globalAlpha = 1; }
      if (isSel) { ctx.strokeStyle = col.dest; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(it.x, it.y, 7.5, 0, 2 * Math.PI); ctx.stroke(); }
      HITS.push({ x: it.x, y: it.y, o });
    }
    // seat marker with its heading
    const sq = place(st.X[0], st.X[1], st.X[2], { ...q });
    const ahead = add3(st.X, scl(st.v, Math.max(1e-6, (Pn.pp.radius === 'lin' ? Pn.pp.zoom : 1000) * 0.04)));
    const hq = place(ahead[0], ahead[1], ahead[2], { ...q });
    ctx.strokeStyle = col.seat; ctx.lineWidth = 2.2; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(sq.x, sq.y, 6.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    const hang = Math.atan2(hq.y - sq.y, hq.x - sq.x);
    if (isFinite(hang) && Math.hypot(hq.x - sq.x, hq.y - sq.y) > 1e-6) { ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(sq.x + 14 * Math.cos(hang), sq.y + 14 * Math.sin(hang)); ctx.stroke(); }
    // labels: selected and landmarks first, then by priority (mass); skip any that overlap
    const boxes = [{ x0: sq.x - 9, y0: sq.y - 9, x1: sq.x + 9, y1: sq.y + 9 }];
    const selKey = S.mode === 'transit' ? S.sel : S.loopSel;
    const pri = (o) => o.key === selKey ? -3 : o.earth ? -2 : o.wp ? -0.5 : o.minor ? -0.8 : o.land ? -1 : o.rank;
    const cand = pts.filter(it => it.o.name || it.o.key === selKey).sort((a, b) => pri(a.o) - pri(b.o));
    let placed = 0;
    for (const it of cand) {
      const { o } = it, isSel = o.key === selKey, lw = it.w === undefined ? 1 : it.w;
      if (S.labels !== 'auto' && !isSel && (!o.land || o.wp)) continue;
      if (!isSel && !o.land && lw < 0.2) continue;
      const lab = it.edge ? `${dispName(o)} · ${siF(o.d, 'ly')}` : dispName(o);
      const stamp = isSel ? stampFor(o, st, B) : '';
      ctx.font = `${isSel || (o.land && !o.wp) ? 500 : 400} 11px ${css('--font-data')}`;
      const sl = stamp ? stamp.split('\n') : [], tw = Math.max(ctx.measureText(lab).width, ...sl.map(t => ctx.measureText(t).width * 0.92));
      const right = it.x + 10 + tw < w - 4;
      // left-aligned text, kept inside the chart even when it fits on neither side of its star
      const x0 = Math.max(4, Math.min(w - 4 - tw, right ? it.x + 9 : it.x - 9 - tw)), box = { x0: x0 - 2, y0: it.y - 12, x1: x0 + tw + 2, y1: it.y + 3 + 11 * sl.length };
      if (!isSel && boxes.some(b2 => !(box.x1 < b2.x0 || box.x0 > b2.x1 || box.y1 < b2.y0 || box.y0 > b2.y1))) continue;
      if (!isSel && (box.x0 < 0 || box.y0 < 0 || box.y1 > w)) continue;
      boxes.push(box); placed++;
      if (Pn.c3 && it.fy !== undefined && Math.abs(it.fy - it.y) > 1.5) { ctx.strokeStyle = 'rgba(150,170,190,0.4)'; ctx.globalAlpha = isSel ? 0.9 : 0.6 * (0.3 + 0.7 * lw); ctx.beginPath(); ctx.moveTo(it.x, it.y); ctx.lineTo(it.fx, it.fy); ctx.stroke(); ctx.fillStyle = 'rgba(150,170,190,0.6)'; ctx.fillRect(it.fx - 1.5, it.fy - 1.5, 3, 3); }
      ctx.fillStyle = isSel ? col.dest : o.earth ? col.home : o.wp ? col.muted : col.ink; ctx.globalAlpha = (isSel || (o.land && !o.wp) ? 1 : 0.82) * (isSel ? 1 : 0.3 + 0.7 * lw);
      ctx.textAlign = 'left'; ctx.fillText(lab, x0, it.y - 2);
      if (sl.length) { ctx.fillStyle = col.muted; ctx.font = `10px ${css('--font-data')}`; sl.forEach((t, k) => ctx.fillText(t, x0, it.y + 10 + 11 * k)); }
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      if (placed > 140) break;
    }
    if (S.mode === 'transit' && st.st && st.st.Dh < 0.05 && st.tau > 0) {
      const hp = place(0, 0, 0, { ...q });
      ctx.fillStyle = col.home; ctx.font = `500 9.5px ${css('--font-data')}`; ctx.textAlign = 'right'; ctx.fillText('HOME FROZEN', hp.x - 8, hp.y - 9); ctx.textAlign = 'left';
    }
    if (Pn.pp.radius === 'log') { ctx.fillStyle = col.muted; ctx.font = `10px ${css('--font-data')}`; ctx.fillText('LOG radius', 10, w - 10); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawBadge();
    if (TR || turning) requestAnimationFrame(drawMap);
  }
  function startTransition(mutate) { const from = projParams(); mutate(); TR = { from, t0: performance.now(), dur: 850 }; syncControls(); drawMap(); }
  // the date of the image you are seeing, on the source's own clock: the one stamp every frame agrees on (R73.3)
  function imgDate(te) {
    const T = S.mode === 'transit', ref = T ? 'launch' : 'the start of the orbit';
    return Math.abs(te) < 1e-9 ? ref : `${yrs(Math.abs(te), { dp: 1 })} ${te < 0 ? 'before' : 'after'} ${ref}`;
  }
  function stampFor(o, st, B) {
    const ob = observe(o.p, st, B, true); if (!ob) return 'you are here';
    const as = `as of ${imgDate(st.t - ob.R)}`;
    if (S.mode === 'transit' && S.view === 'origin' && S.radius === 'seat') return `${num(seatYears(o.d), 3)} ship-yr · ${as}`;
    // moving: the relay station's light age always (galactic frame: its distance now); in the ship frame also your rest frame's
    if (S.view === 'now' && st.beta > 1e-9) {   // where it is on your "now", and what its clock reads there (a convention: nothing is seen)
      const q = sub(o.p, st.X), par = dot(q, st.v), dNow = len(sub(q, scl(st.v, par * (1 - 1 / st.gamma))));
      return `${as}\nnow ${lyF(dNow)} away in your frame · its clock on your "now": ${imgDate(st.t + st.beta * par)}`;
    }
    if (st.beta > 1e-9) return `${as}\nrelay ${yrs(ob.R, { dp: 0 })} ago${S.view === 'ship' ? ` · looks ${lyF(ob.ageShip)} away` : S.view === 'out' ? ` · light ${yrs(ob.ageShip, { dp: 0 })} old in your frame` : ''}`;
    return `${as} · seen ${yrs(ob.R, { dp: 0 })} ago`;
  }
  function drawBadge() {
    const b = document.getElementById('rulerbadge');
    const rad = S.radius === 'seat' ? `ship years at ${S.g} g, ${isFinite(S.cap) ? `γ ≤ ${num(S.cap)}` : 'non-stop'} (galaxy = ${num(seatYears(1e5), 3)} ship-yr)`
      : S.view === 'out' ? `galactic distance, ${S.radius === 'log' ? 'log (0.1 ly to 10 Gly)' : `linear (edge ${siF(S.zoom / MV.k, 'ly')})`}; contours: the age of the light you receive, in your rest frame (galactic light age × D)`
      : S.view === 'now' ? (S.radius === 'log' ? 'distance now in your rest frame, log (0.1 ly to 10 Gly)' : `distance now in your rest frame, linear (edge ${siF(S.zoom / MV.k, 'ly')})`)
      : S.view === 'ship' ? `how far away it looks: where its light left, in your rest frame (galactic light age × D), ${S.radius === 'log' ? 'log (0.1 ly to 10 Gly)' : `linear (edge ${siF(S.zoom / MV.k, 'ly')})`}`
      : S.radius === 'log' ? 'light age, log (0.1 yr to 10 Gyr)' : S.view === 'origin' ? `light age, linear (${siF(S.zoom / MV.k, 'ly')})`
      : `light age, linear; rings: seen N yr ago in the galactic frame (edge ${siF(S.zoom / MV.k, 'yr')})`;
    const zm = MV.k !== 1 && S.radius !== 'lin' ? ` · zoom ×${num(MV.k, 3)}` : '', pan = MV.ux !== 0 || MV.uy !== 0 ? ' · panned' : '';
    const frame = S.view === 'origin' ? (S.mode === 'transit' ? 'Galactic frame, centred on the launch point' : 'Galactic frame, centred on the orbit centre')
      : S.view === 'gal' ? 'Galactic frame, centred on you (relay station)' : S.view === 'ship' ? 'Ship frame, as seen (what you measure aboard)'
      : S.view === 'out' ? `Ship frame, outside view (galactic positions, your light ages${S.fut ? '; orange dashes: your future light cone, when a signal sent now arrives, in your rest frame' : ''})`
      : (() => { const g = seat(S.tau).gamma; return `Ship frame, now (a convention: not seen)${g > 1 + 1e-9 ? ` · lengths along your motion ÷ ${num(g, 4)}` : ' · at rest: the galactic frame'}`; })();
    const N = MAPP.cur || mapPlaneTarget(), tilt = mapTilt(N), plane = tilt > 0.01 ? `map plane tilted ${num(tilt, 3)}° from the galactic plane to hold the line of flight` : 'map plane: the galactic plane';
    const cam = S.c3 ? ` · 3D: camera ${num(S.el3 / D2R, 2)}° above the map plane, turned ${num(((S.az3 / D2R) % 360 + 540) % 360 - 180, 3)}° (drag to turn)` : ' · seen from straight above it';
    b.textContent = `${frame} · ${plane}${cam} · radius: ${rad}${zm}${pan}${S.view !== 'origin' ? ` · ${S.up === 'head' ? 'heading up' : 'galactic centre up'}` : ''}${S.depth === 'height' ? ' · brightness: height off the plane (dim = far above or below)' : ''}`;
    document.getElementById('mapreset').hidden = !viewMoved();
  }

  // hover and tap: catalogue and landmarks first, then the seeded points
  function nearestHit(ev) {
    const r = map.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    let best = null, bd = 12 * 12;
    for (const h of HITS) { const d2 = (h.x - x) ** 2 + (h.y - y) ** 2; if (d2 < bd) { bd = d2; best = h; } }
    if (best || !S.proc) return { best };
    let bi = -1; bd = 6 * 6;
    for (let i = 0; i < PROC.N; i++) { const px = PSX[i]; if (px !== px) continue; const d2 = (px - x) ** 2 + (PSY[i] - y) ** 2; if (d2 < bd) { bd = d2; bi = i; } }
    if (bi < 0) return { best: null };
    return { best: { x: PSX[bi], y: PSY[bi], o: procObj(bi) } };
  }
  function tipHTML(o) {
    const st = seat(S.tau), B = basis(st), ob = observe(o.p, st, B, true);
    const rows = [];
    const kv = (k, v) => rows.push(`<div><span class="k">${k}</span> <span class="v">${v}</span></div>`);
    const title = o.proc ? `<b>${o.name}</b> <span class="k">${o.comp}${o.pinned ? ' · pinned' : ''}</span>` : `<b>${dispName(o)}</b>${o.name && o.id ? ` <span class="k">${o.id}</span>` : ''}`;
    if (o.sp) kv('Type', `${o.sp} · est. mass ${num(o.mass, 2)} M☉ (placeholder)`);
    if (o.note) kv('', o.note);
    if (o.d > 0) kv('From Earth', lyF(o.d));
    if (ob) {
      kv('Image shows', `its clock at ${imgDate(st.t - ob.R)} (every frame agrees)`);
      kv(st.beta > 1e-9 ? 'Light age, relay station here' : 'Light age', `${yrs(ob.R, { dp: 0 })} (galactic frame: its distance now)`);
      if (st.beta > 1e-9) {
        // ship-frame light age = gamma x (its own time from this image to your "now" there) = R gamma (1 + beta cos theta) = R D
        kv('Light age, your rest frame now', `${yrs(ob.ageShip, { dp: 0 })} = γ ${num(st.gamma, 4)} × ${yrs(ob.ageShip / st.gamma, { dp: 1 })} of its own time from this image to your "now" there (the inertial frame moving with you at this instant; it changes as you accelerate)`);
        { const tk = (T) => T >= 100 && T < 1e7 ? grp(T) : num(T, 3); kv('Doppler', `${rate(ob.D)} · colour ${tk(o.T || 5800)} K → ${tk((o.T || 5800) * ob.D)} K`); }
        kv('Looks', `${lyF(ob.ageShip)} away: where its light left it, in your rest frame now (its apparent size agrees; aberration scales sizes by 1/D)`);
        kv('Appears', `${angF(ob.thp)} from the bow (true ${angF(ob.th)})`);
      }
    } else kv('Seen', 'you are here');
    if (S.mode === 'transit' && o.d > 0) { const p = trip(o.d, S.g, S.cap, 0); kv('Ride from Earth', `${yrs(p.tau)} ship · ${yrs(p.tEnd)} galactic (${S.g} g)`); }
    const act = S.mode === 'transit' ? (o.earth ? '' : `Tap or click to plan a ride here${o.proc && !o.pinned ? ' (pins this seeded cell)' : ''}`) : 'Tap or click to follow this source on the lap strip';
    return title + rows.join('') + (act ? `<div class="k" style="margin-top:4px">${act}</div>` : '');
  }
  function showTip(h) {
    if (!h) { tip.hidden = true; return; }
    tip.innerHTML = tipHTML(h.o); tip.hidden = false;
    const box = map.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = h.x + 14, y = h.y + 14;
    if (x + tw > box.width) x = Math.max(0, h.x - tw - 14);
    if (y + th > box.height) y = Math.max(0, h.y - th - 14);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  let LAST_HOVER = null;
  // ---- zoom (wheel, pinch, buttons, + and - keys) and pan (drag, two-finger drag, arrow keys); "Reset view" appears once moved
  const MV = { k: 1, ux: 0, uy: 0 }, MV_MIN = 1 / 40, MV_MAX = 1e7, MPTR = new Map();
  let mapQueued = false, mdrag = null, pinch = null, eatClick = false;
  function mapRedraw() { TR = null; if (mapQueued) return; mapQueued = true; requestAnimationFrame(() => { mapQueued = false; drawMap(); }); }
  function zoomAbout(k2, sx, sy, base) {   // set the zoom to k2 keeping the chart point under (sx, sy) of the base view fixed
    const b = base || MV, c = MAPW / 2, R = MAPW / 2 - 22; k2 = Math.max(MV_MIN, Math.min(MV_MAX, k2));
    const px = (sx - c) / b.k + b.ux * R, py = (sy - c) / b.k + b.uy * R;
    return { px, py, k2, set: (tx, ty) => { MV.k = k2; MV.ux = (px - (tx - c) / k2) / R; MV.uy = (py - (ty - c) / k2) / R; } };
  }
  function zoomBy(f, sx, sy) { const z = zoomAbout(MV.k * f, sx, sy); z.set(sx, sy); mapRedraw(); }
  const viewMoved = () => MV.k !== 1 || MV.ux !== 0 || MV.uy !== 0 || (S.c3 && (S.az3 !== 0 || S.el3 !== 0.6));
  function resetMapView() { if (!viewMoved()) return; startTransition(() => { MV.k = 1; MV.ux = 0; MV.uy = 0; S.az3 = 0; S.el3 = 0.6; }); }
  const mapXY = (e) => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  map.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = mapXY(e); zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), x, y); }, { passive: false });
  map.addEventListener('pointerdown', (e) => {
    MPTR.set(e.pointerId, mapXY(e));
    if (e.pointerType === 'touch') { if (S.c3 && MPTR.size === 1) mdrag = { x: e.clientX, y: e.clientY, ux: MV.ux, uy: MV.uy, az: S.az3, el: S.el3, moved: false }; if (MPTR.size === 2) { mdrag = null; const [a, b] = [...MPTR.values()]; pinch = { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, base: { ...MV } }; showTip(null); } return; }
    if (e.button !== 0) return;
    mdrag = { x: e.clientX, y: e.clientY, ux: MV.ux, uy: MV.uy, az: S.az3, el: S.el3, moved: false }; map.setPointerCapture(e.pointerId);
  });
  map.addEventListener('pointermove', (e) => {
    if (MPTR.has(e.pointerId)) MPTR.set(e.pointerId, mapXY(e));
    if (pinch && MPTR.size === 2) { const [a, b] = [...MPTR.values()], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      zoomAbout(pinch.base.k * d / pinch.d, pinch.c[0], pinch.c[1], pinch.base).set(c[0], c[1]); eatClick = true; mapRedraw(); return; }
    if (mdrag) { const dx = e.clientX - mdrag.x, dy = e.clientY - mdrag.y;
      if (!mdrag.moved && Math.hypot(dx, dy) > 4) { mdrag.moved = true; showTip(null); map.classList.add('panning'); }
      if (mdrag.moved) { if (S.c3) { S.az3 = mdrag.az - dx * 0.008; S.el3 = Math.max(0.03, Math.min(Math.PI / 2, mdrag.el + dy * 0.008)); }   // 3D: drag turns and tilts
        else { const R = MAPW / 2 - 22; MV.ux = mdrag.ux - dx / (MV.k * R); MV.uy = mdrag.uy - dy / (MV.k * R); } mapRedraw(); }
      return; }
    if (e.pointerType === 'touch') return; const nh = nearestHit(e); LAST_HOVER = { best: nh.best, cx: e.clientX, cy: e.clientY }; showTip(nh.best); });
  const mapUp = (e) => { MPTR.delete(e.pointerId); if (MPTR.size < 2) pinch = null; if (mdrag) { if (mdrag.moved) eatClick = true; mdrag = null; map.classList.remove('panning'); } };
  map.addEventListener('pointerup', mapUp); map.addEventListener('pointercancel', mapUp);
  map.addEventListener('keydown', (e) => {
    const c = MAPW / 2, R = MAPW / 2 - 22, st2 = 0.12 * MAPW / (MV.k * R);
    if (e.key === '+' || e.key === '=') zoomBy(1.5, c, c); else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.5, c, c); else if (e.key === '0') resetMapView();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') { MV.ux += e.key === 'ArrowLeft' ? -st2 : e.key === 'ArrowRight' ? st2 : 0; MV.uy += e.key === 'ArrowUp' ? -st2 : e.key === 'ArrowDown' ? st2 : 0; mapRedraw(); }
    else return;
    e.preventDefault(); });
  document.getElementById('mapzin').addEventListener('click', () => zoomBy(2, MAPW / 2, MAPW / 2));
  document.getElementById('mapzout').addEventListener('click', () => zoomBy(0.5, MAPW / 2, MAPW / 2));
  document.getElementById('mapreset').addEventListener('click', () => resetMapView());
  document.getElementById('map3d').addEventListener('click', (e) => { startTransition(() => { S.c3 = !S.c3; if (S.c3) { S.az3 = 0; S.el3 = 0.6; } }); e.currentTarget.setAttribute('aria-pressed', String(S.c3)); map.classList.toggle('orbit3d', S.c3); });
  map.addEventListener('pointerleave', () => { LAST_HOVER = null; showTip(null); });
  map.addEventListener('click', (e) => {
    if (eatClick) { eatClick = false; return; }   // the end of a drag or pinch is not a tap
    const best = LAST_HOVER && Math.hypot(e.clientX - LAST_HOVER.cx, e.clientY - LAST_HOVER.cy) < 4 ? LAST_HOVER.best : nearestHit(e).best;
    if (!best) { showTip(null); return; }
    let o = best.o;
    if (o.proc && !o.pinned) o = pinProc(+o.key.slice(1));
    if (S.mode === 'transit') { if (!o.earth) { S.sel = o.key; S.tau = null; stopPlay(); render(); } }
    else { S.loopSel = o.key; render(); }
    const again = HITS.find(h => h.o.key === o.key); showTip(again || null);
  });

  function drawCard() {
    if (!PANEL.card) return;
    const facts = document.getElementById('facts');
    if (S.mode === 'transit') {
      const o = byKey.get(S.sel), p = curTrip(), lead = leadOf(o, p);
      const t25 = tauAtDestFrac(p, 0.025), t975 = tauAtDestFrac(p, 0.975), eF = 2 * p.phc;
      document.getElementById('card-h').textContent = 'Trip preview';
      document.getElementById('route').textContent = `Earth → ${dispName(o)}${p.rt ? ' → Earth' : ''} · ${lyF(o.d)}`;
      const capTxt = isFinite(S.cap) ? `cruise γ capped at ${num(S.cap)}` : 'no cruise cap';
      const legs = p.n > 1 ? `${p.n} legs, ` : 'non-stop, ';
      if (p.rt) {
        const half = p.tau / 2, h = at(p, half);
        const rowsRT = [
          ['Ship time', `${yrs(p.tau)}<small>there and back · ${p.nOut > 1 ? `${p.nOut} legs` : 'non-stop'} each way, ${S.g} g, ${capTxt}</small>`],
          ['Back home', `${yrs(p.tEnd)} have passed on Earth<small>you aged ${yrs(p.tau)}: the twin paradox. Earth's clock ran ${num(p.tEnd / p.tau, 3)}× yours on average</small>`],
          ['Turnaround', `at ship time ${yrs(half)}, galactic ${yrs(h.t)}<small>you are seeing home as of +${yrs(h.u)} after launch</small>`],
          ['On the way back', `home's history races by<small>everything from +${yrs(h.u)} to +${yrs(p.tEnd)} arrives in ${yrs(half)} of ship time; the destination freezes behind you</small>`],
          ['Peak γ', `${num(p.gPeak, 3)}`],
          ['Fuel', `per leg ${2 * p.phc > 16 ? sci(Math.exp(2 * p.phc), 2) : num(Math.exp(2 * p.phc), 3)}<small>ideal photon-rocket mass ratio; ${sci(Math.exp(2 * p.phc * p.n), 2)} for the whole trip without refuelling</small>`],
          ['Playing', 'round trips, again and again<small>"Keep playing" is on: Earth, out, flip, arrive, turn round, back, and again</small>'],
        ];
        facts.innerHTML = rowsRT.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
        return;
      }
      const rows = [
        ['Ship time', `${yrs(p.tau)}<small>time that passes aboard · ${legs}${S.g} g, ${capTxt}</small>`],
        ['Galactic time', `${yrs(p.tEnd)}<small>the ship lags a signal sent at launch by ${yrs(p.lag)}</small>`],
        ['Peak γ', `${num(p.gPeak, 3)}`],
        ['Fuel', `${p.n > 1 ? 'per leg ' : ''}${eF > 16 ? sci(Math.exp(eF), 2) : num(Math.exp(eF), 3)}<small>ideal photon-rocket mass ratio, ${num(eF, 3)} e-folds${p.n > 1 ? `; ${sci(Math.exp(eF * p.n), 2)} without refuelling at stops` : ''}</small>`],
        ['Home on arrival', `seen as of +${yrs(p.uEnd)}<small>after launch; by then that image is ${yrs(o.d, { dp: 0 })} old</small>`],
        ['Messages from home', `sent within ${yrs(p.uEnd)} of launch<small>anything sent later cannot catch you before you arrive</small>`],
        ['Home hears you arrived', `${yrs(p.tEnd + o.d)} after launch`],
        ['Destination', `today's image is ${yrs(p.tEnd + o.d)} out of date<small>you watch all of it en route; 95% arrives between ship-yr ${num(t25, 3)} and ${num(t975, 3)}</small>`],
        ['Aim point', lead ? `${lead.ly >= 0.05 ? lyF(lead.ly) : num(lead.ly * 63241.077, 3) + ' AU'} ahead of the seen position<small>hollow marker; ${lead.model}; stars move, so you aim where it will be</small>` : `Local Group motion<small>not modelled here</small>`],
      ];
      facts.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
      return;
    }
    const L = loopP(), o = byKey.get(S.loopSel), ls = lapStats(o);
    document.getElementById('card-h').textContent = 'Circular orbit';
    document.getElementById('route').textContent = `Ring: ${L.label}`;
    const rows = [
      ['γ on the ring', `${num(L.gamma, 4)}<small>(γβ)² = a r / c² at ${S.g} g; the bending stations, not a rocket, hold the turn</small>`],
      ['One lap', `${yrs(L.lapTau)} ship · ${yrs(L.lapT, { dp: 0 })} galactic<small>time aboard per lap, and in the galaxy's frame</small>`],
      ['Orbit centre', `appears ${angF(Math.acos(L.beta))} from the bow<small>a source 90° to the side; its feed plays at exactly γ</small>`],
      ['Gyro-held view', `turns ${num(L.gamma - 1, 3)} times per lap<small>Thomas precession; the views here are fixed to the hull</small>`],
      ['No "now" on the ring', `${yrs(L.sagnac, { dp: 0 })} gap<small>synchronising clocks around the ring fails by 2πrβγ (Sagnac), so there is no single "now" around the ring</small>`],
    ];
    if (o && ls) rows.push(
      ['Following', `${dispName(o)}<small>${lyF(len(sub(o.p, L.centre)))} from the orbit centre</small>`],
      ['News age', `${yrs(ls.ageMin, { dp: 0 })} – ${yrs(ls.ageMax, { dp: 0 })}<small>light age over a lap (galactic)</small>`],
      ['Playback', `${rate(ls.Dmin)} – ${rate(ls.Dmax)}<small>lap average ${num(ls.Dmean, 4)}× = γ</small>`],
      ['On the approach arc', `${num(100 * ls.approachShare, 3)}% of a lap's news<small>arrives while you close on it; the arc is drawn on the map</small>`]);
    facts.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }
  function lapStats(o) {
    if (!o) return null;
    const L = loopP(), N = 1440; let ageMin = Infinity, ageMax = 0, Dmin = Infinity, Dmax = 0, Dsum = 0, appr = 0, tot = 0, prevTe = null;
    for (let i = 0; i <= N; i++) {
      const tau = L.lapTau * i / N, st = seat(tau), q = sub(o.p, st.X), R = len(q);
      const D = R > 0 ? st.gamma * (1 + st.beta * dot(q, st.v) / R) : st.gamma, te = st.t - R;
      ageMin = Math.min(ageMin, R); ageMax = Math.max(ageMax, R); Dmin = Math.min(Dmin, D); Dmax = Math.max(Dmax, D); if (i < N) Dsum += D;
      if (prevTe !== null) { const dte = te - prevTe; tot += dte; if (dot(q, st.v) > 0) appr += dte; }
      prevTe = te;
    }
    return { ageMin, ageMax, Dmin, Dmax, Dmean: Dsum / N, approachShare: appr / tot };
  }

  // ================= strips =================
  const strip = document.getElementById('strip');
  const SX0 = 150, SX1 = 980, LANES = [{ y: 24, h: 74 }, { y: 120, h: 74 }, { y: 216, h: 74 }];
  const tauMax = () => S.mode === 'transit' ? curTrip().tau : loopP().lapTau;
  const xOf = (tau) => SX0 + (SX1 - SX0) * tau / tauMax();
  function stripDefs() {
    const defs = el('defs', {}, strip), pat = el('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 6, height: 6, fill: 'none' }, pat);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'var(--hatch)', 'stroke-width': 1.4 }, pat);
  }
  function axis() {
    const T = tauMax(), ay = LANES[2].y + LANES[2].h + 6, step = niceStep(T, 8);
    el('line', { x1: SX0, y1: ay, x2: SX1, y2: ay, class: 'axis' }, strip);
    for (let t = 0; t <= T + 1e-9; t += step) { el('line', { x1: xOf(t), y1: ay, x2: xOf(t), y2: ay + 5, class: 'axis' }, strip); txt(strip, xOf(t), ay + 18, num(t, 3), 'tick', { 'text-anchor': 'middle' }); }
    txt(strip, SX1, ay + 32, 'ship years', 'tick', { 'text-anchor': 'end' });
    const tc = Math.max(0, Math.min(T, S.tau)), out = S.tau < 0 ? `${yrs(-S.tau)} before launch` : S.tau > T ? `${yrs(S.tau - T)} after ${S.mode === 'transit' ? (S.rt ? 'getting home' : 'arrival') : 'this lap'}` : '';
    el('line', { x1: xOf(tc), y1: 14, x2: xOf(tc), y2: ay, class: 'scrub', 'stroke-dasharray': out ? '3 3' : null }, strip);
    el('circle', { cx: xOf(tc), cy: 14, r: 5, class: 'scrubknob' }, strip);
    if (out) txt(strip, xOf(tc) + (S.tau < 0 ? 8 : -8), 18, out, 'lanesub', { 'text-anchor': S.tau < 0 ? 'start' : 'end' });
  }
  function drawTransitStrip() {
    const p = curTrip(), N = 700, samples = [];
    for (let i = 0; i <= N; i++) samples.push(at(p, p.tau * i / N));
    strip.textContent = ''; stripDefs();
    LANES.forEach(L => el('rect', { x: SX0, y: L.y, width: SX1 - SX0, height: L.h, class: 'lanebg' }, strip));
    let run = null;
    const flush = (end) => { if (run !== null) el('rect', { x: xOf(run), y: LANES[0].y, width: Math.max(0, xOf(end) - xOf(run)), height: LANES[0].h, fill: 'url(#hatch)' }, strip); run = null; };
    samples.forEach(s => { if (s.Dh < 0.05) { if (run === null) run = s.tau; } else flush(s.tau); });
    flush(p.tau);
    const t25 = tauAtDestFrac(p, 0.025), t975 = tauAtDestFrac(p, 0.975);
    el('rect', { x: xOf(t25), y: LANES[2].y, width: xOf(t975) - xOf(t25), height: LANES[2].h, class: 'band' }, strip);
    const lgMax = Math.log10(Math.max(p.gPeak, 1.0001));
    const path = (fy, L) => samples.map((s, i) => `${i ? 'L' : 'M'}${xOf(s.tau).toFixed(1)},${(L.y + L.h - fy(s) * L.h).toFixed(1)}`).join('');
    el('path', { d: path(s => s.u / p.uEnd, LANES[0]), class: 'lane home' }, strip);
    el('path', { d: path(s => Math.log10(s.gamma) / lgMax, LANES[1]), class: 'lane ship' }, strip);
    el('path', { d: path(s => s.v / p.vEnd, LANES[2]), class: 'lane dest' }, strip);
    const o = byKey.get(S.sel);
    [['Home', 'time seen', `0 → +${yrs(p.uEnd)}`, 'hatched: frozen'], ['Ship', 'γ, log scale', `peak ${num(p.gPeak, 3)}`, ''], ['Destination', 'time seen', `−${yrs(o.d, { dp: 0 })} →`, `+${yrs(p.vEnd - o.d)}`]]
      .forEach((ls, i) => { txt(strip, 12, LANES[i].y + 16, ls[0], 'lanelabel'); ls.slice(1).forEach((s, j) => s && txt(strip, 12, LANES[i].y + 32 + 14 * j, s, 'lanesub')); });
    txt(strip, (xOf(t25) + xOf(t975)) / 2, LANES[2].y + LANES[2].h - 6, 'torrent: 95% of its history', 'lanesub', { 'text-anchor': 'middle' });
    for (let i = 0; i < p.n; i++) { const tf = i * p.legTau + p.legTau / 2; el('line', { x1: xOf(tf), y1: LANES[1].y, x2: xOf(tf), y2: LANES[1].y + LANES[1].h, stroke: 'var(--seat)', 'stroke-dasharray': '2 3', 'stroke-width': 1 }, strip); if (i === 0) txt(strip, xOf(tf) + 4, LANES[1].y + 12, 'flip', 'lanesub'); }
    axis();
  }
  function drawLoopStrip() {
    const L = loopP(), centre = byKey.get(L.centreKey), o = byKey.get(S.loopSel), N = 720;
    strip.textContent = ''; stripDefs();
    LANES.forEach(Ln => el('rect', { x: SX0, y: Ln.y, width: SX1 - SX0, height: Ln.h, class: 'lanebg' }, strip));
    const sm = [];
    for (let i = 0; i <= N; i++) { const tau = L.lapTau * i / N, st = seat(tau);
      const f = (p) => { const q = sub(p, st.X), R = len(q); return { R, D: R > 0 ? st.gamma * (1 + st.beta * dot(q, st.v) / R) : st.gamma, appr: dot(q, st.v) > 0 }; };
      sm.push({ tau, c: f(centre.p), s: o ? f(o.p) : null }); }
    // shared log scale for playback rate
    let lo = Math.log10(1 / (2 * L.gamma)), hi = Math.log10(2 * L.gamma);
    const yD = (D, Ln) => Ln.y + Ln.h - (Math.log10(D) - lo) / (hi - lo) * Ln.h;
    // approach arcs (followed source)
    if (o) { let run = null; const flush = (end) => { if (run !== null) el('rect', { x: xOf(run), y: LANES[1].y, width: Math.max(0, xOf(end) - xOf(run)), height: LANES[1].h, class: 'band' }, strip); run = null; };
      sm.forEach(s => { if (s.s.appr) { if (run === null) run = s.tau; } else flush(s.tau); }); flush(L.lapTau); }
    [LANES[0], LANES[1]].forEach(Ln => { const y1 = yD(1, Ln); el('line', { x1: SX0, y1, x2: SX1, y2: y1, class: 'gridl' }, strip); txt(strip, SX0 - 4, y1 + 4, '1×', 'tick', { 'text-anchor': 'end' }); const yg = yD(L.gamma, Ln); el('line', { x1: SX0, y1: yg, x2: SX1, y2: yg, class: 'gridl', 'stroke-dasharray': '3 3' }, strip); txt(strip, SX0 - 4, yg + 4, 'γ', 'tick', { 'text-anchor': 'end' }); });
    el('path', { d: sm.map((s, i) => `${i ? 'L' : 'M'}${xOf(s.tau).toFixed(1)},${yD(s.c.D, LANES[0]).toFixed(1)}`).join(''), class: 'lane home' }, strip);
    if (o) {
      el('path', { d: sm.map((s, i) => `${i ? 'L' : 'M'}${xOf(s.tau).toFixed(1)},${yD(Math.max(Math.pow(10, lo), Math.min(Math.pow(10, hi), s.s.D)), LANES[1]).toFixed(1)}`).join(''), class: 'lane dest' }, strip);
      let amin = Infinity, amax = 0; sm.forEach(s => { amin = Math.min(amin, s.s.R); amax = Math.max(amax, s.s.R); });
      const span = Math.max(amax - amin, 1e-9);
      el('path', { d: sm.map((s, i) => `${i ? 'L' : 'M'}${xOf(s.tau).toFixed(1)},${(LANES[2].y + LANES[2].h - 6 - (s.s.R - amin) / span * (LANES[2].h - 12)).toFixed(1)}`).join(''), class: 'lane ship' }, strip);
      txt(strip, 12, LANES[2].y + 46, `${yrs(amin, { dp: 0 })} – ${yrs(amax, { dp: 0 })}`, 'lanesub');
    }
    txt(strip, 12, LANES[0].y + 16, centre.earth ? 'Home (centre)' : 'Orbit centre', 'lanelabel'); txt(strip, 12, LANES[0].y + 32, 'playback, log', 'lanesub'); txt(strip, 12, LANES[0].y + 46, `steady at γ = ${num(L.gamma, 3)}`, 'lanesub');
    txt(strip, 12, LANES[1].y + 16, o ? dispName(o).slice(0, 18) : 'Followed source', 'lanelabel'); txt(strip, 12, LANES[1].y + 32, 'playback, log', 'lanesub'); txt(strip, 12, LANES[1].y + 46, 'shaded: approach arc', 'lanesub');
    txt(strip, 12, LANES[2].y + 16, 'News age', 'lanelabel'); txt(strip, 12, LANES[2].y + 32, 'light age, linear', 'lanesub');
    axis();
  }
  function drawStrip() { if (!PANEL.strip) return; S.mode === 'transit' ? drawTransitStrip() : drawLoopStrip(); }
  function drawReadout() {
    if (!PANEL.strip) return;
    const st = seat(S.tau), B = basis(st), r = document.getElementById('readout');
    let items;
    if (S.mode === 'transit') {
      const p = st.p, s = st.st, o = byKey.get(S.sel);
      items = [['Ship time', yrs(s.tau)], ['Galactic time', yrs(s.t)], ['Speed at the launch site', betaF(s.phi)], ['γ', num(s.gamma, 3)], ['From home', lyF(s.x)],
        ['Seeing home at', `${s.u >= 0 ? '+' : '−'}${yrs(Math.abs(s.u))} (image ${yrs(s.x, { dp: 0 })} old)`], ['Seeing destination at', `${s.v - o.d >= 0 ? '+' : '−'}${yrs(Math.abs(s.v - o.d), { dp: 0 })}`],
        ['Destination history received', s.v <= 0 ? '0% (the ride has not begun)' : s.v >= p.vEnd ? (s.tau > p.tau ? `100% of the ride's, and ${yrs(s.v - p.vEnd)} more since` : '100%') : `${num(100 * s.v / p.vEnd, 3)}%`]];
      drawGauge([{ D: s.Dh, label: 'home', shape: 'sq', col: 'var(--home)' }, { D: s.Dd, label: 'dest', shape: 'di', col: 'var(--dest)' }], 'home × dest = 1');
      drawClocks([['Home (Earth), as you see it', 'its history arriving through your window', s.Dh], [`${dispName(o)}, as you see it`, 'its history arriving through your window', s.Dd],
        ['Launch-site calendar', 'galactic time passing; not seen, a coordinate', s.gamma]], st.phi > 0);
    } else {
      const L = st.L, c = byKey.get(L.centreKey), o = byKey.get(S.loopSel), oc = observe(c.p, st, B), os = o ? observe(o.p, st, B) : null;
      items = [['Ship time', yrs(st.tau)], ['Galactic time', yrs(st.t)], ['Lap', `${num(100 * st.tau / L.lapTau, 3)}%`], ['Speed, galactic frame', betaF(st.phi)], ['γ', num(st.gamma, 4)]];
      if (oc) items.push([c.earth ? 'Home' : 'Centre', `seen ${yrs(oc.R, { dp: 0 })} ago · ▶ ${rate(oc.D)}`]);
      if (os) items.push([dispName(o), `seen ${yrs(os.R, { dp: 0 })} ago · ▶ ${rate(os.D)} · ${dot(os.q, st.v) > 0 ? 'approaching' : 'receding'}`]);
      drawGauge([{ D: oc ? oc.D : st.gamma, label: c.earth ? 'home' : 'centre', shape: 'sq', col: 'var(--home)' }].concat(os ? [{ D: os.D, label: dispName(o).slice(0, 12), shape: 'di', col: 'var(--dest)' }] : []), 'lap average of every feed = γ');
      drawClocks([[`${c.earth ? 'Home (the Sun)' : 'Orbit centre'}, as you see it`, 'exactly γ, all lap long', oc ? oc.D : st.gamma]].concat(os ? [[`${dispName(o)}, as you see it`, 'swings once a lap; averages γ', os.D]] : [])
        .concat([['Galactic calendar', 'galactic time passing; not seen, a coordinate', st.gamma]]), true);
    }
    r.innerHTML = items.map(([k, v]) => `<span><b>${k}</b>${v}</span>`).join('');
  }
  // how much of each clock's history passes for you per day, month and year of your own (ship) time
  function drawClocks(rows, moving) {
    const per = [['ship-second', 1 / (365.25 * 86400)], ['ship-day', 1 / 365.25], ['ship-month', 1 / 12], ['ship-year', 1]];
    document.getElementById('clocks').innerHTML = `<tr><th>Clock</th><th>Runs at</th>${per.map(([u]) => `<th>per ${u}</th>`).join('')}</tr>`
      + rows.map(([name, note, D]) => `<tr><td>${name}<small>${note}</small></td><td>${rate(D)}</td>${per.map(([, y]) => `<td>${durF(D * y)}</td>`).join('')}</tr>`).join('');
    document.getElementById('clockcap').innerHTML = moving
      ? 'Each row is how much of that clock\'s time goes by for each second, day, month or year of yours. The first rows are what you actually <b>see</b>: the history of each place arriving through your window, sped up or slowed down by the Doppler factor γ(1 + β cos θ). The last row is how much time passes in the galaxy\'s own frame (γ); nobody aboard sees that directly. On a straight ride, home × destination = 1 at every moment.'
      : 'At rest every clock runs at your rate: one day of yours shows one day of theirs. Start the ride (or move the slider) to see them come apart.';
  }
  const gauge = document.getElementById('gauge');
  function drawGauge(needles, sub2) {
    gauge.textContent = '';
    const X0 = 150, X1 = 980, LO = -8, HI = 8, xg = (lg) => X0 + (X1 - X0) * (Math.max(LO, Math.min(HI, lg)) - LO) / (HI - LO), y = 44;
    el('line', { x1: X0, y1: y, x2: X1, y2: y, class: 'axis' }, gauge);
    for (let e = LO; e <= HI; e += 2) { el('line', { x1: xg(e), y1: y - 4, x2: xg(e), y2: y + 4, class: 'axis' }, gauge); txt(gauge, xg(e), y + 18, e === 0 ? '1×' : `10${supE(e)}`, 'tick', { 'text-anchor': 'middle' }); }
    txt(gauge, 12, y - 10, 'Playback rate', 'lanelabel'); txt(gauge, 12, y + 6, sub2, 'lanesub');
    needles.forEach((n, i) => { const x = xg(Math.log10(n.D));
      if (n.shape === 'sq') el('rect', { x: x - 5, y: y - 5, width: 10, height: 10, fill: n.col }, gauge);
      else el('path', { d: `M${x},${y - 7} L${x + 7},${y} L${x},${y + 7} L${x - 7},${y} Z`, fill: n.col }, gauge);
      txt(gauge, x, i ? y - 12 : y - 12, `${n.label} ▶ ${rate(n.D)}`, 'lanesub', { 'text-anchor': x < X0 + 90 ? 'start' : x > X1 - 90 ? 'end' : 'middle', dy: i && Math.abs(xg(Math.log10(needles[0].D)) - x) < 120 ? -12 : 0 }); });
  }
  let drag = false;
  const scrubTo = (ev) => { const r = strip.getBoundingClientRect(), sx = (ev.clientX - r.left) / r.width * 1000; S.tau = Math.max(0, Math.min(tauMax(), (sx - SX0) / (SX1 - SX0) * tauMax())); stopPlay(); drawDynamic(); };
  strip.addEventListener('pointerdown', (e) => { drag = true; strip.setPointerCapture(e.pointerId); scrubTo(e); });
  strip.addEventListener('pointermove', (e) => { if (drag) scrubTo(e); });
  strip.addEventListener('pointerup', () => { drag = false; });
  strip.addEventListener('pointercancel', () => { drag = false; });

  // ================= knowledge plane (transit) =================
  const plane = document.getElementById('plane');
  function drawPlane() {
    if (S.mode !== 'transit' || !PANEL.plane) return;
    const p = curTrip(), o = byKey.get(S.sel);
    plane.textContent = '';
    const X0 = 50, X1 = 345, Y0 = 290, Y1 = 14, ux0 = -4, ux1 = Math.ceil(Math.log10(p.uEnd) + 0.4), vy0 = -4, vy1 = Math.ceil(Math.log10(p.vEnd) + 0.2);
    const X = (lu) => X0 + (X1 - X0) * (lu - ux0) / (ux1 - ux0), Y = (lv) => Y0 - (Y0 - Y1) * (lv - vy0) / (vy1 - vy0);
    el('rect', { x: X0, y: Y1, width: X1 - X0, height: Y0 - Y1, class: 'lanebg' }, plane);
    for (let e = ux0; e <= ux1; e++) { el('line', { x1: X(e), y1: Y1, x2: X(e), y2: Y0, class: 'gridl' }, plane); if ((e - ux0) % 2 === 0) txt(plane, X(e), Y0 + 14, `10${supE(e)}`, 'tick', { 'text-anchor': 'middle' }); }
    const vStep = Math.max(1, Math.ceil((vy1 - vy0) / 6));
    for (let e = vy0; e <= vy1; e += vStep) { el('line', { x1: X0, y1: Y(e), x2: X1, y2: Y(e), class: 'gridl' }, plane); txt(plane, X0 - 5, Y(e) + 4, `10${supE(e)}`, 'tick', { 'text-anchor': 'end' }); }
    txt(plane, (X0 + X1) / 2, Y0 + 30, 'home time seen, u (yr)', 'lanesub', { 'text-anchor': 'middle' }); txt(plane, 12, Y1 + 4, 'v (yr)', 'lanesub');
    const lo = Math.max(ux0, vy0), hi = Math.min(ux1, vy1);
    el('line', { x1: X(lo), y1: Y(lo), x2: X(hi), y2: Y(hi), stroke: 'var(--home)', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, plane);
    txt(plane, X(hi) - 4, Y(hi) + 14, 'stay home', 'lanesub', { 'text-anchor': 'end' });
    const ur = Math.log10(1 / p.a);
    if (ur > ux0 && ur < ux1) { el('line', { x1: X(ur), y1: Y1, x2: X(ur), y2: Y0, stroke: 'var(--muted)', 'stroke-width': 1, 'stroke-dasharray': '1 3' }, plane); txt(plane, X(ur) - 4, Y1 + 14, 'c/a', 'lanesub', { 'text-anchor': 'end' }); }
    const pts = [];
    for (let i = 0; i <= 400; i++) { const s = at(p, p.tau * Math.pow(10, -5 + 5 * i / 400)); if (s.u > 0 && s.v > 0) pts.push([X(Math.log10(s.u)), Y(Math.log10(s.v))]); }
    for (let i = 1; i <= 200; i++) { const s = at(p, p.tau * i / 200); pts.push([X(Math.log10(s.u)), Y(Math.log10(s.v))]); }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    el('path', { d: pts.map((q, i) => `${i ? 'L' : 'M'}${Math.max(X0, q[0]).toFixed(1)},${Math.min(Y0, q[1]).toFixed(1)}`).join(''), class: 'lane ship' }, plane);
    const st = at(p, Math.max(S.tau, p.tau * 1e-5));
    el('circle', { cx: X(Math.log10(st.u)), cy: Y(Math.log10(st.v)), r: 4.5, fill: 'var(--seat)' }, plane);
    const ex = X(Math.log10(p.uEnd)), ey = Y(Math.log10(p.vEnd));
    el('circle', { cx: ex, cy: ey, r: 3.5, fill: 'var(--dest)' }, plane);
    txt(plane, ex - 6, ey + 4, `arrive at ${dispName(o).slice(0, 16)}`, 'lanesub', { 'text-anchor': 'end' });
  }


  // ================= sky sphere: panorama and look-around =================
  // Point sources (catalogue) go to the finest level; each seeded point spreads its light over its cell's angular size,
  // drawn into the pyramid level whose pixel matches that size, then all levels are summed with bilinear upsampling.
  const pano = document.getElementById('pano'), look = document.getElementById('look');
  const LIGHTS = (() => {
    const src = STARS.concat(LAND.filter(o => o.Mabs !== undefined)), n = src.length;
    const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), M = new Float32Array(n), T = new Float32Array(n);
    src.forEach((o, i) => { X[i] = o.p[0]; Y[i] = o.p[1]; Z[i] = o.p[2]; M[i] = o.Mabs; T[i] = o.T || 5800; });
    return { n, X, Y, Z, M, T };
  })();
  const GAIN = 20;                                   // magnitude 6 point star -> 0.08 before tone mapping
  function makePyr(W, H) { const L = []; for (let k = 0; k < 8; k++) { const w = Math.ceil(W / 2 ** k), h = Math.ceil(H / 2 ** k); L.push({ w, h, buf: new Float32Array(w * h * 3) }); } return L; }
  function pyrSplat(P, k, x, y, ci, F, wrap) {
    const l = P[k], sc = 1 / (1 << k), xs = x * sc - 0.5, ys = y * sc - 0.5, i0 = Math.floor(xs), j0 = Math.floor(ys), fx = xs - i0, fy = ys - j0;
    const r = LUT[ci] * F, g = LUT[ci + 1] * F, b = LUT[ci + 2] * F;
    const put = (i, j, w) => { if (wrap) i = ((i % l.w) + l.w) % l.w; if (i < 0 || j < 0 || i >= l.w || j >= l.h) return; const q = (j * l.w + i) * 3; l.buf[q] += r * w; l.buf[q + 1] += g * w; l.buf[q + 2] += b * w; };
    put(i0, j0, (1 - fx) * (1 - fy)); put(i0 + 1, j0, fx * (1 - fy)); put(i0, j0 + 1, (1 - fx) * fy); put(i0 + 1, j0 + 1, fx * fy);
  }
  function pyrCollapse(P, wrap) {
    for (let k = P.length - 1; k > 0; k--) {
      const s = P[k], d = P[k - 1], sb = s.buf, db = d.buf;
      for (let j = 0; j < d.h; j++) {
        const ys = (j + 0.5) / 2 - 0.5, jf = Math.floor(ys), fy = ys - jf, ja = Math.max(0, Math.min(s.h - 1, jf)), jb = Math.max(0, Math.min(s.h - 1, jf + 1));
        for (let i = 0; i < d.w; i++) {
          const xs = (i + 0.5) / 2 - 0.5, iff = Math.floor(xs), fx = xs - iff;
          let ia = iff, ib = iff + 1;
          if (wrap) { ia = (ia + s.w) % s.w; ib = ib % s.w; } else { ia = Math.max(0, Math.min(s.w - 1, ia)); ib = Math.max(0, Math.min(s.w - 1, ib)); }
          const a = (ja * s.w + ia) * 3, b = (ja * s.w + ib) * 3, c = (jb * s.w + ia) * 3, e = (jb * s.w + ib) * 3, q = (j * d.w + i) * 3;
          const w00 = (1 - fx) * (1 - fy) * 0.25, w10 = fx * (1 - fy) * 0.25, w01 = (1 - fx) * fy * 0.25, w11 = fx * fy * 0.25;
          db[q] += sb[a] * w00 + sb[b] * w10 + sb[c] * w01 + sb[e] * w11;
          db[q + 1] += sb[a + 1] * w00 + sb[b + 1] * w10 + sb[c + 1] * w01 + sb[e + 1] * w11;
          db[q + 2] += sb[a + 2] * w00 + sb[b + 2] * w10 + sb[c + 2] * w01 + sb[e + 2] * w11;
        }
      }
    }
  }
  const PYRS = new Map();
  function getPyr(key, W, H) { let p = PYRS.get(key); if (!p || p[0].w !== W || p[0].h !== H) { p = makePyr(W, H); PYRS.set(key, p); } else p.forEach(l => l.buf.fill(0)); return p; }
  // level of detail: a seeded cell closer than K cell-sizes resolves into NB seeded stars carrying up to FB of its light
  // Level of detail: a seeded cell closer than K cell-sizes resolves into its brightest stars. The k-th brightest has
  // L_k ~ L1 / k (the bright end of a dN/dL ~ L^-2 luminosity function); L1 grows with the cell's mass up to a physical cap
  // (8,000 Lsun for old populations, 50,000 Lsun for young discs). How many are drawn grows with the cell's mass and as you
  // approach (20 to 300); the rest of the cell's light stays as smooth glow. Cells inside the catalogue's own neighbourhood
  // (3,000 ly of the Sun) are left to the real catalogue.
  const LOD = { K: 4, NMAX: 300, cache: new Map() };
  function subStars(i) {
    let a = LOD.cache.get(i); if (a) return a;
    const rnd = mulberry(((i + 1) * 2654435761) >>> 0), n = LOD.NMAX, c = PROC.CP[i], old = c === 2 || c === 3 || c === 5;
    const M = PROC.mPer[c], Lcell = Math.pow(10, (4.83 - PROC.MA[i]) / 2.5);
    const L1 = old ? Math.min(8000, 5e-3 * M) : Math.min(5e4, 2.5e-2 * M);
    a = new Float32Array(n * 5); const cum = new Float32Array(n + 1);
    for (let k = 0; k < n; k++) {
      let x, y, z; do { x = 2 * rnd() - 1; y = 2 * rnd() - 1; z = 2 * rnd() - 1; } while (x * x + y * y + z * z > 1);
      const L = L1 / (k + 1) * (0.75 + 0.5 * rnd()), hot = !old && L > 2000 && rnd() < 0.6;
      a[5 * k] = 0.5 * x; a[5 * k + 1] = 0.5 * y; a[5 * k + 2] = 0.5 * z; a[5 * k + 3] = L / Lcell;
      a[5 * k + 4] = hot ? 9000 + 16000 * rnd() : 3500 + 1400 * rnd();
      cum[k + 1] = Math.min(0.3, cum[k] + L / Lcell);
    }
    a.cum = cum; a.massScale = Math.sqrt(M / 9.5e5);
    if (LOD.cache.size > 3000) LOD.cache.clear();
    LOD.cache.set(i, a); return a;
  }
  function renderSky(cv, key, W, H, proj, pxPerRad, wrap, st, B, opts = {}) {
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const P = getPyr(key, W, H), phi = S.aberr ? st.phi : 0, EP = Math.exp(phi), EM = Math.exp(-phi);
    const sx = st.X[0], sy = st.X[1], sz = st.X[2], f = B.f, r = B.r, u = B.u, amb = [0, 0, 0];
    const pts = opts.points || null;
    const one = (x, y, z, Mabs, T, cell, idx) => {
      const qx = x - sx, qy = y - sy, qz = z - sz, R = Math.sqrt(qx * qx + qy * qy + qz * qz);
      if (R === 0 || (idx === -2 && R < 1) || (cell === 0 && R < 0.01)) return;   // within 0.01 ly you are in that star's system, not looking at it
      const a = (qx * f[0] + qy * f[1] + qz * f[2]) / R, br = (qx * r[0] + qy * r[1] + qz * r[2]) / R, bu = (qx * u[0] + qy * u[1] + qz * u[2]) / R;
      let fp = a, rp = br, up = bu, D = 1;
      if (phi > 0) { const s = Math.hypot(br, bu), th = Math.atan2(s, a), thp = 2 * Math.atan(EM * Math.tan(th / 2)), ch = Math.cos(th / 2), sh = Math.sin(th / 2);
        D = EP * ch * ch + EM * sh * sh; const k = s > 0 ? Math.sin(thp) / s : 0; fp = Math.cos(thp); rp = br * k; up = bu * k; }
      const Rf = cell > 0 ? Math.hypot(R, 0.5 * cell) : R;   // a cell's stars fill its volume: never closer than about half its size
      let F = GAIN * Math.pow(10, -0.4 * (Mabs + 5 * Math.log10(Rf / 32.6156))) * D * D; if (F < 2e-5) return;
      const ci = lutIdx(T * D);
      if (cell > 0) {
        if (idx >= 0 && R < LOD.K * cell && x * x + y * y + z * z > 9e6) {   // close, and outside the catalogue's neighbourhood
          const blend = Math.min(1, (LOD.K * cell - R) / (0.5 * LOD.K * cell));   // fade the stars in as you approach
          if (blend > 1e-3) {
            const a2 = subStars(idx), lf = -2.5 * Math.log10(blend);
            const nUse = Math.max(20, Math.min(LOD.NMAX, Math.round(60 * a2.massScale * LOD.K * cell / (R + 0.5 * cell))));
            for (let k = 0; k < nUse; k++) one(x + a2[5 * k] * cell, y + a2[5 * k + 1] * cell, z + a2[5 * k + 2] * cell, Mabs + lf - 2.5 * Math.log10(a2[5 * k + 3]), a2[5 * k + 4], 0, -2);
            F *= 1 - blend * a2.cum[nUse];
          }
        }
        const sig = 0.5 * cell / (Rf * D) * pxPerRad;
        if (pts && sig < 0.8) { pts.push(fp, rp, up, F, ci); return; }
        if ((R < cell || sig > 320) && D < 1.5) { const w = F / (W * H); amb[0] += LUT[ci] * w; amb[1] += LUT[ci + 1] * w; amb[2] += LUT[ci + 2] * w; return; }
        const xy = proj(fp, rp, up); if (!xy) return;   // a boosted cell keeps its (forward) direction even when we are inside it
        pyrSplat(P, sig < 0.8 ? 0 : Math.min(P.length - 1, Math.round(Math.log2(sig))), xy[0], xy[1], ci, F, wrap);
      } else {
        if (pts) { pts.push(fp, rp, up, F, ci); return; }
        const xy = proj(fp, rp, up); if (!xy) return;
        pyrSplat(P, 0, xy[0], xy[1], ci, F, wrap);
        if (F > 1.5) { pyrSplat(P, 1, xy[0], xy[1], ci, F * 0.1, wrap); pyrSplat(P, 2, xy[0], xy[1], ci, F * 0.04, wrap); }
      }
    };
    if (S.bg) { const G = PROC; for (let i = 0; i < G.N; i++) one(G.X[i], G.Y[i], G.Z[i], G.MA[i], G.T[i], G.S[i], i); }
    const L = LIGHTS; for (let i = 0; i < L.n; i++) one(L.X[i], L.Y[i], L.Z[i], L.M[i], L.T[i], 0, -1);
    pyrCollapse(P, wrap);
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), dd = img.data, b0 = P[0].buf;
    // auto-exposure, like a camera: only ever darkens, so a normal sky keeps its physical brightness
    const samp = []; for (let j = 0; j < W * H * 3; j += 3 * 7) samp.push(b0[j] + b0[j + 1] + b0[j + 2]);
    samp.sort((x, y) => x - y);
    const p997 = samp[Math.floor(samp.length * 0.997)] + amb[0] + amb[1] + amb[2];
    let k = p997 > 4 ? 4 / p997 : 1;
    if (pts && pts.length) { const fl = []; for (let j = 3; j < pts.length; j += 5) fl.push(pts[j]); fl.sort((x1, x2) => x1 - x2); const f99 = fl[Math.floor(fl.length * 0.995)]; if (f99 > 3) k = Math.min(k, 3 / f99); }
    const a0 = amb[0] * k, a1 = amb[1] * k, a2 = amb[2] * k;
    for (let i = 0, j = 0, q = 0; i < W * H; i++, j += 3, q += 4) {
      dd[q] = 255 * (1 - Math.exp(-(b0[j] * k + a0))); dd[q + 1] = 255 * (1 - Math.exp(-(b0[j + 1] * k + a1))); dd[q + 2] = 255 * (1 - Math.exp(-(b0[j + 2] * k + a2))); dd[q + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.stops = Math.log2(1 / k); ctx.kexp = k;
    return ctx;
  }
  function skyLabels(ctx, st, B, toXY, W, H, fs = 1) {
    const boxes = [], keys = [], want = [];
    if (S.mode === 'transit') { want.push([byKey.get(S.sel), 'destination']); want.push([byKey.get('earth'), 'home']); }
    else { want.push([byKey.get(loopP().centreKey), 'orbit centre']); if (S.loopSel) want.push([byKey.get(S.loopSel), 'followed']); }
    ['gc', 'm31', 'lmc'].forEach(k => want.push([byKey.get(k), '']));
    for (let i = 0; i < 40 && i < STARS.length; i++) if (STARS[i].name) want.push([STARS[i], '']);
    ctx.font = `${10.5 * fs}px ${css('--font-data')}`;
    for (const [o, role] of want) {
      if (!o || keys.includes(o.key)) continue;
      const ob = observe(o.p, st, B, S.aberr); if (!ob) continue;
      const xy = toXY(ob.f, ob.r, ob.u); if (!xy) continue;
      const [x, y] = xy; if (x < 0 || y < 0 || x > W || y > H) continue;
      const lab = role ? `${dispName(o)} (${role})` : dispName(o), tw = ctx.measureText(lab).width;
      const b = { x0: x + 5 * fs, y0: y - 12 * fs, x1: x + 9 * fs + tw, y1: y + 2 * fs };
      if (!role && boxes.some(q => !(b.x1 < q.x0 || b.x0 > q.x1 || b.y1 < q.y0 || b.y0 > q.y1))) continue;
      boxes.push(b); keys.push(o.key);
      ctx.strokeStyle = role ? 'rgba(242,166,62,0.9)' : 'rgba(200,215,230,0.4)'; ctx.lineWidth = fs; ctx.beginPath(); ctx.arc(x, y, (role ? 5 : 3.5) * fs, 0, 2 * Math.PI); ctx.stroke();
      ctx.fillStyle = role ? 'rgba(245,190,110,0.95)' : 'rgba(200,215,230,0.65)'; ctx.fillText(lab, x + 7 * fs, y - 4 * fs);
    }
  }
  function hemiCurve(ctx, proj, t90, W, H) {
    ctx.strokeStyle = 'rgba(242,166,62,0.8)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); let pen = false, last = null;
    for (let i = 0; i <= 240; i++) { const ps = i / 240 * 2 * Math.PI, xy = proj(Math.cos(t90), Math.sin(t90) * Math.cos(ps), Math.sin(t90) * Math.sin(ps));
      if (!xy || Math.abs(xy[0]) > 4 * W || Math.abs(xy[1]) > 4 * H || (last && Math.abs(xy[0] - last[0]) > W / 2)) { pen = false; last = xy; continue; }
      pen ? ctx.lineTo(xy[0], xy[1]) : ctx.moveTo(xy[0], xy[1]); pen = true; last = xy; }
    ctx.stroke(); ctx.setLineDash([]);
  }
  function drawPano(st, B) {
    const W = Math.min(1100, Math.max(400, Math.round(pano.clientWidth || 800)));
    return drawPanoTo(pano, 'pano', W, Math.round(W / 2), st, B);
  }
  function drawPanoTo(cv, key, W, H, st, B, opts = {}) {
    const fs = Math.max(1, W / 1100);
    const toXY = (f, r, u) => [W / 2 + Math.atan2(r, f) / Math.PI * W / 2, H / 2 - Math.asin(Math.max(-1, Math.min(1, u))) / (Math.PI / 2) * H / 2];
    const ctx = renderSky(cv, key, W, H, toXY, W / (2 * Math.PI), true, st, B, opts);
    if (key === 'pano') {   // grid only on the flat panorama; inside the 360 sphere it would read as blurred bars
      ctx.strokeStyle = 'rgba(160,180,200,0.13)'; ctx.lineWidth = 1;
      for (let lon = -150; lon <= 150; lon += 30) { const x = W / 2 + lon / 180 * W / 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (const lat of [-60, -30, 0, 30, 60]) { const y = H / 2 - lat / 90 * H / 2; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }
    hemiCurve(ctx, toXY, S.aberr ? Math.acos(st.beta) : Math.PI / 2, W, H);
    ctx.fillStyle = css('--space-ink'); ctx.font = `${11 * fs}px ${css('--font-data')}`; ctx.textAlign = 'center';
    ctx.fillText('AHEAD', W / 2, H - 8 * fs); ctx.textAlign = 'left'; ctx.fillText('ASTERN', 6 * fs, H - 8 * fs); ctx.textAlign = 'right'; ctx.fillText(ctx.stops > 0.05 && key === 'pano' ? `exposure −${num(ctx.stops, 3)} stops · ASTERN` : 'ASTERN', W - 6 * fs, H - 8 * fs); ctx.textAlign = 'left';
    skyLabels(ctx, st, B, toXY, W, H, fs);
    opts.k = ctx.kexp;
    return ctx.stops;
  }
  function camAxes() {
    const cy = Math.cos(S.yaw), sy = Math.sin(S.yaw), cp = Math.cos(S.pitch), sp = Math.sin(S.pitch);
    return { F: [cp * cy, cp * sy, sp], Rt: [-sy, cy, 0], U: [-sp * cy, -sp * sy, cp] };   // components in (f, r, u)
  }
  function drawLook(st, B) {
    const W = 520, H = 520, A = camAxes(), Fp = (W / 2) / Math.tan(S.fov / 2);
    const proj = (f, r, u) => { const z = A.F[0] * f + A.F[1] * r + A.F[2] * u; if (z <= 1e-12) return null; const x = (A.Rt[0] * f + A.Rt[1] * r) / z, y = (A.U[0] * f + A.U[1] * r + A.U[2] * u) / z; return [W / 2 + x * Fp, H / 2 - y * Fp]; };
    const ctx = renderSky(look, 'look', W, H, proj, Fp, false, st, B);
    hemiCurve(ctx, proj, S.aberr ? Math.acos(st.beta) : Math.PI / 2, W, H);
    skyLabels(ctx, st, B, proj, W, H);
    ctx.fillStyle = css('--space-ink'); ctx.font = `11px ${css('--font-data')}`;
    ctx.fillText(`field of view ${angF(S.fov)} · looking ${angF(Math.acos(Math.max(-1, Math.min(1, Math.cos(S.yaw) * Math.cos(S.pitch)))))} off the bow${ctx.stops > 0.05 ? ` · exposure −${num(ctx.stops, 3)} stops` : ''}`, 10, H - 10);
  }
  function drawSky() {
    if (VR.open) return;
    const st = seat(S.tau), B = basis(st);
    if (S.autofit) { S.yaw = 0; S.pitch = 0; S.fov = Math.min(120 * D2R, Math.max(1e-9, 2.6 * (S.aberr ? Math.acos(st.beta) : Math.PI / 2))); }
    if (PANEL.pano) LZ.run('pano', () => drawPano(st, B));
    if (PANEL.look) LZ.run('look', () => drawLook(st, B));
    const t90 = Math.acos(st.beta);
    document.getElementById('panocap').innerHTML = st.beta < 1e-9
      ? 'At rest the two frames agree: the true sky, facing the way you will go. The dashed line is the edge of the forward hemisphere (90° from dead ahead); the Milky Way band crosses the panorama.'
      : S.aberr ? `Ship frame at γ = ${num(st.gamma, 3)}: the whole forward hemisphere (inside the dashed line) is squeezed within <b>${angF(t90)}</b> of dead ahead, blueshifted up to ${rate(Math.exp(st.phi))}; light from astern is redshifted to ${rate(Math.exp(-st.phi))}.`
      : 'Galactic frame: what a relay station at rest in the galaxy sees from your position. Same photons, no aberration, no Doppler shift.';
    document.getElementById('lookcap').textContent = S.autofit ? 'Fitted: the field of view follows the cone that holds the forward hemisphere as γ changes. Drag to look around; the wheel or the buttons zoom.' : 'Drag to look around; the wheel or the buttons zoom. "Fit the sky" goes back to following the forward-hemisphere cone.';
  }
  let ldrag = null;
  look.addEventListener('pointerdown', (e) => { S.autofit = false; ldrag = { x: e.clientX, y: e.clientY, yaw: S.yaw, pitch: S.pitch }; look.setPointerCapture(e.pointerId); });
  look.addEventListener('pointermove', (e) => { if (!ldrag) return; const r = look.getBoundingClientRect(), k = S.fov / r.width;
    S.yaw = ldrag.yaw - (e.clientX - ldrag.x) * k; S.pitch = Math.max(-Math.PI / 2 + 1e-6, Math.min(Math.PI / 2 - 1e-6, ldrag.pitch + (e.clientY - ldrag.y) * k)); drawSky(); });
  const lend = () => { ldrag = null; };
  look.addEventListener('pointerup', lend); look.addEventListener('pointercancel', lend);
  look.addEventListener('wheel', (e) => { e.preventDefault(); S.autofit = false; S.fov = Math.max(1e-9, Math.min(170 * D2R, S.fov * Math.exp(e.deltaY * 0.0015))); drawSky(); }, { passive: false });
  document.querySelectorAll('[data-look]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.look, st = seat(S.tau);
    S.autofit = k === 'fit';
    if (k === 'ahead') { S.yaw = 0; S.pitch = 0; }
    if (k === 'astern') { S.yaw = Math.PI; S.pitch = 0; S.fov = 100 * D2R; }
    if (k === 'port') { S.yaw = -Math.PI / 2; S.pitch = 0; S.fov = 100 * D2R; }
    if (k === 'in') S.fov = Math.max(1e-9, S.fov / 4);
    if (k === 'out') S.fov = Math.min(170 * D2R, S.fov * 4);
    drawSky();
  }));

  // ================= playback and hold-to-commit =================
  let raf = 0, lastSky = 0;
  const PLAY = { t0: 0, tau0: 0, r: 1 };
  function playRate() { const T = tauMax(); return T / Math.min(30, Math.max(10, T)) * (S.speed || 1); }
  // ship time follows the wall clock while playing; called from the page's frames and, in a headset, from the XR frame loop
  function advancePlay(now) {
    if (!S.playing) return;
    const T = tauMax(); let tau = PLAY.tau0 + Math.max(0, now - PLAY.t0) / 1000 * PLAY.r;   // a frame's timestamp can precede the press
    if (S.forever) tau = tau % T; else if (tau >= T) { S.tau = T; stopPlay(); if (!VR.open) drawSky(); return; }
    S.tau = tau;
  }
  function rebasePlay() { PLAY.t0 = performance.now(); PLAY.tau0 = S.tau; PLAY.r = playRate(); }
  function setForever(on) {
    S.forever = on; document.getElementById('forever').checked = on;
    ['sbloop', 'vrloop'].forEach(id => document.getElementById(id).setAttribute('aria-pressed', String(on)));   // every loop control shows the same state
    if (S.mode === 'transit' && S.rt !== on) { S.rt = on; const T = tauMax(); S.tau = Math.min(S.tau || 0, T); render(); }
    if (S.playing) rebasePlay();
  }
  function stopPlay() { if (S.playing) { S.playing = false; cancelAnimationFrame(raf); document.getElementById('play').textContent = S.mode === 'transit' ? 'Play ride' : 'Play lap'; syncSeatBar(); } }
  function startPlay(fromStart) {
    if (fromStart || (!S.forever && S.tau >= tauMax())) S.tau = 0;
    S.playing = true; document.getElementById('play').textContent = 'Pause'; syncSeatBar();
    rebasePlay();
    document.getElementById('playnote').textContent = `Playback: ${num(PLAY.r, 3)} ship-years per second of real time${S.forever ? ', repeating' : ''}.`;
    cancelAnimationFrame(raf);
    const step = (now) => {
      if (!S.playing) return;
      if (!VR.open) { advancePlay(performance.now()); drawDynamic(now - lastSky > 350 ? (lastSky = now, true) : false); }
      if (S.playing) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  const togglePlay = () => { if (S.playing) stopPlay(); else startPlay(false); };
  document.getElementById('play').addEventListener('click', togglePlay);
  document.getElementById('forever').addEventListener('change', (e) => setForever(e.target.checked));
  document.getElementById('sbloop').addEventListener('click', () => setForever(!S.forever));
  document.getElementById('vrloop').addEventListener('click', () => { setForever(!S.forever); updateVRInfo(); });
  document.getElementById('jump').addEventListener('click', () => { stopPlay(); if (S.mode === 'transit') { const p = curTrip(); S.tau = p.legTau / 2; } else { S.tau = loopP().lapTau / 2; } drawDynamic(true); });
  document.getElementById('tostart').addEventListener('click', () => { stopPlay(); S.tau = 0; drawDynamic(true); });
  // ---- the ship-time bar: always at the bottom of the window, so any panel can be inspected at any ship time
  const sbtau = document.getElementById('sbtau'), sbread = document.getElementById('sbread');
  function syncSeatBar() {
    syncTStep();
    const T = tauMax(), st = seat(S.tau), tr = S.mode === 'transit', sb = document.getElementById('sbplay');
    sbtau.max = String(T); sbtau.value = String(S.tau);
    sb.textContent = S.playing ? '❚❚' : '▶'; sb.setAttribute('aria-label', S.playing ? 'Pause' : 'Play');
    const y0 = (y) => y === 0 ? '0 yr' : yrs(y), set = (id, v) => { const e = document.getElementById(id); if (e.textContent !== v) e.textContent = v; };
    set('sbseat', y0(st.tau)); set('sbtot', yrs(T)); set('sbtk', tr ? '· launch site' : '· galactic'); set('sbgal', y0(st.t));
    set('sbspd', betaF(st.phi)); set('sbspk', tr ? 'at the launch site' : 'in the galactic frame');
  }
  let sbQueued = false;
  sbtau.addEventListener('input', () => { stopPlay(); if (sbQueued) return; sbQueued = true;
    requestAnimationFrame(() => { sbQueued = false; S.tau = +sbtau.value; const now = performance.now(); drawDynamic(now - lastSky > 350 ? (lastSky = now, true) : false); }); });
  sbtau.addEventListener('change', () => { S.tau = +sbtau.value; drawDynamic(true); });
  document.getElementById('sbplay').addEventListener('click', togglePlay);
  const commit = document.getElementById('commit'), fill = document.getElementById('commitfill'), ctext = document.getElementById('committext');
  let holdT = 0;
  const holdStart = (e) => { if (e) e.preventDefault(); fill.style.transition = 'width 1.2s linear'; fill.style.width = '100%';
    holdT = setTimeout(() => { ctext.textContent = S.mode === 'transit' ? 'Launched: the ride is playing' : 'The lap is playing'; startPlay(true); setTimeout(holdReset, 2500); }, 1200); };
  const holdCancel = () => { clearTimeout(holdT); fill.style.transition = 'width 0.2s'; fill.style.width = '0'; };
  const holdReset = () => { fill.style.transition = 'none'; fill.style.width = '0'; ctext.textContent = 'Hold to launch'; };
  commit.addEventListener('pointerdown', holdStart);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => commit.addEventListener(ev, holdCancel));
  commit.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) holdStart(e); });
  commit.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') holdCancel(); });


  // ================= controls =================
  const setPressed = (group, btn) => group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  const setSeg = (id, attr, val) => document.querySelectorAll(`#${id} button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(val))));
  const onSeg = (id, fn) => document.getElementById(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; setPressed(e.currentTarget, b); fn(b); });
  onSeg('mode', (b) => {
    S.mode = b.dataset.m; stopPlay(); S.tau = null; TR = null; MV.k = 1; MV.ux = 0; MV.uy = 0; S.rt = S.mode === 'transit' && S.forever;
    if (S.mode === 'loop') { S.zoom = LOOPS[S.loopR].zoom; if (S.radius === 'seat') S.radius = 'lin'; } else { S.zoom = 120000; }
    render();
  });
  onSeg('drive', (b) => { S.g = +b.dataset.a; S.tau = null; stopPlay(); render(); });
  onSeg('view', (b) => startTransition(() => { S.view = b.dataset.v; if (S.view !== 'origin' && S.radius === 'seat') S.radius = 'log'; }));
  onSeg('up', (b) => startTransition(() => { S.up = b.dataset.u; }));
  const homeView = () => { MV.k = 1; MV.ux = 0; MV.uy = 0; };
  document.getElementById('radius').addEventListener('change', (e) => startTransition(() => { S.radius = e.target.value; homeView(); if (S.radius === 'seat') S.view = 'origin'; }));
  document.getElementById('zoom').addEventListener('change', (e) => startTransition(() => { S.zoom = +e.target.value; homeView(); }));
  onSeg('stops', (b) => { S.stops = +b.dataset.s; S.tau = null; stopPlay(); render(); });
  onSeg('aberr', (b) => { S.aberr = b.dataset.x === 'on'; drawSky(); });
  document.getElementById('cap').addEventListener('change', (e) => { S.cap = Number(e.target.value); S.tau = null; stopPlay(); render(); });
  document.getElementById('density').addEventListener('change', (e) => { S.density = e.target.value; drawMap(); });
  document.getElementById('labels').addEventListener('change', (e) => { S.labels = e.target.value; drawMap(); });
  document.getElementById('reach').addEventListener('change', (e) => { S.reach = e.target.value; document.getElementById('reachcap').hidden = S.reach === 'off'; drawMap(); });
  document.getElementById('proc').addEventListener('change', (e) => { S.proc = e.target.checked; drawMap(); });
  document.getElementById('rings').addEventListener('change', (e) => startTransition(() => { S.rings = e.target.value; }));
  document.getElementById('depth').addEventListener('change', (e) => { S.depth = e.target.value; drawMap(); });
  document.getElementById('futcone').addEventListener('change', (e) => { S.fut = e.target.checked; drawMap(); });
  document.getElementById('nmw').addEventListener('change', (e) => {
    const n = +e.target.value, note = document.getElementById('nmwnote');
    note.textContent = `Generating ${grp(n)} points…`;
    setTimeout(() => {
      const t0 = performance.now(); PROC = genProc(n); PSX = new Float32Array(PROC.N); PSY = new Float32Array(PROC.N); LOD.cache.clear();
      note.textContent = `${grp(n)} Milky Way points, ~${sci(PROC.mPer[0] / 0.35, 1)} stars each (built in ${Math.round(performance.now() - t0)} ms)`;
      VR.sig = null; drawMap(); drawSky();
    }, 30);
  });
  document.getElementById('bgstars').addEventListener('change', (e) => { S.bg = e.target.checked; drawSky(); });
  document.getElementById('loopr').addEventListener('change', (e) => { S.loopR = +e.target.value; S.zoom = LOOPS[S.loopR].zoom; MV.k = 1; MV.ux = 0; MV.uy = 0; S.loopSel = defaultLoopSel(); S.tau = 0; stopPlay(); render(); });
  function defaultLoopSel() {
    const L = LOOPS[S.loopR];
    if (L.centreKey === 'gc') return 'earth';
    let best = null, bs = Infinity;
    for (const o of STARS) { if (!o.name || o.rank > 400) continue; const dr = Math.abs(len(sub(o.p, L.centre)) - L.r) / L.r; const sc = dr + o.rank / 4000; if (sc < bs) { bs = sc; best = o; } }
    return best ? best.key : 'earth';
  }
  function syncControls() {
    const T = S.mode === 'transit';
    document.getElementById('tripctl').hidden = !T; document.getElementById('loopctl').hidden = T;
    applyPanels();
    document.getElementById('v-origin').textContent = T ? 'Launch point' : 'Orbit centre';
    setSeg('view', 'v', S.view); setSeg('up', 'u', S.up);
    document.getElementById('up').hidden = S.view === 'origin';
    document.getElementById('futctl').hidden = S.view !== 'out'; document.getElementById('futcone').checked = S.fut;
    const rsel = document.getElementById('radius'); rsel.value = S.radius;
    rsel.querySelector('option[value="seat"]').disabled = !T;
    document.getElementById('zoomctl').hidden = S.radius !== 'lin';
    document.getElementById('zoom').value = String(S.zoom);
    document.getElementById('modenote').textContent = T ? 'Transit: tap a star to plan a ride to it.' : 'Circular orbit: tap a star to follow its feed around the lap.';
    document.getElementById('jump').textContent = T ? 'Jump to flip' : 'Jump to half lap';
    document.getElementById('strip-h').textContent = T ? 'Ride strip' : 'Lap strip';
    if (!S.playing) document.getElementById('play').textContent = T ? 'Play ride' : 'Play lap';
    document.getElementById('chartcap').innerHTML = (S.view === 'ship'
      ? '<b>Ship frame, as seen:</b> what you measure aboard, from the same photons. Directions crowd toward the bow (aberration), colours shift blue ahead and red astern (Doppler), and each star sits where its light left it in the ship\'s rest frame, at galactic light age × D. The rings are in light-years: how far away each star looks. Its apparent size agrees, since aberration shrinks sizes ahead and enlarges them astern by the same factor D. In this frame that distance is also the light\'s age in years, but the rings do not say "seen N yr ago", because that is not your onboard clock (see below). At rest it is identical to the other two frames; scrub the ride strip to watch it change. The ship frame is your momentary rest frame: the inertial frame moving with you at this instant, with its clocks synchronised the Einstein way. It is a new frame at every moment of a burn, and it is not your onboard clock, which only measures your own ship time. Light ahead can be far older in this frame than any light in the galaxy\'s frame: your "now" at a star ahead is already far into its future, and its clock runs slow by γ, so its light age is γ × its own time from the image to your "now" there. By the star\'s own clock the image you see is newer than the one seen at launch, which is why the stamps lead with that date.'
      : S.view === 'out' ? '<b>Ship frame, outside view:</b> the galaxy drawn where it is around you, as in the galactic frame centred on you, with true directions and colours. The contours are your ship\'s: each joins the places from which the light reaching you now is N yr old in your momentary rest frame (galactic light age × D, as on the "as seen" map). They are ellipses with you at a focus, flattened by your speed: light from ahead is old in your frame, light from astern young. Straight ahead a contour lies at N ÷ γ(1 + β), abeam at N ÷ γ and straight astern at N × γ(1 + β), so at speed the contours crowd in front of you and stream away behind. At rest they are the galactic frame\'s circles. They are drawn in the galactic plane through you; hover a star for its light age in both frames. They say "N yr old" rather than "seen N yr ago", because the age is in your rest frame at this instant, not on your onboard clock. <b>Future light cone</b> (optional, orange dashes): where a signal you send now arrives, timed in your rest frame ("+N yr"). It is the past ellipse mirrored front to back: N × γ(1 + β) straight ahead, N ÷ γ abeam, N ÷ γ(1 + β) straight astern. Your "now" ahead already lies in those stars\' future, so your signal gets there soon by your frame\'s clocks, and if you coasted from here your own clock would read the same +N yr. Astern it is the other way round. The galaxy\'s clocks would say +N yr for a circle of radius N.'
      : S.view === 'now' ? '<b>Ship frame, now:</b> where everything is at this instant of your momentary rest frame: the slice the spacetime panel draws as this frame\'s "now" plane. You cannot see this map. It is a convention, computed for stars and galaxies that sit still, from where they were seen. Lengths along your motion shrink by γ, so the galaxy squashes flat along your heading (heading up shows it best). That is the opposite of the "as seen" map, where light crowds the sky ahead. Directions here are true, not aberrated, and colours are each star\'s own. On this slice a star\'s clock depends on where it is: ahead of you it reads later than your launch-site clock, astern earlier (the destination\'s label shows its distance now and its clock). At rest it is the galactic frame.'
      : S.view === 'gal' ? '<b>Galactic frame, centred on you:</b> what a relay station at rest in the galaxy would measure if it sat exactly where you are now. It catches the same photons you do but is not moving, so directions and colours are true and each ring reads "seen N yr ago" in galactic years. Before launch it is the launch-point view.'
      : T ? `<b>Launch point (galactic frame):</b> centred where the ride starts. Bearing is galactic longitude, galactic centre up. ${S.radius === 'seat' ? 'With the ship-years radius each star sits at the ship time of a non-stop ride from rest at the current drive, so better drives pull the whole map in.' : S.radius === 'lin' ? 'The radius is light age on a linear scale, so the galaxy keeps its shape.' : 'The radius is light age on a log scale, from 0.1 yr to 10 Gyr.'} The faint field is the seeded Milky Way and Andromeda; plain circles are landmarks, small crosses are evenly spaced reference points (not real objects). Green: reach from here (see below the map). Hover for details; tap a star to plan a ride. Wheel, pinch or the + and − buttons zoom; drag pans (two fingers on a touch screen).`
      : '<b>Orbit centre (galactic frame):</b> the ring (dashed) and you moving round it. The purple arc is where you close on the followed source, so its news (and anything you send it) bunches there. Hover for details; tap a star to follow it.')
      + (S.radius === 'seat' ? ' The ship-years radius uses each star\'s full distance; its bearing is along the galactic plane.'
        : ' Every map is drawn on the map plane: the galactic plane, or for a destination above or below it, the plane through the launch point that holds the line of flight and is tilted least from the galactic plane (the map swings round to it when you pick a destination). Seen from straight above, a star sits at its distance along that plane and its height is dropped (Brightness → “Height off the plane” shows it as dimming). <b>3D</b> frees the camera: drag to turn and tilt, and lines drop from labelled stars to the plane. Hover cards give the full distance and light age.');
    const notes = document.getElementById('loopnotelist'), L = loopP();
    notes.innerHTML = [
      `Pace grows with the ring: γ = √(1 + a r/c²) = ${num(L.gamma, 4)} here, so the rest of the galaxy runs ${num(L.gamma, 3)}× faster than your clock.`,
      'Every feed averages exactly γ over a lap, wherever its source sits; Doppler only bunches the news onto the approach arc.',
      `The orbit centre sits 90° to the side but appears ${angF(Math.acos(L.beta))} off the bow: the sky ahead is where everything is.`,
      'Heading up keeps your velocity pointing up, so the galaxy turns once per lap around you. The views are fixed to the hull; a gyroscope-held one would spin γ − 1 extra turns per lap.',
      `There is no ring-wide "now": clocks synchronised around the ring disagree by ${yrs(L.sagnac, { dp: 0 })}, which is why every stamp is "seen N yr ago".`,
    ].map(s => `<li>${s}</li>`).join('');
  }

  // ================= spacetime explorer, 2+1D: many worldlines, any observer's frame =================
  // Events are (t, x, y) in the galactic frame (z dropped). "View from" applies a Lorentz boost into the chosen worldline's
  // momentary rest frame, with the origin at that worldline's event as you see it (where your past light cone meets it).
  const stc = document.getElementById('stc'), stTip = document.getElementById('sttip');
  const STX = { az: -38 * D2R, el: 22 * D2R, zoom: 1, frame: 'acc', pick: null, cur: null, anim: null, dots: [], trav: false, hi: true };
  const TRAVELLERS = [
    { key: 'trA', name: 'Traveller A', beta: 0.5, rot: 60, col: '#7ee0a0' },
    { key: 'trB', name: 'Traveller B', beta: 0.9, rot: -45, col: '#f08cc0' },
    { key: 'trC', name: 'Traveller C', beta: 0.99, rot: 180, col: '#f2e07a' },
  ];
  const travList = () => (STX.trav ? TRAVELLERS : []);   // test travellers are optional (off by default)
  const ST_GC = '#ece3c4';
  function stHiMap() {   // worldlines drawn bold: home, the Galactic centre and the destination (or the followed source)
    const m = new Map(); if (!STX.hi) return m;
    m.set('earth', css('--home')); m.set('gc', ST_GC);
    const d = S.mode === 'transit' ? S.sel : S.loopSel; if (d) m.set(d, css('--dest'));
    return m;
  }
  function hiDraw(ctx, col, path, dashed) {   // a highlighted worldline: bold, on a dark halo so it stands out of a bundle
    if (dashed) { ctx.setLineDash([5, 4]); ctx.strokeStyle = col; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.8; ctx.beginPath(); path(); ctx.stroke(); ctx.setLineDash([]); }
    else { ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); path(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 2.8; ctx.beginPath(); path(); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.lineWidth = 1;
  }
  function setSTOpt(key, on) {   // the page checkboxes, the 3D view's buttons and the headset panel share one state
    STX[key] = on;
    document.getElementById(key === 'hi' ? 'sthi' : 'sttrav').checked = on;
    document.getElementById(key === 'hi' ? 'vrsthi' : 'vrsttrav').setAttribute('aria-pressed', String(on));
    if (key === 'trav' && !on && STX.pick && STX.pick.trav) STX.pick = null;
    stOptions(); drawST(); ST3.sig = ''; if (VR.renderer && XRP.root) drawPanel();
  }
  const stLaunch = () => (S.mode === 'transit' ? [0, 0] : [loopP().centre[0], loopP().centre[1]]);
  function stBaseDir() {
    if (S.mode === 'transit') { const o = byKey.get(S.sel), m = Math.hypot(o.p[0], o.p[1]); return m > 0 ? [o.p[0] / m, o.p[1] / m] : [1, 0]; }
    const o = byKey.get(S.loopSel), L = loopP(); if (!o) return [1, 0];
    const dx = o.p[0] - L.centre[0], dy = o.p[1] - L.centre[1], m = Math.hypot(dx, dy); return m > 0 ? [dx / m, dy / m] : [1, 0];
  }
  function trav(tr) { const b = stBaseDir(), a = tr.rot * D2R; return { ...tr, L0: stLaunch(), n: [b[0] * Math.cos(a) - b[1] * Math.sin(a), b[0] * Math.sin(a) + b[1] * Math.cos(a)] }; }
  const travPos = (k, t) => { const s2 = Math.max(0, t); return [k.L0[0] + k.n[0] * k.beta * s2, k.L0[1] + k.n[1] * k.beta * s2]; };
  function travSeen(k, st) {   // the traveller's event on your past light cone
    const te = N.travellerEmission(k.beta, [k.n[0], k.n[1], 0], st.t,
      [st.X[0] - k.L0[0], st.X[1] - k.L0[1], st.X[2] || 0]);
    const q = travPos(k, te);
    return { ev: [te, q[0], q[1]], moving: te >= 0 };
  }
  function stObjects(N) {
    const out = [], have = new Set(), add = (o) => { if (!o || have.has(o.key) || o.xg) return; have.add(o.key); out.push(o); };
    add(byKey.get('earth'));
    if (S.mode === 'transit') add(byKey.get(S.sel)); else { add(byKey.get(loopP().centreKey)); add(byKey.get(S.loopSel)); }
    if (STX.pick && !STX.pick.trav) add(STX.pick);
    PINNED.forEach(add); ['gc', 'far', 'plei', 'ori'].forEach(k => add(byKey.get(k)));
    for (let i = 0; i < STARS.length && out.length < N / 2; i++) add(STARS[i]);
    const need = Math.max(0, N - out.length), stride = Math.max(1, Math.floor(PROC.NMW / Math.max(1, need)));
    for (let i = 0, c = 0; i < PROC.NMW && c < need; i += stride, c++) out.push({ key: 'p' + i, proc: true, idx: i, p: [PROC.X[i], PROC.Y[i], PROC.Z[i]], T: PROC.T[i] });
    return out;
  }
  function stTarget(st) {
    const E = [st.t, st.X[0], st.X[1], st.X[2]], f = STX.frame;
    if (f === 'gal') return { O: E, w: [0, 0, 0], label: 'Galactic frame: a relay station at rest in the galaxy, at your position' };
    if (f === 'ship') {
      if (!(st.phi > 0)) return { O: E, w: [0, 0, 0], label: 'Your ship (at rest, so the galactic frame)' };
      return { O: E, w: [st.v[0] * st.phi, st.v[1] * st.phi, st.v[2] * st.phi], label: `Your ship's momentary rest frame at ship time ${yrs(st.tau)}` };
    }
    const tr = TRAVELLERS.find(q => q.key === f) || (f === 'pick' && STX.pick && STX.pick.trav ? STX.pick : null);
    if (tr) { const k = trav(tr), se = travSeen(k, st), ph = Math.atanh(k.beta);
      return { O: [...se.ev, 0], w: se.moving ? [k.n[0] * ph, k.n[1] * ph, 0] : [0, 0, 0], label: `${tr.name} (${tr.beta}c), at the moment you are seeing it${se.moving ? '' : ' (not yet seen to launch)'}` }; }
    const o = f === 'home' ? byKey.get('earth') : f === 'dest' ? byKey.get(S.mode === 'transit' ? S.sel : S.loopSel) : f === 'centre' ? byKey.get(loopP().centreKey) : STX.pick;
    if (!o) return { O: E, w: [0, 0, 0], label: 'Galactic frame' };
    const nm = o.proc ? procObj(o.idx).name : dispName(o);
    return { O: [st.t - len(sub(o.p, st.X)), o.p[0], o.p[1], o.p[2]], w: [0, 0, 0], label: `${nm} (at rest in the galaxy), at the moment you are seeing it` };
  }
  function boostFn(F) {   // event (t, x, y, z) -> [x', y', t'] in frame F: a full 3D boost, then the planar part (the chart is 2+1D)
    const O = F.O;
    return (t, x, y, z = 0) => {
      const q = N.boost(F.w, t - O[0], [x - O[1], y - O[2], z - (O[3] || 0)]);
      return [q.X[0], q.X[1], q.t];
    };
  }
  function stOptions() {
    const sel = document.getElementById('stframe'), T = S.mode === 'transit', opts = [['gal', 'Galactic frame (relay station at you)'], ['ship', 'Your ship, momentary rest frame (inertial)'], ['acc', 'Your ship, own frame (light-cone: your time straight up)'], ['home', 'Home (Earth)']];
    if (T) opts.push(['dest', `Destination: ${dispName(byKey.get(S.sel))}`]); else { opts.push(['centre', 'Orbit centre']); if (S.loopSel) opts.push(['dest', `Followed: ${dispName(byKey.get(S.loopSel))}`]); }
    travList().forEach(tr => opts.push([tr.key, `${tr.name}, ${tr.beta}c (test traveller)`]));
    if (STX.pick) opts.push(['pick', `Picked: ${STX.pick.trav ? STX.pick.name : STX.pick.proc ? procObj(STX.pick.idx).name : dispName(STX.pick)}`]);
    sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
    if (!opts.some(o => o[0] === STX.frame)) STX.frame = 'gal';
    sel.value = STX.frame;
  }
  function stSwitch(frame) { STX.anim = STX.cur ? { from: { O: STX.cur.O.slice(), w: STX.cur.w.slice() }, t0: performance.now() } : null; STX.frame = frame; stOptions(); drawST(); }
  document.getElementById('stframe').addEventListener('change', (e) => stSwitch(e.target.value));
  document.getElementById('stcount').addEventListener('change', () => drawST());
  document.getElementById('stnow').addEventListener('change', () => drawST());
  document.getElementById('stres').addEventListener('change', () => drawST());
  document.getElementById('sthi').addEventListener('change', (e) => setSTOpt('hi', e.target.checked));
  document.getElementById('sttrav').addEventListener('change', (e) => setSTOpt('trav', e.target.checked));
  let stDrag = null;
  stc.addEventListener('pointerdown', (e) => { stDrag = { x: e.clientX, y: e.clientY, az: STX.az, el: STX.el, moved: false }; stc.setPointerCapture(e.pointerId); });
  stc.addEventListener('pointermove', (e) => {
    if (stDrag) { if (Math.abs(e.clientX - stDrag.x) + Math.abs(e.clientY - stDrag.y) > 3) stDrag.moved = true;
      STX.az = stDrag.az + (e.clientX - stDrag.x) * 0.01; STX.el = Math.max(0, Math.min(1.3, stDrag.el + (e.clientY - stDrag.y) * 0.01)); stTip.hidden = true; drawST(); return; }
    if (e.pointerType === 'touch') return;
    stHover(e);
  });
  stc.addEventListener('pointerup', (e) => { const d = stDrag; stDrag = null; if (d && !d.moved) { const h = stNearest(e); if (h) { STX.pick = h.o; stSwitch('pick'); stHover(e); } } });
  stc.addEventListener('pointercancel', () => { stDrag = null; });
  stc.addEventListener('pointerleave', () => { stTip.hidden = true; });
  stc.addEventListener('wheel', (e) => { e.preventDefault(); STX.zoom = Math.max(0.02, Math.min(80, STX.zoom * Math.exp(-e.deltaY * 0.0015))); drawST(); }, { passive: false });
  function stNearest(e) {
    const r = stc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 9 * 9;
    for (const d of STX.dots) { const d2 = (d.x - x) ** 2 + (d.y - y) ** 2; if (d2 < bd) { bd = d2; best = d; } }
    return best;
  }
  function stHover(e) {
    const h = stNearest(e); if (!h) { stTip.hidden = true; return; }
    const o = h.o, st = seat(S.tau), nm = o.trav ? `${o.name} (${o.beta}c)` : o.proc ? procObj(o.idx).name : dispName(o);
    const rows = [`<b>${nm}</b>`];
    if (!o.trav && o.d !== undefined && o.d > 0) rows.push(`<div><span class="k">From Earth</span> <span class="v">${lyF(o.d)}</span></div>`);
    rows.push(`<div><span class="k">Seen event</span> <span class="v">galactic t = ${siF(h.tg, 'yr')}</span></div>`);
    rows.push(h.own ? `<div><span class="k">You see it now</span> <span class="v">light age ${siF(-h.tp, 'yr')} in your frame, ${siF(h.Rg, 'yr')} galactic (D = ${rate(h.D)})</span></div>` : `<div><span class="k">In this frame</span> <span class="v">t′ = ${siF(h.tp, 'yr')}, ${siF(h.rp, 'ly')} from the origin</span></div>`);
    rows.push(`<div class="k" style="margin-top:4px">Tap to view from this worldline</div>`);
    stTip.innerHTML = rows.join(''); stTip.hidden = false;
    const box = stc.getBoundingClientRect(), tw = stTip.offsetWidth, th = stTip.offsetHeight;
    let x = h.x + 14, y = h.y + 14; if (x + tw > box.width) x = Math.max(0, h.x - tw - 14); if (y + th > box.height) y = Math.max(0, h.y - th - 14);
    stTip.style.left = x + 'px'; stTip.style.top = y + 'px';
  }
  // ---- your own frame in OBSERVATIONAL (light-cone) coordinates. An event you have seen sits where you measured it when its
  //      light reached you: in the direction you saw it (aberrated), at its light age in your rest frame at that moment
  //      (galactic light age x D), at your ship time then minus that light age. Your timeline is straight up and every past
  //      light cone is an exact 45-degree cone. Light not yet received is charted in your momentary rest frame (what you would
  //      see if you coasted from now). On your current cone the two agree exactly, so at rest (before departure, after
  //      arrival) the chart is the galactic frame there, and in flight its present is your momentary rest frame; only the
  //      history inside the cone keeps the bend of your ride. Rule 2: the history uses only light already received.
  //      (Radar time and Fermi slicing were tried first: radar time depends on echoes still to come and pings sent long ago;
  //      Fermi slices are valid only within c^2/a.)
  function shipAt(tau) {   // galactic event, unit velocity (3D) and rapidity at ship time tau
    if (S.mode === 'transit') {
      const p = curTrip(), o = byKey.get(S.sel), m = norm(o.p);
      if (tau <= 0) return { t: tau, X: [0, 0, 0], n: m, phi: 0 };
      if (tau >= p.tau) return { t: p.tEnd + (tau - p.tau), X: scl(m, p.xEnd), n: p.rt ? scl(m, -1) : m, phi: 0 };
      const s3 = at(p, tau); return { t: s3.t, X: scl(m, s3.x), n: scl(m, s3.dir), phi: s3.phi };
    }
    const L = loopP(), q = N.orbitAt(L, L.a0, tau);
    return { t: q.t, X: add3(L.centre, q.X), n: q.heading, phi: L.phi };
  }
  function ownPoint(P, w, q) {   // where you chart an event of a source at P (static in the galaxy) whose light you get at ship time w
    q = q || shipAt(w);
    const dx = P[0] - q.X[0], dy = P[1] - q.X[1], dz = (P[2] || 0) - (q.X[2] || 0), R3 = Math.hypot(dx, dy, dz);
    if (R3 === 0) return { x: 0, y: 0, td: w, R3: 0, D: 1 };
    const u = q.n, ex = dx / R3, ey = dy / R3, ez = dz / R3, c = ex * u[0] + ey * u[1] + ez * u[2];
    const px = ex - c * u[0], py = ey - c * u[1], pz = ez - c * u[2], sn = Math.hypot(px, py, pz);
    const optics = N.observe(q.phi, c, sn, 0, true), D = optics.D;
    let ax = ex, ay = ey;
    if (q.phi > 0 && sn > 1e-15) { const k = optics.r / sn; ax = optics.f * u[0] + k * px; ay = optics.f * u[1] + k * py; }
    return { x: R3 * D * ax, y: R3 * D * ay, td: w - R3 * D, R3, D };
  }
  function travOwn(k, w, q) {   // a test traveller's event received at ship time w (te: its galactic emission time)
    q = q || shipAt(w);
    const te = N.travellerEmission(k.beta, [k.n[0], k.n[1], 0], q.t,
      [q.X[0] - k.L0[0], q.X[1] - k.L0[1], q.X[2] || 0]);
    const pp = travPos(k, te);
    return { ...ownPoint([pp[0], pp[1], 0], w, q), te };
  }
  function mcifOf(q) {   // your momentary rest frame at galactic event q: (t, X) -> [x', y', t'] relative to you
    const rapidity = scl(q.n, q.phi);
    return (t, X) => {
      const e = N.boost(rapidity, t - q.t, sub(X, q.X));
      return [e.X[0], e.X[1], e.t];
    };
  }
  function drawSTOwn(ctx, w, h) {
    const T = S.mode === 'transit', now = S.tau, qNow = shipAt(now), M = mcifOf(qNow), showNow = document.getElementById('stnow').checked, showRes = document.getElementById('stres').checked;
    const objs = stObjects(+document.getElementById('stcount').value);
    const rel = (op) => [op.x, op.y, op.td - now];
    // each static worldline: its recorded history (received light), the event on your current cone, and its line in your rest frame
    const recs = objs.map(o => { const A = M(0, o.p), A1 = M(1, o.p), Bv = [A1[0] - A[0], A1[1] - A[1], A1[2] - A[2]], tn = -A[2] / Bv[2], op = ownPoint(o.p, now, qNow);
      return { o, A, Bv, op, Sp: rel(op), Np: [A[0] + tn * Bv[0], A[1] + tn * Bv[1], 0] }; });
    // the same window and projection rule as the inertial views (sized from this frame's "now" slice), so at rest the charts match
    const ds = recs.map(r => Math.hypot(r.Np[0], r.Np[1])).sort((a2, b2) => a2 - b2);
    const L = Math.max(ds[Math.floor(ds.length * 0.85)] || 1, 1e-3) * 1.15 / STX.zoom, tw0 = -L, tw1 = 0.5 * L;
    const caz = Math.cos(STX.az), saz = Math.sin(STX.az), ce = Math.cos(STX.el), se2 = Math.sin(STX.el);
    const pr = (q) => { const X1 = q[0] * caz - q[1] * saz, Y1 = q[0] * saz + q[1] * caz; return [X1, -(q[2] * ce + Y1 * se2)]; };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const cx2 of [-L, L]) for (const cy2 of [-L, L]) for (const ct of [tw0, tw1]) { const [a2, b2] = pr([cx2, cy2, ct]); x0 = Math.min(x0, a2); x1 = Math.max(x1, a2); y0 = Math.min(y0, b2); y1 = Math.max(y1, b2); }
    const mg = 30, sc = Math.min((w - 2 * mg) / (x1 - x0), (h - 2 * mg) / (y1 - y0)), ox = (w - sc * (x1 + x0)) / 2, oy = (h - sc * (y1 + y0)) / 2;
    const S2 = (q) => { const [a2, b2] = pr(q); return [ox + a2 * sc, oy + b2 * sc]; };
    const line = (p1, p2) => { const [a2, b2] = S2(p1), [c, d] = S2(p2); ctx.moveTo(a2, b2); ctx.lineTo(c, d); };
    const clipT = (pa, pb) => {   // clip a chart segment to the time window
      let a2 = pa, b2 = pb; if (a2[2] > b2[2]) [a2, b2] = [b2, a2];
      if (b2[2] < tw0 || a2[2] > tw1 || b2[2] === a2[2] && (a2[2] < tw0 || a2[2] > tw1)) return null;
      const at2 = (tt) => { const f = (tt - a2[2]) / (b2[2] - a2[2]); return [a2[0] + f * (b2[0] - a2[0]), a2[1] + f * (b2[1] - a2[1]), tt]; };
      return [a2[2] < tw0 ? at2(tw0) : a2, b2[2] > tw1 ? at2(tw1) : b2];
    };
    if (showNow) { ctx.strokeStyle = 'rgba(150,170,190,0.13)'; ctx.lineWidth = 1; ctx.beginPath(); const stp = niceStep(2 * L, 8);
      for (let v = -Math.floor(L / stp) * stp; v <= L; v += stp) { line([v, -L, 0], [v, L, 0]); line([-L, v, 0], [L, v, 0]); } ctx.stroke(); }
    // your light cones: exact 45-degree cones in this chart (drawn as in the inertial views)
    const down = Math.min(-tw0, 1.5 * L), upc = Math.min(tw1, 1.5 * L);
    ctx.strokeStyle = 'rgba(92,192,224,0.28)'; ctx.beginPath(); for (let k = 0; k < 16; k++) { const a2 = k / 16 * 2 * Math.PI; line([0, 0, 0], [down * Math.cos(a2), down * Math.sin(a2), -down]); } ctx.stroke();
    for (const f of [0.33, 0.66, 1]) { ctx.strokeStyle = `rgba(92,192,224,${f === 1 ? 0.5 : 0.22})`; ctx.beginPath(); const rr = down * f;
      for (let k = 0; k <= 72; k++) { const a2 = k / 72 * 2 * Math.PI, [c, d] = S2([rr * Math.cos(a2), rr * Math.sin(a2), -rr]); k ? ctx.lineTo(c, d) : ctx.moveTo(c, d); } ctx.stroke(); }
    ctx.strokeStyle = 'rgba(242,166,62,0.22)'; ctx.setLineDash([3, 4]); ctx.beginPath(); for (let k = 0; k < 8; k++) { const a2 = k / 8 * 2 * Math.PI; line([0, 0, 0], [upc * Math.cos(a2), upc * Math.sin(a2), upc]); } ctx.stroke(); ctx.setLineDash([]);
    // the recorded history: light received in the last window of ship time (the ride densely; rest phases are straight)
    const wa = now - 1.1 * L, ws = [];
    const push = (a2, b2, n) => { for (let k = 0; k <= n; k++) ws.push(a2 + (b2 - a2) * k / n); };
    if (T) { const Tt = curTrip().tau; if (wa < 0) push(wa, Math.min(0, now), 1); if (now > 0 && wa < Tt) push(Math.max(0, wa), Math.min(Tt, now), 260); if (now > Tt) push(Math.max(Tt, wa), now, 1); }
    else { const lt = loopP().lapTau, w0 = Math.max(wa, now - 2 * lt); push(w0, now, Math.max(8, Math.min(600, Math.round(240 * (now - w0) / lt)))); }   // the loop: the last two laps
    ws.sort((a2, b2) => a2 - b2); if (ws[ws.length - 1] !== now) ws.push(now);
    const Qs = ws.map(x => shipAt(x)), solid = [], bent = [], Tt = T ? curTrip().tau : Infinity;
    const inRide = (k) => { const m2 = (ws[k - 1] + ws[k]) / 2; return !T || (m2 > 0 && m2 < Tt); };   // light received while moving
    const HI = stHiMap(), hiL = [];
    for (const r of recs) { const col = HI.get(r.o.key), h = col ? { col, r, segs: [] } : null; if (h) hiL.push(h);
      let prev = null; for (let k = 0; k < ws.length; k++) { const q = k === ws.length - 1 ? r.Sp : rel(ownPoint(r.o.p, ws[k], Qs[k])); if (prev) { const sg = clipT(prev, q); if (sg) { (inRide(k) ? bent : solid).push(sg); if (h) h.segs.push(sg); } } prev = q; } }
    const atT = (r, tp) => { const t = (tp - r.A[2]) / r.Bv[2]; return [r.A[0] + t * r.Bv[0], r.A[1] + t * r.Bv[1], tp]; };
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,190,215,0.33)'; ctx.beginPath(); solid.forEach(([p1, p2]) => line(p1, p2)); ctx.stroke();
    ctx.strokeStyle = 'rgba(196,150,236,0.3)'; ctx.beginPath(); bent.forEach(([p1, p2]) => line(p1, p2)); ctx.stroke();
    // not yet seen: each worldline continues in your momentary rest frame (dashed; the player's model only)
    ctx.strokeStyle = 'rgba(160,190,215,0.13)'; ctx.setLineDash([3, 5]); ctx.beginPath();
    for (const r of recs) { if (r.Sp[2] < tw1) line(r.Sp[2] > tw0 ? r.Sp : atT(r, tw0), atT(r, tw1)); } ctx.stroke(); ctx.setLineDash([]);
    // highlighted worldlines: home, the destination and the Galactic centre, bold in their label colours
    for (const h of hiL) { const r = h.r;
      if (r.Sp[2] < tw1) hiDraw(ctx, h.col, () => line(r.Sp[2] > tw0 ? r.Sp : atT(r, tw0), atT(r, tw1)), true);
      hiDraw(ctx, h.col, () => h.segs.forEach(([p1, p2]) => line(p1, p2))); }
    // test travellers: received history, then their line in your rest frame
    const travs = travList().map(trav).map(k => ({ k, se: travOwn(k, now, qNow) }));
    for (const { k, se } of travs) {
      ctx.strokeStyle = k.col; ctx.globalAlpha = 0.85; ctx.lineWidth = 1.6; ctx.beginPath(); let prev = null;
      for (let j = 0; j < ws.length; j++) { const e = j === ws.length - 1 ? se : travOwn(k, ws[j], Qs[j]); if (e.te < 0) { prev = null; continue; } const q = rel(e); if (prev) { const sg = clipT(prev, q); if (sg) line(sg[0], sg[1]); } prev = q; }
      const t1 = Math.max(0, se.te), q1 = travPos(k, t1), far = t1 + 4 * L / Math.max(k.beta, 0.05), q2 = travPos(k, far);
      line(M(t1, [q1[0], q1[1], 0]), M(far, [q2[0], q2[1], 0])); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 1;
    }
    // your timeline: straight up
    { ctx.strokeStyle = css('--seat'); ctx.lineWidth = 2.6; ctx.beginPath(); line([0, 0, tw0], [0, 0, 0]); ctx.stroke();
      ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(242,166,62,0.7)'; ctx.beginPath(); line([0, 0, 0], [0, 0, tw1]); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; }
    // a resident at rest in the galaxy at your position: the same photons, at their true directions and galactic light ages
    if (showRes) {
      ctx.strokeStyle = 'rgba(92,192,224,0.18)'; ctx.beginPath();
      for (const r of recs) { const R = [r.o.p[0] - qNow.X[0], r.o.p[1] - qNow.X[1], -r.op.R3]; if (Math.hypot(R[0] - r.Sp[0], R[1] - r.Sp[1], R[2] - r.Sp[2]) > 1e-9 * L) line(R, r.Sp); }
      ctx.stroke(); ctx.strokeStyle = 'rgba(92,192,224,0.8)'; ctx.beginPath();
      for (const r of recs) { const [a2, b2] = S2([r.o.p[0] - qNow.X[0], r.o.p[1] - qNow.X[1], -r.op.R3]), big = r.o.land || r.o.key === S.sel || r.o.key === S.loopSel || r.o.pinned, rad = big ? 4.5 : 2.6; ctx.moveTo(a2 + rad, b2); ctx.arc(a2, b2, rad, 0, 2 * Math.PI); }
      ctx.stroke();
    }
    // dots: what you see now (on your current cone), and this frame's "now" events
    STX.dots = [];
    for (const r of recs) {
      const [c, d] = S2(r.Sp), ci = lutIdx(r.o.T || 5800), big = r.o.land || r.o.key === S.sel || r.o.key === S.loopSel || r.o.pinned;
      ctx.fillStyle = `rgb(${Math.round(255 * LUT[ci])},${Math.round(255 * LUT[ci + 1])},${Math.round(255 * LUT[ci + 2])})`;
      const rad = big ? 3.2 : 1.6; ctx.fillRect(c - rad, d - rad, 2 * rad, 2 * rad);
      STX.dots.push({ x: c, y: d, o: r.o, tg: qNow.t - r.op.R3, tp: r.Sp[2], rp: Math.hypot(r.Sp[0], r.Sp[1]), own: true, D: r.op.D, Rg: r.op.R3 });
      if (showNow && big) { const [a2, b2] = S2(r.Np); ctx.strokeStyle = 'rgba(220,228,235,0.55)'; ctx.beginPath(); ctx.arc(a2, b2, 3.5, 0, 2 * Math.PI); ctx.stroke(); }
    }
    if (showNow) { ctx.strokeStyle = 'rgba(220,228,235,0.22)'; ctx.beginPath(); for (const r of recs) { if (r.o.land) continue; const [c, d] = S2(r.Np); ctx.moveTo(c + 1.6, d); ctx.arc(c, d, 1.6, 0, 2 * Math.PI); } ctx.stroke(); }
    for (const [ti, { k, se }] of travs.entries()) { const [c, d] = S2(rel(se)); ctx.fillStyle = k.col; ctx.beginPath(); ctx.arc(c, d, 4, 0, 2 * Math.PI); ctx.fill();
      STX.dots.push({ x: c, y: d, o: { ...k, trav: true }, tg: se.te, tp: se.td - now, rp: Math.hypot(se.x, se.y), own: true, D: se.D, Rg: se.R3 });
      ctx.font = `10.5px ${css('--font-data')}`; ctx.fillText(`${k.name} ${k.beta}c`, c + 7, d - 5 - 13 * ti); }
    ctx.font = `11px ${css('--font-data')}`;
    const lab = (o, text, col) => { const r = o && recs.find(q => q.o.key === o.key); if (!r) return; const [c, d] = S2(r.Sp); ctx.fillStyle = col; ctx.fillText(text, c + 7, d + 4); };
    lab(byKey.get('earth'), 'home', css('--home'));
    if (T) lab(byKey.get(S.sel), dispName(byKey.get(S.sel)), css('--dest')); else { lab(byKey.get(loopP().centreKey), 'orbit centre', css('--home')); if (S.loopSel) lab(byKey.get(S.loopSel), dispName(byKey.get(S.loopSel)), css('--dest')); }
    lab(byKey.get('gc'), 'Galactic centre', ST_GC);
    const [ea, eb] = S2([0, 0, 0]); ctx.fillStyle = css('--seat'); ctx.beginPath(); ctx.arc(ea, eb, 6, 0, 2 * Math.PI); ctx.fill(); ctx.fillText('you', ea + 9, eb - 6);
    const atRest = qNow.phi < 1e-12, g = Math.cosh(qNow.phi), bet = Math.tanh(qNow.phi);
    ctx.fillStyle = 'rgba(220,228,235,0.75)'; ctx.font = `10.5px ${css('--font-data')}`;
    ctx.fillText(`Your own frame (light-cone coordinates)${atRest ? ': at rest, so this is the galactic frame here' : ''}${showRes ? ' · hollow cyan: a resident at rest here' : ''}`, 10, 16);
    ctx.fillText(`your velocity ${atRest ? '0' : (bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 4))} c · γ ${num(g, 4)} · window ${siF(L, 'ly')} · ${recs.length} worldlines`, 10, h - 10);
    document.getElementById('stcap').innerHTML = `<b>Your own frame, in light-cone coordinates.</b> Your timeline is the vertical axis. Everything you have seen sits where you measured it when its light arrived: in the direction you saw it, at its light age in your rest frame then, and at your ship time then minus that light age. So every past light cone is an exact 45° cone, and your current one is exactly what your momentary rest frame sees. What you have not seen yet (dashed) is charted in your momentary rest frame, as if you coasted from now. ${atRest ? '<b>You are at rest, so this chart is the galactic frame here</b>' : 'In flight the present is your momentary rest frame'}: before departure it is the galactic frame at home, and on arrival it is the galactic frame at the destination. Only the history inside your cone keeps the bend of your ride (<span style="color:var(--violet)">violet: light received while moving${T ? '' : '; on an orbit, the last two laps'}</span>): while you accelerate, your frame re-dates the images you are seeing, so a star's recorded history can sweep sideways or even run backwards in this chart's time. It uses only light already received.${showRes ? ' <b>Hollow cyan circles</b>: a resident at rest in the galaxy at your position, seeing the same photons at their true directions and galactic light ages; faint links join each pair. At rest they coincide. In flight, light from ahead is older and farther for you (light age × D), light from astern younger and nearer.' : ''}`;
  }
  function drawST() {
    if (!PANEL.st) return;
    const { w, h, dpr } = sizeCanvas(stc, 16 / 10), ctx = stc.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    if (STX.frame === 'acc') { STX.anim = null; STX.cur = null; drawSTOwn(ctx, w, h); return; }
    const st = seat(S.tau), T = S.mode === 'transit', tgt = stTarget(st);
    let F = tgt;
    if (STX.anim) {
      const f = reduce ? 1 : Math.min(1, (performance.now() - STX.anim.t0) / 900), e = ease(f), a = STX.anim.from;
      F = { O: a.O.map((v, i) => v + (tgt.O[i] - v) * e), w: a.w.map((v, i) => v + (tgt.w[i] - v) * e), label: tgt.label };
      if (f >= 1) STX.anim = null; else requestAnimationFrame(drawST);
    }
    STX.cur = F;
    const Lam = boostFn(F), Ep = Lam(st.t, st.X[0], st.X[1], st.X[2]);
    const objs = stObjects(+document.getElementById('stcount').value), recs = [];
    for (const o of objs) {
      const px = o.p[0], py = o.p[1], pz = o.p[2], A = Lam(0, px, py, pz), A1 = Lam(1, px, py, pz), Bv = [A1[0] - A[0], A1[1] - A[1], A1[2] - A[2]];
      const tg = st.t - Math.hypot(px - st.X[0], py - st.X[1], o.p[2] - st.X[2]), Sp = Lam(tg, px, py, pz), tn = -A[2] / Bv[2];
      recs.push({ o, A, Bv, Sp, tg, Np: [A[0] + tn * Bv[0], A[1] + tn * Bv[1], 0] });
    }
    const travs = travList().map(trav).map(k => { const se = travSeen(k, st); return { k, se, Sp: Lam(se.ev[0], se.ev[1], se.ev[2]) }; });
    // window: sized from this frame's "now" slice (where things are in this frame), then the user's zoom;
    // at high gamma the seen events ahead lie far outside it (light age x D), so zoom out to reach them
    const ds = recs.map(r => Math.hypot(r.Np[0], r.Np[1])).sort((a, b) => a - b);
    let L = Math.max(ds[Math.floor(ds.length * 0.85)] || 1, Math.hypot(Ep[0], Ep[1]) * 1.1, 1e-3) * 1.15 / STX.zoom;
    const tw0 = Math.min(-L, Ep[2] - L), tw1 = Math.max(0.5 * L, Ep[2] + 0.4 * L);
    const caz = Math.cos(STX.az), saz = Math.sin(STX.az), ce = Math.cos(STX.el), se2 = Math.sin(STX.el);
    const pr = (q) => { const X1 = q[0] * caz - q[1] * saz, Y1 = q[0] * saz + q[1] * caz; return [X1, -(q[2] * ce + Y1 * se2)]; };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const cx2 of [-L, L]) for (const cy2 of [-L, L]) for (const ct of [tw0, tw1]) { const [a, b] = pr([cx2, cy2, ct]); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
    const mg = 30, sc = Math.min((w - 2 * mg) / (x1 - x0), (h - 2 * mg) / (y1 - y0)), ox = (w - sc * (x1 + x0)) / 2, oy = (h - sc * (y1 + y0)) / 2;
    const S2 = (q) => { const [a, b] = pr(q); return [ox + a * sc, oy + b * sc]; };
    const line = (p, q) => { const [a, b] = S2(p), [c, d] = S2(q); ctx.moveTo(a, b); ctx.lineTo(c, d); };
    const showNow = document.getElementById('stnow').checked;
    // this frame's "now" plane
    if (showNow) { ctx.strokeStyle = 'rgba(150,170,190,0.13)'; ctx.lineWidth = 1; ctx.beginPath(); const stp = niceStep(2 * L, 8);
      for (let v = -Math.floor(L / stp) * stp; v <= L; v += stp) { line([v, -L, 0], [v, L, 0]); line([-L, v, 0], [L, v, 0]); } ctx.stroke(); }
    // time axis of the frame through its origin
    ctx.strokeStyle = 'rgba(220,228,235,0.35)'; ctx.setLineDash([2, 4]); ctx.beginPath(); line([0, 0, tw0], [0, 0, tw1]); ctx.stroke(); ctx.setLineDash([]);
    // your light cones (the same in every frame)
    const down = Math.min(Ep[2] - tw0, 1.5 * L), upc = Math.min(tw1 - Ep[2], 1.5 * L);
    ctx.strokeStyle = 'rgba(92,192,224,0.28)'; ctx.beginPath();
    for (let k = 0; k < 16; k++) { const a = k / 16 * 2 * Math.PI; line(Ep, [Ep[0] + down * Math.cos(a), Ep[1] + down * Math.sin(a), Ep[2] - down]); } ctx.stroke();
    for (const f of [0.33, 0.66, 1]) { ctx.strokeStyle = `rgba(92,192,224,${f === 1 ? 0.5 : 0.22})`; ctx.beginPath(); const rr = down * f;
      for (let k = 0; k <= 72; k++) { const a = k / 72 * 2 * Math.PI, [px2, py2] = S2([Ep[0] + rr * Math.cos(a), Ep[1] + rr * Math.sin(a), Ep[2] - rr]); k ? ctx.lineTo(px2, py2) : ctx.moveTo(px2, py2); } ctx.stroke(); }
    ctx.strokeStyle = 'rgba(242,166,62,0.22)'; ctx.setLineDash([3, 4]); ctx.beginPath();
    for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * Math.PI; line(Ep, [Ep[0] + upc * Math.cos(a), Ep[1] + upc * Math.sin(a), Ep[2] + upc]); } ctx.stroke(); ctx.setLineDash([]);
    // static worldlines: solid up to the seen event, dashed above (not yet seen; drawn as the player's model only)
    const atT = (r, tp) => { const t = (tp - r.A[2]) / r.Bv[2]; return [r.A[0] + t * r.Bv[0], r.A[1] + t * r.Bv[1], tp]; };
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,190,215,0.33)'; ctx.beginPath();
    for (const r of recs) { const lo = atT(r, tw0); if (r.Sp[2] > tw0) line(lo, r.Sp[2] < tw1 ? r.Sp : atT(r, tw1)); } ctx.stroke();
    ctx.strokeStyle = 'rgba(160,190,215,0.13)'; ctx.setLineDash([3, 5]); ctx.beginPath();
    for (const r of recs) { if (r.Sp[2] < tw1) line(r.Sp[2] > tw0 ? r.Sp : atT(r, tw0), atT(r, tw1)); } ctx.stroke(); ctx.setLineDash([]);
    // highlighted worldlines: home, the destination and the Galactic centre, bold in their label colours
    const HI = stHiMap();
    for (const r of recs) { const col = HI.get(r.o.key); if (!col) continue;
      if (r.Sp[2] < tw1) hiDraw(ctx, col, () => line(r.Sp[2] > tw0 ? r.Sp : atT(r, tw0), atT(r, tw1)), true);
      if (r.Sp[2] > tw0) hiDraw(ctx, col, () => line(atT(r, tw0), r.Sp[2] < tw1 ? r.Sp : atT(r, tw1))); }
    // test travellers
    for (const t of travs) {
      const k = t.k, tl = Math.max(0, 0), a = Lam(tl, k.L0[0], k.L0[1]), far = 4 * L / Math.max(k.beta, 0.05), q = travPos(k, far), b = Lam(far, q[0], q[1]);
      ctx.strokeStyle = k.col; ctx.globalAlpha = 0.85; ctx.lineWidth = 1.6; ctx.beginPath(); line(a, b); ctx.stroke(); ctx.globalAlpha = 1;
    }
    // your worldline
    const done = [], plan = [];
    if (T) { const p = curTrip(); for (let i = 0; i <= 300; i++) { const s3 = at(p, p.tau * i / 300), m = norm(byKey.get(S.sel).p), q = Lam(s3.t, m[0] * s3.x, m[1] * s3.x, m[2] * s3.x); (s3.tau <= S.tau ? done : plan).push(q); } }
    else { const L2 = st.L; for (let i = 0; i <= 600; i++) { const t = Math.max(0, st.t - 2 * L2.lapT) + i / 600 * 4 * L2.lapT, al = L2.a0 + L2.omega * t, q = Lam(t, L2.centre[0] + L2.r * Math.cos(al), L2.centre[1] + L2.r * Math.sin(al)); (t <= st.t ? done : plan).push(q); } }
    done.push(Ep); plan.unshift(Ep);
    const poly = (pts, col, wd, dash) => { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash || []); ctx.beginPath(); pts.forEach((q, i) => { const [a, b] = S2(q); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.stroke(); ctx.setLineDash([]); };
    poly(done, css('--seat'), 2.6); poly(plan, 'rgba(242,166,62,0.7)', 1.4, [5, 4]);
    if (T) { const p = curTrip(), o = byKey.get(S.sel), m = norm(o.p), ca = 1 / p.a; poly([Lam(ca, 0, 0, 0), Lam(ca + o.d, m[0] * o.d, m[1] * o.d, m[2] * o.d)], 'rgba(242,166,62,0.5)', 1, [2, 4]); }
    // dots: the seen events (on your past light cone), and this frame's "now" events
    STX.dots = [];
    for (const r of recs) {
      const [a, b] = S2(r.Sp), ci = lutIdx(r.o.T || 5800), big = r.o.land || r.o.key === S.sel || r.o.key === S.loopSel || r.o.pinned;
      ctx.fillStyle = `rgb(${Math.round(255 * LUT[ci])},${Math.round(255 * LUT[ci + 1])},${Math.round(255 * LUT[ci + 2])})`;
      const rad = big ? 3.2 : 1.6; ctx.fillRect(a - rad, b - rad, 2 * rad, 2 * rad);
      STX.dots.push({ x: a, y: b, o: r.o, tg: r.tg, tp: r.Sp[2], rp: Math.hypot(r.Sp[0], r.Sp[1]) });
      if (showNow && big) { const [c, d] = S2(r.Np); ctx.strokeStyle = 'rgba(220,228,235,0.55)'; ctx.beginPath(); ctx.arc(c, d, 3.5, 0, 2 * Math.PI); ctx.stroke(); }
    }
    if (showNow) { ctx.strokeStyle = 'rgba(220,228,235,0.22)'; ctx.beginPath(); for (const r of recs) { if (r.o.land) continue; const [c, d] = S2(r.Np); ctx.moveTo(c + 1.6, d); ctx.arc(c, d, 1.6, 0, 2 * Math.PI); } ctx.stroke(); }
    for (const [ti, t] of travs.entries()) { const [a, b] = S2(t.Sp); ctx.fillStyle = t.k.col; ctx.beginPath(); ctx.arc(a, b, 4, 0, 2 * Math.PI); ctx.fill();
      STX.dots.push({ x: a, y: b, o: { ...t.k, trav: true }, tg: t.se.ev[0], tp: t.Sp[2], rp: Math.hypot(t.Sp[0], t.Sp[1]) });
      ctx.font = `10.5px ${css('--font-data')}`; ctx.fillText(`${t.k.name} ${t.k.beta}c`, a + 7, b - 5 - 13 * ti); }
    // labels for the main worldlines
    ctx.font = `11px ${css('--font-data')}`;
    const lab = (o, text, col) => { const r = recs.find(q => q.o.key === o.key); if (!r) return; const [a, b] = S2(r.Sp); ctx.fillStyle = col; ctx.fillText(text, a + 7, b + 4); };
    lab(byKey.get('earth'), 'home', css('--home'));
    if (T) lab(byKey.get(S.sel), dispName(byKey.get(S.sel)), css('--dest')); else { lab(byKey.get(loopP().centreKey), 'orbit centre', css('--home')); if (S.loopSel) lab(byKey.get(S.loopSel), dispName(byKey.get(S.loopSel)), css('--dest')); }
    lab(byKey.get('gc'), 'Galactic centre', ST_GC);
    const [ea, eb] = S2(Ep); ctx.fillStyle = css('--seat'); ctx.beginPath(); ctx.arc(ea, eb, 6, 0, 2 * Math.PI); ctx.fill(); ctx.fillText('you', ea + 9, eb - 6);
    const wm = Math.hypot(F.w[0], F.w[1], F.w[2] || 0), gam = Math.cosh(wm), bet = Math.tanh(wm);
    ctx.fillStyle = 'rgba(220,228,235,0.75)'; ctx.font = `10.5px ${css('--font-data')}`;
    ctx.fillText(`${F.label}`, 10, 16);
    ctx.fillText(`frame velocity ${wm < 1e-9 ? '0' : (bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 4))} c · γ ${num(gam, 4)} · window ${siF(L, 'ly')} · ${recs.length} worldlines`, 10, h - 10);
    document.getElementById('stcap').innerHTML = wm < 1e-9
      ? `<b>${F.label}.</b> Static stars are vertical worldlines. Your ship's worldline hugs the light cone.`
      : `<b>${F.label}.</b> Moving at ${bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 4)}c relative to the galaxy (γ = ${num(gam, 4)}): the stars' worldlines tilt the other way, the "now" plane tilts, and lengths along the motion shrink by γ (the galaxy's 100,000 ly becomes ${siF(1e5 / gam, 'ly')}). Your light cone and the seen dots are the same events as in every other frame; ahead they now lie at light age × D, far outside this window (zoom out to reach them).`;
  }

  // ================= spacetime, 1+1D: distance from you (or along an axis), in four charts, with two warped grids =================
  // Four charts, each with its own time (up) and its own measure of where an event is:
  //   galactic frame   galactic time; position from where you are now
  //   rest frame now   the Lorentz boost into your momentary rest frame
  //   light cone       a seen event at its light age in your rest frame when its light arrived (galactic light age x D), at
  //                    your ship time then minus that light age; events not seen yet in your rest frame now
  //   radar            the average and half the difference of your clock at the ping that reaches the event and at its echo
  // "Distance from you" (the default) keeps each chart's distance, whatever the direction: your clock runs up the left edge and
  // every body is placed exactly. "Along an axis" keeps a signed position along a line through you toward a chosen target, and
  // projects everything else onto it, in each chart's own frame (galactic positions; your rest-frame positions; the directions you
  // see things in), fading with the distance from it.
  // On the line of flight everything is closed form in the null coordinates U = t - x and V = t + x (x along the ride, home at
  // 0): your u(tau), v(tau) and their inverses tau_u(U), tau_v(V). Bodies off the line need the reception and ping times of
  // their events, found by safeguarded Newton between two events on the line that bracket them.
  // Another frame's grid line is one line only along the line of flight: once you move, "the same galactic time" sits at a
  // different distance toward the destination than toward home. So in "distance from you" each such line is drawn for both
  // directions (toward the destination, and dotted toward home): drawing the two folded on top of each other, unmarked, is what
  // made the alpha 2 chart's grid fork, cross and loop while the ship accelerated.
  const s1c = document.getElementById('s1c'), s1Tip = document.getElementById('s1tip');
  const S1 = { sx: 'log', stm: 'lin', rot: { az: -0.5, el: 0.38 }, v3: null, lock: true, stretch: 1, scale: 'lin', core: 1, chart: 'gal', across: 'dist', target: 'dest', vmode: 'fit', view: null, anim: null, sig: '', drag: null, ptrs: new Map(), pinch: null, cap: '', last: null, dots: [] };
  const S1_NAME = { gal: 'Galactic frame, centred on you', mcrf: 'Your rest frame now', lc: 'Your light-cone chart', radar: 'Your radar chart' };
  const S1_GAL = 'rgba(150,178,205,', S1_RAD = 'rgba(242,166,62,';
  function s1Ship(p, tau) {   // { u, v, ph }: ph your rapidity along +x (negative heading home); at rest at home before launch and after arrival
    if (tau <= 0) return { u: tau, v: tau, ph: 0 };
    if (tau >= p.tau) { const e = tau - p.tau; return { u: p.uEnd + e, v: p.vEnd + e, ph: 0 }; }
    const s = at(p, tau); return { u: s.u, v: s.v, ph: s.dir * s.phi };
  }
  const s1TauU = (p, U) => N.tauU(p, U);
  const s1TauV = (p, V) => N.tauV(p, V);
  function s1Q(p) { const tau = S.tau || 0, s = s1Ship(p, tau); return { tau, u: s.u, v: s.v, ph: s.ph, t: (s.u + s.v) / 2, x: (s.v - s.u) / 2 }; }
  const s1Seen = (Q, U, V) => U <= Q.u && V <= Q.v;   // inside (or on) your past light cone: its light has reached you
  function s1Map(c, p, Q, U, V) {   // event (U, V) -> chart (X, Y): X across (home side negative), Y up (galactic time or your ship time)
    if (c === 'gal') return [(V - U) / 2 - Q.x, (U + V) / 2];
    if (c === 'mcrf' || (c === 'lc' && !s1Seen(Q, U, V))) { const du = (U - Q.u) * Math.exp(Q.ph), dv = (V - Q.v) * Math.exp(-Q.ph); return [(dv - du) / 2, Q.tau + (du + dv) / 2]; }
    const ta = s1TauU(p, U), tb = s1TauV(p, V);
    if (c === 'radar') return [(tb - ta) / 2, (ta + tb) / 2];
    if (ta >= tb) { const r = s1Ship(p, ta), l = 0.5 * (r.v - V) * Math.exp(-r.ph); return [-l, ta - l]; }   // seen, its light from the home side
    const r = s1Ship(p, tb), l = 0.5 * (r.u - U) * Math.exp(r.ph); return [l, tb - l];                      // seen, from the destination side
  }
  function s1Inv(c, p, Q, X, Y) {   // chart (X, Y) -> event (U, V): every chart is one to one
    if (c === 'gal') { const x = X + Q.x; return [Y - x, Y + x]; }
    const mc = () => { const T = Y - Q.tau; return [Q.u + (T - X) * Math.exp(-Q.ph), Q.v + (T + X) * Math.exp(Q.ph)]; };
    if (c === 'mcrf') return mc();
    if (c === 'radar') return [s1Ship(p, Y - X).u, s1Ship(p, Y + X).v];
    if (Y > Q.tau - Math.abs(X)) return mc();
    if (X <= 0) { const r = s1Ship(p, Y - X), R = -X * Math.exp(r.ph); return [r.u, r.v - 2 * R]; }
    const r = s1Ship(p, Y + X), R = X * Math.exp(-r.ph); return [r.u - 2 * R, r.v];
  }
  const s1Radar = (p, U, V) => { const ta = s1TauU(p, U), tb = s1TauV(p, V); return { tr: (ta + tb) / 2, rho: (tb - ta) / 2, ta, tb }; };
  const s1RadarEv = (p, T, rho) => [s1Ship(p, T - rho).u, s1Ship(p, T + rho).v];   // the event at radar time T and radar distance rho
  // ---- off the line: any event (t, P), P in 3D. The ride runs along the unit vector m from home (the origin).
  const s1Unit = (v) => { const l = len(v); return l > 0 ? scl(v, 1 / l) : v; };
  const s1AtRecv = (G, P, tau) => G.st(tau).t - len(sub(P, G.st(tau).X));   // galactic time of the event at P whose light reaches you at ship time tau
  // Project the event onto the ride's heading, then let SRKit solve its
  // reception or ping against the complete itinerary, including either rest tail.
  function s1Recv(G, t, P) {
    const a = dot(P, G.m), b = len(sub(P, scl(G.m, a)));
    return N.recv(G.p, t, a, b, false);
  }
  function s1Ping(G, t, P) {
    const a = dot(P, G.m), b = len(sub(P, scl(G.m, a)));
    return N.recv(G.p, t, a, b, true);
  }
  function s1AberV(e, V) {   // the direction you see light from a source in direction e (unit, galactic), moving with velocity V (|V| = beta)
    const b = len(V); if (!(b > 1e-15)) return e;
    const u = scl(V, 1 / b), c = dot(e, u), pv = sub(e, scl(u, c)), pl = len(pv);
    const seen = N.observe(Math.atanh(b), c, pl, 0, true);
    return pl > 1e-15 ? add3(scl(u, seen.f), scl(pv, seen.r / pl)) : scl(u, c >= 0 ? 1 : -1);
  }
  // Event (t, P) in chart c: [X, Y, w] (in the 2D plane [x, Y, w, y]: x and y in the map's plane, w off it). In "distance from you"
  // X is the chart's distance and w = 0; along an axis X is that distance
  // times the cosine of the angle from the axis, in the chart's own frame, and w the distance off the axis there. kn: the event's
  // reception and ping times (ship time), when they are known already (events built from a ping and an echo, light rays, your own).
  function s1Obj(G, c, t, P, kn) {
    const Q = G.Q, d = sub(P, G.XQ);
    const out = (r, Y, u, n) => { if (G.mode === 'dist') return [r, Y, 0]; if (G.mode === 'plane') return [r * dot(u, G.EX), Y, r * dot(u, G.EN), r * dot(u, G.EY)];
      const cs = Math.max(-1, Math.min(1, dot(u, n))); return [r * cs, Y, r * Math.sqrt(1 - cs * cs)]; };
    if (c === 'gal') { const r = len(d); return out(r, t, r > 0 ? scl(d, 1 / r) : G.nG, G.nG); }
    const rest = () => { let tp, xv; const dt = t - Q.t;
      if (G.kind === 'line') { const dp = dot(d, G.m), xp = G.gQ * dp - G.sQ * dt; tp = G.gQ * dt - G.sQ * dp; xv = add3(d, scl(G.m, xp - dp)); }   // exact at any gamma
      else { const V = G.VQ, b2 = dot(V, V); if (b2 < 1e-30) { tp = dt; xv = d; } else { const vx = dot(V, d); tp = G.gQ * (dt - vx); xv = add3(d, scl(V, (G.gQ - 1) * vx / b2 - G.gQ * dt)); } }
      const r = len(xv); return out(r, Q.tau + tp, r > 0 ? scl(xv, 1 / r) : G.nR, G.nR); };
    if (c === 'mcrf' || (c === 'lc' && Q.t - t < len(d))) return rest();
    const te = kn && kn.tr != null ? kn.tr : G.recv(t, P), s = G.st(te), ev = sub(P, s.X), R = len(ev);
    if (!(R > 0)) return [0, te, 0];
    // Along an axis (and in the 2D plane): the event's direction is the galactic direction its light arrives from, at reception
    // (tau_r = X + Y in both charts, so it is a function of the chart's own coordinates), against the target's direction from
    // there. On the line of flight this gives the exact signed charts: the side of a signed radar distance is the side its echo
    // comes from. (Directions from where you were at the chart's own time Y put bodies behind you on the wrong side once you had
    // passed them: home after a round trip.) Bodies' worldlines are traced by their reception time, so they stay smooth on orbits.
    const e = scl(ev, 1 / R), dist = G.mode === 'dist';
    const fin2 = (r, Y) => (dist ? [r, Y, 0] : out(r, Y, e, G.axisAt(s.X)));
    if (c === 'lc') { const l = R * (s.ch + s.sh * dot(e, s.u)); return fin2(l, te - l); }   // galactic light age x D, D = gamma (1 + beta cos theta)
    const tp = kn && kn.tp != null ? kn.tp : G.ping(t, P); return fin2((te - tp) / 2, (te + tp) / 2);
  }
  // This draw's geometry: the ride's unit vector, you, and the axis (along the line of flight, either way, or toward another body)
  function s1Geom(p, Q) {
    const m = s1Unit(byKey.get(S.sel).p.slice()), G = { kind: 'line', p, Q, m, XQ: scl(m, Q.x), gQ: Math.cosh(Q.ph), sQ: Math.sinh(Q.ph), VQ: scl(m, Math.tanh(Q.ph)), uQ: m, mode: S1.across === 'axis' ? 'lof' : S1.across === 'plane' ? 'plane' : 'dist', sg: 1, nG: m, nR: m, tk: S.sel };
    if (G.mode === 'plane') Object.assign(G, mapAxes(mapPlaneTarget()));   // the map's plane: EX, EY across, EN its normal
    G.st = (tau) => { const s = s1Ship(p, tau); return { t: (s.u + s.v) / 2, X: scl(m, (s.v - s.u) / 2), V: scl(m, Math.tanh(s.ph)), u: m, ch: Math.cosh(s.ph), sh: Math.sinh(s.ph) }; };
    G.recv = (t, P) => s1Recv(G, t, P); G.ping = (t, P) => s1Ping(G, t, P);
    G.axisAt = () => G.nG;
    if (S1.across !== 'axis') return G;
    const tk = S1.target && S1.target !== 'dest' && byKey.get(S1.target) ? S1.target : S.sel, T = byKey.get(tk); G.tk = tk;
    const lof = (sg) => { G.sg = sg; G.nG = G.nR = scl(m, sg); return G; };
    if (tk === S.sel) return lof(1);
    if (tk === 'earth') return lof(-1);
    const dT = sub(T.p, G.XQ), rT = len(dT);
    if (!(rT > 1e-9 * (1 + len(T.p)))) return lof(1);   // you are at the target: your line of flight
    const nG = scl(dT, 1 / rT), cp = dot(nG, m);
    if (1 - Math.abs(cp) < 1e-12) return lof(cp > 0 ? 1 : -1);   // a body on the line of flight
    G.mode = 'off'; G.T = T; G.nG = nG; G.nR = s1Unit(add3(nG, scl(m, cp / G.gQ - cp)));   // in your rest frame lengths along m shrink by gamma
    G.axisAt = (X) => s1Unit(sub(T.p, X));   // the direction of the target from X (galactic)
    return G;
  }
  // ---- a circular orbit (always flown, as the rest of the navigator takes it): closed-form state; reception and ping by Newton
  function s1OrbSt(L, tau) {
    const q = N.orbitAt(L, L.a0, tau);
    return { t: q.t, X: add3(L.centre, q.X), V: q.V, u: q.heading, ch: L.gamma, sh: L.gamma * L.beta };
  }
  function s1GeomOrbit() {
    const L = loopP(), g = L.gamma, tau = S.tau || 0, s = s1OrbSt(L, tau), Q = { tau, t: s.t, x: 0, u: 0, v: 0, ph: L.phi };
    const G = { kind: 'orbit', L, Q, XQ: s.X, VQ: s.V, uQ: s.u, gQ: g, sQ: g * L.beta, mode: S1.across === 'axis' ? 'off' : S1.across === 'plane' ? 'plane' : 'dist', sg: 1, nG: s.u, nR: s.u, tk: L.centreKey, st: (tt) => s1OrbSt(L, tt) };
    G.recv = (t, P) => N.orbitRecv(L, L.a0, t, sub(P, L.centre), false);
    G.ping = (t, P) => N.orbitRecv(L, L.a0, t, sub(P, L.centre), true);
    G.axisAt = () => G.nG;
    if (G.mode === 'plane') Object.assign(G, mapAxes(mapPlaneTarget()));
    if (G.mode !== 'off') return G;
    const tk = S1.target && S1.target !== 'dest' && byKey.get(S1.target) ? S1.target : L.centreKey, T = byKey.get(tk); G.tk = tk;
    const dT = sub(T.p, G.XQ), rT = len(dT);
    if (!(rT > 1e-9 * (1 + len(T.p)))) return G;
    const nG = scl(dT, 1 / rT), cp = dot(nG, G.uQ); G.T = T; G.nG = nG; G.nR = s1Unit(add3(nG, scl(G.uQ, cp / g - cp)));
    G.axisAt = (X) => s1Unit(sub(T.p, X));
    return G;
  }
  // The event on the line through you along your heading (unit n) at radar time T and radar distance rho: on the future light cone
  // of the ping at T - rho and the past cone of the echo at T + rho, so |X - X_ping| + |X_echo - X| = t_echo - t_ping, an ellipsoid
  // with the two as foci, which meets the line where a quadratic vanishes (as alpha 2's radarEvent). side +1: the root ahead, -1 astern.
  function s1RadarOnLine(G, T, rho, side, nDir) {   // nDir: another direction through you (unit), for the 2D plane
    if (!(rho > 0)) return null;
    const a = G.st(T - rho), b = G.st(T + rho), n = nDir || G.uQ, C = scl(add3(a.X, b.X), 0.5), F = sub(b.X, a.X), c = 0.5 * len(F), A = 0.5 * (b.t - a.t);
    if (!(A > c)) return null;
    const ee = c > 0 ? scl(F, 0.5 / c) : [0, 0, 0], Y0 = sub(G.XQ, C), A2 = A * A, c2 = c * c, B2 = (A - c) * (A + c), ne = dot(n, ee), y0e = dot(Y0, ee);
    const qa = A2 - c2 * ne * ne, qb = A2 * dot(Y0, n) - c2 * y0e * ne, qc = A2 * dot(Y0, Y0) - c2 * y0e * y0e - A2 * B2, D = qb * qb - qa * qc;
    if (!(D >= 0)) return null;
    const q = -(qb + (qb >= 0 ? 1 : -1) * Math.sqrt(D)), r1 = q / qa, r2 = q !== 0 ? qc / q : r1, s = side > 0 ? Math.max(r1, r2) : Math.min(r1, r2), X = add3(G.XQ, scl(n, s));
    return { t: a.t + len(sub(X, a.X)), P: X, tr: T + rho, tp: T - rho, s };
  }
  function s1FitOrbit(c, G, PL) {   // two laps around you, wide enough for the star you orbit
    const L = G.L, dist = G.mode === 'dist', ship = c !== 'gal', cen = byKey.get(L.centreKey), Gd = { ...G, mode: 'dist' };
    const xc = cen ? s1Obj(Gd, c, G.Q.t - len(sub(cen.p, G.XQ)), cen.p)[0] : L.r, X = Math.max(c === 'gal' || c === 'mcrf' ? 2 * L.r : 0, isFinite(xc) ? xc : 0, 1e-9);
    const k = Math.min(PL.h / ((ship ? L.lapTau : L.lapT) * 2.2), (PL.w - 16) / ((dist ? 1 : 2) * X * 1.12));
    return { cx: dist ? (PL.w / 2 - 8) / k : 0, cy: ship ? G.Q.tau : G.Q.t, k };
  }
  function s1LineXY(G, c, U, V) {   // an event on the line of flight, in chart c and this draw's mode
    if (G.mode === 'off') { const o = s1Obj(G, c, (U + V) / 2, scl(G.m, (V - U) / 2)); return [o[0], o[1]]; }
    const q = s1Map(c, G.p, G.Q, U, V); return [G.mode === 'dist' ? Math.abs(q[0]) : G.sg * q[0], q[1]];
  }
  function s1Fit(c, G, PL) {   // the ride: its galactic extent in the galactic frame, its span of ship time in the others
    const p = G.p, dist = G.mode === 'dist';
    if (c !== 'gal') { const k = PL.h / (Math.max(p.tau, 1e-9) * 1.16); return { cx: dist ? (PL.w / 2 - 8) / k : 0, cy: p.tau / 2, k }; }
    let x0 = 0, x1 = 0, y0 = G.Q.t, y1 = G.Q.t;
    for (let i = 0; i <= 96; i++) { const s = s1Ship(p, p.tau * i / 96), q = s1LineXY(G, 'gal', s.u, s.v); if (!isFinite(q[0]) || !isFinite(q[1])) continue; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const sy = Math.max(y1 - y0, 1e-9) * 1.16;
    if (dist) { const k = Math.min(PL.h / sy, (PL.w - 16) / Math.max(x1 * 1.08, 1e-9)); return { cx: (PL.w / 2 - 8) / k, cy: (y0 + y1) / 2, k }; }
    const sx = Math.max(x1 - x0, 1e-9) * 1.16; return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: Math.min(PL.h / sy, PL.w / sx) };
  }
  function s1Objects(N) {   // home, the destination (on an orbit: the star you orbit and the source you follow), the Galactic centre and the axis target always; landmarks and N stars on request
    const out = [], have = new Set(), add = (o) => { if (!o || !o.p || o.xg || have.has(o.key)) return; have.add(o.key); out.push(o); };
    add(byKey.get('earth')); if (S.mode === 'transit') add(byKey.get(S.sel)); else { add(byKey.get(loopP().centreKey)); add(byKey.get(S.loopSel)); } add(byKey.get('gc')); if (S1.across === 'axis' && S1.target !== 'dest') add(byKey.get(S1.target));
    if (N > 0) { PINNED.forEach(add); ['far', 'plei', 'ori'].forEach(k => add(byKey.get(k))); }
    for (let i = 0, n = 0; i < STARS.length && n < N; i++) { const o = STARS[i]; if (!have.has(o.key) && o.p && !o.xg) { add(o); n++; } }
    return out;
  }
  const s1SeedsL = (s0, lo, hi, span) => { const v = [s0]; for (let k = 0; k <= 16; k++) { const ds = span * Math.pow(10, k - 6); v.push(s0 + ds, s0 - ds); } return [...new Set(v.filter(s => s >= lo && s <= hi))].sort((a, b) => a - b); };
  // ---- nonlinear scales, linear within s0 of you: f(x) = s0 asinh(x / s0) ("log"), s0 atan(x / s0) or s0 tanh(x / s0). "Log axes"
  // applies f to each axis about you. The others apply it to the two null coordinates about you, dY - X and dY + X, so every light
  // ray stays a 45-degree line; atan and tanh carry the whole chart into a diamond around you, a Penrose diagram centred on you,
  // whose corners are timelike and spacelike infinity and whose edges are null infinity.
  // "Separate for space and time" applies one function to distance (or position) and another to time from now, each linear within
  // s0: any of linear, log (asinh), arctan and tanh. With different functions light is no longer at 45 degrees (your cones curve);
  // arctan and tanh bound their axis, so the chart fits a strip or a box whose edges are that axis's infinities.
  const S1_FN = {
    lin: { f: (x) => x, fi: (x) => x, b: Infinity },
    log: { f: (x, s) => s * Math.asinh(x / s), fi: (x, s) => s * Math.sinh(x / s), b: Infinity },
    atan: { f: (x, s) => s * Math.atan(x / s), fi: (x, s) => (Math.abs(x) < s * Math.PI / 2 ? s * Math.tan(x / s) : (x > 0 ? Infinity : -Infinity)), b: Math.PI / 2 },
    tanh: { f: (x, s) => s * Math.tanh(x / s), fi: (x, s) => (Math.abs(x) < s ? s * Math.atanh(x / s) : (x > 0 ? Infinity : -Infinity)), b: 1 } };
  function s1WarpFns(mode, s0, sx = 'log', stm = 'log') {
    const id = (x) => x, one = (k) => (k === 'lin' ? { f: id, fi: id, b: Infinity, lin: true } : { f: (x) => S1_FN[k].f(x, s0), fi: (x) => S1_FN[k].fi(x, s0), b: S1_FN[k].b * s0, lin: false });
    if (mode === 'mixed' && sx === 'lin' && stm === 'lin' || mode === 'lin' || !(s0 > 0)) return { kind: 'lin', f: id, fi: id, fx: id, fxi: id, ft: id, fti: id, xLin: true, tLin: true, bound: Infinity, bx: Infinity, bt: Infinity, same: true, sig: 'lin' };
    if (mode === 'log' || mode === 'mixed') {   // each axis on its own
      const kx = mode === 'log' ? 'log' : sx, kt = mode === 'log' ? 'log' : stm, a = one(kx), b = one(kt);
      return { kind: 'axes', f: a.f, fi: a.fi, fx: a.f, fxi: a.fi, ft: b.f, fti: b.fi, xLin: a.lin, tLin: b.lin, bx: a.b, bt: b.b, bound: Infinity, s0, same: kx === kt, sig: `axes:${kx}:${kt}` };
    }
    const a = one({ log45: 'log', penrose: 'atan', tanh: 'tanh' }[mode]);   // on the null coordinates: light stays at 45 degrees
    return { kind: 'null', f: a.f, fi: a.fi, fx: a.f, fxi: a.fi, ft: a.f, fti: a.fi, xLin: false, tLin: false, bound: a.b, bx: Infinity, bt: Infinity, s0, same: true, sig: mode };
  }
  function s1W(W, X, Y, Y0) { if (W.kind === 'lin') return [X, Y]; const dY = Y - Y0; if (W.kind === 'axes') return [W.fx(X), Y0 + W.ft(dY)];
    const p = W.f(dY - X), m = W.f(dY + X); return [(m - p) / 2, Y0 + (m + p) / 2]; }
  function s1Wi(W, X, Y, Y0) { if (W.kind === 'lin') return [X, Y]; const dY = Y - Y0; if (W.kind === 'axes') return [W.fxi(X), Y0 + W.fti(dY)];
    const p = W.fi(dY - X), m = W.fi(dY + X); return [(m - p) / 2, Y0 + (m + p) / 2]; }
  // tick values for a warped axis (f: that axis's function): 0 and +-1, 2, 5 x 10^k whose warped places lie in [lo, hi], at least
  // minPx apart on screen; on a linear axis, even steps
  function s1WTicks(f, lo, hi, pxPer, minPx, lin = false) {
    if (lin) { const out = [], st = niceStep(Math.max(hi - lo, 1e-12), Math.max(2, Math.floor((hi - lo) * pxPer / (minPx * 1.6)))); for (let i = Math.ceil(lo / st); i <= Math.floor(hi / st) && out.length < 80; i++) out.push([i === 0 ? 0 : i * st, i === 0 ? 0 : i * st]); return out; }
    const c = [0]; for (let e = -9; e <= 15; e++) for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); c.push(v, -v); }
    const pos = c.map(v => [v, f(v)]).filter(([, x]) => isFinite(x) && x >= lo && x <= hi).sort((a, b) => a[1] - b[1]), out = [];
    for (const [v, x] of pos) { if (out.length && (x - out[out.length - 1][1]) * pxPer < minPx) { if (v === 0) out[out.length - 1] = [v, x]; continue; } out.push([v, x]); }
    return out;
  }
  const s1NearK = (a, PL) => PL.h / Math.max(7 / a, 1e-6);   // a window about 7 c/a tall: the scale on which your drive bends the charts
  // A curve through parameter seeds, refined on screen: a chord is halved where its midpoint leaves it (as a segment, so a curve that
  // turns back along its chord is caught) by over 0.4 px, or where it is over 48 px long; chords wholly beyond one edge of the plot
  // are left alone. Seeds spaced by powers of ten about an anchor (s1Seeds) find the visible stretch of a curve however short it is
  // in its own parameter: at high gamma, the part of a line inside the plot can be a billionth of its range.
  function s1TraceS(P, seeds, ev, PL, cap = 900) {
    if (S1.capMul) cap *= S1.capMul;   // a test hook: the same curves with a much larger budget, to see whether a drawing has converged
    const pts = [], fin = (q) => q && isFinite(q[0]) && isFinite(q[1]);
    const pt = (s) => { const E = ev(s), q = E ? P(E[0], E[1]) : null; if (q) q.s = s; return q; };   // each point keeps its parameter, for hover read-outs
    let calls = 0; const M = 60;
    const out = (q, r) => (q[0] < PL.l - M && r[0] < PL.l - M) || (q[0] > PL.r + M && r[0] > PL.r + M) || (q[1] < PL.t - M && r[1] < PL.t - M) || (q[1] > PL.b + M && r[1] > PL.b + M);
    const segDev = (q, a2, b2) => { const dx = b2[0] - a2[0], dy = b2[1] - a2[1], L2 = dx * dx + dy * dy; let f = L2 > 0 ? ((q[0] - a2[0]) * dx + (q[1] - a2[1]) * dy) / L2 : 0; f = Math.max(0, Math.min(1, f)); return Math.hypot(q[0] - a2[0] - f * dx, q[1] - a2[1] - f * dy); };
    const rec = (s0, q0, s2, q2, d) => {
      if (!fin(q0) || !fin(q2)) { pts.push(fin(q2) ? q2 : null); return; }
      const sm = 0.5 * (s0 + s2), qm = pt(sm); calls++;
      if (!fin(qm)) { pts.push(q2); return; }
      const L = Math.hypot(q2[0] - q0[0], q2[1] - q0[1]);
      const need = !(out(q0, q2) && out(q0, qm)) && (segDev(qm, q0, q2) > 0.4 || L > 48);
      if (need && d < 16 && calls < cap && sm !== s0 && sm !== s2) { rec(s0, q0, sm, qm, d + 1); rec(sm, qm, s2, q2, d + 1); }
      else if (need && calls >= cap && segDev(qm, q0, q2) > 3) { pts.push(null); pts.push(q2); }   // out of budget on a bend: leave a gap
      else pts.push(q2);
    };
    if (!seeds.length) return pts;
    let sP = seeds[0], qP = pt(sP); pts.push(fin(qP) ? qP : null);
    for (let i = 1; i < seeds.length; i++) { const s = seeds[i], q = pt(s); rec(sP, qP, s, q, 0); sP = s; qP = q; }
    return pts;
  }
  const s1TraceF = (fn, seeds, PL, cap) => s1TraceS((s) => fn(s), seeds, (s) => [s], PL, cap);   // a curve given straight to the screen by its parameter
  const s1Seeds = (s0, lo, hi, span, n = 0) => {   // s0, s0 +- span x 10^(k/4 - 11) for k = 0..84, and n even steps over [lo, hi] when both are finite
    const v = [s0]; for (let k = 0; k <= 84; k++) { const ds = span * Math.pow(10, k / 4 - 11); v.push(s0 + ds, s0 - ds); }
    if (isFinite(lo)) v.push(lo); if (isFinite(hi)) v.push(hi);
    if (n && isFinite(lo) && isFinite(hi)) for (let i = 1; i < n; i++) v.push(lo + (hi - lo) * i / n);
    return [...new Set(v.filter(s => s >= lo && s <= hi))].sort((a, b) => a - b);
  };
  function s1Clip(a, b, lo, hi) {   // Liang-Barsky: the part of segment ab inside the square [lo, hi]^2
    let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] - lo], [dx, hi - a[0]], [-dy, a[1] - lo], [dy, hi - a[1]]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    return { a: [a[0] + t0 * dx, a[1] + t0 * dy], b: [a[0] + t1 * dx, a[1] + t1 * dy], c0: t0 > 0, c1: t1 < 1 };
  }
  function s1Path(ctx, pts) {   // a polyline (null breaks it), each segment clipped to a box well outside the canvas
    let pen = false, prev = null;
    for (const q of pts) {
      if (!q) { pen = false; prev = null; continue; }
      if (prev) { const c = s1Clip(prev, q, -2e4, 2e4); if (c) { if (!pen || c.c0) ctx.moveTo(c.a[0], c.a[1]); ctx.lineTo(c.b[0], c.b[1]); pen = !c.c1; } else pen = false; }
      prev = q;
    }
  }
  function s1LastIn(pts, PL, right = true) {   // the on-screen point of a curve nearest the right (or left) edge, for its label
    let best = null; for (const q of pts) if (q && q[0] >= PL.l + 40 && q[0] <= PL.r && q[1] >= PL.t + 30 && q[1] <= PL.b - 22 && (!best || (right ? q[0] > best[0] : q[0] < best[0]))) best = q; return best;
  }
  // Grid lines as contours of the other coordinates over the plot. Each lattice node (every g px) is taken back to its event (each
  // chart is one to one) and given its galactic t and x and its radar time and distance; marching squares draws every level, and
  // chains the pieces into polylines (so dashes run on). Where three or more levels cross one cell the lines are closer than half
  // of g, and that cell draws none of them. Exact at the nodes, so it holds at any compression, unlike sampling a line along its
  // own parameter.
  // sx: the side of the line a chart's X stands for (in "distance from you" each side is contoured separately, X >= 0 only: half)
  function s1Contours(c, p, Q, tc, PL, g, fams, sx = 1, half = false) {   // tc: a screen point -> the chart's own coordinates
    const nx = Math.ceil(PL.w / g) + 1, ny = Math.ceil(PL.h / g) + 1, N = nx * ny, F = fams.map(() => new Float64Array(N)), needR = fams.some(f => f.radar);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) { const cq = tc(PL.l + i * g, PL.t + j * g), X0 = cq[0], Y = cq[1], X = sx * X0, n = j * nx + i; let U, V, ta = NaN, tb = NaN;
        if ((half && X0 < 0) || !isFinite(X0) || !isFinite(Y)) { for (let f = 0; f < fams.length; f++) F[f][n] = NaN; continue; }
        if (c === 'radar') { ta = Y - X; tb = Y + X; U = s1Ship(p, ta).u; V = s1Ship(p, tb).v; }
        else { const e = s1Inv(c, p, Q, X, Y); U = e[0]; V = e[1]; if (needR) { ta = s1TauU(p, U); tb = s1TauV(p, V); } }
        for (let f = 0; f < fams.length; f++) F[f][n] = fams[f].f(U, V, ta, tb); } }
    return fams.map((fm, f) => s1March(F[f], nx, ny, g, PL, fm.st, fm.skip));
  }
  function s1March(v, nx, ny, g, PL, st, skip) {
    const N = nx * ny, N2 = 2 * N, adj = new Map(), pos = new Map(), dense = [];
    const link = (k1, k2) => { let a = adj.get(k1); if (!a) adj.set(k1, a = []); a.push(k2); let b = adj.get(k2); if (!b) adj.set(k2, b = []); b.push(k1); };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const n = j * nx + i, a = v[n], b = v[n + 1], cc = v[n + nx + 1], d = v[n + nx];
      if (!(isFinite(a) && isFinite(b) && isFinite(cc) && isFinite(d))) continue;
      const mn = Math.min(a, b, cc, d), mx = Math.max(a, b, cc, d), k0 = Math.ceil(mn / st), k1 = Math.floor(mx / st);
      if (k1 < k0) continue;
      if (k1 - k0 >= 2) { dense.push(PL.l + i * g, PL.t + j * g); continue; }
      const x0 = PL.l + i * g, y0 = PL.t + j * g;
      for (let k = k0; k <= k1; k++) {
        const L = k === 0 ? 0 : k * st; if (skip && skip(L)) continue;
        const fa = a > L, fb = b > L, fc = cc > L, fdd = d > L; if (fa === fb && fb === fc && fc === fdd) continue;
        const base = k * N2, eT = base + n, eB = base + n + nx, eL = base + N + n, eR = base + N + n + 1;   // top, bottom, left, right edges
        const at = (e, xA, yA, fA, xB, yB, fB) => { if (!pos.has(e)) { const t = (L - fA) / (fB - fA); pos.set(e, [xA + (xB - xA) * t, yA + (yB - yA) * t]); } return e; };
        const E = [];
        if (fa !== fb) E.push(at(eT, x0, y0, a, x0 + g, y0, b));
        if (fb !== fc) E.push(at(eR, x0 + g, y0, b, x0 + g, y0 + g, cc));
        if (fdd !== fc) E.push(at(eB, x0, y0 + g, d, x0 + g, y0 + g, cc));
        if (fa !== fdd) E.push(at(eL, x0, y0, a, x0, y0 + g, d));
        if (E.length === 2) link(E[0], E[1]);
        else if (E.length === 4) {   // a saddle: decide by the cell's centre
          if (((a + b + cc + d) / 4 > L) === fa) { link(eT, eR); link(eB, eL); } else { link(eT, eL); link(eR, eB); }
        }
      }
    }
    const done = new Set(), polys = [];
    const walk = (s) => { const pts = []; let prev = null, cur = s; while (cur !== undefined && !done.has(cur)) { done.add(cur); pts.push(pos.get(cur)); const nb = adj.get(cur); const nx2 = nb.find(z => z !== prev && !done.has(z)); prev = cur; cur = nx2; }
      if (prev !== null && adj.get(prev).includes(s) && pts.length > 2) pts.push(pos.get(s)); return pts; };
    for (const [k, nb] of adj) if (nb.length === 1 && !done.has(k)) polys.push({ L: Math.floor(k / N2) * st, pts: walk(k) });
    for (const k of adj.keys()) if (!done.has(k)) polys.push({ L: Math.floor(k / N2) * st, pts: walk(k) });
    return { polys, dense };
  }
  const s1FlashD = () => [+document.getElementById('s1fh').value, +document.getElementById('s1fd').value];   // flashes per grid step: home (or the star you orbit), the destination (or the source you follow)
  const s1Static = (Q, x0) => (x0 < Q.x ? Q.u + x0 : x0 > Q.x ? Q.v - x0 : Q.t);   // galactic time of the event you see now on a body at rest at x0
  function s1Options() {   // the axis targets: the destination (your line of flight), home (the same line, reversed), the Galactic centre, landmarks, a picked body
    const sel = document.getElementById('s1axis'), orbit = S.mode !== 'transit', L = orbit ? loopP() : null, main = orbit ? L.centreKey : S.sel, opts = [];
    if (orbit) {   // on an orbit: toward the star you orbit (the default), the source you follow, home and the landmarks
      const cen = byKey.get(main), f = byKey.get(S.loopSel);
      opts.push(['dest', `${main === 'earth' ? 'the Sun' : dispName(cen)}: the centre of your orbit`]);
      if (f && f.key !== main) opts.push([f.key, `${dispName(f)}: the source you follow`]);
      if (main !== 'earth') opts.push(['earth', 'home']);
    } else opts.push(['dest', `${dispName(byKey.get(S.sel))}: your line of flight`], ['earth', 'home: your line of flight, reversed']);
    for (const k of ['gc', 'far', 'plei', 'ori']) if (k !== main && byKey.get(k) && !opts.some(x => x[0] === k)) opts.push([k, dispName(byKey.get(k))]);
    PINNED.forEach(q => { if (q.key !== main && !opts.some(x => x[0] === q.key)) opts.push([q.key, dispName(q)]); });
    if (S1.target === main) S1.target = 'dest';
    document.getElementById('s1fit').textContent = orbit ? 'Fit the orbit' : 'Fit the ride';
    document.getElementById('s1fhl').textContent = orbit ? 'from the star you orbit' : 'from home'; document.getElementById('s1fdl').textContent = orbit ? 'from the source you follow' : 'from the destination';
    { const a = S.g * G_LY, cs = document.getElementById('s1core'); cs.innerHTML = [0.01, 0.1, 1, 10, 100, 1000, 1e4].map(m => `<option value="${m}">${lyF(m / a)}${m === 1 ? ' (c²/a)' : ''}</option>`).join(''); cs.value = String(S1.core); }
    if (S1.target && !opts.some(x => x[0] === S1.target)) { const q = byKey.get(S1.target); if (q) opts.push([S1.target, `${dispName(q)} (picked)`]); else S1.target = 'dest'; }
    sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); sel.value = S1.target;
    const ax = S1.across === 'axis', pl = S1.across === 'plane'; document.getElementById('s1axisctl').hidden = !ax; document.getElementById('s1fadectl').hidden = !ax && !pl;
    document.getElementById('s1fadetxt').textContent = pl ? 'Fade off the plane' : 'Fade off the axis'; document.getElementById('s1v3ctl').hidden = !pl;
    const shown = S1.anim3 && S1.anim3.dir === 'out' ? S1.anim3.to : S1.across;   // mid-tilt out of the plane: the way you asked for
    document.querySelectorAll('#s1across button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.a === shown)));
  }
  // Changing the way across is animated. Between "distance from you" and "along an axis" every line moves point by point from
  // one to the other (as when the chart changes; the old way's geometry rides in the animation). The 2D plane tilts in from (and
  // back down to) edge-on, where it is the 1D chart along the axis, with a short cross-fade for the lines the two draw differently.
  const s1Snap = () => { try { const c = document.createElement('canvas'); c.width = s1c.width; c.height = s1c.height; c.getContext('2d').drawImage(s1c, 0, 0); return c; } catch (e) { return null; } };
  const s1GeomNow = () => (S.mode === 'transit' ? ((p) => s1Geom(p, s1Q(p)))(curTrip()) : s1GeomOrbit());
  function s1FlatRot(Gx) {   // the 2D plane's turn that lays it edge-on, with a 1D chart's axis across the screen and time up
    const E = mapAxes(mapPlaneTarget()), orbit = S.mode !== 'transit';
    const n = Gx.mode === 'off' ? Gx.nG : orbit ? Gx.uQ : scl(Gx.m, Gx.mode === 'lof' ? Gx.sg : 1);
    return { az: -Math.atan2(dot(n, E.EY), dot(n, E.EX)) + (orbit ? 0 : Math.atan2(dot(Gx.m, E.EY), dot(Gx.m, E.EX))), el: 0 };
  }
  function s1SetAcross(a) {
    const A3 = S1.anim3;
    if (A3 && A3.dir === 'out') { if (a === 'plane') S1.anim3 = null; else A3.to = a; s1Options(); drawST1(); return; }   // changed mind mid-tilt
    if (a === S1.across) return;
    const was = S1.across, live = !reduce && S1.PL && PANEL.st1, Gold = live ? s1GeomNow() : null, now = performance.now();
    S1.anim = null; S1.anim3 = null; S1.snap = null; s1Tip.hidden = true;
    // to or from the 2D plane: the 1D chart is drawn twice before the browser paints, whole (snapF) and with only its own lines on
    // a transparent background (snapX); its view says where the plane must be edge-on for the two to coincide
    const grab1D = () => { const F = s1Snap(); S1.only1D = true; drawST1(); S1.only1D = false; const Xs = s1Snap(); return [F, Xs]; };
    const eq = (v, Gx) => { const Y0 = S1.chart === 'gal' ? Gx.Q.t : Gx.Q.tau, tK = (S1.lock ? 1 : S1.stretch) * (v.a || 1); return { v: { k: v.k, cx: v.cx, cy: (Y0 - v.cy) * tK }, tK }; };
    if (Gold && was !== 'plane' && a !== 'plane' && S1.view) S1.anim = { from: S1.chart, v0: { ...S1.view }, G: Gold, t0: now, mode: 'across' };
    else if (Gold && a === 'plane' && S1.view) { const [F, Xs] = grab1D(), q = eq(S1.view, Gold); S1.vmode = 'fit';
      S1.anim3 = { dir: 'in', t0: now, dur: 1800, flat: s1FlatRot(Gold), G1: Gold, v0: q.v, tK: q.tK, snapF: F, snapX: Xs }; }
    else if (Gold && was === 'plane') {
      const v3 = S1.v3 ? { ...S1.v3 } : null; S1.across = a; S1.vmode = 'fit'; const Gt = s1GeomNow(); drawST1(); const [F, Xs] = grab1D(), v = S1.view; S1.across = 'plane';
      const q = v ? eq(v, Gt) : null;
      S1.anim3 = { dir: 'out', t0: now, dur: 1600, to: a, rot0: { ...S1.rot }, flat: s1FlatRot(Gt), G1: Gt, v0: v3, vEnd: q && q.v, tK: q ? q.tK : 1, snapF: F, snapX: Xs };
      s1Options(); drawST1(); return; }
    if (a === 'plane' || was === 'plane') S1.vmode = 'fit';
    S1.across = a;
    if (S1.vmode === 'free' && S1.view && S1.PL) S1.view = { ...S1.view, cx: a === 'dist' ? (S1.PL.w / 2 - 8) / S1.view.k : 0 };
    s1Options(); drawST1(); drawMap();
  }
  const s1Again = () => { if (!S1.rafQ) { S1.rafQ = true; requestAnimationFrame(() => { S1.rafQ = false; drawST1(); }); } };
  function s1SnapOver(ctx) {   // the last frame of the old way across, fading out over the new one
    const sn = S1.snap; if (!sn || !sn.img) { S1.snap = null; return; }
    const f = Math.min(1, (performance.now() - sn.t0) / sn.dur); if (f >= 1) { S1.snap = null; return; }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - f; ctx.drawImage(sn.img, 0, 0); ctx.restore(); s1Again();
  }
  function s1SetTarget(k) { S1.target = k || 'dest'; S1.anim = null; s1Options(); drawST1(); drawMap(); }
  function s1SetChart(c) {
    if (!S1_NAME[c] || c === S1.chart) return;
    const orbit = S.mode !== 'transit', p = orbit ? null : curTrip();
    if ((S1.view || S1.v3) && S1.PL) {
      const G = orbit ? s1GeomOrbit() : s1Geom(p, s1Q(p)), v0 = S1.view ? { ...S1.view } : null;
      if (!orbit && S1.vmode === 'free' && G.mode !== 'off' && G.mode !== 'plane' && v0 && S1.scale === 'lin') { const sx = G.mode === 'dist' ? 1 : G.sg, [U, V] = s1Inv(S1.chart, p, G.Q, sx * v0.cx, v0.cy), q = s1LineXY(G, c, U, V); if (isFinite(q[0]) && isFinite(q[1])) S1.view = { cx: G.mode === 'dist' ? v0.cx : q[0], cy: q[1], k: v0.k }; }
      S1.anim = { from: S1.chart, v0, t0: performance.now(), mode: G.mode };
    }
    S1.chart = c;
    document.querySelectorAll('#s1chart button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === c)));
    s1Tip.hidden = true; drawST1();
  }
  document.querySelectorAll('#s1chart button').forEach(b => b.addEventListener('click', () => s1SetChart(b.dataset.c)));
  document.querySelectorAll('#s1across button').forEach(b => b.addEventListener('click', () => s1SetAcross(b.dataset.a)));
  document.getElementById('s1axis').addEventListener('change', (e) => s1SetTarget(e.target.value));
  for (const id of ['s1grid', 's1now', 's1flash', 's1fade', 's1stars']) document.getElementById(id).addEventListener('change', () => drawST1());
  const s1ScaleUI = () => { document.getElementById('s1mixctl').hidden = S1.scale !== 'mixed'; document.getElementById('s1corectl').hidden = S1.scale === 'lin' || (S1.scale === 'mixed' && S1.sx === 'lin' && S1.stm === 'lin'); };
  // a change of scale morphs point by point from the old warp and view to the new ones, as a change of chart does (not in the
  // 2+1D plane, and not before the chart has been drawn)
  const s1WarpAnim = (was) => {
    if (!S1.view || !S1.PL || S1.across === 'plane' || was.scale === S1.scale) return null;
    const orbit = S.mode !== 'transit', p = orbit ? null : curTrip(), G = orbit ? s1GeomOrbit() : s1Geom(p, s1Q(p));
    return G.mode === 'plane' ? null : { from: S1.chart, v0: { ...S1.view }, t0: performance.now(), mode: G.mode, warp: was };
  };
  document.getElementById('s1scale').addEventListener('change', (e) => { const was = { scale: S1.scale, sx: S1.sx, stm: S1.stm, core: S1.core };
    S1.scale = e.target.value; s1ScaleUI(); S1.vmode = S1.vmode === 'near' ? 'near' : 'fit'; S1.anim = s1WarpAnim(was); drawST1(); });
  function s1SetScale(v) { const el = document.getElementById('s1scale'); if (el.value !== v && [...el.options].some(o => o.value === v)) { el.value = v; el.dispatchEvent(new Event('change')); } }
  for (const [id, k] of [['s1sx', 'sx'], ['s1stm', 'stm']]) document.getElementById(id).addEventListener('change', (e) => { S1[k] = e.target.value; s1ScaleUI(); if (S1.vmode !== 'near') S1.vmode = 'fit'; S1.anim = null; drawST1(); });
  for (const id of ['s1fh', 's1fd']) document.getElementById(id).addEventListener('change', () => drawST1());
  document.getElementById('s1core').addEventListener('change', (e) => { S1.core = +e.target.value; if (S1.vmode !== 'near') S1.vmode = 'fit'; drawST1(); });
  document.getElementById('s1lock').addEventListener('change', (e) => { S1.lock = e.target.checked; s1SyncStretch(); if (S1.vmode !== 'near') S1.vmode = 'fit'; drawST1(); });
  document.getElementById('s1stretch').addEventListener('input', (e) => { S1.stretch = Math.pow(10, +e.target.value); s1SyncStretch(); drawST1(); });
  document.getElementById('s1fit').addEventListener('click', () => { S1.vmode = 'fit'; drawST1(); });
  document.getElementById('s1near').addEventListener('click', () => { if (!S1.PL) return; S1.vmode = 'near'; S1.view = { cx: 0, cy: 0, k: s1NearK(S.g * G_LY, S1.PL) }; S1.v3 = { cx: 0, cy: 0, k: s1NearK(S.g * G_LY, S1.PL) / 2 }; drawST1(); });
  // the classic 2+1D model in full screen or a headset, in the frame nearest this chart
  const s1Frame3 = () => ({ gal: 'gal', mcrf: 'ship', lc: 'acc', radar: 'acc' }[S1.chart]);
  document.getElementById('s1v3d').addEventListener('click', () => { ST3.frame = s1Frame3(); open360({ mode: 'st' }); });
  document.getElementById('s1vxr').addEventListener('click', () => { ST3.frame = s1Frame3(); startXR('st', 's1v3note'); });
  // the Maps panel draws the axis while this panel uses one
  s1AxisFn = () => { if (!PANEL.st1 || S1.across !== 'axis') return null; const G = S.mode === 'transit' ? ((p) => s1Geom(p, s1Q(p)))(curTrip()) : s1GeomOrbit(); return { n: G.nG, name: G.tk === 'earth' && S.mode !== 'transit' && loopP().centreKey === 'earth' ? 'the Sun' : dispName(byKey.get(G.tk)) }; };
  const s1Local = (e) => { const r = s1c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const s1KY = (v) => v.k * (S1.lock ? 1 : S1.stretch) * (v.a || 1);   // px per year: the time stretch, when light need not run at 45 degrees
  const s1ViewXY = (sx, sy) => { const v = S1.view, PL = S1.PL; return [v.cx + (sx - PL.cx) / v.k, v.cy - (sy - PL.cy) / s1KY(v)]; };   // the plot's (scaled) coordinates
  const s1Chart = (sx, sy) => { const q = s1ViewXY(sx, sy); return S1.uw ? S1.uw(q[0], q[1]) : q; };   // the chart's own coordinates
  const s1Hit = (q) => { let best = null, bd = 81; for (const dt of S1.dots) { const d2 = (dt.x - q[0]) ** 2 + (dt.y - q[1]) ** 2; if (d2 < bd) { bd = d2; best = dt; } } return best; };
  function s1HitLine(q) {   // the line nearest the pointer, within 5 px (grid lines yield to the others when about as near)
    let best = null, bd = Infinity;
    for (const hh of S1.hits || []) { const b = hh.bb; if (q[0] < b[0] - 6 || q[0] > b[2] + 6 || q[1] < b[1] - 6 || q[1] > b[3] + 6) continue;
      let pr = null;
      for (const pt of hh.pts) {
        if (!pt || !isFinite(pt[0]) || !isFinite(pt[1])) { pr = null; continue; }
        if (pr) { const dx = pt[0] - pr[0], dy = pt[1] - pr[1], L2 = dx * dx + dy * dy; let f = L2 > 0 ? ((q[0] - pr[0]) * dx + (q[1] - pr[1]) * dy) / L2 : 0; f = Math.max(0, Math.min(1, f));
          const ex = pr[0] + f * dx - q[0], ey = pr[1] + f * dy - q[1], d2 = ex * ex + ey * ey;
          if (d2 <= 25) { const sc = d2 + (hh.pri ? 0 : 6) - (hh.pri === 2 ? 4 : 0); if (sc < bd) { bd = sc; best = { hh, s: pr.s != null && pt.s != null ? pr.s + (pt.s - pr.s) * f : (pt.s != null ? pt.s : pr.s), y: pr[1] + f * dy }; } } }
        pr = pt; } }
    return best;
  }
  function s1Zoom(f, sx, sy, how) {   // zoom about a point on screen, keeping the point under it fixed; how: 'time' or 'space' stretches one axis only
    if (S1.across === 'plane') {   // the 2D plane: zoom about the pointer; Shift stretches time
      const v = S1.v3; if (!v) return;
      if (how === 'time') { if (S1.lock) { S1.lock = false; document.getElementById('s1lock').checked = false; } S1.stretch = Math.max(1e-4, Math.min(1e4, S1.stretch * f)); s1SyncStretch(); drawST1(); return; }
      const a = v.cx + (sx - S1.PL.cx) / v.k, b = v.cy + (sy - S1.PL.cy) / v.k, k = Math.max(1e-12, Math.min(1e12, v.k * f));
      S1.v3 = { cx: a - (sx - S1.PL.cx) / k, cy: b - (sy - S1.PL.cy) / k, k }; S1.vmode = 'free'; S1.anim = null; drawST1(); return;
    }
    if (!S1.view) return; const [X, Y] = s1ViewXY(sx, sy), v = S1.view;
    if (how) { if (S1.lock) { S1.lock = false; document.getElementById('s1lock').checked = false; } S1.stretch = Math.max(1e-4, Math.min(1e4, S1.stretch * (how === 'time' ? f : 1 / f))); }
    const k = how === 'time' ? v.k : Math.max(1e-12, Math.min(1e12, v.k * f));
    S1.view = { cx: X - (sx - S1.PL.cx) / k, cy: Y + (sy - S1.PL.cy) / s1KY({ k, a: v.a }), k, a: v.a }; S1.vmode = 'free'; S1.anim = null; s1SyncStretch(); drawST1();
  }
  function s1SyncStretch() { const r = document.getElementById('s1stretch'), o = document.getElementById('s1stretchout'); r.value = String(Math.log10(S1.stretch)); o.textContent = `${num(S1.stretch, 3)}`; document.getElementById('s1stretchctl').hidden = S1.lock; }
  s1c.addEventListener('pointerdown', (e) => {
    if (!(S1.across === 'plane' ? S1.v3 : S1.view)) return; s1c.setPointerCapture(e.pointerId); S1.ptrs.set(e.pointerId, s1Local(e));
    if (S1.ptrs.size === 1) S1.drag = { at: s1Local(e), v: S1.view ? { ...S1.view } : null, v3: S1.v3 ? { ...S1.v3 } : null, rot: { ...S1.rot }, pan: e.shiftKey, moved: false };
    else if (S1.ptrs.size === 2) { const [a, b] = [...S1.ptrs.values()]; S1.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; S1.drag = null; }
    s1Tip.hidden = true;
  });
  s1c.addEventListener('pointermove', (e) => {
    const q = s1Local(e);
    if (S1.ptrs.has(e.pointerId)) S1.ptrs.set(e.pointerId, q);
    if (S1.pinch && S1.ptrs.size === 2) { const [a, b] = [...S1.ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; s1Zoom(d / S1.pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); S1.pinch.d = d; return; }
    if (S1.drag) { const dx = q[0] - S1.drag.at[0], dy = q[1] - S1.drag.at[1]; if (Math.abs(dx) + Math.abs(dy) > 3) S1.drag.moved = true;
      if (S1.drag.moved && S1.across === 'plane') {   // the 2D plane: drag turns it, Shift-drag pans
        const d0 = S1.drag;
        if (d0.pan && d0.v3) { S1.v3 = { cx: d0.v3.cx - dx / d0.v3.k, cy: d0.v3.cy - dy / d0.v3.k, k: d0.v3.k }; S1.vmode = 'free'; }
        else S1.rot = { az: d0.rot.az + dx * 0.01, el: Math.max(-0.3, Math.min(1.45, d0.rot.el + dy * 0.01)) };
        S1.anim = null; s1Tip.hidden = true; drawST1(); return; }
      if (S1.drag.moved && S1.drag.v) { const v = S1.drag.v; S1.view = { cx: v.cx - dx / v.k, cy: v.cy + dy / s1KY(v), k: v.k, a: v.a }; S1.vmode = 'free'; S1.anim = null; drawST1(); } return; }
    if (e.pointerType !== 'touch') s1Hover(q);
  });
  const s1Up = (e) => { S1.ptrs.delete(e.pointerId); if (S1.ptrs.size < 2) S1.pinch = null;
    if (!S1.ptrs.size) { const d = S1.drag; S1.drag = null; if (d && !d.moved) { const hit = s1Hit(s1Local(e)); if (hit) s1SetTarget(hit.o.key === S.sel ? 'dest' : hit.o.key); if (e.pointerType === 'touch') s1Hover(s1Local(e)); } } };
  s1c.addEventListener('pointerup', s1Up); s1c.addEventListener('pointercancel', s1Up);
  s1c.addEventListener('pointerleave', () => { if (!S1.drag) s1Tip.hidden = true; });
  s1c.addEventListener('wheel', (e) => { e.preventDefault(); const q = s1Local(e); s1Zoom(Math.exp(-e.deltaY * 0.0015), q[0], q[1], e.shiftKey ? 'time' : e.altKey ? 'space' : null); }, { passive: false });   // Shift: stretch time; Alt: stretch space
  s1c.addEventListener('dblclick', () => { S1.vmode = 'fit'; drawST1(); });
  function s1Hover(q) {
    const PL = S1.PL, plane = S1.across === 'plane'; if (!(plane ? S1.v3 : S1.view) || S1.anim || S1.anim3 || S1.snap || q[0] < PL.l - 8 || q[0] > PL.r || q[1] < PL.t || q[1] > PL.b) { s1Tip.hidden = true; return; }
    const orbit = S.mode !== 'transit', p = orbit ? null : curTrip(), G = orbit ? s1GeomOrbit() : s1Geom(p, s1Q(p)), Q = G.Q;
    const ly = (v) => `${v < 0 ? '−' : ''}${lyF(Math.abs(v))}`, yr = (v) => `${v < 0 ? '−' : ''}${yrs(Math.abs(v))}`;
    const row = (k, v) => `<div><span class="k">${k}</span> <span class="v">${v}</span></div>`, rows = [];
    const hit = s1Hit(q);
    if (hit) {   // a body: what you see of it now, in every chart's measure
      const o = hit.o, Gd = { ...G, mode: 'dist' }, P3 = o.p, r = len(sub(P3, G.XQ)), ts = Q.t - r, lc = s1Obj(Gd, 'lc', ts, P3), rd = s1Obj(Gd, 'radar', ts, P3);
      rows.push(`<b>${o.proc ? procObj(o.idx).name : dispName(o)}</b>`);
      rows.push(row('Seen now', `its galactic time ${yr(ts)}, light ${yrs(r)} old in the galactic frame`));
      rows.push(row('How far', `${lyF(r)} in the galactic frame · ${lyF(lc[0])} in your rest frame (its light age there) · ${lyF(rd[0])} by radar`));
      if (G.mode !== 'dist') rows.push(row(plane ? 'Off the plane' : 'Off the axis', `${lyF(Math.abs(hit.w))} in this chart`));
      rows.push(`<div class="k" style="margin-top:4px">${G.mode === 'off' || G.mode === 'lof' ? 'Click to make it the axis' : 'Click to make it the axis for "Along an axis"'}</div>`);
    } else if (s1HitLine(q)) {   // a line: what it is, and its value under the pointer
      const ln = s1HitLine(q), r = ln.hh.txt(ln.s, [q[0], ln.y]);
      rows.push(`<b>${r[0]}</b>`); if (r[1]) rows.push(`<div class="v" style="max-width:340px;white-space:normal">${r[1]}</div>`);
    } else if (G.mode === 'off' || plane || orbit) { s1Tip.hidden = true; return; }
    else {   // an event on the line: toward the destination and toward home it is a different event
      const [X, Y] = s1Chart(q[0], q[1]);
      const sides = G.mode === 'dist' ? [[1, `toward ${dispName(byKey.get(S.sel))}`], [-1, 'toward home']] : [[G.sg, '']];
      for (const [sx, nm] of sides) {
        const [U, V] = s1Inv(S1.chart, p, Q, sx * X, Y); if (!isFinite(U) || !isFinite(V)) continue;
        const t = (U + V) / 2, x = (V - U) / 2, rd = s1Radar(p, U, V), mc = s1Map('mcrf', p, Q, U, V), seen = s1Seen(Q, U, V), fut = U >= Q.u && V >= Q.v;
        rows.push(`<b>${nm ? nm[0].toUpperCase() + nm.slice(1) + ': ' : ''}${seen ? 'in your past (seen)' : fut ? 'in your future (you can still reach it)' : 'elsewhere (no signal links it with you now)'}</b>`);
        rows.push(row('Galactic frame', `t ${yr(t)} · ${ly(x)} from home · ${lyF(Math.abs(x - Q.x))} from you`));
        rows.push(row('Your rest frame now', `t′ ${yr(mc[1])} · ${lyF(Math.abs(mc[0]))} away`));
        if (seen) { const lc = s1Map('lc', p, Q, U, V); rows.push(row('Your light cone', `received at ship time ${yr(lc[1] + Math.abs(lc[0]))}, light age ${lyF(Math.abs(lc[0]))} then`)); }
        else rows.push(row('Your light cone', 'not received yet: charted in your rest frame now'));
        rows.push(row('Your radar', `time ${yr(rd.tr)} · distance ${lyF(Math.abs(rd.rho))}${Math.max(rd.ta, rd.tb) > Q.tau + 1e-12 ? ' (the echo is still to come: your plan)' : ''}`));
      }
    }
    s1Tip.innerHTML = rows.join(''); s1Tip.hidden = false;
    const tw = s1Tip.offsetWidth, th = s1Tip.offsetHeight; let lx = q[0] + 14, ly2 = q[1] + 14;
    if (lx + tw > S1.w) lx = Math.max(0, q[0] - tw - 14); if (ly2 + th > S1.h) ly2 = Math.max(0, q[1] - th - 14);
    s1Tip.style.left = lx + 'px'; s1Tip.style.top = ly2 + 'px';
  }
  // ---- "2D plane": the map's plane across (two axes) and time up, in an oblique view you turn by dragging. Each event goes to its
  // chart's distance and time, in the direction that chart gives it (galactic positions; positions in your rest frame now; for
  // the light-cone and radar charts, the galactic direction its light arrives from, at reception), split into
  // its two components in the plane and its height off it, which fades it. The scales act on the distance from you and the
  // chart's time about you, so light still runs at 45 degrees, on cones round your time axis.
  function drawST1Plane(X) {
    const { ctx, w, h, PL, NAR, fd, G, orbit, p, LO, c1, dName, fol, hit, setCap, yr } = X, Q = G.Q;
    const YQ = (c) => (c === 'gal' ? Q.t : Q.tau);
    const Wf = s1WarpFns(S1.scale, S1.core / (orbit ? LO.a : p.a), S1.sx, S1.stm), bnd = isFinite(Wf.bound);
    // separate scales for space and time: time is given its own factor so that the ride fills the view both ways
    const stA = Wf.kind === 'axes' && !Wf.same ? (() => { let xm = 1e-12, tm = 1e-12; const add = (t, P, kn) => { const sv = s1Obj(G, c1, t, P, kn); xm = Math.max(xm, Math.abs(Wf.fx(Math.hypot(sv[0], sv[3] || 0)))); tm = Math.max(tm, Math.abs(Wf.ft(sv[1] - YQ(c1)))); };
      for (const tau of orbit ? [-2, -1, 1, 2].map(i => Q.tau + i * LO.lapTau) : [0, 0.25, 0.5, 0.75, 1].map(f => f * p.tau)) { const q = G.st(tau); add(q.t, q.X, { tr: tau, tp: tau }); }
      for (const k of ['earth', orbit ? LO.centreKey : S.sel]) { const ob = byKey.get(k); if (ob && ob.p) { const r = len(sub(ob.p, G.XQ)); if (r > 0) add(Q.t - r, ob.p, { tr: Q.tau }); } }
      return Math.max(1e-3, Math.min(1e3, xm / tm)); })() : 1;
    const st1 = (S1.lock ? 1 : S1.stretch) * stA;
    const tkX = (lo, hi, px, mn) => s1WTicks(Wf.fx, lo, hi, px, mn, Wf.xLin), tkT = (lo, hi, px, mn) => s1WTicks(Wf.ft, lo, hi, px, mn, Wf.tLin);
    // the turn: on a transit measured from your line of flight (so it runs across the screen by default), on an orbit fixed in the galaxy
    // Changing to or from a 1D way across (A3), in stages. In: the lines the 1D chart also has (bodies, your worldline, flashes,
    // the "now"s and your cones along the axis) start exactly where the 1D chart draws them and move to the flat plane (uB 1 -> 0,
    // edge-on), the plane then tilts up and the view moves to the plane's own (tT), and last the 3D-only lines fade in (xA). Out:
    // the same backwards. The 1D chart's own lines (its grids, axes and shading) fade under them from a transparent copy (sX), and
    // the whole 1D frame (its labels) at the very ends (sF).
    const A3 = S1.anim3, f3 = A3 ? (S1.fz != null ? S1.fz : Math.min(1, (performance.now() - A3.t0) / A3.dur)) : 1, cl = (x) => Math.max(0, Math.min(1, x));
    let uB = 0, tT = 1, xA = 1, sX = 0, sF = 0;
    if (A3 && A3.dir === 'in') { uB = 1 - ease(cl(f3 / 0.35)); tT = ease(cl((f3 - 0.35) / 0.4)); xA = cl((f3 - 0.75) / 0.25); sX = 1 - cl(f3 / 0.3); sF = 1 - cl(f3 / 0.08); }
    if (A3 && A3.dir === 'out') { xA = 1 - cl(f3 / 0.25); tT = ease(cl((f3 - 0.25) / 0.4)); uB = ease(cl((f3 - 0.65) / 0.3)); sX = cl((f3 - 0.65) / 0.3); sF = cl((f3 - 0.94) / 0.06); }
    const e3 = tT;
    const lerpA = (a, b, t) => { const dd = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + dd * t; };
    const R3 = !A3 ? S1.rot : A3.dir === 'in' ? { az: lerpA(A3.flat.az, S1.rot.az, e3), el: A3.flat.el + (S1.rot.el - A3.flat.el) * e3 } : { az: lerpA(A3.rot0.az, A3.flat.az, e3), el: A3.rot0.el + (A3.flat.el - A3.rot0.el) * e3 };
    const azE = R3.az - (orbit ? 0 : Math.atan2(dot(G.m, G.EY), dot(G.m, G.EX))), ca = Math.cos(azE), sa = Math.sin(azE), ce = Math.cos(R3.el), se = Math.sin(R3.el);
    // chart (x, y, Y) -> warped and stretched 3D about you (x', y', T) -> the oblique view (a, b) -> the screen
    const warp = (c, x, y, Y) => { const Y0 = YQ(c); if (Wf.kind === 'lin') return [x, y, (Y - Y0) * st1];
      const r = Math.hypot(x, y), q = s1W(Wf, r, Y, Y0), k = r > 0 ? q[0] / r : 0; return [x * k, y * k, (q[1] - Y0) * st1]; };
    const proj = (q) => { let a = q[0] * ca - q[1] * sa, T = q[2]; if (q.f && uB > 0) { a += (q.f[0] - a) * uB; T += (q.f[1] - T) * uB; }   // q.f: where the 1D chart puts it (edge-on)
      return [a, -(T * ce + (q[0] * sa + q[1] * ca) * se)]; };
    const scr = (v, ab) => [PL.cx + (ab[0] - v.cx) * v.k, PL.cy + (ab[1] - v.cy) * v.k];
    const ev3 = (c, t, P, kn) => { const s = s1Obj(G, c, t, P, kn), q = warp(c, s[0], s[3] || 0, s[1]);
      if (uB > 0 && A3 && A3.G1) { const s1 = s1Obj(A3.G1, c, t, P, kn), w1 = Wf.kind === 'lin' ? [s1[0], s1[1]] : s1W(Wf, s1[0], s1[1], YQ(c)); q.f = [w1[0], (w1[1] - YQ(c)) * A3.tK]; }
      return q; };
    // the axis the 1D chart runs along, as an angle in the plane: your cones' and the "now"s' spokes start on it (it is the line of
    // flight, or your heading on an orbit, when nothing is changing)
    const nAx = A3 && A3.G1 ? (A3.G1.mode === 'off' ? A3.G1.nG : orbit ? A3.G1.uQ : scl(A3.G1.m, A3.G1.mode === 'lof' ? A3.G1.sg : 1)) : orbit ? G.uQ : G.m;
    const th0 = Math.atan2(dot(nAx, G.EY), dot(nAx, G.EX)), foldD = !!(A3 && A3.G1 && A3.G1.mode === 'dist');
    const fin3 = (q) => isFinite(q[0]) && isFinite(q[1]) && isFinite(q[2]);
    const inPl = (th) => add3(scl(G.EX, Math.cos(th)), scl(G.EY, Math.sin(th)));   // a unit direction in the plane (galactic)
    const shipEv = (c, tau) => { const q = G.st(tau); return ev3(c, q.t, q.X, { tr: tau, tp: tau }); };
    const fit3 = (c) => {   // the ride (on an orbit, two laps either side of now), and where you see home, the destination and the centre
      const pts = [[0, 0, 0]], taus = [];
      if (orbit) for (let i = -48; i <= 48; i++) taus.push(Q.tau + i / 24 * LO.lapTau); else for (let i = 0; i <= 48; i++) taus.push(p.tau * i / 48);
      for (const tau of taus) { const q = shipEv(c, tau); if (fin3(q)) pts.push(q); }
      const E0 = Math.max(1e-9, ...pts.map(q => Math.hypot(q[0], q[1], q[2])));
      const keys = ['earth', orbit ? LO.centreKey : S.sel]; if (fol) keys.push(fol.key);
      for (const k of keys) { const ob = byKey.get(k); if (!ob || !ob.p) continue; const r = len(sub(ob.p, G.XQ)); if (!(r > 0)) continue;
        const q = ev3(c, Q.t - r, ob.p), L = Math.hypot(q[0], q[1], q[2]); if (fin3(q)) pts.push(L > 3 * E0 ? scl(q, 3 * E0 / L) : q); }
      if (bnd) { const b = Wf.bound; pts.push([b, 0, 0], [-b, 0, 0], [0, b, 0], [0, -b, 0], [0, 0, b * st1], [0, 0, -b * st1]); }
      if (isFinite(Wf.bx)) pts.push([Wf.bx, 0, 0], [-Wf.bx, 0, 0], [0, Wf.bx, 0], [0, -Wf.bx, 0]);   // separate scales: a bounded axis fits whole
      if (isFinite(Wf.bt)) pts.push([0, 0, Wf.bt * st1], [0, 0, -Wf.bt * st1]);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const q of pts) { const [a, b] = proj(q); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
      return { cx: (a0 + a1) / 2, cy: (b0 + b1) / 2, k: Math.min(PL.w / (Math.max(a1 - a0, 1e-9) * 1.1), PL.h / (Math.max(b1 - b0, 1e-9) * 1.12)) };
    };
    const v1t = S1.vmode === 'fit' || !S1.v3 ? fit3(c1) : S1.vmode === 'near' ? { cx: 0, cy: 0, k: S1.v3.k } : S1.v3; S1.v3 = v1t;
    const mixV = (a, b, t) => ({ k: Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t), cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t });
    // tilting in: from the 1D chart's own view to the plane's; tilting out: from the plane's view (as you left it, panned or not)
    // to the view that puts everything where the 1D chart will draw it
    const v1 = A3 && A3.dir === 'in' && A3.v0 ? mixV(A3.v0, v1t, e3) : A3 && A3.dir === 'out' && A3.vEnd ? mixV(A3.v0 || v1t, A3.vEnd, e3) : v1t;
    if (A3 && A3.snapX && sX > 0.003) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = sX; ctx.drawImage(A3.snapX, 0, 0); ctx.restore(); }   // the 1D chart's own lines, under everything
    const XA = (fn) => { if (xA <= 0.003) return; ctx.save(); ctx.globalAlpha = xA; fn(); ctx.restore(); };   // a 3D-only block, faded while changing
    let A = S1.anim, e = 1;
    if (A && A.mode !== 'plane') S1.anim = A = null;
    if (A) { const f = S1.fz != null ? S1.fz : reduce ? 1 : Math.min(1, (performance.now() - A.t0) / 900); e = ease(f); if (f >= 1 && S1.fz == null) { S1.anim = A = null; e = 1; } }
    const vA = A ? (S1.vmode === 'fit' ? fit3(A.from) : v1) : null, mix = (a0, a1) => [a0[0] + (a1[0] - a0[0]) * e, a0[1] + (a1[1] - a0[1]) * e];
    const PO = A ? (t, P, kn) => mix(scr(vA, proj(ev3(A.from, t, P, kn))), scr(v1, proj(ev3(c1, t, P, kn)))) : (t, P, kn) => scr(v1, proj(ev3(c1, t, P, kn)));
    // on an orbit under a scale: lines that wiggle once a lap stop where a lap, in time or in distance, is under 6 px (as in the 1D modes)
    const lapC = (c) => (c === 'gal' ? LO.lapT : LO.lapTau);
    const cutMk = (dir) => (orbit && Wf.kind !== 'lin' ? (c, t, P, kn) => { const sv = s1Obj(G, c, t, P, kn), x = sv[0], y = sv[3] || 0, Y = sv[1], L = lapC(c), r = Math.hypot(x, y), a = warp(c, x, y, Y);
      const b = dir === 't' ? warp(c, x, y, Y + L) : r > 0 ? warp(c, x * (1 + 0.5 * L / r), y * (1 + 0.5 * L / r), Y) : warp(c, 0.5 * L, 0, Y); return !(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * v1.k >= 6); } : null);
    const cutT = cutMk('t'), cutX = cutMk('x'), POt = cutT ? (t, P, kn) => (cutT(c1, t, P, kn) ? null : PO(t, P, kn)) : PO, POx = cutX ? (t, P, kn) => (cutX(c1, t, P, kn) ? null : PO(t, P, kn)) : PO;
    const W3 = (q) => scr(v1, proj(q));   // a point given in warped 3D about you (the same in every chart: your cones, the now slice)
    const [yx, yy] = W3([0, 0, 0]), busy = !!A || S.playing, cap = busy ? 260 : 600;
    const gridSel = document.getElementById('s1grid').value, showNow = document.getElementById('s1now').checked, showFlash = document.getElementById('s1flash').checked;
    const Rv = 0.5 * Math.hypot(PL.w, PL.h) / v1.k, spanW = Math.max(Rv, 1e-9);   // the plot's half-diagonal, in warped units
    // rings on the now slice: the chart's own distances (warped radius f(v) for chart distance v)
    const rings = Wf.kind === 'lin' ? (() => { const st = niceStep(Rv, 4), out = []; for (let k = 1; k * st <= 1.6 * Rv && k <= 8; k++) out.push([k * st, k * st]); return out; })()
      : tkX(1e-300, bnd ? Wf.bound * 0.999 : isFinite(Wf.bx) ? Wf.bx * 0.999 : 1.6 * Rv, v1.k, 26).filter(([v, x]) => v > 0 && x * v1.k > 14).slice(0, 9);
    const LIGHT = bnd ? Wf.bound / 2 : 1.6 * Rv;   // your cones run out to here (on a Penrose diagram, to null infinity)
    // a cone's generator at chart distance u (warped length u when the scale keeps light at 45 degrees); with separate scales for
    // space and time light bends, so the generators are traced
    const axesC = Wf.kind === 'axes', bentC = axesC && !Wf.same;
    const coneTop = axesC ? Math.min(Wf.fxi(isFinite(Wf.bx) ? 0.995 * Wf.bx : 1.6 * Rv), Wf.fti(isFinite(Wf.bt) ? 0.995 * Wf.bt : 1.6 * Rv / st1)) : LIGHT;
    const cone3 = (u, th, sg) => (axesC ? [Wf.fx(u) * Math.cos(th), Wf.fx(u) * Math.sin(th), Wf.ft(sg * u) * st1] : [u * Math.cos(th), u * Math.sin(th), sg * u * st1]);
    const ray3 = (th, sg) => (bentC ? s1TraceF((u) => W3(cone3(u, th, sg)), s1Seeds(0, 0, Infinity, Wf.s0), PL, 260) : [W3([0, 0, 0]), W3(cone3(coneTop, th, sg))]);
    ctx.save(); ctx.beginPath(); ctx.rect(PL.l, PL.t, PL.w, PL.h); ctx.clip();
    const loop3 = (f, n = 96) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(W3(f(2 * Math.PI * i / n))); return pts; };
    const seg3 = (a, b) => { const p0 = W3(a), p1 = W3(b); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); };
    // the edge of a Penrose diagram: null infinity, two cones meeting on the ring of spacelike infinity
    if (bnd) XA(() => { const b = Wf.bound; ctx.strokeStyle = 'rgba(200,212,224,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); s1Path(ctx, loop3((th) => [b * Math.cos(th), b * Math.sin(th), 0])); ctx.stroke();
      ctx.strokeStyle = 'rgba(200,212,224,0.18)'; ctx.beginPath(); for (let k = 0; k < 12; k++) { const th = k * Math.PI / 6, rim = [b * Math.cos(th), b * Math.sin(th), 0]; seg3([0, 0, b * st1], rim); seg3([0, 0, -b * st1], rim); } ctx.stroke();
      ctx.fillStyle = 'rgba(200,212,224,0.7)'; ctx.font = `11px ${fd}`; const ip = W3([0, 0, b * st1]), im = W3([0, 0, -b * st1]), i0 = W3([b * ca, -b * sa, 0]);
      ctx.fillText('i⁺', ip[0] + 6, ip[1] + 4); ctx.fillText('i⁻', im[0] + 6, im[1] + 4); ctx.fillText('i⁰', i0[0] + 5, i0[1] + 4);
      hit(loop3((th) => [b * Math.cos(th), b * Math.sin(th), 0]), () => ['The edge of the Penrose diagram: spacelike infinity (i⁰)', 'The scale carries the whole of spacetime into a double cone around you; its two cones are null infinity, where light ends up, with i⁺ above and i⁻ below. Every light ray stays at 45°.'], 1); });
    // the edges of separate bounded scales: spacelike infinity as a ring, the two ends of time as rings above and below
    if (axesC && (isFinite(Wf.bx) || isFinite(Wf.bt))) XA(() => { const R = isFinite(Wf.bx) ? Wf.bx : 1.6 * Rv; ctx.strokeStyle = 'rgba(200,212,224,0.35)'; ctx.lineWidth = 1; ctx.beginPath();
      if (isFinite(Wf.bx)) s1Path(ctx, loop3((th) => [R * Math.cos(th), R * Math.sin(th), 0]));
      if (isFinite(Wf.bt)) for (const sg of [1, -1]) s1Path(ctx, loop3((th) => [R * Math.cos(th), R * Math.sin(th), sg * Wf.bt * st1]));
      ctx.stroke(); ctx.fillStyle = 'rgba(200,212,224,0.7)'; ctx.font = `11px ${fd}`;
      if (isFinite(Wf.bt)) { const ip = W3([0, 0, Wf.bt * st1]), im = W3([0, 0, -Wf.bt * st1]); ctx.fillText('time → +∞', ip[0] + 6, ip[1] - 4); ctx.fillText('time → −∞', im[0] + 6, im[1] + 12); }
      if (isFinite(Wf.bx)) { const i0 = W3([R * ca, -R * sa, 0]); ctx.fillText('distance → ∞', i0[0] + 5, i0[1] + 4); } });
    // your light cones: past (cyan) and future (amber, dashed)
    const pastRays = [], futRays = [];
    // a generator along the axis, with where the 1D chart draws it (on one side only in "distance from you")
    const rayAx = (th, sg, side) => { const pt = (u) => { const q = cone3(u, th, sg), a = q[0] * Math.cos(th0) + q[1] * Math.sin(th0); q.f = [foldD ? Math.abs(a) : a, q[2] * (A3 ? A3.tK / st1 : 1)]; return scr(v1, proj(q)); };
      return bentC ? s1TraceF(pt, s1Seeds(0, 0, Infinity, Wf.s0), PL, 260) : [pt(0), pt(coneTop)]; };
    XA(() => { ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(92,192,224,0.16)'; ctx.beginPath(); for (let k = 1; k < 12; k++) { if (k === 6) continue; const r = ray3(th0 + k * Math.PI / 6, -1); pastRays.push(r); s1Path(ctx, r); } ctx.stroke();
      for (const f of [0.5, 1]) { ctx.strokeStyle = `rgba(92,192,224,${f === 1 ? 0.4 : 0.16})`; ctx.beginPath(); s1Path(ctx, loop3((th) => cone3(coneTop * f, th, -1))); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(242,166,62,0.2)'; ctx.setLineDash([3, 4]); ctx.beginPath(); for (let k = 1; k < 8; k++) { if (k === 4) continue; const r = ray3(th0 + k * Math.PI / 4, 1); futRays.push(r); s1Path(ctx, r); } s1Path(ctx, loop3((th) => cone3(coneTop, th, 1))); ctx.stroke(); ctx.setLineDash([]); });
    { const ax = [rayAx(th0, -1), rayAx(th0 + Math.PI, -1)], axF = [rayAx(th0, 1), rayAx(th0 + Math.PI, 1)], al = A3 ? 0.4 + 0.4 * uB : 0.4;   // brighter as it becomes the 1D chart's cone
      ctx.lineWidth = 1 + 0.4 * uB; ctx.strokeStyle = `rgba(92,192,224,${al})`; ctx.beginPath(); ax.forEach(r => s1Path(ctx, r)); ctx.stroke(); pastRays.push(...ax);
      ctx.strokeStyle = `rgba(242,166,62,${A3 ? 0.3 + 0.3 * uB : 0.3})`; ctx.setLineDash([5, 4]); ctx.beginPath(); axF.forEach(r => s1Path(ctx, r)); ctx.stroke(); ctx.setLineDash([]); futRays.push(...axF); }
    const coneTxt = bentC ? 'With separate scales for space and time, light is no longer at 45°: the cone bends.' : 'A 45° cone in every chart.';
    hit(loop3((th) => cone3(coneTop, th, -1)), () => ['Your past light cone', `The light reaching you now: everything you see now lies on it. ${coneTxt}`], 1);
    for (const r of pastRays) hit(r, () => ['Your past light cone', `The light reaching you now: everything you see now lies on it. ${coneTxt}`], 1);
    hit(loop3((th) => cone3(coneTop, th, 1)), () => ['Your future light cone', 'Where light you send now goes: nothing you do now can reach an event outside it.'], 1);
    // this chart's own grid on its "now" slice: rings of its distance from you, and spokes; the time axis through you
    const rMax = rings.length ? rings[rings.length - 1][1] : Rv;
    XA(() => { ctx.strokeStyle = 'rgba(150,170,190,0.2)'; ctx.lineWidth = 1; ctx.beginPath();
      for (const [, rw] of rings) s1Path(ctx, loop3((th) => [rw * Math.cos(th), rw * Math.sin(th), 0]));
      for (let k = 0; k < 12; k++) seg3([0, 0, 0], [rMax * Math.cos(th0 + k * Math.PI / 6), rMax * Math.sin(th0 + k * Math.PI / 6), 0]);
      ctx.stroke(); });
    const own = { gal: 'galactic distance, at galactic time now', mcrf: 'distance in your rest frame, at its now', lc: 'distance in your rest frame now (not seen yet)', radar: 'radar distance, at radar time now' }[c1];
    for (const [v, rw] of rings) hit(loop3((th) => [rw * Math.cos(th), rw * Math.sin(th), 0]), () => [`${S1_NAME[c1]} · ${lyF(v)} from you`, `This chart's own grid on its "now" slice: ${own}.`], 0);
    XA(() => { ctx.strokeStyle = 'rgba(220,228,235,0.3)'; ctx.setLineDash([2, 4]); ctx.beginPath(); seg3([0, 0, -1.6 * Rv], [0, 0, 1.6 * Rv]); ctx.stroke(); ctx.setLineDash([]); });
    // the other grids, on their own "now"s: galactic distance at galactic time now, with beacons at rest; radar distance at radar time now
    const NR = busy ? 3 : 6, NB = busy ? 4 : 8, capR = busy ? 70 : 160, thR = Array.from({ length: 33 }, (_, i) => 2 * Math.PI * i / 32), rv = rings.slice(0, NR).map(r => r[0]);
    const traceRing = (f) => s1TraceF((th) => f(th), thR, PL, capR);
    if ((gridSel === 'both' || gridSel === 'gal') && c1 !== 'gal' && xA > 0.003) XA(() => {
      ctx.strokeStyle = S1_GAL + '0.34)'; ctx.setLineDash([3, 4]); ctx.beginPath();
      for (const v of rv) { const pts = traceRing((th) => PO(Q.t, add3(G.XQ, scl(inPl(th), v)))); s1Path(ctx, pts); hit(pts, () => [`Galactic grid · ${lyF(v)} from where you are now, at galactic time now`, 'One galactic moment: what a relay station at rest in the galaxy calls now, at this distance.'], 0); }
      ctx.stroke(); ctx.setLineDash([]);
    });
    if ((gridSel === 'both' || gridSel === 'gal') && xA > 0.003) XA(() => {   // beacons at rest on a polar lattice: vertical in the galactic frame
      ctx.strokeStyle = S1_GAL + '0.22)'; ctx.setLineDash([3, 4]); ctx.beginPath();
      for (const v of rv.slice(0, busy ? 2 : 3)) for (let j = 0; j < NB; j++) { const P3 = add3(G.XQ, scl(inPl(2 * Math.PI * j / NB), v)), ts = Q.t - v;
        const pts = s1TraceF((tau) => POt(s1AtRecv(G, P3, tau), P3, { tr: tau }), s1SeedsL(Q.tau, -Infinity, Infinity, spanW), PL, busy ? 60 : 280); s1Path(ctx, pts);
        hit(pts, (s) => [`Galactic grid · a beacon at rest, ${lyF(v)} from where you are now`, `The worldline of a beacon that stays put in the galaxy${s != null ? `: its galactic time ${yr(s1AtRecv(G, P3, s))}` : ''}. You see it now at ${yr(ts)}.`], 0); }
      ctx.stroke(); ctx.setLineDash([]);
    });
    if ((gridSel === 'both' || gridSel === 'radar') && c1 !== 'radar' && xA > 0.003) XA(() => {
      ctx.strokeStyle = S1_RAD + '0.32)'; ctx.beginPath();
      for (const v of rv) { const pts = traceRing((th) => { const E = s1RadarOnLine(G, Q.tau, v, 1, inPl(th)); return E ? PO(E.t, E.P, E) : null; }); s1Path(ctx, pts);
        hit(pts, () => [`Your radar grid · radar distance ${lyF(v)}, at radar time now`, 'Events whose ping and echo average to your clock now and are this far apart (×2): the echo is still to come, so it uses your plan.'], 0); }
      ctx.stroke();
    });
    // the three "now"s, as fans of spokes from you: the galactic frame's, your rest frame's and your radar time's
    const labels = [];
    if (showNow) {
      const nows = [
        { k: 'gal', txt: NAR ? 'galactic' : 'galactic now', col: S1_GAL + '0.85)', dash: [5, 4], E: (n, s) => [Q.t, add3(G.XQ, scl(n, s))] },
        { k: 'rest', txt: NAR ? 'rest frame' : 'your rest frame’s now', col: 'rgba(225,232,240,0.7)', dash: [2, 3], E: (n, s) => { const P3 = add3(G.XQ, scl(n, s)); return [Q.t + dot(G.VQ, scl(n, s)), P3]; } },
        { k: 'radar', txt: NAR ? 'radar' : 'your radar now', col: S1_RAD + '0.85)', dash: [], E: (n, s) => { const E = s1RadarOnLine(G, Q.tau, s, 1, n); return E ? [E.t, E.P, E] : null; } }];
      const nowTxt = { gal: 'What a relay station at rest in the galaxy calls now: one galactic time.', rest: 'What your momentary rest frame calls now: a plane in the galactic frame, tilted by your speed.', radar: 'Events whose ping and echo average to your clock now: the echo is still to come, so it uses your plan.' };
      const NS = 6;
      for (const n0 of nows) { if (n0.k === { gal: 'gal', mcrf: 'rest', lc: 'rest', radar: 'radar' }[c1]) continue;   // this chart's own now is its flat slice
        ctx.strokeStyle = n0.col; ctx.lineWidth = 1.2; ctx.setLineDash(n0.dash); let best = null;
        for (let j = 0; j < NS; j++) { const core = j === 0 || j === NS / 2; if (!core && xA <= 0.003) continue;
          const n = inPl(th0 + 2 * Math.PI * j / NS), pts = s1TraceF((s) => { const E = n0.E(n, s); return E ? POx(E[0], E[1], E[2]) : null; }, s1Seeds(0, 0, Infinity, spanW), PL, busy ? 120 : 300);
          ctx.globalAlpha = core ? 1 : xA; ctx.setLineDash(foldD && j === NS / 2 && uB > 0.5 ? [1, 3] : n0.dash); ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.globalAlpha = 1;
          hit(pts, () => [n0.txt[0].toUpperCase() + n0.txt.slice(1), nowTxt[n0.k]]); const q = s1LastIn(pts, PL, true); if (q && (!best || q[0] > best[0])) best = q; }
        ctx.setLineDash([]); if (best) labels.push({ x: best[0], y: best[1], txt: n0.txt, col: n0.col, right: true });
      }
    }
    // flashes from home and the destination (on an orbit: the star you orbit and the source you follow), along their light rays to you
    if (showFlash) {
      const ySpan = PL.h / v1.k / st1, stF = niceStep(Wf.kind === 'lin' ? ySpan : Math.max(Wf.fti(Math.min(ySpan / 2, bnd ? Wf.bound * 0.99 : isFinite(Wf.bt) ? Wf.bt * 0.99 : Infinity)) * 2, 1e-9), 7), NF = busy ? 4 : 8;
      const src = orbit ? [[byKey.get(LO.centreKey), LO.centreKey === 'earth' ? css('--home') : ST_GC], [fol, css('--dest')]] : [[byKey.get('earth'), css('--home')], [byKey.get(S.sel), css('--dest')]];
      ctx.lineWidth = 1;
      const FD = s1FlashD();
      for (const [si, [ob, col]] of src.entries()) {
        const dn = FD[si], stS = stF / (dn || 1), NS = Math.min(240, Math.round(NF * Math.max(1, dn)));
        if (!dn || !ob || len(sub(ob.p, G.XQ)) < 1e-9 * Math.max(1, len(ob.p))) continue; ctx.strokeStyle = col;
        for (let i = -NS; i <= NS; i++) {
          const T = (Math.round(Q.t / stS) + i) * stS; if (!orbit && T < -len(ob.p)) continue;
          const tr = G.recv(T, ob.p), sr = G.st(tr), R = sr.t - T; if (!(R > 0)) continue;
          const fp = s1TraceF((f) => PO(T + f * R, add3(ob.p, scl(sub(sr.X, ob.p), f)), { tr }), [0, 0.125, 0.25, 0.5, 0.75, 1], PL, 100);
          ctx.globalAlpha = tr <= Q.tau ? 0.5 : 0.25; ctx.setLineDash(tr <= Q.tau ? [] : [2, 4]); ctx.beginPath(); s1Path(ctx, fp); ctx.stroke();
          const nm = ob.key === 'earth' ? (orbit ? 'home (the Sun)' : 'home') : dispName(ob); hit(fp, () => [`A flash from ${nm}`, `Sent at its galactic time ${yr(T)}; it reaches you at ship time ${yr(tr)}${tr > Q.tau ? ' (still on its way)' : ''}.`]);
        }
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    // bodies at rest: worldlines solid up to the event you see now, dashed above it; fading with their height off the plane
    const objs = s1Objects(+document.getElementById('s1stars').value), HI = new Map([['earth', css('--home')], ['gc', ST_GC]]);
    if (orbit) { HI.set(LO.centreKey, LO.centreKey === 'earth' ? css('--home') : ST_GC); if (fol) HI.set(fol.key, css('--dest')); } else HI.set(S.sel, css('--dest'));
    const fadeW = (+document.getElementById('s1fade').value) * PL.w / v1.k, drawn = [];
    for (const ob of objs) {
      const P3 = ob.p, ts = Q.t - len(sub(P3, G.XQ)), sv = s1Obj(G, c1, ts, P3, { tr: Q.tau }), col = HI.get(ob.key), tOf = (tau) => s1AtRecv(G, P3, tau), pt = (tau) => POt(tOf(tau), P3, { tr: tau });
      let al = fadeW > 0 ? Math.exp(-((Math.abs(Wf.f(sv[2])) / fadeW) ** 2)) : 1; if (col) al = Math.max(al, 0.35);
      if (uB > 0 && A3 && A3.G1) { const w1 = A3.G1.mode === 'dist' ? 0 : s1Obj(A3.G1, c1, ts, P3, { tr: Q.tau })[2], a1 = A3.G1.mode === 'dist' || !(fadeW > 0) ? 1 : Math.max(col ? 0.3 : 0, Math.exp(-((Math.abs(Wf.f(w1)) / fadeW) ** 2))); al += (a1 - al) * uB; }
      if (al < 0.03) continue;
      const sp = spanW * 2, laps = orbit ? Math.min(40, 2 * Math.max(Rv, 1e-9) / st1 / (c1 === 'gal' ? LO.lapT : LO.lapTau)) : 0, cp = Math.min(600, (col ? cap : busy ? 60 : 150) + (busy ? 10 : 30) * Math.ceil(laps));
      const lo = s1TraceF(pt, s1SeedsL(Q.tau, -Infinity, Q.tau, sp), PL, cp), hi2 = s1TraceF(pt, s1SeedsL(Q.tau, Q.tau, Infinity, sp), PL, cp);   // by reception time
      if (col) { ctx.globalAlpha = al; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); s1Path(ctx, lo); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 2.8; ctx.beginPath(); s1Path(ctx, lo); ctx.stroke();
        ctx.globalAlpha = 0.6 * al; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]); ctx.beginPath(); s1Path(ctx, hi2); ctx.stroke(); ctx.setLineDash([]); }
      else { ctx.lineWidth = 1; ctx.strokeStyle = `rgba(160,190,215,${0.33 * al})`; ctx.beginPath(); s1Path(ctx, lo); ctx.stroke();
        ctx.strokeStyle = `rgba(160,190,215,${0.13 * al})`; ctx.setLineDash([3, 5]); ctx.beginPath(); s1Path(ctx, hi2); ctx.stroke(); ctx.setLineDash([]); }
      ctx.globalAlpha = 1;
      const bn = ob.key === 'earth' ? (orbit && LO.centreKey === 'earth' ? 'Home (the Sun)' : 'Home') : ob.proc ? procObj(ob.idx).name : dispName(ob);
      hit(lo, (s) => [`${bn}: its worldline (at rest in the galaxy)`, `Seen by you${s != null ? `: its galactic time ${yr(tOf(s))}, its light reaching you at ship time ${yr(s)}` : ''}. You see it now at its galactic time ${yr(ts)}.`]);
      hit(hi2, (s) => [`${bn}: its worldline, not seen yet`, `${s != null ? `Its galactic time ${yr(tOf(s))}: ` : ''}drawn from the model (it is at rest), not observed: you see it now at ${yr(ts)}.`]);
      drawn.push({ ob, col, al, ts, q: PO(ts, P3, { tr: Q.tau }), w: sv[2], age: s1Obj({ ...G, mode: 'dist' }, 'lc', ts, P3)[0] });
    }
    // your worldline: flown (solid) and planned (dashed), a tick every step of ship time
    const POs = orbit && (c1 === 'gal' || c1 === 'mcrf') ? POt : PO, so = (tau) => { const q = G.st(tau); return POs(q.t, q.X, { tr: tau, tp: tau }); };
    const shipLine = (pts, flown) => { if (flown) { ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.strokeStyle = css('--seat'); ctx.lineWidth = 2.6; ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); }
      else { ctx.strokeStyle = 'rgba(242,166,62,0.75)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.setLineDash([]); }
      hit(pts, (s) => [flown ? 'Your worldline, flown' : 'Your worldline, planned', s == null ? '' : `Ship time ${yr(s)}${(() => { const q = G.st(s); return ` · galactic time ${yr(q.t)} · ${lyF(len(sub(q.X, G.XQ)))} from where you are now`; })()}`], 2); };
    const span0 = orbit ? 1.6 * Rv / st1 + 1e-9 : Math.max(p.tau, 1e-12), lo0 = orbit ? Q.tau - span0 : 0, hi0 = orbit ? Q.tau + span0 : p.tau;
    if (Q.tau > lo0) shipLine(s1TraceF(so, s1Seeds(Q.tau, lo0, Q.tau, span0, 48), PL, cap), true);
    if (Q.tau < hi0) shipLine(s1TraceF(so, s1Seeds(Q.tau, Q.tau, hi0, span0, 48), PL, cap), false);
    { const tk = niceStep(hi0 - lo0, 10); ctx.fillStyle = css('--seat');
      for (let k = Math.ceil(lo0 / tk); k * tk <= hi0 && k < Math.ceil(lo0 / tk) + 40; k++) { if (!orbit && (k * tk <= 0 || k * tk >= p.tau)) continue; const q = so(k * tk); if (!q || !(Math.abs(q[0]) < 1e5 && Math.abs(q[1]) < 1e5)) continue; ctx.globalAlpha = k * tk <= Q.tau ? 1 : 0.55; ctx.beginPath(); ctx.arc(q[0], q[1], 2.2, 0, 2 * Math.PI); ctx.fill(); }
      ctx.globalAlpha = 1; }
    // the seen events: where your past light cone meets each body
    for (const z of drawn) {
      const inside = z.q[0] >= PL.l - 2 && z.q[0] <= PL.r + 2 && z.q[1] >= PL.t - 2 && z.q[1] <= PL.b + 2; if (!inside || !isFinite(z.q[0])) continue;
      if (z.col) { ctx.globalAlpha = z.al; ctx.fillStyle = z.col; ctx.beginPath(); ctx.arc(z.q[0], z.q[1], 4.5, 0, 2 * Math.PI); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { const ci = lutIdx(z.ob.T || 5800); ctx.globalAlpha = z.al; ctx.fillStyle = `rgb(${Math.round(255 * LUT[ci])},${Math.round(255 * LUT[ci + 1])},${Math.round(255 * LUT[ci + 2])})`; ctx.fillRect(z.q[0] - 1.8, z.q[1] - 1.8, 3.6, 3.6); }
      ctx.globalAlpha = 1; S1.dots.push({ x: z.q[0], y: z.q[1], o: z.ob, w: z.w });
    }
    ctx.restore();
    // labels: the bold bodies, the rings' distances, the directions in the plane, and you
    ctx.font = `11px ${fd}`;
    for (const z of drawn) { if (!z.col || z.al < 0.3 || !isFinite(z.q[0])) continue;
      const inside = z.q[0] >= PL.l && z.q[0] <= PL.r && z.q[1] >= PL.t && z.q[1] <= PL.b; if (!inside) continue;
      const nm = z.ob.key === 'earth' ? (orbit && LO.centreKey === 'earth' ? 'the Sun (home)' : 'home') : dispName(z.ob), tt = `${z.ts < 0 ? '−' : ''}${yrs(Math.abs(z.ts))}`;
      labels.push({ x: z.q[0] + 8, y: z.q[1] + 4, txt: NAR ? nm : `${nm}, seen at its t ${tt}`, col: z.col, abs: true }); }
    ctx.save(); ctx.globalAlpha = xA; ctx.fillStyle = 'rgba(200,212,224,0.75)'; ctx.font = `10px ${fd}`;
    let lastX = -Infinity;
    for (const [v, rw] of rings.slice(0, 7)) { const q = W3([rw * ca, -rw * sa, 0]), t = lyF(v), tw = ctx.measureText(t).width; if (q[0] > PL.l && q[0] < PL.r - tw && q[1] > PL.t && q[1] < PL.b && q[0] > lastX + 6) { ctx.fillText(t, q[0] + 3, q[1] - 3); lastX = q[0] + 3 + tw; } }
    ctx.restore();
    const dirs = orbit ? [[G.uQ, 'heading'], [s1Unit(sub([LO.centre[0], LO.centre[1], G.XQ[2]], G.XQ)), LO.centreKey === 'earth' ? 'the Sun' : dName]] : [[G.m, `toward ${dName}`], [scl(G.m, -1), 'toward home']];
    // the directions in the plane: an arrow drawn in the view's own projection out past the outer ring, its label beyond the head
    ctx.save(); ctx.beginPath(); ctx.rect(PL.l, PL.t, PL.w, PL.h); ctx.clip(); ctx.globalAlpha = xA;
    for (const [n, txt] of dirs) { if (xA <= 0.003) break;
      const a = dot(n, G.EX), b = dot(n, G.EY), l0 = Math.hypot(a, b); if (!(l0 > 1e-9)) continue;
      const p0 = W3([rMax * 0.9 * a / l0, rMax * 0.9 * b / l0, 0]), p1 = W3([rMax * 1.08 * a / l0, rMax * 1.08 * b / l0, 0]), dx = p1[0] - p0[0], dy = p1[1] - p0[1], L2 = Math.hypot(dx, dy);
      if (!(L2 > 4)) continue;   // pointing almost at the viewer: no arrow
      const ux = dx / L2, uy = dy / L2, hl = Math.min(9, 0.6 * L2);
      ctx.strokeStyle = ctx.fillStyle = 'rgba(200,212,224,0.8)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p1[0] - hl * ux + 0.5 * hl * uy, p1[1] - hl * uy - 0.5 * hl * ux); ctx.lineTo(p1[0] - hl * ux - 0.5 * hl * uy, p1[1] - hl * uy + 0.5 * hl * ux); ctx.closePath(); ctx.fill();
      const tw = ctx.measureText(txt).width, lx = p1[0] + 6 * ux + (ux < -0.3 ? -tw : ux > 0.3 ? 0 : -tw / 2), ly = p1[1] + 6 * uy + (uy > 0.3 ? 10 : uy < -0.3 ? -2 : 4);
      if (xA > 0.5) labels.push({ x: lx, y: ly, txt, col: 'rgba(200,212,224,0.85)', abs: true });
    }
    ctx.restore();
    ctx.fillStyle = css('--seat'); ctx.beginPath(); ctx.arc(yx, yy, 5.5, 0, 2 * Math.PI); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke();
    labels.push({ x: yx + 9, y: yy - 7, txt: 'you', col: css('--seat'), abs: true });
    // time ticks on your time axis, from now
    ctx.save(); ctx.globalAlpha = xA; ctx.font = `10px ${fd}`; ctx.fillStyle = 'rgba(200,212,224,0.75)'; ctx.textAlign = 'right';
    const bT = bnd ? Wf.bound : Wf.bt, tks = Wf.kind === 'lin' ? (() => { const st = niceStep(PL.h / v1.k / st1, 6), out = []; for (let k = -8; k <= 8; k++) if (k) out.push([k * st, k * st]); return out; })() : tkT(-1.6 * Rv / st1, 1.6 * Rv / st1, v1.k * st1, 22).filter(([v, x]) => v !== 0 && !(isFinite(bT) && Math.abs(x) > 0.97 * bT));
    let lastY = Infinity;
    for (const [v, yw] of tks.sort((a, b) => a[1] - b[1])) { const q = W3([0, 0, yw * st1]); if (q[1] < PL.t + 8 || q[1] > PL.b - 4 || Math.abs(q[1] - lastY) < 12) continue; lastY = q[1]; ctx.fillRect(q[0] - 3, q[1], 6, 1); ctx.fillText(`${v > 0 ? '+' : '−'}${(a => (a < 1e4 ? num(a) : a < 1e7 ? num(a / 1e3) + 'k' : a < 1e10 ? num(a / 1e6) + 'M' : num(a / 1e9) + 'G'))(Math.abs(v))} yr`, q[0] - 6, q[1] + 3.5); }
    ctx.textAlign = 'left'; ctx.restore();
    ctx.font = `11px ${fd}`; const placed = [];
    for (const lb of labels) {
      const tw = ctx.measureText(lb.txt).width; let x = lb.abs ? lb.x : lb.x - tw - 4, y = lb.y - 4;
      x = Math.max(PL.l + 2, Math.min(PL.r - tw - 2, x)); y = Math.max(PL.t + 12, Math.min(PL.b - 4, y));
      for (let k = 0; k < 8 && placed.some(r => Math.abs(r.y - y) < 13 && x < r.x + r.w + 4 && r.x < x + tw + 4); k++) y += 13;
      placed.push({ x, y, w: tw }); ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(x - 2, y - 10, tw + 4, 13); ctx.fillStyle = lb.col; ctx.fillText(lb.txt, x, y);
    }
    // header and caption
    const bet = Math.tanh(Math.abs(Q.ph)), head = `${S1_NAME[A && e < 0.5 ? A.from : c1]} · the map's plane across`;
    ctx.save(); ctx.globalAlpha = 1 - uB; ctx.fillStyle = 'rgba(220,228,235,0.85)'; ctx.font = `11px ${fd}`;
    if (NAR) { ctx.fillText(head, 8, 15); ctx.fillStyle = 'rgba(200,212,224,0.7)'; ctx.fillText(`τ ${yrs(Q.tau)} · t ${yrs(Q.t)} · ${Q.ph === 0 ? 'at rest' : `${bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 3)}c`}`, 8, 30); }
    else ctx.fillText(`${head} · ship time ${yrs(Q.tau)} · galactic t ${yrs(Q.t)} · ${orbit ? `${num(bet, 4)}c on a ${lyF(LO.r)} orbit` : Q.ph === 0 ? 'at rest' : `${bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 4)}c`}`, PL.l + 4, 18);
    ctx.fillStyle = 'rgba(200,212,224,0.6)'; ctx.font = `10.5px ${fd}`;
    ctx.globalAlpha = xA; ctx.fillText(NAR ? 'drag to turn · wheel to zoom' : `rings: ${own} · time up${Wf.kind === 'lin' ? '' : ', from now'} (yr) · drag to turn, Shift-drag to pan, wheel to zoom`, PL.l + 4, h - 10); ctx.restore();
    if (A3) {   // the whole 1D frame at the very ends (its labels and styles); at the end of tilting out, hand over to the 1D chart
      if (A3.snapF && sF > 0.003) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = sF; ctx.drawImage(A3.snapF, 0, 0); ctx.restore(); }
      if (f3 >= 1 && S1.fz == null) { S1.anim3 = null;
        if (A3.dir === 'out') { S1.across = A3.to; S1.vmode = 'fit'; s1Options(); drawMap(); s1Again(); } }
      else if (S1.fz == null) s1Again(); }
    S1.snap = A3 ? S1.snap : null;
    S1.last = { mode: 'plane', Q, view: { ...v1 }, rot: { ...R3 }, you: [yx, yy], dots: drawn.map(z => ({ key: z.ob.key, x: z.q[0], y: z.q[1], ts: z.ts, w: z.w, al: z.al, age: z.age })), rings: rings.map(r => r[0]) };
    const chartTxt = {
      gal: `<b>Galactic frame, centred on you.</b> Bodies at rest in the galaxy stand vertical; ${orbit ? 'your orbit is a helix through you' : 'your worldline runs from home to ' + dName + ' and hugs your light cone at speed'}.`,
      mcrf: `<b>Your rest frame now</b> (${Q.ph === 0 ? 'at rest: the galactic frame with your clock' : `${num(bet, 4)}c, γ = ${num(Math.cosh(Q.ph), 4)}`}): bodies at rest lean the other way and lengths along your motion shrink by γ.`,
      lc: `<b>Your light-cone chart.</b> Each event you have seen sits at its light age in your rest frame when the light arrived, below your clock then, in the direction its light arrived from: every past light cone of yours is a 45° cone round your time axis. Events not seen yet are charted in your rest frame now.`,
      radar: `<b>Your radar chart.</b> Radar time up and radar distance out, on your own clock, in the direction its echo arrives from. Events whose echo is still to come use ${orbit ? 'your orbit continuing' : 'your plan'}.`,
    }[c1];
    setCap(chartTxt + ` <b>Across: the 2D plane</b>, the map's plane through you (${orbit ? 'your orbit' : 'it holds your line of flight'}), seen obliquely: drag to turn it, Shift-drag to pan, wheel to zoom, double-click to fit. Each event sits at this chart's distance from you, in that direction, split into its two components in the plane; its height off the plane fades it. The rings are this chart's own distances on its "now" slice; the other grids and "now"s are drawn on their own "now"s (rings and spokes). The scales act on distance and time about you, so light stays at 45°.`);
    if (A && S1.fz == null) requestAnimationFrame(drawST1);
  }
  const s1Sig = () => (S.mode !== 'transit' ? ['loop', S.loopR, S.g, S.loopSel].join('|') : [S.sel, S.g, S.cap, S.stops, S.rt].join('|'));   // the ride the chart shows
  function drawST1() {
    if (!PANEL.st1) return;
    const cw = s1c.clientWidth || 600, ch = s1c.clientHeight || 400, { w, h, dpr } = sizeCanvas(s1c, cw / ch), ctx = s1c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); if (S1.only1D) ctx.clearRect(0, 0, w, h); else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); }
    const fd = css('--font-data'), NAR = w < 560, PL = { l: NAR ? 40 : 50, t: NAR ? 44 : 30, r: w - (NAR ? 6 : 10), b: h - 40 }; PL.w = PL.r - PL.l; PL.h = PL.b - PL.t; PL.cx = PL.l + PL.w / 2; PL.cy = PL.t + PL.h / 2;
    S1.PL = PL; S1.w = w; S1.h = h; S1.dots = []; S1.hits = []; S1.marks = {};
    const capEl = document.getElementById('s1cap'), setCap = (s) => { if (s !== S1.cap) { capEl.innerHTML = s; S1.cap = s; } };
    // a transit runs along one straight line (closed forms on it); a circular orbit is charted from its closed-form state, with each
    // event's reception and ping found by Newton, and the grids and "now"s laid along your heading now
    const orbit = S.mode !== 'transit', p = orbit ? null : curTrip(), LO = orbit ? loopP() : null;
    const sig = s1Sig();
    if (sig !== S1.sig) { S1.sig = sig; S1.vmode = 'fit'; S1.anim = null; s1Options(); }
    if (S1.nearFor) { if (S1.nearFor === sig) { S1.vmode = 'near'; S1.view = { cx: 0, cy: 0, k: s1NearK(S.g * G_LY, PL) }; } S1.nearFor = null; }   // a preset's close-up, once the chart has a size
    const G = orbit ? s1GeomOrbit() : s1Geom(p, s1Q(p)), Q = G.Q, mode = G.mode, dist = mode === 'dist', c1 = S1.chart, tName = orbit && G.tk === 'earth' && LO.centreKey === 'earth' ? 'the Sun' : dispName(byKey.get(G.tk));
    const o = orbit ? byKey.get(LO.centreKey) : byKey.get(S.sel), d = orbit ? 0 : o.d, dName = orbit ? (LO.centreKey === 'earth' ? 'the Sun' : dispName(o)) : dispName(o);
    const fol = orbit ? byKey.get(S.loopSel) : null, sideName = (sd) => (orbit ? (sd > 0 ? 'ahead, along your heading now' : 'astern') : sd > 0 ? `toward ${dName}` : 'toward home');
    const ly = (v) => (v === 0 ? '0 ly' : `${v < 0 ? '−' : ''}${lyF(Math.abs(v))}`), yr = (v) => (v === 0 ? '0' : `${v < 0 ? '−' : ''}${yrs(Math.abs(v))}`);
    // every line drawn is registered for the hover read-out: its screen points (each with its parameter) and a description
    const hit = (pts, txt, pri = 1) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
      for (const q of pts) if (q && isFinite(q[0]) && isFinite(q[1])) { n++; x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      if (n > 1 && x1 >= PL.l && x0 <= PL.r && y1 >= PL.t && y0 <= PL.b) S1.hits.push({ pts, bb: [x0, y0, x1, y1], txt, pri }); };
    if (mode === 'plane') { drawST1Plane({ ctx, w, h, PL, NAR, fd, G, orbit, p, LO, c1, dName, fol, hit, setCap, yr }); return; }
    const YQ = (c) => (c === 'gal' ? Q.t : Q.tau), left0 = (k) => (PL.w / 2 - 8) / k;   // in "distance from you", X = 0 sits 8 px inside the plot
    // the scale (warp) and the time stretch: chart (X, Y) -> warped (X', Y') -> screen; the plot's view lives in warped coordinates
    const Wf = s1WarpFns(S1.scale, S1.core / (orbit ? LO.a : p.a), S1.sx, S1.stm), st1 = S1.lock ? 1 : S1.stretch, KY = (vw) => vw.k * st1 * (vw.a || 1);   // a: separate scales' own aspect
    const tkX = (lo, hi, px, mn) => s1WTicks(Wf.fx, lo, hi, px, mn, Wf.xLin), tkT = (lo, hi, px, mn) => s1WTicks(Wf.ft, lo, hi, px, mn, Wf.tLin);
    const wp = (c, m) => (Wf.kind === 'lin' ? m : s1W(Wf, m[0], m[1], YQ(c))), uw = (c, X, Y) => (Wf.kind === 'lin' ? [X, Y] : s1Wi(Wf, X, Y, YQ(c)));
    S1.uw = (X, Y) => uw(S1.chart, X, Y);
    const fitW = (v, c) => {   // a fit made in chart coordinates, carried through the warp and the stretch
      if (Wf.kind === 'lin' && st1 === 1) return v;
      const hx = PL.w / 2 / v.k, hy = PL.h / 2 / v.k, cs = [[v.cx - hx, v.cy - hy], [v.cx + hx, v.cy - hy], [v.cx - hx, v.cy + hy], [v.cx + hx, v.cy + hy], [0, YQ(c)]];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const m of cs) { const q = wp(c, [dist ? Math.max(0, m[0]) : m[0], m[1]]); if (!isFinite(q[0]) || !isFinite(q[1])) continue; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      if (isFinite(Wf.bound)) { const b = Wf.bound * 1.04, y = YQ(c); x0 = dist ? 0 : -b; x1 = b; y0 = y - b; y1 = y + b; }   // a Penrose diagram: the whole diamond
      if (isFinite(Wf.bx)) { x0 = dist ? 0 : -1.04 * Wf.bx; x1 = 1.04 * Wf.bx; }   // separate scales: a bounded axis fits whole
      if (isFinite(Wf.bt)) { y0 = YQ(c) - 1.04 * Wf.bt; y1 = YQ(c) + 1.04 * Wf.bt; }
      if (dist) x0 = 0;
      if (Wf.kind === 'axes' && !Wf.same) {   // separate scales: space and time are fitted each on its own (light is not at 45 degrees anyway)
        const k = PL.w / Math.max(x1 - x0, 1e-12) / (dist ? 1.02 : 1), a = Math.max(1e-6, Math.min(1e6, PL.h / (Math.max(y1 - y0, 1e-12) * k * st1)));
        return { cx: dist ? left0(k) : (x0 + x1) / 2, cy: (y0 + y1) / 2, k, a }; }
      const k = Math.min(PL.w / Math.max(x1 - x0, 1e-12) / (dist ? 1.02 : 1), PL.h / (Math.max(y1 - y0, 1e-12) * st1));
      return { cx: dist ? left0(k) : (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
    };
    const viewOf = (c) => (S1.vmode === 'fit' || !S1.view ? fitW(orbit ? s1FitOrbit(c, G, PL) : s1Fit(c, G, PL), c) : S1.vmode === 'near' ? { cx: dist ? left0(S1.view.k) : 0, cy: YQ(c), k: S1.view.k, a: S1.view.a } : S1.view);
    let v1 = viewOf(c1);
    // a scale is centred on you, so a view you moved yourself travels with you as time runs (or when the chart changes); a
    // linear view stays put in spacetime
    if (S1.vmode === 'free' && Wf.kind !== 'lin' && S1.yAnch && S1.yAnch.w === Wf.sig) v1 = { ...v1, cy: v1.cy + YQ(c1) - S1.yAnch.y };
    S1.yAnch = { y: YQ(c1), w: Wf.sig }; S1.view = v1;
    let A = S1.anim, e = 1;
    if (A && !A.G && A.mode !== mode) S1.anim = A = null;   // A.G: switching the way across (the old way's geometry)
    if (A) { const f = S1.fz != null ? S1.fz : reduce ? 1 : Math.min(1, (performance.now() - A.t0) / 900); e = ease(f); if (f >= 1 && S1.fz == null) { S1.anim = A = null; e = 1; } }   // S1.fz: a test hook's frozen fraction
    const scr = (vw, m) => [PL.cx + (m[0] - vw.cx) * vw.k, PL.cy - (m[1] - vw.cy) * KY(vw)];   // m: warped coordinates
    // while a change of scale morphs, the old view (A.v0) is seen through the old warp
    const W0 = A && A.warp ? s1WarpFns(A.warp.scale, A.warp.core / (orbit ? LO.a : p.a), A.warp.sx, A.warp.stm) : null, old = (vw) => W0 && vw === A.v0;
    const wpV = (vw, c, m) => (old(vw) ? (W0.kind === 'lin' ? m : s1W(W0, m[0], m[1], YQ(c))) : wp(c, m));
    const uwV = (vw, c, X, Y) => (old(vw) ? (W0.kind === 'lin' ? [X, Y] : s1Wi(W0, X, Y, YQ(c))) : uw(c, X, Y));
    const toChart = (c, vw) => (sx, sy) => uwV(vw, c, vw.cx + (sx - PL.cx) / vw.k, vw.cy - (sy - PL.cy) / KY(vw));   // screen -> the chart's own coordinates
    const mix = (a0, a1) => [a0[0] + (a1[0] - a0[0]) * e, a0[1] + (a1[1] - a0[1]) * e];
    // P: an event on the line of flight to the screen; PO: any event (t, X in 3D). While switching charts both move from the old chart to the new
    const SC = (vw, c, m) => scr(vw, wpV(vw, c, m));   // chart coordinates to the screen
    S1.fwd = (X, Y) => SC(v1, c1, [X, Y]);   // for the hover's inverse (and its tests)
    const GA = A && A.G ? A.G : G;   // the geometry the animation starts from
    const P = orbit ? null : A ? (U, V) => mix(SC(A.v0, A.from, s1LineXY(GA, A.from, U, V)), SC(v1, c1, s1LineXY(G, c1, U, V))) : (U, V) => SC(v1, c1, s1LineXY(G, c1, U, V));
    // On an orbit under a scale, laps squeeze together toward the scale's ends. Lines that wiggle once a lap (bodies, beacons, your
    // own worldline in the galactic frame, the other frames' grids and "now"s) stop where one lap, in time (cutT) or in distance
    // (cutX), is under 6 px: beyond that the wiggles are a hatching no budget can draw, and an undersampled one looks like noise.
    const lapC = (c) => (c === 'gal' ? LO.lapT : LO.lapTau);
    const cutMk = (dir) => (orbit && (Wf.kind !== 'lin' || (W0 && W0.kind !== 'lin')) ? (vw, c, m) => { const L = lapC(c), a = wpV(vw, c, m), b = dir === 't' ? wpV(vw, c, [m[0], m[1] + L]) : wpV(vw, c, [m[0] + (m[0] < 0 ? -0.5 : 0.5) * L, m[1]]);
      return !(Math.hypot((b[0] - a[0]) * vw.k, (b[1] - a[1]) * KY(vw)) >= 6); } : null);
    const cutT = cutMk('t'), cutX = cutMk('x');
    const POk = (cut) => (A ? (t, X, kn) => { const m0 = s1Obj(GA, A.from, t, X, kn), m1 = s1Obj(G, c1, t, X, kn); return cut && (cut(A.v0, A.from, m0) || cut(v1, c1, m1)) ? null : mix(SC(A.v0, A.from, m0), SC(v1, c1, m1)); }
      : (t, X, kn) => { const m1 = s1Obj(G, c1, t, X, kn); return cut && cut(v1, c1, m1) ? null : SC(v1, c1, m1); });
    const PO = POk(null), POt = POk(cutT), POx = POk(cutX);
    const busy = !!A || S.playing, cap = busy ? 360 : 700, [yx, yy] = A ? mix(scr(A.v0, [0, YQ(A.from)]), scr(v1, [0, YQ(c1)])) : scr(v1, [0, YQ(c1)]);
    const gridSel = document.getElementById('s1grid').value, showNow = document.getElementById('s1now').checked, showFlash = document.getElementById('s1flash').checked && mode !== 'off';
    const onL = (s) => add3(G.XQ, scl(G.uQ, s));   // on an orbit: the line through you along your heading now
    const sides = dist ? [1, -1] : [G.sg];   // the sides of the line each chart point stands for
    // what the plot covers on the line, in galactic and radar coordinates (a lattice of screen points; both charts while switching)
    const ext = { t: [Infinity, -Infinity], x: [Infinity, -Infinity], tr: [Infinity, -Infinity], rho: [Infinity, -Infinity] }, grow = (r, v) => { if (isFinite(v)) { r[0] = Math.min(r[0], v); r[1] = Math.max(r[1], v); } };
    if (mode !== 'off' && !orbit) {
      const scan = (c, vw) => { const tc = toChart(c, vw); for (const sx of sides) for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
        const cq = tc(PL.l + PL.w * i / 10, PL.t + PL.h * j / 10); if (!isFinite(cq[0]) || !isFinite(cq[1])) continue;
        const [U, V] = s1Inv(c, p, Q, sx * cq[0], cq[1]); if (!isFinite(U) || !isFinite(V)) continue;
        const rd = s1Radar(p, U, V); grow(ext.t, (U + V) / 2); grow(ext.x, (V - U) / 2); grow(ext.tr, rd.tr); grow(ext.rho, rd.rho); } };
      scan(c1, v1); if (A) scan(A.from, A.v0);
      for (const r of Object.values(ext)) { const pad = 0.12 * (r[1] - r[0]) + 1e-9; r[0] -= pad; r[1] += pad; }
    }
    // grid steps: at least 16 px between neighbouring lines where you are (or mid-plot, if you are off it); where a chart squeezes a
    // grid harder than that, its lines crowd together (at high gamma the other frame's lines crowd towards 45 degrees)
    const span = Math.min(PL.w, PL.h) / v1.k, s0 = dist ? 1 : G.sg;
    const gradAt = (sx, sy) => {
      const f = (a, b) => { const [X, Y] = toChart(c1, v1)(a, b), [U, V] = s1Inv(c1, p, Q, s0 * X, Y), rd = s1Radar(p, U, V); return [(U + V) / 2, (V - U) / 2, rd.tr, rd.rho]; };
      const o0 = f(sx, sy), ox = f(sx + 1, sy), oy = f(sx, sy + 1); return o0.map((v, i) => Math.hypot(ox[i] - v, oy[i] - v)); };
    const gp = mode === 'off' || orbit ? [] : [gradAt(Math.max(PL.l + 20, Math.min(PL.r - 20, yx + (dist ? 20 : 0))), Math.max(PL.t + 20, Math.min(PL.b - 20, yy))), gradAt(PL.cx, PL.cy)];
    const gmin = (i) => Math.min(...gp.map(g => (isFinite(g[i]) ? g[i] : Infinity)));
    const stepFor = (minSt) => niceStep(Math.max(span / 7, isFinite(minSt) ? minSt : 0), 1);
    const lattice = (r, st, c, N = 45) => { const out = [], i0 = Math.max(Math.ceil(r[0] / st), Math.round(c / st) - N), i1 = Math.min(Math.floor(r[1] / st), Math.round(c / st) + N); for (let i = i0; i <= i1; i++) out.push(i === 0 ? 0 : i * st); return out; };
    // on an orbit the same rule, from the screen Jacobian at you of galactic (t, s) and radar (time, distance) along your heading
    const jacMin = (f, h) => { const a0 = f(0, 0), a1 = f(h, 0), a2 = f(0, h); if (!a0 || !a1 || !a2) return 0;
      const ax = (a1[0] - a0[0]) / h, ay = (a1[1] - a0[1]) / h, bx = (a2[0] - a0[0]) / h, by = (a2[1] - a0[1]) / h, det = Math.abs(ax * by - ay * bx);
      return det > 0 ? Math.max(Math.hypot(bx, by), Math.hypot(ax, ay)) / det : 0; };
    const hJ = Math.max(span, 1e-9) * 1e-3, scr1 = (t, X, kn) => { const q = SC(v1, c1, s1Obj(G, c1, t, X, kn)); return isFinite(q[0]) && isFinite(q[1]) ? q : null; };
    const stG = mode === 'off' ? 0 : orbit ? stepFor(16 * jacMin((dt, ds) => scr1(Q.t + dt, onL(hJ + ds)), hJ))
      : stepFor(16 * Math.max(gmin(0), gmin(1)));
    const stR = mode === 'off' ? 0 : orbit ? stepFor(16 * jacMin((dT, dr) => { const E = s1RadarOnLine(G, Q.tau + dT, hJ + dr, 1); return E ? scr1(E.t, E.P, E) : null; }, hJ))
      : stepFor(16 * Math.max(gmin(2), gmin(3)));
    const xs = niceStep(PL.w / v1.k, Math.max(3, Math.floor(PL.w / 90))), ys = niceStep(PL.h / KY(v1), Math.max(3, Math.floor(PL.h / 60)));
    const tickRun = (lo, hi, st, f) => { const i0 = Math.ceil(lo / st), i1 = Math.floor(hi / st); if (i1 - i0 < 60) for (let i = i0; i <= i1; i++) f(i === 0 ? 0 : i * st); };
    const Xlo = v1.cx - (PL.cx - PL.l) / v1.k, Xhi = v1.cx + (PL.r - PL.cx) / v1.k, Ylo = v1.cy - (PL.b - PL.cy) / KY(v1), Yhi = v1.cy + (PL.cy - PL.t) / KY(v1);   // warped
    ctx.save(); ctx.beginPath(); ctx.rect(PL.l, PL.t, PL.w, PL.h); ctx.clip();
    // your light cones: exact 45-degree lines through you in every chart (on one side only in "distance from you"); past cyan, future amber
    // light lines run at slope sY on screen; on a Penrose diagram your cones end on its edge (null infinity), half way to i0
    const sY = KY(v1) / v1.k, bnd = isFinite(Wf.bound), bentC = Wf.kind === 'axes' && !Wf.same;
    const L = bnd ? Wf.bound * v1.k / 2 : Wf.kind === 'axes' && isFinite(Wf.bx) ? Wf.bx * v1.k : 4 * (w + h), fromD = A && A.G ? A.G.mode === 'dist' : dist;
    const lft = dist ? (fromD ? 0 : L * (1 - e)) : (fromD ? L * e : L);   // the cones' left side grows or shrinks while the way across changes
    // each branch of your cones (sg +1 past, -1 future; side +1 right, -1 left) as a screen polyline: straight while light keeps 45
    // degrees; with separate scales for space and time it bends, and is traced out to the plot's reach or the scale's edge
    // (a bent branch runs on to any distance: where one axis reaches its edge it follows that edge, so every seen body stays on it)
    const branch = (sg, side) => (bentC ? s1TraceF((u) => SC(v1, c1, [side * u, YQ(c1) - sg * u]), s1Seeds(0, 0, Infinity, Wf.s0), PL, 400) : [[yx, yy], [yx + side * L, yy + sg * L * sY]]);
    const coneB = {}; for (const sg of [1, -1]) { coneB[sg] = { r: branch(sg, 1), l: dist ? null : branch(sg, -1) }; }
    for (const [sg, col] of [[1, 'rgba(92,192,224,0.075)'], [-1, 'rgba(242,166,62,0.05)']]) { ctx.fillStyle = col; ctx.beginPath();
      if (bentC) { const R = coneB[sg].r.filter(Boolean), Lb = coneB[sg].l ? coneB[sg].l.filter(Boolean) : null, pts = Lb ? [...Lb.slice().reverse(), ...R] : [...R, [yx, R.length ? R[R.length - 1][1] : yy]];
        pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); }
      else { ctx.moveTo(yx, yy); ctx.lineTo(yx + L, yy + sg * L * sY); if (bnd) ctx.lineTo(yx, yy + sg * 2 * L * sY); if (lft) ctx.lineTo(yx - lft, yy + sg * lft * sY); }
      ctx.closePath(); ctx.fill(); }
    if (Wf.kind === 'axes' && (isFinite(Wf.bx) || isFinite(Wf.bt))) {   // separate bounded scales: the infinities of each bounded axis are straight edges
      ctx.strokeStyle = 'rgba(200,212,224,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.fillStyle = 'rgba(200,212,224,0.7)'; ctx.font = `11px ${fd}`;
      if (isFinite(Wf.bx)) for (const sd of dist ? [1] : [1, -1]) { const x = scr(v1, [sd * Wf.bx, 0])[0]; ctx.moveTo(x, PL.t); ctx.lineTo(x, PL.b); }
      if (isFinite(Wf.bt)) for (const sd of [1, -1]) { const y = scr(v1, [0, YQ(c1) + sd * Wf.bt])[1]; ctx.moveTo(PL.l, y); ctx.lineTo(PL.r, y); }
      ctx.stroke();
      if (isFinite(Wf.bx)) { const x = scr(v1, [Wf.bx, 0])[0]; ctx.fillText('distance → ∞', Math.max(PL.l + 4, Math.min(x - 88, PL.r - 88)), PL.b - 8); }
      if (isFinite(Wf.bt)) { ctx.fillText('time → +∞', yx + 6, scr(v1, [0, YQ(c1) + Wf.bt])[1] + 13); ctx.fillText('time → −∞', yx + 6, scr(v1, [0, YQ(c1) - Wf.bt])[1] - 5); } }
    if (isFinite(Wf.bound)) {   // the edge of a Penrose diagram: null infinity, with timelike infinity above and below you and spacelike infinity across
      const b = Wf.bound * v1.k; ctx.strokeStyle = 'rgba(200,212,224,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(yx, yy - b * sY); ctx.lineTo(yx + b, yy); ctx.lineTo(yx, yy + b * sY); if (!dist) { ctx.lineTo(yx - b, yy); ctx.closePath(); } ctx.stroke();
      // where its corners and edges are, for a page that names them itself (S1.quiet: the names are left to it)
      Object.assign(S1.marks, { iplus: [yx, yy - b * sY], iminus: [yx, yy + b * sY], izero: [yx + b, yy], scriplus: [yx + b / 2, yy - b * sY / 2], scriminus: [yx + b / 2, yy + b * sY / 2] });
      if (!dist) Object.assign(S1.marks, { izeroleft: [yx - b, yy], scripleft: [yx - b / 2, yy - b * sY / 2], scrimleft: [yx - b / 2, yy + b * sY / 2] });
      if (!S1.quiet) { ctx.fillStyle = 'rgba(200,212,224,0.7)'; ctx.font = `11px ${fd}`; ctx.fillText('i⁺ (future timelike infinity)', yx + 6, yy - b * sY + 12); ctx.fillText('i⁻', yx + 6, yy + b * sY - 4); ctx.fillText('i⁰', yx + b + 4, yy + 4); if (!dist) ctx.fillText('i⁰', yx - b - 16, yy + 4);
        ctx.fillText('ℐ⁺', yx + b / 2 + 6, yy - b * sY / 2); ctx.fillText('ℐ⁻', yx + b / 2 + 6, yy + b * sY / 2 + 8); }
      hit([[yx, yy - b * sY], [yx + b, yy], [yx, yy + b * sY]], () => ['The edge of the Penrose diagram', 'Null infinity, where light ends up: the scale carries the whole of spacetime into this diamond, keeping every light ray at 45°.'], 1); }
    { const dk = dist ? (fromD ? 1 : e) : (fromD ? 1 - e : 0); if (dk > 0) { ctx.fillStyle = `rgba(0,0,0,${0.55 * dk})`; ctx.fillRect(PL.l, PL.t, Math.max(0, yx - PL.l), PL.h); } }   // left of your worldline: no distance
    // grids: the galactic grid (beacons at rest, galactic time; dashed blue-grey) and your radar grid (amber), as contours. Along your
    // line of flight, one set; in "distance from you", one set for each side of you, the side toward home dotted (a chart's own grid
    // is the same on both sides, so it is drawn once); toward another body, only the chart's own straight grid
    let nPoly = 0;
    const fams = [], spanW0 = Math.max(PL.w, PL.h) / v1.k;
    const gridTxt = (fi, Lv, sdn, orb) => {   // fi: 0 galactic time, 1 galactic place, 2 radar time, 3 radar distance
      const side = sdn ? ` · ${sdn}` : '';
      const k = orb ? fi : (fams[fi] && fams[fi].radar ? (fams.slice(0, fi).filter(f2 => f2.radar).length ? 3 : 2) : (fams.slice(0, fi).filter(f2 => !f2.radar).length ? 1 : 0));
      return k === 0 ? [`Galactic grid · galactic time ${yr(Lv)}${side}`, 'One moment for a relay station at rest in the galaxy: the same galactic time all along this line.']
        : k === 1 ? [`Galactic grid · a beacon at rest${dist || orb ? `, ${lyF(Math.abs(Lv))} from where you are now` : `, ${ly(Lv)} from home along your line of flight`}${side}`, 'The worldline of a beacon that stays put in the galaxy.']
          : k === 2 ? [`Your radar grid · radar time ${yr(Lv)}${side}`, 'Events whose ping and echo average this on your own clock.']
            : [`Your radar grid · radar distance ${lyF(Math.abs(Lv))}${side}`, 'Events whose ping and echo are this far apart (×2) on your own clock.']; };
    const famsFor = (isD) => { const out = [];
      if (gridSel === 'both' || gridSel === 'gal') out.push(
        { f: (U, V) => 0.5 * (U + V), st: stG, col: S1_GAL, al: 0.34, dash: [3, 4], own: 'gal' },
        isD ? { f: (U, V) => Math.abs(0.5 * (V - U) - Q.x), st: stG, col: S1_GAL, al: 0.24, dash: [3, 4], own: 'gal', skip: (Lv) => Lv === 0 }
          : { f: (U, V) => 0.5 * (V - U), st: stG, col: S1_GAL, al: 0.24, dash: [3, 4], own: 'gal', skip: (Lv) => Lv === 0 || Math.abs(Lv - d) < 1e-9 * d });
      if (gridSel === 'both' || gridSel === 'radar') out.push(
        { radar: true, f: (U, V, ta, tb) => 0.5 * (ta + tb), st: stR, col: S1_RAD, al: 0.3, dash: [], own: 'radar' },
        { radar: true, f: (U, V, ta, tb) => isD ? 0.5 * Math.abs(tb - ta) : 0.5 * (tb - ta), st: stR, col: S1_RAD, al: 0.2, dash: [], own: 'radar', skip: (Lv) => Lv === 0 });
      return out; };
    if (mode !== 'off' && !orbit) fams.push(...famsFor(dist));
    const passesFor = (c, isD, sg) => (isD ? [{ sx: 1, half: true, back: false }, { sx: -1, half: true, back: true, skipOwn: c }] : [{ sx: sg, half: false, back: false }]);
    const passes = (c) => passesFor(c, dist, G.sg);
    const styleOf = (fm, back) => back ? { col: fm.col, al: fm.al * 0.8, dash: fm.dash.length ? [1, 3] : [2, 3] } : fm;
    if (fams.length) {
      if (A) {   // switching: each chart's (or way across's) contours, taken point by point to the other once, then moved with the switch and cross-faded
        if (!A.pre || A.pre.gs !== gridSel) {
          const toOther = (GF, cFrom, vFrom, GT, cTo, vTo) => { const out = []; if (GF.mode === 'off') return out;   // no contours toward another body
            const isD = GF.mode === 'dist', fm0 = GF === G ? fams : famsFor(isD);
            for (const ps of passesFor(cFrom, isD, GF.sg)) { const fm2 = fm0.filter(fm => !(ps.back && fm.own === cFrom)), C = s1Contours(cFrom, p, Q, toChart(cFrom, vFrom), PL, 6, fm2, ps.sx, ps.half);
              C.forEach((r, f) => out.push({ fm: fm2[f], back: ps.back, polys: r.polys.map(pl => pl.pts.map(q => { const cq = toChart(cFrom, vFrom)(q[0], q[1]), [U, V] = s1Inv(cFrom, p, Q, ps.sx * cq[0], cq[1]), b2 = SC(vTo, cTo, s1LineXY(GT, cTo, U, V)); return [q[0], q[1], b2[0], b2[1]]; })) })); }
            return out; };
          A.pre = { gs: gridSel, a: toOther(GA, A.from, A.v0, G, c1, v1), b: fams.length ? toOther(G, c1, v1, GA, A.from, A.v0) : [] };
        }
        for (const [set, al, fwd] of [[A.pre.a, 1 - e, true], [A.pre.b, e, false]]) for (const r of set) {
          const st2 = styleOf(r.fm, r.back); if (al <= 0.01) continue; ctx.strokeStyle = st2.col + (st2.al * al) + ')'; ctx.lineWidth = 1; ctx.setLineDash(st2.dash); ctx.beginPath();
          const w0 = fwd ? e : 1 - e; for (const pl of r.polys) s1Path(ctx, pl.map(q => [q[0] + (q[2] - q[0]) * w0, q[1] + (q[3] - q[1]) * w0])); ctx.stroke(); nPoly += r.polys.length; }
        ctx.setLineDash([]);
      } else {
        for (const ps of passes(c1)) { const fm2 = fams.filter(fm => !(ps.back && fm.own === c1)), C = s1Contours(c1, p, Q, toChart(c1, v1), PL, busy ? (dist ? 9 : 7) : (dist ? 5 : 4), fm2, ps.sx, ps.half);
          C.forEach((r, f) => { const st2 = styleOf(fm2[f], ps.back); ctx.strokeStyle = st2.col + st2.al + ')'; ctx.lineWidth = 1; ctx.setLineDash(st2.dash); ctx.beginPath(); for (const pl of r.polys) s1Path(ctx, pl.pts); ctx.stroke(); nPoly += r.polys.length;
            const fi = fams.indexOf(fm2[f]), sdn = dist ? sideName(ps.sx) : '';
            for (const pl of r.polys) hit(pl.pts, () => gridTxt(fi, pl.L, sdn), 0); }); }
        ctx.setLineDash([]);
      }
    } else if (orbit && dist && gridSel !== 'off') {   // on an orbit: both grids along your heading now, ahead and (dotted) astern, traced
      const NL = busy ? 4 : 10, capL = busy ? 36 : 110, fo = [];
      if (gridSel !== 'radar') fo.push({ k: 'gt', st: stG, col: S1_GAL, al: 0.34, dash: [3, 4], own: 'gal' }, { k: 'gx', st: stG, col: S1_GAL, al: 0.24, dash: [3, 4], own: 'gal' });
      if (gridSel !== 'gal') fo.push({ k: 'rt', st: stR, col: S1_RAD, al: 0.3, dash: [], own: 'radar' }, { k: 'rr', st: stR, col: S1_RAD, al: 0.2, dash: [], own: 'radar' });
      const around = (c, st) => { const out = [], i0 = Math.round(c / st); for (let i = i0 - NL; i <= i0 + NL; i++) out.push(i === 0 ? 0 : i * st); return out; };
      const spT = Math.max(spanW0, 1e-9);
      for (const fm of fo) for (const sd of [1, -1]) {
        if (sd < 0 && fm.own === c1) continue;
        const st2 = styleOf(fm, sd < 0), vals = fm.k === 'gt' ? around(Q.t, fm.st) : fm.k === 'rt' ? around(Q.tau, fm.st) : Array.from({ length: NL }, (_, i) => (i + 1) * fm.st);
        ctx.strokeStyle = st2.col + st2.al + ')'; ctx.lineWidth = 1; ctx.setLineDash(st2.dash); ctx.beginPath();
        for (const v of vals) {
          let pts;
          if (fm.k === 'gt') pts = s1TraceF((s) => POx(v, onL(sd * s)), s1SeedsL(0, 0, Infinity, spT), PL, capL);
          else if (fm.k === 'gx') pts = s1TraceF((t) => POt(t, onL(sd * v)), s1SeedsL(Q.t - v, -Infinity, Infinity, spT), PL, capL);
          else if (fm.k === 'rt') pts = s1TraceF((r) => { const E = s1RadarOnLine(G, v, r, sd); return E ? POx(E.t, E.P, E) : null; }, s1SeedsL(0, 0, Infinity, spT), PL, capL);
          else pts = s1TraceF((T) => { const E = s1RadarOnLine(G, T, v, sd); return E ? POt(E.t, E.P, E) : null; }, s1SeedsL(Q.tau, -Infinity, Infinity, spT), PL, capL);
          s1Path(ctx, pts); nPoly++;
          const fi = { gt: 0, gx: 1, rt: 2, rr: 3 }[fm.k]; hit(pts, () => gridTxt(fi, v, sideName(sd), true), 0);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    } else if (gridSel !== 'off') {   // toward another body: this chart's own coordinates (straight, or curved by a scale that mixes them)
      ctx.strokeStyle = `rgba(150,170,190,${0.16 * (A && A.G ? e : 1)})`; ctx.lineWidth = 1; ctx.beginPath();
      if (Wf.kind === 'lin') { tickRun(Xlo, Xhi, xs, (X) => { const sx = scr(v1, [X, 0])[0]; ctx.moveTo(sx, PL.t); ctx.lineTo(sx, PL.b); });
        tickRun(Ylo, Yhi, ys, (Y) => { const sy = scr(v1, [0, Y])[1]; ctx.moveTo(PL.l, sy); ctx.lineTo(PL.r, sy); }); }
      else if (Wf.kind === 'axes') { for (const [, xw] of tkX(Xlo, Xhi, v1.k, 46)) { const sx = scr(v1, [xw, 0])[0]; ctx.moveTo(sx, PL.t); ctx.lineTo(sx, PL.b); }
        for (const [, yw] of tkT(Ylo - YQ(c1), Yhi - YQ(c1), KY(v1), 22)) { const sy = scr(v1, [0, YQ(c1) + yw])[1]; ctx.moveTo(PL.l, sy); ctx.lineTo(PL.r, sy); } }
      else { const y0 = YQ(c1), sp = Math.max(spanW0, 1e-9);
        for (const [v] of tkX(Xlo, Xhi, v1.k, 46)) s1Path(ctx, s1TraceF((y) => SC(v1, c1, [v, y]), s1SeedsL(y0, -Infinity, Infinity, sp), PL, 160));
        for (const [v] of tkT(Ylo - y0, Yhi - y0, KY(v1), 22)) s1Path(ctx, s1TraceF((x) => SC(v1, c1, [x, y0 + v]), s1SeedsL(0, dist ? 0 : -Infinity, Infinity, sp), PL, 160)); }
      ctx.stroke();
    }
    // the three "now"s through you: the galactic frame's, your rest frame's (a straight line in the galactic frame) and your radar time's;
    // in "distance from you" each has a side toward the destination and a dotted side toward home
    const labels = [], spanW = Math.max(PL.w, PL.h) / v1.k;
    const X1 = !!S1.only1D;   // drawing only the 1D chart's own lines (for the changes to and from the 2D plane)
    if (showNow && !X1) {
      const nows = mode === 'off' ? [] : [
        { k: 'gal', txt: NAR ? 'galactic' : 'galactic now', col: S1_GAL + '0.9)', dash: [5, 4], ev: (s) => [Q.u - s, Q.v + s], evO: (s) => [Q.t, onL(s)] },
        { k: 'rest', txt: NAR ? 'rest frame' : 'your rest frame’s now', col: 'rgba(225,232,240,0.75)', dash: [2, 3], ev: (X) => [Q.u - X * Math.exp(-Q.ph), Q.v + X * Math.exp(Q.ph)], evO: (s) => [Q.t + G.sQ / G.gQ * s, onL(s)] },
        { k: 'radar', txt: NAR ? 'radar' : 'your radar now (echoes from your plan)', col: S1_RAD + '0.9)', dash: [], ev: (r) => s1RadarEv(p, Q.tau, r), evO: (r) => { const E = s1RadarOnLine(G, Q.tau, Math.abs(r), r < 0 ? -1 : 1); return E ? [E.t, E.P, E] : null; } }];
      const nowTxt = { gal: 'What a relay station at rest in the galaxy calls now: one galactic time.', rest: 'What your momentary rest frame calls now: a straight line in the galactic frame, tilted by your speed.', radar: 'Events whose ping and echo average to your clock now: the echo is still to come, so it uses your plan.' };
      for (const n of nows) for (const sx of (dist ? [1, -1] : [0])) {
        const sd = sx > 0 ? s1Seeds(0, 0, Infinity, spanW) : sx < 0 ? s1Seeds(0, -Infinity, 0, spanW) : s1Seeds(0, -Infinity, Infinity, spanW);
        const pts = orbit ? s1TraceF((s) => { const E = n.evO(s); return E ? POx(E[0], E[1], E[2]) : null; }, sd, PL) : s1TraceS(P, sd, n.ev, PL);
        hit(pts, () => [`${n.txt[0].toUpperCase() + n.txt.slice(1)}${dist ? ` · ${sideName(sx)}` : ''}`, nowTxt[n.k]]);
        ctx.strokeStyle = n.col; ctx.globalAlpha = sx < 0 ? 0.7 : 1; ctx.lineWidth = 1.3; ctx.setLineDash(sx < 0 ? [1, 3] : n.dash); ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        if (sx >= 0) { const q = s1LastIn(pts, PL, true); if (q) labels.push({ x: q[0], y: q[1], txt: n.txt, col: n.col, right: true }); }
      }
      if (mode === 'off') { ctx.strokeStyle = 'rgba(225,232,240,0.6)'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(PL.l, yy); ctx.lineTo(PL.r, yy); ctx.stroke(); ctx.setLineDash([]);
        hit([[PL.l, yy], [PL.r, yy]], () => [`Now, in ${S1_NAME[c1].toLowerCase()}`, 'This chart\'s own "now": every event at your time in this chart.']);
        labels.push({ x: PL.r - 4, y: yy - 4, txt: NAR ? 'now' : `now, in ${S1_NAME[c1].toLowerCase()}`, col: 'rgba(225,232,240,0.75)', right: true }); }
    }
    // flashes: home and the destination each send a pulse every grid step of galactic time, which runs to you along a light ray. Along
    // your line of flight that is a straight 45-degree line in every chart (in the light-cone chart, because it is light that reaches
    // you), drawn from its two ends; in "distance from you" it folds where it passes your position, so it is traced
    if (showFlash && !orbit && !X1) {
      ctx.lineWidth = 1;
      const FD = s1FlashD();
      for (const [x0, col, dn] of [[0, css('--home'), FD[0]], [d, css('--dest'), FD[1]]]) {
        if (!dn) continue;
        ctx.strokeStyle = col;
        for (const T of lattice(ext.t, stG / dn, Q.t, Math.min(450, Math.round(45 * Math.max(1, dn))))) {
          let E0, E1, tr, ev;
          if (x0 === 0) { tr = s1TauU(p, T); const r = s1Ship(p, tr); if (!((r.v - r.u) / 2 > 1e-12 * Math.max(1, d))) continue; E0 = [T, T]; E1 = [T, r.v]; }
          else { const V = T + x0; tr = s1TauV(p, V); const r = s1Ship(p, tr); if (!(x0 - (r.v - r.u) / 2 > 1e-12 * Math.max(1, d))) continue; E0 = [T - x0, V]; E1 = [r.u, V]; }
          ctx.globalAlpha = tr <= Q.tau ? 0.5 : 0.25; ctx.setLineDash(tr <= Q.tau ? [] : [2, 4]); ctx.beginPath();
          const fp = dist || Wf.kind === 'axes' ? s1TraceS(P, [0, 0.25, 0.5, 0.75, 1], (f) => [E0[0] + (E1[0] - E0[0]) * f, E0[1] + (E1[1] - E0[1]) * f], PL, 120) : [P(E0[0], E0[1]), P(E1[0], E1[1])];
          s1Path(ctx, fp); ctx.stroke();
          const src = x0 === 0 ? 'home' : dName, T0 = T, tr0 = tr; hit(fp, () => [`A flash from ${src}`, `Sent at its galactic time ${yr(T0)}; it reaches you at ship time ${yr(tr0)}${tr0 > Q.tau ? ' (still on its way)' : ''}. Along a light ray, 45° wherever it reaches you.`]);
        }
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    if (showFlash && orbit && !X1) {   // on an orbit: from the star you orbit and from the source you follow, traced (their rays do not run along one line)
      ctx.lineWidth = 1; const stF = stG || niceStep(spanW0, 7), NF = busy ? 5 : 10;
      const FD = s1FlashD();
      for (const [si, [ob, col]] of [[byKey.get(LO.centreKey), LO.centreKey === 'earth' ? css('--home') : ST_GC], [fol, css('--dest')]].entries()) {
        const dn = FD[si], stS = stF / (dn || 1), NS = Math.min(240, Math.round(NF * Math.max(1, dn)));
        if (!dn || !ob || len(sub(ob.p, G.XQ)) < 1e-9) continue; ctx.strokeStyle = col;
        for (let i = -NS; i <= NS; i++) {
          const T = (Math.round(Q.t / stS) + i) * stS, tr = G.recv(T, ob.p), sr = G.st(tr), R = sr.t - T; if (!(R > 0)) continue;
          const fp = s1TraceF((f) => PO(T + f * R, add3(ob.p, scl(sub(sr.X, ob.p), f)), { tr }), [0, 0.125, 0.25, 0.5, 0.75, 1], PL, 100);
          ctx.globalAlpha = tr <= Q.tau ? 0.5 : 0.25; ctx.setLineDash(tr <= Q.tau ? [] : [2, 4]); ctx.beginPath(); s1Path(ctx, fp); ctx.stroke();
          const nm = ob.key === 'earth' ? 'home (the Sun)' : dispName(ob); hit(fp, () => [`A flash from ${nm}`, `Sent at its galactic time ${yr(T)}; it reaches you at ship time ${yr(tr)}${tr > Q.tau ? ' (still on its way)' : ''}.`]);
        }
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    // bodies at rest: worldlines solid up to the event you see now, dashed above it (not seen yet: the model only); home, the
    // destination, the Galactic centre and the axis bold. Along an axis each fades with its distance from the axis in this chart.
    const objs = s1Objects(+document.getElementById('s1stars').value), HI = new Map([['earth', css('--home')], ['gc', ST_GC]]);
    if (orbit) { if (fol) HI.set(fol.key, css('--dest')); } else HI.set(S.sel, css('--dest'));
    if (mode !== 'dist' && !HI.has(G.tk)) HI.set(G.tk, '#e6ebf0');
    const fadeW = dist ? 0 : (+document.getElementById('s1fade').value) * PL.w / v1.k, drawn = [];
    for (const ob of X1 ? [] : objs) {
      const P3 = ob.p, ts = Q.t - len(sub(P3, G.XQ)), sv = s1Obj(G, c1, ts, P3, { tr: Q.tau }), col = HI.get(ob.key);
      let al = fadeW > 0 ? Math.exp(-((Math.abs(Wf.f(sv[2])) / fadeW) ** 2)) : 1; if (col) al = Math.max(al, ob.key === G.tk && mode !== 'dist' ? 1 : 0.3); if (al < 0.03) continue;
      const pt = (tau) => POt(s1AtRecv(G, P3, tau), P3, { tr: tau }), one = (t) => [t], tOf = (tau) => s1AtRecv(G, P3, tau);   // traced by reception time
      let lo, hi;
      if (c1 === 'gal' && !A && Wf.kind !== 'null') { const q0 = SC(v1, 'gal', [sv[0], ts]), x = q0[0], sy = q0[1]; lo = [[x, PL.b + 50], [x, sy]]; hi = [[x, sy], [x, PL.t - 50]]; }
      else { const sp = Math.max(spanW, 1e-9), laps = orbit ? Math.min(40, Math.abs(Wf.fti(Math.min((PL.h / KY(v1)) / 2, isFinite(Wf.bt) ? 0.99 * Wf.bt : isFinite(Wf.bound) ? 0.99 * Wf.bound : Infinity))) * 2 / (c1 === 'gal' ? LO.lapT : LO.lapTau)) : 0, cp = Math.min(600, (col ? cap : busy ? (orbit && c1 !== 'gal' ? 36 : 90) : 200) + (busy ? 10 : 30) * Math.ceil(laps)); lo = s1TraceS(pt, s1SeedsL(Q.tau, -Infinity, Q.tau, sp), one, PL, cp); hi = s1TraceS(pt, s1SeedsL(Q.tau, Q.tau, Infinity, sp), one, PL, cp); }
      if (cutT && isFinite(Wf.bound)) {   // cut short on an orbit: a faint line on to where every worldline ends, i+ (and back to i-)
        const ends = [[lo.find(Boolean), scr(v1, [0, YQ(c1) - Wf.bound])], [[...hi].reverse().find(Boolean), scr(v1, [0, YQ(c1) + Wf.bound])]];
        ctx.strokeStyle = col || 'rgba(160,190,215,1)'; ctx.globalAlpha = 0.25 * al; ctx.lineWidth = 1; ctx.setLineDash([1, 3]); ctx.beginPath();
        for (const [a, b] of ends) if (a && Math.hypot(a[0] - b[0], a[1] - b[1]) > 8) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
      if (col) {
        ctx.globalAlpha = al; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); s1Path(ctx, lo); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 2.8; ctx.beginPath(); s1Path(ctx, lo); ctx.stroke();
        ctx.globalAlpha = 0.6 * al; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]); ctx.beginPath(); s1Path(ctx, hi); ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.lineWidth = 1; ctx.strokeStyle = `rgba(160,190,215,${0.33 * al})`; ctx.beginPath(); s1Path(ctx, lo); ctx.stroke();
        ctx.strokeStyle = `rgba(160,190,215,${0.13 * al})`; ctx.setLineDash([3, 5]); ctx.beginPath(); s1Path(ctx, hi); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.globalAlpha = 1;
      const bn = ob.key === 'earth' ? 'Home' : ob.proc ? procObj(ob.idx).name : dispName(ob), gy = c1 === 'gal' && !A && Wf.kind !== 'null', yOf = (q) => toChart('gal', v1)(q[0], q[1])[1];
      hit(lo, (s, q) => [`${bn}: its worldline (at rest in the galaxy)`, `Seen by you: its galactic time ${yr(gy ? yOf(q) : tOf(s))}${gy ? '' : `, its light reaching you at ship time ${yr(s)}`}. You see it now at its galactic time ${yr(ts)}.`]);
      hit(hi, (s, q) => [`${bn}: its worldline, not seen yet`, `Its galactic time ${yr(gy ? yOf(q) : tOf(s))}: drawn from the model (it is at rest), not observed: you see it now at ${yr(ts)}.`]);
      drawn.push({ ob, col, al, ts, q: PO(ts, P3, { tr: Q.tau }), w: sv[2], age: G.mode === 'dist' && c1 === 'lc' ? sv[0] : s1Obj({ ...G, mode: 'dist' }, 'lc', ts, P3)[0] });
    }
    // your worldline: flown (solid) and planned (dashed), with a tick every step of ship time
    const shipLine = (pts, flown) => { if (flown) { ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.strokeStyle = css('--seat'); ctx.lineWidth = 2.6; ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); }
      else { ctx.strokeStyle = 'rgba(242,166,62,0.75)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.setLineDash([]); }
      hit(pts, (s) => [flown ? 'Your worldline, flown' : 'Your worldline, planned', s == null ? '' : `Ship time ${yr(s)}${(() => { const q = G.st(s); return ` · galactic time ${yr(q.t)} · ${lyF(len(sub(q.X, G.XQ)))} from where you are now`; })()}`], 2); };
    const spanT = orbit ? 0 : Math.max(p.tau, 1e-12), sev = orbit ? null : (tau) => { const s = s1Ship(p, tau); return [s.u, s.v]; };
    if (orbit && !X1) {   // your orbit around now: as many laps as the plot holds
      const W = 1.6 * spanW0 / (c1 === 'gal' ? LO.gamma : 1) + 1e-9, POs = c1 === 'gal' || c1 === 'mcrf' ? POt : PO, so = (tau) => { const q = G.st(tau); return POs(q.t, q.X, { tr: tau, tp: tau }); };
      shipLine(s1TraceF(so, s1Seeds(Q.tau, Q.tau - W, Q.tau, W, 64), PL, cap), true); shipLine(s1TraceF(so, s1Seeds(Q.tau, Q.tau, Q.tau + W, W, 64), PL, cap), false);
      const tk = niceStep(W, 8); ctx.fillStyle = css('--seat');
      for (let k = Math.ceil((Q.tau - W) / tk); k * tk <= Q.tau + W && k < 1e6; k++) { const q = so(k * tk); if (!q || !(Math.abs(q[0]) < 1e5 && Math.abs(q[1]) < 1e5)) continue; ctx.globalAlpha = k * tk <= Q.tau ? 1 : 0.55; ctx.beginPath(); ctx.arc(q[0], q[1], 2.2, 0, 2 * Math.PI); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    if (!orbit && !X1 && Q.tau > 0) { const pts = s1TraceS(P, s1Seeds(Q.tau, 0, Q.tau, spanT, 24), sev, PL); hit(pts, (s) => ['Your worldline, flown', s == null ? '' : `Ship time ${yr(s)}${(() => { const q = G.st(s); return ` · galactic time ${yr(q.t)} · ${ly(dot(q.X, G.m))} from home`; })()}`], 2); ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.strokeStyle = css('--seat'); ctx.lineWidth = 2.6; ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); }
    if (!orbit && !X1 && Q.tau < p.tau) { const pts = s1TraceS(P, s1Seeds(Q.tau, Q.tau, p.tau, spanT, 24), sev, PL); hit(pts, (s) => ['Your worldline, planned', s == null ? '' : `Ship time ${yr(s)}${(() => { const q = G.st(s); return ` · galactic time ${yr(q.t)} · ${ly(dot(q.X, G.m))} from home`; })()}`], 2); ctx.strokeStyle = 'rgba(242,166,62,0.75)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); s1Path(ctx, pts); ctx.stroke(); ctx.setLineDash([]); }
    const tick = orbit ? 1 : niceStep(spanT, 12);
    ctx.fillStyle = css('--seat'); for (let k = 1; !orbit && !X1 && k * tick < p.tau * (1 - 1e-9) && k < 40; k++) { const s = s1Ship(p, k * tick), q = P(s.u, s.v); if (!(Math.abs(q[0]) < 1e5 && Math.abs(q[1]) < 1e5)) continue; ctx.globalAlpha = k * tick <= Q.tau ? 1 : 0.55; ctx.beginPath(); ctx.arc(q[0], q[1], 2.2, 0, 2 * Math.PI); ctx.fill(); }
    ctx.globalAlpha = 1;
    // your light-cone lines over everything else
    const coneTx = bentC ? 'With separate scales for space and time light is no longer at 45°, so the cone bends.' : 'A straight line in every chart and scale (45° while light is locked at 45°).';
    if (!X1) for (const [sg, col, dash, nm, tx] of [[1, 'rgba(92,192,224,0.8)', [], 'Your past light cone', `The light reaching you now. Everything you see now lies on it. ${coneTx}`], [-1, 'rgba(242,166,62,0.6)', [5, 4], 'Your future light cone', 'Where light you send now goes. Nothing you do now can reach an event outside it; inside it, you still can.']]) {
      ctx.lineWidth = 1.4; ctx.strokeStyle = col; ctx.setLineDash(dash); ctx.beginPath(); s1Path(ctx, coneB[sg].r); if (coneB[sg].l) s1Path(ctx, coneB[sg].l); ctx.stroke(); ctx.setLineDash([]);
      hit(coneB[sg].r, () => [nm, tx], 1); if (coneB[sg].l) hit(coneB[sg].l, () => [nm, tx], 1); }
    // the seen events: where your past light cone meets each body, in its own colour
    for (const z of drawn) {
      const inside = z.q[0] >= PL.l - 2 && z.q[0] <= PL.r + 2 && z.q[1] >= PL.t - 2 && z.q[1] <= PL.b + 2; if (!inside || !isFinite(z.q[0])) continue;
      if (z.col) { ctx.globalAlpha = z.al; ctx.fillStyle = z.col; ctx.beginPath(); ctx.arc(z.q[0], z.q[1], 4.5, 0, 2 * Math.PI); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { const ci = lutIdx(z.ob.T || 5800); ctx.globalAlpha = z.al; ctx.fillStyle = `rgb(${Math.round(255 * LUT[ci])},${Math.round(255 * LUT[ci + 1])},${Math.round(255 * LUT[ci + 2])})`; ctx.fillRect(z.q[0] - 1.8, z.q[1] - 1.8, 3.6, 3.6); }
      ctx.globalAlpha = 1; S1.dots.push({ x: z.q[0], y: z.q[1], o: z.ob, w: z.w });
    }
    ctx.restore();
    ctx.font = `11px ${fd}`;
    for (const z of drawn) {   // labels for the bold bodies; an arrow at the edge when the seen event is off the plot
      if (!z.col || z.al < 0.3 || !isFinite(z.q[0])) continue; if (z.ob.key === 'earth' && !orbit && Math.abs(Q.x) < 1e-12 * Math.max(1, d) && Q.tau <= 0) continue;
      const inside = z.q[0] >= PL.l && z.q[0] <= PL.r && z.q[1] >= PL.t && z.q[1] <= PL.b, cx = Math.max(PL.l + 6, Math.min(PL.r - 6, z.q[0])), cy = Math.max(PL.t + 6, Math.min(PL.b - 6, z.q[1]));
      if (!inside) { ctx.fillStyle = z.col; ctx.beginPath(); const ang = Math.atan2(z.q[1] - cy, z.q[0] - cx); ctx.moveTo(cx + 7 * Math.cos(ang), cy + 7 * Math.sin(ang)); ctx.lineTo(cx + 5 * Math.cos(ang + 2.3), cy + 5 * Math.sin(ang + 2.3)); ctx.lineTo(cx + 5 * Math.cos(ang - 2.3), cy + 5 * Math.sin(ang - 2.3)); ctx.fill(); }
      const nm = z.ob.key === 'earth' ? 'home' : dispName(z.ob), tt = `${z.ts < 0 ? '−' : ''}${yrs(Math.abs(z.ts))}`;
      const key2 = orbit ? (fol ? fol.key : '') : S.sel;
      const txt = NAR ? (z.ob.key === 'earth' || z.ob.key === key2 ? `${z.ob.key === 'earth' ? 'home' : orbit ? 'followed' : 'dest.'} seen: t ${tt}` : nm) : (z.ob.key === 'earth' || z.ob.key === key2 ? `${nm} as you see it now: its t ${tt}, light age ${yrs(z.age)} in your frame` : `${nm}, seen at its t ${tt}`), tw = ctx.measureText(txt).width;
      labels.push({ x: cx + (cx > PL.cx ? -9 - tw : 9), y: cy + 4, txt, col: z.col, abs: true });
    }
    // you
    if (!X1) { ctx.fillStyle = css('--seat'); ctx.beginPath(); ctx.arc(yx, yy, 5.5, 0, 2 * Math.PI); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke(); }
    if (!X1) labels.push({ x: yx + 9, y: yy - 7, txt: 'you', col: css('--seat'), abs: true });
    // labels, on a dark backing, pushed apart vertically where they would overlap
    ctx.font = `11px ${fd}`; const placed = [];
    for (const lb of labels) {
      const tw = ctx.measureText(lb.txt).width; let x = lb.abs ? lb.x : lb.x - tw - 4, y = lb.y - 4;
      x = Math.max(PL.l + 2, Math.min(PL.r - tw - 2, x)); y = Math.max(PL.t + 12, Math.min(PL.b - 4, y));
      for (let k = 0; k < 8 && placed.some(r => Math.abs(r.y - y) < 13 && x < r.x + r.w + 4 && r.x < x + tw + 4); k++) y += 13;
      placed.push({ x, y, w: tw }); ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(x - 2, y - 10, tw + 4, 13); ctx.fillStyle = lb.col; ctx.fillText(lb.txt, x, y);
    }
    // axes: this chart's own coordinates
    ctx.globalAlpha = A ? Math.max(0.25, e) : 1; ctx.fillStyle = 'rgba(200,212,224,0.75)'; ctx.font = `10.5px ${fd}`;
    ctx.strokeStyle = 'rgba(200,212,224,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PL.l, PL.b + 0.5); ctx.lineTo(PL.r, PL.b + 0.5); ctx.moveTo(PL.l - 0.5, PL.t); ctx.lineTo(PL.l - 0.5, PL.b); ctx.stroke();
    ctx.textAlign = 'center';
    const tk = (v) => { const a = Math.abs(v), sg = v < 0 ? '−' : ''; return a < 1e4 ? `${sg}${num(a)}` : a < 1e7 ? `${sg}${num(a / 1e3)}k` : a < 1e10 ? `${sg}${num(a / 1e6)}M` : `${sg}${num(a / 1e9)}G`; };
    const relT = (v) => (v > 0 ? '+' : '') + tk(v), y0T = YQ(c1);
    let lastR = -Infinity; const xLab = (txt, sx, sy) => { const tw = ctx.measureText(txt).width; if (sx - tw / 2 < lastR + 6) return; ctx.fillText(txt, sx, sy); lastR = sx + tw / 2; };   // no overlapping labels
    if (Wf.kind === 'lin') {
      tickRun(dist ? Math.max(0, Xlo) : Xlo, Xhi, xs, (X) => { const sx = scr(v1, [X, 0])[0]; ctx.fillRect(sx, PL.b, 1, 4); ctx.fillText(num(X), sx, PL.b + 15); });
      ctx.textAlign = 'right';
      tickRun(Ylo, Yhi, ys, (Y) => { const sy = scr(v1, [0, Y])[1]; ctx.fillRect(PL.l - 4, sy, 4, 1); ctx.fillText(num(Y), PL.l - 6, sy + 3.5); });
    } else if (Wf.kind === 'axes') {   // log axes: ticks at 1, 2, 5 x 10^k, time from now
      for (const [v, xw] of tkX(dist ? Math.max(0, Xlo) : Xlo, Xhi, v1.k, 46).filter(([, x]) => !(Math.abs(x) > 0.97 * Math.min(Wf.bx, Wf.bound)))) { const sx = scr(v1, [xw, 0])[0]; ctx.fillRect(sx, PL.b, 1, 4); xLab(tk(v), sx, PL.b + 15); }
      ctx.textAlign = 'right';
      for (const [v, yw] of tkT(Ylo - y0T, Yhi - y0T, KY(v1), 22).filter(([, y]) => !(Math.abs(y) > 0.97 * Math.min(Wf.bt, Wf.bound)))) { const sy = scr(v1, [0, y0T + yw])[1]; ctx.fillRect(PL.l - 4, sy, 4, 1); ctx.fillText(relT(v), PL.l - 6, sy + 3.5); }
    } else {   // a scale that mixes time and space: only the lines through you are straight axes, so the ticks go on them
      ctx.fillStyle = 'rgba(200,212,224,0.8)';
      for (const [v, xw] of tkX(dist ? Math.max(0, Xlo) : Xlo, Xhi, v1.k, 46).filter(([, x]) => !(Math.abs(x) > 0.97 * Math.min(Wf.bx, Wf.bound)))) { if (v === 0) continue; const sx = scr(v1, [xw, y0T])[0]; ctx.fillRect(sx, yy - 3, 1, 6); xLab(tk(v), sx, yy + 14); }
      ctx.textAlign = 'right';
      for (const [v, yw] of tkT(Ylo - y0T, Yhi - y0T, KY(v1), 22).filter(([, y]) => !(Math.abs(y) > 0.97 * Math.min(Wf.bt, Wf.bound)))) { const sy = scr(v1, [0, y0T + yw])[1]; ctx.fillRect(yx - 3, sy, 6, 1); ctx.fillText(relT(v), Math.max(PL.l - 6, yx - 6), sy + 3.5); }
    }
    const XT = { gal: 'from where you are now', mcrf: 'in your rest frame now', lc: 'light age in your rest frame when the light arrived', radar: 'radar distance, on your clock' }[c1];
    const XS = { gal: 'position', mcrf: 'rest-frame distance', lc: 'light age', radar: 'radar distance' }[c1], dN = (s) => (NAR && s.length > 14 ? s.slice(0, 12) + '…' : s);
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(220,228,235,0.8)';
    ctx.fillText(orbit && mode === 'off' ? (NAR ? `along the axis (ly) · ${dN(tName)} →` : `← away from ${tName} · along the axis toward it, ${XT === 'from where you are now' ? 'galactic' : XT} (ly) · ${tName} side →`) : dist ? (NAR ? `${{ gal: 'distance', mcrf: 'rest-frame distance', lc: 'light age', radar: 'radar distance' }[c1]} from you (ly) →` : `distance from you: ${{ gal: 'galactic, from where you are now', mcrf: 'in your rest frame now', lc: 'light age in your rest frame when the light arrived', radar: 'radar distance, on your clock' }[c1]} (ly) →`)
      : mode === 'lof' ? (NAR ? `← ${G.sg > 0 ? 'home' : dN(dName)} · ${XS} (ly) · ${G.sg > 0 ? dN(dName) : 'home'} →` : `← ${G.sg > 0 ? 'home' : dName} side · along your line of flight, ${XT} (ly) · ${G.sg > 0 ? dName : 'home'} side →`)
        : (NAR ? `along the axis (ly) · ${dN(tName)} →` : `← away from ${tName} · along the axis toward it, ${XT === 'from where you are now' ? 'galactic' : XT} (ly) · ${tName} side →`), PL.cx, h - 8);
    ctx.save(); ctx.translate(13, PL.cy); ctx.rotate(-Math.PI / 2); ctx.fillText(Wf.kind !== 'lin' ? (c1 === 'gal' ? 'galactic time from now (yr) ↑' : 'your ship time from now (yr) ↑') : c1 === 'gal' ? (orbit ? 'galactic time (yr) ↑' : 'galactic time since launch (yr) ↑') : 'your ship time (yr) ↑', 0, 0); ctx.restore();
    ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    const bet = Math.tanh(Math.abs(Q.ph)), vtxt = orbit ? `${num(bet, 4)}c, γ ${num(LO.gamma, 4)}, on a ${lyF(LO.r)} orbit around ${dName}` : Q.ph === 0 ? 'at rest' : `${bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 4)}c ${Q.ph > 0 ? `toward ${dName}` : 'toward home'}`;
    const head = `${S1_NAME[A && e < 0.5 ? A.from : c1]}${mode === 'off' ? ` · axis toward ${tName}` : ''}`;
    ctx.fillStyle = 'rgba(220,228,235,0.85)'; ctx.font = `11px ${fd}`;
    if (NAR) { ctx.fillText(head, 8, 15); ctx.fillStyle = 'rgba(200,212,224,0.7)'; ctx.fillText(`τ ${yrs(Q.tau)} · t ${yrs(Q.t)} · ${orbit ? `orbit ${lyF(LO.r)}` : lyF(Q.x)} · ${Q.ph === 0 ? 'at rest' : `${bet > 0.9999 ? `1 − ${sci(1 - bet, 1)}` : num(bet, 3)}c`}`, 8, 30); }
    else ctx.fillText(orbit ? `${head} · ship time ${yrs(Q.tau)} · galactic t ${yrs(Q.t)} · ${vtxt}` : `${head} · ship time ${yrs(Q.tau)} · galactic t ${yrs(Q.t)} · ${lyF(Q.x)} from home · ${vtxt}`, PL.l + 4, 18);
    if (gridSel !== 'off' && !NAR && mode !== 'off') { ctx.fillStyle = 'rgba(200,212,224,0.6)'; ctx.textAlign = 'right';
      ctx.fillText(`${gridSel !== 'radar' ? `galactic grid every ${num(stG)} ly and yr` : ''}${gridSel === 'both' ? ' · ' : ''}${gridSel !== 'gal' ? `radar grid every ${num(stR)}` : ''}${dist && c1 !== 'gal' && c1 !== 'radar' || (dist && gridSel === 'both') ? ` · dotted: ${orbit ? 'astern' : 'toward home'}` : ''}`, PL.r - 4, PL.t + 13); ctx.textAlign = 'left'; }
    s1SnapOver(ctx);
    S1.last = { mode, stG, stR, ext, lines: nPoly, Q, view: { ...v1 }, you: [yx, yy], dots: drawn.map(z => ({ key: z.ob.key, x: z.q[0], y: z.q[1], ts: z.ts, w: z.w, al: z.al, age: z.age })), axis: { n: G.nG, tk: G.tk } };
    const g = Math.cosh(Q.ph), rest = Q.ph === 0;
    if (orbit) {
      const r = LO.r, gm = LO.gamma, cen = dName;
      const capO = {
        gal: `<b>Galactic frame, centred on you, on a circular orbit</b> (${lyF(r)} around ${cen}, ${num(bet, 4)}c, γ = ${num(gm, 4)}). Bodies at rest are vertical. Your own worldline, as a distance from where you are now, runs out to the orbit's diameter and back every lap (${yrs(LO.lapT)} of galactic time), so it bounces off the left edge. Your radar grid bends with the lap: a ping leaves you at one point of the circle and its echo meets you at another.`,
        mcrf: `<b>Your rest frame now, on a circular orbit:</b> the inertial frame moving with you at this instant (${num(bet, 4)}c, γ = ${num(gm, 4)}). Bodies at rest move past at ${num(bet, 4)}c, so their worldlines lean, and your own past and future laps bend away from you: you turn ${num(360 / LO.lapTau, 3)}° a year of your own time, so this frame is yours only now.`,
        lc: `<b>Your light-cone chart, on a circular orbit:</b> each seen event at its light age in your rest frame when its light arrived, the galactic light age × D. On an orbit D runs from γ(1 − β) to γ(1 + β) every lap as your heading sweeps round, so bodies at rest wobble once a lap (${yrs(LO.lapTau)} of ship time). ${cen === 'the Sun' ? 'The Sun' : cen} at the centre is always abeam, so its light age stays γ × ${lyF(r)} = ${lyF(gm * r)}.`,
        radar: `<b>Your radar chart, on a circular orbit:</b> radar time and distance from your ping and its echo, on your own clock. The centre of your orbit is always ${lyF(r)} away, a round trip of ${yrs(2 * r)} of galactic time, which is ${yrs(2 * r / gm)} on your clock: its radar distance is r/γ = ${lyF(r / gm)}. Other bodies wobble once a lap. Events whose echo is still to come use your orbit continuing.`,
      }[c1];
      const acrossO = dist ? ` <b>Across: distance from you</b>, whatever the direction, so every body sits exactly where this chart puts it, and everything you see now lies on one 45° line down from you. An orbit has no line of flight, so the grids and the other frames' "now"s are drawn along your heading now: ahead, and dotted astern. The orbit is taken as one you have always flown.`
        : ` <b>Across: along the axis toward ${tName}</b>, signed, through where you are now; it turns as you orbit. Only this chart's own grid is drawn. Everything is projected onto the axis in this chart's own frame and fades with its distance from it.`;
      setCap(capO + acrossO);
      if (A && S1.fz == null) requestAnimationFrame(drawST1);
      return;
    }
    const across = dist ? ` <b>Across: distance from you</b>, whatever the direction, so every body sits exactly where this chart puts it and everything you see now lies on one 45° line down from you, your past light cone. ${c1 === 'gal' ? 'Your radar grid and your rest frame\'s and radar "now"s' : c1 === 'radar' ? 'The galactic grid and the galactic and rest-frame "now"s' : 'Both grids and the other "now"s'} depend on direction once you move, so each is drawn toward ${dName} and, dotted, toward home.`
      : mode === 'lof' ? ` <b>Across: along your line of flight</b>, signed. On the line every chart is exact and the grids are single lines; bodies off it are projected onto it in this chart's own frame and fade with their distance from it.`
        : ` <b>Across: along the axis toward ${tName}</b>, signed, through where you are now. You are not moving along it, so only this chart's own grid is drawn. Everything is projected onto the axis in this chart's own measure (${c1 === 'gal' ? 'galactic positions' : c1 === 'mcrf' ? 'positions in your rest frame now' : 'its distance, times the cosine of its angle from the target, both directions taken where its light (or echo) reached you'}) and fades with its distance from it.`;
    setCap({
      gal: `<b>Galactic frame, centred on you:</b> a relay station at rest in the galaxy, where you are now. Home, ${dName} and the beacons of the galactic grid stand still, so they are vertical; your worldline bends from one to the other, hyperbolic while you burn. <b>Your radar grid</b> (amber) is square only along your worldline: there it is your rest frame's grid, tilted by your speed. Farther out it bends, because a ping you sent earlier left a slower (or faster) you, and its echo comes back to a you who has sped up or slowed down since.${rest ? ' At rest it bends only where its pings or echoes fall during the ride.' : ''}`,
      mcrf: `<b>Your rest frame now:</b> the inertial frame moving with you at this instant (${rest ? 'at rest, so it is the galactic frame with your clock' : `${num(bet, 4)}c, γ = ${num(g, 4)}`}). Straight lines stay straight: the beacons tilt the other way and crowd together by γ, and your own worldline bends because you were not always at this speed. Past and future use this one frame, a convention that is only right near you: it is not where anything is "seen".`,
      lc: `<b>Your light-cone chart:</b> your clock up. Each event you have seen sits at your ship time when its light arrived, minus its light age, and at that light age, measured in your rest frame at that moment: the galactic light age × D, the Doppler factor (e<sup>φ</sup> straight ahead of your motion, e<sup>−φ</sup> straight behind). So each of your past light cones is a 45° line, and the chart is a stack of them. Events not seen yet (above your current cone) are charted in your rest frame now. While you accelerate the galactic grid kinks at your current cone, and the history below keeps the bends of your ride. It uses only light already received.`,
      radar: `<b>Your radar chart:</b> ping an event at ship time τ₁ and get its echo at τ₂: its radar time is (τ₁ + τ₂) / 2 and its radar distance (τ₂ − τ₁) / 2, both on your own clock. It is smooth everywhere and light reaching you or leaving you runs at 45°, so your radar grid is this chart's square grid and the galactic grid bends. Events whose echo is still to come (above your current cone) use your plan for the rest of the ride. Radar distance runs on your clock, which runs slow: during the ride, the home you see now is never more than half your ship time away by radar.`,
    }[c1] + across);
    if (A && S1.fz == null) requestAnimationFrame(drawST1);
  }
  // ================= 360° view: a WebGL sky sphere for full screen, phone gyro and WebXR =================
  // The sky itself is drawn on the GPU (below); the flat panorama and look-around panels on the page stay on the CPU.
  const vrBox = document.getElementById('vr'), vrStage = document.getElementById('vrstage'), vrInfo = document.getElementById('vrinfo'), vrMsgEl = document.getElementById('vrmsg');
  const VR = { open: false, mode: 'sky', head: null, floor: false, renderer: null, scene: null, camera: null, tex: null, T3: null, cv: document.createElement('canvas'), yaw: 0, pitch: 0, fov: 75,
    gyro: false, gq: null, alpha0: null, gyroTimer: 0, xr: null, sig: null, lastInfo: 0, ptrs: new Map(), fs: false };
  const VR_MINFOV = 0.0002;   // degrees (under 1″); stars are GPU points, so they stay sharp at any zoom
  const vrMsg = (s) => { vrMsgEl.textContent = s || ''; vrMsgEl.hidden = !s; };
  vrMsgEl.addEventListener('click', () => vrMsg(''));
  const skySig = () => [S.tau, S.aberr, S.bg, PROC.N, S.mode, S.sel, S.loopSel, S.loopR, S.g, S.cap, S.stops, S.rt].join('|');
  function loadThree() {
    return new Promise((res, rej) => {
      if (window.THREE) { res(window.THREE); return; }
      const sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
      sc.onload = () => (window.THREE ? res(window.THREE) : rej(new Error('three.js loaded without its global')));
      sc.onerror = () => rej(new Error('three.js could not be loaded'));
      document.head.appendChild(sc);
    });
  }
  // ---- the sky on the GPU. Every source's direction, aberration, Doppler factor, flux and colour are computed per frame in a
  // vertex shader, so the 360 view and a headset stay smooth while the ride plays (the old view re-rendered a 2048 x 1024 CPU
  // texture about once a second). Catalogue stars are sharp points; galaxy cells are Gaussian glows of their real angular size.
  // Positions are float32 hi + lo pairs, differenced against the ship's hi + lo, which keeps the separation accurate far from
  // the Sun. A small CPU scan per frame (a slice of the sources each time) sets the exposure, collects the glow of cells too big
  // to draw as points into a uniform ambient light, and resolves nearby cells into individual stars.
  const SKY_REF = 2048 / (2 * Math.PI);   // pixels per radian of the reference panorama, which sets glow surface brightness
  const SKY_VS = `
    attribute vec3 lo; attribute float mag; attribute float temp; attribute float cell; attribute float gs;
    uniform vec3 uSeatHi; uniform vec3 uSeatLo; uniform vec3 uF; uniform vec3 uR; uniform vec3 uU;
    uniform float uPhi; uniform float uK; uniform float uViewH; uniform float uMaxPt; uniform float uBg; uniform float uPr;
    varying vec3 vCol; varying float vMode; varying float vPeak;
    vec3 bb(float T) {
      T = clamp(T, 1000.0, 40000.0) / 100.0; float r; float g; float b;
      if (T <= 66.0) { r = 255.0; g = 99.4708025861 * log(T) - 161.1195681661; }
      else { r = 329.698727446 * pow(T - 60.0, -0.1332047592); g = 288.1221695283 * pow(T - 60.0, -0.0755148492); }
      if (T >= 66.0) b = 255.0; else if (T <= 19.0) b = 0.0; else b = 138.5177312231 * log(T - 10.0) - 305.0447927307;
      return clamp(vec3(r, g, b) / 255.0, 0.0, 1.0);
    }
    void main() {
      vMode = 0.0; vPeak = 0.0; vCol = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
      if (cell != 0.0 && uBg < 0.5) return;
      vec3 q = (position - uSeatHi) + (lo - uSeatLo);
      float R = length(q);
      if (R <= (cell < 0.0 ? 1.0 : (cell == 0.0 ? 0.01 : 0.0))) return;   // inside a star's own system you are not looking at it
      vec3 n = q / R;
      float a = dot(n, uF); float br = dot(n, uR); float bu = dot(n, uU); float s = length(vec2(br, bu));
      float fp = a; float rp = br; float up = bu; float D = 1.0;
      if (uPhi > 0.0) {   // aberration tan(th'/2) = e^-phi tan(th/2); D = e^phi cos^2(th/2) + e^-phi sin^2(th/2), both stable
        float t2 = min(a > -0.5 ? s / (1.0 + a) : (1.0 - a) / max(s, 1e-30), 1e18);
        float em = exp(-uPhi); float tp = em * t2; float c2 = 1.0 / (1.0 + t2 * t2);
        D = exp(uPhi) * c2 + em * (1.0 - c2);
        float den = 1.0 + tp * tp; float k = s > 0.0 ? (2.0 * tp / den) / s : 0.0;
        fp = (1.0 - tp * tp) / den; rp = br * k; up = bu * k;
      }
      float Rf = cell > 0.0 ? sqrt(R * R + 0.25 * cell * cell) : R;   // a cell's stars fill its volume
      float F = exp(clamp(2.995732 - 0.921034 * mag + 2.0 * log(32.6156 / Rf) + 2.0 * log(max(D, 1e-30)), -80.0, 80.0)) * gs;
      if (F < 2e-5) return;
      float Fk = F * uK;
      vCol = bb(temp * D);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(450.0 * rp, 450.0 * up, -450.0 * fp, 1.0);
      float sigR = cell > 0.0 ? 0.5 * cell / (Rf * D) : 0.0;
      float sigPx = sigR * projectionMatrix[1][1] * 0.5 * uViewH;
      if (cell <= 0.0 || sigPx < 0.8) { vMode = 0.0; vPeak = 1.0 - exp(-2.0 * Fk); gl_PointSize = (1.6 + 3.4 * clamp(log(1.0 + 4.0 * Fk) / 2.302585, 0.0, 1.0)) * uPr; return; }
      float size = 6.0 * sigPx;
      if ((R < cell || size > uMaxPt) && D < 1.5) { gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // ambient (CPU)
      vMode = 1.0; vPeak = Fk / (6.2831853 * sigR * sigR * ${(SKY_REF * SKY_REF).toFixed(4)}); gl_PointSize = min(size, uMaxPt);
    }`;
  const SKY_FS = `
    varying vec3 vCol; varying float vMode; varying float vPeak;
    void main() {
      vec2 d = gl_PointCoord - vec2(0.5); float r = length(d);
      float w = vMode < 0.5 ? (1.0 - smoothstep(0.12, 0.5, r)) * vPeak : 1.0 - exp(-vPeak * exp(-18.0 * r * r));
      if (w <= 0.0) discard;
      gl_FragColor = vec4(vCol * w, 1.0);
    }`;
  const SKY = { mat: null, main: null, lod: null, proc: null, gs: null, k: 1, kT: 1, amb: [0, 0, 0], maxPt: 64, scan: null, si: 0, lodSet: new Map(), labels: new Map(), ring: null, bgMesh: null, lodN: 0 };
  function skyAttrs(T3, n) {
    const g = new T3.BufferGeometry(), mk = (k) => new Float32Array(k);
    const A = { hi: mk(3 * n), lo: mk(3 * n), mag: mk(n), temp: mk(n), cell: mk(n), gs: mk(n).fill(1) };
    g.setAttribute('position', new T3.BufferAttribute(A.hi, 3)); g.setAttribute('lo', new T3.BufferAttribute(A.lo, 3));
    g.setAttribute('mag', new T3.BufferAttribute(A.mag, 1)); g.setAttribute('temp', new T3.BufferAttribute(A.temp, 1));
    g.setAttribute('cell', new T3.BufferAttribute(A.cell, 1)); g.setAttribute('gs', new T3.BufferAttribute(A.gs, 1));
    g.boundingSphere = new T3.Sphere(new T3.Vector3(), 1e12);
    return { g, A };
  }
  function skyPut(A, j, x, y, z, M, T, c) {
    let h = Math.fround(x); A.hi[3 * j] = h; A.lo[3 * j] = x - h; h = Math.fround(y); A.hi[3 * j + 1] = h; A.lo[3 * j + 1] = y - h;
    h = Math.fround(z); A.hi[3 * j + 2] = h; A.lo[3 * j + 2] = z - h; A.mag[j] = M; A.temp[j] = T; A.cell[j] = c;
  }
  function buildSky(T3) {
    if (SKY.main) { SKY.root.remove(SKY.main.pts); SKY.main.g.dispose(); }
    const G = PROC, L = LIGHTS, n = G.N + L.n, m = skyAttrs(T3, n);
    for (let i = 0; i < G.N; i++) skyPut(m.A, i, G.X[i], G.Y[i], G.Z[i], G.MA[i], G.T[i], G.S[i]);
    for (let i = 0; i < L.n; i++) skyPut(m.A, G.N + i, L.X[i], L.Y[i], L.Z[i], L.M[i], L.T[i], 0);
    SKY.Lc = new Float64Array(n);   // GAIN 10^(-0.4 M) (32.6156 ly)^2: the flux at distance R is Lc / R^2, times D^2
    for (let j = 0; j < n; j++) SKY.Lc[j] = GAIN * Math.pow(10, -0.4 * (j < G.N ? G.MA[j] : L.M[j - G.N])) * 32.6156 * 32.6156;
    m.pts = new T3.Points(m.g, SKY.mat); m.pts.frustumCulled = false; m.pts.renderOrder = 1; SKY.root.add(m.pts);
    SKY.main = m; SKY.proc = PROC; SKY.lodSet.clear(); SKY.scan = null; SKY.si = 0; SKY.lodJob = null;
    if (!SKY.lod) { const l = skyAttrs(T3, 60000); l.pts = new T3.Points(l.g, SKY.mat); l.pts.frustumCulled = false; l.pts.renderOrder = 1; l.g.setDrawRange(0, 0); SKY.root.add(l.pts); SKY.lod = l; }
  }
  // one slice of the CPU scan: the same physics in double precision, for the exposure, the ambient glow and the near cells
  const SKY_HB = 480, SKY_H0 = -8, SKY_HW = 0.05;   // point-flux histogram: log10 F from -8 in steps of 0.05 (to 16)
  const histAdd = (P, F) => { const b = Math.floor((Math.log10(F) - SKY_H0) / SKY_HW); P.hist[b < 0 ? 0 : b >= SKY_HB ? SKY_HB - 1 : b]++; P.nPts++; };
  function scanStep(budget, pxPerRad) {
    if (SKY.lodJob) { lodStep(8000); return; }   // finish rebuilding the resolved stars first, a few thousand per frame
    const G = PROC, L = LIGHTS, total = G.N + L.n;
    if (!SKY.scan) { const st = seat(S.tau), B = basis(st), phi = S.aberr ? st.phi : 0;
      SKY.scan = { X: st.X, f: B.f, r: B.r, u: B.u, phi, EP: Math.exp(phi), EM: Math.exp(-phi), hist: new Uint32Array(SKY_HB), nPts: 0, grid: new Float32Array(64 * 32), amb: [0, 0, 0], near: [], px: pxPerRad }; SKY.si = 0; }
    const P = SKY.scan, end = Math.min(total, SKY.si + budget);
    for (let j = SKY.si; j < end; j++) {
      const cellIdx = j < G.N ? j : -1, x = cellIdx >= 0 ? G.X[j] : L.X[j - G.N], y = cellIdx >= 0 ? G.Y[j] : L.Y[j - G.N], z = cellIdx >= 0 ? G.Z[j] : L.Z[j - G.N];
      if (cellIdx >= 0 && !S.bg) continue;
      const c = cellIdx >= 0 ? G.S[j] : 0;
      const qx = x - P.X[0], qy = y - P.X[1], qz = z - P.X[2], R2 = qx * qx + qy * qy + qz * qz, R = Math.sqrt(R2);
      if (R === 0 || (c === 0 && R < 0.01)) continue;
      let D = 1; if (P.phi > 0) { const a = (qx * P.f[0] + qy * P.f[1] + qz * P.f[2]) / R; D = 0.5 * (P.EP * (1 + a) + P.EM * (1 - a)); }   // gamma (1 + beta cos theta)
      const Rf2 = c > 0 ? R2 + 0.25 * c * c : R2, F = SKY.Lc[j] / Rf2 * D * D, Rf = Math.sqrt(Rf2);
      if (F < 2e-5) continue;
      if (c > 0) {
        if (R < LOD.K * c && x * x + y * y + z * z > 9e6) P.near.push(j, R);
        const sigR = 0.5 * c / (Rf * D), sigPx = sigR * P.px;
        if (sigPx < 0.8) histAdd(P, F);
        else if ((R < c || 6 * sigPx > SKY.maxPt) && D < 1.5) { const ci = lutIdx(G.T[j] * D), w = F / (2048 * 1024); P.amb[0] += LUT[ci] * w; P.amb[1] += LUT[ci + 1] * w; P.amb[2] += LUT[ci + 2] * w; }
        else {   // glow: add its light to a coarse 64 x 32 grid of the (aberrated) sky, for the exposure
          const a = (qx * P.f[0] + qy * P.f[1] + qz * P.f[2]) / R, br = (qx * P.r[0] + qy * P.r[1] + qz * P.r[2]) / R, bu = (qx * P.u[0] + qy * P.u[1] + qz * P.u[2]) / R, sn = Math.hypot(br, bu);
          let fp = a, rp = br, up = bu;
          if (P.phi > 0 && sn > 0) { const t2 = a > -0.5 ? sn / (1 + a) : (1 - a) / sn, tp = P.EM * t2, den = 1 + tp * tp, k2 = 2 * tp / den / sn; fp = (1 - tp * tp) / den; rp = br * k2; up = bu * k2; }
          const ix = Math.min(63, Math.max(0, Math.floor((Math.atan2(rp, fp) + Math.PI) / (2 * Math.PI) * 64))), iy = Math.min(31, Math.max(0, Math.floor((Math.asin(Math.max(-1, Math.min(1, up))) + Math.PI / 2) / Math.PI * 32)));
          const binA = 2048 * 1024 / (64 * 32), ar = 2 * Math.PI * sigR * sigR * SKY_REF * SKY_REF;
          P.grid[iy * 64 + ix] += F * Math.min(1, binA / ar) / binA;
        }
      } else histAdd(P, F);
    }
    SKY.si = end;
    if (end < total) return;
    // a pass is complete: exposure (only ever darkens, like a camera), ambient, and the resolved stars of near cells
    const pc = (arr, q) => { if (!arr.length) return 0; arr.sort((x1, x2) => x1 - x2); return arr[Math.min(arr.length - 1, Math.floor(arr.length * q))]; };
    // glows: the brightness exceeded on 0.3 % of the sky (the old panorama's pixel percentile, on a coarse grid)
    let f995 = 0; { let acc = 0; const want = 0.005 * P.nPts; for (let b = SKY_HB - 1; b >= 0; b--) { acc += P.hist[b]; if (acc > want) { f995 = Math.pow(10, SKY_H0 + (b + 0.5) * SKY_HW); break; } } }
    const g997 = pc(Array.from(P.grid), 0.997);
    SKY.kT = Math.min(1, f995 > 3 ? 3 / f995 : 1, g997 > 4 ? 4 / g997 : 1); SKY.amb = P.amb;
    SKY.dbg = { f995, g997, nPts: P.nPts };
    SKY.lodJob = { near: P.near, k: 0, n: 0, keep: new Map() };   // rebuilt over the next frames
    SKY.scan = null;
  }
  function lodStep(budget) {   // resolve near cells into stars, up to `budget` stars this frame; upload when complete
    const J = SKY.lodJob, G = PROC, l = SKY.lod, A = l.A, cap = A.mag.length;
    let done = 0;
    while (J.k < J.near.length && done < budget) {
      const i = J.near[J.k], R = J.near[J.k + 1], c = G.S[i], blend = Math.min(1, (LOD.K * c - R) / (0.5 * LOD.K * c)); J.k += 2;
      if (!(blend > 1e-3)) continue;
      const a2 = subStars(i), lf = -2.5 * Math.log10(blend), nUse = Math.max(20, Math.min(LOD.NMAX, Math.round(60 * a2.massScale * LOD.K * c / (R + 0.5 * c))));
      if (J.n + nUse > cap) { J.k = J.near.length; break; }
      for (let q = 0; q < nUse; q++, J.n++) skyPut(A, J.n, G.X[i] + a2[5 * q] * c, G.Y[i] + a2[5 * q + 1] * c, G.Z[i] + a2[5 * q + 2] * c, G.MA[i] + lf - 2.5 * Math.log10(a2[5 * q + 3]), a2[5 * q + 4], -1);
      J.keep.set(i, 1 - blend * a2.cum[nUse]); done += nUse;
    }
    if (J.k < J.near.length) return;
    const gs = SKY.main.A.gs;
    SKY.lodSet.forEach((v, i) => { if (!J.keep.has(i)) gs[i] = 1; });
    J.keep.forEach((v, i) => { gs[i] = v; });
    SKY.lodSet = J.keep; SKY.lodN = J.n; SKY.lodJob = null;
    SKY.main.g.attributes.gs.needsUpdate = true;
    l.g.setDrawRange(0, J.n);
    for (const nm of ['position', 'lo', 'mag', 'temp', 'cell']) { const at = l.g.attributes[nm]; at.needsUpdate = true; at.updateRange = { offset: 0, count: J.n * at.itemSize }; }
  }
  // labels for the few places that matter, as sprites that keep a constant size on screen
  function labelSprite(text, col) {
    const T3 = VR.T3, cv = document.createElement('canvas'), c = cv.getContext('2d'), fs = 44;
    c.font = `500 ${fs}px "IBM Plex Mono", ui-monospace, monospace`; const w = Math.ceil(c.measureText(text).width) + 70;
    cv.width = w; cv.height = 64; c.font = `500 ${fs}px "IBM Plex Mono", ui-monospace, monospace`;
    c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.arc(28, 32, 16, 0, 2 * Math.PI); c.stroke();
    c.fillStyle = col; c.textBaseline = 'middle'; c.fillText(text, 56, 34);
    const tex = new T3.CanvasTexture(cv), sp = new T3.Sprite(new T3.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
    sp.center.set(28 / w, 0.5); sp.renderOrder = 5; sp.userData.aspect = w / 64; return sp;
  }
  function skyLabels3D(st, B, P11, viewHcss) {
    const want = [];
    if (S.mode === 'transit') { want.push([byKey.get(S.sel), 'destination', 'rgba(245,190,110,0.95)']); want.push([byKey.get('earth'), 'home', 'rgba(110,200,235,0.95)']); }
    else { want.push([byKey.get(loopP().centreKey), 'orbit centre', 'rgba(110,200,235,0.95)']); if (S.loopSel) want.push([byKey.get(S.loopSel), 'followed', 'rgba(245,190,110,0.95)']); }
    ['gc', 'm31', 'lmc'].forEach(k => want.push([byKey.get(k), '', 'rgba(200,215,230,0.7)']));
    const seen = new Set(), ids = new Set();
    for (const [o, role, col] of want) {
      if (!o || seen.has(o.key)) continue; seen.add(o.key);
      const id = `${o.key}|${role}`; ids.add(id); let sp = SKY.labels.get(id);
      if (!sp) { sp = labelSprite(role ? `${dispName(o)} (${role})` : dispName(o), col); SKY.labels.set(id, sp); SKY.root.add(sp); }
      const ob = observe(o.p, st, B, S.aberr); sp.visible = !!ob; if (!ob) continue;
      sp.position.set(430 * ob.r, 430 * ob.u, -430 * ob.f);
      const h = 430 * 2 / P11 * (20 / viewHcss); sp.scale.set(h * sp.userData.aspect, h, 1);
    }
    SKY.labels.forEach((sp, id) => { if (!ids.has(id)) sp.visible = false; });
  }
  // ================= headset (WebXR) and the 3D views: one panel, one input path, two experiences =================
  // VR.mode 'sky': the relativistic sky around you. VR.mode 'st': the 2+1D spacetime diagram as a tabletop model.
  // Input comes straight from WebXR events (each event carries its frame, so the ray is right even for Vision Pro's
  // gaze-and-pinch "transient" pointers, which exist only while the pinch lasts). The panel and the model are canvas
  // textures and lines in the scene, because page buttons are invisible in immersive VR.
  const XRP = { cv: document.createElement('canvas'), W: 1024, H: 800, tex: null, mesh: null, root: null, regions: [], drag: null, visible: true, test: false,
    last: 0, rc: null, scale: 0.6, placed: false, showRay: null, pick: null, pickSprite: null, rays: [], down: null };
  try { const sv = JSON.parse(localStorage.getItem('nav.xrpanel') || 'null'); if (sv && sv.scale) XRP.scale = Math.max(0.5, Math.min(1.5, sv.scale)); } catch (e) { /* storage unavailable */ }
  const savePanel = () => { try { localStorage.setItem('nav.xrpanel', JSON.stringify({ scale: XRP.scale })); } catch (e) { /* storage unavailable */ } };
  const SPEEDS = [0.25, 0.5, 1, 2, 4];
  function buildPanel(T3) {
    XRP.cv.width = XRP.W; XRP.cv.height = XRP.H; XRP.tex = new T3.CanvasTexture(XRP.cv);
    XRP.mesh = new T3.Mesh(new T3.PlaneGeometry(0.96, 0.96 * XRP.H / XRP.W), new T3.MeshBasicMaterial({ map: XRP.tex, transparent: true, depthTest: false, depthWrite: false }));
    XRP.mesh.renderOrder = 20; XRP.root = new T3.Group(); XRP.root.add(XRP.mesh); XRP.rc = new T3.Raycaster();
    XRP.cursor = cursorSprite('rgba(126,214,160,0.95)'); XRP.skyCursor = cursorSprite('rgba(126,214,160,0.9)');
    for (let i = 0; i < 2; i++) {   // pointer rays, drawn only when wanted (off by default for gaze-and-pinch)
      const line = new T3.Line(new T3.BufferGeometry().setFromPoints([new T3.Vector3(0, 0, 0), new T3.Vector3(0, 0, -1)]), new T3.LineBasicMaterial({ color: 0xf2a63e, transparent: true, opacity: 0.8, depthTest: false }));
      line.renderOrder = 30; line.visible = false; line.frustumCulled = false; XRP.rays.push(line);
    }
  }
  const headPos = () => { const T3 = VR.T3, h = VR.head; return h ? new T3.Vector3(h.position.x, h.position.y, h.position.z) : VR.camera.getWorldPosition(new T3.Vector3()); };
  function headFwd() {   // the horizontal direction the user faces
    const T3 = VR.T3, h = VR.head, q = h ? new T3.Quaternion(h.orientation.x, h.orientation.y, h.orientation.z, h.orientation.w) : VR.camera.getWorldQuaternion(new T3.Quaternion());
    const f = new T3.Vector3(0, 0, -1).applyQuaternion(q); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); return f.normalize();
  }
  function placePanel() {
    const xr = VR.renderer.xr.isPresenting;
    if (xr) {
      if (XRP.root.parent !== VR.scene) VR.scene.add(XRP.root);
      if (!XRP.placed && VR.head) { const hp = headPos(), f = headFwd(); XRP.root.position.copy(hp).addScaledVector(f, 0.5); XRP.root.position.y -= 0.27; XRP.root.lookAt(hp); XRP.placed = true; }
    } else if (XRP.test) { if (!VR.camera.parent) VR.scene.add(VR.camera); if (XRP.root.parent !== VR.camera) VR.camera.add(XRP.root); XRP.root.position.set(0, -0.42, -1.5); XRP.root.rotation.set(0, 0, 0); }
    else if (XRP.root.parent) XRP.root.parent.remove(XRP.root);
    XRP.root.scale.setScalar(XRP.test && !xr ? 0.85 * Math.tan(VR.camera.fov * D2R / 2) / Math.tan(37.5 * D2R) : XRP.scale); XRP.root.visible = XRP.visible;
  }
  function rayEffective(src) { return XRP.showRay === null ? src.targetRayMode === 'tracked-pointer' && !src.hand : XRP.showRay; }
  function drawPanel() {
    const c = XRP.cv.getContext('2d'), W = XRP.W, H = XRP.H, st = seat(S.tau), T = tauMax(), tr = S.mode === 'transit', o = tr ? byKey.get(S.sel) : null, sky = VR.mode === 'sky';
    const xr = VR.renderer && VR.renderer.xr.isPresenting;
    const mono = (px, wt = 400) => `${wt} ${px}px "IBM Plex Mono", ui-monospace, monospace`, sans = (px, wt = 500) => `${wt} ${px}px "IBM Plex Sans", system-ui, sans-serif`;
    const box = (x0, y0, w, h, rad) => { c.beginPath(); if (c.roundRect) c.roundRect(x0, y0, w, h, rad); else c.rect(x0, y0, w, h); };
    c.clearRect(0, 0, W, H); c.fillStyle = 'rgba(6,9,12,0.9)'; c.strokeStyle = 'rgba(160,180,200,0.35)'; c.lineWidth = 3; box(4, 4, W - 8, H - 8, 22); c.fill(); c.stroke();
    XRP.regions = [];
    // title bar: drag it to move the panel; the cross exits
    c.fillStyle = 'rgba(255,255,255,0.06)'; box(14, 14, W - 200, 60, 14); c.fill();
    c.fillStyle = '#9aa7b3'; c.font = sans(26, 600); c.textBaseline = 'middle'; c.fillText('⠿', 30, 45);
    c.fillStyle = '#e8edf2'; c.font = sans(27, 600);
    c.fillText(tr ? `Earth → ${dispName(o)}${S.rt ? ' → Earth' : ''} · ${lyF(o.d)} · ${S.g} g` : `Circular orbit · ${loopP().label} · ${S.g} g`, 62, 45);
    XRP.regions.push({ id: 'move', x0: 14, y0: 14, x1: W - 186, y1: 74 });
    c.fillStyle = XRP.hover === 'exit' ? 'rgba(126,214,160,0.45)' : 'rgba(255,255,255,0.08)'; box(W - 176, 14, 160, 60, 14); c.fill(); c.fillStyle = '#e8edf2'; c.font = sans(25, 600); c.textAlign = 'center';
    c.fillText(xr ? '✕ Exit VR' : '✕ Hide', W - 96, 45); c.textAlign = 'left'; XRP.regions.push({ id: 'exit', x0: W - 176, y0: 14, x1: W - 16, y1: 74 });
    c.textBaseline = 'alphabetic';
    c.font = mono(36, 500); c.fillStyle = '#f2a63e'; const shipTxt = `Ship ${yrs(st.tau)}`; c.fillText(shipTxt, 30, 126);
    const sw = c.measureText(shipTxt).width; c.font = mono(25); c.fillStyle = '#9aa7b3'; c.fillText(`of ${yrs(T)}${S.forever ? ' · repeating' : ''}`, 30 + sw + 16, 126);
    c.textAlign = 'right'; c.fillStyle = '#e8edf2'; c.font = mono(26); c.fillText(`${tr ? 'launch site' : 'galactic'} ${yrs(st.t)}`, W - 30, 126); c.textAlign = 'left';
    c.font = mono(26); c.fillStyle = '#e8edf2'; c.fillText(`speed ${betaF(st.phi)} · γ ${num(st.gamma, 4)} · playback ×${S.speed}`, 30, 168);
    let rows;
    if (tr) { const s2 = st.st; rows = [['home', s2.Dh], [dispName(o), s2.Dd]]; }
    else { const B = basis(st), cK = byKey.get(loopP().centreKey), oc = observe(cK.p, st, B), fo = S.loopSel && byKey.get(S.loopSel), os = fo ? observe(fo.p, st, B) : null; rows = [[cK.earth ? 'home' : 'centre', oc ? oc.D : st.gamma]].concat(os ? [[dispName(fo), os.D]] : []); }
    c.fillStyle = '#9aa7b3'; c.fillText(`one ship-day shows ${rows.map(([n2, D]) => `${n2} ${durF(D / 365.25)}`).join(' · ')}`, 30, 206);
    c.fillText(sky ? `${S.aberr ? 'ship frame' : 'galactic frame'}${SKY.k < 0.95 ? ` · exposure −${num(Math.log2(1 / SKY.k), 2)} stops` : ''}` : `spacetime · ${ST3_FRAMES.find(f => f[0] === ST3.frame)[1]} · ${ST3.count} worldlines`, 30, 244);
    // ship-time bar
    const sx0 = 40, sx1 = W - 40, sy = 296, frac = T > 0 ? S.tau / T : 0;
    c.strokeStyle = 'rgba(160,180,200,0.4)'; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(sx0, sy); c.lineTo(sx1, sy); c.stroke();
    c.strokeStyle = '#f2a63e'; c.beginPath(); c.moveTo(sx0, sy); c.lineTo(sx0 + (sx1 - sx0) * frac, sy); c.stroke();
    if (tr) { const p = st.p; c.strokeStyle = 'rgba(232,237,242,0.6)'; c.lineWidth = 3; for (let i = 0; i < p.n; i++) { const xf = sx0 + (sx1 - sx0) * (i + 0.5) / p.n; c.beginPath(); c.moveTo(xf, sy - 18); c.lineTo(xf, sy + 18); c.stroke(); } }
    c.fillStyle = '#f2a63e'; c.beginPath(); c.arc(sx0 + (sx1 - sx0) * frac, sy, 20, 0, 2 * Math.PI); c.fill();
    XRP.regions.push({ id: 'slider', x0: sx0 - 24, y0: sy - 34, x1: sx1 + 24, y1: sy + 34, sx0, sx1 });
    // buttons, two rows
    const row = (y0, btns) => { const n = btns.length, bw = (W - 60 - 10 * (n - 1)) / n; c.font = sans(n > 5 ? 22 : 25, 600); c.textAlign = 'center';
      btns.forEach(([id, label, hot], k) => { const x0 = 30 + k * (bw + 10); c.fillStyle = id === XRP.hover ? 'rgba(126,214,160,0.45)' : hot ? 'rgba(242,166,62,0.28)' : 'rgba(255,255,255,0.08)'; c.strokeStyle = 'rgba(160,180,200,0.45)'; c.lineWidth = 2;
        box(x0, y0, bw, 84, 14); c.fill(); c.stroke(); c.fillStyle = '#e8edf2'; c.fillText(label, x0 + bw / 2, y0 + 52); XRP.regions.push({ id, x0, y0, x1: x0 + bw, y1: y0 + 84 }); });
      c.textAlign = 'left'; };
    row(342, [['start', '⏮ Start'], ['play', S.playing ? '❚❚ Pause' : '▶ Play', true], ['forever', '⟳ Keep playing', S.forever], ['speed', `Speed ×${S.speed}`]]
      .concat(sky ? [['frame', S.aberr ? 'Ship frame' : 'Galactic frame']] : [['stview', ['Galactic', 'Ship (rest)', 'Own (light)'][ST3_FRAMES.findIndex(f => f[0] === ST3.frame)]], ['sthi', 'Highlight', STX.hi], ['sttrav', 'Travellers', STX.trav]]));
    const anyTracked = VR.xr && [...VR.xr.inputSources].some(s2 => s2.targetRayMode === 'tracked-pointer' && !s2.hand);
    const rayOn = XRP.showRay === null ? !!anyTracked : XRP.showRay;
    row(436, sky ? [['face', 'Face ahead'], ['ray', rayOn ? 'Pointer: on' : 'Pointer: off'], ['smaller', 'Panel −'], ['bigger', 'Panel +'], ['switch', 'Spacetime ⇢']]
      : [['turn', 'Turn ⟳'], ['tsmall', 'Model −'], ['tbig', 'Model +'], ['here', 'Bring here'], ['wl', `${ST3.count} lines`], ['smaller', 'Panel −'], ['bigger', 'Panel +'], ['switch', 'Sky ⇢']]);
    // information: a picked star, or how to use this
    c.font = sans(23, 400); c.fillStyle = '#9aa7b3';
    let y = 566;
    const line = (t, col) => {   // word-wrapped to the panel's width
      c.fillStyle = col || '#9aa7b3'; const words = String(t).split(' '); let cur = '';
      for (const w of words) { const nxt = cur ? cur + ' ' + w : w; if (c.measureText(nxt).width > W - 60 && cur) { c.fillText(cur, 30, y); y += 32; cur = w; } else cur = nxt; }
      if (cur) { c.fillText(cur, 30, y); y += 34; } };
    if (sky && XRP.pick) {
      const pk = XRP.pick, B = basis(st), ob = observe(pk.p, st, B, S.aberr);
      c.font = sans(28, 600); line(`${pk.proc ? pk.name : dispName(pk)}${pk.d > 0 ? ` · ${lyF(pk.d)} from Earth` : ''}`, '#e8edf2'); c.font = sans(23, 400);
      if (ob) { line(`image shows its clock at ${imgDate(st.t - ob.R)}`); line(`relay light age ${yrs(ob.R, { dp: 0 })}${st.beta > 1e-9 ? ` · looks ${lyF(ob.ageShip)} away · Doppler ${rate(ob.D)}` : ''}`);
        line(`appears ${angF(ob.thp)} from dead ahead${st.beta > 1e-9 ? ` (true ${angF(ob.th)})` : ''}`); }
      if (pk.note) line(pk.note.slice(0, 70));
      const can = tr ? !pk.earth && pk.key !== S.sel : pk.key !== S.loopSel, bx = W - 330;
      c.textAlign = 'center'; c.font = sans(25, 600);
      if (can) { c.fillStyle = XRP.hover === 'go' ? 'rgba(126,214,160,0.45)' : 'rgba(242,166,62,0.3)'; box(bx, 572, 140, 72, 14); c.fill(); c.fillStyle = '#e8edf2'; c.fillText(tr ? 'Go there' : 'Follow', bx + 70, 616); XRP.regions.push({ id: 'go', x0: bx, y0: 572, x1: bx + 140, y1: 644 }); }
      c.fillStyle = XRP.hover === 'clear' ? 'rgba(126,214,160,0.45)' : 'rgba(255,255,255,0.08)'; box(bx + 150, 572, 140, 72, 14); c.fill(); c.fillStyle = '#e8edf2'; c.fillText('Clear', bx + 220, 616); XRP.regions.push({ id: 'clear', x0: bx + 150, y0: 572, x1: bx + 290, y1: 644 });
      c.textAlign = 'left';
    } else if (sky) {
      line('Touch a button with a fingertip, or look at it and pinch: it lights up, and acts when you let go. Pinches just off a button snap to it.');
      line('Pinch on a star or a patch of the galaxy to see what you are seeing of it, and fly there. Drag the title bar to move this panel.');
      line(st.arrived ? (tr && S.rt ? 'Back home and at rest: every frame agrees again.' : 'Arrived and at rest: the ship frame is the galactic frame.') : S.aberr ? 'The ship frame: the sky crowds ahead, blue ahead and red behind.' : 'The galactic frame: true directions and colours, as a station at rest here sees.');
      c.fillStyle = '#6f7c88'; c.fillText(`${grp(PROC.N + LIGHTS.n + SKY.lodN)} sources on the GPU`, 30, y + 6);
    } else {
      line('Space across, time up, light at 45°: the cyan cone is everything you can see now (your past light cone).');
      line('Dots: the events you are seeing. Solid: already seen. Dashed: not yet seen. Grid: this frame\'s "now".' + (STX.hi ? ' Bold: home (cyan), destination (violet), Galactic centre (cream).' : ''));
      line(ST3.frame === 'acc' ? 'Own frame: your timeline is straight up; violet history was received while moving.' : ST3.frame === 'ship' ? 'Ship frame: everything else\'s worldlines tilt; the "now" plane tilts with them.' : 'Galactic frame: stars stand still (vertical); your ride hugs the light cone.');
      line('Walk round the model. Pinch the orange ring and move your hand to turn it; pinch the model or its plate to move it.');
    }
    if (XRP.diag && (xr || XRP.test)) { const g = XRP.diag; c.font = sans(19, 400); c.fillStyle = '#6f7c88';
      c.fillText(`Last ${g.how}: ${g.where}${g.off > 0.05 ? `, ${num(g.off, 2)}° away` : ''}${g.cm !== null && g.how === 'pinch' ? ` · ray starts ${g.cm} cm from your head` : ''}`, 30, H - 20); }
    XRP.tex.needsUpdate = true;
  }
  // ---- input on the panel. visionOS gives a page no gaze before a pinch: the pinch's ray starts between the eyes, aimed where
  // you looked when the pinch began, and then follows the hand. So a press picks its button from where it starts (snapping to
  // the nearest button if it lands just off one), and hand drift while holding does not change it; only moving well into
  // another button does. Near misses of the panel count as the panel, never the sky. A fingertip can also touch the panel.
  const PANEL_W = 0.96, PANEL_H = 0.96 * XRP.H / XRP.W, PANEL_M = 90;   // PANEL_M: canvas px round the panel that still count as the panel
  function panelPlaneAt(ray) {   // a world-space Ray against the panel's plane: canvas pixels (may lie off the panel), or null
    if (!XRP.root || !XRP.root.parent || !XRP.root.visible) return null;
    const T3 = VR.T3; XRP.root.updateMatrixWorld(true); const m = XRP.mesh.matrixWorld;
    const pl = new T3.Plane().setFromNormalAndCoplanarPoint(new T3.Vector3(0, 0, 1).transformDirection(m), new T3.Vector3().setFromMatrixPosition(m)), p = ray.intersectPlane(pl, new T3.Vector3());
    if (!p) return null;
    const loc = XRP.mesh.worldToLocal(p.clone());
    return { x: (loc.x / PANEL_W + 0.5) * XRP.W, y: (0.5 - loc.y / PANEL_H) * XRP.H, d: p.distanceTo(ray.origin), point: p };
  }
  function panelAt(ray) { const h = panelPlaneAt(ray); return h && h.x >= 0 && h.x <= XRP.W && h.y >= 0 && h.y <= XRP.H ? h : null; }
  const nearPanel = (h, m) => h && h.x > -m && h.x < XRP.W + m && h.y > -m && h.y < XRP.H + m;
  const panelWorld = (x, y) => XRP.mesh.localToWorld(new VR.T3.Vector3((x / XRP.W - 0.5) * PANEL_W, (0.5 - y / XRP.H) * PANEL_H, 0));
  const clampV = (v, a, b) => Math.max(a, Math.min(b, v));
  function setTauFromBar(x) { const sl = XRP.regions.find(r => r.id === 'slider'); stopPlay(); S.tau = Math.max(0, Math.min(1, (x - sl.sx0) / (sl.sx1 - sl.sx0))) * tauMax(); }
  const regionAt = (pt) => XRP.regions.find(r => pt.x >= r.x0 && pt.x <= r.x1 && pt.y >= r.y0 && pt.y <= r.y1) || null;
  const isBtn = (r) => r.id !== 'slider' && r.id !== 'move';
  const rectDist = (r, pt) => Math.hypot(Math.max(r.x0 - pt.x, 0, pt.x - r.x1), Math.max(r.y0 - pt.y, 0, pt.y - r.y1));
  function regionNear(pt, snap) {   // the control a press at pt means: the one it is on, else the nearest button within snap px
    const on = regionAt(pt); if (on) return on;
    let best = null, bd = snap; for (const r of XRP.regions) { if (!isBtn(r)) continue; const d = rectDist(r, pt); if (d < bd) { bd = d; best = r; } }
    return best;
  }
  function panelFollow(h) {   // while held: the target changes only well inside another button; pulled far off the panel, it is dropped
    let id = XRP.hover;
    if (!nearPanel(h, 160)) id = null;
    else { const r = XRP.regions.find(r2 => isBtn(r2) && h.x >= r2.x0 + 12 && h.x <= r2.x1 - 12 && h.y >= r2.y0 + 12 && h.y <= r2.y1 - 12); if (r) id = r.id; }
    if (id !== XRP.hover) { XRP.hover = id; drawPanel(); }
  }
  function noteDiag(how, where, offDeg, ray) {   // "last pinch" line on the panel, to see on a headset where pinches land
    const cm = ray ? Math.round(ray.origin.distanceTo(headPos()) * 100) : null;
    XRP.diag = { how, where, off: offDeg || 0, cm };
  }
  const offAngle = (ray, x, y) => { const p = panelWorld(x, y); return ray.direction.angleTo(p.sub(ray.origin)) / D2R; };
  function activate(id) {   // a panel button, pressed and released on it
    if (id === 'start') { stopPlay(); S.tau = 0; }
    else if (id === 'play') togglePlay();
    else if (id === 'forever') setForever(!S.forever);
    else if (id === 'speed') { S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length]; if (S.playing) rebasePlay(); }
    else if (id === 'frame') { S.aberr = !S.aberr; setSeg('aberr', 'x', S.aberr ? 'on' : 'off'); setSeg('vrframe', 'x', S.aberr ? 'on' : 'off'); SKY.scan = null; }
    else if (id === 'stview') { const i = ST3_FRAMES.findIndex(f => f[0] === ST3.frame); ST3.frame = ST3_FRAMES[(i + 1) % ST3_FRAMES.length][0]; ST3.sig = ''; syncVRBar(); }
    else if (id === 'face') faceAhead();
    else if (id === 'sthi') setSTOpt('hi', !STX.hi);
    else if (id === 'sttrav') setSTOpt('trav', !STX.trav);
    else if (id === 'ray') { const anyTracked = VR.xr && [...VR.xr.inputSources].some(s2 => s2.targetRayMode === 'tracked-pointer' && !s2.hand); XRP.showRay = !(XRP.showRay === null ? !!anyTracked : XRP.showRay); }
    else if (id === 'smaller' || id === 'bigger') { XRP.scale = Math.max(0.4, Math.min(1.5, XRP.scale * (id === 'bigger' ? 1.2 : 1 / 1.2))); savePanel(); }
    else if (id === 'switch') setVRMode(VR.mode === 'sky' ? 'st' : 'sky');
    else if (id === 'turn') ST3.turn += Math.PI / 4;
    else if (id === 'tsmall' || id === 'tbig') { ST3.size = Math.max(0.3, Math.min(3, ST3.size * (id === 'tbig' ? 1.25 : 0.8))); ST3.sig = ''; }
    else if (id === 'here') ST3.placed = false;
    else if (id === 'wl') { ST3.count = ST3.count === 30 ? 150 : ST3.count === 150 ? 600 : 30; ST3.sig = ''; }
    else if (id === 'go') { let pk = XRP.pick; stopPlay(); if (pk.proc && !pk.pinned) pk = pinProc(pk.idx); if (S.mode === 'transit') { S.sel = pk.key; S.tau = null; } else S.loopSel = pk.key; XRP.pick = null; render(); SKY.scan = null; }
    else if (id === 'clear') XRP.pick = null;
    else if (id === 'exit') { if (VR.renderer.xr.isPresenting && VR.xr) VR.xr.end().catch(() => {}); else { XRP.test = false; const b = document.getElementById('xrptest'); if (b) b.checked = false; } }
  }
  // the cursor: where a pinch (or trigger) is pointing while it is held; on the panel and model, and on the sky
  function cursorSprite(col) {
    const T3 = VR.T3, cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
    c.strokeStyle = col; c.lineWidth = 9; c.beginPath(); c.arc(32, 32, 22, 0, 2 * Math.PI); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(32, 32, 8, 0, 2 * Math.PI); c.fill();
    const sp = new T3.Sprite(new T3.SpriteMaterial({ map: new T3.CanvasTexture(cv), depthTest: false, depthWrite: false, transparent: true })); sp.renderOrder = 40; sp.visible = false; return sp;
  }
  function showCursor(point) {   // about 1.7 degrees across at any distance
    const c = XRP.cursor, eye = VR.renderer.xr.isPresenting ? headPos() : VR.camera.getWorldPosition(new VR.T3.Vector3()), s2 = 0.03 * Math.max(0.2, eye.distanceTo(point));
    if (c.parent !== VR.scene) VR.scene.add(c); c.position.copy(point); c.scale.set(s2, s2, 1); c.visible = true;
  }
  function skyCursorAt(ray) {
    const c = XRP.skyCursor, d = ray.direction.clone().applyQuaternion(SKY.root.quaternion.clone().invert());
    if (c.parent !== SKY.root) SKY.root.add(c); c.position.copy(d.multiplyScalar(430)); c.scale.set(16, 16, 1); c.visible = VR.mode === 'sky';
  }
  function modelAt(ray) {   // the spacetime model, with slack: the ring (and just outside it) turns it; the plate or the model itself moves it. Nearest hit wins.
    if (!ST3.ring || !ST3.root.visible) return null;
    const c = ST3.root.position, pr = 0.7 * ST3.size, o = ray.origin, dv = ray.direction, hits = [];
    if (dv.y < -1e-4) { const t = (c.y - o.y) / dv.y; if (t > 0) { const p = o.clone().addScaledVector(dv, t), rho = Math.hypot(p.x - c.x, p.z - c.z);
      if (rho <= 0.97 * pr) hits.push({ kind: 'move', point: p, d: t }); else if (rho <= 1.35 * pr) hits.push({ kind: 'rotate', point: p, d: t }); } }
    const R = 0.62 * ST3.size, Hm = ST3.height || 0.6 * ST3.size, ox = o.x - c.x, oz = o.z - c.z, a = dv.x * dv.x + dv.z * dv.z, b = 2 * (ox * dv.x + oz * dv.z), q = ox * ox + oz * oz - R * R, disc = b * b - 4 * a * q;
    if (a > 1e-9 && disc >= 0) for (const t of [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)]) {   // the model's body: a cylinder over the plate
      if (t <= 0) continue; const p = o.clone().addScaledVector(dv, t); if (p.y >= c.y && p.y <= c.y + Hm) { hits.push({ kind: 'move', point: p, d: t }); break; } }
    return hits.sort((u, v) => u.d - v.d)[0] || null;
  }
  function pressAt(ray, who) {
    XRP.lastRay = ray;
    const how = who && who.src ? (who.src.targetRayMode === 'transient-pointer' ? 'pinch' : 'trigger') : 'click', late = who && who.late ? ' (aim read a frame late)' : '';
    const h = panelPlaneAt(ray);
    if (nearPanel(h, PANEL_M)) {   // on or near the panel: the panel wins over the sky
      const rg = regionNear(h, PANEL_M), on = regionAt(h) === rg;
      XRP.drag = Object.assign({ kind: 'panel', target: rg && isBtn(rg) ? rg.id : null }, who);
      if (rg && rg.id === 'slider') { XRP.drag.slider = true; setTauFromBar(h.x); }
      else if (rg && rg.id === 'move') XRP.drag.move = { dist: h.d };
      XRP.hover = XRP.drag.target; showCursor(h.point);
      noteDiag(how, (rg ? (on ? `on “${rg.id}”` : `snapped to “${rg.id}”`) : 'on the panel, between buttons') + late, rg && !on ? offAngle(ray, clampV(h.x, rg.x0, rg.x1), clampV(h.y, rg.y0, rg.y1)) : 0, ray);
      drawPanel(); return true;
    }
    const off = h && XRP.root && XRP.root.visible ? offAngle(ray, clampV(h.x, 0, XRP.W), clampV(h.y, 0, XRP.H)) : 0;
    if (VR.mode === 'st') {
      const mh = modelAt(ray); if (!mh) { noteDiag(how, 'nothing (missed the panel and the model)' + late, off, ray); drawPanel(); return false; }
      const c = ST3.root.position;
      XRP.drag = Object.assign({ kind: 'model', mode: mh.kind, dist: mh.d, off: c.clone().sub(mh.point), a0: Math.atan2(mh.point.x - c.x, mh.point.z - c.z), turn0: ST3.turn }, who);
      showCursor(mh.point); noteDiag(how, (mh.kind === 'rotate' ? 'the ring (turn)' : 'the model (move)') + late, 0, ray); drawPanel(); return true;
    }
    XRP.drag = Object.assign({ kind: 'sky' }, who); skyCursorAt(ray); noteDiag(how, 'the sky, off the panel' + late, off, ray); drawPanel(); return true;
  }
  function dragAt(ray) {
    const d = XRP.drag; if (!d) return; XRP.lastRay = ray;
    if (d.kind === 'panel') {
      if (d.move) { const p = ray.origin.clone().addScaledVector(ray.direction, d.move.dist); XRP.root.position.copy(p); XRP.root.lookAt(headPos()); showCursor(p); return; }
      const h = panelPlaneAt(ray); if (h) showCursor(h.point); else XRP.cursor.visible = false;
      if (d.slider) { if (h) setTauFromBar(h.x); return; }
      panelFollow(h); return;
    }
    if (d.kind === 'model') {
      const c = ST3.root.position;
      if (d.mode === 'move') { const p = ray.origin.clone().addScaledVector(ray.direction, d.dist); c.copy(p.clone().add(d.off)); showCursor(p); }
      else if (Math.abs(ray.direction.y) > 1e-4) {   // the ring: follow the pointer round the model's vertical axis
        const t = (c.y - ray.origin.y) / ray.direction.y; if (t > 0) { const p = ray.origin.clone().addScaledVector(ray.direction, t); ST3.turn = d.turn0 + Math.atan2(p.x - c.x, p.z - c.z) - d.a0; showCursor(p); } }
      return;
    }
    if (d.kind === 'sky') skyCursorAt(ray);
  }
  function releaseAt(ray) {   // the cursor stays a moment, so you can see where it landed
    const d = XRP.drag, target = XRP.hover; XRP.drag = null; XRP.hover = null; XRP.cursorHide = performance.now() + 900;
    if (!d) return;
    ray = ray || XRP.lastRay;
    if (d.kind === 'panel' && !d.slider && !d.move && !d.moveTip && target) activate(target);
    else if (d.kind === 'sky' && ray) skyPick(ray);
    drawPanel();
  }
  // direct touch: an index fingertip presses the panel (needs hand tracking). A fingertip within 8 cm lights the button it would press.
  const POKE = new Map();
  function pokeStep(frame, ref, srcs) {
    if (!frame.getJointPose || !XRP.root || !XRP.root.parent || !XRP.root.visible) return;
    const T3 = VR.T3, sc = XRP.root.scale.x; let hov = null;
    for (const src of srcs) {
      if (!src.hand) continue;
      const P = POKE.get(src.handedness) || { down: false, z: 1 }; POKE.set(src.handedness, P);
      const jt = src.hand.get('index-finger-tip'), jp = jt && frame.getJointPose(jt, ref);
      if (!jp) { if (P.down) pokeUp(P); P.z = 1; continue; }
      const w = new T3.Vector3(jp.transform.position.x, jp.transform.position.y, jp.transform.position.z); XRP.root.updateMatrixWorld(true);
      const loc = XRP.mesh.worldToLocal(w.clone()), pt = { x: (loc.x / PANEL_W + 0.5) * XRP.W, y: (0.5 - loc.y / PANEL_H) * XRP.H }, z = loc.z * sc - (jp.radius || 0.008);   // metres from skin to panel, + in front
      const over = nearPanel(pt, 30), onPlane = panelWorld(pt.x, pt.y);
      if (P.down) {
        if (!over || z > 0.025 || z < -0.08) pokeUp(P);
        else { showCursor(onPlane); if (P.move) { XRP.root.position.copy(P.root0).add(w.clone().sub(P.tip0)); XRP.root.lookAt(headPos()); } else if (P.slider) setTauFromBar(pt.x); else panelFollow(pt); }
      } else if (over && z < 0.004 && P.z >= 0.004 && z > -0.04 && !XRP.drag) {   // touched, from the front
        const rg = regionNear(pt, 40); P.down = true; P.slider = !!(rg && rg.id === 'slider'); P.move = !!(rg && rg.id === 'move');
        if (P.move) { P.tip0 = w.clone(); P.root0 = XRP.root.position.clone(); }
        XRP.drag = { kind: 'panel', poke: src.handedness, slider: P.slider, moveTip: P.move, target: rg && isBtn(rg) ? rg.id : null };
        if (P.slider) setTauFromBar(pt.x);
        XRP.hover = XRP.drag.target; showCursor(onPlane); noteDiag('touch', rg ? `on “${rg.id}”` : 'on the panel, between buttons', 0, null); drawPanel();
      } else if (over && z < 0.08 && z > -0.02 && !XRP.drag) hov = { pt, onPlane };
      P.z = z;
    }
    if (!XRP.drag) {
      const rg = hov && regionNear(hov.pt, 40), id = rg && isBtn(rg) ? rg.id : null;
      if (hov) { showCursor(hov.onPlane); XRP.cursorHide = performance.now() + 120; }
      if (id !== XRP.hover) { XRP.hover = id; drawPanel(); }
    }
  }
  function pokeUp(P) { P.down = false; if (XRP.drag && XRP.drag.poke) releaseAt(null); }
  // pick what is seen nearest a ray on the sky, within 2 deg: landmarks, and any catalogue star or galaxy point bright enough to see
  function skyPick(ray) {
    const st = seat(S.tau), B = basis(st), dv = ray.direction.clone().applyQuaternion(SKY.root.quaternion.clone().invert());
    const f = -dv.z, r = dv.x, u = dv.y, phi = S.aberr ? st.phi : 0, EP = Math.exp(phi), EM = Math.exp(-phi), k = SKY.k || 1, X = st.X;
    let best = null, bestA = 2 * D2R;
    const consider = (x, y, z, Lc, c, make) => {
      const qx = x - X[0], qy = y - X[1], qz = z - X[2], R2 = qx * qx + qy * qy + qz * qz, R = Math.sqrt(R2); if (R < 0.01) return;
      const a = (qx * B.f[0] + qy * B.f[1] + qz * B.f[2]) / R, br = (qx * B.r[0] + qy * B.r[1] + qz * B.r[2]) / R, bu = (qx * B.u[0] + qy * B.u[1] + qz * B.u[2]) / R, sn = Math.hypot(br, bu);
      let fp = a, rp = br, up = bu;
      if (phi > 0 && sn > 0) { const t2 = a > -0.5 ? sn / (1 + a) : (1 - a) / sn, tp = EM * t2, den = 1 + tp * tp, k2 = 2 * tp / den / sn; fp = (1 - tp * tp) / den; rp = br * k2; up = bu * k2; }
      const ang = Math.acos(Math.max(-1, Math.min(1, fp * f + rp * r + up * u))); if (ang >= bestA) return;
      if (Lc !== null) { const D = 0.5 * (EP * (1 + a) + EM * (1 - a)), F = Lc / (R2 + 0.25 * c * c) * D * D * k; if (F < 0.01) return; }
      bestA = ang; best = make();
    };
    OBJ.forEach(o => { if (o.land && !o.wp) consider(o.p[0], o.p[1], o.p[2], null, 0, () => o); });
    PINNED.forEach(o => consider(o.p[0], o.p[1], o.p[2], null, 0, () => o));
    const G2 = 1063.78;   // 32.6156^2
    STARS.forEach(o => consider(o.p[0], o.p[1], o.p[2], GAIN * Math.pow(10, -0.4 * o.Mabs) * G2, 0, () => o));
    if (S.bg && SKY.Lc) { const G = PROC; for (let j = 0; j < G.N; j++) consider(G.X[j], G.Y[j], G.Z[j], SKY.Lc[j], G.S[j], () => { const o = procObj(j); o.idx = j; return o; }); }
    XRP.pick = best;
  }
  function faceAhead() {   // turn the sky so that dead ahead lies in front of the user
    if (!VR.renderer.xr.isPresenting) { VR.yaw = 0; VR.pitch = 0; return; }
    const f = headFwd(); SKY.root.rotation.y = Math.atan2(-f.x, -f.z);
  }
  function rayFromPose(pose) { const T3 = VR.T3, m = new T3.Matrix4().fromArray(pose.transform.matrix); return new T3.Ray(new T3.Vector3().setFromMatrixPosition(m), new T3.Vector3(0, 0, -1).transformDirection(m)); }
  const poseRay = (e) => { const ref = VR.renderer.xr.getReferenceSpace(), pose = ref && e.frame && e.frame.getPose(e.inputSource.targetRaySpace, ref); return pose ? rayFromPose(pose) : null; };
  function xrSelectStart(e) {   // if the pinch's aim is not ready in its own event, read it on the next frame
    const ray = poseRay(e); if (ray) pressAt(ray, { src: e.inputSource }); else XRP.pending = { src: e.inputSource, released: false };
  }
  function xrSelectEnd(e) {
    if (XRP.pending && XRP.pending.src === e.inputSource) { XRP.pending.released = true; return; }
    if (XRP.drag && XRP.drag.src === e.inputSource) releaseAt(poseRay(e));
  }
  function xrInputs(frame, ref) {   // per XR frame: a late pinch, a held pinch or trigger, fingertips, and pointer rays if wanted
    const srcs = VR.xr ? [...VR.xr.inputSources] : [];
    if (XRP.pending) { const pd = XRP.pending, pose = frame.getPose(pd.src.targetRaySpace, ref);
      if (pose) { XRP.pending = null; const ray = rayFromPose(pose); pressAt(ray, { src: pd.src, late: true }); if (pd.released) releaseAt(ray); } else if (pd.released) XRP.pending = null; }
    if (XRP.drag && XRP.drag.src) { const pose = frame.getPose(XRP.drag.src.targetRaySpace, ref); if (pose) dragAt(rayFromPose(pose)); }
    pokeStep(frame, ref, srcs);
    const rs = srcs.filter(s2 => !s2.hand || XRP.showRay === true);
    XRP.rays.forEach((line, i) => {
      const src = rs[i]; line.visible = false; if (!src || !rayEffective(src)) return;
      const pose = frame.getPose(src.targetRaySpace, ref); if (!pose) return;
      if (line.parent !== VR.scene) VR.scene.add(line);
      const m = new VR.T3.Matrix4().fromArray(pose.transform.matrix); line.position.setFromMatrixPosition(m); line.quaternion.setFromRotationMatrix(m);
      const hit = panelAt(rayFromPose(pose)); line.scale.set(1, 1, hit ? hit.d : 3); line.visible = true;
    });
  }

  // ---- the spacetime diagram as a 3D model: the same events and frames as the page's 2+1D panel, as lines in space
  const ST3 = { root: null, frame: 'gal', count: 150, size: 0.8, turn: 0, baseYaw: 0, sig: '', last: 0, meshes: [], labels: new Map(), placed: false, cam: { az: 0.7, el: 0.45, dist: 1.5 } };
  const ST3_FRAMES = [['gal', 'galactic frame'], ['ship', 'ship\'s momentary rest frame'], ['acc', 'ship\'s own (light-cone) frame']];
  function clip3(a, b, X, t0, t1) {   // Liang-Barsky: clip a chart segment to |x|, |y| <= X and t0 <= t <= t1
    let u0 = 0, u1 = 1; const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    for (const [p, q] of [[-d[0], a[0] + X], [d[0], X - a[0]], [-d[1], a[1] + X], [d[1], X - a[1]], [-d[2], a[2] - t0], [d[2], t1 - a[2]]]) {
      if (p === 0) { if (q < 0) return null; continue; } const r = q / p; if (p < 0) { if (r > u1) return null; if (r > u0) u0 = r; } else { if (r < u0) return null; if (r < u1) u1 = r; } }
    return [[a[0] + u0 * d[0], a[1] + u0 * d[1], a[2] + u0 * d[2]], [a[0] + u1 * d[0], a[1] + u1 * d[1], a[2] + u1 * d[2]]];
  }
  function st3Build() {
    const T3 = VR.T3, st = seat(S.tau), T = S.mode === 'transit', objs = stObjects(ST3.count), now = S.tau;
    const segs = { solid: [], dash: [], bent: [], cone: [], fcone: [], grid: [], ship: [], shipDash: [] }, trav = [], dots = [], labs = [];
    let L, tw0, tw1, apex;
    const starCol = (o) => { const ci = lutIdx(o.T || 5800); return [LUT[ci], LUT[ci + 1], LUT[ci + 2]]; };
    const big = (o) => o.land || o.key === S.sel || o.key === S.loopSel || o.pinned;
    const HI = stHiMap(), hiL = [], hiOf = (r) => { const col = HI.get(r.o.key); if (!col) return null; const h = { col, solid: [], dash: [] }; hiL.push(h); return h; };
    if (ST3.frame === 'acc') {
      const qNow = shipAt(now), M = mcifOf(qNow), rel = (op) => [op.x, op.y, op.td - now];
      const recs = objs.map(o => { const A = M(0, o.p), A1 = M(1, o.p), Bv = [A1[0] - A[0], A1[1] - A[1], A1[2] - A[2]]; return { o, A, Bv, Sp: rel(ownPoint(o.p, now, qNow)) }; });
      const ds = recs.map(r => { const tn = -r.A[2] / r.Bv[2]; return Math.hypot(r.A[0] + tn * r.Bv[0], r.A[1] + tn * r.Bv[1]); }).sort((a, b) => a - b);
      L = Math.max(ds[Math.floor(ds.length * 0.85)] || 1, 1e-3) * 1.15; tw0 = -L; tw1 = 0.5 * L; apex = [0, 0, 0];
      const wa = now - 1.1 * L, ws = [], push = (a, b, n) => { for (let k = 0; k <= n; k++) ws.push(a + (b - a) * k / n); }, Tt = T ? curTrip().tau : Infinity;
      if (T) { if (wa < 0) push(wa, Math.min(0, now), 1); if (now > 0 && wa < Tt) push(Math.max(0, wa), Math.min(Tt, now), 100); if (now > Tt) push(Math.max(Tt, wa), now, 1); }
      else { const lt = loopP().lapTau, w0 = Math.max(wa, now - 2 * lt); push(w0, now, Math.max(8, Math.min(240, Math.round(120 * (now - w0) / lt)))); }
      ws.sort((a, b) => a - b); if (ws[ws.length - 1] !== now) ws.push(now);
      const Qs = ws.map(x => shipAt(x)), inRide = (k) => { const m2 = (ws[k - 1] + ws[k]) / 2; return !T || (m2 > 0 && m2 < Tt); };
      for (const r of recs) {
        const h = hiOf(r); let prev = null; for (let k = 0; k < ws.length; k++) { const q = k === ws.length - 1 ? r.Sp : rel(ownPoint(r.o.p, ws[k], Qs[k])); if (prev) { (inRide(k) ? segs.bent : segs.solid).push([prev, q]); if (h) h.solid.push([prev, q]); } prev = q; }
        const atT = (tp) => { const t = (tp - r.A[2]) / r.Bv[2]; return [r.A[0] + t * r.Bv[0], r.A[1] + t * r.Bv[1], tp]; };
        if (r.Sp[2] < tw1) { segs.dash.push([r.Sp[2] > tw0 ? r.Sp : atT(tw0), atT(tw1)]); if (h) h.dash.push([r.Sp[2] > tw0 ? r.Sp : atT(tw0), atT(tw1)]); }
        dots.push({ p: r.Sp, c: starCol(r.o), big: big(r.o) });
      }
      segs.ship.push([[0, 0, tw0], [0, 0, 0]]); segs.shipDash.push([[0, 0, 0], [0, 0, tw1]]);
      for (const tr0 of travList()) { const k = trav0(tr0), pts = []; let prev = null;
        for (let j = 0; j < ws.length; j++) { const e = travOwn(k, ws[j], Qs[j]); if (e.te < 0) { prev = null; continue; } const q = rel(e); if (prev) pts.push([prev, q]); prev = q; }
        const se = travOwn(k, now, qNow), t1 = Math.max(0, se.te), q1 = travPos(k, t1), far = t1 + 4 * L / Math.max(k.beta, 0.05), q2 = travPos(k, far);
        pts.push([M(t1, [q1[0], q1[1], 0]), M(far, [q2[0], q2[1], 0])]); trav.push({ col: k.col, pts }); dots.push({ p: rel(se), c: hexRGB(k.col), big: true }); }
      for (const [key, txt] of [['earth', 'home'], [T ? S.sel : loopP().centreKey, T ? dispName(byKey.get(S.sel)) : 'orbit centre'], ['gc', 'Galactic centre']]) { const r = recs.find(q => q.o.key === key); if (r) labs.push([r.Sp, txt]); }
    } else {
      let F = { O: [st.t, st.X[0], st.X[1], st.X[2]], w: [0, 0, 0] };
      if (ST3.frame === 'ship' && st.phi > 0) F.w = [st.v[0] * st.phi, st.v[1] * st.phi, st.v[2] * st.phi];
      const Lam = boostFn(F), Ep = Lam(st.t, st.X[0], st.X[1], st.X[2]); apex = Ep;
      const recs = objs.map(o => { const A = Lam(0, o.p[0], o.p[1], o.p[2]), A1 = Lam(1, o.p[0], o.p[1], o.p[2]), Bv = [A1[0] - A[0], A1[1] - A[1], A1[2] - A[2]];
        const tg = st.t - Math.hypot(o.p[0] - st.X[0], o.p[1] - st.X[1], o.p[2] - st.X[2]), tn = -A[2] / Bv[2]; return { o, A, Bv, Sp: Lam(tg, o.p[0], o.p[1], o.p[2]), Np: [A[0] + tn * Bv[0], A[1] + tn * Bv[1], 0] }; });
      const ds = recs.map(r => Math.hypot(r.Np[0], r.Np[1])).sort((a, b) => a - b);
      L = Math.max(ds[Math.floor(ds.length * 0.85)] || 1, Math.hypot(Ep[0], Ep[1]) * 1.1, 1e-3) * 1.15; tw0 = Math.min(-L, Ep[2] - L); tw1 = Math.max(0.5 * L, Ep[2] + 0.4 * L);
      for (const r of recs) { const atT = (tp) => { const t = (tp - r.A[2]) / r.Bv[2]; return [r.A[0] + t * r.Bv[0], r.A[1] + t * r.Bv[1], tp]; };
        const h = hiOf(r), sl = r.Sp[2] > tw0 ? [atT(tw0), r.Sp[2] < tw1 ? r.Sp : atT(tw1)] : null, dl = r.Sp[2] < tw1 ? [r.Sp[2] > tw0 ? r.Sp : atT(tw0), atT(tw1)] : null;
        if (sl) { segs.solid.push(sl); if (h) h.solid.push(sl); } if (dl) { segs.dash.push(dl); if (h) h.dash.push(dl); }
        dots.push({ p: r.Sp, c: starCol(r.o), big: big(r.o) }); }
      const done = [], plan = [];
      if (T) { const p = curTrip(), m = norm(byKey.get(S.sel).p); for (let i = 0; i <= 160; i++) { const s3 = at(p, p.tau * i / 160), q = Lam(s3.t, m[0] * s3.x, m[1] * s3.x, m[2] * s3.x); (s3.tau <= S.tau ? done : plan).push(q); } }
      else { const L2 = st.L; for (let i = 0; i <= 320; i++) { const t = Math.max(0, st.t - 2 * L2.lapT) + i / 320 * 4 * L2.lapT, al = L2.a0 + L2.omega * t; (t <= st.t ? done : plan).push(Lam(t, L2.centre[0] + L2.r * Math.cos(al), L2.centre[1] + L2.r * Math.sin(al), 0)); } }
      done.push(Ep); plan.unshift(Ep);
      for (let i = 1; i < done.length; i++) segs.ship.push([done[i - 1], done[i]]); for (let i = 1; i < plan.length; i++) segs.shipDash.push([plan[i - 1], plan[i]]);
      for (const tr0 of travList()) { const k = trav0(tr0), se = travSeen(k, st), far = 4 * L / Math.max(k.beta, 0.05), q = travPos(k, far);
        trav.push({ col: k.col, pts: [[Lam(0, k.L0[0], k.L0[1], 0), Lam(far, q[0], q[1], 0)]] }); dots.push({ p: Lam(se.ev[0], se.ev[1], se.ev[2], 0), c: hexRGB(k.col), big: true }); }
      for (const [key, txt] of [['earth', 'home'], [T ? S.sel : loopP().centreKey, T ? dispName(byKey.get(S.sel)) : 'orbit centre'], ['gc', 'Galactic centre']]) { const r = recs.find(q => q.o.key === key); if (r) labs.push([r.Sp, txt]); }
    }
    // light cones at your event, and this frame's "now" grid
    const down = Math.min(apex[2] - tw0, 1.5 * L), up = Math.min(tw1 - apex[2], 1.5 * L);
    for (let k = 0; k < 16; k++) { const a = k / 16 * 2 * Math.PI; segs.cone.push([apex, [apex[0] + down * Math.cos(a), apex[1] + down * Math.sin(a), apex[2] - down]]); }
    for (const f of [0.33, 0.66, 1]) for (let k = 0; k < 72; k++) { const a = k / 72 * 2 * Math.PI, b = (k + 1) / 72 * 2 * Math.PI, rr = down * f;
      segs.cone.push([[apex[0] + rr * Math.cos(a), apex[1] + rr * Math.sin(a), apex[2] - rr], [apex[0] + rr * Math.cos(b), apex[1] + rr * Math.sin(b), apex[2] - rr]]); }
    for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * Math.PI; segs.fcone.push([apex, [apex[0] + up * Math.cos(a), apex[1] + up * Math.sin(a), apex[2] + up]]); }
    const stp = niceStep(2 * L, 8); for (let v = -Math.floor(L / stp) * stp; v <= L; v += stp) { segs.grid.push([[v, -L, 0], [v, L, 0]]); segs.grid.push([[-L, v, 0], [L, v, 0]]); }
    labs.push([apex, 'you']);
    // into the model: chart (x, y, t) -> (x s, (t - tw0) s, -y s), clipped to the window
    const s = ST3.size / (2 * L), X = 1.15 * L, P = (q) => [q[0] * s, (q[2] - tw0) * s, -q[1] * s];
    const toArr = (list) => { const out = []; for (const [a, b] of list) { const c2 = clip3(a, b, X, tw0, tw1); if (c2) { out.push(...P(c2[0]), ...P(c2[1])); } } return new Float32Array(out); };
    st3Clear();
    const add = (list, col, op, dashed) => { const arr = toArr(list); if (!arr.length) return; const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(arr, 3));
      const mat = dashed ? new T3.LineDashedMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, dashSize: 0.006 * ST3.size / 0.8, gapSize: 0.006 * ST3.size / 0.8 }) : new T3.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false });
      const m = new T3.LineSegments(g, mat); if (dashed) m.computeLineDistances(); m.frustumCulled = false; ST3.root.add(m); ST3.meshes.push(m); };
    add(segs.grid, 0x96aabe, 0.16); add(segs.solid, 0xa0bed7, 0.5); add(segs.bent, 0xc496ec, 0.5); add(segs.dash, 0xa0bed7, 0.22, true);
    add(segs.cone, 0x5cc0e0, 0.45); add(segs.fcone, 0xf2a63e, 0.4, true); add(segs.ship, 0xf2a63e, 1); add(segs.shipDash, 0xf2a63e, 0.7, true);
    for (const t of trav) add(t.pts, new T3.Color(t.col).getHex(), 0.9);
    const tube = (list, col, op, dashed) => {   // highlighted worldlines as thin tubes (WebGL lines are always 1 px wide)
      const arr = toArr(list), rad = 0.0022 * ST3.size / 0.8, dl = 0.012 * ST3.size / 0.8, out = [], n = 6;
      const prism = (a, b) => { const d = new T3.Vector3().subVectors(b, a); if (d.lengthSq() === 0) return; d.normalize();
        const u = new T3.Vector3(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0).cross(d).normalize(), v = new T3.Vector3().crossVectors(d, u);
        const ring = (c) => { const r2 = []; for (let k = 0; k < n; k++) { const t = k / n * 2 * Math.PI; r2.push(c.clone().addScaledVector(u, rad * Math.cos(t)).addScaledVector(v, rad * Math.sin(t))); } return r2; };
        const A = ring(a), B = ring(b); for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; for (const q of [A[k], B[k], B[k2], A[k], B[k2], A[k2]]) out.push(q.x, q.y, q.z); } };
      for (let i = 0; i < arr.length; i += 6) { const a = new T3.Vector3(arr[i], arr[i + 1], arr[i + 2]), b = new T3.Vector3(arr[i + 3], arr[i + 4], arr[i + 5]);
        if (!dashed) { prism(a, b); continue; }
        const L2 = a.distanceTo(b), m = Math.max(1, Math.round(L2 / dl)); for (let j = 0; j < m; j += 2) prism(a.clone().lerp(b, j / m), a.clone().lerp(b, Math.min(1, (j + 1) / m))); }
      if (!out.length) return; const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(new Float32Array(out), 3));
      const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ color: col, transparent: op < 1, opacity: op, depthWrite: op >= 1, side: T3.DoubleSide })); m.frustumCulled = false; m.renderOrder = 2; ST3.root.add(m); ST3.meshes.push(m); };
    for (const h of hiL) { const c3 = new T3.Color(h.col).getHex(); tube(h.solid, c3, 1); tube(h.dash, c3, 0.55, true); }
    const inWin = (q) => Math.abs(q[0]) <= X && Math.abs(q[1]) <= X && q[2] >= tw0 && q[2] <= tw1;
    for (const bigOnes of [false, true]) {   // dots: small ones, then the important ones larger
      const ds2 = dots.filter(d => d.big === bigOnes && inWin(d.p)); if (!ds2.length) continue;
      const pos = new Float32Array(ds2.length * 3), col = new Float32Array(ds2.length * 3); ds2.forEach((d, i) => { pos.set(P(d.p), 3 * i); col.set(d.c, 3 * i); });
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(col, 3));
      const m = new T3.Points(g, new T3.PointsMaterial({ size: (bigOnes ? 0.016 : 0.008) * ST3.size / 0.8, vertexColors: true, sizeAttenuation: true, transparent: true, depthWrite: false }));
      m.frustumCulled = false; ST3.root.add(m); ST3.meshes.push(m); }
    { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(new Float32Array(P(apex)), 3));
      const m = new T3.Points(g, new T3.PointsMaterial({ size: 0.03 * ST3.size / 0.8, color: 0xf2a63e, sizeAttenuation: true })); ST3.root.add(m); ST3.meshes.push(m); }
    ST3.labels.forEach(sp => { sp.visible = false; });
    for (const [q, txt] of labs) { if (!inWin(q)) continue; let sp = ST3.labels.get(txt); if (!sp) { sp = labelSprite(txt, txt === 'you' ? 'rgba(245,190,110,0.95)' : 'rgba(220,228,235,0.9)'); ST3.labels.set(txt, sp); ST3.root.add(sp); }
      sp.position.set(...P(q)); const h = 0.024 * Math.max(0.6, ST3.size / 0.8); sp.scale.set(h * sp.userData.aspect, h, 1); sp.visible = true; }
    ST3.height = (tw1 - tw0) * s;
    if (!ST3.plate) {
      ST3.plate = new T3.Mesh(new T3.CircleGeometry(1, 64), new T3.MeshBasicMaterial({ color: 0x16202a, transparent: true, opacity: 0.4, side: T3.DoubleSide, depthWrite: false }));
      ST3.ring = new T3.Mesh(new T3.RingGeometry(1.0, 1.12, 96), new T3.MeshBasicMaterial({ color: 0xf2a63e, transparent: true, opacity: 0.3, side: T3.DoubleSide, depthWrite: false }));
      for (const m of [ST3.plate, ST3.ring]) { m.rotation.x = -Math.PI / 2; m.renderOrder = -1; ST3.root.add(m); }
    }
    const pr = 0.7 * ST3.size; ST3.plate.scale.set(pr, pr, 1); ST3.ring.scale.set(pr, pr, 1); ST3.plate.position.y = ST3.ring.position.y = -0.002;
  }
  const trav0 = (tr0) => trav(tr0);
  function st3Clear() { for (const m of ST3.meshes) { ST3.root.remove(m); m.geometry.dispose(); m.material.dispose(); } ST3.meshes = []; }
  function st3Update(now, xr) {
    if (xr && !ST3.placed && VR.head) { const hp = headPos(), f = headFwd(); ST3.root.position.copy(hp).addScaledVector(f, 0.85); ST3.root.position.y = hp.y - 0.95; ST3.baseYaw = Math.atan2(-f.x, -f.z); ST3.placed = true; }
    if (!xr && (!XRP.test || !ST3.placed)) { ST3.root.position.set(0, 0, 0); ST3.baseYaw = 0; ST3.placed = XRP.test; }   // on screen it sits at the origin; the test view can move it
    ST3.root.rotation.y = ST3.baseYaw + ST3.turn;
    if (ST3.plate) ST3.plate.visible = ST3.ring.visible = xr || XRP.test;   // the handles, for a headset (on screen, dragging turns the view instead)
    const sig = [S.tau, ST3.frame, ST3.count, ST3.size, S.sel, S.mode, S.g, S.cap, S.stops, S.rt, S.loopSel, S.loopR, STX.hi, STX.trav].join('|');
    if (sig !== ST3.sig && (!S.playing || now - ST3.last > 200)) { st3Build(); ST3.sig = sig; ST3.last = now; }
  }
  function setVRMode(mode) {
    VR.mode = mode; ST3.placed = false; ST3.sig = ''; XRP.pick = null; if (mode === 'sky') SKY.scan = null;
    syncVRBar(); if (VR.renderer) drawPanel();
  }
  function syncVRBar() {   // the page overlay's own controls, for the screen (outside a headset)
    const sky = VR.mode === 'sky';
    ['vrframe', 'vrahead', 'vrfit', 'vrzin', 'vrzout', 'vrgyro'].forEach(id => { document.getElementById(id).hidden = !sky; });
    document.getElementById('vrstctl').hidden = sky; document.getElementById('vrstframe').value = ST3.frame;
    document.getElementById('vrmode').textContent = sky ? 'Spacetime in 3D' : 'Sky 360°';
  }
  function initThree(T3) {
    const r = new T3.WebGLRenderer({ antialias: false });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.xr.enabled = true;
    vrStage.appendChild(r.domElement);
    const scene = new T3.Scene(), camera = new T3.PerspectiveCamera(VR.fov, 1, 0.1, 2000);
    camera.rotation.order = 'YXZ';
    const gl = r.getContext(), range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    SKY.maxPt = Math.max(16, Math.min(2048, range ? range[1] : 64));
    // the ambient glow of cells too close or too big to draw as points: a uniform background colour
    SKY.bgMesh = new T3.Mesh(new T3.SphereGeometry(500, 32, 16), new T3.MeshBasicMaterial({ color: 0x000000, side: T3.BackSide, depthWrite: false }));
    scene.add(SKY.bgMesh);
    SKY.root = new T3.Group(); scene.add(SKY.root); ST3.root = new T3.Group(); ST3.root.visible = false; scene.add(ST3.root);
    const v3 = () => ({ value: new T3.Vector3() });
    SKY.mat = new T3.ShaderMaterial({
      uniforms: { uSeatHi: v3(), uSeatLo: v3(), uF: v3(), uR: v3(), uU: v3(), uPhi: { value: 0 }, uK: { value: 1 }, uViewH: { value: 1000 }, uMaxPt: { value: SKY.maxPt }, uBg: { value: 1 }, uPr: { value: 1 } },
      vertexShader: SKY_VS, fragmentShader: SKY_FS, transparent: true, depthTest: false, depthWrite: false, blending: T3.AdditiveBlending });
    // the edge of the forward hemisphere (90 deg from dead ahead in the galactic frame), aberrated
    const ringPts = []; for (let i = 0; i <= 128; i++) { const a = i / 128 * 2 * Math.PI; ringPts.push(new T3.Vector3(Math.cos(a), Math.sin(a), -1)); }
    SKY.ring = new T3.Line(new T3.BufferGeometry().setFromPoints(ringPts), new T3.LineBasicMaterial({ color: 0xf2a63e, transparent: true, opacity: 0.45, depthTest: false }));
    SKY.ring.renderOrder = 4; SKY.ring.frustumCulled = false; SKY.root.add(SKY.ring);
    SKY.v2 = new T3.Vector2();
    Object.assign(VR, { renderer: r, scene, camera, T3 });
    buildSky(T3); buildPanel(T3);
    const cv = r.domElement;
    const mouseRay = (e) => { const b = cv.getBoundingClientRect(); camera.updateMatrixWorld(); XRP.rc.setFromCamera(new T3.Vector2((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1), camera); return XRP.rc.ray.clone(); };
    cv.addEventListener('pointerdown', (e) => {
      XRP.down = { x: e.clientX, y: e.clientY };
      if (XRP.test) { const ray = mouseRay(e); if (nearPanel(panelPlaneAt(ray), PANEL_M) || (VR.mode === 'st' && modelAt(ray))) { pressAt(ray, { mouse: true }); cv.setPointerCapture(e.pointerId); return; } }
      VR.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (XRP.drag && XRP.drag.mouse) { dragAt(mouseRay(e)); return; }
      const pt = VR.ptrs.get(e.pointerId); if (!pt) return;
      if (VR.ptrs.size === 2) {
        const a = [...VR.ptrs.values()], before = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        pt.x = e.clientX; pt.y = e.clientY;
        const b2 = [...VR.ptrs.values()], after = Math.hypot(b2[0].x - b2[1].x, b2[0].y - b2[1].y);
        if (before > 0 && after > 0) { if (VR.mode === 'sky') VR.fov = Math.max(VR_MINFOV, Math.min(110, VR.fov * before / after)); else ST3.cam.dist = Math.max(0.4, Math.min(6, ST3.cam.dist * before / after)); }
        return;
      }
      if (VR.mode === 'st') { ST3.cam.az -= (e.clientX - pt.x) * 0.008; ST3.cam.el = Math.max(-0.2, Math.min(1.45, ST3.cam.el + (e.clientY - pt.y) * 0.008)); }
      else if (!VR.gyro) { const k = VR.fov * D2R / Math.max(1, cv.clientHeight); VR.yaw -= (e.clientX - pt.x) * k; VR.pitch = Math.max(-1.55, Math.min(1.55, VR.pitch + (e.clientY - pt.y) * k)); }
      pt.x = e.clientX; pt.y = e.clientY;
    });
    const up = (e) => {
      const wasPanel = XRP.drag && XRP.drag.mouse; VR.ptrs.delete(e.pointerId); if (wasPanel) { releaseAt(mouseRay(e)); return; }
      if (XRP.test && VR.mode === 'sky' && XRP.down && Math.hypot(e.clientX - XRP.down.x, e.clientY - XRP.down.y) < 4) { skyPick(mouseRay(e)); drawPanel(); }   // a click on the sky picks a star
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { VR.ptrs.delete(e.pointerId); XRP.drag = null; });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (VR.mode === 'sky') VR.fov = Math.max(VR_MINFOV, Math.min(110, VR.fov * Math.exp(e.deltaY * 0.001))); else ST3.cam.dist = Math.max(0.4, Math.min(6, ST3.cam.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  }
  function resize360() {
    if (!VR.renderer) return;
    const w = vrStage.clientWidth || window.innerWidth, h = vrStage.clientHeight || window.innerHeight;
    VR.renderer.setSize(w, h); VR.camera.aspect = w / h; VR.camera.updateProjectionMatrix();
  }
  function updateVRInfo() {
    const st = seat(S.tau), T = tauMax(), tr = S.mode === 'transit';
    if (VR.mode === 'st') { vrInfo.textContent = `Spacetime in 3D · ${ST3_FRAMES.find(f => f[0] === ST3.frame)[1]} · ship time ${yrs(S.tau)} of ${yrs(T)} · speed ${betaF(st.phi)} · ${ST3.count} worldlines · drag to turn, wheel to zoom`;
      const r2 = document.getElementById('vrtau'); if (document.activeElement !== r2) r2.value = String(Math.round(1000 * S.tau / T)); document.getElementById('vrplay').textContent = S.playing ? 'Pause' : 'Play'; return; }
    vrInfo.textContent = `${st.arrived ? (tr && S.rt ? 'Back home and at rest' : `Arrived: at rest at ${dispName(byKey.get(S.sel))}, so the ship frame is the galactic frame`) : S.aberr ? 'Ship frame' : 'Galactic frame (station at rest)'} · ship time ${yrs(S.tau)} of ${yrs(T)} · speed ${betaF(st.phi)} · γ ${num(st.gamma, 3)} · field ${angF(VR.fov * D2R)}`
      + `${SKY.k < 0.95 ? ` · exposure −${num(Math.log2(1 / SKY.k), 3)} stops` : ''} · ${grp(PROC.N + LIGHTS.n + SKY.lodN)} sources on the GPU · ${VR.renderer && VR.renderer.xr.isPresenting ? 'in VR' : VR.gyro ? 'gyro look' : 'drag to look'}`;
    const r = document.getElementById('vrtau'); if (document.activeElement !== r) r.value = String(Math.round(1000 * S.tau / T));
    document.getElementById('vrplay').textContent = S.playing ? 'Pause' : 'Play';
  }
  function frame360(time, frame) {
    if (!VR.open) return;
    const now = performance.now(), r = VR.renderer, xr = r.xr.isPresenting, cam = VR.camera, T3 = VR.T3;
    advancePlay(now);   // a headset's frames drive playback (page frames stop in immersive VR)
    if (xr && frame) { const ref = r.xr.getReferenceSpace(), vp = ref && frame.getViewerPose(ref); if (vp) VR.head = vp.transform; if (ref) xrInputs(frame, ref); }
    const sky = VR.mode === 'sky';
    if (XRP.cursor && !XRP.drag && XRP.cursorHide && now > XRP.cursorHide) { XRP.cursor.visible = false; XRP.skyCursor.visible = false; XRP.cursorHide = 0; }
    SKY.root.visible = sky; ST3.root.visible = !sky;
    if (SKY.proc !== PROC) buildSky(T3);
    if (!xr) {
      if (sky) { cam.position.set(0, 0, 0); if (VR.gyro && VR.gq) cam.quaternion.copy(VR.gq); else cam.rotation.set(VR.pitch, VR.yaw * -1, 0, 'YXZ'); if (cam.fov !== VR.fov) { cam.fov = VR.fov; cam.updateProjectionMatrix(); } }
      else { const C = ST3.cam, h = (ST3.height || 0.6 * ST3.size) / 2, d = C.dist * ST3.size / 0.8; cam.position.set(d * Math.cos(C.el) * Math.sin(C.az), h + d * Math.sin(C.el), d * Math.cos(C.el) * Math.cos(C.az)); cam.lookAt(0, h, 0); if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); } }
    }
    const st = seat(S.tau), B = basis(st), U = SKY.mat.uniforms;
    let viewH, P11, labFrac;
    if (xr) { const s = r.xr.getSession(), bl = s && s.renderState.baseLayer, xc = r.xr.getCamera(cam);
      viewH = bl ? bl.framebufferHeight : 1600; P11 = xc.cameras && xc.cameras[0] && xc.cameras[0].projectionMatrix.elements[5] > 0 ? xc.cameras[0].projectionMatrix.elements[5] : 0.84; labFrac = 0.022; }
    else { r.getDrawingBufferSize(SKY.v2); viewH = SKY.v2.y; P11 = 1 / Math.tan(cam.fov * D2R / 2); labFrac = 20 * r.getPixelRatio() / viewH; }
    if (sky) {
      // a jump in ship time (slider, buttons) restarts the scan, so exposure and resolved stars follow at once
      if (SKY.lastTau !== undefined && Math.abs(S.tau - SKY.lastTau) > 0.02 * tauMax() && !S.playing) SKY.scan = null;
      SKY.lastTau = S.tau;
      const hl = (x) => { const h = Math.fround(x); return [h, x - h]; }, X0 = hl(st.X[0]), X1 = hl(st.X[1]), X2 = hl(st.X[2]);
      U.uSeatHi.value.set(X0[0], X1[0], X2[0]); U.uSeatLo.value.set(X0[1], X1[1], X2[1]);
      U.uF.value.set(B.f[0], B.f[1], B.f[2]); U.uR.value.set(B.r[0], B.r[1], B.r[2]); U.uU.value.set(B.u[0], B.u[1], B.u[2]);
      U.uPhi.value = S.aberr ? st.phi : 0; SKY.k += (SKY.kT - SKY.k) * 0.25; U.uK.value = SKY.k;
      U.uViewH.value = viewH; U.uMaxPt.value = SKY.maxPt; U.uBg.value = S.bg ? 1 : 0; U.uPr.value = xr ? Math.max(1, viewH / 1100) : r.getPixelRatio();
      scanStep(xr ? 3000 : 6000, P11 * 0.5 * viewH);   // a full pass every ~1/3 s in a headset (90 Hz), ~1/4 s on a screen
      const a = SKY.amb, k = SKY.k; SKY.bgMesh.material.color.setRGB(1 - Math.exp(-a[0] * k), 1 - Math.exp(-a[1] * k), 1 - Math.exp(-a[2] * k));
      skyLabels3D(st, B, P11, 1 / labFrac * 20);
      const t90 = S.aberr ? Math.acos(Math.min(1, st.beta)) : Math.PI / 2; SKY.ring.scale.set(430 * Math.sin(t90), 430 * Math.sin(t90), 430 * Math.cos(t90)); SKY.ring.visible = st.beta > 1e-9;
      if (XRP.pick) { const ob = observe(XRP.pick.p, st, B, S.aberr), sp = XRP.pickSprite; if (sp && ob) { sp.visible = true; sp.position.set(430 * ob.r, 430 * ob.u, -430 * ob.f); const h = 430 * 2 / P11 * labFrac * 1.15; sp.scale.set(h * sp.userData.aspect, h, 1); } }
      if (XRP.pickSprite && (!XRP.pick || XRP.pickSprite.userData.key !== XRP.pick.key)) { SKY.root.remove(XRP.pickSprite); XRP.pickSprite.material.map.dispose(); XRP.pickSprite.material.dispose(); XRP.pickSprite = null; }
      if (XRP.pick && !XRP.pickSprite) { XRP.pickSprite = labelSprite(`${XRP.pick.proc ? XRP.pick.name : dispName(XRP.pick)} (picked)`, 'rgba(126,214,160,0.95)'); XRP.pickSprite.userData.key = XRP.pick.key; SKY.root.add(XRP.pickSprite); }
    } else { SKY.bgMesh.material.color.setRGB(0, 0, 0); st3Update(now, xr); }
    placePanel();
    if (XRP.root.parent && XRP.root.visible && now - XRP.last > 250) { XRP.last = now; drawPanel(); }
    const t1 = performance.now(); r.render(VR.scene, cam); const t2 = performance.now();
    SKY.cpuMs = SKY.cpuMs === undefined ? t1 - now : SKY.cpuMs * 0.9 + (t1 - now) * 0.1; SKY.drawMs = SKY.drawMs === undefined ? t2 - t1 : SKY.drawMs * 0.9 + (t2 - t1) * 0.1;
    if (now - VR.lastInfo > 200) { VR.lastInfo = now; updateVRInfo(); }
  }
  async function open360(opts = {}) {
    if (opts.mode) setVRMode(opts.mode);
    VR.open = true; vrBox.hidden = false; document.documentElement.style.overflow = 'hidden'; vrMsg('');
    if (!opts.xr) { try { if (vrBox.requestFullscreen && !document.fullscreenElement) { await vrBox.requestFullscreen(); VR.fs = true; } } catch (e) { VR.fs = false; } }   // full window otherwise
    let T3;
    try { T3 = await loadThree(); } catch (e) { vrMsg('The 3D library (three.js) could not be loaded from cdnjs, so the 3D views are unavailable.'); return false; }
    if (!VR.open) return false;
    if (!VR.renderer) initThree(T3);
    resize360(); SKY.scan = null; ST3.sig = ''; syncVRBar(); updateVRInfo(); VR.renderer.setAnimationLoop(frame360);
    setSeg('vrframe', 'x', S.aberr ? 'on' : 'off');
    return true;
  }
  function close360() {
    VR.open = false; vrBox.hidden = true; document.documentElement.style.overflow = '';
    if (VR.renderer) VR.renderer.setAnimationLoop(null);
    if (VR.xr) VR.xr.end().catch(() => {});
    stopGyro(); vrMsg('');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (S.playing) { rebasePlay(); startPlay(false); }   // page frames take over playback again
    drawDynamic(true);
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && VR.open && VR.fs) { VR.fs = false; close360(); }
    else if (VR.open) setTimeout(resize360, 60);
  }, SIG);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && VR.open && !document.fullscreenElement) close360(); }, SIG);
  window.addEventListener('resize', () => { if (VR.open) resize360(); }, SIG);
  // phone gyro: device orientation -> camera quaternion; the heading at switch-on becomes "ahead"
  function onOrient(e) {
    if (e.alpha == null || !VR.T3) return;
    const T3 = VR.T3;
    if (VR.alpha0 === null) VR.alpha0 = e.alpha;
    const orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D2R;
    const q = new T3.Quaternion().setFromEuler(new T3.Euler((e.beta || 0) * D2R, (e.alpha - VR.alpha0) * D2R, -(e.gamma || 0) * D2R, 'YXZ'));
    q.multiply(new T3.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2));                         // look out of the back of the phone
    q.multiply(new T3.Quaternion().setFromAxisAngle(new T3.Vector3(0, 0, 1), -orient));      // screen rotation
    VR.gq = q;
  }
  function stopGyro() {
    VR.gyro = false; VR.gq = null; clearTimeout(VR.gyroTimer);
    window.removeEventListener('deviceorientation', onOrient);
    document.getElementById('vrgyro').setAttribute('aria-pressed', 'false');
  }
  const STANDALONE = 'Open this page on its own over HTTPS (any static web host, or a local server behind an HTTPS tunnel).';
  async function toggleGyro() {
    if (VR.gyro) { stopGyro(); return; }
    if (typeof DeviceOrientationEvent === 'undefined') { vrMsg('This browser gives no motion data. ' + STANDALONE); return; }
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') { vrMsg('Motion access was declined, so the view stays on drag.'); return; } }
      catch (err) { vrMsg('Motion sensors are blocked here (the claude.ai viewer does not pass them to pages). ' + STANDALONE); return; }
    }
    VR.gyro = true; VR.alpha0 = null; VR.gq = null; document.getElementById('vrgyro').setAttribute('aria-pressed', 'true');
    window.addEventListener('deviceorientation', onOrient);
    VR.gyroTimer = setTimeout(() => { if (VR.gyro && !VR.gq) { stopGyro(); vrMsg('No motion data arrived: this device has no gyro, or the viewer blocks motion sensors. ' + STANDALONE); } }, 2000);
  }
  // Enter VR straight from the page. The session is requested first, inside the click, as browsers require.
  async function startXR(mode, noteId) {
    const note = (t) => { const el = document.getElementById(noteId || 'xrnote'); if (el) el.textContent = t; if (VR.open) vrMsg(t); };
    if (!navigator.xr || !navigator.xr.requestSession) { note('This browser has no WebXR. Open the page on its own over HTTPS in a headset\'s browser (Vision Pro, Quest).'); return; }
    let sp; try { sp = navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] }); } catch (e) { note('WebXR could not start: ' + (e.message || e)); return; }
    sp.catch(() => {});
    const wasOpen = VR.open, ok = await open360({ mode, xr: true });
    let session; try { session = await sp; } catch (err) {
      if (!wasOpen) close360();   // no headset: back to the page, with the reason under the button
      note('WebXR could not start here: ' + String(err && err.message ? err.message : err).replace(/\.+$/, '') + '. Open the page on its own over HTTPS in a headset\'s browser (Vision Pro, Quest).'); return; }
    if (!ok) { session.end().catch(() => {}); return; }
    let type = 'local'; try { await session.requestReferenceSpace('local-floor'); type = 'local-floor'; } catch (e) { /* seated: the origin is the head */ }
    VR.renderer.xr.setReferenceSpaceType(type);
    try { await VR.renderer.xr.setSession(session); } catch (err) { note('WebXR could not start: ' + (err.message || err)); session.end().catch(() => {}); return; }
    VR.xr = session; XRP.visible = true; XRP.placed = false; ST3.placed = false; SKY.scan = null; SKY.root.rotation.y = 0; note('');
    session.addEventListener('selectstart', xrSelectStart); session.addEventListener('selectend', xrSelectEnd);
    session.addEventListener('squeezestart', () => { XRP.visible = !XRP.visible; });
    session.addEventListener('end', () => { VR.xr = null; VR.head = null; XRP.drag = null; XRP.placed = false; ST3.placed = false; SKY.root.rotation.y = 0; XRP.rays.forEach(l => { l.visible = false; }); });
    setTimeout(faceAhead, 300);   // once the head pose is known, put dead ahead in front of the user
  }
  document.getElementById('open360').addEventListener('click', () => open360({ mode: 'sky' }));
  document.getElementById('openxr').addEventListener('click', () => startXR('sky', 'xrnote'));
  document.getElementById('st3d').addEventListener('click', () => { ST3.frame = STX.frame === 'acc' || STX.frame === 'ship' ? STX.frame : 'gal'; open360({ mode: 'st' }); });
  document.getElementById('st3xr').addEventListener('click', () => { ST3.frame = STX.frame === 'acc' || STX.frame === 'ship' ? STX.frame : 'gal'; startXR('st', 'st3note'); });
  document.getElementById('vrexit').addEventListener('click', close360);
  document.getElementById('vrgyro').addEventListener('click', toggleGyro);
  document.getElementById('vrxr').addEventListener('click', () => startXR(VR.mode));
  document.getElementById('vrmode').addEventListener('click', () => setVRMode(VR.mode === 'sky' ? 'st' : 'sky'));
  document.getElementById('vrstframe').addEventListener('change', (e) => { ST3.frame = e.target.value; ST3.sig = ''; });
  document.getElementById('vrsthi').addEventListener('click', () => setSTOpt('hi', !STX.hi));
  document.getElementById('vrsttrav').addEventListener('click', () => setSTOpt('trav', !STX.trav));
  onSeg('vrframe', (b) => { S.aberr = b.dataset.x === 'on'; setSeg('aberr', 'x', b.dataset.x); });
  document.getElementById('vrplay').addEventListener('click', togglePlay);
  document.getElementById('vrtau').addEventListener('input', (e) => { stopPlay(); S.tau = (+e.target.value / 1000) * tauMax(); });
  document.getElementById('vrzin').addEventListener('click', () => { VR.fov = Math.max(VR_MINFOV, VR.fov / 2); });
  document.getElementById('vrzout').addEventListener('click', () => { VR.fov = Math.min(110, VR.fov * 2); });
  document.getElementById('vrfit').addEventListener('click', () => { const st = seat(S.tau); VR.yaw = 0; VR.pitch = 0; VR.alpha0 = null; VR.fov = Math.max(VR_MINFOV, Math.min(110, 2.6 * (S.aberr ? Math.acos(st.beta) : Math.PI / 2) / D2R)); });
  document.getElementById('vrahead').addEventListener('click', () => { VR.yaw = 0; VR.pitch = 0; VR.alpha0 = null; });

  document.getElementById('panels').addEventListener('change', (e) => {
    const i = e.target; if (!i.value || !(i.value in PANEL)) return;
    PANEL[i.value] = i.checked;
    try { localStorage.setItem('nav.panels', JSON.stringify(PANEL)); } catch (err) { /* storage unavailable */ }
    applyPanels(); drawCard(); drawDynamic(true);
  });
  function drawDynamic(withSky = true) { syncSeatBar(); if (VR.open) return; const t = performance.now(); LZ.frame = { drawn: 0, skipped: 0 };
    drawMap(); drawStrip(); drawReadout(); drawPlane(); drawST(); drawST1(); if (withSky) drawSky();
    LZ.last = { ms: performance.now() - t, ...LZ.frame, sky: withSky }; }
  // ---- lazy drawing: each panel's draw goes through LZ.run; off screen it is skipped and marked stale, then drawn on arrival
  const LZ_EL = { chart: '[data-panel="chart"]', card: '[data-panel="card"]', strip: '[data-panel="strip"]', readout: '[data-panel="strip"]',
    st: '[data-panel="st"]', st1: '[data-panel="st1"]', pano: '[data-panel="pano"]', look: '[data-panel="look"]', plane: '#planepanel', debug: '#dbgpanel' };
  const LZ_NAME = { chart: 'Maps', card: 'Trip preview', strip: 'Ride strip', readout: 'Strip readout and gauge', st: 'Spacetime 2+1D (classic)', st1: 'Spacetime', pano: 'Panorama', look: 'Look-around', plane: 'Knowledge plane' };
  const LZ_REDRAW = { chart: () => drawMap(), card: () => drawCard(), strip: () => drawStrip(), readout: () => drawReadout(), st: () => drawST(), st1: () => drawST1(), pano: () => drawSky(), look: () => drawSky(), plane: () => drawPlane() };
  try { LZ.on = localStorage.getItem('nav.lazy') !== '0'; } catch (e) { /* storage unavailable */ }
  if (opts.lazy === false) LZ.on = false;
  for (const [k, f] of [['chart', 'drawMap'], ['card', 'drawCard'], ['strip', 'drawStrip'], ['readout', 'drawReadout'], ['plane', 'drawPlane'], ['st', 'drawST'], ['st1', 'drawST1']]) {
    const fn = { drawMap, drawCard, drawStrip, drawReadout, drawPlane, drawST, drawST1 }[f], w2 = function (...a) { let r; LZ.run(k, () => { r = fn.apply(this, a); }); return r; };
    if (f === 'drawMap') drawMap = w2; else if (f === 'drawCard') drawCard = w2; else if (f === 'drawStrip') drawStrip = w2; else if (f === 'drawReadout') drawReadout = w2; else if (f === 'drawPlane') drawPlane = w2; else if (f === 'drawST') drawST = w2; else drawST1 = w2;
  }
  if ('IntersectionObserver' in window) {
    const els = new Map();
    for (const [k, sel] of Object.entries(LZ_EL)) { const el = document.querySelector(sel); if (!el) continue; if (!els.has(el)) els.set(el, []); els.get(el).push(k); }
    const io = new IntersectionObserver((entries) => {
      const due = new Set();
      for (const en of entries) for (const k of els.get(en.target) || []) { LZ.vis[k] = en.isIntersecting; if (en.isIntersecting && LZ.dirty[k]) due.add(LZ_REDRAW[k]); }
      if (due.size) requestAnimationFrame(() => due.forEach(f => f()));
      if (LZ.vis.debug) dbgRender();
    }, { rootMargin: '300px 0px' });
    els.forEach((ks, el) => io.observe(el));
  }
  // the build stamp (build_nav.py --stamp): which published version this is and which commit of the source it was built from
  const BUILD = /*BUILD_INFO*/null;
  { const el = document.getElementById('buildinfo'), B = BUILD;
    if (!B) el.innerHTML = '<b>Build:</b> unstamped (built without <code>--stamp</code>).';
    else { const c = B.commit ? (B.repo ? `<a href="https://github.com/${B.repo}/commit/${B.commit}" target="_blank" rel="noopener">${B.commit}</a>` : B.commit) : 'no git';
      el.innerHTML = `<b>Build:</b> artifact version ${B.version} · source ${B.clean ? 'exactly at' : 'with changes after'} commit <code>${c}</code>${B.branch ? ` on <code>${B.branch}</code>` : ''} · built ${B.built} · source SHA-256 <code>${B.src}…</code>`; } }
  // the engine the physics runs on: SRKit's version and the first digits of its WebAssembly module's SHA-256
  document.getElementById('buildinfo').appendChild(document.createTextNode(` · Physics: SRKit ${N.info.version} (WebAssembly, module ${String(N.info.sha256).slice(0, 12)}…)`));
  const dbgtab = document.getElementById('dbgtab');
  function dbgRender() {
    if (!PANEL.debug) return;
    const f1 = (x) => x === undefined ? '–' : x < 10 ? x.toFixed(1) : String(Math.round(x));
    const rows = Object.keys(LZ_NAME).map(k => { const st = LZ.stats[k] || { ms: undefined, n: 0, skip: 0, total: 0 }, on = PANEL[k === 'readout' ? 'strip' : k] !== false, vis = LZ.vis[k];
      return `<tr><td>${LZ_NAME[k]}</td><td class="${on ? '' : 'off'}">${on ? (vis === undefined ? '?' : vis ? 'yes' : 'no') : 'switched off'}</td><td>${f1(st.ms)}</td><td>${st.n ? f1(st.total / st.n) : '–'}</td><td>${st.n}</td><td>${st.skip}</td><td class="${LZ.dirty[k] ? 'stale' : ''}">${LZ.dirty[k] ? 'stale' : ''}</td></tr>`; });
    const L = LZ.last;
    dbgtab.innerHTML = `<tr><th>Panel</th><th>On screen</th><th>Last ms</th><th>Mean ms</th><th>Draws</th><th>Skipped</th><th></th></tr>${rows.join('')}`
      + (SKY.cpuMs !== undefined ? `<tr><td>360° view (GPU sky)</td><td>${VR.open ? 'open' : 'closed'}</td><td colspan="5" style="text-align:left">JavaScript ${f1(SKY.cpuMs)} ms per frame (uniforms, scan slice, labels, panel); draw call ${f1(SKY.drawMs)} ms; ${grp(PROC.N + LIGHTS.n + SKY.lodN)} sources</td></tr>` : '')
      + (LZ.reach ? `<tr><td>Reach contours</td><td>${LZ.reach.count} drawn</td><td colspan="5" style="text-align:left">${LZ.reach.behind} cross the ray astern of you on the map (${LZ.reach.mode === 'dyn' ? 'spread on screen' : 'round ship-years'})</td></tr>` : '')
      + (L ? `<tr><td><b>Last ship-time redraw</b></td><td>${L.drawn} drawn, ${L.skipped} skipped</td><td><b>${f1(L.ms)}</b></td><td colspan="4" style="text-align:left">${L.sky ? 'with sky' : 'sky held back during play or drag'}</td></tr>` : '');
  }
  setInterval(() => { if (LZ.vis.debug !== false) dbgRender(); }, 500);
  const lazyBox = document.getElementById('lazy'); lazyBox.checked = LZ.on;
  lazyBox.addEventListener('change', () => { LZ.on = lazyBox.checked; try { localStorage.setItem('nav.lazy', LZ.on ? '1' : '0'); } catch (e) { /* storage unavailable */ }
    if (!LZ.on) { for (const k in LZ.dirty) if (LZ.dirty[k]) LZ_REDRAW[k](); } dbgRender(); });
  document.getElementById('dbgall').addEventListener('click', () => { const was = LZ.on; LZ.on = false; drawCard(); drawDynamic(true); LZ.on = was; dbgRender(); });
  document.getElementById('xrptest').addEventListener('change', (e) => { XRP.test = e.target.checked; XRP.visible = true; });
  document.getElementById('dbgreset').addEventListener('click', () => { for (const k in LZ.stats) LZ.stats[k] = { ms: undefined, n: 0, skip: 0, total: 0 }; dbgRender(); });
  // ---- step ship time by fixed amounts, forwards or back, past both ends of the ride: wait at home before launch, or stay at rest
  // where the ride ends and watch what arrives afterwards
  const TSTEPS = [[0.1, '0.1'], [1, '1'], [10, '10'], [100, '100'], [1e3, '1k'], [1e4, '10k'], [1e5, '100k'], [1e6, '1M']];
  { const back = document.getElementById('tstepback'), fwd = document.getElementById('tstepfwd');
    const mk = (box, dt, lab) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = lab; b.title = `${dt > 0 ? 'Forward' : 'Back'} ${Math.abs(dt).toLocaleString('en')} yr of ship time`;
      b.addEventListener('click', () => { stopPlay(); S.tau = (S.tau || 0) + dt; drawDynamic(true); }); box.appendChild(b); };
    [...TSTEPS].reverse().forEach(([dt, lab]) => mk(back, -dt, `−${lab}`)); TSTEPS.forEach(([dt, lab]) => mk(fwd, dt, `+${lab}`));
    document.getElementById('tlaunch').addEventListener('click', () => { stopPlay(); S.tau = 0; drawDynamic(true); });
    document.getElementById('tflip').addEventListener('click', () => { stopPlay(); S.tau = S.mode === 'transit' ? curTrip().legTau / 2 : tauMax() / 2; drawDynamic(true); });
    document.getElementById('tarrive').addEventListener('click', () => { stopPlay(); S.tau = tauMax(); drawDynamic(true); });
    document.getElementById('tplay').addEventListener('click', () => togglePlay()); }
  function syncTStep() {   // where ship time is relative to the ride (or the lap)
    const T = tauMax(), tau = S.tau || 0, tr = S.mode === 'transit', el = document.getElementById('tstepnote');
    document.getElementById('tlaunch').textContent = tr ? 'Launch' : 'Lap start'; document.getElementById('tarrive').textContent = tr ? (S.rt ? 'Home' : 'Arrival') : 'Lap end';
    document.getElementById('tflip').textContent = tr ? 'Flip' : 'Half lap';
    const tp = document.getElementById('tplay'), pl = !!S.playing, lab = pl ? '❚❚ Pause' : '▶ Play'; if (tp.textContent !== lab) { tp.textContent = lab; tp.setAttribute('aria-label', pl ? 'Pause' : 'Play'); tp.setAttribute('aria-pressed', String(pl)); }
    const txt = !tr ? `lap ${num(Math.floor(tau / T) + 1, 6)}, ${yrs(tau - Math.floor(tau / T) * T)} in` : tau < 0 ? `${yrs(-tau)} before launch, waiting at home` : tau > T ? `${yrs(tau - T)} after ${S.rt ? 'getting home' : 'arrival'}, at rest` : 'during the ride';
    if (el.textContent !== txt) el.textContent = txt;
  }
  // ---- "Things to try": each sets up a ride, a ship time and the panels, then scrolls to the panel to look at
  const PRESETS = [
    { t: 'Cross the galaxy in 22 years', d: 'Far side at 1 g: 100,000 light-years in 22.4 years of ship time, while 100,002 years pass in the galaxy. Here at the flip, halfway.', dest: 'Far side', tau: 0.5, panel: 'chart' },
    { t: 'Watch the sky crowd forward', d: 'At the flip of the ride to the Galactic centre, the whole forward half of the sky squeezes into a few seconds of arc around dead ahead.', dest: 'Galactic centre', tau: 0.5, panel: 'sky' },
    { t: 'Freeze home, fast-forward the destination', d: 'Mid-ride, one ship-day shows only seconds of home\'s history while the destination\'s races by: see "How fast their clocks run for you".', dest: 'Galactic centre', tau: 0.5, panel: 'strip' },
    { t: 'Try to turn back', d: 'With "Reach from here" on, once you are fast the places behind you take longer to reach than places far ahead.', dest: 'Galactic centre', tau: 0.3, view: 'gal', reach: 'round', panel: 'chart' },
    { t: 'Change frames', d: 'The same ride in your ship frame as seen: the same photons, at different ages and in different directions. Try the other frames above the map too.', dest: 'Galactic centre', tau: 0.3, view: 'ship', panel: 'chart' },
    { t: 'Fly a circular orbit', d: 'Circle the Sun at constant speed: every source\'s news speeds up and slows down around the lap, but always averages the same factor, γ.', mode: 'loop', loopR: 0, tau: 0.25, panel: 'strip' },
    { t: 'To Andromeda in four and a half months', d: 'At 100 g, 2.5 million light-years take 0.38 years of ship time, while 2.5 million years pass in the galaxy.', dest: 'Andromeda', g: 100, tau: 0.5, panel: 'chart' },
    { t: 'A round trip: the twins', d: 'With ⟳ Loop on, the ride to Proxima Centauri becomes a round trip. At the end, compare your ship time with the years that passed at home.', dest: 'Proxima Centauri', rt: true, tau: 1, panel: 'strip' },
    { t: 'Your radar grid bends', d: 'Mid-burn on the way to Proxima Centauri, your radar grid is square only along your worldline: further out it bends where its pings and echoes fall while you accelerate.', dest: 'Proxima Centauri', tau: 0.25, s1: { chart: 'gal', across: 'dist', grid: 'both' }, panel: 'st1' },
    { t: 'Which "now"?', d: 'Close to you the galactic frame\'s, your rest frame\'s and your radar\'s "now" agree; a few c²/a away they part. At the flip of the ride to Proxima Centauri.', dest: 'Proxima Centauri', tau: 0.5, s1: { chart: 'gal', across: 'dist', near: true }, panel: 'st1' },
    { t: 'Flashes bunch up ahead', d: 'Proxima Centauri sends four flashes per grid step. In your light-cone chart they reach you bunched while you approach: their spacing on arrival is the Doppler shift.', dest: 'Proxima Centauri', tau: 0.5, s1: { chart: 'lc', across: 'dist', fh: 0, fd: 4 }, panel: 'st1' },
    { t: 'The whole ride in a Penrose diagram', d: 'Arctan on light\'s own coordinates squeezes all of spacetime into a diamond around you, keeping every light ray at 45°. Mid-ride to the Galactic centre.', dest: 'Galactic centre', tau: 0.5, s1: { chart: 'lc', across: 'dist', scale: 'penrose', core: 10 }, panel: 'st1' },
    { t: 'Log distance, linear time', d: 'Separate scales: 26,000 light-years on a log axis, time kept linear. Light is no longer at 45°, so your past light cone bends, with home and the centre on it.', dest: 'Galactic centre', tau: 0.5, s1: { chart: 'gal', across: 'dist', scale: 'mixed', sx: 'log', stm: 'lin' }, panel: 'st1' },
    { t: 'The ride in 2+1D', d: 'The map\'s plane across and time up: the stars\' worldlines stand up, your ride bends from home towards Proxima Centauri, and light runs on 45° cones. Drag to turn it.', dest: 'Proxima Centauri', tau: 0.6, s1: { chart: 'gal', across: 'plane' }, panel: 'st1' },
    { t: 'An orbit\'s radar', d: 'On the 100 ly orbit round the Sun at 1 g, the Sun is always 100 light-years away, yet its radar distance is r/γ = 9.8 ly and its light age in your frame γr = 1,021 ly.', mode: 'loop', loopR: 0, tau: 0.25, s1: { chart: 'radar', across: 'axis', target: 'dest' }, panel: 'st1' },
  ];
  function applyPreset(P) {
    stopPlay();
    const seg = (id, attr, val) => { const b = document.querySelector(`#${id} [data-${attr}="${val}"]`); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); };
    const sel = (id, v) => { const e = document.getElementById(id); if (e && e.value !== String(v)) { e.value = String(v); e.dispatchEvent(new Event('change')); } };
    const chk = (id, on) => { const e = document.getElementById(id); if (e && e.checked !== on) { e.checked = on; e.dispatchEvent(new Event('change')); } };
    const mode = P.mode || 'transit';
    seg('mode', 'm', mode); seg('drive', 'a', P.g || 1); setForever(!!P.rt);
    if (mode === 'transit') { seg('stops', 's', 0); sel('cap', 'Infinity'); const o = OBJ.find(q => q.name === P.dest) || byKey.get(P.dest); if (o && S.sel !== o.key) { S.sel = o.key; S.tau = null; render(); } }
    else sel('loopr', P.loopR || 0);
    seg('view', 'v', P.view || 'origin'); sel('reach', P.reach || 'round');
    const q = P.s1 || {};
    s1SetAcross(q.across || 'dist'); s1SetTarget(q.target || 'dest');
    sel('s1sx', q.sx || 'log'); sel('s1stm', q.stm || 'lin'); sel('s1scale', q.scale || 'lin'); sel('s1core', q.core || 1);
    chk('s1lock', true); sel('s1grid', q.grid || 'both'); chk('s1now', true); chk('s1flash', true); sel('s1fh', q.fh != null ? q.fh : 1); sel('s1fd', q.fd != null ? q.fd : 1);
    s1SetChart(q.chart || 'gal'); S1.anim = null; S1.vmode = 'fit';
    const pk = { chart: 'chart', sky: 'pano', strip: 'strip', st1: 'st1' }[P.panel]; if (pk && !PANEL[pk]) { PANEL[pk] = true; applyPanels(); }
    S.tau = Math.max(0, Math.min(1, P.tau || 0)) * tauMax();
    S1.nearFor = q.near ? s1Sig() : null;   // applied by the chart's next drawing: before it is first drawn it has no size
    syncDests(); drawDynamic(true);
    const el = document.querySelector({ chart: '[data-panel="chart"]', sky: '.panel.sky', strip: '[data-panel="strip"]', st1: '[data-panel="st1"]' }[P.panel]);
    if (el && opts.page) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  { const ul = document.getElementById('tries');
    PRESETS.forEach((P, i) => { const li = document.createElement('li'); li.innerHTML = `<b>${P.t}.</b><p>${P.d}</p>`;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'Try it'; b.dataset.preset = String(i); b.addEventListener('click', () => applyPreset(P)); li.appendChild(b); ul.appendChild(li); }); }
  // ---- the right-hand column: common destinations, the theme, and the trip card beside the panels on a wide screen
  const DESTS = ['Proxima Centauri', 'Sirius', 'Vega', 'Betelgeuse', 'Pleiades', 'Orion Nebula', 'Galactic centre', 'Far side', 'Andromeda'].map(nm => OBJ.find(q => q.name === nm)).filter(Boolean);
  { const box = document.getElementById('dests');
    for (const o of DESTS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.dataset.k = o.key; b.textContent = o.name; b.setAttribute('aria-pressed', 'false'); box.appendChild(b);
      b.addEventListener('click', () => { if (S.mode === 'transit') { S.sel = o.key; S.tau = null; stopPlay(); } else S.loopSel = o.key; render(); }); } }
  function syncDests() { const k = S.mode === 'transit' ? S.sel : S.loopSel; document.querySelector('#dests .ctl').textContent = S.mode === 'transit' ? 'Go to' : 'Follow';
    document.querySelectorAll('#dests button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k))); }
  { const sel = document.getElementById('theme'); let th = 'auto'; try { th = localStorage.getItem('nav.theme') || 'auto'; } catch (e) { /* storage unavailable */ }
    const apply = (v) => { if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; };
    sel.value = th; apply(th);
    sel.addEventListener('change', () => { apply(sel.value); try { localStorage.setItem('nav.theme', sel.value); } catch (e) { /* storage unavailable */ } drawDynamic(true); }); }
  const WIDE = matchMedia('(min-width: 1100px)');
  function placeCard() {   // the trip card sits in the right-hand column on a wide screen, beside the maps on a narrow one
    const card = document.querySelector('.panel.card'), side = document.getElementById('side'), top = document.querySelector('.top');
    if (WIDE.matches) { if (card.parentNode !== side) side.insertBefore(card, document.getElementById('panels')); }
    else if (card.parentNode !== top) top.appendChild(card);
  }
  placeCard(); WIDE.addEventListener('change', () => { placeCard(); drawDynamic(true); });
  function render() {
    if (S.mode === 'loop' && !S.loopSel) S.loopSel = defaultLoopSel();
    stOptions();
    if (S.tau === null) S.tau = 0;   // every new ride or lap starts at the beginning
    syncControls(); syncDests(); drawCard(); drawDynamic(true);
  }
  let rsz = 0; window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => drawDynamic(true), 120); }, SIG);
  // Inspection surface for numerical and browser integration tests (the page only).
  if (opts.page) window.__navigatorTest = Object.freeze({ S, curTrip, trip, at, seat, loopP, observe, basis,
    s1Ship, s1TauU, s1TauV, s1Geom, s1GeomOrbit, s1OrbSt, s1Recv, s1Ping, boostFn,
    shipAt, ownPoint, mcifOf, reachState, reachAS, tauFB,
    render, byKey, N, PANEL, S1, STX, drawDynamic, s1SetChart, s1SetAcross, stopPlay });
  render();
  // what a view needs: set up a ride, move ship time, change the theme, stop
  const theme = (v) => { const sel = document.getElementById('theme'); if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change')); } };
  return Object.freeze({ S, PANEL, PRESETS, S1, STX, applyPreset, render, drawDynamic, stopPlay, tauMax, s1SetChart, s1SetAcross, s1SetScale, stSwitch, theme });
  }
  root.SRKitNavigatorCore = SRKitNavigatorCore;
})(typeof window !== 'undefined' ? window : globalThis);
