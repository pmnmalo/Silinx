// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Each device's files in its own folder (#6906's phase 3, #7013, core/device-folder.js): the folder named by the device's
// name on the bench, by default its board's id (a second copy _2, a chip its part); a single device's project of before
// moved into it, its list, constraints and drawings' links following, its bench's part named by it; a circuit, a
// multi-device project and a device already in its folder left as they are. Checked on every example.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { folderBase, deviceFolderName, singleDeviceLayout, folderForTarget, renamedBenchDevice, renamedBenchPaths, folderMovedLine, firstDeviceLabelled } from '../core/device-folder.js';
import { missingBench } from '../core/project-bench.js';
import { benchDevices } from '../core/bench-shape.js';
import { VIEW_RE } from '../core/view-hdl.js';

const ROOT = path.join(import.meta.dirname, '..');
const BENCH = 'bench.circ.json';
const part = (id, type, label = null) => ({ id, type, x: 0, y: 0, ...(label ? { label } : {}) });
const bench = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] });

// an example as a project opens it: its paths, its JSON files' texts, its bench made when it has none (#6834)
function example(name) {
  const dir = path.join(ROOT, 'examples', name), files = [];
  const walk = (p, r) => { for (const x of fs.readdirSync(p, { withFileTypes: true })) { const rr = r ? `${r}/${x.name}` : x.name; if (x.isDirectory()) walk(path.join(p, x.name), rr); else files.push(rr); } };
  walk(dir, '');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const texts = Object.fromEntries(files.filter((f) => f.endsWith('.json')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const mb = missingBench(pj, files);
  if (mb) { files.push(mb.path); texts[mb.path] = mb.text; }
  return { pj, files, texts };
}

test('#7013 a device folder\'s name: its board\'s id as an identifier, a second copy _2, a chip its part', () => {
  assert.equal(folderBase('basys2'), 'basys2');
  assert.equal(folderBase('arduino-uno'), 'arduino_uno');
  assert.equal(folderBase('nexys2-1200'), 'nexys2_1200');
  assert.equal(folderBase('7seg'), 'device_7seg');
  assert.equal(folderBase(''), 'device');
  assert.equal(folderBase(null), 'device');
  assert.equal(deviceFolderName({ type: 'fpga-basys2', board: 'basys2' }), 'basys2');
  assert.equal(deviceFolderName({ type: 'fpga-basys2', board: 'basys2' }, ['Basys2']), 'basys2_2', 'taken in any case');
  assert.equal(deviceFolderName({ type: 'fpga-basys2', board: 'basys2' }, ['basys2', 'basys2_2']), 'basys2_3');
  // (a chip whose name were the root's build/ or labs/ given the next free one, #8610)
  assert.equal(deviceFolderName({ type: 'chip:build', board: 'build' }), 'build_2');
  assert.equal(deviceFolderName({ type: 'chip:labs', board: 'labs' }), 'labs_2');
  assert.equal(deviceFolderName({ type: 'chip:xc3s250e-cp132', board: null }), 'xc3s250e');
  assert.equal(deviceFolderName({ type: 'chip:nothing-zz9', board: null }), 'device', 'a chip the database has not');
  assert.equal(deviceFolderName(null), 'device');
});

test('#7013 every example: a single FPGA device\'s files moved into basys2/, its links following; the others as they are', () => {
  const moved = [], kept = [];
  for (const name of fs.readdirSync(path.join(ROOT, 'examples')).sort()) {
    const { pj, files, texts } = example(name);
    const r = singleDeviceLayout(pj, files, texts);
    if (!r) { kept.push(name); continue; }
    moved.push(name);
    assert.equal(r.folder, 'basys2', name);
    assert.deepEqual(r.moves.map((m) => m.from).sort(), ['constraints', 'sim', 'src'], name);
    // (its list and its constraints in its folder, as many files as before)
    assert.equal(r.project.files.length, pj.files.length, name);
    for (const f of r.project.files) assert.match(f.path, /^basys2\/(src|sim)\//, `${name}: ${f.path}`);
    assert.equal(r.project.constraints, `basys2/${pj.constraints}`, name);
    assert.equal(r.project.top, pj.top, name);
    assert.equal(r.project.board, pj.board, name);
    // (its bench's one device named by its folder, the rest of the bench as it was)
    const b = JSON.parse(r.writes[0].text);
    assert.equal(r.writes[0].path, BENCH, name);
    assert.deepEqual(benchDevices(b).map((d) => [d.label, d.board]), [['basys2', 'basys2']], name);
    assert.deepEqual(b.parts.map((p) => p.id), JSON.parse(texts[BENCH]).parts.map((p) => p.id), name);
    // (each drawing linked to an HDL file: rewritten at its new path, its link the file's new path, a file of the list)
    const after = new Set(files.map((f) => r.moves.reduce((p, m) => (p.startsWith(`${m.from}/`) ? m.to + p.slice(m.from.length) : p), f)));
    const linked = files.filter((f) => VIEW_RE.test(f) && JSON.parse(texts[f]).generatedFile);
    assert.equal(r.writes.length, 1 + linked.length, name);
    for (const w of r.writes.slice(1)) {
      assert.ok(after.has(w.path) && w.path.startsWith('basys2/'), `${name}: ${w.path}`);
      const g = JSON.parse(w.text).generatedFile;
      assert.ok(after.has(g) && r.project.files.some((f) => f.path === g), `${name}: ${w.path} -> ${g}`);
    }
    assert.deepEqual(r.done, [`its device F1 named basys2 (was fpga)`, `its files moved into its folder, basys2/ (constraints, sim, src)`], name);
  }
  assert.deepEqual(moved, ['blinky-fpga', 'clock-fpga', 'gates-fpga', 'isqrt-fpga', 'lock-fpga', 'micro80-fpga', 'pong-fpga', 'selftest-fpga', 'stopwatch-fpga', 'traffic-fpga', 'uart-fpga', 'vga-fpga']);
  // (a circuit, a processor board's project in its folder already, a single device in fpga/ already, a multi-device one)
  for (const k of ['blinky-circuit', 'blinky-arduino', 'adc-pmod', 'uart-fpga-esp32', 'regs-zynq']) assert.ok(kept.includes(k), k);
});

test('#7013 a single device\'s layout: a folder of that name taken, a chip, its PS\'s folder, and what is left as it is', () => {
  const pj = { name: 'p', board: 'basys2', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'constraints/top.ucf' };
  const files = ['silinx.json', 'src/top.vhd', 'constraints/top.ucf', BENCH, 'basys2/notes.txt', 'labs/lab1.md'];
  const r = singleDeviceLayout(pj, files, { [BENCH]: bench(part('F1', 'fpga-basys2', 'fpga')) });
  assert.equal(r.folder, 'basys2_2', 'a root folder of no file of the project\'s');
  assert.deepEqual(r.moves, [{ from: 'constraints', to: 'basys2_2/constraints' }, { from: 'src', to: 'basys2_2/src' }], 'its labs, bench and silinx.json stay');
  assert.deepEqual(pj.files[0].path, 'src/top.vhd', 'the project given not changed');
  // (a chip's: its part; a Zynq's PS program's folder with it)
  const c = singleDeviceLayout({ ...pj, board: null, ps: 'ps/main.c' }, ['src/top.vhd', 'constraints/top.ucf', 'ps/main.c', BENCH], { [BENCH]: bench(part('U1', 'chip:xc3s250e-cp132', 'fpga')) });
  assert.equal(c.folder, 'xc3s250e');
  assert.equal(c.project.ps, 'xc3s250e/ps/main.c');
  assert.deepEqual(c.moves.map((m) => m.from), ['constraints', 'ps', 'src']);
  // (its files in its folder already, named by its part's label: as it is)
  assert.equal(singleDeviceLayout({ ...pj, files: [{ path: 'fpga/src/top.vhd' }], constraints: 'fpga/top.ucf' }, ['fpga/src/top.vhd', 'fpga/top.ucf', BENCH], { [BENCH]: bench(part('F1', 'fpga-basys2', 'fpga')) }), null);
  // (no file of the project's on the disk yet, a new project's constraints named only: nothing to move)
  assert.equal(singleDeviceLayout(pj, ['silinx.json', BENCH], { [BENCH]: bench(part('F1', 'fpga-basys2', 'fpga')) }), null);
  // (a circuit, two devices, an instrument, no bench, a bench that does not read: as it is)
  assert.equal(singleDeviceLayout(pj, files, { [BENCH]: bench(part('BB1', 'breadboard-half')) }), null);
  assert.equal(singleDeviceLayout(pj, files, { [BENCH]: bench(part('F1', 'fpga-basys2'), part('M1', 'pico')) }), null);
  assert.equal(singleDeviceLayout(pj, files, { [BENCH]: bench(part('T1', 'terminal')) }), null);
  assert.equal(singleDeviceLayout(pj, files, {}), null);
  assert.equal(singleDeviceLayout(pj, files, { [BENCH]: '{ not json' }), null);
});

// #7348: a System's project (its profile, or a System document of before) whose bench holds one device (an Arduino and a
// servo) is no single device's: nothing moved, another device's folder never nested in it
test('#7348 a System with one device on its bench, or a project with a System document of before: not moved', () => {
  const files = ['basys2/src/top.vhd', 'basys2/constraints/top.ucf', 'fw/servo.hex', BENCH];
  const texts = { [BENCH]: bench(part('U1', 'arduino-uno'), part('M1', 'servo')) };
  const pj = { name: 's', profile: 'system', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }], constraints: null };
  assert.equal(singleDeviceLayout(pj, files, texts), null, 'a System');
  const before = { name: 'b', profile: 'fpga', board: 'basys2', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], constraints: 'constraints/top.ucf' };
  assert.equal(singleDeviceLayout(before, ['src/top.vhd', 'constraints/top.ucf', 'emu.sys.json', BENCH], { [BENCH]: bench(part('F1', 'fpga-basys2')) }), null, 'a System document of before');
  // (the same single device without the System document: moved, as before)
  assert.equal(singleDeviceLayout(before, ['src/top.vhd', 'constraints/top.ucf', BENCH], { [BENCH]: bench(part('F1', 'fpga-basys2')) })?.folder, 'basys2');
});

// #7349: an exercise's own files (its reference, test benches, vectors: named relative to it) stay with it at the root,
// never moved apart into the device's folder; the student's sources moved as before
test('#7349 a single device with an exercise: its reference and test benches stay beside it, its sources moved', () => {
  const ex = fs.readFileSync(path.join(ROOT, 'exercises/counter4/counter4.exercise.json'), 'utf8');
  const files = ['src/counter4.vhd', 'ref/counter4.vhd', 'tb/tb_counter4.vhd', 'tests/count.vec', 'counter4.exercise.json', BENCH];
  const pj = { name: 'x', profile: 'fpga', board: 'basys2', top: 'counter4', constraints: 'constraints/top.ucf',
    files: [{ path: 'src/counter4.vhd', lang: 'vhdl' }, { path: 'ref/counter4.vhd', lang: 'vhdl' }, { path: 'tb/tb_counter4.vhd', lang: 'vhdl', role: 'sim' }] };
  const r = singleDeviceLayout(pj, files, { [BENCH]: bench(part('F1', 'fpga-basys2')), 'counter4.exercise.json': ex });
  assert.deepEqual(r.moves, [{ from: 'src', to: 'basys2/src' }]);
  assert.deepEqual(r.project.files.map((f) => f.path), ['basys2/src/counter4.vhd', 'ref/counter4.vhd', 'tb/tb_counter4.vhd']);
  // (an exercise whose text is not read: as before, its listed files moved)
  assert.deepEqual(singleDeviceLayout(pj, files, { [BENCH]: bench(part('F1', 'fpga-basys2')) }).moves.map((m) => m.from), ['ref', 'src', 'tb']);
});

// #7455: an exercise's file read from its `file` under another `path` (the name its simulation gives it) stays beside it
test('#7455 an exercise\'s test bench named by its file under another path: that file kept beside the exercise, not moved', () => {
  const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'exercises/counter4/counter4.exercise.json'), 'utf8'));
  ex.tests[2] = { ...ex.tests[2], files: [{ path: 'tb/tb_counter4.vhd', file: 'benches/tb.vhd' }] };
  const files = ['src/counter4.vhd', 'ref/counter4.vhd', 'benches/tb.vhd', 'tests/count.vec', 'counter4.exercise.json', BENCH];
  const pj = { name: 'x', profile: 'fpga', board: 'basys2', top: 'counter4', files: [{ path: 'src/counter4.vhd', lang: 'vhdl' }, { path: 'benches/tb.vhd', lang: 'vhdl', role: 'sim' }] };
  const r = singleDeviceLayout(pj, files, { [BENCH]: bench(part('F1', 'fpga-basys2')), 'counter4.exercise.json': JSON.stringify(ex) });
  assert.deepEqual(r.moves, [{ from: 'src', to: 'basys2/src' }]);
  assert.deepEqual(r.project.files.map((f) => f.path), ['basys2/src/counter4.vhd', 'benches/tb.vhd']);
});

// #7386: a project already in its device's folder with a stray file at the root src/ (an MCP write_file, an outside edit):
// its file moved into basys2/src/ by itself, never the whole src/ onto basys2/src/; one whose place is taken left at the root
test('#7386 a stray file at the root src/ of a project in its device\'s folder: moved by itself, the folder kept; a taken place left', () => {
  const pj = { name: 'o', profile: 'fpga', board: 'basys2', constraints: 'basys2/constraints/top.ucf',
    files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }, { path: 'src/mine.vhd', lang: 'vhdl' }, { path: 'src/top.vhd', lang: 'vhdl' }] };
  const files = ['basys2/src/top.vhd', 'basys2/constraints/top.ucf', 'src/mine.vhd', 'src/top.vhd', BENCH];
  const r = singleDeviceLayout(pj, files, { [BENCH]: bench(part('F1', 'fpga-basys2', 'basys2')) });
  assert.deepEqual(r.moves, [{ from: 'src/mine.vhd', to: 'basys2/src/mine.vhd' }]);
  assert.deepEqual(r.project.files.map((f) => f.path), ['basys2/src/top.vhd', 'basys2/src/mine.vhd', 'src/top.vhd']);
});

// #7410 (the maintainer's decision, 2026-12-05): a device's folder renamed with its board, one with its target's default
// name only (one the user renamed keeps its name), a name taken at the root suffixed; its bench's device named as it
test('#7410 its folder renamed with its board: basys2 to nexys2, a chip\'s part to another; a folder renamed by hand, a project of before, the same name: none', () => {
  const pj = (board, part, dir = board || part) => ({ board, device: { part }, constraints: `${dir}/constraints/top.ucf`, files: [{ path: `${dir}/src/top.vhd` }] });
  const files = ['basys2/src/top.vhd', 'basys2/constraints/top.ucf', BENCH];
  assert.deepEqual(folderForTarget(pj('basys2', 'xc3s100e'), { board: 'nexys2', device: { part: 'xc3s500e' } }, files), { from: 'basys2', to: 'nexys2' });
  // (a board of another id's characters: arty-a7-35's arty_a7_35; no board, a chip's part)
  assert.deepEqual(folderForTarget(pj('basys2', 'xc3s100e'), { board: 'arty-a7-35', device: { part: 'xc7a35t' } }, files), { from: 'basys2', to: 'arty_a7_35' });
  assert.deepEqual(folderForTarget(pj(null, 'xc3s250e'), { board: null, device: { part: 'xc3s500e' } }, ['xc3s250e/src/top.vhd']), { from: 'xc3s250e', to: 'xc3s500e' });
  assert.deepEqual(folderForTarget(pj('basys2', 'xc3s100e'), { board: null, device: { part: 'xc3s100e' } }, files), { from: 'basys2', to: 'xc3s100e' });
  // (its name taken at the root by a folder of the user's: suffixed)
  assert.deepEqual(folderForTarget(pj('basys2', 'xc3s100e'), { board: 'nexys2' }, [...files, 'nexys2/notes.txt']), { from: 'basys2', to: 'nexys2_2' });
  assert.equal(folderForTarget(pj('basys2', 'xc3s100e', 'lab3'), { board: 'nexys2' }, ['lab3/src/top.vhd']), null, 'renamed by hand: kept');
  assert.equal(folderForTarget({ board: 'basys2', constraints: 'top.ucf', files: [{ path: 'top.vhd' }] }, { board: 'nexys2' }, ['top.vhd']), null, 'a project of before');
  assert.equal(folderForTarget(pj('basys2', 'xc3s100e'), { board: 'basys2', device: { part: 'xc3s250e' } }, files), null, 'the same board: its variant');
  assert.equal(folderForTarget(pj('Basys2', 'xc3s100e', 'BASYS2'), { board: 'nexys2' }, ['BASYS2/src/top.vhd']).to, 'nexys2', 'in any case');
  // its bench's device named as its folder; a bench with none of that name, null
  const b = bench(part('B1', 'fpga-basys2', 'basys2'), part('R1', 'resistor'));
  assert.deepEqual(JSON.parse(renamedBenchDevice(b, 'basys2', 'nexys2')).parts.map((p) => p.label ?? null), ['nexys2', null]);
  assert.equal(renamedBenchDevice(b, 'lab3', 'nexys2'), null);
  assert.equal(folderMovedLine({ from: 'basys2', to: 'nexys2' }), 'Its device\'s folder basys2/ renamed nexys2/ with its board.');
  assert.equal(folderMovedLine({ from: 'xc3s250e', to: 'xc3s500e' }, false), 'Its device\'s folder xc3s250e/ renamed xc3s500e/ with its device.');
});

// #7426: a default name never one of the root's own folders (src, sim, lib, constraints, build, labs): the next free one
test('#7426 a device\'s default folder never src, sim, lib nor constraints', () => {
  assert.equal(deviceFolderName({ board: 'lib' }), 'lib_2');
  assert.equal(deviceFolderName({ board: 'Constraints' }), 'Constraints_2');
  assert.equal(deviceFolderName({ board: 'basys2' }, ['basys2']), 'basys2_2');
});

test('#7529 deviceRename: a single device\'s new name its folder\'s; refused: no name, reserved, taken; renamedDevicePart: its label and paths', async () => {
  const { deviceRename, renamedDevicePart } = await import('../core/device-folder.js');
  const pj = { files: [{ path: 'basys2/src/a.vhd' }] }, files = ['basys2/src/a.vhd', 'src/b.vhd', 'other/x.txt'];
  assert.deepEqual(deviceRename(pj, 'mydev', files), { from: 'basys2', to: 'mydev' });
  assert.equal(deviceRename(pj, 'basys2', files), null);
  assert.equal(deviceRename({ files: [] }, 'x', []), null);
  assert.match(deviceRename(pj, 'Sim', files).error, /^Sim is a reserved name|^sim is a reserved name/);
  // (build/, Silinx's outputs, and labs/, New Source's guided labs: refused though the project has neither yet, #8610)
  for (const to of ['build', 'Labs']) assert.equal(deviceRename(pj, to, files).error, `${to.toLowerCase()} is a reserved name of the project (its root's src, sim, lib, constraints, build, labs): name the device otherwise`);
  assert.equal(deviceRename(pj, '9x', files).error, '\'9x\' is no device\'s name: a letter, then letters, digits and _');
  assert.equal(deviceRename(pj, 'Other', files).error, 'Other/ exists already in the project: name the device otherwise');
  assert.deepEqual(renamedDevicePart({ id: 'F1', label: 'basys2', constraints: 'basys2/constraints/top.ucf', module: 'top', x: 1 }, 'basys2', 'mydev'),
    { id: 'F1', label: 'mydev', constraints: 'mydev/constraints/top.ucf', module: 'top', x: 1 });
});

test('#9254 deviceRename: a processor board alone, its folder its part\'s name (no constraints, no HDL source to say it)', async () => {
  const { deviceRename, renamedDevicePart } = await import('../core/device-folder.js');
  const pj = { files: [], constraints: null, board: 'pico', onBench: [{ id: 'RP1', kind: 'mcu', board: 'pico', type: 'pico' }] }, files = ['bench.circ.json', 'pico/main.py', 'other/x.txt'];
  assert.deepEqual(deviceRename(pj, 'blinker', files, 'pico'), { from: 'pico', to: 'blinker' });
  assert.equal(deviceRename(pj, 'pico', files, 'pico'), null);
  assert.equal(deviceRename(pj, 'src', files, 'pico').error, 'src is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs): name the device otherwise');
  assert.equal(deviceRename(pj, '9x', files, 'pico').error, '\'9x\' is no device\'s name: a letter, then letters, digits and _');
  assert.equal(deviceRename(pj, 'other', files, 'pico').error, 'other/ exists already in the project: name the device otherwise');
  assert.deepEqual(renamedDevicePart({ id: 'RP1', type: 'pico', label: 'pico', firmware: 'pico/main.py' }, 'pico', 'blinker'), { id: 'RP1', type: 'pico', label: 'blinker', firmware: 'blinker/main.py' });
  // (an FPGA's its silinx.json's, whatever its part's name; several devices none of them)
  assert.equal(deviceRename({ files: [], onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }] }, 'x', [], 'basys2'), null);
  assert.equal(deviceRename({ files: [], onBench: [...pj.onBench, { id: 'A1', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }] }, 'x', [], 'pico'), null);
});

test('#7925 the one device placed on a bench that held none labelled by its folder; a processor board, a labelled part, a second device as they are', () => {
  const m = (...parts) => ({ parts });
  const lab = (x, id, taken) => firstDeviceLabelled(x, id, taken).parts.map((p) => p.label ?? null);
  assert.deepEqual(lab(m({ id: 'F1', type: 'fpga-basys2' }), 'F1'), ['basys2']);
  assert.deepEqual(lab(m({ id: 'F1', type: 'fpga-basys2' }), 'F1', ['basys2']), ['basys2_2'], 'a folder the project holds: another');
  assert.deepEqual(lab(m({ id: 'L1', type: 'led' }, { id: 'F1', type: 'fpga-basys2' }), 'F1'), [null, 'basys2'], 'a part no device: none on the bench');
  assert.deepEqual(lab(m({ id: 'A1', type: 'arduino-uno' }), 'A1'), [null], 'a processor board: its node names it');
  assert.deepEqual(lab(m({ id: 'F1', type: 'fpga-basys2', label: 'mine' }), 'F1'), ['mine']);
  assert.deepEqual(lab(m({ id: 'A1', type: 'arduino-uno', label: 'uno' }, { id: 'F1', type: 'fpga-basys2' }), 'F1'), ['uno', null], 'a second device');
  assert.deepEqual(lab(m({ id: 'T1', type: 'terminal' }), 'T1'), [null], 'an instrument');
});

// #7925 A3 regression: a board placed on a circuit names its folder, nothing in it yet; another board or a device then
// renames its part's paths, no folder moved (set_design_properties board none failed: file 'basys2' not found)
test('#7925 A3 a folder only named (nothing in it): its target changed, its part\'s label and paths renamed, nothing moved', () => {
  const pj = { board: 'basys2', device: { part: 'xc3s250e' }, constraints: 'basys2/constraints/top.ucf', files: [] };
  assert.deepEqual(folderForTarget(pj, { board: null, device: { part: 'xc3s250e' } }, [BENCH, 'src/traffic.fsm.json']), { from: 'basys2', to: 'xc3s250e', empty: true });
  const b = bench({ ...part('F1', 'fpga-basys2', 'basys2'), constraints: 'basys2/constraints/top.ucf', module: '' }, part('R1', 'resistor'));
  assert.deepEqual(JSON.parse(renamedBenchPaths(b, 'basys2', 'xc3s250e')).parts.map((p) => [p.label ?? null, p.constraints ?? null]), [['xc3s250e', 'xc3s250e/constraints/top.ucf'], [null, null]]);
  assert.equal(renamedBenchPaths(b, 'lab3', 'nexys2'), null);
});
