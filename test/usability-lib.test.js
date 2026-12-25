// The usability tests' own logic (#5148, test/usability/lib/): the seeded generator, the shrinking of a failing sequence,
// and the schematic's invariants on drawings made for each (a wire's end on nothing, a net name's stub, a wire come off
// its pin, a diagonal, overlapping symbols, the junction dots, the nets, the HDL); the HDL editor's typing model and the
// wave window's values against the reference simulator (#5206); the model of a project's lifecycle (#5206, phase 2); the
// drawings' random steps on their models (#5206, phase 3): the same from a seed, each a person's, the drawing sound;
// the hierarchy's kit (#5206, phase 4): a project's modules from its files, a symbol's pins against its module's ports,
// the instances out of date, a schematic's HDL compiled with the modules below it; the Board Emulator's reference and
// I/O Pin Planning's kit (#5206, phase 5): the examples' displays, serial port and VGA picture simulated and read as a
// person reads them, a UCF's pins, the planner's table checked; a narrow screen, touch and the keyboard (#5206, phase
// 6): the fingers' paths of a pinch and a two-finger pan, a drawing's view read from its transform, a key pressed until
// its target is reached; a bench's devices and cables, a console line's file part (#9253, area A); the blinky examples'
// program as the processor boards' scenarios check it, and the lines of a Try it slowed down or paused (#9253, area B);
// an oscilloscope's trace read off its path, an RC's time constant from it, seven-segment digits read (#9253, area D).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prng, seeds, shrink } from './usability/lib/random.js';
import { danglingEnds, detachedEnds, badSegments, overlaps, junctionPoints, nets, schInvariants, hdlErrors } from './usability/lib/sch-invariants.js';
import { newDoc, normalizeDoc } from '../core/schdoc.js';
import { TypingModel, pieces, plain, fileOf, typeDesign } from './usability/lib/hdl-typing.js';
import { DESIGNS } from './usability/lib/hdl-designs.js';
import { shownValue, wrongValues, waveReference } from './usability/lib/wave-kit.js';
import { compile, elaborate } from '../core/compile.js';
import { mk, allX, format, toDec } from '../core/values.js';
import { ProjectModel, KIND_NAMES } from './usability/lib/project-model.js';
import { benchDevices, fileSplit, BenchSession } from './usability/lib/bench-project.js';
import { ANY, modelDiff, freshName, segDist, modelRun } from './usability/lib/draw-random.js';
import { drawDiagnostics, drawHdlErrors } from './usability/lib/draw-kit.js';
import { FSM_VOCAB, fsmModel, fsmTolerate } from './usability/lib/fsm-random.js';
import { ASM_VOCAB, asmModel, asmTolerate } from './usability/lib/asm-random.js';
import { PN_VOCAB, pnModel } from './usability/lib/pn-random.js';
import { TT_VOCAB, ttModel, column } from './usability/lib/tt-random.js';
import { pinchPaths, panPaths, viewOfTransform } from './usability/lib/touch-actions.js';
import { pressUntil } from './usability/lib/key-actions.js';
import { STATE_R } from '../core/fsm.js';
import { shapeTable, parseExpr, exprColumn, normalizeTable } from '../core/logic.js';
import { modulesOf, symbolPortsWrong, staleInstances, hierHdlErrors, topErrors } from './usability/lib/hier-kit.js';
import { boardReference, displayOf, serialOf, serialFrames, vgaFrameOf, vgaSummary } from './usability/lib/board-ref.js';
import { displayText, earliestNumber } from './usability/lib/emu-actions.js';
import { ucfPins, pinInvariants } from './usability/lib/pin-actions.js';
import { uartFrames, serialText } from '../core/uart.js';
import { instanceParams, generateHdl } from '../core/schdoc.js';
import { knightAt, blinkyLeds, blinkyLcd, SLOW, PAUSED } from './usability/lib/mcu-actions.js';
import { rcTau, pathPoints, sevenSeg } from './usability/lib/analog-actions.js';
import { symbolPins as pinsOf } from '../core/schdoc-symbols.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const inv = (id, name, x, y) => ({ id, type: 'inv', x, y, rot: 0, mirror: false, name, params: { width: 1 } });
const P = (x, y) => ({ x, y });
// U1 at (80, 90): I (80, 100), O (160, 100); U2 at (300, 90): I (300, 100), O (380, 100)
function two() {
  const d = newDoc('two', 'vhdl');
  d.symbols.push(inv('S1', 'U1', 80, 90), inv('S2', 'U2', 300, 90));
  d.ports.push({ id: 'P1', name: 'a', dir: 'in', width: 1, x: 40, y: 100 }, { id: 'P2', name: 'y', dir: 'out', width: 1, x: 440, y: 100 });
  d.wires.push({ id: 'W1', points: [P(40, 100), P(80, 100)] }, { id: 'W2', points: [P(160, 100), P(300, 100)] }, { id: 'W3', points: [P(380, 100), P(440, 100)] });
  return normalizeDoc(d);
}

test('usability: the seeded generator: the same numbers from a seed on every machine, others from another; int, pick, weighted', () => {
  const a = prng(8), b = prng(8), c = prng(9);
  const xs = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(Array.from({ length: 5 }, () => b.next()), xs);
  assert.notDeepEqual(Array.from({ length: 5 }, () => c.next()), xs);
  // (mulberry32's first number of seed 1, as its reference implementation gives it)
  assert.equal(prng(1).next(), 0.6270739405881613);
  const r = prng(3);
  for (let i = 0; i < 200; i++) { const n = r.int(-3, 3); assert.ok(Number.isInteger(n) && n >= -3 && n <= 3); }
  assert.equal(r.pick([]), undefined);
  const w = prng(4), count = { a: 0, b: 0 };
  for (let i = 0; i < 1000; i++) count[w.weighted([{ k: 'a', weight: 9 }, { k: 'b', weight: 1 }]).k]++;
  assert.ok(count.a > 800 && count.b > 50, JSON.stringify(count));
});

test('usability: the seeds: the fixed ones and the week\'s, or SILINX_USABILITY_SEED\'s alone', () => {
  const day = 864e5, t = Date.UTC(2026, 10, 22);
  const saved = process.env.SILINX_USABILITY_SEED;
  delete process.env.SILINX_USABILITY_SEED;
  try {
    assert.deepEqual(seeds([1, 2], t), [1, 2, Math.floor(t / (7 * day))]);
    assert.deepEqual(seeds([1, 2], t + day).at(-1), seeds([1, 2], t).at(-1), 'the same week');
    assert.notEqual(seeds([], t + 7 * day)[0], seeds([], t)[0], 'the next week');
    process.env.SILINX_USABILITY_SEED = '2968';
    assert.deepEqual(seeds([1, 2], t), [2968]);
  } finally {
    if (saved == null) delete process.env.SILINX_USABILITY_SEED; else process.env.SILINX_USABILITY_SEED = saved;
  }
});

test('usability: a failing sequence shrunk to the steps that still fail; a sequence that fails at once kept; the time bounded', async () => {
  // it fails when 'b' comes after 'a' (with anything between)
  const fails = (l) => { const i = l.indexOf('a'); return i >= 0 && l.indexOf('b', i) > i; };
  assert.deepEqual(await shrink(['x', 'a', 'y', 'z', 'b', 'w'], async (l) => fails(l)), ['a', 'b']);
  assert.deepEqual(await shrink(['a', 'b'], async (l) => fails(l)), ['a', 'b']);
  let tries = 0;
  assert.deepEqual(await shrink(['x', 'a', 'b'], async (l) => { tries++; return fails(l); }, { ms: -1 }), ['x', 'a', 'b'], 'no time: as it was');
  assert.equal(tries, 0);
});

test('usability: the schematic\'s invariants: a sound drawing holds them all, its nets, its HDL in VHDL and Verilog', () => {
  const d = two();
  assert.deepEqual(schInvariants(d), {});
  assert.deepEqual(danglingEnds(d), []);
  assert.deepEqual(nets(d), ['U1.I port:a', 'U1.O U2.I', 'U2.O port:y']);
  assert.deepEqual(hdlErrors(d), []);
  // the gates example as shipped
  const gates = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/gates-fpga/src/gates.sch.json'), 'utf8'));
  assert.deepEqual(schInvariants(gates), {});
  assert.deepEqual(danglingEnds(gates), [], 'its net names\' stubs are no loose ends');
  assert.equal(nets(gates).length, 22);
});

test('usability: the schematic\'s invariants: a loose end, a wire come off its pin, a diagonal, overlapping symbols said', () => {
  const d = two();
  // W2 ends 10 short of U2's input: a loose end, and a wire come off its pin since the drawing before
  const e = structuredClone(d);
  e.wires[1].points[1] = P(290, 100);
  assert.deepEqual(danglingEnds(e).map((x) => x.text), ["wire W2's end (290, 100) on nothing"]);
  assert.deepEqual(detachedEnds(d, e), ["wire W2's last end came off its pin"]);
  assert.deepEqual(detachedEnds(d, e, { except: ['W2'] }), [], 'a wire the step may free');
  // a net name on it: no loose end (its net joined by its name)
  e.labels.push({ id: 'L1', x: 200, y: 100, net: 'n' });
  assert.deepEqual(danglingEnds(e), []);
  // a diagonal, a segment of no length
  const f = structuredClone(d);
  f.wires[1].points = [P(160, 100), P(160, 100), P(300, 120)];
  assert.deepEqual(badSegments(f), ['wire W2: a segment of no length at (160, 100)', 'wire W2: a diagonal segment (160, 100) to (300, 120)']);
  // U2 dropped onto U1
  const g = structuredClone(d);
  g.symbols[1].x = 100;
  assert.deepEqual(overlaps(g), ['symbols U1 and U2 overlap']);
  assert.ok(Object.keys(schInvariants(g)).includes('overlapping symbols'));
});

test('usability: the junction dots: where three branches meet, wires\' and a pin\'s; none where two wires only meet or cross', () => {
  const d = two();
  assert.deepEqual(junctionPoints(d), []);
  // a T on W2 at (230, 100) down to (230, 160): a dot there
  d.wires.push({ id: 'W4', points: [P(230, 100), P(230, 160)] });
  assert.deepEqual(junctionPoints(d), ['230,100']);
  // a second wire on U1's output pin: the pin and two wires, a dot
  d.wires.push({ id: 'W5', points: [P(160, 100), P(160, 160)] });
  assert.deepEqual(junctionPoints(d), ['160,100', '230,100']);
  // a wire crossing W2 (no vertex there): no dot
  d.wires.push({ id: 'W6', points: [P(260, 60), P(260, 140)] });
  assert.deepEqual(junctionPoints(d), ['160,100', '230,100']);
});

test('usability: the circuit\'s invariants: the breadboard example holds them; a wire come off, a loose end, a short said', async () => {
  const { circInvariants, circDangling, circDetached, circNets, circHdlErrors, circDiagnostics } = await import('./usability/lib/circ-invariants.js');
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/breadboard-circuit/bench/bench.circ.json'), 'utf8'));
  assert.deepEqual(circInvariants(m), {});
  assert.deepEqual(circDangling(m), []);
  assert.deepEqual(circDiagnostics(m), []);
  assert.deepEqual(circHdlErrors(m), []);
  assert.equal(circNets(m).length, 30);
  // U2's VCC wire (w11: its pin 14 at (19, 4) to the + rail) moved off the board: its end on nothing, come off its pin
  const e = structuredClone(m);
  e.wires.find((w) => w.id === 'w11').points[0] = [19, 30];
  assert.deepEqual(circDangling(e).map((x) => x.text), ["wire w11's end (19, 30) on nothing"]);
  assert.deepEqual(circDetached(m, e), ["wire w11's first end came off its pin"]);
  assert.deepEqual(circDetached(m, e, { except: ['w11'] }), []);
  assert.deepEqual(Object.keys(circInvariants(e)), ['errors'], 'U2 not powered');
  // the top rails' + and − joined: a short circuit, an error
  const f = structuredClone(m);
  f.wires.push({ id: 'w99', points: [[10, -4], [10, -3]] });
  assert.match(circInvariants(f).errors[0], /^error: Short circuit: the supply's \+ and − are joined/);
});

test('usability: the HDL editor\'s typing model: brackets and quotes closed and typed over, Enter carrying the rest, a completion, a line\'s end', () => {
  const m = new TypingModel();
  // ( closed before the end of the line; ) typed over the one it put
  m.typeAll('f(a)');
  assert.deepEqual([m.text, m.pos], ['f(a)', 4]);
  // a quote after a space closed, typed over; after a word's letter not (4'd0); ( before a closing one closed too
  m.typeAll(" <= '1'; x = 4'd0; (others => '0')");
  assert.equal(m.text, "f(a) <= '1'; x = 4'd0; (others => '0')");
  // ( before a letter not closed
  const n = new TypingModel('ab');
  n.pos = 1;
  n.type('(');
  assert.deepEqual([n.text, n.pos], ['a(b', 2]);
  // Enter: the text after the cursor carried to the new line, its spaces dropped, the line indented as given
  const e = new TypingModel();
  e.typeAll('port (clk : in std_logic;');
  assert.equal(e.text, 'port (clk : in std_logic;)');
  e.enter(8);
  assert.deepEqual([e.text, e.pos], ['port (clk : in std_logic;\n        )', 34]);
  e.typeAll('q : out bit);');
  assert.equal(e.text, 'port (clk : in std_logic;\n        q : out bit);');
  // Enter on a line of spaces only: it is emptied
  e.enter(2);
  e.enter(0);
  assert.equal(e.text, 'port (clk : in std_logic;\n        q : out bit);\n\n');
  // a completion's rest inserted; the end of a line
  const c = new TypingModel('a\nbc\n');
  c.endOf(2);
  assert.equal(c.pos, 4);
  c.typeAll(' std_logic_v');
  c.complete('ector');
  assert.equal(c.text, 'a\nbc std_logic_vector\n');
  c.endOf(1);
  c.type(';');
  assert.equal(c.text, 'a;\nbc std_logic_vector\n');
});

test('usability: the lines typed with completions: their pieces, their text; the designs typed by the model are their files, and compile', () => {
  assert.deepEqual(pieces('q : out [[std_logic_v|ector]](3 downto 0));'), [{ type: 'q : out ' }, { prefix: 'std_logic_v', rest: 'ector' }, { type: '(3 downto 0));' }]);
  assert.deepEqual(pieces('[[pose|dge]]'), [{ prefix: 'pose', rest: 'dge' }]);
  assert.equal(plain('use [[ieee.nu|meric_std.all]];'), 'use ieee.numeric_std.all;');
  assert.equal(fileOf([{ indent: 0, line: 'a' }, { indent: 2, line: '[[b|c]]' }]), 'a\n  bc\n');
  for (const [lang, D] of Object.entries(DESIGNS)) {
    // the model, every line as intended: the design's file; with its mistake: the file without the fix, the fix then
    assert.equal(typeDesign(D.lines.map((l) => ({ ...l, typed: undefined }))).text, D.text, lang);
    const m = typeDesign(D.lines);
    assert.notEqual(m.text, D.text, `${lang}: the mistake`);
    m.endOf(D.fix.line);
    m.typeAll(D.fix.type);
    assert.equal(m.text, D.text, `${lang}: fixed`);
    // the design compiles and elaborates, no warnings; with its mistake, an error
    const lib = compile([{ path: D.file, text: D.text }]);
    assert.deepEqual([...lib.errors, ...elaborate(lib, 'counter').diags].filter((d) => d.severity !== 'note').map((d) => d.message), [], lang);
    const bad = compile([{ path: D.file, text: typeDesign(D.lines).text }]);
    assert.ok(bad.errors.some((d) => d.severity === 'error'), `${lang}: the mistake an error`);
  }
});

test('usability: the wave window\'s values: written in each radix, against core\'s formats; the reference\'s at a time; a wrong one said', () => {
  const v = mk(8, 0x2An), b = mk(1, 1n);
  assert.deepEqual(['default', 'hex', 'bin', 'udec'].map((r) => shownValue(v, { kind: 'logic' }, r)), ['2A', '2A', '00101010', '42']);
  assert.equal(shownValue(v, { kind: 'logic' }, 'hex'), format(v, 'hex').toUpperCase());
  assert.equal(shownValue(v, { kind: 'logic' }, 'udec'), toDec(v, false));
  assert.equal(shownValue(mk(6, 0x05n), { kind: 'logic' }, 'hex'), '05');
  assert.equal(shownValue(b, { kind: 'logic' }), '1');
  assert.equal(shownValue(mk(1, 1n), { kind: 'bool' }), 'TRUE');
  assert.equal(shownValue(mk(32, 0xFFFFFFFFn), { kind: 'int' }), '-1');
  assert.equal(shownValue([mk(1)], { kind: 'array' }), '(array)');
  assert.deepEqual(['hex', 'bin', 'udec'].map((r) => shownValue(allX(4), { kind: 'logic' }, r)), ['X', 'XXXX', 'X']);
  assert.equal(shownValue(mk(8, 0x0Fn, 0xF0n), { kind: 'logic' }, 'hex'), 'XF');
  // the reference: a counter's bench run 100 ns, its values at times; a window showing another value said
  const TB = 'module tb; reg clk = 0; wire [3:0] q; reg rst = 1, en = 1;\n  counter uut (.clk(clk), .rst(rst), .en(en), .q(q));\n  always #5 clk = ~clk;\n  initial #12 rst = 0;\nendmodule\n';
  const ref = waveReference([{ path: DESIGNS.verilog.file, text: DESIGNS.verilog.text }, { path: 'tb.v', text: TB }], 'tb', 100000);
  assert.deepEqual(ref.rows, ['tb.clk', 'tb.q', 'tb.rst', 'tb.en']);
  // (the rising edges at 5, 15, 25… ns: reset at 5, then counted from 15)
  assert.deepEqual([4000, 5000, 15000, 44999, 45000].map((t) => shownValue(ref.at('tb.q', t).v, ref.at('tb.q', t).t, 'udec')), ['X', '0', '1', '3', '4']);
  const doc = { rows: [['tb.q', 'udec'], ['tb.clk', 'default']], cursor: 45000, values: ['4', '1'] };
  assert.deepEqual(wrongValues(doc, ref), []);
  assert.deepEqual(wrongValues({ ...doc, values: ['3', '1'] }, ref), ['tb.q at 45000 ps (udec): shown "3", the reference\'s "4"']);
  assert.deepEqual(wrongValues({ ...doc, rows: [['tb.nope', 'default']], values: [''] }, ref), ['tb.nope: not in the reference']);
});

// a project with a source of each kind, as the lifecycle's scenario makes them
function everyKind() {
  const m = new ProjectModel('P');
  for (const [k, n, o] of [['vhdl', 'alu'], ['verilog', 'cnt'], ['sch', 'sheet'], ['fsm', 'ctl'], ['asm', 'seq'], ['tt', 'dec'], ['pn', 'net'], ['circ', 'board'],
    ['tb', 'tb_alu', { uut: 'alu' }], ['ucf', 'pins'], ['mem', 'rom'], ['c', 'add'], ['cpp', 'mul'], ['lab', 'lab1'], ['clock', 'clkgen'], ['bram', 'ram']]) m.add(k, n, o);
  return m;
}

test('usability: the project\'s model: a source of each kind: the Design pane\'s rows, the files on disk and silinx.json\'s, the modules, the editors', () => {
  const m = everyKind();
  assert.deepEqual(KIND_NAMES.length, 16);
  // (one row per module by name, the drawing's badge first, [VHDL] last; the wizards' instances under theirs; the empty
  // ASM chart and state diagram modules too, their HDL made from the start, #7839, #7944; the bench's circuit after the
  // device's rows, no language badge, #8042, #8083)
  assert.deepEqual(m.rows(), ['add [C*] [VHDL-93]', 'alu [VHDL-93*]',
    'clkgen [Clocking Wizard*] [VHDL-93]', '  u_bufg_clk0 : BUFG (primitive)', '  u_dcm : DCM_SP (primitive)', '  u_ibufg : IBUFG (primitive)',
    'cnt [Verilog*] [VHDL-93]', 'ctl [FSM*] [Schematic] [VHDL-93]', 'dec [Algebra*] [Schematic] [VHDL-93]', 'mul [C++*] [VHDL-93]', 'net [Petri*] [FSM] [VHDL-93]',
    'ram [Block Memory*] [VHDL-93]', '  u_ram_0_0 : RAMB16_S9 (primitive)', 'seq [ASM*] [VHDL-93]', 'sheet [Schematic*] [VHDL-93]',
    'board [Circuit*] [Schematic]']);
  // (a single device's files in its folder, basys2/, #7200; the bench's file, its circuit and a guided lab's at the root,
  // #7426, #8083, #7299; no HDL file of the bench's circuit, the bench having no target language, #8219, #8351)
  assert.deepEqual(m.tree(), ['basys2/constraints/pins.ucf', 'basys2/sim/tb_alu.vhd', 'basys2/src/add.c', 'basys2/src/alu.vhd',
    'basys2/src/clkgen.vhd', 'basys2/src/cnt.v', 'basys2/src/ctl.fsm.json', 'basys2/src/ctl.vhd', 'basys2/src/dec.bool.json', 'basys2/src/dec.vhd', 'basys2/src/mul.cpp',
    'basys2/src/net.pn.json', 'basys2/src/net.vhd', 'basys2/src/ram.vhd', 'basys2/src/rom.mem', 'basys2/src/seq.asm.json', 'basys2/src/seq.vhd', 'basys2/src/sheet.sch.json', 'basys2/src/sheet.vhd',
    'bench.circ.json', 'labs/lab1.lab.json', 'src/board.circ.json']);
  assert.deepEqual(m.files(), ['basys2/sim/tb_alu.vhd:sim', 'basys2/src/alu.vhd:design', 'basys2/src/clkgen.vhd:design', 'basys2/src/cnt.v:design', 'basys2/src/ctl.vhd:design',
    'basys2/src/dec.vhd:design', 'basys2/src/net.vhd:design', 'basys2/src/ram.vhd:design', 'basys2/src/seq.vhd:design', 'basys2/src/sheet.vhd:design']);
  assert.deepEqual(m.modules(), ['alu', 'clkgen', 'cnt', 'ctl', 'dec', 'net', 'ram', 'seq', 'sheet', 'tb_alu']);
  assert.deepEqual([m.top, m.simTop, m.constraints, m.excluded()], ['', 'tb_alu', 'basys2/constraints/pins.ucf', []]);
  // (the wizards' modules open no editor: the guided lab's still in front)
  assert.deepEqual([m.docs.length, m.active], [14, 'file:labs/lab1.lab.json']);
  // (an empty state diagram's and ASM chart's emptiness: not an error while they open, #7540)
  assert.deepEqual(m.errors(), []);
  assert.throws(() => m.add('vhdl2', 'x'), /no kind vhdl2/);
  assert.throws(() => m.setTop('nothing'), /no source nothing/);
});

test('usability: the project\'s model: the top first, a source removed and back, a module renamed (its file, its editor, the bench\'s unit under test), a clone', () => {
  const m = everyKind();
  m.setTop('cnt');
  assert.equal(m.rows()[0], '▲cnt [Verilog*] [VHDL-93]');
  // (the device's constraints file its top's, a constraints file per top module, #8302, #8351)
  assert.equal(m.constraints, 'basys2/constraints/cnt.ucf');
  m.closeDoc('file:labs/lab1.lab.json');
  assert.equal(m.active, 'file:basys2/src/mul.cpp', 'the tab before it in front');
  m.remove('net');
  assert.ok(!m.rows().some((r) => r.startsWith('net ')));
  assert.deepEqual([m.excluded(), m.files().includes('basys2/src/net.vhd:design'), m.tree().includes('basys2/src/net.vhd'), m.docs.includes('pn:basys2/src/net.pn.json')], [['basys2/src/net.pn.json'], false, true, false]);
  m.restore('net');
  assert.deepEqual([m.excluded(), m.files().includes('basys2/src/net.vhd:design')], [[], true]);
  m.openDoc('file:basys2/src/alu.vhd');
  m.rename('alu', 'alu2');
  assert.deepEqual([m.active, m.docs.includes('file:basys2/src/alu.vhd'), m.source('tb_alu').uut, m.files().includes('basys2/src/alu2.vhd:design'), m.modules().includes('alu2')],
    ['file:basys2/src/alu2.vhd', false, 'alu2', true, true]);
  m.rename('cnt', 'cnt2');
  assert.equal(m.top, 'cnt2');
  const c = m.clone('Q');
  assert.deepEqual([c.name, c.docs, c.active, c.rows(), c.tree(), c.files()], ['Q', [], null, m.rows(), m.tree(), m.files()]);
  c.remove('dec');
  assert.ok(m.rows().some((r) => r.startsWith('dec ')), 'the clone\'s sources its own');
});

test('usability: the drawings\' models: the first difference said where, ANY matching anything; the editors\' new names; a point\'s distance to a segment', () => {
  assert.equal(modelDiff({ a: [{ id: ANY, x: 1 }] }, { a: [{ id: 's9', x: 1 }] }), null);
  assert.equal(modelDiff({ a: [{ id: ANY, x: 1 }] }, { a: [{ id: 's9', x: 2 }] }), 'a[0].x: 2, expected 1');
  assert.equal(modelDiff({ a: [1, 2] }, { a: [1] }), 'a: 1 items, expected 2 ([1])');
  assert.equal(modelDiff({ o: { k: 1 } }, { o: { k: 1, j: 2 } }), 'o.j: 2, expected undefined');
  assert.equal(freshName('s', ['S0', 'IDLE', 's1']), 'S2');
  assert.equal(freshName('p', ['none', 'P1'], 1, 'p'), 'p2');
  assert.equal(segDist({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
  assert.equal(segDist({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
});

/** A model on its example's document: the full document again, for the editors' checks and the HDL. */
const asDoc = (doc, m) => {
  const out = { ...doc };
  for (const [k, v] of Object.entries(m)) out[k] = Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? { ...(doc[k]?.find?.((y) => y.id === x.id) || {}), ...x } : x)) : v;
  return out;
};
const example = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', p), 'utf8'));
/** A vocabulary's sequences on its example's model, seeds 1 to 6, 40 steps: the same steps from a seed, others from
 *  another; every model sound (the drawing's check: no errors but the tolerated, its HDL compiled and elaborated when it
 *  has none) and `each(model)` holding. */
function soundRuns(kind, vocab, model, doc, { tolerate = () => false, each = () => {} }) {
  const run = (seed) => modelRun(vocab, model(doc), { seed, n: 40, prng });
  assert.deepEqual(run(1).steps, run(1).steps);
  assert.notDeepEqual(run(1).steps, run(2).steps);
  const names = new Set();
  for (let seed = 1; seed <= 6; seed++) {
    const { steps, models } = run(seed);
    assert.equal(steps.length, 40, `seed ${seed}: a step at every draw`);
    for (const st of steps) names.add(st.name);
    models.forEach((m, i) => {
      const d = asDoc(doc, m), errs = drawDiagnostics(kind, d).filter((x) => x.startsWith('error'));
      assert.ok(!errs.length || tolerate(errs), `seed ${seed}, model ${i}: ${errs}`);
      if (!errs.length) assert.deepEqual(drawHdlErrors(kind, d), [], `seed ${seed}, model ${i}: its HDL`);
      each(m, `seed ${seed}, model ${i}`);
    });
  }
  // (every action drawn, but those a step does only after another)
  assert.deepEqual([...names].sort(), vocab.filter((v) => v.weight).map((v) => v.name).sort());
}
const apart = (list, min, what) => list.forEach((a, i) => list.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= min, `${what}: ${a.id} and ${b.id} too close`)));
const unique = (names, what) => assert.equal(new Set(names.map((x) => x.toLowerCase())).size, names.length, `${what}: a name twice: ${names}`);

test('usability: the state diagram\'s random steps (traffic): the same from a seed; states in free room, names unique, the initial state kept; the check and the HDL sound', () => {
  const doc = example('traffic-fpga/src/traffic.fsm.json');
  soundRuns('fsm', FSM_VOCAB, fsmModel, doc, {
    tolerate: fsmTolerate,
    each(m, at) {
      apart(m.states, 2 * STATE_R + 50, at);
      unique(m.states.map((s) => s.name), at);
      assert.equal(m.initial, 's1', at);
      for (const t of m.transitions) assert.ok(m.states.some((s) => s.id === t.from) && m.states.some((s) => s.id === t.to), `${at}: ${t.id}'s states`);
    },
  });
  // (the errors tolerated: two "otherwise" transitions, a transition drawn before its condition is typed; no other)
  assert.ok(fsmTolerate(['error: State CARS has 2 otherwise transitions (else, @else, default, others, otherwise, true, 1 or no condition), to NIGHT, WALK; a state has one at most']));
  assert.ok(!fsmTolerate(["error: Two states are named 'GO' (letter case does not count)"]));
});

test('usability: the ASM chart\'s random steps (the lock\'s timer): the same from a seed; boxes apart, exits to state boxes, names unique; Validate and the HDL sound', () => {
  const doc = example('lock-fpga/src/timer.asm.json');
  const base = new Set(doc.edges.map((e) => `${e.from}.${e.port}>${e.to}`));
  soundRuns('asm', ASM_VOCAB, asmModel, doc, {
    tolerate: asmTolerate,
    each(m, at) {
      m.nodes.forEach((a, i) => m.nodes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= 140 || Math.abs(a.y - b.y) >= 60, `${at}: ${a.id} on ${b.id}`)));
      unique(m.nodes.filter((n) => n.type === 'state').map((n) => n.name), at);
      // (an arrow the steps drew: to a state box, or to the box added on its exit)
      for (const e of m.edges) {
        const to = m.nodes.find((n) => n.id === e.to);
        assert.ok(base.has(`${e.from}.${e.port}>${e.to}`) || to.type === 'state' || /new/.test(to.id), `${at}: ${e.id} to ${to.type} ${to.id}`);
      }
    },
  });
  assert.ok(asmTolerate(["error: Decision 'tick' has no 0 (false) branch", "error: State 'S0' has no exit (next state path)"]));
  assert.ok(!asmTolerate(["error: Loop through decision/output boxes without a state (in the block of state 'IDLE')"]));
});

test('usability: the Petri net\'s random steps (the lock\'s alarm): the same from a seed; nodes apart, names unique, tokens within capacity, no two arcs the same way, arcs back drawn; Check and the HDL sound', () => {
  const doc = example('lock-fpga/src/alarm.pn.json');
  let back = 0;
  soundRuns('pn', PN_VOCAB, pnModel, doc, {
    each(m, at) {
      apart([...m.places, ...m.transitions], 90, at);
      unique([...m.places, ...m.transitions].map((n) => n.name).concat(['fail', 'opened', 'fails', 'alarm']), at);
      for (const p of m.places) assert.ok(p.tokens <= p.capacity, `${at}: ${p.name}'s tokens`);
      for (const a of m.arcs) assert.ok(!m.arcs.some((b) => b !== a && b.from === a.from && b.to === a.to), `${at}: ${a.id} twice`);
      // (an arc back beside another, one each way: the two drawn apart, #5266)
      if (m.arcs.some((a) => m.arcs.some((b) => b.from === a.to && b.to === a.from))) back++;
    },
  });
  assert.ok(back > 0, 'an arc drawn back beside another');
});

test('usability: the truth table\'s random steps (the traffic lamps): the same from a seed; each step\'s table as core\'s (shapeTable, the expressions\' columns), the HDL sound', () => {
  const doc = normalizeTable(example('traffic-fpga/src/lamps.bool.json'));
  soundRuns('tt', TT_VOCAB, ttModel, doc, { each: (m, at) => { for (const o of m.outputs) assert.match(m.table[o], new RegExp(`^[01X]{${1 << m.inputs.length}}$`), `${at}: ${o}`); } });
  // each step's model against core's own table for the same step (its Inputs and Outputs boxes' shapeTable, an
  // expression's parseExpr and exprColumn): the model computed apart from it, the same
  const shaped = { addInput: 1, removeInput: 1, renameInput: 1, addOutput: 1, removeOutput: 1, renameOutput: 1 };
  for (let seed = 1; seed <= 6; seed++) {
    const r = prng(seed);
    let d = doc;
    for (let i = 0; i < 40; i++) {
      const m = ttModel(d);
      const opts = TT_VOCAB.filter((v) => v.weight && !/^(undo|redo)$/.test(v.name)).map((v) => ({ v, args: v.gen(d, r) })).filter((x) => x.args);
      const { v, args } = r.weighted(opts.map((x) => ({ ...x, weight: x.v.weight })));
      const want = v.apply(JSON.parse(JSON.stringify(m)), args, { id: () => '?', any: (x) => x });
      if (shaped[v.name]) {
        const ins = v.name.endsWith('Input') ? want.inputs : m.inputs, outs = v.name.endsWith('Output') ? want.outputs : m.outputs;
        d = shapeTable(d, ins, outs);
      } else if (v.name === 'expr') {
        assert.equal(column(m, args.text), exprColumn(parseExpr(args.text, { vars: m.inputs }), m.inputs), `${args.text} on ${m.inputs}`);
        d = normalizeTable({ ...d, table: want.table, exprs: want.exprs });
      } else d = normalizeTable({ ...d, table: want.table, exprs: want.exprs, forms: want.forms });
      assert.equal(modelDiff(want, ttModel(d)), null, `seed ${seed}, step ${i}: ${v.name} ${JSON.stringify(args)}`);
    }
  }
});

// (#5206, phase 4) a 2-to-1 multiplexer pick, its symbol of its own (b and a on the left, y on the right, s at the
// bottom); a top holding an instance of it, each pin wired to an I/O marker of its name
const PICK = (ports, sel) => `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity pick is\n  port (\n    ${ports}\n    y : out std_logic\n  );\nend entity pick;\n\narchitecture rtl of pick is\nbegin\n  ${sel}\nend architecture rtl;\n`;
const PICK_AB = PICK('a, b, s : in std_logic;', "y <= b when s = '1' else a;"), PICK_AC = PICK('a, c, s : in std_logic;', "y <= c when s = '1' else a;");
const PICK_SYM = JSON.stringify({ version: 1, kind: 'symbol', module: 'pick', pins: [{ name: 'b', side: 'W' }, { name: 'a', side: 'W' }, { name: 'y', side: 'E' }, { name: 's', side: 'S' }], spacing: 20, width: 100, height: null, title: 'top' });
function pickTop(mods, lang) {
  const d = newDoc('top', lang);
  const s = { id: 'S1', type: 'module', x: 300, y: 200, rot: 0, mirror: false, name: 'u1', params: { module: 'pick', generics: {}, ...instanceParams(mods.pick) } };
  d.symbols.push(s);
  for (const p of pinsOf(s, mods)) {
    const b = { x: p.x + (p.side === 'W' ? -60 : p.side === 'E' ? 60 : 0), y: p.y + (p.side === 'S' ? 60 : 0) };
    d.wires.push({ id: `W_${p.name}`, points: [P(p.x, p.y), b] });
    d.ports.push({ id: `P_${p.name}`, name: p.name, dir: p.dir === 'out' ? 'out' : 'in', width: 1, x: b.x, y: b.y });
  }
  return normalizeDoc(d, { modules: mods });
}

test('usability: the hierarchy\'s kit: a project\'s modules from its files, with their symbols; a symbol\'s pins against its module\'s ports', () => {
  const mods = modulesOf({ 'src/pick.vhd': PICK_AB, 'src/pick.sym.json': PICK_SYM, 'src/notes.txt': 'not HDL' });
  assert.deepEqual(Object.keys(mods), ['pick']);
  assert.deepEqual(mods.pick.ports.map((q) => `${q.name}:${q.dir}`), ['a:in', 'b:in', 's:in', 'y:out']);
  assert.deepEqual(mods.pick.symbol.pins.map((q) => `${q.name}:${q.side}`), ['b:W', 'a:W', 'y:E', 's:S']);
  assert.equal(mods.pick.symbolFile, 'src/pick.sym.json');
  // the module changed (b renamed c): its symbol's pins in step with it (c added, b dropped)
  assert.deepEqual(modulesOf({ 'src/pick.vhd': PICK_AC, 'src/pick.sym.json': PICK_SYM }).pick.symbol.pins.map((q) => `${q.name}:${q.side}`), ['a:W', 'y:E', 's:S', 'c:W']);
  // the symbol's pins: the same ones in any order and case; a port with none, a pin of no port, a pin twice
  const sym = (names, module = 'pick') => ({ module, pins: names.map((name) => ({ name, side: 'W' })) });
  assert.deepEqual(symbolPortsWrong(sym(['Y', 's', 'b', 'a']), mods), []);
  assert.deepEqual(symbolPortsWrong(sym(['a', 'c', 's', 'y']), mods), ['port b of pick has no pin', 'pin c is no port of pick']);
  assert.deepEqual(symbolPortsWrong(sym(['a', 'b', 's', 'y', 'a']), mods), ['pin a twice']);
  assert.deepEqual(symbolPortsWrong(sym(['a'], 'other'), mods), ["no module 'other' in the project's HDL"]);
  assert.deepEqual(symbolPortsWrong(null, mods), ['no symbol']);
});

test('usability: the hierarchy\'s kit: the instances out of date; a schematic\'s HDL in VHDL and Verilog compiled with the modules below it, its own module\'s file left out', () => {
  const files = { 'src/pick.vhd': PICK_AB, 'src/pick.sym.json': PICK_SYM };
  const mods = modulesOf(files);
  for (const lang of ['vhdl', 'verilog']) {
    const top = pickTop(mods, lang);
    assert.deepEqual(staleInstances(top, mods), []);
    assert.deepEqual(hierHdlErrors(top, { modules: mods, sources: files }), []);
    // (a stale file of the top's own module among the sources: left out, the drawing's HDL is the one compiled)
    assert.deepEqual(hierHdlErrors(top, { modules: mods, sources: { ...files, 'src/top.v': 'module top (input q); endmodule\n' } }), []);
    // without the module below: not elaborated, in both languages
    assert.deepEqual(hierHdlErrors(top, { modules: mods, sources: {} }), ["vhdl: elaborate: module/entity 'pick' not found (instance 'u1')", "verilog: elaborate: module/entity 'pick' not found (instance 'u1')"]);
    // the module's b renamed c: the instance out of date, its pin b's wire an error of the HDL made
    const changed = modulesOf({ ...files, 'src/pick.vhd': PICK_AC });
    assert.deepEqual(staleInstances(top, changed), ['u1 (pick) out of date: {"added":["c"],"removed":["b"],"turned":[],"relaid":true}']);
    assert.deepEqual(hierHdlErrors(top, { modules: changed, sources: { 'src/pick.vhd': PICK_AC }, langs: ['vhdl'] }), [
      "vhdl: generated: u1: pin b is connected, but module 'pick' no longer has that port: Update Symbol, then connect it again", "vhdl: elaborate: module 'pick' has no port 'b'"]);
    // the project's files elaborated with the top: the top's HDL made from it, with pick's and without
    const g = generateHdl({ ...top, lang }, { modules: mods, lang });
    assert.deepEqual(topErrors({ ...files, [g.filename]: g.code }, 'top'), []);
    assert.deepEqual(topErrors({ [g.filename]: g.code }, 'top'), ["elaborate: module/entity 'pick' not found (instance 'u1')"]);
  }
});

// (an example's design files, as the project made from it has them)
const exampleFiles = (ex) => fs.readdirSync(path.join(ROOT, 'examples', ex, 'src')).map((f) => ({ path: `src/${f}`, text: fs.readFileSync(path.join(ROOT, 'examples', ex, 'src', f), 'utf8') }));

test('usability: the Board Emulator\'s reference: the stopwatch\'s display read as a person reads it, its time the design\'s counter; its buttons at rest until set; a display read leaves the time where it is', () => {
  const ref = boardReference(exampleFiles('stopwatch-fpga'), 'stopwatch', { generics: { CS: 5, STABLE: 4, REFRESH: 3 }, watch: ['an', 'seg', 'dp'] });
  ref.run(40);
  assert.equal(ref.value('btn'), '0000');
  assert.equal(displayText(displayOf(ref, { refresh: 3 })), ' 0.00');
  assert.equal(ref.cycle(), 40, 'the reference not run on by a read');
  // started, run, stopped: the display the counter's value in decimal, the point after the seconds, no leading zero
  const press = (b) => { ref.set('btn', b, 1); ref.run(ref.cycle() + 10); ref.set('btn', b, 0); ref.run(ref.cycle() + 10); };
  press(0);
  ref.run(ref.cycle() + 5 * 1234);
  press(0);
  ref.run(ref.cycle() + 40);
  const elapsed = Number(ref.signal('elapsed').val.v);
  assert.ok(elapsed > 1200 && elapsed < 1240, String(elapsed));
  const d = String(elapsed).padStart(4, ' ');
  assert.equal(displayText(displayOf(ref, { refresh: 3 })), `${d.slice(0, 2)}.${d.slice(2)}`);
  assert.equal(ref.value('led'), '00000000');
  // the glyphs: blank, the digits, hexadecimal's letters; a digit never on dark
  assert.equal(displayText([{ seg: '1111110', dp: '0' }, { seg: '0111101', dp: '1' }, { seg: '1001110', dp: '0' }, null]), ' Cd.0');
  assert.equal(displayText([{ seg: '1010101', dp: '0' }, null, null, null]), '   ?');
});

test('#10928 usability: a digit caught as it changes: the numbers it blends read as another (a 3 and a 4 as a 9), the earliest number it can be never past the counter\'s', () => {
  const SEG = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
  // (a display that showed each of `values` for the same time in one frame, as Try it draws it: an0 the last digit)
  const blended = (values) => [0, 1, 2, 3].map((k) => {
    const shown = values.map((v) => SEG[Math.floor(v / 10 ** k) % 10]), share = [...SEG[0]].map((_, i) => shown.filter((s) => s[i] === '1').length / shown.length);
    const as = (f) => share.map((x) => (f(x) ? '1' : '0')).join('');
    return { seg: as((x) => x >= 0.5), dp: k === 2 ? '1' : '0', any: as((x) => x > 0), all: as((x) => x === 1) };
  });
  // the case seen: 0.83 and 0.84 in the frame paused at, read as 0.89, the time the stopwatch then stops at
  assert.equal(displayText(blended([83, 84])), '00.89');
  assert.equal(earliestNumber(blended([83, 84])), 83);
  // still, the number itself; blended, from one to five hundredths a frame (50 ms the longest), carries too: not past the first
  for (let v = 0; v < 10000; v++) {
    assert.equal(earliestNumber(blended([v])), v);
    for (let n = 2; n <= 5; n++) {
      const values = Array.from({ length: n }, (_, i) => (v + i) % 10000), e = earliestNumber(blended(values));
      assert.ok(e <= Math.min(...values), `${values.join(', ')}: ${e}`);
    }
  }
  assert.equal(earliestNumber([null, null, null, null]), 0, 'dark');
});

test('usability: the Board Emulator\'s reference: the uart\'s RX frames (core\'s uartFrames\' levels), its echo decoded on TX, its LEDs and display the bytes received', () => {
  const BIT = 20;
  // (the frames of core/uart.js, the terminal's: the same levels at the same cycles)
  const frames = serialFrames([0x48, 0x0D], { at: 100, bitCycles: BIT });
  assert.deepEqual(frames.map((f) => [f.cycle, f.level]), uartFrames([0x48, 0x0D], BIT).slice(0, -1).map((f) => [100 + f.dt, f.level]));
  const ref = boardReference(exampleFiles('uart-fpga'), 'uart', { generics: { CLK_HZ: BIT * 9600, STABLE: 4, REFRESH: 3 }, watch: ['tx', 'an', 'seg', 'dp'], idle: { rx: 1 } });
  assert.equal(ref.value('rx'), '1');
  for (const f of frames) { ref.run(f.cycle); ref.set('rx', null, f.level); }
  ref.run(100 + 5 * 10 * BIT);
  assert.deepEqual(serialOf(ref, { bitCycles: BIT }), [{ byte: 0x48, error: false }, { byte: 0x0D, error: false }]);
  assert.equal(serialText(serialOf(ref, { bitCycles: BIT })).text, 'H\n');
  assert.equal(ref.value('led'), '00001101');
  assert.equal(displayText(displayOf(ref, { refresh: 3 })), '02.0d');
  // (a TX line with no stop bit: the frame's error)
  const cut = boardReference(exampleFiles('uart-fpga'), 'uart', { generics: { CLK_HZ: BIT * 9600, STABLE: 4, REFRESH: 3 }, watch: ['tx'], idle: { rx: 1 } });
  cut.run(30 * BIT);
  assert.deepEqual(serialOf(cut, { bitCycles: BIT }), []);
});

test('usability: the Board Emulator\'s reference: the vga\'s first frame found from its sync pulses, the picture its comment draws (the white frame, eight bars, the square in their opposite colours), its timing; the square held elsewhere', () => {
  const watch = ['vga_hsync', 'vga_vsync', 'vga_red', 'vga_green', 'vga_blue'];
  const ref = boardReference(exampleFiles('vga-fpga'), 'vga', { watch });
  const f = vgaFrameOf(ref);
  // (the picture from examples/vga-fpga/src/vga.vhd's comment: white, yellow, cyan, green, magenta, red, blue, black bars of
  // 80 pixels; red the low 3 bits, green the next 3, blue the top 2; the square 32 pixels from (304, 224), inverted)
  const BARS = [0xFF, 0xFC, 0x1F, 0x1C, 0xE3, 0xE0, 0x03, 0x00].map((v) => (v >> 5) | (((v >> 2) & 7) << 3) | ((v & 3) << 6));
  const row = (y, sx = 304, sy = 224) => {
    const px = Array.from({ length: 640 }, (_, x) => {
      if (x === 0 || x === 639 || y === 0 || y === 479) return 255;
      const c = BARS[Math.floor(x / 80)];
      return x >= sx && x < sx + 32 && y >= sy && y < sy + 32 ? 255 - c : c;
    });
    const runs = [];
    for (const v of px) { if (runs.length && runs.at(-1)[0] === v) runs.at(-1)[1]++; else runs.push([v, 1]); }
    return runs.map(([v, n]) => `${v}x${n}`).join(',');
  };
  assert.deepEqual(f.rows, Array.from({ length: 480 }, (_, y) => row(y)));
  assert.deepEqual([f.lineUs.toFixed(2), f.hsyncUs.toFixed(2)], ['32.00', '3.84']);
  assert.equal(vgaSummary({ frameHz: 59.5238, lineUs: 32, lines: 525 }), '640×480 · 59.52 Hz · line 32.00 µs · 525 lines');
  // the square's corner held at the right edge: drawn there
  const moved = boardReference(exampleFiles('vga-fpga'), 'vga', { watch });
  moved.force('sx', 608);
  assert.deepEqual(vgaFrameOf(moved).rows.slice(220, 260), Array.from({ length: 40 }, (_, k) => row(220 + k, 608)));
});

test('usability: I/O Pin Planning\'s kit: a UCF\'s pins and its clock\'s period; the table\'s status line and the pins marked as given twice', () => {
  const ex = ucfPins(fs.readFileSync(path.join(ROOT, 'examples/stopwatch-fpga/constraints/stopwatch.ucf'), 'utf8'));
  assert.equal(Object.keys(ex.pins).length, 26);
  assert.deepEqual([ex.pins.clk, ex.pins['led<0>'], ex.pins.dp, ex.periods], ['B8', 'M5', 'N13', { clk: '20 ns' }]);
  assert.deepEqual(ucfPins('NET "a" LOC = P1 ;\nNET "a" PERIOD = 10 ns ;\n'), { pins: { a: 'P1' }, periods: { a: '10 ns' } });
  const doc = { pins: { a: 'M5', b: 'M5', c: '' }, periods: {}, conflicts: ['a', 'b'], status: '2/3 I/Os assigned' };
  assert.deepEqual(pinInvariants(doc), []);
  assert.deepEqual(pinInvariants({ ...doc, status: '2/3 E/S atribuídas' }), []);
  assert.deepEqual(pinInvariants({ ...doc, status: '3/3 I/Os assigned', conflicts: ['a'] }), ["the status line '3/3 I/Os assigned', 2/3 expected", 'the pins marked as given twice: ["a"], ["a","b"] expected']);
});

test('usability: touch: a pinch\'s fingers spread about their middle (the zoom their spread\'s ratio), a two-finger pan\'s moved together; a drawing\'s view read from its transform', () => {
  const c = { x: 200, y: 300 };
  const dist = ([a, b]) => Math.hypot(b.x - a.x, b.y - a.y);
  const [f1, f2] = pinchPaths(c, 30, 60);
  assert.deepEqual([f1, f2], [[{ x: 170, y: 300 }, { x: 140, y: 300 }], [{ x: 230, y: 300 }, { x: 260, y: 300 }]]);
  assert.equal(dist([f1[1], f2[1]]) / dist([f1[0], f2[0]]), 2);
  // (at an angle: the middle kept, the spread the same)
  const [g1, g2] = pinchPaths(c, 50, 75, Math.PI / 2);
  for (const i of [0, 1]) { assert.ok(Math.abs((g1[i].x + g2[i].x) / 2 - c.x) < 1e-9 && Math.abs((g1[i].y + g2[i].y) / 2 - c.y) < 1e-9); }
  assert.ok(Math.abs(dist([g1[1], g2[1]]) / dist([g1[0], g2[0]]) - 1.5) < 1e-9);
  // a pan: both fingers by (dx, dy), `gap` apart
  const [p1, p2] = panPaths(c, -60, 20, 40);
  assert.deepEqual([p1, p2], [[{ x: 180, y: 300 }, { x: 120, y: 320 }], [{ x: 220, y: 300 }, { x: 160, y: 320 }]]);
  assert.deepEqual(viewOfTransform('translate(12.5,-40) scale(1.2)'), { tx: 12.5, ty: -40, s: 1.2 });
  assert.deepEqual(viewOfTransform('translate(3, 4)'), { tx: 3, ty: 4, s: 1 });
  assert.deepEqual(viewOfTransform(null), { tx: 0, ty: 0, s: 1 });
  assert.deepEqual(viewOfTransform('translate(-1e-3,7) scale(.5)'), { tx: -0.001, ty: 7, s: 0.5 });
});

test('usability: the keyboard: a key pressed until its target is reached (none when it is already), else the error says the key, the presses and where they went', async () => {
  // a fake page: Tab moves the focus along a ring of four places
  const ring = ['the page', 'button "Open"', 'tree "Design"', 'textbox "a"'];
  const fake = () => { const p = { i: 0, keys: [], async key(k, o) { p.keys.push([k, o.modifiers]); p.i = (p.i + 1) % ring.length; } }; return p; };
  let page = fake();
  const at = (p, w) => async () => ring[p.i] === w;
  assert.equal(await pressUntil(page, 'Tab', at(page, 'tree "Design"'), { where: async () => ring[page.i] }), 2);
  assert.deepEqual(page.keys, [['Tab', 0], ['Tab', 0]]);
  assert.equal(await pressUntil(page, 'Tab', at(page, 'tree "Design"')), 0);
  // (`prep` before each press; Shift+Tab's modifiers passed on)
  page = fake();
  let preps = 0;
  assert.equal(await pressUntil(page, 'Tab', at(page, 'textbox "a"'), { modifiers: 8, prep: async () => { preps++; } }), 3);
  assert.deepEqual([preps, page.keys.map((k) => k[1])], [3, [8, 8, 8]]);
  page = fake();
  await assert.rejects(pressUntil(page, 'ArrowDown', async () => false, { max: 5, what: 'the row x', where: async () => ring[page.i] }),
    { message: 'the row x not reached after 5 × ArrowDown: button "Open" → tree "Design" → textbox "a" → the page → button "Open"' });
  assert.equal(page.keys.length, 5);
});

test('usability: the project model of today: a bench\'s devices and cables (boards and chips, not a circuit\'s parts), a line\'s file part, what a step must give again', () => {
  // uart-two-fpga's bench: its two boards cabled, a breadboard and its supply no devices
  const bench = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'uart-two-fpga', 'bench', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(benchDevices(bench), { devices: ['sender:fpga-basys2', 'receiver:fpga-nexys2'], cables: ['sender.uart-receiver.uart'] });
  // (a label missing: its id; a chip a device; a breadboard, an LED, a 74xx none)
  assert.deepEqual(benchDevices({ parts: [{ id: 'A1', type: 'arduino-uno' }, { id: 'U1', type: 'chip:atmega328p-pdip28', label: 'avr' }, { id: 'B1', type: 'breadboard-half' }, { id: 'D1', type: 'led' }, { id: 'U2', type: '74LS00' }] }),
    { devices: ['A1:arduino-uno', 'avr:chip:atmega328p-pdip28'], cables: [] });
  assert.deepEqual(benchDevices({}), { devices: [], cables: [] });
  assert.deepEqual(benchDevices(null), { devices: [], cables: [] });
  assert.deepEqual(fileSplit('bench.circ.json: uno: on the bench, its Arduino Uno (A1, labelled uno)'), ['bench.circ.json: ', 'uno: on the bench, its Arduino Uno (A1, labelled uno)']);
  assert.deepEqual(fileSplit('WARNING:Circuit - "bench.circ.json": F1 (Digilent Basys2) joins nothing'), ['WARNING:Circuit - "bench.circ.json": ', 'F1 (Digilent Basys2) joins nothing']);
  assert.deepEqual(fileSplit('ERROR:Circuit - "bench.circ.json": U2 (7404) is not powered'), ['ERROR:Circuit - "bench.circ.json": ', 'U2 (7404) is not powered']);
  assert.deepEqual(fileSplit('Undo: Delete uno.'), [null, 'Undo: Delete uno.']);
  assert.deepEqual(fileSplit('Version 1 of UsabTwo saved: as it came.'), [null, 'Version 1 of UsabTwo saved: as it came.']);
  const d = { name: 'p', rows: ['p [Circuit*]'], tree: ['bench.circ.json'], files: [], top: '', devices: [], cables: [], active: 'x', diags: {} };
  assert.deepEqual(BenchSession.had(d), { rows: ['p [Circuit*]'], tree: ['bench.circ.json'], files: [], top: '', devices: [], cables: [] });
  assert.deepEqual(BenchSession.had(d, ['tree']), { tree: ['bench.circ.json'] });
});

test('usability: the blinky examples\' program (#9253, area B): the knight to and fro, its LEDs, the binary counter, inverted, the LCD; Try it\'s slowed down and paused lines', () => {
  // (the knight: LD0 at 0 steps, LD7 at 7, back to LD0 at 14, as every family's program moves it, pos += way)
  const walk = [];
  for (let n = 0, pos = 0, way = 1; n < 30; n++) { walk.push(pos); if (pos + way < 0 || pos + way > 7) way = -way; pos += way; }
  assert.deepEqual(Array.from({ length: 30 }, (_, n) => knightAt(n)), walk);
  assert.deepEqual([0, 7, 8, 14].map((n) => blinkyLeds(n)), ['00000001', '10000000', '01000000', '00000001']);
  assert.equal(blinkyLeds(300, { binary: true }), '00101100');
  assert.equal(blinkyLeds(0, { binary: true, inverted: true }), '11111111');
  assert.deepEqual(blinkyLcd(42, { title: 'Usability' }), ['Usability', 'Steps 0042  sp 5']);
  assert.deepEqual(blinkyLcd(9999, { speed: 0 }), ['Knight rider', 'Steps 9999  sp 0']);   // (BTN1 pressed down to its fastest)
  assert.deepEqual(blinkyLcd(7, { binary: true }), ['Binary counter', 'Steps 0007  sp 5']);
  // (the slowed down warning: its console's line and its Warnings tab's, English and Portuguese; not another warning)
  for (const l of ['WARNING: Try it: bench: the emulation runs at 0.21× real time (1 device), slowed down to keep up',
    'WARNING:Silinx - Try it: bench: the emulation runs at 0.4× real time (2 devices), slowed down to keep up',
    'AVISO: Experimentar: bancada: a emulação corre a 0.3× o tempo real (1 dispositivo), abrandada para acompanhar']) assert.ok(SLOW.test(l), l);
  assert.ok(!SLOW.test('WARNING:Circuit - "bench.circ.json": T1 (Terminal) joins nothing'));
  // (paused: its time in s or ms, where it stopped, a line or a PC, its call stack)
  const said = ['Try it: bench: paused at 994.445 ms.', 'Try it: bench: pic stopped at PC 0x39e, at 994.446 ms.', 'Try it: bench: Call stack: lcd_chr (pic/explorer.c:36).'];
  assert.deepEqual(said.map((l, k) => PAUSED[k].test(l)), [true, true, true]);
  assert.ok(PAUSED[1].test('Experimentar: bancada: pic parado em pic/explorer.c:36, aos 1.5 s.'));
  assert.ok(!PAUSED[0].test('Try it: bench: paused at soon.'));
});

test('usability: analog circuits (#9253, area D): a scope trace\'s path, an RC\'s time constant from its charge, seven-segment digits', () => {
  // (a path as the scope draws it: M, then L and H; H keeps the last y)
  assert.deepEqual(pathPoints('M-28.0,-73.1H-27.9L-27.9,-75.6H-27.5 -27.0'), [[-28, -73.1], [-27.9, -73.1], [-27.9, -75.6], [-27.5, -75.6], [-27, -75.6]]);
  // (a capacitor charged from 0.04 V towards 5 V with τ = 1.05 ms from 1 ms, discharged after 6 ms: τ found from its charge)
  const tau = 1.05e-3, t = [], v = [];
  for (let k = 0; k <= 1000; k++) {
    const x = k * 1e-5;
    t.push(x);
    v.push(x < 1e-3 ? 0.04 : x < 6e-3 ? 5 - 4.96 * Math.exp(-(x - 1e-3) / tau) : 4.96 * Math.exp(-(x - 6e-3) / tau));
  }
  assert.ok(Math.abs(rcTau({ t, v }, 1e-3, 5, 6e-3) - tau) < 1e-6);
  assert.ok(Number.isNaN(rcTau({ t: [0, 1], v: [0, 1] }, 0, 5)), 'too few points');
  assert.ok(Number.isNaN(rcTau({ t, v }, 1, 5)), 'no point after the step');
  // (a Basys2's displays, AN0 first: 0x800, 0x666; a pattern of no digit)
  assert.equal(sevenSeg(['1111110', '1111110', '1111111', '1111110']), '0800');
  assert.equal(sevenSeg(['1011111', '1011111', '1011111', '1111110']), '0666');
  assert.equal(sevenSeg(['0000001', '1110111']), 'A?');
});
