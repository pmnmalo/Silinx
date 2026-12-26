// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's part on pins another part of it has (#10932, core/spare-parts.js, the maintainer's three conditions): listed with its
// condition, given only while the design leaves the pins free, and two ports on such a pin an error that names both parts. The
// STEP-MXO2 (with and without VGA), the Tang Nano 1K and 4K, the UPduino v3 (its display's point, #10933).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { spareParts, spareAtPin, bothPartsSaid } from '../core/spare-parts.js';
import { groupTitle, pinLabels, resourceOfPin } from '../core/pin-board.js';
import { boardWiring } from '../core/emulate.js';
import { partAtPin } from '../core/board-constraints.js';
import { remapConstraints } from '../core/device-change.js';
import { planPins } from '../core/pin-planning.js';
import { readPins } from '../core/constraints-format.js';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';
import { PINS_PT_PATTERNS } from '../web/js/i18n-pins.js';
import { boardPins } from '../server/mcp-board-pins.js';
import { exampleUcf } from './examples-lib.mjs';

const board = (id) => { const r = resolveBoard(id); return { ...r.board, device: r.device, resources: r.resources }; };
const bus = (name, dir, width) => ({ name, dir, width, msb: width - 1, lsb: 0, bus: true }), bit = (name, dir) => ({ name, dir, width: 1, msb: null, lsb: null });
const ISQRT = [bus('sw', 'in', 8), bus('led', 'out', 4)], ALL = [bus('sw', 'in', 8), bus('led', 'out', 8)];
const locs = (a) => Object.fromEntries(Object.entries(a).map(([n, x]) => [n, x.loc]));
const swOf = (a) => [4, 5, 6, 7].map((k) => a[`sw<${k}>`]?.loc);
const LOW = ['LED_LOW', 'BTN_LOW', 'SW_LOW', 'AN_LOW'];
const LEDS = 'Switches 4 to 7, only if the design does not use the LEDs on these pins', BOTH = 'Switches 4 to 7, only if the design does not use the LEDs and buttons on these pins';
const SERIAL = 'Serial port, only if the design does not use the switches on these pins', POINT = 'Decimal point, only if the design does not use the LED on this pin';

test('#10932 the boards with such parts, each on the pins of the parts it names, its level theirs, under a heading that says its condition', () => {
  const said = Object.fromEntries(BOARDS.filter((b) => b.spare).map((b) => [b.id, spareParts(b).map((s) => [groupTitle(s), ...s.pins.map((p, i) => `${pinLabels(s)[i]} ${p}`)])]));
  const step = [[BOTH, 'sw<4> N3', 'sw<5> P2', 'sw<6> B2', 'sw<7> A10']];
  assert.deepEqual(said, { upduino: [[POINT, 'dp 23']], 'step-mxo2': step, 'step-mxo2-vga': step,
    tangnano4k: [[LEDS, 'sw<4> 23', 'sw<5> 22', 'sw<6> 21', 'sw<7> 20']],
    tangnano1k: [[LEDS, 'sw<4> 20', 'sw<5> 34', 'sw<6> 35', 'sw<7> 42'], [SERIAL, 'rx 41'], [SERIAL, 'tx 40']] });
  for (const b of BOARDS.filter((x) => x.spare)) for (const s of b.spare) {
    assert.equal(s.verified, false, `${b.id} ${s.name}`);   // (not tried on a board)
    assert.match(s.label, /, only if the design does not use /);
    // (the bits before it: the board's own part's)
    if (s.at) assert.equal(b.resources.find((r) => r.name === s.name).pins.length, s.at, b.id);
    for (const p of s.pins) {
      const own = b.resources.filter((r) => r.pins.includes(p));
      assert.ok(own.length && own.every((r) => s.of.includes(r.name)), `${b.id} ${s.name} ${p}`);
      assert.ok(own.every((r) => (r.pinIostandards?.[p] ?? r.iostandard) === s.iostandard), `${b.id} ${s.name} ${p}: one level a pin`);
    }
  }
  assert.deepEqual([spareParts(null), spareParts(board('basys2')), spareAtPin(null, 'N3', () => true)], [[], [], null]);
});

test('#10932 the headings in Portuguese', () => {
  const pt = (s) => PINS_PT_PATTERNS.filter(([re]) => re.test(s)).map(([re, to]) => s.replace(re, to));
  assert.deepEqual([LEDS, BOTH, SERIAL, POINT].map(pt), [['Interruptores 4 a 7, só se o projeto não usar os LEDs nestes pinos'],
    ['Interruptores 4 a 7, só se o projeto não usar os LEDs e os botões nestes pinos'], ['Porta série, só se o projeto não usar os interruptores nestes pinos'], ['Ponto decimal, só se o projeto não usar o LED neste pino']]);
});

test('#10932 the six examples they complete: every port with a pin, none twice; micro80 and selftest on the two Tang Nanos still without sw 4 to 7', () => {
  const SW = { 'step-mxo2': ['N3', 'P2', 'B2', 'A10'], tangnano1k: ['20', '34', '35', '42'], tangnano4k: ['23', '22', '21', '20'] };
  const of = (name, b) => { const u = exampleUcf(name, { board: b }), a = readPins(u.device, u.text).assignments, l = Object.values(a).map((x) => x.loc);
    assert.equal(new Set(l).size, l.length, `${name} on ${b}`); return { a, unmatched: u.unmatched }; };
  for (const [name, b] of [['isqrt-fpga', 'step-mxo2'], ['micro80-fpga', 'step-mxo2'], ['selftest-fpga', 'step-mxo2'], ['isqrt-fpga', 'tangnano1k'], ['isqrt-fpga', 'tangnano4k']]) {
    const r = of(name, b);
    assert.deepEqual([swOf(r.a), r.unmatched], [SW[b], []], `${name} on ${b}`);
  }
  const u = of('uart-fpga', 'tangnano1k');
  assert.deepEqual([u.a.rx.loc, u.a.rx.pull, u.a.tx.loc, u.unmatched], ['41', 'up', '40', []]);
  for (const b of ['tangnano1k', 'tangnano4k']) for (const name of ['micro80-fpga', 'selftest-fpga']) assert.deepEqual(of(name, b).unmatched, ['sw[4..]'], `${name} on ${b}`);
});

test('#10932 the board\'s own parts first: all of the switches or none when the design uses one of their pins; the other ports where they were', () => {
  for (const id of ['step-mxo2', 'step-mxo2-vga', 'tangnano1k', 'tangnano4k']) {
    const b = board(id), without = { ...b, spare: undefined };
    for (const ports of [ISQRT, ALL, [bus('sw', 'in', 8), bus('led', 'out', 5)]]) for (const generics of [[], LOW]) for (const byDirection of [false, true]) {
      const r = boardAutoAssign(ports, b, { byDirection, generics }), was = boardAutoAssign(ports, without, { byDirection, generics });
      for (const [net, a] of Object.entries(was.assignments)) assert.deepEqual(r.assignments[net], a, `${id} ${net}`);
      assert.ok([0, 4].includes(swOf(r.assignments).filter(Boolean).length), id);
      assert.equal(r.unmatched.includes('sw[4..]'), !r.assignments['sw<4>'], id);
      const l = Object.values(r.assignments).map((a) => a.loc);
      assert.equal(new Set(l).size, l.length, id);
    }
  }
  const sw = (id, ports, generics = []) => swOf(boardAutoAssign(ports, board(id), { byDirection: true, generics }).assignments).every(Boolean);
  // (five LEDs reach the first of the pins; the STEP's LEDs and buttons on the header's unless its top takes the board's own)
  assert.deepEqual([sw('tangnano1k', ISQRT), sw('tangnano1k', [bus('sw', 'in', 8), bus('led', 'out', 5)]), sw('tangnano4k', ALL), sw('step-mxo2', ALL), sw('step-mxo2', ALL, LOW)], [true, false, false, false, true]);
  // (a serial port and four switches: the switches, then no pin for it)
  const r = boardAutoAssign([bus('sw', 'in', 4), bit('rx', 'in'), bit('tx', 'out')], board('tangnano1k'), { byDirection: true });
  assert.deepEqual([r.assignments.rx, r.assignments.tx, r.unmatched], [undefined, undefined, ['rx', 'tx']]);
  // (a bus of six: the first two of the four)
  assert.deepEqual(swOf(boardAutoAssign([bus('sw', 'in', 6)], board('tangnano1k')).assignments), ['20', '34', undefined, undefined]);
});

test('#10932 pins the design has already, in its file or given with auto: left to it, the switches none; a file of its switches kept', () => {
  const b = board('tangnano1k'), plan = (more) => planPins({ device: b.device, board: b, top: 't', ports: [...ISQRT, bit('probe', 'inout')], auto: true, ...more });
  assert.deepEqual(swOf(plan({}).assignments), ['20', '34', '35', '42']);
  for (const more of [{ pins: { probe: '34' } }, { text: 'IO_LOC "probe" 34;\n' }]) {
    const r = plan(more);
    assert.deepEqual([r.assignments.probe.loc, swOf(r.assignments)], ['34', [undefined, undefined, undefined, undefined]]);
  }
  assert.deepEqual(swOf(plan({ text: plan({}).text }).assignments), ['20', '34', '35', '42']);
});

test('#10932 a design with both on a pin: Check Constraints and pin_planning name the pin and the two parts; any other pin given twice, as before', () => {
  const b = board('tangnano1k'), said = (text, ports = ALL) => constraintsFileDiagnostics('t.cst', text, { ports, top: 't', device: resolveBoard('tangnano1k').device && { id: b.device }, board: b }).filter((d) => d.severity === 'error').map((d) => d.message);
  assert.deepEqual(said('IO_LOC "led[4]" 20;\nIO_LOC "sw[4]" 20;\n'), ['IO_LOC sw[4]: the pin 20 is given to led[4] too (line 1): LED4 and SW4 are both on it, and a design uses only one of them']);
  assert.deepEqual(said('IO_LOC "led[0]" 28;\nIO_LOC "led[1]" 28;\n').map((m) => /both on it/.test(m)), [false]);
  const plan = (id, pins) => { const x = board(id); return () => planPins({ device: x.device, board: x, top: 't', ports: [...ALL, bus('btn', 'in', 4), bit('rx', 'in')], pins }); };
  assert.throws(plan('tangnano1k', { 'led<4>': '20', 'sw<4>': '20' }), { message: 'The pin 20 is given to led<4> and sw<4>: LED4 and SW4 are both on it, and a design uses only one of them.' });
  assert.throws(plan('tangnano1k', { 'sw<2>': '41', rx: '41' }), { message: 'The pin 41 is given to sw<2> and rx: SW2 and RX are both on it, and a design uses only one of them.' });
  assert.throws(plan('step-mxo2', { 'btn<0>': 'B2', 'sw<6>': 'B2' }), { message: 'The pin B2 is given to btn<0> and sw<6>: BTN0 and SW6 are both on it, and a design uses only one of them.' });
  assert.deepEqual([bothPartsSaid(b, '28'), bothPartsSaid(null, '20'), bothPartsSaid(board('basys2'), 'P11')], ['', '', '']);
});

test('#10932 a port on such a pin is that part\'s where a pin is looked up: the Ports list, the Board Emulator, Change…; the LED\'s port still the LED\'s', () => {
  const b = board('tangnano1k'), at = (net) => { const r = resourceOfPin(b, '20', net); return pinLabels(r.res)[r.idx]; };
  assert.deepEqual([at('sw<4>'), at('led<4>'), at('q'), at()], ['sw<4>', 'led<4>', 'led<4>', 'led<4>']);
  assert.deepEqual([partAtPin(b, '20', 'sw'), partAtPin(b, '20', 'led'), partAtPin(b, '20')].map((p) => [p.res, p.k]), [['sw', 4], ['led', 4], ['led', 4]]);
  const sig = (w) => ({ t: { w, left: w - 1, right: 0, desc: true, kind: 'logic' } }), wired = (ports, assignments) => boardWiring({ ports, assignments, board: b }).bits.map((x) => [x.bit, x.kind, x.idx, x.loc]);
  const swAt = Object.fromEntries(Object.entries(boardAutoAssign(ISQRT, b).assignments).filter(([n]) => /^sw/.test(n)));
  assert.deepEqual(wired([{ name: 'sw', dir: 'in', sig: sig(8) }], swAt).filter((x) => x[2] > 3).sort(), [['sw<4>', 'sw', 4, '20'], ['sw<5>', 'sw', 5, '34'], ['sw<6>', 'sw', 6, '35'], ['sw<7>', 'sw', 7, '42']]);
  assert.deepEqual(wired([{ name: 'led', dir: 'out', sig: sig(8) }], { 'led<4>': { loc: '20' } }), [['led<4>', 'led', 4, '20']]);
  // (changed for the ULX3S, whose eight switches are one part: each on its own; and back)
  const x = board('ulx3s'), move = (text, from, to) => remapConstraints({ text, fromDevice: from.device, from, to, top: 't', ports: ISQRT });
  const cst = planPins({ device: b.device, board: b, top: 't', ports: ISQRT, auto: true }).text, there = move(cst, b, x);
  assert.deepEqual(swOf(locsOf(there.text, x)), swOf(boardAutoAssign(ISQRT, x).assignments));
  assert.deepEqual(swOf(locsOf(move(there.text, x, b).text, b)), ['20', '34', '35', '42']);
});
const locsOf = (text, b) => readPins(b.device, text, { ports: ISQRT }).assignments;

test('#10932 a project made before: no pin of its file changes its part, and the check says nothing new of it', () => {
  for (const [name, id] of [['isqrt-fpga', 'tangnano1k'], ['blinky-fpga', 'step-mxo2'], ['uart-fpga', 'tangnano1k']]) {
    const b = board(id), without = { ...b, spare: undefined }, u = exampleUcf(name, { board: id }), before = u.text.split('\n').filter((l) => !/"(?:sw\[[4-7]\]|rx|tx)"/.test(l)).join('\n');
    const a = readPins(u.device, before).assignments;
    for (const [net, x] of Object.entries(a)) {
      const [p, q] = [resourceOfPin(b, x.loc, net), resourceOfPin(without, x.loc, net)];
      assert.deepEqual([p?.res.name, p?.idx], [q?.res.name, q?.idx], `${name} on ${id}: ${net}`);
    }
    const check = (y) => constraintsFileDiagnostics(id.startsWith('step') ? 't.lpf' : 't.cst', before, { top: 't', device: { id: y.device }, board: y });
    assert.deepEqual(check(b), check(without));
  }
});

test('#10932 the MCP\'s list_devices: the pin\'s two parts, the second\'s condition as the page says it', () => {
  const at = (id, pin) => boardPins(id).data.pins.find((p) => p.id === pin).label;
  assert.equal(at('tangnano1k', '20'), 'LEDs LD0..LD7 (active high) on P5 (a breadboard); Switches SW4..SW7 on P5 (a breadboard), only if the design does not use LD4..LD7 on these pins');
  assert.match(at('step-mxo2', 'B2'), /; Switches SW4\.\.SW7 on the header's GPIO1, 2, 13, 14 \(a breadboard\), only if the design does not use the header's LD0, LD1, BTN0 and BTN1 on these pins$/);
  assert.match(boardPins('tangnano1k').text, /^ {2}41 \(.*; UART RX \(from a USB-UART adapter\) on P5 \(a breadboard\), only if the design does not use SW2 on this pin\)/m);
});

test('#11036 a resolved board has its spare parts, which the bench reads: a port on such a pin that part\'s, the other part\'s port still its own', () => {
  for (const b of BOARDS) assert.equal(resolveBoard(b.id).spare, b.spare, b.id);
  const sig = { t: { w: 8, left: 7, right: 0, desc: true, kind: 'logic' } }, r = resolveBoard('tangnano1k');
  const on = (name, dir) => boardWiring({ ports: [{ name, dir, sig }], assignments: { [`${name}<4>`]: { loc: '20' } }, board: r }).bits.map((x) => [x.kind, x.idx]);
  assert.deepEqual([on('sw', 'in'), on('led', 'out')], [[['sw', 4]], [['led', 4]]]);
});

test('#10933 the UPduino\'s point on LD0\'s pin, on the bench: the display\'s, no LED lit by it', () => {
  const sig = { t: { w: 1, left: 0, right: 0, desc: true, kind: 'logic' } };
  const on = (port) => boardWiring({ ports: [{ name: port, dir: 'out', sig }], assignments: { [port]: { loc: '23' } }, board: resolveBoard('upduino') }).bits.map((x) => [x.kind, x.idx]);
  assert.deepEqual([on('dp'), on('led')], [[['dp', 0]], [['led', 0]]]);
});
