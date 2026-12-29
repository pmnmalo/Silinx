// A multi-device project's nodes as folders (#5488, server/bench-folders.js, core/bench-layout.js), on its bench (#6477: its
// System its bench's, edit_circuit): the uart-avr example's files in its nodes' folders; a board's label
// renamed renames its node and its folder (its firmware's path and silinx.json's entries with it), a deleted board's
// node's folder kept or moved to the trash (delete_folders); a folder that cannot be renamed writes nothing; ids and files
// that would leave a node's folder refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { readBenchModel } from '../core/bench-doc.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-folders-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const tree = async p => (await P.fileTree(p)).filter(f => f !== 'silinx.json');
const BENCH = 'bench.circ.json';
const doc = async p => readBenchModel(await P.readFile(p, BENCH), { path: BENCH }).system;   // (its System its bench's, #6477)
const bench = async p => JSON.parse(await P.readFile(p, BENCH));
const circ = (project, operations, more = {}) => call('edit_circuit', { project, path: BENCH, operations, ...more });

test('#5488 the uart-avr example: its System at the root, each node\'s files in its folder', async () => {
  await P.createProject({ name: 'ua', template: 'uart-avr' });
  assert.deepEqual(await tree('ua'), ['bench.circ.json', 'fpga/debounce.vhd', 'fpga/sevenseg.vhd', 'fpga/uart.ucf', 'fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/uart_tx.vhd', 'uno/hello.asm']);
  const s = await doc('ua');
  assert.deepEqual([s.version, s.nodes.map(n => [n.id, n.lang, n.firmware ?? n.module])], [2, [['uno', 'c', 'uno/build/hello.hex'], ['fpga', 'vhdl', 'uart'], ['bench', undefined, undefined]]]);
});

test('#5488 #6477 a board\'s label its node\'s id: renamed, its folder renamed, its firmware\'s path and silinx.json\'s entries with it; checked as before', async () => {
  // (bench-only from the example, #6477: no System document)
  await ok('project_info', { project: 'ua' });
  assert.ok(!(await tree('ua')).includes('uart_avr.sys.json'));
  const r = await circ('ua', [{ op: 'set', id: 'M1', label: 'avr' }, { op: 'set', id: 'F1', label: 'board' }]);
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['M1: its device uno renamed avr', 'F1: its device fpga renamed board', 'folder uno/ renamed avr/', 'folder fpga/ renamed board/']);
  assert.deepEqual(await tree('ua'), ['avr/hello.asm', 'bench.circ.json', 'board/debounce.vhd', 'board/sevenseg.vhd', 'board/uart.ucf', 'board/uart.vhd', 'board/uart_rx.vhd', 'board/uart_tx.vhd']);
  // (its constraints file's path too, #5581; its cable's ends)
  const b = await bench('ua');
  assert.deepEqual(b.parts.filter(p => p.label).map(p => [p.label, p.firmware ?? p.module, p.constraints ?? null]), [['avr', 'avr/build/hello.hex', null], ['board', 'uart', 'board/uart.ucf']]);
  assert.deepEqual(b.cables, [{ id: 'serial', a: 'avr.Serial', b: 'board.uart', shifter: true }]);
  assert.deepEqual((await P.readProject('ua')).files.map(f => f.path).sort(), ['board/debounce.vhd', 'board/sevenseg.vhd', 'board/uart.vhd', 'board/uart_rx.vhd', 'board/uart_tx.vhd']);
  assert.deepEqual((await ok('check_drawing', { project: 'ua', file: BENCH })).data.warnings.map(w => w.message), []);
  // (renamed back and forth in one call: nothing moved)
  const same = await circ('ua', [{ op: 'set', id: 'M1', label: 'x' }, { op: 'set', id: 'M1', label: 'avr' }]);
  assert.deepEqual(same.text.split('\n').slice(0, 3), ['M1: its device avr renamed x', 'M1: its device x renamed avr', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
});

test('#5488 #6477 a folder that cannot be renamed (one of that name there): an error, nothing written', async () => {
  await ok('write_file', { project: 'ua', path: 'mcu/notes.txt', text: 'mine' });
  const before = await P.readFile('ua', BENCH);
  const r = await circ('ua', [{ op: 'set', id: 'M1', label: 'mcu' }]);
  assert.deepEqual([r.isError, r.text], [true, "edit_circuit: 'mcu' already exists (the bench not written)"]);
  assert.equal(await P.readFile('ua', BENCH), before);
  assert.deepEqual((await tree('ua')).filter(f => /^(avr|mcu)\//.test(f)), ['avr/hello.asm', 'mcu/notes.txt']);
});

test('#7426 #8610 a board renamed src, sim, lib, constraints, build or labs: refused with its message, nothing written', async () => {
  const before = await P.readFile('ua', BENCH);
  for (const label of ['lib', 'Src', 'build', 'Labs']) {
    const r = await circ('ua', [{ op: 'set', id: 'M1', label }]);
    assert.equal(r.isError, true, r.text);
    assert.match(r.text, new RegExp(`${label.toLowerCase()} is a reserved name of the project \\(its root's src, sim, lib, constraints, build, labs\\): name the device otherwise`));
  }
  assert.equal(await P.readFile('ua', BENCH), before);
});

test('#5488 #6477 a board deleted: its node removed, its folder kept and said, or moved to the trash (delete_folders)', async () => {
  const kept = await circ('ua', [{ op: 'delete', id: 'serial' }, { op: 'delete', id: 'M1' }]);
  assert.equal(kept.isError, false, kept.text);
  assert.ok(kept.text.split('\n').includes('folder avr/ of the removed device avr kept (delete_folders moves it to the trash)'), kept.text);
  assert.ok((await tree('ua')).includes('avr/hello.asm'));
  await P.createProject({ name: 'ub', template: 'uart-avr' });
  await ok('project_info', { project: 'ub' });
  const gone = await circ('ub', [{ op: 'delete', id: 'serial' }, { op: 'delete', id: 'M1' }], { delete_folders: true });
  assert.equal(gone.isError, false, gone.text);
  const line = gone.text.split('\n').find(l => l.startsWith('folder uno/'));
  assert.match(line, /^folder uno\/ moved to the trash \(\.trash\/ub-\d+\/uno\)$/);
  assert.deepEqual((await tree('ub')).filter(f => !f.startsWith('fpga/')), ['bench.circ.json']);
  assert.ok(fs.existsSync(path.join(P.workspaceDir(), line.match(/\((.+)\)$/)[1], 'hello.asm')), 'in the trash, to be moved back by hand');
});

test('#5488 #6477 ids and files that would leave a node\'s folder refused, nothing written', async () => {
  const before = await P.readFile('ub', BENCH);
  const refused = async (op, why) => { const r = await circ('ub', [op]); assert.deepEqual([r.isError, r.text], [true, `edit_circuit: operation 0 (${op.op}): ${why} (nothing written)`]); };
  // (an Uno placed first: its FPGA alone, the Uno taken off before, a single device; two, a multi-device project's nodes, #7925)
  await ok('edit_circuit', { project: 'ub', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 40], label: 'm' }] });
  for (const bad of ['..', '../x', 'a/b', 'a\\b', '.git']) await refused({ op: 'set', id: 'F1', label: bad }, `'${bad}' is not an id: a letter, then letters, digits and _`);
  const m = (await bench('ub')).parts.find(p => p.label === 'm').id;
  for (const fw of ['../../../etc/passwd', 'm/../fpga/uart.vhd', '/m/a.hex', 'fpga/uart.vhd', 'a.hex', 'M2/a.hex']) {
    await refused({ op: 'set', id: m, firmware: fw }, `m: its firmware '${fw}' is not in its folder m/`);
  }
  assert.notEqual(await P.readFile('ub', BENCH), before, 'm added');
  assert.equal((await bench('ub')).parts.find(p => p.label === 'm').firmware, undefined);
});

test('#5488 #6477 the regs-avr example\'s FPGA board relabelled: its register map\'s link to its HDL follows the folder', async () => {
  await P.createProject({ name: 'ra', template: 'regs-avr' });
  assert.equal(JSON.parse(await P.readFile('ra', 'fpga/pwm_regs.regs.json')).generatedFile, 'fpga/pwm_regs.vhd');
  await ok('project_info', { project: 'ra' });
  const f = (await bench('ra')).parts.find(p => p.label === 'fpga').id;
  const r = await circ('ra', [{ op: 'set', id: f, label: 'pl' }]);
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.text.split('\n').slice(0, 2), [`${f}: its device fpga renamed pl`, 'folder fpga/ renamed pl/']);
  assert.equal(JSON.parse(await P.readFile('ra', 'pl/pwm_regs.regs.json')).generatedFile, 'pl/pwm_regs.vhd');
  assert.deepEqual((await ok('check_drawing', { project: 'ra', file: 'pl/pwm_regs.regs.json' })).isError, false);
});

test('#5488 new_source in a multi-device project: the first FPGA node\'s folder, its base language; a location in a node\'s folder, that node\'s', async () => {
  await P.createProject({ name: 'ns', template: 'uart-avr' });
  const made = async (args) => (await ok('new_source', { project: 'ns', type: 'module', ...args })).data.path;
  assert.equal(await made({ name: 'blink' }), 'fpga/src/blink.vhd');
  await ok('edit_circuit', { project: 'ns', path: BENCH, operations: [{ op: 'set', id: 'F1', lang: 'verilog' }] });   // (its board part's language, #6477)
  assert.equal(await made({ name: 'count' }), 'fpga/src/count.v');
  assert.equal(await made({ name: 'shift', location: 'fpga/sub' }), 'fpga/sub/shift.v');
  assert.equal(await made({ name: 'tb_count', type: 'test_bench', module: 'count' }), 'fpga/sim/tb_count.v');
  // (a folder of no node's, or a node with no HDL: the project's preferred language)
  assert.equal(await made({ name: 'misc', location: 'other' }), 'other/misc.vhd');
  assert.equal(await made({ name: 'mine', language: 'vhdl' }), 'fpga/src/mine.vhd');
  // (#5873: each node its device's types only, in its folder: node, else the location's node; an HDL module not an
  // Arduino's, nothing written)
  const refused = async (args, message) => { const r = await call('new_source', { project: 'ns', type: 'module', ...args }); assert.equal(r.isError, true, r.text); assert.equal(r.text, `new_source: ${message}`); };
  // (#8952: the guard's words, the interface's: what the device takes said)
  const AVR = 'it takes .ino, .c, .cc, .cpp, .cxx, .h, .hh, .hpp, .S, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables';
  await refused({ name: 'glue', location: 'uno' }, `uno/glue.vhd: a .vhd file is not a source of an AVR (Arduino): ${AVR}`);
  await refused({ name: 'glue', node: 'uno' }, `uno/glue.vhd: a .vhd file is not a source of an AVR (Arduino): ${AVR}`);
  await refused({ name: 'fw', type: 'python', node: 'uno' }, `uno/fw.py: a .py file is not a source of an AVR (Arduino): ${AVR}`);
  assert.ok(!fs.existsSync(path.join(P.projectDir('ns'), 'uno/glue.vhd')));
  const sketch = await ok('new_source', { project: 'ns', type: 'sketch', name: 'morse', node: 'uno' });
  assert.deepEqual([sketch.text, sketch.data.path], ['Created Arduino Sketch \'uno/morse.ino\'.', 'uno/morse.ino']);
  assert.equal(fs.readFileSync(path.join(P.projectDir('ns'), 'uno/morse.ino'), 'utf8'), '// morse.ino: an Arduino sketch.\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n');
  assert.equal(await made({ name: 'util', type: 'c_source', location: 'uno' }), 'uno/util.c');
  assert.equal(await made({ name: 'fw', type: 'assembly', node: 'uno' }), 'uno/fw.asm');
  assert.equal(await made({ name: 'adder', node: 'fpga' }), 'fpga/src/adder.v');
  await refused({ name: 'x', node: 'nope' }, 'node: no device \'nope\' on the bench (uno, fpga, bench)');
  await refused({ name: 'x', node: 'uno', location: 'fpga' }, 'location: not in the device uno\'s folder');
});

test('#6093 new_source on a PIC24 node: its C (main.c XC16\'s starter), its assembly (a .s, xc16-as\'s), a header, in its folder; an Arduino Sketch refused', async () => {
  await P.createProject({ name: 'pns', template: 'uart-fpga-pic24' });
  const at = (p) => fs.readFileSync(path.join(P.projectDir('pns'), p), 'utf8');
  const main = await ok('new_source', { project: 'pns', type: 'c_source', name: 'main', node: 'pic' });
  assert.deepEqual([main.text, main.data.path], ['Created C Source \'pic/main.c\'.', 'pic/main.c']);
  assert.match(at('pic/main.c'), /^\/\/ main\.c: the PIC24's program \(XC16\)\.\n#include <xc\.h>\n\n#pragma config JTAGEN = OFF /);
  const s = await ok('new_source', { project: 'pns', type: 'assembly', name: 'blink', node: 'pic' });
  assert.deepEqual([s.text, s.data.path], ['Created Assembly \'pic/blink.s\'.', 'pic/blink.s']);
  assert.match(at('pic/blink.s'), /^; blink\.s: a PIC24 assembly program \(xc16-as\)\.\n    \.include "p24FJ1024GB610\.inc"\n/);
  const h = await ok('new_source', { project: 'pns', type: 'c_header', name: 'io', node: 'pic' });
  assert.deepEqual([h.text, at('pic/io.h')], ['Created C Header \'pic/io.h\'.', '// io.h: a C header of the program.\n#ifndef IO_H\n#define IO_H\n\n#endif\n']);
  const no = await call('new_source', { project: 'pns', type: 'sketch', name: 'x', node: 'pic' });
  assert.deepEqual([no.isError, no.text], [true, 'new_source: pic/x.ino: a .ino file is not a source of a PIC24: it takes .c, .h, .s, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables']);
  // (a header on an FPGA: not one of its sources)
  const fh = await call('new_source', { project: 'pns', type: 'c_header', name: 'x', node: 'fpga' });
  assert.deepEqual([fh.isError, fh.text], [true, 'new_source: C Header: not a source of an FPGA']);
});

test('#7570 an FPGA board deleted: its sources out of the project, its folder kept, said; placed again: its sources back, its top found', async () => {
  await P.createProject({ name: 'uc', template: 'uart-avr' });
  await ok('project_info', { project: 'uc' });
  const listed = async () => (await P.readProject('uc')).files.map((f) => f.path).sort();
  const SRC = ['fpga/debounce.vhd', 'fpga/sevenseg.vhd', 'fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/uart_tx.vhd'];
  assert.deepEqual(await listed(), SRC);
  const del = await circ('uc', [{ op: 'delete', id: 'serial' }, { op: 'delete', id: 'F1' }]);
  assert.equal(del.isError, false, del.text);
  assert.ok(del.text.split('\n').includes(`fpga: its sources ${SRC.join(', ')} leave the project; its folder fpga/ stays on the disk and in the Files view (Add to Project, or a device named fpga placed again, brings them back) (delete_folders moves it to the trash)`), del.text);
  assert.deepEqual(await listed(), []);
  assert.ok((await tree('uc')).includes('fpga/uart.vhd'), 'its folder kept');
  // (placed again, its default label fpga: its sources back, uart its top)
  const add = await circ('uc', [{ op: 'add', type: 'fpga-basys2', at: [40, 0] }]);
  assert.equal(add.isError, false, add.text);
  assert.ok(add.text.split('\n').includes(`fpga: its folder's sources ${SRC.join(', ')} back in the project, uart its top module`), add.text);
  assert.deepEqual(await listed(), SRC);
  assert.equal(JSON.parse(await P.readFile('uc', BENCH)).parts.find((p) => p.label === 'fpga').module, 'uart');
});

test('#7588 a single device\'s board deleted: its folder\'s sources out, its top unset, said; placed again: back, its top found', async () => {
  await P.createProject({ name: 'sd', template: 'blinky-fpga' });
  await ok('project_info', { project: 'sd' });
  const pj0 = await P.readProject('sd'), files0 = pj0.files.map((f) => f.path).sort();
  assert.ok(files0.length && files0.every((f) => f.startsWith('basys2/')), files0.join(', '));
  const part = (await bench('sd')).parts.find((p) => p.type === 'fpga-basys2');
  const del = await circ('sd', [{ op: 'delete', id: part.id }]);
  assert.equal(del.isError, false, del.text);
  const line = del.text.split('\n').find((l) => l.startsWith('basys2: its sources '));
  assert.match(line ?? del.text, /^basys2: its sources basys2\/.+ leave the project; its folder basys2\/ stays on the disk and in the Files view \(Add to Project, or a device named basys2 placed again, brings them back\)$/);
  const pj1 = await P.readProject('sd');
  assert.deepEqual([pj1.files, pj1.top, pj1.simTop, pj1.board], [[], '', '', null], 'its sources out, its tops unset, no device: a circuit (what it is its bench\'s, #7925)');
  assert.ok((await tree('sd')).includes('basys2/src/top.vhd'), 'its folder kept');
  // (placed again, its default label: its board's folder's sources back, top its top)
  const add = await circ('sd', [{ op: 'add', type: 'fpga-basys2', at: [40, 0] }]);
  assert.equal(add.isError, false, add.text);
  assert.ok(add.text.split('\n').some((l) => /^basys2: its folder's sources basys2\/.+ back in the project, top its top module$/.test(l)), add.text);
  const pj2 = await P.readProject('sd');
  assert.deepEqual([pj2.files.map((f) => f.path).sort(), pj2.top], [files0, 'top']);
});

test('#7594 edit_circuit\'s set still takes a device\'s top module, constraints file and modules (gone from its Properties: scripts keep working)', async () => {
  await P.createProject({ name: 'np', template: 'uart-avr' });
  await ok('project_info', { project: 'np' });
  const r = await circ('np', [{ op: 'set', id: 'F1', module: 'uart_tx', constraints: 'fpga/uart.ucf', modules: ['debounce'] }]);
  assert.equal(r.isError, false, r.text);
  const f = (await bench('np')).parts.find((p) => p.id === 'F1');
  assert.deepEqual([f.module, f.constraints, f.modules], ['uart_tx', 'fpga/uart.ucf', ['debounce']]);
  const back = await circ('np', [{ op: 'set', id: 'F1', module: 'uart' }]);
  assert.equal(back.isError, false, back.text);
  assert.equal((await bench('np')).parts.find((p) => p.id === 'F1').module, 'uart');
});

test('#11291 #11539 a new and an imported source of an FPGA: its folder\'s src/, alone and beside others, the first device\'s only having files; a processor\'s its folder; files there already stay', async () => {
  const add = (project, type, x) => ok('edit_circuit', { project, path: BENCH, operations: [{ op: 'add', type, at: [x, 0] }] });
  const made = async (project, args) => (await ok('new_source', { project, type: 'module', ...args })).data.path;
  const dir = process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'inv.v'), 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n');
  fs.writeFileSync(path.join(dir, 'neg.v'), 'module neg(input a, output y);\n  assign y = ~a;\nendmodule\n');
  await ok('new_project', { name: 'grown', board: 'nexys3' });
  assert.equal(await made('grown', { name: 'a0' }), 'nexys3/src/a0.vhd');
  assert.equal((await ok('import_source', { project: 'grown', files: ['inv.v'] })).data.added[0].path, 'nexys3/src/inv.v');
  await add('grown', 'fpga-basys3', 900);
  await add('grown', 'arduino-uno', 1800);
  // (the second device's first source: it went to nexys3/fpga/, the first one's folder)
  assert.equal(await made('grown', { name: 'b0', node: 'fpga' }), 'fpga/src/b0.vhd');
  assert.equal(await made('grown', { name: 'c0', type: 'sketch', node: 'uno' }), 'uno/c0.ino');
  assert.equal(await made('grown', { name: 'a1', node: 'nexys3' }), 'nexys3/src/a1.vhd');
  assert.equal((await ok('import_source', { project: 'grown', files: ['neg.v'], node: 'fpga' })).data.added[0].path, 'fpga/src/neg.v');
  assert.equal(await made('grown', { name: 'tb_b0', type: 'test_bench', module: 'b0', node: 'fpga' }), 'fpga/sim/tb_b0.vhd');
  // a file at the folder's top (as the examples of several devices have theirs): it stays, its device's source as before
  await ok('new_project_from_example', { name: 'kept', example: 'uart-avr' });
  const before = (await P.fileTree('kept')).filter((f) => /^fpga\/[^/]+\.vhd$/.test(f));
  assert.ok(before.length > 0);
  assert.equal(await made('kept', { name: 'more', node: 'fpga' }), 'fpga/src/more.vhd');
  assert.deepEqual((await P.fileTree('kept')).filter((f) => /^fpga\/[^/]+\.vhd$/.test(f)), before);
  const syn = await ok('check_syntax', { project: 'kept', top: 'more' });
  assert.doesNotMatch(syn.text, /ERROR|WARNING/, syn.text);
});
