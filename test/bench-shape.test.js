// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project is what its bench holds (#6906's phase 1, core/bench-shape.js): its devices and its shape read from its bench;
// a device placed making a circuit a single device, a second device a multi-device project, no file moved (#7925 A3: a first
// FPGA's folder and constraints file named on its part, no top, the bench's own modules where they are); one taken off
// moving no file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { benchDevices, benchShape, benchChange, benchChangeText, chipDevice } from '../core/bench-shape.js';
import { missingBench } from '../core/project-bench.js';
import { newProjectJson } from '../core/project-defaults.js';

const ROOT = path.join(import.meta.dirname, '..');
const part = (id, type, label = null, x = 0) => ({ id, type, x, y: 0, ...(label ? { label } : {}) });
const bench = (...parts) => ({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] });
const blinky = () => ({ ...JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/blinky-fpga/silinx.json'), 'utf8')), name: 'Bl' });
const filesOf = (pj) => [...pj.files.map((f) => f.path), pj.constraints, 'bench.circ.json', 'src/speed_ctrl.asm.json'];

test('#6906 a bench\'s devices and its shape: none a circuit, one a single device, two or an instrument multi', () => {
  assert.deepEqual(benchDevices(bench(part('BB1', 'breadboard-half'), part('P1', 'supply'))), []);
  assert.equal(benchShape(bench(part('BB1', 'breadboard-half'))), 'circuit');
  assert.deepEqual(benchDevices(bench(part('F1', 'fpga-basys2', 'fpga'), part('U1', 'chip:xc3s250e-cp132', 'u'), part('M1', 'pico'), part('T1', 'terminal')))
    .map((d) => [d.id, d.kind, d.board]), [['F1', 'fpga', 'basys2'], ['U1', 'chip', null], ['M1', 'mcu', 'pico'], ['T1', 'instrument', null]]);
  assert.equal(benchShape(bench(part('F1', 'fpga-basys2'))), 'single');
  assert.equal(benchShape(bench(part('U1', 'chip:xc3s250e-pq208'))), 'single');
  assert.equal(benchShape(bench(part('F1', 'fpga-basys2'), part('M1', 'pico'))), 'multi');
  assert.equal(benchShape(JSON.stringify(bench(part('F1', 'fpga-basys2'), part('T1', 'terminal')))), 'multi');
  // (its text that does not read: no device)
  assert.deepEqual([benchDevices('{'), benchShape('{')], [[], 'circuit']);
});

test('#6906 a chip\'s device from the database: its family, its first speed; none in a package the database has not', () => {
  assert.deepEqual(chipDevice('chip:xc3s250e-cp132'), { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.deepEqual(chipDevice('chip:xc7s6-cpga196'), { family: 'spartan7', part: 'xc7s6', package: 'cpga196', speed: '-1' });
  assert.equal(chipDevice('chip:lfe5u-25f-cabga381').family, 'ecp5');
  assert.deepEqual([chipDevice('chip:xc3s250e-zz9'), chipDevice('fpga-basys2'), chipDevice(null)], [null, null, null]);
});

const label = (r, id) => JSON.parse(r.plan.write.text).parts.find((p) => p.id === id);

test('#6906 #7925 a circuit\'s first device: an FPGA board its folder and its constraints file named on its part, no top, nothing moved; a chip of its device; a processor board placed as it is', () => {
  const c = { ...newProjectJson('C', { start: 'circuit' }), name: 'C' }, b0 = JSON.parse(missingBench(c).text);
  const r = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'fpga')] }, { files: ['bench.circ.json'] });
  assert.deepEqual([r.from, r.to, r.added.map((d) => d.id), r.plan.moves, r.plan.project], ['circuit', 'single', ['F1'], [], c]);
  const f1 = label(r, 'F1');
  assert.deepEqual([f1.label, f1.constraints, f1.module], ['basys2', 'basys2/constraints/top.ucf', undefined]);
  assert.deepEqual(r.plan.done, ['its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)']);
  assert.equal(benchChangeText('C', r), 'C: on its bench now: Digilent Basys2 (basys2).\n  its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)');
  // (a chip: named by its part, its constraints its family's format)
  const u = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('U1', 'chip:xc3s250e-pq208', 'fpga')] }, { files: [] });
  assert.deepEqual([label(u, 'U1').label, label(u, 'U1').constraints], ['xc3s250e', 'xc3s250e/constraints/top.ucf']);
  // (a name taken at the root: the next free one, the root's entries never moved)
  const t = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2')] }, { files: ['basys2/notes.txt', 'bench.circ.json'] });
  assert.deepEqual([label(t, 'F1').label, t.plan.moves], ['basys2_2', []]);
  // (a processor board: placed as it is on a circuit holding drawings too, the drawings the bench's, #7925 A3)
  const withDrawing = { ...c, files: [{ path: 'src/a.fsm.json', lang: 'fsm', role: 'design' }] };
  const m = benchChange(withDrawing, b0, { ...b0, parts: [...b0.parts, part('M1', 'pico')] }, { files: ['src/a.fsm.json', 'bench.circ.json'] });
  assert.deepEqual([m.to, m.plan.error, m.plan.moves, m.plan.write, m.plan.done], ['single', undefined, [], null, []]);
  // (several devices at once on it: a multi-device project, nothing moved)
  const two = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'fpga'), part('M1', 'pico', 'pico', 40)] }, { files: ['bench.circ.json'] });
  assert.deepEqual([two.to, two.plan.error, two.plan.moves, two.plan.write], ['multi', undefined, [], null]);
});

test('#7925 A3 a circuit\'s drawings stay at the root when its first FPGA is placed: the bench\'s own modules, its top the bench\'s', () => {
  const c = { ...newProjectJson('D', { start: 'circuit' }), name: 'D', top: 'traffic', files: [{ path: 'src/traffic.fsm.json', lang: 'fsm', role: 'design' }, { path: 'src/traffic.vhd', lang: 'vhdl', role: 'design' }] };
  const b0 = { ...JSON.parse(missingBench(c).text), module: 'traffic' };
  const r = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-nexys2', 'fpga')] }, { files: ['src/traffic.fsm.json', 'src/traffic.vhd', 'bench.circ.json'] });
  assert.deepEqual([r.plan.moves, r.plan.project.files.map((f) => f.path)], [[], ['src/traffic.fsm.json', 'src/traffic.vhd']]);
  const w = JSON.parse(r.plan.write.text);
  assert.deepEqual([w.module, label(r, 'F1').label, label(r, 'F1').module ?? null], ['traffic', 'nexys2', null]);
});

test('#7570 #7925 a device placed again whose folder holds its sources: that folder its own, its constraints file named again when it is there', () => {
  const c = { ...newProjectJson('A', { start: 'circuit' }), name: 'A' }, b0 = JSON.parse(missingBench(c).text);
  const files = ['basys2/src/top.vhd', 'basys2/constraints/top.ucf', 'bench.circ.json'];
  const r = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'fpga')] }, { files });
  assert.deepEqual([label(r, 'F1').label, label(r, 'F1').constraints, r.plan.done], ['basys2', 'basys2/constraints/top.ucf', []]);
  // (its label its folder's already, no constraints there: nothing to write)
  const same = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'basys2')] }, { files: ['basys2/src/top.vhd', 'bench.circ.json'] });
  assert.equal(same.plan.write, null);
});

test('#6906 #7925 a second device: the project multi-device, no file moved', () => {
  const pj = blinky(), b0 = JSON.parse(missingBench(pj).text), b1 = { ...b0, parts: [...b0.parts, part('M1', 'pico', 'pico', 40)] };
  const r = benchChange(pj, b0, b1, { files: filesOf(pj) });
  assert.deepEqual([r.from, r.to, r.added.map((d) => d.id), r.plan.moves, r.plan.write, r.plan.project], ['single', 'multi', ['M1'], [], null, pj]);
  assert.deepEqual(r.devices.map((d) => [d.id, d.type, d.label]), [['F1', 'fpga-basys2', 'fpga'], ['M1', 'pico', 'pico']]);
});
test('#6906 #7925 a device taken off the bench has no plan: no file moved nor deleted (what the project is its bench\'s, format 6: test/project-format6.test.js); a device placed raises it', () => {
  const sys = { name: 'S', profile: 'system', top: '', board: null, files: [{ path: 'fpga/src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const b3 = bench(part('F1', 'fpga-basys2', 'fpga'), part('M1', 'pico', 'pico', 40), part('M2', 'esp32-devkitc', 'esp', 80));
  const files = ['fpga/src/top.vhd', 'pico/main.py', 'esp/main.py', 'bench.circ.json'];
  for (const off of [['M2'], ['M1', 'M2'], ['F1', 'M1', 'M2']]) assert.equal(benchChange(sys, b3, { ...b3, parts: b3.parts.filter((p) => !off.includes(p.id)) }, { files }), null, off.join(', '));
  const pj = blinky(), b0 = JSON.parse(missingBench(pj).text);
  assert.equal(benchChange(pj, b0, { ...b0, parts: [] }, { files: filesOf(pj) }), null, 'a single device\'s one');
  // (a bench holding no device, whatever its description said: its first FPGA its folder, no type of project, #7925 A3)
  assert.equal(label(benchChange({ ...sys, files: [] }, bench(), bench(part('F1', 'fpga-basys2', 'fpga')), { files: [] }), 'F1').label, 'basys2');
  // (no device placed: nothing)
  assert.equal(benchChange(pj, b0, { ...b0, parts: [...b0.parts, part('S1', 'logic-switch')] }, { files: filesOf(pj) }), null);
});

test('#7925 a bench holding no device whose project holds only Library modules, or files in a device\'s folder: devices placed, nothing moved', () => {
  const pj = { ...newProjectJson('L', { start: 'circuit' }), name: 'L', files: [{ path: 'lib/bool.bool.json' }, { path: 'lib/bool.vhd' }, { path: 'basys2/src/uart.vhd' }] };
  const b1 = bench(part('F1', 'fpga-basys2', 'xc3s250e'), part('X1', 'explorer-1632', 'pic', 80), part('T1', 'terminal', 'term', 160));
  const r = benchChange(pj, bench(), b1, { files: ['lib/bool.bool.json', 'lib/bool.vhd', 'basys2/src/uart.vhd', 'bench.circ.json'] });
  assert.deepEqual([r.to, r.plan.error, r.plan.moves, r.devices.map((d) => d.label)], ['multi', undefined, [], ['xc3s250e', 'pic', 'term']]);
});

test('#11289 the first FPGA of a bench placed with a name keeps it: its folder, its constraints file; the names placing gives are its board\'s', () => {
  const c = { ...newProjectJson('A', { start: 'circuit' }), name: 'A' }, b0 = JSON.parse(missingBench(c).text);
  const place = (type, name, ctx = {}) => benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', type, name)] }, { files: ['bench.circ.json'], ...ctx });
  const got = (r) => [label(r, 'F1').label, label(r, 'F1').constraints];
  assert.deepEqual(got(place('fpga-basys2', 'aa')), ['aa', 'aa/constraints/top.ucf']);
  assert.deepEqual(place('fpga-basys2', 'aa').plan.done, ['its folder aa/, its constraints file aa/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)']);
  for (const n of ['fpga', 'fpga2', 'basys2', null]) assert.deepEqual(got(place('fpga-basys2', n)), ['basys2', 'basys2/constraints/top.ucf'], String(n));
  // (asked for by the user, any name)
  assert.deepEqual(got(place('fpga-basys2', 'fpga', { named: ['F1'] })), ['fpga', 'fpga/constraints/top.ucf']);
  assert.deepEqual(got(place('chip:xc3s250e-pq208', 'c1', { named: ['F1'] })), ['c1', 'c1/constraints/top.ucf']);
  // (its board's folder's sources are not its own)
  assert.deepEqual(got(place('fpga-basys2', 'aa', { files: ['basys2/src/top.vhd', 'bench.circ.json'] })), ['aa', 'aa/constraints/top.ucf']);
});
