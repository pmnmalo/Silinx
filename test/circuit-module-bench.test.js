// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Circuit example's bench (#7044, core/circuit-module-bench.js): its top module as a chip on a full breadboard, a
// clock on clk, a slower one on tick or step, a button on a reset or a command, a switch on each other input bit, a
// 7447 and a display on a 4-bit BCD output, an LED on each other output bit; each part labelled with its port and on
// the chip's pin of that port; checked with no errors nor warnings. Every example of New Project ▸ Start with ▸ Circuit;
// the error paths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { moduleBenchModel, moduleBenchText, exampleModuleBench, BENCH_HZ } from '../core/circuit-module-bench.js';
import { moduleParts, modulePart } from '../core/circuit-modules.js';
import { setModuleParts, partDef } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { circuitNets } from '../core/circuit-net.js';
import { CIRCUIT_EXAMPLES } from '../core/examples.js';
import { compile } from '../core/compile.js';
import { modulesFromLibrary } from '../core/schdoc-from-hdl.js';
import { sourcesWithDrawn } from '../core/drawn-sources.js';
import { VIEW_RE } from '../core/view-hdl.js';
import { diskStore } from './chip-equality.mjs';

const ROOT = path.join(import.meta.dirname, '..');
// an example's project as a Circuit project (no board) and its files (its HDL and its drawings, as the server reads them),
// its modules (its drawings' HDL made in memory: a bench's modules have no HDL file, #8219)
async function example(name) {
  const dir = path.join(ROOT, 'examples', name), pj = { ...JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), board: null };
  const drawings = (fs.existsSync(path.join(dir, 'src')) ? fs.readdirSync(path.join(dir, 'src')) : []).filter((f) => VIEW_RE.test(f)).map((f) => `src/${f}`);
  const files = Object.fromEntries([...pj.files.map((f) => f.path), ...drawings].map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const srcs = await sourcesWithDrawn(diskStore(dir, () => pj), name);
  return { pj, files, mods: modulesFromLibrary(compile(srcs.filter((s) => s.role !== 'sim')), { sources: files }) };
}
// (the Circuit examples with a top module, and the FPGA examples' tops: each a module chip on a breadboard)
const WANT = {
  'traffic-circuit': 'the module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs',
  'lock-circuit': 'the module safe as a chip on a breadboard, 2 clocks, 3 buttons, 4 switches, 9 LEDs',
  'gates-fpga': 'the module gates as a chip on a breadboard, 4 switches, 2 LEDs',
};

test('#7044 a module\'s bench: its module\'s chip, a part on each port bit wired to its pin, no warnings', async () => {
  // (the Circuit examples with a top: the module showcase and the lock; the others' bench their own, none made)
  assert.deepEqual((await Promise.all(CIRCUIT_EXAMPLES.map(async (n) => [n, (await example(n)).pj.top]))).filter(([, t]) => t).map(([n]) => n), ['traffic-circuit', 'lock-circuit']);
  for (const name of Object.keys(WANT)) {
    const { pj, files, mods } = await example(name);
    const r = await exampleModuleBench(pj, files);
    assert.ok(r, name);
    assert.equal(r.line, `its bench bench.circ.json: ${WANT[name]} on its ports`, name);
    const m = JSON.parse(r.text);
    setModuleParts(moduleParts(mods).defs);
    assert.deepEqual(checkCircuit(m).map((d) => `${d.severity}: ${d.message}`), [], `${name}: no errors nor warnings`);
    // (the chip: its module's part, on a full breadboard with its supply)
    const chip = m.parts.find((p) => p.type === `module:${pj.top.toLowerCase()}`);
    assert.ok(chip && m.parts.some((p) => p.type === 'breadboard-full') && m.parts.some((p) => p.type === 'supply'), name);
    // (each pin of the chip on a net with the part labelled with its port bit: a switch's, a button's, a clock's, an LED's)
    const { nets, pinNet } = circuitNets(m), def = partDef(chip.type);
    for (const q of def.pins) {
      const i = pinNet.get(`${chip.id}.${q.n}`);
      assert.ok(i != null, `${name}: ${q.name} on a net`);
      const on = nets[i].pins.map((x) => m.parts.find((p) => p.id === x.part)).filter((p) => p && p !== chip);
      assert.ok(on.some((p) => p.label === q.name), `${name}: ${q.name} reaches its part (${on.map((p) => p.label ?? p.type).join(', ')})`);
    }
  }
});

test('#7044 what drives each input and shows each output: clocks, buttons, switches, displays, LEDs', () => {
  // (a stopwatch's: its clock and tick, its rst and start, its BCD outputs on displays, its running on an LED)
  const port = (name, dir, width = 1) => ({ name, dir, width });
  const watch = { name: 'watch', ports: [port('clk', 'in'), port('rst', 'in'), port('start', 'in'), port('tick', 'in'), port('mode', 'in', 2),
    port('tenths', 'out', 4), port('secs', 'out', 4), port('running', 'out')] };
  const r = moduleBenchModel(watch);
  const m = r.model, by = (t) => m.parts.filter((p) => p.type === t).map((p) => [p.label ?? null, p.hz ?? null]);
  assert.deepEqual(by('clock'), [['clk', BENCH_HZ.clk], ['tick', BENCH_HZ.tick]]);
  assert.deepEqual(by('button').map(([l]) => l), ['rst', 'start']);
  assert.deepEqual(by('logic-switch').map(([l]) => l), ['mode[0]', 'mode[1]']);
  assert.deepEqual(by('led').map(([l]) => l), ['running']);
  assert.deepEqual(by('seg7-ca').map(([l]) => l), ['tenths', 'secs']);
  assert.equal(m.parts.filter((p) => p.type === '7447').length, 2);
  assert.equal(r.line, 'its bench bench.circ.json: the module watch as a chip on a breadboard, 2 clocks, 2 buttons, 2 switches, 1 LED, 2 displays on its ports');
  setModuleParts([modulePart(watch).def]);
  assert.deepEqual(checkCircuit(m).map((d) => d.message), []);
});

test('#7044 the lock\'s bench: its switches on its sw bits, its buttons, its LEDs on two rows', async () => {
  const l = await example('lock-circuit'), lm = JSON.parse((await exampleModuleBench(l.pj, l.files)).text);
  assert.deepEqual(lm.parts.filter((p) => p.type === 'logic-switch').map((p) => p.label), ['sw[0]', 'sw[1]', 'sw[2]', 'sw[3]']);
  assert.deepEqual(lm.parts.filter((p) => p.type === 'button').map((p) => p.label), ['rst', 'enter', 'clear']);
  assert.deepEqual([...new Set(lm.parts.filter((p) => p.type === 'led').map((p) => p.y))].length, 2, 'two rows');
  assert.equal(moduleBenchText(lm), `its bench bench.circ.json: ${WANT['lock-circuit']} on its ports`);
});

test('#7044 no bench: a port neither in nor out, no port, too many for a breadboard, no top, a board, a top that does not compile', async () => {
  assert.deepEqual(moduleBenchModel({ name: 'bus', ports: [{ name: 'd', dir: 'inout', width: 8 }] }), { error: 'bus: its port d is inout: a module part\'s pins are inputs or outputs' });
  assert.deepEqual(moduleBenchModel({ name: 'none', ports: [] }), { error: 'none: it has no port' });
  const wide = moduleBenchModel({ name: 'wide', ports: [{ name: 'a', dir: 'in', width: 16 }, { name: 'y', dir: 'out', width: 24 }] });
  assert.match(wide.error, /^wide: /);
  const { pj, files } = await example('gates-fpga');
  assert.equal(await exampleModuleBench({ ...pj, top: '' }, files), null);
  assert.equal(await exampleModuleBench({ ...pj, board: 'basys2' }, files), null);
  assert.equal(await exampleModuleBench(pj, { ...files, [pj.files[0].path]: 'entity broken is' }), null);
  assert.equal(await exampleModuleBench(null, files), null);
  // (the module parts there before kept)
  setModuleParts([{ type: 'module:kept', title: 'kept', fromModule: true, pins: [] }]);
  await exampleModuleBench(pj, files);
  assert.ok(partDef('module:kept'));
  assert.equal(partDef('module:gates') ?? null, null);
});
