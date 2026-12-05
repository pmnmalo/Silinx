// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A truth table or a Boolean algebra as a virtual chip on the bench (#7194, core/circuit-live-model.js tableChipModel): each
// output by the expression its HDL is made of (its don't cares resolved as there), the same as its generated HDL run
// live, in VHDL and in Verilog: every table of the repository on every row, random tables with don't cares in every form
// (gates, sop, pos, xor, nand, nor), and an input's unknown bit X only where it changes the output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tableChipModel, liveModel } from '../core/circuit-live-model.js';
import { generateTableHdl, newTable } from '../core/logic.js';
import { compile } from '../core/compile.js';

const ROOT = path.join(import.meta.dirname, '..');
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

function compare(doc, label) {
  for (const lang of ['vhdl', 'verilog']) {
    const { code } = generateTableHdl(doc, lang);
    const ref = liveModel(compile([{ path: lang === 'verilog' ? `${doc.name}.v` : `${doc.name}.vhd`, text: code }]), doc.name);
    assert.equal(ref.reason, undefined, `${label}: ${ref.reason}`);
    const mine = tableChipModel(doc);
    assert.equal(mine.reason, undefined, `${label}: ${mine.reason}`);
    const n = doc.inputs.length;
    for (let r = 0; r < 1 << n; r++) {
      const inputs = Object.fromEntries(doc.inputs.map((v, j) => [v.toLowerCase(), (r >> (n - 1 - j)) & 1 ? '1' : '0']));
      assert.deepEqual(mine.run(inputs), ref.run(inputs), `${label} (${lang}) row ${r}`);
    }
  }
}

test('#7194 every truth table and Boolean algebra of the repository: its engine as its HDL, every row', () => {
  const files = execFileSync('git', ['ls-files', '*.tt.json', '*.bool.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.ok(files.length >= 4, `${files.length} tables`);
  for (const f of files) compare(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
});

test('#7194 random tables with don\'t cares, in every form: as their HDL', () => {
  const r = rng(7194);
  for (const form of ['gates', 'sop', 'pos', 'xor', 'nand', 'nor']) {
    for (let k = 0; k < 4; k++) {
      const doc = { ...newTable(`t_${form}_${k}`, ['a', 'b', 'c', 'd'], ['f', 'g']), form };
      for (const o of doc.outputs) doc.table[o] = Array.from({ length: 16 }, () => { const x = r(); return x < 0.15 ? '-' : x < 0.55 ? '1' : '0'; }).join('');
      compare(doc, `${form} ${k}`);
    }
  }
});

test('#7194 an unknown input bit: X only where it changes the output', () => {
  const doc = { ...newTable('and2', ['a', 'b'], ['y']), table: { y: '0001' } };
  const c = tableChipModel(doc);
  assert.deepEqual(c.run({ a: '0', b: 'X' }), { y: '0' }, '0 and X: 0');
  assert.deepEqual(c.run({ a: '1', b: 'X' }), { y: 'X' });
  assert.deepEqual(c.run({ a: '1', b: '1' }), { y: '1' });
});

test('#7194 the server\'s runners: traffic\'s lamps (a Boolean algebra) run by its engine', async () => {
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-table-chip-');
  try {
    const P = await import('../server/projects.js');
    await P.createProject({ name: 'Tr', template: 'traffic-fpga' });
    const { runner } = await (await import('../core/drawing-sync.js')).projectHdl(P, 'Tr');
    assert.equal(runner('lamps').engine, 'table');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
