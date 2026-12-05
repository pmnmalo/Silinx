// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A state diagram as a virtual chip on the bench (#7194, core/circuit-live-model.js fsmChipModel): run by its own engine, it gives
// what its generated HDL gives, run live (core/circuit-live-model.js, the reference). Every state diagram of the
// repository (and one each of a synchronous and an asynchronous reset, active low, with a Mealy output and a don't care),
// in VHDL and in Verilog, over random input vectors, its clock toggled and its reset pulsed: the same outputs at every
// step. Its clock and reset are pins like any other: none toggled, it stays in its reset state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fsmChipModel, liveModel } from '../core/circuit-live-model.js';
import { compile } from '../core/compile.js';
import { viewHdl } from '../core/view-hdl.js';
import { normalizeFsm } from '../core/fsm.js';

const ROOT = path.join(import.meta.dirname, '..');
// a seeded random generator (the same vectors at every run)
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

// the reference: the diagram's HDL in `lang`, compiled, run live
function reference(m, lang) {
  const r = viewHdl(`${m.name}.fsm.json`, JSON.stringify({ ...m, generatedFile: undefined, lang }), { lang });
  assert.deepEqual(r.errors ?? [], [], m.name);
  const live = liveModel(compile([{ path: lang === 'verilog' ? `${m.name}.v` : `${m.name}.vhd`, text: r.text }]), m.name);
  assert.equal(live.reason, undefined, `${m.name}: ${live.reason}`);
  return live;
}

// the two models stepped alike: `steps` half clock periods, inputs random each rising edge's half, the reset pulsed
function compare(model, label, steps = 120) {
  const m = normalizeFsm(model);
  for (const lang of ['vhdl', 'verilog']) {
    const ref = reference(m, lang), mine = fsmChipModel(model);
    assert.equal(mine.reason, undefined, `${label}: ${mine.reason}`);
    const r = rng(label.length * 7919 + (lang === 'vhdl' ? 1 : 2));
    const on = m.reset.active === 'high' ? '1' : '0', off = on === '1' ? '0' : '1';
    let ins = {};
    for (let k = 0; k < steps; k++) {
      const clk = k % 2 ? '1' : '0';
      if (!(k % 2)) {
        ins = {};
        for (const p of m.inputs) for (let i = 0; i < p.width; i++) ins[p.width === 1 ? p.name.toLowerCase() : `${p.name.toLowerCase()}[${i}]`] = r() < 0.5 ? '1' : '0';
      }
      const rst = k < 3 || (k > 40 && k < 44) || (k > 80 && r() < 0.05) ? on : off;
      const inputs = { ...ins, [m.clock.toLowerCase()]: clk, [m.reset.name.toLowerCase()]: rst };
      assert.deepEqual(mine.run(inputs), ref.run(inputs), `${label} (${lang}) step ${k}: ${JSON.stringify(inputs)}`);
    }
  }
}

test('#7194 every state diagram of the repository: its engine as its HDL, in VHDL and in Verilog', () => {
  const files = execFileSync('git', ['ls-files', '*.fsm.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.ok(files.length >= 5, `${files.length} state diagrams`);
  for (const f of files) {
    const model = JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if ((model.generics ?? []).length) continue;
    compare(model, f);
  }
});

// a small Mealy machine: two states, an output of the transition, a don't care in a state's output
const MEALY = (reset) => ({ name: 'mealy', clock: 'clk', reset, inputs: [{ name: 'go', width: 1 }, { name: 'd', width: 2 }],
  outputs: [{ name: 'y', width: 1, default: '0' }, { name: 'q', width: 2, default: '00' }],
  states: [{ id: 's1', name: 'IDLE', x: 0, y: 0, outputs: { q: '"-1"' } }, { id: 's2', name: 'RUN', x: 100, y: 0, outputs: { q: '10' } }],
  transitions: [{ id: 't1', from: 's1', to: 's2', cond: 'go', outputs: { y: '1' } }, { id: 't2', from: 's2', to: 's1', cond: 'd == 3' }],
  initial: 's1' });

test('#7194 a Mealy output, a don\'t care, a synchronous and an asynchronous reset active low: as the HDL', () => {
  compare(MEALY({ name: 'rst', active: 'high', sync: true }), 'mealy sync high');
  compare(MEALY({ name: 'rst_n', active: 'low', sync: false }), 'mealy async low');
});

test('#7194 its clock a pin like any other: never toggled, it stays in its reset state; generics: its HDL\'s', () => {
  const c = fsmChipModel(MEALY({ name: 'rst', active: 'high', sync: true }));
  for (let k = 0; k < 5; k++) assert.deepEqual(c.run({ clk: '0', rst: '0', go: '1', 'd[0]': '1', 'd[1]': '1' }), { y: '1', 'q[0]': '1', 'q[1]': 'X' }, 'IDLE: q -1, go 1: y 1');
  assert.equal(fsmChipModel({ ...MEALY({ name: 'rst' }), generics: [{ name: 'N', default: 4 }] }).reason, 'its generics: its HDL runs it');
  assert.match(fsmChipModel({ name: 'bad', states: [], transitions: [] }).reason ?? '', /./);
});

test('#7194 the server\'s runners (core/drawing-sync.js projectHdl): traffic\'s state diagram run by its engine, its other modules by their HDL', async () => {
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-fsm-chip-');
  try {
    const P = await import('../server/projects.js');
    await P.createProject({ name: 'Tr', template: 'traffic-fpga' });
    const { runner } = await (await import('../core/drawing-sync.js')).projectHdl(P, 'Tr');
    assert.equal(runner('traffic').engine, 'fsm');
    assert.equal(runner('timer').engine, undefined);
    assert.equal(typeof runner('timer').make, 'function');
    // (its chip run: its reset state's outputs, then a clock edge)
    const c = runner('traffic').make();
    const out = c.run({ clk: '0', rst: '1' });
    assert.ok(Object.values(out).every((l) => l === '0' || l === '1'), JSON.stringify(out));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
