// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ASM chart as a virtual chip on the bench (#7194, core/circuit-live-model.js asmChipModel): run by its own engine
// (core/asm-sim.js), it gives what its generated HDL gives, run live (liveModel, the reference). Every ASM chart of the
// repository with no generics, and the lock's timer with an asynchronous reset active low, in VHDL and in Verilog, over
// random inputs, its clock toggled and its reset pulsed: the same outputs at every step. One with generics runs by its
// HDL; the server's runners give the lock's timer its engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { asmChipModel, liveModel } from '../core/circuit-live-model.js';
import { prepareAsmSim } from '../core/asm-sim.js';
import { compile } from '../core/compile.js';
import { viewHdl } from '../core/view-hdl.js';

const ROOT = path.join(import.meta.dirname, '..');
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

function compare(model, label, steps = 160) {
  const { m } = prepareAsmSim(model).sim;
  for (const lang of ['vhdl', 'verilog']) {
    const r = viewHdl(`${model.name}.asm.json`, JSON.stringify({ ...model, generatedFile: undefined, lang }), { lang });
    assert.deepEqual(r.errors ?? [], [], label);
    const ref = liveModel(compile([{ path: lang === 'verilog' ? `${model.name}.v` : `${model.name}.vhd`, text: r.text }]), model.name);
    assert.equal(ref.reason, undefined, `${label}: ${ref.reason}`);
    const mine = asmChipModel(model);
    assert.equal(mine.reason, undefined, `${label}: ${mine.reason}`);
    const rand = rng(label.length * 104729 + (lang === 'vhdl' ? 3 : 5));
    const on = m.reset.active === 'high' ? '1' : '0', off = on === '1' ? '0' : '1';
    let ins = {};
    for (let k = 0; k < steps; k++) {
      if (!(k % 2)) {
        ins = {};
        for (const p of m.inputs) for (let i = 0; i < p.width; i++) ins[p.width === 1 ? p.name.toLowerCase() : `${p.name.toLowerCase()}[${i}]`] = rand() < 0.5 ? '1' : '0';
      }
      const rst = k < 3 || (k > 60 && k < 64) || (k > 120 && rand() < 0.04) ? on : off;
      const inputs = { ...ins, [m.clock.toLowerCase()]: k % 2 ? '1' : '0', [m.reset.name.toLowerCase()]: rst };
      assert.deepEqual(mine.run(inputs), ref.run(inputs), `${label} (${lang}) step ${k}: ${JSON.stringify(inputs)}`);
    }
  }
}

test('#7194 every ASM chart of the repository with no generics: its engine as its HDL, in VHDL and in Verilog', () => {
  const files = execFileSync('git', ['ls-files', '*.asm.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  let n = 0;
  for (const f of files) {
    const model = JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (prepareAsmSim(model).sim.generics.size) { assert.equal(asmChipModel(model).reason, 'its generics: its HDL runs it', f); continue; }
    compare(model, f);
    n++;
  }
  assert.ok(n >= 2, `${n} charts`);
});

test('#7194 the lock\'s timer with an asynchronous reset active low: as its HDL', () => {
  const timer = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/lock-fpga/src/timer.asm.json'), 'utf8'));
  const rs = typeof timer.reset === 'object' ? timer.reset : { name: timer.reset ?? 'rst' };
  compare({ ...timer, reset: { ...rs, name: 'rst_n', active: 'low', sync: false } }, 'timer async low');
});

test('#7194 the server\'s runners: the lock\'s timer run by its engine', async () => {
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-asm-chip-');
  try {
    const P = await import('../server/projects.js');
    await P.createProject({ name: 'Lk', template: 'lock-fpga' });
    const { runner } = await (await import('../core/drawing-sync.js')).projectHdl(P, 'Lk');
    assert.equal(runner('timer').engine, 'asm');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
