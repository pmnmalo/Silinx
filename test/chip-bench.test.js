// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA example's project with no board (#6898, core/chip-bench.js): its bench the chip and around it the parts its
// top's ports need, each wired to the chip's pin its constraints give (read here from the example's UCF by a regular
// expression of the test's own), the top's levels the parts' (active high); the examples' benches checked clean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chipCircuit, chipBench, chipBenchLine, exampleChipBench, portBits, BENCH_LEVELS } from '../core/chip-bench.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { fpgaBenchPart } from '../core/project-bench.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

const ROOT = path.join(import.meta.dirname, '..');
const FPGA = ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga'];
// an example: its silinx.json and its files (its sources', its constraints')
function example(name) {
  const dir = path.join(ROOT, 'examples', name), pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const files = {};
  for (const f of [...pj.files.map((x) => x.path), pj.constraints]) { try { files[f] = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { /* none */ } }
  return { pj: { ...pj, board: null }, files };
}
// the UCF's LOCs, read by the test: { 'sw<0>': 'P11' }
const locsOf = (text) => Object.fromEntries([...text.matchAll(/^NET\s+"([^"]+)"\s+LOC\s*=\s*"([^"]+)"/gm)].map((m) => [m[1], m[2]]));
// the chip's pin's name on each part's pin's net: { 'S1.1': 'P11' }
function chipPinsOf(m) {
  const { nets, pinNet } = circuitNets(m), out = {};
  for (const p of m.parts.filter((q) => q.id !== 'U1')) {
    for (const [k, i] of pinNet) {
      if (!k.startsWith(`${p.id}.`)) continue;
      const chip = nets[i].pins.filter((q) => q.part === 'U1').map((q) => q.name);
      if (chip.length) out[k] = chip.join('/');
    }
  }
  return out;
}
const netOf = (m, ref) => { const { nets, pinNet } = circuitNets(m); return nets[pinNet.get(ref)].pins.map((q) => `${q.part}.${q.name}`).sort(); };

test('#6898 portBits: a scalar its name; a bus its bits, lsb first, in the constraints\' and the circuit\'s names', () => {
  assert.deepEqual(portBits({ name: 'clk', width: 1, msb: null, lsb: null }), [{ key: 'clk', label: 'clk' }]);
  assert.deepEqual(portBits({ name: 'sw', width: 2, msb: 1, lsb: 0 }), [{ key: 'sw<0>', label: 'sw[0]' }, { key: 'sw<1>', label: 'sw[1]' }]);
  assert.deepEqual(portBits({ name: 'x', width: 2, msb: 2, lsb: 3 }).map((b) => b.label), ['x[2]', 'x[3]']);
});

test('#6898 blinky with no board: a clock, its switches, its buttons from +5 V with their pull-downs, its LEDs to GND, four displays; each on the pin its UCF gives; the top active high', async () => {
  const { pj, files } = example('blinky-fpga');
  const r = await exampleChipBench(pj, files);
  const m = JSON.parse(r.text), ucf = locsOf(files[pj.constraints]);
  assert.equal(r.line, 'its bench bench.circ.json: the XC3S250E CP132 and around it 19 part(s) on its ports, as a board would give them');
  assert.deepEqual(r.unwired, []);
  assert.deepEqual(m.parts.map((p) => [p.type, p.label ?? null]), [['chip:xc3s250e-cp132', 'fpga'], ['supply', null], ['clock', 'clk'],
    ...[0, 1, 2, 3].map((i) => ['logic-switch', `sw[${i}]`]), ['button', 'btn[0]'], ['pull-down', null], ['button', 'btn[1]'], ['pull-down', null],
    ['supply', null], ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ['led', `led[${i}]`]), ...[0, 1, 2, 3].map((i) => ['seg7-ca', `digit${i}`])]);
  const on = chipPinsOf(m), id = (label) => m.parts.find((p) => p.label === label).id;
  // (each input's and LED's pin on its LOC's)
  assert.equal(on[`${id('clk')}.1`], ucf.clk);
  for (let i = 0; i < 4; i++) assert.equal(on[`${id(`sw[${i}]`)}.1`], ucf[`sw<${i}>`]);
  for (let i = 0; i < 2; i++) assert.equal(on[`${id(`btn[${i}]`)}.2`], ucf[`btn<${i}>`]);
  for (let i = 0; i < 8; i++) assert.equal(on[`${id(`led[${i}]`)}.1`], ucf[`led<${i}>`]);
  // (every digit's a…g on seg<0>…seg<6>, its DP on dp, its common on its an)
  const SEG = { a: 7, b: 6, c: 4, d: 2, e: 1, f: 9, g: 10 };
  for (let k = 0; k < 4; k++) {
    Object.values(SEG).forEach((n, s) => assert.equal(on[`${id(`digit${k}`)}.${n}`], ucf[`seg<${s}>`], `digit${k} ${n}`));
    assert.equal(on[`${id(`digit${k}`)}.5`], ucf.dp);
    assert.equal(on[`${id(`digit${k}`)}.8`], ucf[`an<${k}>`]);
  }
  // (from left to right, the highest digit first, digit 0 the rightmost, as on a board, #11256; all on one row)
  const shown = m.parts.filter((p) => p.type === 'seg7-ca').sort((a, b) => a.x - b.x);
  assert.deepEqual([shown.map((p) => p.label), new Set(shown.map((p) => p.y)).size], [['digit3', 'digit2', 'digit1', 'digit0'], 1]);
  // (a button's other side on +5 V, its pull-down on the chip's; an LED's cathode on GND)
  assert.deepEqual(netOf(m, `${id('btn[0]')}.1`), ['B1.1', 'B2.1', 'P1.+']);
  assert.ok(netOf(m, `${id('btn[0]')}.2`).includes('R1.out'));
  assert.deepEqual(netOf(m, `${id('led[0]')}.2`), [...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `D${i}.K`), 'P2.-'].sort());
  assert.deepEqual(checkCircuit(m), []);
  // (its top's levels the parts', active high)
  assert.equal(r.top.path, 'src/top.vhd');
  for (const [n, v] of Object.entries(BENCH_LEVELS)) assert.match(r.top.text, new RegExp(`${n}\\s*: boolean := ${v};?`));
  // (nothing else changed: its comments' columns kept)
  const levels = (t) => t.replace(/((?:BTN|SW|AN)_LOW\s*): boolean := (?:true|false)/g, '$1: boolean := X').replace(/ +/g, ' ');
  assert.equal(levels(r.top.text), levels(files['src/top.vhd']));
});

test('#6898 gates: its switches and LEDs alone, no supply for buttons, its top as it is (no generics)', async () => {
  const { pj, files } = example('gates-fpga');
  const r = await exampleChipBench(pj, files), m = JSON.parse(r.text);
  assert.deepEqual(m.parts.map((p) => p.type), ['chip:xc3s250e-cp132', ...Array(4).fill('logic-switch'), 'supply', 'led', 'led']);
  assert.equal(r.top, null);
  assert.deepEqual(checkCircuit(m), []);
});

test('#6898 every FPGA example with no board: every port on its pin, the bench clean', async () => {
  for (const ex of FPGA) {
    const { pj, files } = example(ex), r = await exampleChipBench(pj, files);
    assert.ok(r, ex);
    assert.deepEqual(r.unwired, [], ex);
    assert.deepEqual(checkCircuit(JSON.parse(r.text)), [], ex);
  }
});

test('#6898 another package: the parts placed, none wired, each said', () => {
  const chip = fpgaBenchPart(null, { part: 'xc3s250e', package: 'pq208' });
  const ports = [{ name: 'sw', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'led', dir: 'out', width: 1, msb: null, lsb: null }];
  const r = chipBench({ top: 'top', preferredLanguage: 'vhdl' }, chip, ports, { assignments: { 'sw<0>': { loc: 'B8' }, 'sw<1>': { loc: 'L3' }, led: { loc: 'M5' } } });
  assert.deepEqual(r.unwired, ['sw[0]', 'sw[1]', 'led']);
  assert.equal(r.line, 'its bench bench.circ.json: the XC3S250E PQ208 and around it 3 part(s) on its ports, as a board would give them; not wired, its constraints placing them on no pin of the XC3S250E PQ208 (an example\'s pins are its own board\'s device\'s): sw[0], sw[1], led; place them in I/O Pin Planning, then wire them to the chip\'s pins');
  // (a QFP's pins by its own names: P1… wired)
  const q = chipCircuit(chip, ports, { 'sw<0>': 'P2', 'sw<1>': 'p3', led: 'P200' });
  assert.deepEqual(q.unwired, []);
  assert.deepEqual(Object.values(chipPinsOf({ parts: q.parts, wires: q.wires })).sort(), ['P2', 'P200', 'P3']);
});

test('#6898 none made: a board\'s project, a Circuit project, a top that does not elaborate, no chip', async () => {
  const { pj, files } = example('blinky-fpga');
  assert.equal(await exampleChipBench({ ...pj, board: 'basys2' }, files), null);
  assert.equal(await exampleChipBench({ ...pj, kind: 'design' }, files), null);
  assert.equal(await exampleChipBench({ ...pj, top: 'nothing' }, files), null);
  assert.equal(await exampleChipBench({ ...pj, device: { ...pj.device, package: 'xx1' } }, files), null);
  assert.equal(chipBench(pj, null, [{ name: 'a', dir: 'in' }], null), null);
});

test('#6898 the browser edition\'s New Project: the same bench and top as the server\'s; another package\'s parts not wired; a board\'s its board', async () => {
  const { pj, files } = example('blinky-fpga'), ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/blinky-fpga/silinx.json'), 'utf8'));
  const store = browserStore(memStorage()), ops = projectOps(() => store, { 'blinky-fpga': { json: ex, files } });
  await ops.create({ name: 'WebChip', template: 'blinky-fpga', board: null });
  const made = (await store.load('WebChip')).files, want = await exampleChipBench(pj, files);
  // (its device's settings on its chip's part, #7191: else the server's bench)
  const { module, constraints, lang, vhdlStandard, ...chip } = JSON.parse(made['bench.circ.json']).parts[0];
  // (its files in its device's folder, xc3s250e/, its part named by it: one layout, #7925)
  assert.deepEqual([module, constraints, lang, vhdlStandard], ['top', 'xc3s250e/constraints/top.ucf', 'vhdl', '2008']);
  const w = JSON.parse(want.text);
  assert.deepEqual({ ...JSON.parse(made['bench.circ.json']), parts: [chip, ...JSON.parse(made['bench.circ.json']).parts.slice(1)] }, { ...w, parts: [{ ...w.parts[0], label: 'xc3s250e' }, ...w.parts.slice(1)] });
  assert.equal(made['xc3s250e/src/top.vhd'], want.top.text);
  // (the XC4VLX15 FF676, its pins UG075's, #11180)
  await ops.create({ name: 'WebChipPq', template: 'blinky-fpga', board: null, device: { family: 'virtex4', part: 'xc4vlx15', package: 'ff676', speed: '-10' } });
  const pq = JSON.parse((await store.load('WebChipPq')).files['bench.circ.json']);
  assert.equal(pq.parts[0].type, 'chip:xc4vlx15-ff676');
  assert.deepEqual(checkCircuit(pq), []);
  await ops.create({ name: 'WebBoard', template: 'blinky-fpga' });
  assert.deepEqual(JSON.parse((await store.load('WebBoard')).files['bench.circ.json']).parts.map((p) => p.type), ['fpga-basys2']);
});

// #8049 (Pedro: "gates-fpga with some FPGA is not creating the wiring"): a bare chip's bench wires each switch and LED to
// the pin the project's constraints give it, the LEDs' cathodes on GND; on the example's own device (XC3S250E CP132) every
// part wired; on another package whose pins Silinx knows (XC6SLX9 TQG144: its device description's; XC6SLX4 CPG196: its
// board's, the Cmod S6's) Silinx chooses free I/O pins, writes them to its constraints and wires them (Pedro: "Make the
// default pin assignment on packages Silinx knows"; the CPG196's its package file's since #8120, the XC3S250E PQ208's
// since #8212: its inputs on its input-only pins first); on a package it knows not (the XC4VLX25 FF676, which it offers not, #11180) the example's pins (the
// Basys2's) are not its, so its parts are placed, none wired but the LEDs' GND, and the line says why and what to do
const SW_LED = ['S1.1', 'S2.1', 'S3.1', 'S4.1', 'D1.1', 'D2.1'];
test('#8049 a bare chip\'s bench: wired from its constraints on the example\'s device, from Silinx\'s pins on a package it knows, said on one it knows not', async () => {
  const { pj, files } = example('gates-fpga'), ucf = locsOf(files[pj.constraints]);
  const cp = JSON.parse((await exampleChipBench(pj, files, { from: pj.device })).text);
  const pins = chipPinsOf(cp);
  assert.deepEqual(SW_LED.map((k) => pins[k]), [ucf['sw<0>'], ucf['sw<1>'], ucf['sw<2>'], ucf['sw<3>'], ucf['led<0>'], ucf['led<1>']]);
  // (each LED's cathode on the supply's GND)
  for (const d of ['D1', 'D2']) assert.ok(netOf(cp, `${d}.2`).includes('P1.-'), netOf(cp, `${d}.2`).join());
  // a package Silinx knows: its pins chosen, written to the constraints (the example's path, in the device's format), wired
  for (const [device, want] of [
    [{ family: 'spartan6', part: 'xc6slx9', package: 'tqg144', speed: '-2' }, ['P1', 'P2', 'P5', 'P6', 'P7', 'P8']],
    [{ family: 'spartan6', part: 'xc6slx4', package: 'cpg196', speed: '-2' }, ['A2', 'A3', 'A4', 'A5', 'A6', 'A7']],
    [{ family: 'spartan3e', part: 'xc3s250e', package: 'pq208', speed: '-4' }, ['P6', 'P14', 'P20', 'P26', 'P2', 'P3']],
  ]) {
    const r = await exampleChipBench({ ...pj, device }, files, { from: pj.device }), m = JSON.parse(r.text);
    const title = `${device.part.toUpperCase()} ${device.package.toUpperCase()}`;
    assert.deepEqual([m.parts[0].type, r.unwired], [`chip:${device.part}-${device.package}`, []]);
    assert.deepEqual(SW_LED.map((k) => chipPinsOf(m)[k]), want);
    assert.equal(r.constraints.path, pj.constraints);
    assert.deepEqual(locsOf(r.constraints.text), { 'sw<0>': want[0], 'sw<1>': want[1], 'sw<2>': want[2], 'sw<3>': want[3], 'led<0>': want[4], 'led<1>': want[5] });
    assert.match(r.constraints.text, new RegExp(`^# Pins chosen by Silinx for top 'gates' on the ${title} with no board`));
    assert.equal(r.line, `its bench bench.circ.json: the ${title} and around it 6 part(s) on its ports, as a board would give them; its pins chosen by Silinx among the ${title}'s free I/O pins (the example's are its own board's device's), written to its constraints: change them in I/O Pin Planning`);
    assert.deepEqual(checkCircuit(m), []);
  }
  // a package Silinx knows not: the example's pins not its package's
  const s6 = { ...pj, device: { family: 'virtex4', part: 'xc4vlx25', package: 'ff676', speed: '-10' } };
  const r = await exampleChipBench(s6, files, { from: pj.device }), m = JSON.parse(r.text);
  assert.equal(m.parts[0].type, 'chip:xc4vlx25-ff676');
  assert.deepEqual([chipPinsOf(m), r.unwired, r.constraints], [{}, ['sw[0]', 'sw[1]', 'sw[2]', 'sw[3]', 'led[0]', 'led[1]'], undefined]);
  for (const d of ['D1', 'D2']) assert.ok(netOf(m, `${d}.2`).includes('P1.-'));
  assert.equal(r.line, 'its bench bench.circ.json: the XC4VLX25 FF676 and around it 6 part(s) on its ports, as a board would give them; not wired, its constraints placing them on no pin of the XC4VLX25 FF676 (an example\'s pins are its own board\'s device\'s): sw[0], sw[1], sw[2], sw[3], led[0], led[1]; place them in I/O Pin Planning, then wire them to the chip\'s pins');
  // its own package's constraints (the CPG196's): wired to them
  const s4 = { ...pj, device: { family: 'spartan6', part: 'xc6slx4', package: 'cpg196', speed: '-2' } };
  const own = { 'sw<0>': 'C1', 'sw<1>': 'D1', 'sw<2>': 'E1', 'sw<3>': 'F1', 'led<0>': 'N4', 'led<1>': 'P4' };
  const ports = [{ name: 'sw', dir: 'in', width: 4, msb: 3, lsb: 0 }, { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 }];
  const w = chipBench(s4, fpgaBenchPart(null, s4.device), ports, { assignments: Object.fromEntries(Object.entries(own).map(([k, loc]) => [k, { loc }])) });
  assert.deepEqual(w.unwired, []);
  assert.deepEqual(SW_LED.map((k) => chipPinsOf(JSON.parse(w.text))[k]), Object.values(own));
  assert.deepEqual(checkCircuit(JSON.parse(w.text)), []);
});

// #8120 (Pedro: lock-fpga on a bare XC6SLX4 CPG196: its inputs wired to the chip, its 8 LEDs and four digits not): the
// package's six pins Silinx knew (the Cmod S6's) taken by the inputs, the outputs had none; now every port on a pin of the
// chip, the clock on the Cmod S6's oscillator's pin; a package whose known pins run out said so, not its constraints
test('#8120 lock-fpga on a bare XC6SLX4 CPG196: every part on its ports wired to the chip; pins run out said as such', async () => {
  const { pj, files } = example('lock-fpga');
  const device = { family: 'spartan6', part: 'xc6slx4', package: 'cpg196', speed: '-2' };
  const r = await exampleChipBench({ ...pj, device }, files, { from: pj.device }), m = JSON.parse(r.text);
  assert.deepEqual(r.unwired, []);
  const on = chipPinsOf(m), locs = locsOf(r.constraints.text);
  // (each LED's anode and each digit's common on the chip's pin its constraints give its port)
  for (let i = 0; i < 8; i++) assert.equal(on[`D${i + 1}.1`], locs[`led<${i}>`], `led<${i}>`);
  for (let k = 0; k < 4; k++) assert.equal(on[`DS${k + 1}.8`], locs[`an<${k}>`], `an<${k}>`);
  assert.equal(on['DS1.7'], locs['seg<0>']);
  assert.equal(locs.clk, 'N8');
  assert.equal(Object.keys(locs).length, 28);
  assert.equal(new Set(Object.values(locs)).size, 28);
  assert.deepEqual(checkCircuit(m), []);
  assert.doesNotMatch(r.line, /not wired/);
  // (a package whose known pins run out, its pins chosen by Silinx: the line says so, and which pins Silinx knows; the
  // constraints' text tells it, as the wizard and the MCP read it again)
  const bare = { ...m, wires: [] };
  assert.match(chipBenchLine(bare, r.constraints.text), /; not wired, the 106 pin\(s\) Silinx knows of the XC6SLX4 CPG196 \(its package file's\) all taken: clk, sw\[0\], .*; its pins chosen by Silinx/);
  // (the Papilio One's VQ100, a package Silinx knew by its board only until #8212, by its package file: its 66 pins, 7 of
  // them input only)
  const vq = JSON.parse(chipBench({ device: { part: 'xc3s500e', package: 'vq100' }, top: 'top' }, { id: 'U1', type: 'chip:xc3s500e-vq100', x: 0, y: 0 }, [{ name: 'led', dir: 'out', width: 1 }], null).text);
  assert.match(chipBenchLine(vq, '# Pins chosen by Silinx for top'), /not wired, the 66 pin\(s\) Silinx knows of the XC3S500E VQ100 \(its package file's\) all taken: led;/);
  const ice = JSON.parse(chipBench({ device: { part: 'ice40up5k', package: 'sg48' }, top: 'top' }, { id: 'U1', type: 'chip:ice40up5k-sg48', x: 0, y: 0 }, [{ name: 'led', dir: 'out', width: 1 }], null).text);
  assert.match(chipBenchLine(ice, '# Pins chosen by Silinx for top'), /not wired, the 39 pin\(s\) Silinx knows of the ICE40UP5K SG48 \(its package file's\) all taken: led;/);
  // (not chosen by Silinx: its constraints' pins not the chip's, as before)
  assert.match(chipBenchLine(bare), /not wired, its constraints placing them on no pin of the XC6SLX4 CPG196/);
});

// #8077 / #8123: blinky on a bare XC7A35T CPG236 (the Basys 3's package): its clock was unwired, the chip drawn as a 16 by
// 16 grid with no W5; now drawn with its own balls, its pins Xilinx's package file's, its clock on the Basys 3's W5
test('#8077 blinky on a bare XC7A35T CPG236: its clock wired to W5, every part on its ports wired, its XDC Silinx\'s pins', async () => {
  const { pj, files } = example('blinky-fpga');
  const device = { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' };
  const r = await exampleChipBench({ ...pj, device }, files, { from: pj.device }), m = JSON.parse(r.text);
  assert.deepEqual(r.unwired, []);
  const on = chipPinsOf(m), id = (label) => m.parts.find((p) => p.label === label).id;
  assert.equal(on[`${id('clk')}.1`], 'W5');
  const { readPins } = await import('../core/constraints-format.js');
  const locs = Object.fromEntries(Object.entries(readPins(device, r.constraints.text).assignments).map(([k, v]) => [k, v.loc]));
  assert.equal(locs.clk, 'W5');
  assert.equal(new Set(Object.values(locs)).size, Object.keys(locs).length);
  assert.equal(on[`${id('led[0]')}.1`], locs['led<0>']);
  assert.deepEqual(checkCircuit(m), []);
  assert.doesNotMatch(r.line, /not wired/);
});

// #8124: blinky on a bare GateMate CCGM1A1 FBGA324: its parts placed, none wired (its board's pins named by function, its
// chip's balls by their grid names); now its pins Cologne Chip's, by function, its chip's balls so named, every part wired
test('#8124 blinky on a bare GateMate CCGM1A1: every part on its ports wired, its clock on CLK0\'s IO_SB_A8, its CCF Silinx\'s pins', async () => {
  const { pj, files } = example('blinky-fpga');
  const device = { family: 'gatemate', part: 'ccgm1a1', package: 'fbga324', speed: '' };
  const r = await exampleChipBench({ ...pj, device }, files, { from: pj.device }), m = JSON.parse(r.text);
  assert.deepEqual(r.unwired, []);
  const on = chipPinsOf(m), id = (label) => m.parts.find((p) => p.label === label).id;
  assert.equal(on[`${id('clk')}.1`], 'IO_SB_A8');
  const { readPins } = await import('../core/constraints-format.js');
  const locs = Object.fromEntries(Object.entries(readPins(device, r.constraints.text).assignments).map(([k, v]) => [k, v.loc]));
  assert.equal(locs.clk, 'IO_SB_A8');
  assert.ok(Object.values(locs).every((p) => /^IO_[NESW][A-C]_[AB]\d$/.test(p) && !/^IO_WA_/.test(p)), Object.values(locs).join(' '));
  assert.equal(on[`${id('led[0]')}.1`], locs['led<0>']);
  assert.deepEqual(checkCircuit(m), []);
  assert.doesNotMatch(r.line, /not wired/);
});
