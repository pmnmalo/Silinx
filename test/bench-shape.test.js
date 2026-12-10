// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project is what its bench holds (#6906's phase 1, core/bench-shape.js): its devices and its shape read from its bench;
// a device placed making a circuit a single device, a second device a multi-device project, by Change Mode's plans; one
// taken off moving no file; a second device refused in a release build.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { benchDevices, benchShape, benchChange, chipDevice, shapeOfMode } from '../core/bench-shape.js';
import { missingBench } from '../core/project-bench.js';
import { newProjectJson } from '../core/project-defaults.js';
import { modeOf } from '../core/project-mode.js';
import { setBuildChannel, buildChannel, SYSTEMS_OFF } from '../core/build-channel.js';

const ROOT = path.join(import.meta.dirname, '..');
const was = buildChannel();
after(() => setBuildChannel(was));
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
  assert.deepEqual(['circuit', 'board', 'system', 'x'].map(shapeOfMode), ['circuit', 'single', 'multi', 'single']);
});

test('#6906 a chip\'s device from the database: its family, its first speed; none in a package the database has not', () => {
  assert.deepEqual(chipDevice('chip:xc3s250e-cp132'), { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.deepEqual(chipDevice('chip:xc7s6-cpga196'), { family: 'spartan7', part: 'xc7s6', package: 'cpga196', speed: '-1' });
  assert.equal(chipDevice('chip:lfe5u-25f-cabga381').family, 'ecp5');
  assert.deepEqual([chipDevice('chip:xc3s250e-zz9'), chipDevice('fpga-basys2'), chipDevice(null)], [null, null, null]);
});

test('#6906 a circuit\'s first device: a board makes it a single device of that board; a chip of its device; a processor board refused', () => {
  setBuildChannel('dev');
  const c = { ...newProjectJson('C', { kind: 'design' }), name: 'C' }, b0 = JSON.parse(missingBench(c).text);
  const r = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'fpga')] }, { files: ['bench.circ.json'] });
  assert.deepEqual([r.from, r.to, r.added.map((d) => d.id)], ['circuit', 'single', ['F1']]);
  assert.deepEqual([modeOf(r.plan.project), r.plan.project.board, r.plan.done], ['board', 'basys2', ['its board basys2', 'its constraints file basys2/constraints/top.ucf, to be written']]);
  const u = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('U1', 'chip:xc3s250e-pq208', 'fpga')] }, { files: [] });
  assert.deepEqual([u.plan.project.board, u.plan.project.device, u.plan.project.constraints], [null, { family: 'spartan3e', part: 'xc3s250e', package: 'pq208', speed: '-4' }, 'xc3s250e/constraints/top.ucf']);
  // (a processor board: refused on a circuit holding drawings; on one holding no file, nothing to move, placed as it is,
  // #7925)
  const withDrawing = { ...c, files: [{ path: 'src/a.fsm.json', lang: 'fsm', role: 'design' }] };
  const m = benchChange(withDrawing, b0, { ...b0, parts: [...b0.parts, part('M1', 'pico')] });
  assert.equal(m.plan.error, 'Raspberry Pi Pico is a processor board: a circuit\'s drawings go to an FPGA (a processor board\'s project: New Project ▸ Single device)');
  const e = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('M1', 'pico')] });
  assert.deepEqual([e.to, e.plan.error, e.plan.moves, e.plan.done], ['single', undefined, [], []]);
  // (several devices at once on it: a multi-device project, nothing moved)
  const two = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'fpga'), part('M1', 'pico', 'pico', 40)] }, { files: ['bench.circ.json'] });
  assert.deepEqual([two.to, two.plan.error, two.plan.moves], ['multi', undefined, []]);
});

test('#6906 a second device: the project multi-device, its first device\'s files in its folder, its bench the System\'s; refused in a release', () => {
  const pj = blinky(), b0 = JSON.parse(missingBench(pj).text), b1 = { ...b0, parts: [...b0.parts, part('M1', 'pico', 'pico', 40)] };
  setBuildChannel('release');
  assert.deepEqual(benchChange(pj, b0, b1, { files: filesOf(pj) }).plan, { error: SYSTEMS_OFF });
  setBuildChannel('dev');
  const r = benchChange(pj, b0, b1, { files: filesOf(pj) });
  assert.deepEqual([r.from, r.to, r.added.map((d) => d.id)], ['single', 'multi', ['M1']]);
  assert.deepEqual(r.plan.moves, [{ from: 'constraints', to: 'fpga/constraints' }, { from: 'sim', to: 'fpga/sim' }, { from: 'src', to: 'fpga/src' }]);
  assert.deepEqual([modeOf(r.plan.project), r.plan.project.top, r.plan.write.path], ['system', '', 'bench.circ.json']);
  assert.deepEqual(JSON.parse(r.plan.write.text).parts.map((p) => [p.id, p.type, p.label]), [['F1', 'fpga-basys2', 'fpga'], ['M1', 'pico', 'pico']]);
});

test('#6906 #7925 a device taken off the bench has no plan: no file moved nor deleted (what the project is its bench\'s, format 6: test/project-format6.test.js); a device placed raises it', () => {
  setBuildChannel('dev');
  const sys = { name: 'S', profile: 'system', top: '', board: null, files: [{ path: 'fpga/src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const b3 = bench(part('F1', 'fpga-basys2', 'fpga'), part('M1', 'pico', 'pico', 40), part('M2', 'esp32-devkitc', 'esp', 80));
  const files = ['fpga/src/top.vhd', 'pico/main.py', 'esp/main.py', 'bench.circ.json'];
  for (const off of [['M2'], ['M1', 'M2'], ['F1', 'M1', 'M2']]) assert.equal(benchChange(sys, b3, { ...b3, parts: b3.parts.filter((p) => !off.includes(p.id)) }, { files }), null, off.join(', '));
  const pj = blinky(), b0 = JSON.parse(missingBench(pj).text);
  assert.equal(benchChange(pj, b0, { ...b0, parts: [] }, { files: filesOf(pj) }), null, 'a single device\'s one');
  // (an empty multi-device project: its first device placed, still one)
  assert.equal(benchChange({ ...sys, files: [] }, bench(), bench(part('F1', 'fpga-basys2', 'fpga')), { files: [] }), null);
  // (no device placed: nothing)
  assert.equal(benchChange(pj, b0, { ...b0, parts: [...b0.parts, part('S1', 'logic-switch')] }, { files: filesOf(pj) }), null);
});

// #7342: a board the user placed on an empty circuit's bench (the bench's change, the board on it already): its device's
// folder named, its part named by it, its constraints file there (one layout, #7925)
test('#7342 a board placed on an empty circuit\'s bench: its constraints in its folder, its part named by it', () => {
  const pj = { name: 'C', version: 3, profile: 'logic', kind: 'design', board: null, top: '', files: [], device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' } };
  const before = { format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'B1', type: 'breadboard-half', x: 0, y: 0 }], wires: [] };
  const after = { ...before, parts: [...before.parts, { id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga' }] };
  const on = benchChange(pj, JSON.stringify(before), after, { files: ['bench.circ.json'], generated: [] });
  assert.equal(on.plan.project.constraints, 'basys2/constraints/top.ucf');
  assert.equal(JSON.parse(on.plan.write.text).parts.find((p) => p.id === 'F1').label, 'basys2');
});

test('#7925 a bench holding no device whose project holds only Library modules (lib/): two boards placed, nothing to move, no refusal', () => {
  setBuildChannel('dev');
  const pj = { ...newProjectJson('L', { kind: 'design' }), name: 'L', files: [{ path: 'lib/bool.bool.json' }, { path: 'lib/bool.vhd' }] };
  const b0 = bench(), b1 = bench(part('F1', 'fpga-basys2', 'xc3s250e'), part('F2', 'fpga-basys2', 'F2', 80));
  const r = benchChange(pj, b0, b1, { files: ['lib/bool.bool.json', 'lib/bool.vhd', 'bench.circ.json'] });
  assert.equal(r.plan.error, undefined, r.plan.error);
  assert.deepEqual([r.to, r.plan.moves, r.devices.map((d) => d.label)], ['multi', [], ['xc3s250e', 'F2']]);
  // (a drawing of its own outside lib/: Change Mode's plan, as before, an FPGA board asked for)
  const own = { ...pj, files: [...pj.files, { path: 'src/top.sch.json' }] };
  assert.match(benchChange(own, b0, b1, { files: ['src/top.sch.json', 'bench.circ.json'] }).plan.error ?? '', /its drawings go to an FPGA board first/);
});

test('#7925 files already in a device\'s folder (basys2/src/…) have nothing to move: a processor board placed beside them, no refusal; the root\'s src/ still moved', () => {
  setBuildChannel('dev');
  const pj = { ...newProjectJson('U', { kind: 'design' }), name: 'U', files: [{ path: 'basys2/src/uart.vhd' }, { path: 'basys2/sim/tb_uart.vhd' }, { path: 'lib/x.vhd' }] };
  const b0 = bench(), b1 = bench(part('X1', 'explorer-1632', 'pic'), part('T1', 'terminal', 'term', 60));
  const r = benchChange(pj, b0, b1, { files: ['basys2/src/uart.vhd', 'basys2/sim/tb_uart.vhd', 'lib/x.vhd', 'bench.circ.json'] });
  assert.equal(r.plan.error, undefined, r.plan.error);
  assert.deepEqual(r.plan.moves, []);
  const root = { ...pj, files: [{ path: 'src/top.vhd' }] };
  assert.match(benchChange(root, b0, b1, { files: ['src/top.vhd', 'bench.circ.json'] }).plan.error ?? '', /its drawings go to an FPGA board first/);
});
