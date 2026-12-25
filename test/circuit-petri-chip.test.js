// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Petri net as a virtual chip on the bench (#7194, core/circuit-live-model.js petriChipModel): run by its own engine
// (core/petri.js's clock step, its Simulate panel's), the same as its generated controller's HDL run live, in VHDL and in
// Verilog: every Petri net of the repository over random inputs with its clock toggled and its reset pulsed, the same
// outputs (its marked places' and its fired transitions' pulses) at every step; the server's runners.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { petriChipModel, liveModel } from '../core/circuit-live-model.js';
import { normalizePetri, generatePetri } from '../core/petri.js';
import { compile } from '../core/compile.js';

const ROOT = path.join(import.meta.dirname, '..');
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

function compare(model, label, { steps = 200, resetAt = (k) => k < 3 || (k > 90 && k < 94) } = {}) {
  const m = normalizePetri(model);
  for (const lang of ['vhdl', 'verilog']) {
    const { code } = generatePetri(model, lang);
    const ref = liveModel(compile([{ path: lang === 'verilog' ? `${m.name}.v` : `${m.name}.vhd`, text: code }]), m.name);
    assert.equal(ref.reason, undefined, `${label}: ${ref.reason}`);
    const mine = petriChipModel(model);
    assert.equal(mine.reason, undefined, `${label}: ${mine.reason}`);
    const r = rng(label.length * 31 + (lang === 'vhdl' ? 7 : 11));
    const on = m.reset.active === 'low' ? '0' : '1', off = on === '1' ? '0' : '1';
    let ins = {};
    for (let k = 0; k < steps; k++) {
      if (!(k % 2)) {
        ins = {};
        for (const p of m.inputs) for (let i = 0; i < p.width; i++) ins[p.width === 1 ? p.name.toLowerCase() : `${p.name.toLowerCase()}[${i}]`] = r() < 0.5 ? '1' : '0';
      }
      const rst = resetAt(k) ? on : off;
      const inputs = { ...ins, [m.clock.toLowerCase()]: k % 2 ? '1' : '0', [m.reset.name.toLowerCase()]: rst };
      assert.deepEqual(mine.run(inputs), ref.run(inputs), `${label} (${lang}) step ${k}: ${JSON.stringify(inputs)}`);
    }
  }
}

test('#7194 every Petri net of the repository: its engine as its controller\'s HDL, in VHDL and in Verilog', () => {
  const files = execFileSync('git', ['ls-files', '*.pn.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.ok(files.length >= 1, `${files.length} nets`);
  for (const f of files) compare(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
});

test('#7194 the server\'s runners: the lock\'s alarm (a Petri net) run by its engine', async () => {
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-petri-chip-');
  try {
    const P = await import('../server/projects.js');
    await P.createProject({ name: 'Lk', template: 'lock-fpga' });
    const { runner } = await (await import('../core/drawing-sync.js')).projectHdl(P, 'Lk');
    assert.equal(runner('alarm').engine, 'petri');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// a net with a place of capacity 3 and two tokens, a weight 2, an inhibitor arc, guards and a transition's pulse, its
// reset active low
const RICH = {
  name: 'rich', clock: 'clk', reset: { name: 'rst_n', active: 'low' },
  inputs: [{ name: 'go', width: 1 }, { name: 'k', width: 2 }], outputs: [{ name: 'busy', width: 1 }, { name: 'tick', width: 1 }, { name: 'lvl', width: 2 }],
  places: [{ id: 'p1', name: 'pool', x: 0, y: 0, tokens: 2, capacity: 3, outputs: { lvl: '1' } }, { id: 'p2', name: 'work', x: 100, y: 0, tokens: 0, capacity: 2, outputs: { busy: '1' } },
    { id: 'p3', name: 'stop', x: 200, y: 0, tokens: 0, capacity: 1, outputs: { lvl: '2' } }],
  transitions: [{ id: 't1', name: 'take', x: 50, y: 0, guard: 'go', outputs: { tick: '1' } }, { id: 't2', name: 'back', x: 150, y: 0, guard: 'k == 3' },
    { id: 't3', name: 'halt', x: 250, y: 0, guard: '!go' }],
  arcs: [{ id: 'a1', from: 'p1', to: 't1', weight: 2 }, { id: 'a2', from: 't1', to: 'p2' }, { id: 'a3', from: 'p2', to: 't2' }, { id: 'a4', from: 't2', to: 'p1' },
    { id: 'a5', from: 'p3', to: 't3', inhibitor: true }, { id: 'a6', from: 't3', to: 'p3' }],
};

test('#7194 a net with a capacity, a weight, an inhibitor, guards, a pulse and a reset active low: as its HDL', () => {
  compare(RICH, 'rich');
});

// #10794: the net's `reset.sync`: at the clock's edge, or at once; pulsed while the clock is low (an even step), over an edge
test('#10794 a synchronous and an asynchronous reset, active low and high, pulsed between the edges: as its HDL', () => {
  for (const active of ['low', 'high']) for (const sync of [true, false]) {
    const m = { ...RICH, reset: { name: 'rst_n', active, sync } };
    compare(m, `rich ${active} ${sync}`, { resetAt: (k) => k < 2 || k % 14 === 8 || k % 46 === 21 });
  }
  // the pulse alone, between two edges: the asynchronous one restores the marking, the synchronous one does not
  const after = (sync) => {
    const c = petriChipModel({ ...RICH, reset: { name: 'rst', active: 'high', sync } });
    const at = (clk, rst) => c.run({ clk, rst, go: '1', 'k[0]': '0', 'k[1]': '0' });
    at('0', '0'); at('1', '0'); at('0', '0');
    return at('0', '1').busy;
  };
  assert.deepEqual([after(true), after(false), after(undefined)], ['1', '0', '1'], 'a net with no field: synchronous, as before');
});
