// Unit tests (#3546): Import Source / Add Copy of Source / Import Test Bench's rules (core/import-source.js, the
// interface's dialog's and the MCP's import_source): where a copy goes, the import gate and a drawing's reserved name,
// the project's description after the copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IMPORT_SOURCE_ROLES, importSourcePath, isConstraintsFile, importSourceFile, assignImported } from '../core/import-source.js';
import { gateFile } from '../core/import-gate.js';

const enc = s => new TextEncoder().encode(s);

test('importSourcePath: constraints to constraints/, a simulation source to sim/, the rest to src/', () => {
  assert.equal(importSourcePath('top.vhd', 'design'), 'src/top.vhd');
  assert.equal(importSourcePath('top.vhd', 'impl'), 'src/top.vhd');
  assert.equal(importSourcePath('tb.v', 'sim'), 'sim/tb.v');
  for (const c of ['a.ucf', 'a.PCF', 'a.lpf', 'a.cst', 'a.xdc']) assert.equal(importSourcePath(c, 'sim'), `constraints/${c}`);
  assert.equal(importSourcePath('rom.mem', 'design'), 'src/rom.mem');
  assert.ok(isConstraintsFile('x.UCF') && !isConstraintsFile('x.vhd'));
});

test('the associations; a System node\'s copies in its folder (#5873): its sources at its root, constraints/ and sim/ in it', () => {
  assert.deepEqual(IMPORT_SOURCE_ROLES.map(r => r[0]), ['design', 'impl', 'sim']);
  assert.equal(importSourcePath('top.vhd', 'design', 'fpga1'), 'fpga1/top.vhd');
  // (an FPGA's in its folder's src/, its place's location, #11291; its other folders the same)
  assert.equal(importSourcePath('top.vhd', 'design', 'fpga1', { src: 'fpga1/src' }), 'fpga1/src/top.vhd');
  assert.equal(importSourcePath('pins.ucf', 'design', 'fpga1', { src: 'fpga1/src' }), 'fpga1/constraints/pins.ucf');
  assert.equal(importSourcePath('main.c', 'design', 'zybo', { src: 'zybo/src', ps: true }), 'zybo/ps/main.c');
  assert.equal(importSourcePath('tb.v', 'sim', 'fpga1'), 'fpga1/sim/tb.v');
  assert.equal(importSourcePath('pins.ucf', 'design', 'fpga1'), 'fpga1/constraints/pins.ucf');
  assert.equal(importSourcePath('blink.ino', 'design', 'uno'), 'uno/blink.ino');
  assert.equal(importSourceFile('main.py', enc('print(1)\n'), 'design', 'pico').path, 'pico/main.py');
});

test('importSourceFile: the gate\'s file (as gateFile gives it), its warning; a refusal of the gate; a drawing named with a reserved word', () => {
  const text = 'entity a is end a;\n';
  assert.deepEqual(importSourceFile('a.vhd', enc(text), 'design'), { path: 'src/a.vhd', text, warning: null });
  // invalid UTF-8: replaced, a warning (the gate's own)
  const bytes = new Uint8Array([0x2d, 0x2d, 0xff, 0x0a]);
  const bad = importSourceFile('b.vhd', bytes, 'sim');
  assert.equal(bad.path, 'sim/b.vhd');
  assert.ok(bad.warning);
  assert.equal(bad.warning, gateFile('sim/b.vhd', bytes).warning);
  // a name the gate refuses: not imported, said as the console says it
  const r = importSourceFile('x‮.vhd', enc(text), 'design');
  assert.equal(r.refused, 'gate');
  assert.match(r.message, /^src\/x‮\.vhd: not imported: /);
  // a drawing named 'and': refused; one named well, or a .json that is not a drawing: taken
  assert.deepEqual(importSourceFile('g.fsm.json', enc('{"name":"and"}'), 'design'),
    { path: 'src/g.fsm.json', refused: 'reserved', message: 'g.fsm.json: \'and\' is a reserved word of VHDL and Verilog: rename the module in the file first.' });
  assert.equal(importSourceFile('g.fsm.json', enc('{"name":"gate"}'), 'design').refused, undefined);
  assert.equal(importSourceFile('n.json', enc('not json'), 'design').text, 'not json');
});

test('assignImported: the association of the files written only; a constraints file the project\'s when its own is not among its files', () => {
  const pj = () => ({ files: [{ path: 'src/a.vhd', role: 'design' }, { path: 'src/b.vhd', role: 'design' }], constraints: 'constraints/old.ucf' });
  const a = assignImported(pj(), ['src/b.vhd', 'constraints/new.ucf'], 'impl', ['src/a.vhd', 'constraints/old.ucf']);
  assert.deepEqual(a, { files: [{ path: 'src/a.vhd', role: 'design' }, { path: 'src/b.vhd', role: 'impl' }], constraints: 'constraints/old.ucf' });
  assert.equal(assignImported(pj(), ['constraints/new.ucf'], 'design', ['src/a.vhd']).constraints, 'constraints/new.ucf');
  assert.equal(assignImported({ files: [] }, ['constraints/x.ucf'], 'design', []).constraints, 'constraints/x.ucf');
  // (a System node's constraints are its own: the project's not set, #5873)
  assert.equal(assignImported({ files: [] }, ['f1/constraints/x.ucf'], 'design', [], 'f1').constraints, undefined);
});

test('#6100 a Zynq PS program\'s files: into ps/ (a single device project\'s, a System node\'s), the single device project\'s first .c its program when it has none (core/zynq-ps-new.js importedPs), no constraints', async () => {
  assert.equal(importSourcePath('main.c', 'design', null, { ps: true }), 'ps/main.c');
  assert.equal(importSourcePath('ocm.ld', 'sim', 'zybo', { ps: true }), 'zybo/ps/ocm.ld');
  assert.equal(importSourceFile('led.h', new TextEncoder().encode('void led(int);\n'), 'design', null, { ps: true }).path, 'ps/led.h');
  const pj = assignImported({ constraints: 'constraints/top.xdc', files: [] }, ['ps/led.h', 'ps/main.c', 'ps/b.c'], 'design', [], null, { ps: true });
  assert.equal(pj.constraints, 'constraints/top.xdc');
  const { importedPs } = await import('../core/zynq-ps-new.js');
  const after = async (before, written) => { let now = before; await importedPs({ readProject: async () => now, readFile: async () => { throw new Error('no bench'); }, updateProject: async (n, fn) => { now = fn(now); } }, 'z', written, before, {}); return now.ps; };
  assert.equal(await after({ board: 'zybo-z7', files: [] }, ['ps/led.h', 'ps/main.c', 'ps/b.c']), 'ps/main.c');
  assert.equal(await after({ board: 'zybo-z7', ps: 'ps/old.c', files: [] }, ['ps/main.c']), 'ps/old.c');
  assert.equal(await after({ board: 'zybo-z7', files: [] }, ['ps/led.h']), undefined);
});

// #7427: a test bench of the bench's own module (src/ at the root of a project in its device's folder) in the root's sim/;
// a device's module's in its device's sim/; a project of before's at its root's, as before
test('#7427 simOf: the bench\'s module\'s test bench at the root\'s sim/, a device\'s in its folder', async () => {
  const { simOf } = await import('../core/import-source.js');
  const pj = { constraints: 'basys2/constraints/top.ucf', files: [{ path: 'basys2/src/top.vhd' }] };
  assert.deepEqual([simOf(pj, 'src/blink.vhd'), simOf(pj, 'basys2/src/top.vhd'), simOf({ constraints: 'top.ucf', files: [{ path: 'src/top.vhd' }] }, 'src/top.vhd')], ['sim', 'basys2/sim', 'sim']);
});

test('#7732 libraryModules: the Library\'s HDL files\' entities and modules (not in comments), its drawings\' names; none outside lib/', async () => {
  const { libraryModules } = await import('../core/import-source.js');
  assert.deepEqual(libraryModules([{ path: 'lib/bool.vhd', text: '-- entity old is\nentity Bool is end;' }, { path: 'lib/m.v', text: '/* module x */ module cnt(); endmodule\nmodule cnt2(); endmodule' },
    { path: 'lib/t.fsm.json' }, { path: 'lib/pins.ucf', text: '' }, { path: 'u1/a.vhd', text: 'entity a is end;' }]),
  [{ name: 'Bool', file: 'lib/bool.vhd' }, { name: 'cnt', file: 'lib/m.v' }, { name: 'cnt2', file: 'lib/m.v' }, { name: 't', file: 'lib/t.fsm.json' }]);
});

test('#7732 importSourceFile: a copy declaring a Library module\'s name refused (an HDL file\'s entity or module, a drawing\'s name), takenMessage\'s words; into lib/ and other names copied', async () => {
  const { libraryModules } = await import('../core/import-source.js');
  const library = libraryModules([{ path: 'lib/bool.vhd', text: 'entity bool is end;' }, { path: 'lib/traffic.fsm.json' }]);
  const taken = (f, n, file) => ({ refused: 'taken', message: `${f}: not imported: '${n}' is a Library module (${file}): a device's or the bench's module cannot have its name. Choose another name.` });
  const r = importSourceFile('x.vhd', enc('entity BOOL is port (a : in bit); end;'), 'design', 'u1', { library });
  assert.deepEqual({ refused: r.refused, message: r.message }, taken('x.vhd', 'bool', 'lib/bool.vhd'));
  const v = importSourceFile('y.v', enc('module bool(input a); endmodule'), 'design', null, { device: 'basys2', library });
  assert.deepEqual([v.path, v.refused], ['basys2/src/y.v', 'taken']);
  const d = importSourceFile('t2.fsm.json', enc(JSON.stringify({ name: 'traffic', states: [] })), 'design', 'u1', { library });
  assert.deepEqual({ refused: d.refused, message: d.message }, taken('t2.fsm.json', 'traffic', 'lib/traffic.fsm.json'));
  // (into the Library itself: its own file; another name; no Library: copied)
  assert.equal(importSourceFile('bool.vhd', enc('entity bool is end;'), 'design', 'lib', { library }).refused, undefined);
  // (another file of the Library's declaring it: the same clash, #9242)
  assert.match(importSourceFile('b.vhd', enc('entity bool is end;'), 'design', 'lib', { library }).message, /'bool' is a Library module \(lib\/bool\.vhd\): the Library has one of that name already\./);
  assert.equal(importSourceFile('c.vhd', enc('-- entity bool\nentity boolx is end;'), 'design', 'u1', { library }).refused, undefined);
  assert.equal(importSourceFile('x.vhd', enc('entity bool is end;'), 'design', 'u1').refused, undefined);
});
