// The kinds of source each device takes and the guard on the ways one enters a device (#7863, core/source-guard.js): a
// file's kind (a drawing's, else its name's end; a note, a symbol not judged), what each kind of device takes (its New
// Source types and its Import Source ends, core/source-types.js: one table), the refusals' words, a path's place (a
// device's folder, the bench, the Library; a project of before at its root), a folder renamed, a device's listing of a
// Library drawing, the files of an opened project its devices do not take (every example's: none).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceKindOf, takesText, sourceRefusal, placeOfPath, pathRefusal, renameRefusal, misplacedSources } from '../core/source-guard.js';
import { DEVICE_SOURCES, sourceTypesOf } from '../core/source-types.js';
import { benchFileOf } from '../core/bench-doc.js';
import { listModule } from '../core/module-drop.js';
import { normalizeCircuit } from '../core/circuit.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { missingBench } from '../core/project-bench.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const S3E = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
const PIC24 = 'it takes .c, .h, .s, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables';

test('#7863 a file\'s kind: a drawing by its drawing, else by its end; a file that is no source not judged', () => {
  assert.deepEqual(sourceKindOf('a/b.sch.json'), { type: 'schematic', end: '.json', a: 'a schematic' });
  assert.deepEqual(sourceKindOf('b.TT.json'), { type: 'boolean', end: '.json', a: 'a truth table' });
  assert.deepEqual(sourceKindOf('x.regs.json'), { type: 'regmap', end: '.json', a: 'a register map' });
  assert.deepEqual(sourceKindOf('x.vhd'), { type: null, end: '.vhd', a: 'a .vhd file' });
  assert.deepEqual(sourceKindOf('x.S'), { type: null, end: '.S', a: 'a .S file' });
  for (const f of ['README.md', 'x.sym.json', 'w.wcfg', 'bench.json', 'notes.txt', 'Makefile', '']) assert.equal(sourceKindOf(f), null, f);
});

test('#7863 what each kind of device takes, said from the one table', () => {
  const said = Object.fromEntries(Object.keys(DEVICE_SOURCES).map(k => [k, takesText(k)]));
  assert.deepEqual(said, {
    // (no circuit: a circuit is the bench's, the Library's or a Circuit project's, #8042)
    fpga: 'it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .pcf, .lpf, .cst, .ccf, .xdc, .qsf, .pdc, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs',
    design: 'it takes .v, .sv, .vh, .vhd, .vhdl, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, circuits, register maps and guided labs',   // (the bench's, #7892)
    bench: 'it takes .v, .sv, .vh, .vhd, .vhdl, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, circuits, register maps and guided labs',   // (HLS, register maps, memory files: #8132)
    library: 'it takes .v, .sv, .vh, .vhd, .vhdl, schematics, state diagrams, ASM charts, Petri nets, truth tables and circuits',
    avr: 'it takes .ino, .c, .cc, .cpp, .cxx, .h, .hh, .hpp, .S, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables',
    rp2040: 'it takes .py, .toml, .txt, .csv, .c, .h, .s, .S, .hex, state diagrams, ASM charts, Petri nets and truth tables',
    esp32: 'it takes .py, .toml, .txt, .csv, state diagrams, ASM charts, Petri nets and truth tables',
    esp32c3: 'it takes .py, .toml, .txt, .csv, .c, .h, .s, .S, .hex, state diagrams, ASM charts, Petri nets and truth tables',   // (#9232)
    rp2350: 'it takes .py, .toml, .txt, .csv, state diagrams, ASM charts, Petri nets and truth tables',
    nrf52: 'it takes .py, .txt and .csv', pic16: 'it takes .c, .h and .hex', dspic33: 'it takes .c, .h, .hex, state diagrams, ASM charts, Petri nets and truth tables', pic32: 'it takes .c, .h, .hex, state diagrams, ASM charts, Petri nets and truth tables',
    nrf52840: 'it takes .py, .txt and .csv',
    pic24: PIC24,
    ra4m1: 'it takes .c, .h, .s, .S and .hex',   // (an Uno R4's, #10124)
    stm32: 'it takes .c, .h, .s, .S, .hex, state diagrams, ASM charts, Petri nets and truth tables',
    msp430: 'it takes .c, .h, .s, .S, .hex, state diagrams, ASM charts, Petri nets and truth tables',
  });
  // (an FPGA's constraints its family's: a Spartan-3E's .ucf alone)
  assert.match(takesText('fpga', S3E), /\.hpp, .ucf|\.vhdl, \.ucf, \.mem/);
  assert.doesNotMatch(takesText('fpga', S3E), /\.xdc/);
  assert.equal(takesText('terminal'), 'it takes no source');
  // every drawing New Source makes for a kind is taken by it, and none it does not make
  const drawn = { schematic: 'x.sch.json', fsm: 'x.fsm.json', asm: 'x.asm.json', petri: 'x.pn.json', boolean: 'x.bool.json', circuit: 'x.circ.json', regmap: 'x.regs.json', lab: 'x.lab.json' };
  for (const k of Object.keys(DEVICE_SOURCES)) {
    for (const [type, f] of Object.entries(drawn)) assert.equal(sourceRefusal(k, f) === null, sourceTypesOf(k).includes(type), `${k} ${type}`);
  }
});

test('#7863 the refusals: their words; a case of the end kept (an AVR\'s .S, not .s); a project with no device\'s HDL taken (#7892)', () => {
  assert.equal(sourceRefusal('pic24', 'pic/blk.sch.json'), `pic/blk.sch.json: a schematic is not a source of a PIC24: ${PIC24}`);
  assert.equal(sourceRefusal('pic24', 'pic/a.fsm.json'), null);
  assert.equal(sourceRefusal('pic24', 'pic/a.s'), null);
  assert.equal(sourceRefusal('avr', 'uno/a.S'), null);
  assert.match(sourceRefusal('avr', 'uno/a.s'), /^uno\/a\.s: a \.s file is not a source of an AVR \(Arduino\): it takes \.ino/);
  assert.equal(sourceRefusal('stm32', 'n/seq.fsm.json'), null);   // (its C made, #7842)
  assert.equal(sourceRefusal('nrf52', 'm/seq.fsm.json'), 'm/seq.fsm.json: a state diagram is not a source of an nRF52 (micro:bit): it takes .py, .txt and .csv');
  assert.equal(sourceRefusal('esp32', 'e/main.py'), null);
  // (an Arduino's node of MicroPython: its .py, #5487)
  assert.equal(sourceRefusal('avr', 'uno/main.py', { lang: 'micropython' }), null);
  assert.match(sourceRefusal('avr', 'uno/main.py', { lang: 'c' }), /^uno\/main\.py: a \.py file is not a source of an AVR/);
  assert.match(sourceRefusal('esp32', 'e/main.c'), /^e\/main\.c: a \.c file is not a source of an ESP32/);
  assert.equal(sourceRefusal('library', 'lib/b.circ.json'), null);   // (a bench's sub-circuit, #7716)
  // (a circuit not an FPGA's: the bench's, #8042)
  assert.equal(sourceRefusal('fpga', 'basys2/src/c.circ.json', { device: S3E }), 'basys2/src/c.circ.json: a circuit is not a source of an FPGA: it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs');
  assert.equal(sourceRefusal('bench', 'src/c.circ.json'), null);
  assert.match(sourceRefusal('library', 'lib/r.regs.json'), /^lib\/r\.regs\.json: a register map is not a source of the Library/);
  assert.equal(sourceRefusal('bench', 'src/r.regs.json'), null);   // (the bench's, #8132: refused before)
  assert.equal(sourceRefusal('bench', 'src/f.cpp'), null);
  assert.match(sourceRefusal('bench', 'src/main.py'), /^src\/main\.py: a \.py file is not a source of the bench/);
  assert.equal(sourceRefusal('fpga', 'src/a.ucf', { device: S3E }), null);
  assert.match(sourceRefusal('fpga', 'src/a.xdc', { device: S3E }), /^src\/a\.xdc: a \.xdc file is not a source of an FPGA/);
  // (a Zynq's ps/: its PS program's files)
  assert.equal(sourceRefusal('fpga', 'zybo/ps/boot.ld', { ps: true }), null);
  assert.equal(sourceRefusal('design', 'src/tb_x.vhd'), null);
  assert.equal(sourceRefusal('design', 'src/x.c'), null);   // (Silinx HLS's, #8132)
  assert.match(sourceRefusal('design', 'src/x.ucf'), /a \.ucf file is not a source of the bench/);
  assert.equal(sourceRefusal('pic24', 'pic/README.md'), null);
  assert.equal(sourceRefusal(null, 'x.vhd'), null);
});

// a project of the examples: silinx.json with its bench's devices, its files, its bench's texts
function example(name) {
  const dir = path.join(ROOT, 'examples', name);
  const walk = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name), `${b}${e.name}/`) : [b + e.name]));
  const files = walk(dir).filter(f => f !== 'silinx.json'), doc = benchFileOf(files), texts = {};
  for (const f of files.filter(x => x === doc || /\.circ\.json$/.test(x))) texts[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  // (read with its bench, as the project is opened, #7925: what its bench holds, no type of project read; one of no bench
  // with the bench its migration makes, a Circuit example's)
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  return { pj: withBenchDevices(pj, (doc && texts[doc]) ?? missingBench(pj, files)?.text), files, texts };
}

test('#7863 a path\'s place: a device\'s folder, the bench, the Library; a project of before at its root its device\'s', () => {
  const up = example('uart-fpga-pic24');
  assert.deepEqual(placeOfPath(up.pj, 'pic/x.c', up), { id: 'pic', kind: 'pic24', device: null, ps: false, lang: 'c' });
  assert.equal(placeOfPath(up.pj, 'fpga/x.vhd', up).kind, 'fpga');
  assert.equal(placeOfPath(up.pj, 'src/x.vhd', up).kind, 'bench');
  assert.equal(placeOfPath(up.pj, 'lib/sim/tb.vhd', up).kind, 'library');
  // (the bench's own document the bench's, never a device's, #8042)
  assert.deepEqual(['bench/bench.circ.json', 'bench.circ.json'].map((f) => placeOfPath(up.pj, f, up)?.kind), ['bench', 'bench']);
  assert.equal(placeOfPath(up.pj, 'notes/x.vhd', up), null);
  assert.equal(pathRefusal(up.pj, 'pic/x.vhd', up), `pic/x.vhd: a .vhd file is not a source of a PIC24: ${PIC24}`);
  // a single FPGA in its folder (an example made a project, #7013): the root's src/ the bench's
  const tr = { pj: { name: 'tr', device: S3E, board: 'basys2', constraints: 'basys2/constraints/top.ucf', files: [{ path: 'basys2/src/top.vhd' }] }, files: ['basys2/src/top.vhd'], texts: {} };
  const dev = placeOfPath(tr.pj, 'basys2/src/a.vhd', tr);
  assert.deepEqual([dev.id, dev.kind], ['basys2', 'fpga']);
  assert.equal(placeOfPath(tr.pj, 'src/a.vhd', tr).kind, 'bench');
  // a project of before, its files at its root: its device's; a design project's
  const old = { pj: { name: 'old', device: S3E, board: 'basys2', files: [{ path: 'src/top.vhd' }] }, files: ['src/top.vhd'], texts: {} };
  assert.deepEqual(placeOfPath(old.pj, 'src/x.py', old), { id: 'fpga', kind: 'fpga', device: S3E, ps: false });
  assert.match(pathRefusal(old.pj, 'src/x.py', old), /^src\/x\.py: a \.py file is not a source of an FPGA/);
  const design = { pj: { name: 'd', onBench: [], files: [] }, files: [], texts: {} };
  assert.equal(placeOfPath(design.pj, 'src/a.c', design).kind, 'design');
});

test('#7863 a folder renamed: the files it carries, each judged where it goes', () => {
  const up = example('uart-fpga-pic24');
  assert.equal(renameRefusal(up.pj, 'fpga', 'pic/fpga', up), `pic/fpga/debounce.vhd: a .vhd file is not a source of a PIC24: ${PIC24}`);
  // (a device's own folder, #11645: the device renamed on the bench; to the device's very name, a folder of it, one of no device: taken)
  const whole = d => `${d} is the folder of the device ${d}: rename the device in its Properties (Name), its folder goes with it`;
  assert.equal(renameRefusal(up.pj, 'fpga', 'fpga2', up), whole('fpga'));
  assert.equal(renameRefusal(up.pj, 'fpga/', 'FPGA', up), whole('fpga'));
  assert.equal(renameRefusal(up.pj, 'pic', 'pic2', up), whole('pic'));
  const moved = { ...up, files: up.files.map(f => f.replace(/^fpga\//, 'two/')) };
  assert.equal(renameRefusal(moved.pj, 'two', 'fpga', moved), null);
  assert.equal(renameRefusal(moved.pj, 'fpga', 'x', moved), null, 'no such folder: the rename says so');
  const cased = { ...up, files: up.files.map(f => f.replace(/^fpga\//, 'FPGA/')) };
  assert.equal(renameRefusal(cased.pj, 'FPGA', 'fpga', cased), null);
  assert.equal(renameRefusal(up.pj, 'pic/lcd_uart.asm', 'pic/lcd_uart.c', up), null);
  assert.match(renameRefusal(up.pj, 'pic/lcd_uart.asm', 'pic/lcd_uart.ino', up), /^pic\/lcd_uart\.ino: a \.ino file is not a source of a PIC24/);
  // (its kind kept in its place: never refused, a file of before the PIC24 does not take too; its end's case aside)
  const stray = { ...up, files: [...up.files, 'pic/stray.vhd'] };
  assert.equal(renameRefusal(stray.pj, 'pic/stray.vhd', 'pic/old/stray2.VHD', stray), null);
  const old = { ...up, files: [...up.files, 'pic/old/stray.vhd'] };
  assert.equal(renameRefusal(old.pj, 'pic/old', 'pic/new', old), null);
});

test('#7863 a microcontroller lists a Library drawing it takes, not a schematic', () => {
  const up = example('uart-fpga-pic24'), m = normalizeCircuit(JSON.parse(up.texts['bench/bench.circ.json']));
  assert.deepEqual(listModule(m, 'pic', 'blk', { drawn: true, drawing: 'lib/blk.sch.json' }), { error: `lib/blk.sch.json: a schematic is not a source of a PIC24: ${PIC24}` });
  assert.equal(listModule(m, 'pic', 'seq', { drawn: true, drawing: 'lib/seq.fsm.json' }).line, 'seq placed in pic: its Modules now seq');
});

test('#7863 an opened project: the files its devices do not take said, a drawing\'s generated file and build/ not; every example none', () => {
  const up = example('uart-fpga-pic24');
  const files = [...up.files, 'pic/stray.vhd', 'pic/seq.fsm.json', 'pic/seq.c', 'pic/build/pic.hex', 'lib/r.regs.json'];
  assert.deepEqual(misplacedSources(up.pj, { ...up, files }), [
    `pic/stray.vhd: a .vhd file is not a source of a PIC24: ${PIC24} (left as it is: move it, or remove it from the project)`,
    'lib/r.regs.json: a register map is not a source of the Library: it takes .v, .sv, .vh, .vhd, .vhdl, schematics, state diagrams, ASM charts, Petri nets, truth tables and circuits (left as it is: move it, or remove it from the project)',
  ]);
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples'))) {
    if (!fs.existsSync(path.join(ROOT, 'examples', ex, 'silinx.json'))) continue;
    const e = example(ex);
    assert.deepEqual(misplacedSources(e.pj, e), [], ex);
  }
});
