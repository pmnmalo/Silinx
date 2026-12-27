// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's bench holds (#7925, core/bench-devices.js): its devices and the place of each file, read from its
// bench, never from what the project was said to be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchDevicesOf, benchPlaceOf, benchKindOf, benchCircuitsOf, benchLoneOf, benchNodesOf, loneFolderFile } from '../core/bench-devices.js';
import { missingBench } from '../core/project-bench.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { pathRefusal } from '../core/source-guard.js';

const FPGA = { name: 'f', profile: 'fpga', board: 'basys2', device: { part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'top', files: [] };
const CIRCUIT = { name: 'c', profile: 'logic', files: [] };
const bench = (parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] });
const TWO = bench([{ id: 'F1', type: 'fpga-basys2', label: 'basys2', x: 0, y: 0 }, { id: 'A1', type: 'arduino-uno', label: 'uno', x: 60, y: 0 }]);
const at = (text, files = []) => ({ files, texts: { [BENCH_PATH]: text } });
const lone = at(missingBench(FPGA, []).text), none = at(missingBench(CIRCUIT, []).text), two = at(TWO, ['uno/a.ino']);
const brief = (p) => p && { id: p.id, kind: p.kind };

test('a lone FPGA: its part, its settings the project\'s as read (format 5); its folder only when its files are in it', () => {
  const [d, ...rest] = benchDevicesOf(FPGA, lone);
  assert.deepEqual(rest, []);
  assert.deepEqual([d.kind, d.module, d.device.part, d.folder], ['fpga', 'top', 'xc3s250e', null]);
  // (a change not yet on its part, the project's read first)
  assert.equal(benchDevicesOf({ ...FPGA, top: 'blink' }, lone)[0].module, 'blink');
  assert.equal(benchDevicesOf(FPGA, { ...lone, files: [`${d.id}/top.vhd`] })[0].folder, d.id);
});

test('a bench of no device: no device, whatever the project was said to be; a circuit no device', () => {
  assert.deepEqual(benchDevicesOf(CIRCUIT, none), []);
  assert.deepEqual(benchDevicesOf(FPGA, none), []);
  assert.deepEqual(benchCircuitsOf(CIRCUIT, none), [BENCH_PATH]);
});

test('two devices: each its kind and folder (an FPGA\'s none till its first file)', () => {
  assert.deepEqual(benchDevicesOf({ name: 's' }, two).map((d) => [d.id, d.kind, d.folder]), [['basys2', 'fpga', null], ['uno', 'mcu', 'uno']]);
});

test('places by the bench: a device\'s folder, the bench\'s src/ and sim/, the Library, a folder of no device\'s', () => {
  const place = (p) => brief(benchPlaceOf({ name: 's' }, p, two));
  assert.deepEqual(['basys2/a.vhd', 'uno/a.ino', 'src/a.vhd', 'sim/tb.vhd', 'lib/x.vhd', 'top.vhd', 'other/x.vhd'].map(place), [
    { id: 'basys2', kind: 'fpga' }, { id: 'uno', kind: 'avr' }, { id: 'bench', kind: 'bench' }, { id: 'bench', kind: 'bench' },
    { id: 'lib', kind: 'library' }, null, null]);
  assert.equal(benchPlaceOf({ name: 's' }, 'basys2/a.vhd', two).device.part, 'xc3s250e');
});

test('a lone FPGA of before (its files at the root): every file its, the Library\'s apart', () => {
  for (const p of ['top.vhd', 'src/a.vhd', 'constraints/top.ucf']) assert.deepEqual(brief(benchPlaceOf(FPGA, p, lone)), { id: benchDevicesOf(FPGA, lone)[0].id, kind: 'fpga' }, p);
  assert.deepEqual(brief(benchPlaceOf(FPGA, 'lib/x.vhd', lone)), { id: 'lib', kind: 'library' });
});

// #8391: a new single-FPGA project (format 4 or later) whose device folder is still empty: a circuit in its root's src/
// the bench's (no FPGA's source, no warning); its other files at the root its FPGA's, as before (#8769: an HDL source, a
// drawing, a test bench, as the MCP's write_file puts them); its constraints file at the root (a single device laid out at
// its root, of any format, #7925): a circuit there the FPGA's too
test('a lone FPGA of format 4 or later, its folder empty: a circuit of the root\'s the bench\'s, its other files its own', () => {
  const NEW = { ...FPGA, version: 7, constraints: '' }, id = benchDevicesOf(NEW, lone)[0].id, files = ['src/breadboard.circ.json'];
  const place = (pj, p, f = files) => brief(benchPlaceOf(pj, p, { ...lone, files: f }));
  assert.deepEqual(['src/breadboard.circ.json', 'src/a.vhd', 'src/me.fsm.json', 'sim/tb.vhd', 'top.vhd', 'lib/x.vhd'].map((p) => place(NEW, p)), [
    { id: 'bench', kind: 'bench' }, { id, kind: 'fpga' }, { id, kind: 'fpga' }, { id, kind: 'fpga' }, { id, kind: 'fpga' }, { id: 'lib', kind: 'library' }]);
  assert.equal(pathRefusal(NEW, 'src/breadboard.circ.json', { ...lone, files }), null, 'a circuit of the bench\'s: no refusal');
  // (of format 3, or with its constraints file at the root: a circuit at the root its own)
  assert.deepEqual(place({ ...NEW, version: 3 }, 'src/breadboard.circ.json'), { id, kind: 'fpga' });
  const ROOT = { ...NEW, constraints: 'constraints/top.ucf' };
  assert.deepEqual(place(ROOT, 'src/breadboard.circ.json', ['constraints/top.ucf', ...files]), { id, kind: 'fpga' });
  assert.deepEqual(place(ROOT, 'src/breadboard.circ.json'), { id: 'bench', kind: 'bench' }, 'its constraints file not written yet');
  assert.match(pathRefusal({ ...NEW, version: 3 }, 'src/breadboard.circ.json', { ...lone, files }) ?? '', /is not a source of an FPGA/);
});

// #8939 (the maintainer's decision): a drawing made on the bench, its lone FPGA's folder still empty, makes that folder
// with its constraints file (its own, else <id>/constraints/top<ext>, its family's format); then the root's src/ is the
// bench's. None for a folder holding a file, a project of before, a bench of no FPGA or of several devices
test('#8939 the constraints file that makes a lone FPGA\'s empty folder: its own, else its family\'s; none otherwise', () => {
  const NEW = { ...FPGA, version: 7, constraints: '' }, id = benchDevicesOf(NEW, lone)[0].id;
  assert.equal(loneFolderFile(NEW, lone), `${id}/constraints/top.ucf`);
  assert.equal(loneFolderFile({ ...NEW, constraints: `${id}/constraints/top.ucf` }, lone), `${id}/constraints/top.ucf`);
  assert.equal(loneFolderFile({ ...NEW, constraints: 'constraints/top.ucf' }, lone), `${id}/constraints/top.ucf`, 'one at the root not its folder\'s');
  // (made, the root's src/ the bench's: a drawing and an HDL source there)
  const files = [loneFolderFile(NEW, lone)];
  assert.deepEqual(brief(benchPlaceOf(NEW, 'src/m.fsm.json', { ...lone, files })), { id: 'bench', kind: 'bench' });
  assert.equal(loneFolderFile(NEW, { ...lone, files }), null, 'its folder holds a file');
  assert.equal(loneFolderFile({ ...NEW, version: 3 }, lone), null, 'a project of before');
  assert.equal(loneFolderFile({ ...NEW, constraints: 'constraints/top.ucf' }, { ...lone, files: ['constraints/top.ucf'] }), null, 'its constraints file at the root');
  assert.equal(loneFolderFile(FPGA, none), null, 'no device');
  assert.equal(loneFolderFile({ ...FPGA, version: 7 }, two), null, 'several devices');
});

test('no device: the root\'s files and its constraints/ the bench\'s; a folder of no device\'s not judged (a device\'s to be placed)', () => {
  for (const p of ['top.vhd', 'src/a.vhd', 'sim/tb.vhd', 'constraints/top.ucf']) assert.deepEqual(brief(benchPlaceOf(FPGA, p, none)), { id: 'bench', kind: 'bench' }, p);
  assert.equal(benchPlaceOf(CIRCUIT, 'pico/main.py', none), null);
});

test('the kind of device of a file: the bench\'s circuit none, the bench\'s modules a design\'s, a device\'s folder its kind', () => {
  const kind = (pj, p, a) => benchKindOf(pj, p, a);
  assert.deepEqual([BENCH_PATH, 'src/a.vhd', 'basys2/a.vhd', 'uno/a.ino', 'lib/x.vhd', 'other/x.vhd'].map((p) => kind({ name: 's' }, p, two)),
    [null, 'design', 'fpga', 'avr', 'library', 'fpga']);
  assert.deepEqual([BENCH_PATH, 'top.vhd'].map((p) => kind(CIRCUIT, p, none)), [null, 'design']);
  assert.deepEqual([BENCH_PATH, 'top.vhd'].map((p) => kind(FPGA, p, lone)), [null, 'fpga']);
});

test('a project read without its bench, a bench that does not read, a System document of before: undefined / null, the caller\'s old path', () => {
  assert.equal(benchDevicesOf(FPGA, {}), null);
  assert.equal(benchDevicesOf(FPGA, at('not json')), null);
  assert.equal(benchDevicesOf(FPGA, { ...lone, files: ['s.sys.json'] }), null);
  assert.equal(benchPlaceOf(FPGA, 'top.vhd', {}), undefined);
  assert.equal(benchKindOf(FPGA, 'top.vhd', {}), undefined);
  assert.equal(benchCircuitsOf(FPGA, {}), null);
});

test('the lone device laid out apart from the devices\' folders: a design\'s with no device, an FPGA alone with the project\'s constraints file; else none', () => {
  assert.deepEqual(benchLoneOf({ ...CIRCUIT, top: 'top', preferredLanguage: 'verilog' }, none), { id: 'design', kind: 'design', module: 'top', board: null, device: null, lang: 'verilog' });
  assert.deepEqual(brief(benchLoneOf({ ...FPGA, constraints: 'constraints/top.ucf' }, lone)), { id: benchDevicesOf(FPGA, lone)[0].id, kind: 'fpga' });
  assert.equal(benchLoneOf({ ...FPGA, constraints: 'constraints/top.ucf' }, lone).device.part, 'xc3s250e');
  // (an FPGA alone on a bench whose devices hold their constraints on their parts: a device as the others, in its folder)
  assert.equal(benchLoneOf({ ...FPGA, constraints: null }, lone), null);
  assert.equal(benchLoneOf({ name: 's', constraints: 'constraints/top.ucf' }, two), null);
  assert.equal(benchLoneOf(FPGA, {}), undefined);
});

test('the bench\'s nodes: its devices and its circuits, the bench\'s own among them', () => {
  assert.deepEqual(benchNodesOf({ name: 's' }, two).map((n) => n.id).sort(), ['basys2', 'bench', 'uno']);
  assert.equal(benchNodesOf(FPGA, {}), null);
});

// ---- the device a file is for (#11286): pathProject
{
  const { pathProject, ipRefusal } = await import('../core/bench-devices.js');
  const { BENCH_PATH } = await import('../core/bench-doc.js');
  const part = (id, type, label, more = {}) => ({ id, type, label, x: 0, y: 0, ...more });
  const project = (parts, onBench) => [{ name: 'p', device: { part: 'xc3s250e', family: 'spartan3e' }, board: null, files: [], onBench },
    { files: [BENCH_PATH], texts: { [BENCH_PATH]: JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] }) } }];
  const b3 = part('F1', 'fpga-basys3', 'b3'), n3 = part('F2', 'fpga-nexys3', 'n3'), uno = part('A1', 'arduino-uno', 'uno');
  const on = { b3: { id: 'F1', kind: 'fpga', board: 'basys3', type: 'fpga-basys3' }, n3: { id: 'F2', kind: 'fpga', board: 'nexys3', type: 'fpga-nexys3' }, uno: { id: 'A1', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' } };
  const seen = (d) => [d.kind, d.node, d.project.board, d.project.device?.part ?? null];

  test('#11286 pathProject: each folder its device, in both orders; the bench\'s and a microcontroller\'s none', () => {
    for (const order of [['b3', 'n3', 'uno'], ['n3', 'uno', 'b3']]) {
      const [pj, at] = project(order.map((k) => ({ b3, n3, uno })[k]), order.map((k) => on[k]));
      assert.deepEqual(seen(pathProject(pj, 'b3/src/x.vhd', at)), ['fpga', 'b3', 'basys3', 'xc7a35t']);
      assert.deepEqual(seen(pathProject(pj, 'n3/x.c', at)), ['fpga', 'n3', 'nexys3', 'xc6slx16']);
      assert.deepEqual(seen(pathProject(pj, 'uno/src/x.ino', at)).slice(1), ['uno', null, null]);
      assert.deepEqual(seen(pathProject(pj, 'src/x.vhd', at)), ['bench', null, null, null]);
      const lib = pathProject(pj, 'lib/x.vhd', at);
      assert.deepEqual(seen(lib), ['library', null, null, null]);
      assert.match(lib.refusal, /^lib\/x\.vhd: a Library module of devices that differ \((b3, n3|n3, b3)\): the one it is for is not known; move it into that device's folder$/);
      assert.equal(ipRefusal(lib, { edit: 'lib/x.vhd', type: 'xadc', label: 'XADC' }), lib.refusal);
    }
  });

  test('#11286 pathProject: a Library module of one FPGA, that one; of none, said; a bench not read, no device', () => {
    const [one, at] = project([b3, uno], [on.b3, on.uno]);
    assert.deepEqual(seen(pathProject(one, 'lib/x.vhd', at)), ['library', null, 'basys3', 'xc7a35t']);
    const [none, at0] = project([uno, part('A2', 'arduino-uno', 'uno2')], [on.uno, { ...on.uno, id: 'A2' }]);
    assert.equal(pathProject(none, 'lib/x.vhd', at0).refusal, 'lib/x.vhd: a Library module, and the bench has no FPGA it is for');
    assert.equal(pathProject(one, 'b3/x.vhd', { files: at.files, texts: { [BENCH_PATH]: '{' } }).project.device, null);
  });

  test('#11286 pathProject: one device alone, the project itself, whatever the path', () => {
    const pj = { name: 'p', device: { part: 'xc7a35t' }, board: 'basys3', files: [], onBench: [on.b3] };
    for (const f of ['basys3/src/x.vhd', 'src/x.vhd', 'lib/x.vhd']) assert.equal(pathProject(pj, f, {}).project, pj);
  });
}
