// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The kinds of the boards' parts and of the designs' ports (#8356, core/board-constraints.js), and every board of every family
// checked with them: its parts' pins (core/boards.js, each variant's) on no package pin twice, the points Show inside draws
// (core/board-chip-wiring.js BOARD_CHIP) each a part of its I/O list, a processor board's fixed wiring
// (core/board-chip-mcu.js) each to a pin or a part of its board, no I/O pin from two of its chip's pins; every example on every
// FPGA board as New Project makes its constraints (packages/silinx-fpga/src/ucf.js boardAutoAssign, by direction): each port on a
// part of its kind or on a connector, the others left unconnected and said (core/board-port-lines.js
// newProjectPinLines). The reported cases fail on the code of before: clock-fpga's Basys2 pins kept on the Nexys3 (led<2> on its
// VGA VSYNC) and on the Spartan-3E Starter Kit (an<2> on its RS-232 DTE port), the Starter Kit's four buttons, isqrt-fpga's
// display on its LEDs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resourceKind, portKind, partAtPin, misplacedPorts, misplacedText, misplacedLine, unconnectedLine, misplacedSignals } from '../core/board-constraints.js';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { misplacedFileLine, newProjectPinLines } from '../core/board-port-lines.js';
import { BOARDS } from '../core/boards.js';
import { resolveBoard } from '../core/devices.js';
import { BOARD_CHIP } from '../core/board-chip-wiring.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { hasMcuChip, mcuWiring } from '../core/board-chip-mcu.js';
import { boardConstraintsFile, boardOfProject, ucfPort } from '../core/board-constraints.js';
import { compile, elaborate } from '../core/compile.js';
import { parseUcf } from '../packages/silinx-fpga/src/parts.js';
import { EXAMPLES, ROOT, example } from './examples-lib.mjs';

const board = (id) => boardOfProject({ board: id });
const fpgaBoards = BOARDS.filter((b) => b.device?.part);
// each board with each of its variants (their resources may differ)
const variants = fpgaBoards.flatMap((b) => [null, ...(b.variants ?? []).map((v) => v.id)].map((v) => ({ id: b.id, variant: v, r: resolveBoard(b.id, v ? { variant: v } : {}) })).filter((x) => x.r));
const examplePorts = Object.fromEntries(EXAMPLES.map((n) => { const ex = example(n); return [n, elaborate(compile(ex.design), ex.project.top).top.ports.map(ucfPort)]; }));
const basys2Ucf = (n) => fs.readFileSync(path.join(ROOT, 'examples', n, example(n).project.constraints), 'utf8');

test('#8356 a part\'s kind by its resource\'s name, a port\'s by its own; the pin\'s part', () => {
  assert.deepEqual(['led', 'led_n', 'ledr', 'led0_rgb', 'rgb_n', 'sw', 'dip', 'btn', 'btn_east', 'rot_center', 'cpu_resetn', 'seg', 'hex0', 'dp', 'an', 'clk', 'mclk', 'clk_aux', 'clock2_', 'rx', 'uart_tx', 'rs232_dce_rxd', 'vga_red']
    .map(resourceKind), ['led', 'led', 'led', 'led', 'led', 'sw', 'sw', 'btn', 'btn', 'btn', 'btn', 'seg', 'seg', 'dp', 'an', 'clk', 'clk', 'clk', 'clk', 'rx', 'tx', 'rx', 'vga_red']);
  // (a connector's: any I/O on it; the parts of no example's kind, their own: the RS-232 DTE port's, the PS/2's)
  assert.deepEqual(['ja', 'jxadc', 'pmodc', 'gpio', 'gpio_0', 'io_p6', 'exp_io_n', 'vhdci_io1', 'j18_io', 'wing_a', 'ck_io', 'pio', 'arduino_io'].map(resourceKind), Array(13).fill('io'));
  assert.deepEqual(['rs232_dte_txd', 'ps2_clk', 'lcd_e', 'vga_blank_n'].map(resourceKind), ['other:rs232_dte_txd', 'other:ps2_clk', 'other:lcd_e', 'other:vga_blank_n']);
  assert.deepEqual(['led<3>', 'led', 'sw<0>', 'btn', 'seg<6>', 'dp', 'an<2>', 'clk', 'rx', 'vga_hsync', 'vga_red<1>', 'start', 'q<0>', 'leds'].map(portKind),
    ['led', 'led', 'sw', 'btn', 'seg', 'dp', 'an', 'clk', 'rx', 'vga_hsync', 'vga_red', null, null, null]);
  assert.deepEqual(partAtPin(board('nexys3'), 'p7'), { res: 'vga_vsync', k: 0, kind: 'vga_vsync' });
  assert.deepEqual(partAtPin(board('nexys3'), 'U15'), { res: 'led', k: 2, kind: 'led' });
  assert.equal(partAtPin(board('nexys3'), 'A1'), null);
  // (#8770: a pin of two parts, the Tang Nano 20K's J5 5, LD2 and AN0: the port's kind's, else the first; AN3's before, for an an)
  assert.deepEqual([null, 'led', 'an', 'seg'].map((k) => partAtPin(board('tangnano20k'), '42', k).res), ['led', 'led', 'an', 'led']);
  assert.deepEqual(partAtPin(board('tangnano20k'), '17', 'an'), { res: 'an', k: 3, kind: 'an' });
  assert.deepEqual(partAtPin(board('tangnano20k'), '17'), { res: 'led_n', k: 2, kind: 'led' });
  assert.deepEqual(misplacedPorts(board('tangnano20k'), { 'an<3>': { loc: '17' }, 'led<2>': { loc: '17' }, 'seg<0>': { loc: '17' } }).map((x) => [x.net, x.part]), [['seg<0>', 'LED_N2']]);
});

test('#8356 misplacedPorts: a port on another kind\'s part, never on its own, on a connector, of no kind or on no part; a switch\'s and a button\'s ports on each other\'s parts', () => {
  const b = board('nexys3');
  const a = { 'led<2>': { loc: 'P7' }, 'led<0>': { loc: 'U16' }, 'led<1>': { loc: 'T12' }, 'q<0>': { loc: 'P7' }, 'sw<0>': { loc: 'B8' }, 'btn<0>': { loc: 'T10' }, 'an<0>': { loc: 'A1' }, clk: { loc: 'b8' } };
  assert.deepEqual(misplacedPorts(b, a), [{ net: 'led<2>', loc: 'P7', kind: 'led', part: 'VGA_VSYNC' }, { net: 'clk', loc: 'B8', kind: 'clk', part: 'BTN0' }]);
  assert.equal(misplacedText(misplacedPorts(b, a)[0]), 'led<2> on P7, its VGA_VSYNC, not an LED');
  assert.equal(misplacedText(misplacedPorts(b, a)[1], 'the Digilent Nexys3\'s'), 'clk on B8, the Digilent Nexys3\'s BTN0, not a clock');
  assert.equal(misplacedLine('n/c/t.ucf', b, misplacedPorts(b, a)), 'WARNING: n/c/t.ucf puts 2 port(s) on parts of the Digilent Nexys3 of another kind: led<2> on P7, its VGA_VSYNC, not an LED; clk on B8, its BTN0, not a clock: its pins are another board\'s (Update Constraints, or I/O Pin Planning)');
  assert.equal(misplacedLine('f', b, []), null);
  // (the signals at a board part, by pin: in their ports' order)
  assert.deepEqual(misplacedSignals(b, { P7: 'led<10>', T17: 'seg<0>', K14: 'led<2>' }).map((x) => x.net), ['led<2>', 'led<10>']);
  assert.deepEqual(misplacedSignals(null, { P7: 'led<2>' }), []);
  // (the ports no part has, by their ports' ranges)
  assert.equal(unconnectedLine('s/c/t.ucf', board('s3e-starter'), ['seg<6>', 'seg<5>', 'seg<4>', 'seg<3>', 'seg<2>', 'seg<1>', 'seg<0>', 'an<3>', 'an<1>', 'dp']),
    'WARNING: s/c/t.ucf: the Xilinx Spartan-3E Starter Kit (Digilent, rev D) has no part for seg<0..6>, an<1>, an<3>, dp: left unconnected (I/O Pin Planning puts them on a connector\'s pins)');
  assert.equal(unconnectedLine('f', b, []), null);
});

// ---------------------------------------------------------------------------------------------- every board

test('#8356 every FPGA board, each variant: no package pin on two of its parts, but what a resource says it shares; its kinds those of its names', () => {
  // (`shares`: the Tang Nano 20K's J5's LEDs on its display's anodes, #8770; the Tang Nano 4K's LED on its display's point or
  // its VGA's green, the 1K's RGB LED on its display's anodes, #10299; no other board)
  const shared = [];
  for (const { id, variant, r } of variants) {
    const seen = new Map();
    for (const res of r.resources) for (const [k, p] of (res.pins ?? []).entries()) {
      if (!p) continue;
      const key = String(p).toUpperCase();
      const other = r.resources.find((x) => x.shares === res.name && x.pins.includes(p));
      if (other) { shared.push(`${id} ${key} ${other.name} ${res.name}<${k}>`); continue; }
      assert.ok(!seen.has(key), `${id}${variant ? `-${variant}` : ''}: ${key} is ${seen.get(key)}'s and ${res.name}<${k}>'s`);
      seen.set(key, `${res.name}<${k}>`);
    }
  }
  assert.deepEqual(shared, ['tangnano20k 42 led an<0>', 'tangnano20k 41 led an<1>', 'tangnano20k 56 led an<2>', 'tangnano20k 54 led an<3>',
    'tangnano4k 10 led_board dp<0>', 'tangnano4k-vga 10 led_board vga_green<1>', 'tangnano1k 9 rgb_n an<0>', 'tangnano1k 11 rgb_n an<1>', 'tangnano1k 10 rgb_n an<2>']);
});

test('#8356 every board drawn with its chip (Show inside): each point a part of its I/O list (its resource, its pin)', () => {
  assert.ok(Object.keys(BOARD_CHIP).length >= 10);
  for (const [id, c] of Object.entries(BOARD_CHIP)) {
    const b = BOARDS.find((x) => x.id === id) ?? BOARDS.find((x) => BOARD_PARTS.find((d) => (d.art ?? d.board) === id && d.board === x.id));
    assert.ok(b, id);
    const all = [...b.resources, ...(b.variants ?? []).flatMap((v) => v.resources ?? [])];
    for (const key of Object.keys(c.points)) {
      const [res, k] = key.split(' '), r = all.find((x) => x.name === res);
      assert.ok(r, `${id}: ${key} is no part of its I/O list`);
      if (k !== undefined) assert.ok(Number(k) < r.pins.length, `${id}: ${key}: ${res} has ${r.pins.length} pin(s)`);
    }
  }
});

test('#8356 every processor board drawn with its chip: each wire to a pin or a part of its board, no I/O pin from two of the chip\'s pins', () => {
  const mcu = BOARD_PARTS.filter((d) => d.kind === 'board' && hasMcuChip(d));
  assert.ok(mcu.length >= 14, mcu.map((d) => d.type).join(', '));
  for (const d of mcu) {
    const w = mcuWiring(d), from = new Map();
    for (const x of w.wires) {
      assert.ok(x.header ? d.pins.some((q) => q.name === x.name) : x.dir, `${d.type}: ${x.pin} → ${x.name}`);
      // (a supply's pins joined inside the board: the chip's VDD and AVDD on its board's VDD)
      if (x.dir === 'pwr' || /^(VDD|VCC|AVDD|AVCC|GND|VSS|3V3|5V)/.test(x.name)) continue;
      assert.ok(!from.has(x.name) || from.get(x.name) === x.pin, `${d.type}: ${x.name} from ${from.get(x.name)} and ${x.pin}`);
      from.set(x.name, x.pin);
    }
  }
});

test('#8356 every example on every FPGA board, as New Project makes its constraints: each port on a part of its kind or a connector, the others left unconnected and said', () => {
  let boards = 0, said = 0;
  for (const { id, variant, r } of variants.filter((x) => !x.variant)) {
    const b = { ...r.board, device: r.device, resources: r.resources };
    boards++;
    for (const n of EXAMPLES) {
      const f = boardConstraintsFile('top', examplePorts[n], b), a = parseUcfOf(f.text, r.device);
      assert.deepEqual(misplacedPorts(b, a), [], `${n} on ${id}`);
      const lines = newProjectPinLines('top.ucf', f.text, { ports: examplePorts[n], device: r.device, board: b });
      // (a warning when, and only when, a port bit has no pin)
      const bits = examplePorts[n].flatMap((p) => (p.msb == null ? [p.name] : Array.from({ length: p.width }, (_, i) => `${p.name}<${Math.min(p.msb, p.lsb) + i}>`)));
      const none = bits.filter((x) => !a[x]?.loc);
      assert.equal(lines.length, none.length ? 1 : 0, `${n} on ${id}: ${lines.join(' / ')}`);
      if (none.length) { said++; assert.match(lines[0], /^WARNING: top\.ucf: the .+ has no part for .+: left unconnected \(I\/O Pin Planning puts them on a connector's pins\)$/); }
    }
  }
  assert.ok(boards >= 50 && said > 0, `${boards} boards, ${said} warned`);
});
// (a board's constraints in its format: a UCF's read here, the others by their reader)
function parseUcfOf(text, device) {
  return /^(ucf)$/.test(constraintsExt(device)) ? parseUcf(text).assignments : readOther(device, text);
}
const constraintsExt = (device) => ({ spartan3e: 'ucf', spartan3a: 'ucf', spartan3: 'ucf', spartan6: 'ucf' })[device.family] ?? 'other';
let readPinsOf = null;
function readOther(device, text) { return readPinsOf(device, text).assignments ?? {}; }
readPinsOf = (await import('../core/constraints-format.js')).readPins;

// ---------------------------------------------------------------------------------------------- the reported cases

test('#8356 the Spartan-3E Starter Kit: clock-fpga\'s four buttons on its BTN_EAST, BTN_NORTH, BTN_SOUTH and BTN_WEST, its display on its headers; a board with no pin for it left unconnected and said', () => {
  const b = board('s3e-starter'), f = boardConstraintsFile('digital_clock', examplePorts['clock-fpga'], b);
  const a = parseUcf(f.text).assignments;
  assert.deepEqual(['btn<0>', 'btn<1>', 'btn<2>', 'btn<3>'].map((n) => [a[n].loc, a[n].pull]), [['H13', 'down'], ['V4', 'down'], ['K17', 'down'], ['D18', 'down']]);
  assert.deepEqual(f.unmatched, []);
  assert.deepEqual(newProjectPinLines('s3e_starter/constraints/digital_clock.ucf', f.text, { ports: examplePorts['clock-fpga'], device: b.device, board: b }), []);
  // (isqrt-fpga's display: not on the Starter Kit's spare LEDs, as by direction before, but on J1, J2 and J4, #8997, though its
  // upper switches, on the FX2 connector, are before it in its ports)
  const q = parseUcf(boardConstraintsFile('isqrt', examplePorts['isqrt-fpga'], b).text).assignments, pins = (...names) => names.flatMap((n) => b.resources.find((r) => r.name === n).pins);
  assert.deepEqual(Object.keys(q).filter((n) => /^(seg|an|dp)/.test(n)).map((n) => q[n].loc).sort(), pins('j1_io', 'j2_io', 'j4_io').sort());
  assert.deepEqual([4, 5, 6, 7].map((i) => q[`sw<${i}>`].loc), pins('fx2_io').slice(0, 4));
  // (a board with no pin left for the display)
  const g = board('gatemate-evb-vga'), h = boardConstraintsFile('digital_clock', examplePorts['clock-fpga'], g);
  assert.deepEqual(h.unmatched, ['seg', 'an', 'dp']);
  assert.deepEqual(newProjectPinLines('evb/constraints/digital_clock.ccf', h.text, { ports: examplePorts['clock-fpga'], device: g.device, board: g }),
    [`WARNING: evb/constraints/digital_clock.ccf: the ${g.name} has no part for seg<0..6>, an<0..3>, dp: left unconnected (I/O Pin Planning puts them on a connector's pins)`]);
});

test('#8356 clock-fpga\'s Basys2 pins kept on another board: on the Nexys3 its LED on the VGA connector, on the Starter Kit its anode on the RS-232 DTE port, said', () => {
  const a = parseUcf(basys2Ucf('clock-fpga')).assignments, n3 = board('nexys3'), s3e = board('s3e-starter');
  assert.deepEqual(misplacedPorts(n3, a).map((x) => `${x.net} ${x.loc} ${x.part}`), ['clk B8 BTN0', 'led<2> P7 VGA_VSYNC', 'seg<3> N11 LED5', 'seg<5> L13 PS2_MOUSE_CLK', 'an<2> M13 DP', 'an<3> K14 PS2_MOUSE_DATA']);
  assert.deepEqual(misplacedPorts(s3e, a).map((x) => `${x.net} ${x.loc} ${x.part}`), ['btn<1> C11 LED4', 'seg<0> L14 SW1', 'seg<5> L13 SW0', 'an<0> F12 LED0', 'an<2> M13 RS232_DTE_TXD']);
  assert.equal(misplacedFileLine('s3e_starter/constraints/digital_clock.ucf', basys2Ucf('clock-fpga'), { device: s3e.device, board: s3e }),
    'WARNING: s3e_starter/constraints/digital_clock.ucf puts 5 port(s) on parts of the Xilinx Spartan-3E Starter Kit (Digilent, rev D) of another kind: btn<1> on C11, its LED4, not a button or a switch; seg<0> on L14, its SW1, not a display\'s segment; seg<5> on L13, its SW0, not a display\'s segment; an<0> on F12, its LED0, not a digit\'s anode; an<2> on M13, its RS232_DTE_TXD, not a digit\'s anode: its pins are another board\'s (Update Constraints, or I/O Pin Planning)');
  // (on the Basys2, its own: none)
  assert.equal(misplacedFileLine('t.ucf', basys2Ucf('clock-fpga'), { device: board('basys2').device, board: board('basys2') }), null);
  assert.equal(misplacedFileLine('t.ucf', basys2Ucf('clock-fpga'), { device: n3.device, board: null }), null);
});

test('#8356 Check Constraints: a port on another kind\'s part a warning at its line, after the others; none on its own board', () => {
  const n3 = board('nexys3'), text = basys2Ucf('clock-fpga'), lines = text.split('\n');
  const d = constraintsFileDiagnostics('c.ucf', text, { ports: examplePorts['clock-fpga'], top: 'digital_clock', lang: 'verilog', device: n3.device, board: n3 });
  const kind = d.filter((x) => /its pins are another board's/.test(x.message));
  assert.deepEqual(kind.map((x) => x.message), ['clk on B8, the Digilent Nexys3\'s BTN0, not a clock', 'led<2> on P7, the Digilent Nexys3\'s VGA_VSYNC, not an LED', 'seg<3> on N11, the Digilent Nexys3\'s LED5, not a display\'s segment',
    'seg<5> on L13, the Digilent Nexys3\'s PS2_MOUSE_CLK, not a display\'s segment', 'an<2> on M13, the Digilent Nexys3\'s DP, not a digit\'s anode', 'an<3> on K14, the Digilent Nexys3\'s PS2_MOUSE_DATA, not a digit\'s anode']
    .map((m) => `${m}: its pins are another board's (Update Constraints, or I/O Pin Planning)`));
  for (const x of kind) { assert.equal(x.severity, 'warning'); assert.match(lines[x.line - 1], new RegExp(`"${x.message.split(' ')[0].replace(/[<>]/g, '.')}"`)); assert.equal(x.tool, 'ConstraintSystem'); }
  assert.deepEqual(d.map((x) => x.line), [...d.map((x) => x.line)].sort((p, q) => p - q));
  const own = constraintsFileDiagnostics('c.ucf', text, { ports: examplePorts['clock-fpga'], top: 'digital_clock', lang: 'verilog', device: board('basys2').device, board: board('basys2') });
  assert.deepEqual(own.filter((x) => /another board's/.test(x.message)), []);
});
