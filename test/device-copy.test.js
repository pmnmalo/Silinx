// A device copied on the bench (#11299, core/device-copy.js, the maintainer's decision): a device of its own, named as no device nor
// folder is, its settings' paths in its own folder, its files copies of the original's but what was built, the Library's
// modules shared; one cut then pasted is that device again; one of another project, its board alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pasteParts, copyParts } from '../core/circuit-edit.js';
import { copiedDevices, copiedFiles, entriesCopied, copyDeviceFiles, boardsAlone, holdsDevice } from '../core/device-copy.js';

const FPGA = { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', module: 'top', constraints: 'fpga/constraints/top.ucf', modules: ['gate'], usb: { serial: 'S1' } };
const UNO = { id: 'A1', type: 'arduino-uno', x: 0, y: 90, label: 'uno', firmware: 'uno/build/uno.hex' };
const bench = (...parts) => ({ name: 'bench', parts, wires: [], cables: [] });
const FILES = ['bench.circ.json', 'fpga/src/top.v', 'fpga/src/seq.fsm.json', 'fpga/src/seq.vhd', 'fpga/constraints/top.ucf', 'fpga/build/top.bit', 'uno/uno.ino', 'uno/build/uno.hex', 'lib/gate.v'];
const copy = (m, id, ctx = { files: FILES }, clip = copyParts(m, id)) => { const r = pasteParts(m, clip); assert.equal(r.error, undefined); return { ids: r.ids, ...copiedDevices(r.model, clip.parts, r.ids, ctx) }; };
const part = (r, id) => r.model.parts.find((p) => p.id === id);

test('#11299 an FPGA\'s copy: its own name, its settings\' paths in its folder, its Library modules the same, not its board\'s serial number; the original unchanged', () => {
  const m = bench(FPGA), r = copy(m, 'F1'), p = part(r, r.ids[0]);
  assert.deepEqual(r.copies, [{ id: 'F2', from: 'fpga', to: 'fpga_2', extra: [], module: 'top' }]);
  assert.deepEqual([p.label, p.module, p.constraints, p.modules, p.usb], ['fpga_2', 'top', 'fpga_2/constraints/top.ucf', ['gate'], undefined]);
  assert.equal(part(r, 'F1').constraints, 'fpga/constraints/top.ucf');
  assert.doesNotMatch(JSON.stringify(p), /"fpga\//);
});

test('#11299 a processor\'s copy: its firmware in its own folder; a name a folder or another device has is not taken', () => {
  const r = copy(bench(UNO), 'A1'), p = part(r, r.ids[0]);
  assert.equal(p.firmware, `${p.label}/build/uno.hex`);
  const taken = copy(bench(FPGA), 'F1', { files: [...FILES, 'FPGA_2/old.v'], names: ['fpga_3'] });
  assert.equal(taken.copies[0].to, 'fpga_4');
});

test('#11299 a file named outside the device\'s folder: a copy of its own; the Library\'s stays', () => {
  const files = [...FILES, 'constraints/top.ucf'], r = copy(bench({ ...FPGA, constraints: 'constraints/top.ucf' }), 'F1', { files });
  assert.deepEqual(r.copies[0].extra, [{ from: 'constraints/top.ucf', to: 'fpga_2/constraints/top.ucf' }]);
  assert.equal(part(r, 'F2').constraints, 'fpga_2/constraints/top.ucf');
  assert.equal(part(copy(bench({ ...FPGA, constraints: 'lib/all.ucf' }), 'F1', { files: [...files, 'lib/all.ucf'] }), 'F2').constraints, 'lib/all.ucf');
});

test('#11299 cut, then pasted: that device again; the original renamed since: copied from its folder now', () => {
  const m = bench(FPGA), clip = copyParts(m, 'F1');
  const cut = copy(bench(), 'F1', { files: FILES }, clip);
  assert.deepEqual([cut.copies, part(cut, cut.ids[0]).label, part(cut, cut.ids[0]).constraints], [[], 'fpga', 'fpga/constraints/top.ucf']);
  const now = bench({ ...FPGA, label: 'main', constraints: 'main/constraints/top.ucf' }), files = FILES.map((f) => f.replace(/^fpga\//, 'main/'));
  const r = copy(now, 'F1', { files }, clip);
  assert.deepEqual(r.copies, [{ id: 'F2', from: 'main', to: 'fpga', extra: [], module: 'top' }]);
  assert.equal(part(r, 'F2').constraints, 'fpga/constraints/top.ucf');
});

test('#11299 the files copied: the folder\'s, not what was built; in the project as their originals', () => {
  const list = copiedFiles(FILES, { from: 'fpga', to: 'fpga_2' });
  assert.deepEqual(list.map((x) => x.to), ['fpga_2/src/top.v', 'fpga_2/src/seq.fsm.json', 'fpga_2/src/seq.vhd', 'fpga_2/constraints/top.ucf']);
  const pj = { files: [{ path: 'fpga/src/top.v', lang: 'verilog', role: 'sim' }], excluded: ['fpga/src/seq.fsm.json'], sourceLanguage: { 'fpga/src/top.v': 'sv' } };
  assert.deepEqual(entriesCopied(pj, list), { files: [...pj.files, { path: 'fpga_2/src/top.v', lang: 'verilog', role: 'sim' }], excluded: ['fpga/src/seq.fsm.json', 'fpga_2/src/seq.fsm.json'],
    sourceLanguage: { 'fpga/src/top.v': 'sv', 'fpga_2/src/top.v': 'sv' } });
});

// a store in memory: its files, its silinx.json
function store(files, pj, fail = null) {
  const P = {
    files: { ...files }, pj,
    fileTree: async () => Object.keys(P.files), readFile: async (n, f) => P.files[f],
    writeFile: async (n, f, t) => { if (f === fail) throw new Error('disk full'); P.files[f] = t; }, deleteFile: async (n, f) => { delete P.files[f]; },
    readProject: async () => structuredClone(P.pj), updateProject: async (n, fn) => { P.pj = fn(structuredClone(P.pj)) ?? P.pj; },
  };
  return P;
}

test('#11299 written: a drawing linked to its own HDL file, the lines; a write that fails leaves the project as it was', async () => {
  const fsm = JSON.stringify({ name: 'seq', states: [], generatedFile: 'fpga/src/seq.vhd' }), files = { 'fpga/src/seq.fsm.json': fsm, 'fpga/src/seq.vhd': 'entity seq', 'fpga/constraints/top.ucf': 'NET a' };
  const pj = { files: [{ path: 'fpga/src/seq.vhd', lang: 'vhdl', role: 'design' }] }, c = [{ from: 'fpga', to: 'fpga_2', extra: [] }];
  const P = store(files, pj);
  assert.deepEqual(await copyDeviceFiles(P, 'p', c), ['fpga_2: a copy of fpga, its files its own: fpga_2/src/seq.fsm.json, fpga_2/src/seq.vhd, fpga_2/constraints/top.ucf']);
  assert.equal(JSON.parse(P.files['fpga_2/src/seq.fsm.json']).generatedFile, 'fpga_2/src/seq.vhd');
  assert.equal(P.files['fpga/src/seq.fsm.json'], fsm);
  assert.deepEqual(P.pj.files.map((f) => f.path), ['fpga/src/seq.vhd', 'fpga_2/src/seq.vhd']);
  const Q = store(files, pj, 'fpga_2/constraints/top.ucf');
  await assert.rejects(copyDeviceFiles(Q, 'p', c), /disk full/);
  assert.deepEqual([Q.files, Q.pj], [files, pj]);
  assert.deepEqual(await copyDeviceFiles(store({}, pj), 'p', c), ['fpga_2: a copy of fpga, which has no files']);
});

test('#11299 a device of another project: its board alone', () => {
  const [f, u] = boardsAlone([{ ...FPGA, variant: '250', lang: 'vhdl' }, UNO]);
  assert.deepEqual(f, { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', variant: '250', lang: 'vhdl' });
  assert.equal(u.firmware, undefined);
  assert.deepEqual([holdsDevice([FPGA]), holdsDevice([{ id: 'R1', type: 'resistor', x: 0, y: 0 }]), holdsDevice(undefined)], [true, false, false]);
});
