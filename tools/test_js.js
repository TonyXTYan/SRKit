// Tests for SRKit's JavaScript binding (dist/srkit.js), run in Node:
//     python3 -I tools/build_js.py && node --expose-gc tools/test_js.js
// They check the binding, not the physics (the Rust tests do that): that every part of the API reaches the module
// and comes back in the documented shape, that plain-object worldlines give the same answers whether the module
// holds a copy or not, that memory growth and garbage collection are handled, and that failures are explicit.
// Exits non-zero on any failure. Code AI-generated (Claude).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dist = path.resolve(__dirname, '../dist');
const SRKit = require(path.join(dist, 'srkit.js'));
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const near = (a, b, what, rel = 1e-12) => { ok(Number.isFinite(a) && Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b)), `${what}: ${a} against ${b}`); };
const g = SRKit.units.G_PER_YEAR, S = SRKit.seg, mk = S.mk;

// ---- the module and its metadata ----
ok(SRKit.info.backend === 'srkit-wasm' && /^\d+\.\d+\.\d+$/.test(SRKit.info.version) && /^[0-9a-f]{64}$/.test(SRKit.info.sha256), 'info names the build');
const wasm = fs.readFileSync(path.join(dist, 'srkit.wasm'));
ok(require('node:crypto').createHash('sha256').update(wasm).digest('hex') === SRKit.info.sha256 && wasm.length === SRKit.info.bytes, 'the embedded module is dist/srkit.wasm, by SHA-256');
near(SRKit.units.G_PER_YEAR, 9.80665 * 31557600 / 299792458, '1 g per year', 0);
near(SRKit.units.LY, 9460730472580800, 'the light-year is exact', 0);

// ---- segments of every kind ----
const kinds = {
  rest: mk.rest(0, 10, [1, 2, 3]),
  lin: mk.lin(0, 10, [1, 2, 3], [0.6, 0, 0]),
  hyp: mk.hyp(0, 10, [0, 0, 0], [0, 1, 0], 1, 0),
  circ: mk.circ(0, 10, [0, 0, 0], 2, 0.25, [1, 0, 0], [0, 1, 0], 0),
  null: mk.null(0, 5, [0, 0, 0], [0, 0, 1]),
  steer: mk.steer(0, 10, [0, 0, 0], [0.75, 0, 0], [0, 1, 0], 1),
  burn: mk.burn(0, 0.5, [0, 0, 0], [1, 0, 0], 0, 1, 1),
};
for (const [kind, seg] of Object.entries(kinds)) {
  const st = S.at(seg, 0.4), s = S.dtau(seg, 0.4);
  ok(st.X.length === 3 && st.V.length === 3 && st.X.every(Number.isFinite), `${kind}: at() gives a position and a velocity`);
  ok(kind === 'null' ? s === 0 : s > 0 && s <= 0.4, `${kind}: proper time is no more than coordinate time`);
  if (kind !== 'null') { near(S.tOf(seg, s), 0.4, `${kind}: tOf inverts dtau`, 1e-12); const e = S.atTau(seg, s); near(e.t, 0.4, `${kind}: atTau agrees`, 1e-12); ok(Math.hypot(...e.X.map((c, i) => c - st.X[i])) < 1e-12, `${kind}: atTau position`); }
  ok(S.vmax(seg) >= 0 && S.vmax(seg) <= 1, `${kind}: vmax is a fraction of c`);
  const tr = S.recv(seg, -3, [5, 5, 0], -Infinity, Infinity);
  if (tr != null) { const p = S.at(seg, tr).X; near(tr - -3, Math.hypot(p[0] - 5, p[1] - 5, p[2]), `${kind}: recv is on the light cone`, 1e-11); }
  const ts = S.send(seg, 30, [5, 5, 0], -Infinity, Infinity);
  if (ts != null) { const p = S.at(seg, ts).X; near(30 - ts, Math.hypot(p[0] - 5, p[1] - 5, p[2]), `${kind}: send is on the light cone`, 1e-11); }
}
near(S.at(kinds.hyp, 1).X[1], Math.SQRT2 - 1, 'hyperbolic motion from rest: x = sqrt(1 + t^2) - 1');
near(S.dtau(kinds.hyp, 1), Math.asinh(1), 'hyperbolic motion: tau = asinh(t)');
ok(S.atTau(kinds.null, 0).jump === true && S.atTau(kinds.null, 0).t === 5, 'a jump takes no proper time and lands at its end');
// thrust across the motion: the speed along the old heading falls as gamma grows, with no force along it
ok(S.at(kinds.steer, 3).V[0] < 0.6 && S.at(kinds.steer, 3).V[1] > 0.5, 'steered thrust turns the ship');
near(S.atTau(kinds.burn, 0.5).phi, -Math.log(1 - 0.5), 'a photon rocket that has burned half its mass has rapidity ln 2');
// a horizon: light sent from the launch point after t = 1/a never catches a ship that keeps accelerating
const fleeing = mk.hyp(0, Infinity, [0, 0, 0], [1, 0, 0], 2, 0);
ok(S.recv(fleeing, 0.4, [0, 0, 0], 0, Infinity) > 0.4 && S.recv(fleeing, 0.6, [0, 0, 0], 0, Infinity) === null, 'recv returns null behind the horizon');
ok(S.horizonMargin(fleeing, 0.4, [0, 0, 0]) > 0 && S.horizonMargin(fleeing, 0.6, [0, 0, 0]) < 0 && S.horizonMargin(kinds.lin, 0, [0, 0, 0]) === null, 'horizonMargin');
assert.throws(() => S.at({ kind: 'warp', t0: 0, t1: 1 }, 0), /segment kind/); checks++;

// ---- a plan, and its worldline three ways ----
const start = { t: 2100, tau: 0, X: [0, 0, 0] }, proxima = [4.2465, 0, 0];
const ride = SRKit.plan.line(start, proxima, g);
ok(ride.pieces.length === 2 && ride.pieces[0].phase === 'boost' && ride.pieces[1].phase === 'brake', 'a rest-to-rest run boosts then brakes');
near(ride.end.tau, 3.5421, 'years aboard to Proxima at 1 g', 1e-4); near(ride.end.t - 2100, 5.8726, 'years on Earth', 1e-4);
ok(ride.end.X[0] === 4.2465 && ride.dphi > 3.6 && ride.coastL === 0, 'the run ends on its target');
const capped = SRKit.plan.line(start, proxima, g, 0.5);
ok(capped.pieces.map(p => p.phase).join() === 'boost,coast,brake' && capped.coastL > 0 && capped.end.tau > ride.end.tau, 'a capped run coasts');
ok(SRKit.plan.line(start, [1e-3, 0, 0], g, Infinity, 0, 2) === null, 'a run too short to reach the speed asked at its end is refused with null');
const segs = () => [mk.rest(2000, 2100, [0, 0, 0]), ...SRKit.plan.line(start, proxima, g).pieces.map(p => p.g), mk.rest(ride.end.t, Infinity, proxima)];
const W = SRKit.wl.make(segs(), 2100, 0), hand = { segs: W.segs }, owned = SRKit.Worldline.from(segs(), 2100, 0);
ok(W.tau0s.length === 4 && W.tau0s[0] === -100 && W.tau0s[1] === 0 && Math.abs(W.tau0s[3] - ride.end.tau) < 1e-12 && W.hasNull === false, 'make() anchors proper time');
ok(owned.continuous() && owned.length === 4, 'the worldline joins');
SRKit.wl.options.handles = false; const plain = SRKit.wl.make(segs(), 2100, 0); SRKit.wl.options.handles = true;
for (let k = 0; k < 200; k++) {
  const t = 2095 + 0.07 * k, X = [3 * Math.sin(k), 2 * Math.cos(k), 0.5];
  const a = SRKit.wl.at(W, t), b = SRKit.wl.at(hand, t), c = owned.at(t), d = SRKit.wl.at(plain, t);
  ok(a.X.every((v, i) => v === b.X[i] && v === c.X[i] && v === d.X[i]) && a.V.every((v, i) => v === b.V[i] && v === c.V[i]), 'at(): the copy the module holds, the object and the owned worldline agree to the bit');
  ok(SRKit.wl.tau(W, t) === SRKit.wl.tau(hand, t) && SRKit.wl.tau(W, t) === c.tau && owned.tau(t) === c.tau, 'tau() agrees');
  ok(SRKit.wl.recv(W, t, X) === SRKit.wl.recv(hand, t, X) && SRKit.wl.recv(W, t, X) === owned.recv(t, X), 'recv() agrees');
  ok(SRKit.wl.send(W, t + 9, X) === SRKit.wl.send(hand, t + 9, X) && SRKit.wl.send(W, t + 9, X) === owned.send(t + 9, X), 'send() agrees');
}
const seen = SRKit.wl.send(W, 2105, [0, 0, 0]);
near(2105 - seen, SRKit.wl.at(W, seen).X[0], 'what Earth sees in 2105 left the ship one light-distance earlier', 1e-12);
near(owned.tOfTau(1.5), SRKit.seg.tOf(W.segs[1], 1.5), 'tOfTau');
ok(owned.find(2101) === 1 && SRKit.wl.find(W, 2101) === 1 && SRKit.wl.findTau(W, 2) === 2, 'find');
const radar = owned.radar(2104, [1, 0, 0]); ok(radar.tauSend < radar.tauRecv, 'radar brackets the event');
const back = owned.segment(1); ok(back.kind === 'hyp' && back.al === g && back.tau0 === 0 && owned.segment(9) === null, 'segment() reads a segment back');
// extended after make(): the stale copy is not used
const grown = SRKit.wl.make(segs(), 2100, 0); grown.segs.push(mk.rest(3000, Infinity, [9, 9, 9])); grown.t0s.push(3000);
ok(SRKit.wl.at(grown, 3001).X[0] === 9, 'a worldline changed after make() is answered from the object, not the stale copy');
// batches
const ts = Float64Array.from({ length: 1000 }, (_, i) => 2099 + i * 0.01), rows = owned.atBatch(ts);
ok(rows.length === 7000 && [0, 137, 999].every(i => { const c = owned.at(ts[i]); return rows[7 * i] === c.X[0] && rows[7 * i + 3] === c.V[0] && rows[7 * i + 6] === c.tau; }), 'atBatch equals at(), row for row');
const events = []; for (let i = 0; i < 300; i++) events.push(2110 + i * 0.01, 0, 0, 0);
const cone = owned.coneBatch(events, true);
ok(cone.length === 300 && cone[17] === owned.send(events[68], [0, 0, 0]), 'coneBatch equals send()');
owned.free(); ok(Number.isNaN(owned.tau(2100)), 'a freed worldline answers NaN');

// ---- memory: growth detaches typed arrays over the old buffer, and collected worldlines are released ----
{
  // Stop on the allocating push itself. The next push would refresh the input and mask stale output.
  const K = SRKit.create(wasm), mem = K.raw.memory, X = [3, 4, 0], V = [0, 0, 0];
  const line = i => mk.lin(i, i + 1, X, V), w = K.Worldline.from([line(0)]);
  const bytes = mem.buffer.byteLength;
  while (mem.buffer.byteLength === bytes && w.length < 4096) w.push(line(w.length));
  ok(mem.buffer.byteLength > bytes, 'Worldline.push grew memory');
  const t = w.length - 1;
  assert.deepEqual(w.at(t), { X, V, tau: t }, 'at() reads the appended segment immediately after growth'); checks++;

  // A different allocator can detach the same views. Read the recorded light cone before any input call.
  const sim = new K.gravity.Nbody({ g: 0, c: 20 }), prior = mem.buffer.byteLength;
  sim.add(1, X, V);
  sim.step(1, 4096, { scheme: 'leapfrog', record: true });
  ok(mem.buffer.byteLength > prior, 'recording the gravity history grew memory');
  near(sim.seen(0, 1, V).tEmit, 0.75, 'five units away at c = 20');

  // Each output-only query must work as the first read after a resize, including on another handle.
  const copy = K.wl.make([line(0)]), ride = K.trip.plan(1, 1);
  for (const read of [
    () => w.segment(t), () => w.at(t), () => w.atTau(t), () => w.radar(t, V),
    () => K.wl.at(copy, 0), () => K.wl.atTau(copy, 0),
    () => K.trip.plan(1, 1), () => K.trip.at(ride, 1), () => K.trip.atClamped(ride, 1),
    () => K.trip.flipBurn(1, 1), () => K.trip.reach(0, 1, 1, 0),
    () => K.orbit.ofSpeed(1, 0.6), () => K.orbit.ofAcceleration(1, 1), () => K.orbit.at(1, 1, 0, 1),
    () => K.optics.observe(1, 1, 0, 0), () => K.optics.boost(V, 1, X), () => K.optics.compose(V, V),
    () => sim.invariants(), () => sim.seen(0, 1, V),
  ]) {
    const expected = read();
    mem.grow(1);
    assert.deepEqual(read(), expected, String(read) + ' after memory growth'); checks++;
  }
  // advance() moves the bodies, so its answer is checked by value: it lands on the time asked for.
  const pair = new K.gravity.Nbody({ g: 1, c: 20 }); pair.add(1, X, V); pair.add(1, [4, 4, 0], [0, 1, 0]); mem.grow(1);
  const jump = pair.advance(2); pair.free();
  ok(jump.done && jump.t === 2 && jump.steps > 0 && jump.evals > 0, 'advance() after memory growth');
  w.free(); sim.free();
}
const before = SRKit.wl.live(), pages = SRKit.raw.memory.buffer.byteLength;
let keep = [];
for (let i = 0; i < 3000; i++) { const s = []; for (let j = 0; j < 12; j++) s.push(mk.lin(j, j + 1, [i, j, 0], [0.1, 0, 0])); keep.push(SRKit.wl.make(s, 0, 0)); }
ok(SRKit.raw.memory.buffer.byteLength > pages, 'the module grew its memory');
near(S.at(kinds.hyp, 1).X[1], Math.SQRT2 - 1, 'and calls still read the right buffer after it grew');
ok(SRKit.wl.live() - before >= 3000, 'the module holds a copy of each worldline made');
keep = null;
if (typeof gc === 'function') {
  const settle = async () => { for (let i = 0; i < 20 && SRKit.wl.live() - before > 100; i++) { gc(); await new Promise(r => setTimeout(r, 20)); } };
  settle().then(() => { ok(SRKit.wl.live() - before <= 100, `collected worldlines are released (live ${SRKit.wl.live() - before})`); finish(); });
} else { console.log('     (run with --expose-gc to check that collected worldlines are released)'); finish(); }

function finish() {
  // ---- orbits and entries ----
  const entry = SRKit.plan.orbitEntry({ t: 0, tau: 0, X: [10, 0, 0] }, [0, 0, 0], 2, 0.6, g);
  ok(entry && entry.fromInside === false && entry.orb.r === 2 && Math.abs(entry.orb.w - 0.3) < 1e-15, 'orbit entry along a tangent');
  const circle = SRKit.plan.circPiece({ t: entry.end.t, tau: entry.end.tau, X: entry.end.X }, entry.orb, Infinity);
  const joined = SRKit.Worldline.from([...entry.pieces.map(p => p.g), circle.g], 0, 0);
  ok(joined.continuous(1e-9, 1e-9), 'the velocity is continuous where the run meets the circle'); joined.free();
  ok(SRKit.plan.orbitEntry({ t: 0, tau: 0, X: [0.1, 0, 0] }, [0, 0, 0], 2, 0.6, g).fromInside === true, 'orbit entry from inside');
  const exit = SRKit.plan.orbitExit({ t: 0, tau: 0, X: [2, 0, 0] }, [0, 0.6, 0], g);
  near(exit.dphi, Math.atanh(0.6), 'leaving an orbit spends its rapidity'); ok(exit.pieces[0].phase === 'brake' && SRKit.plan.brake(start, [1, 0, 0], 0, g).pieces.length === 0, 'brake');
  const plane = SRKit.plan.planeThrough([0, 0, 0], [3, 0, 4]); near(Math.hypot(...plane.e1), 1, 'planeThrough gives unit vectors'); near(plane.e1[0] * plane.e2[0] + plane.e1[1] * plane.e2[1] + plane.e1[2] * plane.e2[2], 0, 'at right angles', 1e-15);
  const o = SRKit.orbit.ofAcceleration(100, g); near(o.gamma, Math.hypot(1, Math.sqrt(g * 100)), 'loop gamma'); near(o.lapTau, o.period / o.gamma, 'lap proper time');
  near(SRKit.orbit.ofSpeed(100, o.beta).acc, g, 'the two ways to give an orbit agree', 1e-12);
  const os = SRKit.orbit.at(100, g, 0.3, 5); near(Math.hypot(...os.X), 100, 'on the circle'); near(SRKit.orbit.cone(100, g, 0.3, os.t, os.X, false), 5, 'an event on the orbit is received as it happens', 1e-9);

  // ---- rides ----
  const p = SRKit.trip.plan(1e5, g, 1e4, 1, true);
  ok(p.n === 4 && p.nOut === 2 && p.rt === true && p.leg.tc > 0 && Math.abs(p.gPeak - 1e4) < 1e-6, 'a ride with a cap, a stop and a return');
  const mid = SRKit.trip.at(p, p.tau * 0.3); near(SRKit.trip.tauU(p, mid.u), mid.tau, 'tauU inverts u', 1e-9); near(SRKit.trip.tauV(p, mid.v), mid.tau, 'tauV inverts v', 1e-6);
  ok(SRKit.trip.at(p, -1).t === -1 && SRKit.trip.at(p, p.tau + 2).t === p.tEnd + 2 && SRKit.trip.atClamped(p, p.tau + 2).t === p.tEnd, 'before launch, after arrival, and held within the ride');
  near(SRKit.trip.cone(p, mid.t, mid.x, 0, false), mid.tau, 'an event on the ride is received as it happens', 1e-9);
  assert.throws(() => SRKit.trip.at({ ...p }, 1), /SRKit\.trip\.plan/); checks++;
  for (const bad of [() => SRKit.trip.plan(-1, g), () => SRKit.trip.plan(1, 0), () => SRKit.trip.plan(1, g, 0.5), () => SRKit.trip.plan(1, g, Infinity, 1.5), () => SRKit.orbit.ofAcceleration(0, g)]) { assert.throws(bad, RangeError); checks++; }
  const fb = SRKit.trip.flipBurn(1e5, g); near(fb.tau, 22.37, 'oracle SR-03', 1e-3); near(fb.lag, 1.937, 'oracle: 1 g across the galaxy arrives 1.937 yr behind light', 1e-3);
  const r0 = SRKit.trip.reach(0, g, 10, 1.1); near(Math.hypot(...r0), 2 / g * (Math.cosh(g * 5) - 1), 'reach from rest is the flip-and-burn sphere', 1e-9);
  ok(SRKit.trip.reach(3, g, 1, 0) === null, 'reach is null when the budget cannot stop the ship');

  // ---- optics, rockets ----
  const fwd = SRKit.optics.observe(2, 1, 0, 0); near(fwd.D, Math.exp(2), 'dead ahead: Doppler e^phi'); near(SRKit.optics.observe(2, -1, 0, 0).D, Math.exp(-2), 'dead astern: e^-phi');
  const side = SRKit.optics.observe(2, 0, 1, 0); near(side.thp, 2 * Math.atan(Math.exp(-2)), 'aberration of a star abeam'); ok(SRKit.optics.observe(2, 0, 1, 0, false).thp === side.th, 'aberration can be switched off');
  const b = SRKit.optics.boost([0, 0, 1.5], 3, [1, 2, 0.5]), bb = SRKit.optics.boost([0, 0, -1.5], b.t, b.X); near(bb.t, 3, 'a boost and its inverse', 1e-13); near(bb.X[2], 0.5, 'a boost and its inverse (z)', 1e-13);
  near(SRKit.optics.compose([0.5, 0, 0], [0.5, 0, 0])[0], 0.8, 'velocities compose: 0.5 c and 0.5 c make 0.8 c');
  near(SRKit.optics.playback([0, 0, 0], [1, 0, 0], [0, 0, 0]), 1, 'two bodies at rest see each other in real time');
  { // first-person optics: aberrate as a vector, its inverse, and the oracle rows SR-123 to SR-127
    const w9 = [Math.atanh(0.9), 0, 0], th = 120 * Math.PI / 180;
    const s = SRKit.optics.aberrate(w9, [Math.cos(th), Math.sin(th), 0]); near(Math.acos(s.n[0]) * 180 / Math.PI, 43.3417582272, 'oracle SR-123: aberration of a source 120 deg off the bow at 0.9 c', 1e-11);
    near(SRKit.optics.searchlight(SRKit.optics.aberrate(w9, [1, 0, 0]).D).surfaceBrightness, 361, 'oracle SR-124: D^4 dead ahead at 0.9 c', 1e-12);
    const back = SRKit.optics.deaberrate(w9, s.n); near(back.n[0], Math.cos(th), 'deaberrate inverts aberrate', 1e-14); near(back.D, s.D, 'deaberrate returns the Doppler factor of the same ray', 1e-14);
    near(SRKit.optics.searchlight(SRKit.optics.deaberrate(w9, [0, 1, 0]).D).surfaceBrightness, 0.0361, 'oracle SR-127: seen abeam, D^4 = gamma^-4', 1e-12);
    const tilt = [0.3, -0.7, 1.1], n = [0.2, 0.5, -0.8], a = SRKit.optics.aberrate(tilt, n), k = SRKit.optics.boost(tilt, 1, n.map(c => -c / Math.hypot(...n)));
    near(a.D, k.t, 'aberrate: Doppler is the boosted photon energy', 1e-13); near(a.n[2], -k.X[2] / Math.hypot(...k.X), 'aberrate: direction is the boosted photon momentum', 1e-13);
    near(SRKit.optics.emissionDistance(10, SRKit.optics.aberrate([Math.atanh(0.6), 0, 0], [0, 1, 0]).D), 12.5, 'oracle SR-130: light age times D', 1e-13);
    // the batch form, prepared once for the observer, agrees with one-at-a-time and marks bad rows
    const dirs = new Float64Array([Math.cos(th), Math.sin(th), 0, ...n, 0, 0, 0, 0, 1, -2]);
    const many = SRKit.optics.aberrateMany(tilt, dirs);
    for (let i = 0; i < 2; i++) {
      const one = SRKit.optics.aberrate(tilt, [dirs[3 * i], dirs[3 * i + 1], dirs[3 * i + 2]]);
      ok([0, 1, 2].every(j => Math.abs(many[4 * i + j] - one.n[j]) < 4e-16) && Math.abs(many[4 * i + 3] / one.D - 1) < 8e-16, `aberrateMany row ${i} agrees with aberrate`);
    }
    ok(Number.isNaN(many[8]) && Number.isNaN(many[11]) && Number.isFinite(many[12]), 'aberrateMany: a zero direction gives a NaN row, the next row is fine');
    const backMany = SRKit.optics.aberrateMany(tilt, many.filter((_, k) => k % 4 !== 3).slice(0, 6), true);
    near(backMany[0], Math.cos(th), 'aberrateMany inverse returns the source', 1e-14); near(backMany[3], many[3], 'aberrateMany inverse keeps the Doppler factor', 1e-14);
  }
  const basis = SRKit.optics.basis([0.5, 0, 0]); ok(basis.f[0] === 0.5 && basis.u[2] === 1 && Math.abs(basis.r[1] + 0.5) < 1e-15, 'basis');
  near(SRKit.rocket.massRatio(2), Math.exp(2), 'photon rocket'); near(SRKit.rocket.phiOf(SRKit.rocket.massRatio(1.3, 0.1), 0.1), 1.3, 'the rocket equation inverts');
  near(SRKit.rocket.energy(1, 1, 0.5), 2 * Math.expm1(1), 'propellant energy'); near(SRKit.rocket.sailPhi(0.5), Math.log(2), 'sail');
  near(SRKit.kepler(1, 0), 1, 'Kepler on a circle'); near(SRKit.kepler(1, 0.5) - 0.5 * Math.sin(SRKit.kepler(1, 0.5)), 1, 'Kepler solves E - e sin E = M', 1e-14);
  near(SRKit.kepler(0.0067668, 0.999), 0.3386267173575794, 'Kepler near e = 1', 1e-13);
  near(SRKit.optics.resolution(1, 1e-6, 1e6), 1.22, 'Rayleigh'); near(SRKit.optics.luminosity(SRKit.units.R_SUN, 5772), SRKit.units.L_SUN, 'the Sun at 5,772 K', 2e-3);
  ok(SRKit.optics.bitRate(1e-9, 1e-6) > 5e9 && SRKit.optics.friis(1, 1, 1, 1, 1) > 0.6, 'link budget');

  // ---- cosmology and gravity, through the same module ----
  if (SRKit.flrw && SRKit.gr) {
    ok(Object.keys(SRKit.flrw).length > 5 && Object.keys(SRKit.gr).length > 5, 'flrw and gr are exposed');
    near(SRKit.flrw.age(), 13.79e9, 'the age of a Planck 2018 universe without radiation, in years', 5e-3);
    near(SRKit.gr.kerrIscoRadius(0), 6, 'Schwarzschild ISCO at 6 GM/c^2'); near(SRKit.gr.kerrIscoRadius(1), 1, 'extreme Kerr, prograde', 1e-6);
  }

  // ---- exact time: decimal strings or BigInt, the default clock ----
  const T = SRKit.time, epoch = '3' + '0'.repeat(110);
  ok(T.u384.bits === 384 && T.u512.bits === 512 && T.u768.bits === 768 && T.u1024.bits === 1024 && T.bits === 384 && T.ticksPerSecond === 1000 && T.gridPerMetre === 1, 'four widths; the default is 384 bits, milliseconds, metres');
  ok(T.u512.add(epoch, '1') === '3' + '0'.repeat(109) + '1' && T.u512.add(epoch, '-1') === '2' + '9'.repeat(110), 'add at an epoch no double can hold');
  ok(T.add(10n ** 100n, 5n) === 10n ** 100n + 5n && T.diff(7n, 10n ** 30n) === 7n - 10n ** 30n, 'BigInt in, BigInt out');
  ok(T.cmp('100', '99') === 1 && T.cmp('5', '5') === 0 && T.cmp(3n, 10n ** 90n) === -1, 'cmp');
  ok(T.mod('1' + '0'.repeat(100), 31557600000) === Number(10n ** 100n % 31557600000n), 'mod is the exact phase');
  ok(T.seconds('1000000000000000001500', '1000000000000000000000') === 1.5 && T.seconds('1' + '0'.repeat(40), '0') === null, 'seconds: exact subtraction first, null when too far apart');
  ok(T.lightTicks([299792458, 0, 0]) === '1000' && T.lightTicks([299792459, 0, 0]) === '1001' && T.lightTicks([3 * 299792458, 4 * 299792458, 0]) === '5000', 'light ticks round up, exactly');
  const arrival = T.u512.firstArrival(epoch, [4.0175e16, 0, 0]);
  ok(T.u512.arrived(epoch, arrival, [4.0175e16, 0, 0]) && !T.u512.arrived(epoch, T.u512.add(arrival, '-1'), [4.0175e16, 0, 0]), 'arrived flips exactly at the first arrival');
  ok(T.classify('1000', [299792458, 0, 0]) === 'null' && T.classify('1000', [299792457, 0, 0]) === 'timelike' && T.classify('-1000', [0, 299792459, 0]) === 'spacelike', 'classify, exactly on the cone');
  assert.throws(() => T.add('-5', '1'), RangeError); assert.throws(() => T.add('1' + '0'.repeat(120), '1'), /out of range/); assert.throws(() => T.u512.add('0', '-1'), /out of range/); checks += 3;

  // ---- any clock: four widths, each at any tick and any grid (R71.4) ----
  const C = 299792458n, RES = [[1e3, 1], [1e6, 1], [1e9, 1e3], [1e12, 1e6], [1, 1], [60, 100], [1024, 3]];
  for (const bits of [384, 512, 768, 1024]) {
    for (const [tps, gpm] of RES) {
      const K = T.clock({ bits, ticksPerSecond: tps, gridPerMetre: gpm }), one = [C * BigInt(gpm), 0n, 0n], sent = 3n * 10n ** 60n;
      const heard = K.firstArrival(sent, one);
      ok(heard - sent === BigInt(tps) && K.lightTicks(one) === String(tps), `U${bits} at ${tps} ticks/s on a 1/${gpm} m grid: one light-second is one second of ticks`);
      ok(K.arrived(sent, heard, one) && !K.arrived(sent, heard - 1n, one) && K.classify(BigInt(tps), one) === 'null' && K.classify(BigInt(tps) - 1n, one) === 'spacelike', `U${bits} ${tps}/${gpm}: arrived flips at that tick, which is on the cone`);
      ok(K.lightTicks([C * BigInt(gpm) + 1n, 0n, 0n]) === String(tps + 1), `U${bits} ${tps}/${gpm}: one grid step further is one tick later`);
      ok(K.lightTicks([299792458, 0, 0]) === String(tps), `U${bits} ${tps}/${gpm}: the same from metres`);
    }
  }
  const ns768 = T.clock({ bits: 768, ticksPerSecond: 1e9, gridPerMetre: 1e3 });
  near(ns768.reachLog10Years, 214.7, 'U768 at a nanosecond reaches 10^214.7 years', 1e-3); near(T.reachLog10Years, 105.1, 'U384 at a millisecond reaches 10^105.1 years', 1e-3);
  near(ns768.lightStepsPerTick, 299.792458, 'light covers 300 mm a nanosecond', 1e-12); near(T.clock({ ticksPerSecond: 1e9 }).lightStepsPerTick, 0.299792458, 'and less than one metre: a nanosecond needs a finer grid', 1e-12);
  ok(T.u1024.max === String(2n ** 1024n - 1n) && T.u768.max === String(2n ** 768n - 1n) && T.max === String(2n ** 384n - 1n), 'the largest time of each width, 309 digits at 1,024 bits');
  ok(T.u1024.add(T.u1024.max, '-1') === String(2n ** 1024n - 2n) && T.u1024.diff('0', T.u1024.max) === '-' + T.u1024.max, 'arithmetic at the full width');
  assert.throws(() => T.u768.add(T.u768.max, '1'), /out of range/); assert.throws(() => T.u768.add('1' + '0'.repeat(232), '0'), /out of range/); checks += 2;
  // 1e200 years of picoseconds: beyond 512 bits, exact in 768
  const ps = T.clock({ bits: 768, ticksPerSecond: 1e12, gridPerMetre: 1e6 }), far = 31557600n * 10n ** 212n;
  assert.throws(() => T.clock({ bits: 512, ticksPerSecond: 1e12, gridPerMetre: 1e6 }).add(far, 1n), /out of range/); checks++;
  const across = [88n * 10n ** 29n, 3n, -7n], echo = ps.firstArrival(far, across);
  ok(ps.arrived(far, echo, across) && !ps.arrived(far, echo - 1n, across) && typeof echo === 'bigint', 'an arrival across 8.8e24 m in micrometres, exact to the picosecond at 1e200 years');
  // far positions as grid steps are exact; as floats they are not: 4.0175e16 m + 1 m is not a double
  ok(T.lightTicks([40175000000000001n, 0n, 0n]) !== T.lightTicks([40175000000000001n + 299792n, 0n, 0n]) && T.lightTicks(['40175000000000000', '0', '0']) === T.lightTicks([4.0175e16, 0, 0]), 'a displacement in grid steps, as BigInt or text');
  assert.throws(() => T.lightTicks([1, 2n, 3]), TypeError); assert.throws(() => T.lightTicks(['1.5', '0', '0']), RangeError); assert.throws(() => T.lightTicks([10n ** 40n, 0n, 0n]), /out of range/); checks += 3;
  // seconds and phase follow the tick
  ok(ns768.seconds(10n ** 150n + 90n * 10n ** 9n, 10n ** 150n) === 90 && ns768.seconds('0', '1500000000') === -1.5 && ns768.seconds(2n ** 60n, 0n) === null, 'seconds at a nanosecond tick');
  const yearNs = 31557600n * 10n ** 9n;   // 3.2e16 ticks: past 2^53, so the period is a BigInt
  ok(ns768.mod(10n ** 150n, yearNs) === 10n ** 150n % yearNs && ns768.mod(10n ** 150n, 1000) === 0 && ns768.mod('7', 5) === 2 && T.mod('7', 0) === null && T.mod('7', 2.5) === null && T.mod('7', 2 ** 60) === null, 'mod with a period past 2^53 as a BigInt');
  const yearPs = 31557600n * 10n ** 12n;   // a year of picoseconds does not fit 64 bits
  ok(ps.mod(far + 12345n, yearPs) === 12345n && ps.mod(far, 0n) === null && ps.mod(far, -5n) === null, 'mod with a period past 2^64');
  for (const bad of [{ bits: 256 }, { bits: 640 }, { ticksPerSecond: 0 }, { ticksPerSecond: 1e13 }, { ticksPerSecond: 1000.5 }, { gridPerMetre: 0 }, { gridPerMetre: 1e7 }, { ticksPerSecond: NaN }]) { assert.throws(() => T.clock(bad), RangeError); checks++; }
  ok(Object.isFrozen(ns768) && T.clock().bits === 384 && T.clock().ticksPerSecond === 1000, 'clock() with no options is the default clock');

  // ---- slow light: the exact clock with c set to 10 m/s ----
  {
    const slow = T.clock({ cMetresPerSecond: 10 });
    ok(slow.cMetresPerSecond === 10 && slow.lightTicks([10, 0, 0]) === '1000' && slow.lightTicks([11, 0, 0]) === '1100', 'a 10 m/s clock: light takes a second over 10 m');
    ok(slow.classify('1000', [6, 8, 0]) === 'null' && slow.classify('999', [6, 8, 0]) === 'spacelike' && slow.classify('1001', [6, 8, 0]) === 'timelike', 'causal order at a slow c, exact');
    ok(slow.arrived('0', '1000', [0, 10, 0]) && !slow.arrived('0', '999', [0, 10, 0]) && slow.lightStepsPerTick === 0.01, 'arrival at a slow c');
    ok(T.lightTicks([299792458, 0, 0]) === '1000', 'the default clock still has the real c after a slow one ran');
    for (const bad of [0, -1, 1.5, 299792459, NaN]) { assert.throws(() => T.clock({ cMetresPerSecond: bad }), RangeError); checks++; }
  }
  // ---- Lorentz transformations: Wigner rotation and attitudes ----
  {
    const L = SRKit.lorentz, half = (p) => [Math.sinh(p / 2), Math.cosh(p / 2)];
    for (const [p1, p2, th] of [[1, 1, Math.PI / 2], [3, 0.5, 2.5], [0.2, 4, 0.3]]) {
      const w = L.wigner([p1, 0, 0], [p2 * Math.cos(th), p2 * Math.sin(th), 0]);
      const [s1, c1] = half(p1), [s2, c2] = half(p2);
      near(w.r[2], -2 * Math.atan2(Math.sin(th) * s1 * s2, c1 * c2 + Math.cos(th) * s1 * s2), `Wigner angle ${p1} ${p2} ${th}`, 1e-12);
      ok(Math.abs(w.r[0]) + Math.abs(w.r[1]) < 1e-14, 'the Wigner axis is w1 x w2');
      // the composed velocity is the relativistic sum of the two velocities
      const u = SRKit.optics.compose([Math.tanh(p1), 0, 0], [Math.tanh(p2) * Math.cos(th), Math.tanh(p2) * Math.sin(th), 0]);
      const b = Math.tanh(Math.hypot(...w.w)), n = Math.hypot(...w.w);
      ok([0, 1, 2].every(i => Math.abs(u[i] - w.w[i] * b / n) < 1e-12), 'composed rapidity matches velocity addition');
    }
    // a square of four equal thrusts, each along the body axes, comes back to rest turned about the square's normal
    let a = L.rest();
    for (const d of [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]]) a = L.thrust(a, d);
    ok(Math.hypot(...a.w) > 0.1 && Math.abs(a.q[1]) + Math.abs(a.q[2]) < 1e-14 && Math.abs(a.q[3]) > 0.05, 'a closed loop of body-axis thrusts leaves a rotation about z');
    const t = L.turn(L.rest(), [0, 0, Math.PI / 2]), e = L.toWorld(t, 2, [1, 0, 0]);
    ok(Math.abs(e.t - 2) < 1e-15 && Math.abs(e.X[0]) < 1e-15 && Math.abs(e.X[1] - 1) < 1e-15, 'a turn of 90 degrees about z takes body x to world y');
    assert.throws(() => L.thrust(L.rest(), [NaN, 0, 0]), RangeError); checks++;
  }
  // ---- rigid bodies: retarded events ----
  {
    const B = SRKit.body, ship = { kind: 'inertial', t0: 0, X0: [0, 0, 0], w: [Math.atanh(0.9), 0, 0] };
    const xis = new Float64Array([0, 0, 0, 1, 0, 0, -1, 0.5, 0, 0, 0, 2]), eye = [0, 5, 0];
    const r = B.seenBatch(ship, xis, 10, eye);
    for (let i = 0; i < 4; i++) {
      const row = r.subarray(8 * i, 8 * i + 8), d = Math.hypot(eye[0] - row[1], eye[1] - row[2], eye[2] - row[3]);
      near(10 - row[0], d, `body point ${i} is on the past light cone`, 1e-13);
      const p = B.pointAt(ship, [xis[3 * i], xis[3 * i + 1], xis[3 * i + 2]], row[0]);
      ok(Math.hypot(p.X[0] - row[1], p.X[1] - row[2], p.X[2] - row[3]) < 1e-12 && row[7] === 1, `body point ${i} agrees with pointAt`);
    }
    // the nose (offset +1 along the motion) sits 1/γ ahead of the origin at one world time
    const g = 1 / Math.sqrt(1 - 0.81);
    near(B.pointAt(ship, [1, 0, 0], 3).X[0] - B.pointAt(ship, [0, 0, 0], 3).X[0], 1 / g, 'contraction along the motion', 1e-14);
    const rocket = B.bornFromRest(0, [0, 0, 0], [1, 0, 0], 1, 2);
    const s = B.seenBatch(rocket, new Float64Array([0, 0, 0, -0.5, 0, 0, -1.5, 0, 0]), 4, [0, 2, 0]);
    ok(s[7] === 1 && s[15] === 1 && s[23] === 0 && Number.isNaN(s[16]), 'a point behind the Born horizon is out of sight');
    near(s[6] , Math.asinh(s[0] / 1) , 'the origin is seen while accelerating, at rapidity asinh(t)', 1e-12);
    ok(B.pointAt(rocket, [-1.5, 0, 0], 1) === null, 'pointAt is null beyond the horizon');
  }
  // ---- collisions ----
  {
    const C = SRKit.collide, gam = (u) => Math.sqrt(1 + u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
    const a = { t: 0, X: [0, 0, 0], u: [2, 0.3, 0], m: 1, r: 0.5 }, b = { t: 1, X: [10, 1, 0.2], u: [-0.5, 0, 0], m: 3, r: 1 };
    const c = C.contact(a, b);
    ok(c && c.ea.X.length === 3 && c.ua.length === 3 && Number.isFinite(c.cmTime) && c.immediate === false, 'contact gives both kink events and velocities');
    ok(C.contact({ t: 0, X: [0, 0, 0], u: [0, 0, -2], m: 1, r: 0.075 }, { t: 0, X: [-0.0825, 0, -0.143], u: [0, 0, 0], m: 1, r: 0.075 }).immediate === true, 'contact reports an immediate contact');
    for (const k of [0, 1, 2]) near(a.m * a.u[k] + b.m * b.u[k], a.m * c.ua[k] + b.m * c.ub[k], `contact conserves momentum ${k}`, 1e-13);
    near(a.m * gam(a.u) + b.m * gam(b.u), a.m * gam(c.ua) + b.m * gam(c.ub), 'contact conserves energy', 1e-13);
    ok(C.contact({ ...a, t: c.ea.t, X: c.ea.X, u: c.ua }, { ...b, t: c.eb.t, X: c.eb.X, u: c.ub }) === null, 'no second contact after the bounce');
    const [, t2] = C.elastic(1, [4 / 3, 0, 0], 2, [0, 0, 0], [1, 0, 0]);
    near(t2[0] / gam(t2), 88 / 137, 'head-on: the target leaves at 88/137 c', 1e-14);
    ok(C.elastic(1, [-1, 0, 0], 1, [0, 0, 0], [1, 0, 0]) === null, 'elastic is null when not closing');
    const w = [4 / 3, 0, 0], f = C.fromFrame(w, [0.75, 0, 0]);
    near(f[0] / gam(f), 1.4 / 1.48, 'fromFrame composes velocities', 1e-14);
    const back = C.toFrame(w, f);
    near(back[0], 0.75, 'toFrame inverts fromFrame', 1e-14);
    ok(C.reflect([1, -2, 0], [0, 2, 0])[1] === 2, 'reflect flips the normal component');
    assert.throws(() => C.contact({ ...a, m: -1 }, b), RangeError); checks++;
  }
  // ---- worldlines that grow and forget ----
  {
    const g = SRKit.Worldline.from([mk.rest(0, 1, [0, 0, 0])]);
    g.push(mk.lin(1, 2, [0, 0, 0], [0.6, 0, 0])).push(mk.rest(2, Infinity, [0.6, 0, 0]));
    ok(g.length === 3 && g.continuous(1e-12, 1) && !g.continuous() && Math.abs(g.tau(3) - (1 + 0.8 + 1)) < 1e-15, 'push carries proper time on along the chain');
    ok(g.prune(2.5) === 2 && g.length === 1 && Math.abs(g.tau(3) - 2.8) < 1e-15, 'prune drops what ended, keeping proper time');
    ok(g.prune(1e9) === 0 && g.length === 1, 'prune keeps the last segment');
    assert.throws(() => g.push(mk.rest(0, 1, [0, 0, 0])), RangeError); checks++;
    g.free();
  }

  // ---- shots: a sphere entered in its rest frame (oracle SR-150) ----
  {
    const b = Math.sqrt(0.75), hit = SRKit.shoot.sphereEntry(0, [10, 0, 0], [-1, 0, 0], 0, [0, 0, 0], [2 * b, 0, 0], 1);
    near(hit.t, 9.5 / (1 + b), 'shoot.sphereEntry: the contracted front', 1e-13);
    ok(SRKit.shoot.sphereEntry(0, [10, 1.5, 0], [-1, 0, 0], 0, [0, 0, 0], [2 * b, 0, 0], 1) === null, 'shoot.sphereEntry: a miss is null');
  }

  // ---- shots: aimed from the image, which the past light cone gives (oracle SR-169, SR-170) ----
  {
    const w = SRKit.Worldline.from([mk.lin(-1000, 1000, [-599.4, 1, 0], [0.6, 0, 0])]), te = w.send(0, [0, 0, 0]);
    const hit = SRKit.shoot.lightIntercept(0, [0, 0, 0], te, w.at(te).X, [0.6, 0, 0]);
    near(te, -1, 'the image left 1 s ago', 1e-12);
    near(Math.atan2(hit.X[0], hit.X[1]) * 180 / Math.PI, 61.92751306414704, 'oracle SR-169: lead from the image, 2 atan 0.6', 1e-12);
    near(hit.t, 2.125, 'oracle SR-170: flight time of that shot', 1e-12);
    w.free();
  }

  // ---- dynamics (srkit-gravity): a binary star seen from a receding observer, with slow light (c = 20) ----
  {
    const D = SRKit.gravity, live0 = D.live();
    const sim = new D.Nbody({ g: 1, c: 20 });
    ok(sim.add(0.5, [0.5, 0, 0], [0, 0.5, 0]) === 0 && sim.add(0.5, [-0.5, 0, 0], [0, -0.5, 0]) === 1 && sim.length === 2, 'two bodies, total mass 1, a = 1: period 2 pi');
    const T = 2 * Math.PI, e0 = sim.invariants().energy;
    near(e0, -0.25 + 0.125, 'energy of a circular binary is -G m1 m2 / 2a', 1e-15);
    sim.step(T / 200, 1400, { record: true });
    ok(sim.historyLength === 1401 && Math.abs(sim.t - 7 * T) < 1e-9, 'the run is recorded step by step');
    const inv = sim.invariants();
    ok(Math.abs(inv.energy / e0 - 1) < 1e-9 && Math.hypot(...inv.P) < 1e-14 && Math.abs(inv.L[2] - 0.25) < 1e-12, 'Yoshida keeps energy to 1e-9 and momentum, angular momentum to rounding');
    const st = sim.state(); ok(st.length === 14 && st[0] === 0.5 && Math.abs(Math.hypot(st[1] - st[8], st[2] - st[9]) - 1) < 1e-8, 'state() rows: m, X, V; the orbit stays circular');
    // the exact two-body step agrees with the integrator
    const k = D.kepler(1, [1, 0, 0], [0, 1, 0], 7 * T);
    near(st[1] - st[8], k.X[0], 'Kepler step and N-body agree after seven orbits', 1e-8);
    const el = D.elements(1, [1, 0, 0], [0, 1.2, 0]); near(el.a, 1 / (2 - 1.44), 'elements: a from the energy', 1e-14); near(el.e, 0.44, 'elements: e', 1e-14); ok(D.elements(1, [1, 0, 0], [0, 2, 0]).period === Infinity, 'unbound: period Infinity');
    // steps chosen by tolerance: an orbit of e = 0.99 against the exact step, and stopping early
    {
      const s = new D.Nbody({ g: 1, c: 1000 }), v = Math.sqrt(1.99 / 0.01);
      s.add(0.5, [0.005, 0, 0], [0, v / 2, 0]); s.add(0.5, [-0.005, 0, 0], [0, -v / 2, 0]);
      const r = s.advance(40, { tol: 1e-12, record: true }), w = s.state(), e = D.kepler(1, [0.01, 0, 0], [0, v, 0], 40);
      ok(r.done && r.t === 40 && s.t === 40 && r.steps > 0 && s.historyLength === 2 && r.evals < 4000, 'advance: lands on the time asked for');
      near(w[1] - w[8], e.X[0], 'advance: e = 0.99, x', 1e-8); near(w[2] - w[9], e.X[1], 'advance: e = 0.99, y', 1e-8);
      const cut = s.advance(1000, { tol: 1e-12, maxEvals: 500 }); ok(!cut.done && cut.t > 40 && cut.t < 1040 && s.t === cut.t, 'advance: stops when out of evaluations, at the time it says');
      assert.throws(() => s.advance(NaN), RangeError); assert.throws(() => s.advance(1, { tol: 0 }), RangeError); checks += 2;
      s.free();
    }
    // the observer starts 50 away on the axis and recedes at 0.6 c: the image should turn once per T sqrt((1 + b)/(1 - b)) = 2 T of proper time
    const b = 0.6, gam = 1.25, V = [0, 0, b * 20];
    ok(sim.seen(0, 0, [0, 0, 50], V) === null, 'light from before the recorded span: null');
    let turned = 0, prev = null, first = null, last = 0, dop = 0, nd = 0;
    for (let tau = 0; tau < 10 * T; tau += 0.05) {
      const t = gam * tau, s = sim.seen(0, t, [0, 0, 50 + V[2] * t], V);
      if (!s) continue;
      const a = Math.atan2(s.X[1], s.X[0]);
      if (prev !== null) { let d = a - prev; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; turned += d; } else first = tau;
      prev = a; last = tau; dop += s.doppler; nd++;
      if (nd === 1) ok(Math.abs(s.tEmit - (0.4 * t - 2.5)) < 1e-3 && s.dir[2] < -0.99, 'emission time on the light cone; the binary is seen behind');
    }
    near((last - first) / (turned / T), 2 * T, 'apparent period from the receding observer is 2 T', 1e-4);
    near(dop / nd, 0.5, 'mean Doppler factor sqrt((1 - b)/(1 + b)) = 0.5', 1e-3);
    // light-speed gravity: a kick reaches the other body only after r/c; the extrapolated field keeps the pair bound
    const two = (p) => { const s = new D.Nbody({ g: 1, c: 2, propagation: p }); s.add(1, [0, 0, 0], [0, 0, 0]); s.add(1, [10, 0, 0], [0, 0, 0]); return s; };
    for (const p of ['retarded', 'extrapolated']) {
      const a = two(p), k = two(p); a.step(0.01, 600); k.step(0.01, 600);
      const st = k.state(); k.set(1, 1, [st[8], st[9], st[10]], [st[11], st[12] + 0.3, st[13]]);
      let first = null;
      for (let n = 0; n < 600 && first === null; n++) { a.step(0.01); k.step(0.01); if (a.state()[5] !== k.state()[5]) first = a.t; }
      ok(first !== null && first > 10.5 && first < 10.7, `${p}: a kick at t = 6 reaches the body 9.3 away at t = 10.62, after the light (first change at ${first && first.toFixed(3)})`);
      a.free(); k.free();
    }
    const pair = (p, c) => { const s = new D.Nbody({ g: 1, c, propagation: p }); s.add(0.5, [0.5, 0, 0], [0, 0.5, 0]); s.add(0.5, [-0.5, 0, 0], [0, -0.5, 0]); return s; };
    { const s = pair('extrapolated', 10), e0 = s.invariants().energy; s.step(T / 800, 8000); const d = s.invariants().energy / e0 - 1;
      ok(d > 0 && d < 2e-4, `extrapolated field at v/c = 0.05: the pair stays bound, binding energy up by ${d.toExponential(2)} in 10 orbits (about 9e-6 per orbit)`); s.free(); }
    { const s = pair('retarded', 10), e0 = s.invariants().energy; s.step(T / 800, 800); const d = 1 - s.invariants().energy / e0;
      ok(d > 0.3, `retarded field at v/c = 0.05: the pair gains ${d.toFixed(2)} of its binding energy in one orbit (Laplace: 4 pi v/c = 0.63)`); s.free(); }
    // a pair placed at 0.6 c: one rest orbit takes gamma T of global time, and each body comes back displaced by V gamma T
    { const s = pair('instant', 4); s.place({ V: [2.4, 0, 0], dt: T / 2000 });
      const A = s.global(3), B = s.global(3 + 1.25 * T);
      ok(Math.abs(B[1] - A[1] - 2.4 * 1.25 * T) < 1e-8 && Math.abs(B[2] - A[2]) < 1e-8 && Math.abs(B[5] - A[5]) < 1e-8, 'boosted pair at 0.6 c runs slow by gamma = 1.25');
      let vmax = 0; for (let t = 12; t < 30; t += 0.05) { const G = s.global(t); vmax = Math.max(vmax, Math.hypot(G[4], G[5], G[6]) / 4); }
      near(vmax, (0.6 + 0.125) / (1 + 0.075), 'fastest global speed is the relativistic composition of 0.6 c and 0.125 c', 1e-4);
      ok(s.global(0.5) === null, "global() before the kept history (it keeps a few steps behind the latest call): null");
      assert.throws(() => s.place({ V: [4, 0, 0], dt: 0.1 }), RangeError); checks++;
      s.free(); }
    assert.throws(() => new D.Nbody({ g: 1, c: 1, propagation: 'instantly' }), RangeError); checks++;
    sim.free(); ok(D.live() === live0, 'free() releases the system');
    assert.throws(() => new D.Nbody({ g: 1, c: 0 }), RangeError); assert.throws(() => new D.Nbody({ g: 1, c: 1 }).step(1, 1, { scheme: 'euler' }), RangeError); checks += 2;
  }

  // ---- other hosts ----
  const src = fs.readFileSync(path.join(dist, 'srkit.js'), 'utf8');
  const bare = vm.createContext({}); vm.runInContext(src, bare);   // no console, no Buffer, no atob, no require
  ok(vm.runInContext('SRKit.seg.at(SRKit.seg.mk.hyp(0, 1, [0, 0, 0], [1, 0, 0], 1, 0), 1).X[0]', bare) === S.at(mk.hyp(0, 1, [0, 0, 0], [1, 0, 0], 1, 0), 1).X[0], 'runs in a bare vm context, with the same bits');
  assert.throws(() => vm.runInContext(src, vm.createContext({ WebAssembly: undefined })), /WebAssembly/); checks++;
  const second = SRKit.create(wasm);
  ok(second !== SRKit && second.info.bytes === wasm.length && second.trip.flipBurn(1, 1).tau === SRKit.trip.flipBurn(1, 1).tau && second.calls() < SRKit.calls(), 'create(bytes) makes an independent instance');
  ok(SRKit.calls() > 5000, 'the module did the work');
  console.log(`srkit.js: ${checks} checks passed (module ${SRKit.info.bytes} bytes, ${SRKit.calls()} calls, node ${process.version})`);
}
