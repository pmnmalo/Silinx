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
import { moduleParts } from '../core/circuit-modules.js';
import { setModuleParts, partDef } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { circuitNets } from '../core/circuit-net.js';
import { CIRCUIT_EXAMPLES } from '../core/examples.js';
import { compile } from '../core/compile.js';
import { modulesFromLibrary } from '../core/schdoc-from-hdl.js';

const ROOT = path.join(import.meta.dirname, '..');
// an example's project as a Circuit project (no board) and its files, its modules
function example(name) {
  const dir = path.join(ROOT, 'examples', name), pj = { ...JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), board: null };
  const files = Object.fromEntries(pj.files.map((f) => [f.path, fs.readFileSync(path.join(dir, f.path), 'utf8')]));
  const srcs = pj.files.filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang)).map((f) => ({ path: f.path, lang: f.lang, text: files[f.path] }));
  return { pj, files, mods: modulesFromLibrary(compile(srcs), { sources: files }) };
}
const WANT = {
  'gates-fpga': 'the module gates as a chip on a breadboard, 4 switches, 2 LEDs',
  'breadboard-fpga': 'the module breadboard as a chip on a breadboard, 1 clock, 1 button, 1 switch, 8 LEDs',
  'traffic-circuit': 'the module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs',
  'blinky-circuit': 'the module knight as a chip on a breadboard, 2 clocks, 1 button, 11 LEDs',
  'stopwatch-circuit': 'the module stopwatch as a chip on a breadboard, 2 clocks, 2 buttons, 1 LED, 2 displays',
  'lock-circuit': 'the module safe as a chip on a breadboard, 2 clocks, 3 buttons, 4 switches, 9 LEDs',
};

test('#7044 every Circuit example\'s bench: its module\'s chip, a part on each port bit wired to its pin, no warnings', async () => {
  assert.deepEqual(Object.keys(WANT).sort(), [...CIRCUIT_EXAMPLES].sort());
  for (const name of CIRCUIT_EXAMPLES) {
    const { pj, files, mods } = example(name);
    const r = await exampleModuleBench(pj, files);
    assert.ok(r, name);
    assert.equal(r.line, `its bench bench/bench.circ.json: ${WANT[name]} on its ports`, name);
    const m = JSON.parse(r.text);
    setModuleParts(moduleParts(mods).defs);
    assert.deepEqual(checkCircuit(m).map((d) => `${d.severity}: ${d.message}`), [], `${name}: no errors nor warnings`);
    // (the chip: its module's part, across the breadboard's middle)
    const chip = m.parts.find((p) => p.type === `module:${pj.top.toLowerCase()}`);
    assert.ok(chip && m.parts.some((p) => p.type === 'breadboard-full') && m.parts.some((p) => p.type === 'supply'), name);
    // (each pin of the chip on a net with the part labelled with its port bit: a switch's, a button's, a clock's, an LED's;
    // a BCD output's bits on its 7447's inputs)
    const { nets, pinNet } = circuitNets(m), def = partDef(chip.type);
    for (const q of def.pins) {
      const i = pinNet.get(`${chip.id}.${q.n}`);
      assert.ok(i != null, `${name}: ${q.name} on a net`);
      const on = nets[i].pins.map((x) => m.parts.find((p) => p.id === x.part)).filter((p) => p && p !== chip);
      assert.ok(on.some((p) => p.label === q.name) || on.some((p) => p.type === '7447'), `${name}: ${q.name} reaches its part (${on.map((p) => p.label ?? p.type).join(', ')})`);
    }
  }
});

test('#7044 what drives each input and shows each output: clocks, buttons, switches, displays, LEDs', async () => {
  const { pj, files } = example('stopwatch-circuit');
  const m = JSON.parse((await exampleModuleBench(pj, files)).text);
  const by = (t) => m.parts.filter((p) => p.type === t).map((p) => [p.label ?? null, p.hz ?? null]);
  assert.deepEqual(by('clock'), [['clk', BENCH_HZ.clk], ['tick', BENCH_HZ.tick]]);
  assert.deepEqual(by('button').map(([l]) => l), ['rst', 'start']);
  assert.deepEqual(by('led').map(([l]) => l), ['running']);
  assert.deepEqual(by('seg7-ca').map(([l]) => l), ['tenths', 'secs']);
  assert.equal(m.parts.filter((p) => p.type === '7447').length, 2);
  // (lock-circuit's switches on its sw bits, its LEDs on two rows)
  const l = example('lock-circuit'), lm = JSON.parse((await exampleModuleBench(l.pj, l.files)).text);
  assert.deepEqual(lm.parts.filter((p) => p.type === 'logic-switch').map((p) => p.label), ['sw[0]', 'sw[1]', 'sw[2]', 'sw[3]']);
  assert.deepEqual(lm.parts.filter((p) => p.type === 'button').map((p) => p.label), ['rst', 'enter', 'clear']);
  assert.equal(moduleBenchText(lm), `its bench bench/bench.circ.json: ${WANT['lock-circuit']} on its ports`);
});

test('#7044 no bench: a port neither in nor out, no port, too many for a breadboard, no top, a board, a top that does not compile', async () => {
  assert.deepEqual(moduleBenchModel({ name: 'bus', ports: [{ name: 'd', dir: 'inout', width: 8 }] }), { error: 'bus: its port d is inout: a module part\'s pins are inputs or outputs' });
  assert.deepEqual(moduleBenchModel({ name: 'none', ports: [] }), { error: 'none: it has no port' });
  const wide = moduleBenchModel({ name: 'wide', ports: [{ name: 'a', dir: 'in', width: 16 }, { name: 'y', dir: 'out', width: 24 }] });
  assert.match(wide.error, /^wide: /);
  const { pj, files } = example('gates-fpga');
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
