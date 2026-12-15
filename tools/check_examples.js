// Runs every ```js block in docs/examples/*.md against the JavaScript build and checks each expect(row, value)
// against the oracle's stated value and tolerance. A page whose blocks fail, or that checks nothing, fails the run.
//
//     python3 -I tools/build_js.py && node tools/check_examples.js
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const SRKit = require(path.join(root, 'dist', 'srkit.js'));

const oracle = new Map();
for (const line of fs.readFileSync(path.join(root, 'oracle', 'oracle.csv'), 'utf8').trim().split('\n').slice(1)) {
  // id,group,quantity,stated,unit,tolerance; only the quantity may be quoted (it can hold commas)
  const f = line.split(',');
  const n = f.length;
  oracle.set(f[0], { stated: Number(f[n - 3]), unit: f[n - 2], tol: Number(f[n - 1]) });
}

const dir = path.join(root, 'docs', 'examples');
let failed = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
  const text = fs.readFileSync(path.join(dir, file), 'utf8');
  const blocks = [...text.matchAll(/```js\n([\s\S]*?)```/g)].map((m) => m[1]);
  const lines = [];
  let checks = 0;
  const expect = (id, value) => {
    const row = oracle.get(id);
    checks++;
    if (!row) { lines.push(`  ${id}: no such oracle row`); failed++; return; }
    const err = row.stated === 0 ? Math.abs(value) : Math.abs(value / row.stated - 1);
    const ok = Number.isFinite(value) && err <= row.tol;
    if (!ok) failed++;
    lines.push(`  ${ok ? 'ok  ' : 'FAIL'} ${id}: ${value} vs ${row.stated} ${row.unit} (off ${err.toExponential(2)}, allowed ${row.tol})`);
  };
  const check = (cond, label) => {
    checks++;
    if (!cond) failed++;
    lines.push(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`);
  };
  try {
    for (const code of blocks) new Function('SRKit', 'expect', 'check', code)(SRKit, expect, check);
  } catch (e) {
    failed++;
    lines.push(`  FAIL threw: ${e.message}`);
  }
  if (checks === 0) { failed++; lines.push('  FAIL the page checks nothing'); }
  console.log(`${file} (${blocks.length} block${blocks.length === 1 ? '' : 's'})`);
  for (const l of lines) console.log(l);
}
if (failed) { console.error(`${failed} example check(s) failed`); process.exit(1); }
console.log('every example matches the oracle');
