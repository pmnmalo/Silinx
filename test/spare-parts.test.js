// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's part on pins another part of it has (#10932, core/spare-parts.js, the maintainer's three conditions): listed with its
// condition, given only while the design leaves the pins free, and two ports on such a pin an error that names both parts. The
// STEP-MXO2 (with and without VGA), the Tang Nano 1K and the Tang Nano 4K; the iCEBreaker and the OrangeCrab, with VGA too (#10934); the UPduino v3
// (its display's point, #10933).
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
// (#10934)
const ICE_LEDS = 'LEDs 5 to 7, only if the design does not use the switches on these pins';
const OC = ['Serial port, only if the design does not use the LEDs on these pins', 'Buttons 2 and 3, only if the design does not use the LEDs on these pins',
  'LEDs 3 to 7, only if the design does not use the button, LEDs and switches on these pins', 'Switches 1 to 3, only if the design does not use the LEDs on these pins'];

test('#10932 the boards with such parts, each on the pins of the parts it names, its level theirs, under a heading that says its condition', () => {
  const said = Object.fromEntries(BOARDS.filter((b) => b.spare).map((b) => [b.id, spareParts(b).map((s) => [groupTitle(s), ...s.pins.map((p, i) => `${pinLabels(s)[i]} ${p}`)])]));
  const step = [[BOTH, 'sw<4> N3', 'sw<5> P2', 'sw<6> B2', 'sw<7> A10']];
  assert.deepEqual(said, { upduino: [[POINT, 'dp 23']], 'step-mxo2': step, 'step-mxo2-vga': step,
    tangnano4k: [[LEDS, 'sw<4> 23', 'sw<5> 22', 'sw<6> 21', 'sw<7> 20']],
    tangnano1k: [[LEDS, 'sw<4> 20', 'sw<5> 34', 'sw<6> 35', 'sw<7> 42'], [SERIAL, 'rx 41'], [SERIAL, 'tx 40']],
    icebreaker: [[ICE_LEDS, 'led<5> 38', 'led<6> 34', 'led<7> 31']],
    orangecrab: [[OC[0], 'rx N17'], [OC[0], 'tx M18'], [OC[1], 'btn<2> N17', 'btn<3> M18'], [OC[2], 'led<3> N15', 'led<4> N17', 'led<5> M18', 'led<6> B10', 'led<7> C9'],
      [BOTH, 'sw<4> N15', 'sw<5> N17', 'sw<6> M18', 'sw<7> C10']],
    'orangecrab-vga': [[OC[3], 'sw<1> B9', 'sw<2> B10', 'sw<3> C9']] });
  for (const b of BOARDS.filter((x) => x.spare)) for (const s of b.spare) {
    assert.equal(s.verified, false, `${b.id} ${s.name}`);   // (not tried on a board)
    assert.match(s.label, /, only if the design does not use /);
    // (the bits before it: the board's own part's)
    // (the OrangeCrab's LEDs, its RGB LED first)
    const before = b.resources.find((r) => r.name === s.name), first = before?.first && s.name === 'led' ? b.resources.find((r) => r.name === before.first) : before;
    if (s.at) assert.equal(first.pins.length, s.at, b.id);
    if (s.at) assert.deepEqual(s.extra ?? {}, first.extra?.order ? {} : first.extra ?? {}, `${b.id} ${s.name}: one level a bus`);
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
  assert.deepEqual([ICE_LEDS, ...OC].map(pt), [['LEDs 5 a 7, só se o projeto não usar os interruptores nestes pinos'], ['Porta série, só se o projeto não usar os LEDs nestes pinos'],
    ['Botões 2 e 3, só se o projeto não usar os LEDs nestes pinos'], ['LEDs 3 a 7, só se o projeto não usar o botão, os LEDs e os interruptores nestes pinos'],
    ['Interruptores 1 a 3, só se o projeto não usar os LEDs nestes pinos']]);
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
  assert.equal(at('tangnano1k', '20'), 'LEDs LD0..LD7 (active high; with LED_LOW: LD0..LD2 the RGB LED, all active low; LD0..LD2 on the pins of the 7-segment anodes AN0..AN2) on P5 (a breadboard); Switches SW4..SW7 on P5 (a breadboard), only if the design does not use LD4..LD7 on these pins');
  assert.match(at('step-mxo2', 'B2'), /; Switches SW4\.\.SW7 on the header's GPIO1, 2, 13, 14 \(a breadboard\), only if the design does not use the header's LD0, LD1, BTN0 and BTN1 on these pins$/);
  assert.match(boardPins('tangnano1k').text, /^ {2}41 \(.*; UART RX \(from a USB-UART adapter\) on P5 \(a breadboard\), only if the design does not use SW2 on this pin\)/m);
});

// (#10934: the iCEBreaker's and the OrangeCrab's; several parts on one pin, and one of the same kind as the board's own there)
const at = (name, b) => { const u = exampleUcf(name, { board: b }), a = readPins(u.device, u.text).assignments, l = Object.values(a).map((x) => x.loc);
  assert.equal(new Set(l).size, l.length, `${name} on ${b}`); return { a, l: (p, from, to) => Array.from({ length: to - from + 1 }, (_, i) => a[`${p}<${from + i}>`]?.loc), unmatched: u.unmatched }; };
test('#10934 the examples they complete: uart on the iCEBreaker, traffic and isqrt on the OrangeCrab, gates on the OrangeCrab + VGA; what the others get', () => {
  const uart = at('uart-fpga', 'icebreaker'), traffic = at('traffic-fpga', 'orangecrab'), isqrt = at('isqrt-fpga', 'orangecrab'), gates = at('gates-fpga', 'orangecrab-vga');
  assert.deepEqual([uart, traffic, isqrt, gates].map((r) => r.unmatched), [[], [], [], []]);
  assert.deepEqual(uart.l('led', 0, 7), ['27', '25', '21', '23', '26', '38', '34', '31']);
  assert.deepEqual(traffic.l('led', 0, 7), ['K4', 'M3', 'J3', 'N15', 'N17', 'M18', 'B10', 'C9']);
  assert.deepEqual([isqrt.l('sw', 0, 7), isqrt.a['sw<7>'].pull], [['C8', 'B9', 'B10', 'C9', 'N15', 'N17', 'M18', 'C10'], 'down']);
  assert.deepEqual([gates.l('sw', 0, 3), gates.a['sw<3>'].pull], [['C8', 'B9', 'B10', 'C9'], 'down']);
  assert.deepEqual([at('stopwatch-fpga', 'icebreaker').l('led', 5, 7), at('stopwatch-fpga', 'icebreaker').unmatched], [['38', '34', '31'], ['btn[3..]']]);
  // (the OrangeCrab's serial port first, then its LEDs have no room)
  const serial = at('uart-fpga', 'orangecrab');
  assert.deepEqual([serial.a.rx, serial.a.tx.loc, serial.unmatched], [{ ...serial.a.rx, loc: 'N17', pull: 'up' }, 'M18', ['led[3..]']]);
  for (const name of ['pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'selftest-fpga']) assert.deepEqual(at(name, 'orangecrab').l('btn', 0, 3), ['C10', 'N15', 'N17', 'M18'], name);
  assert.deepEqual([at('lock-fpga', 'orangecrab').a['btn<2>'].loc, at('micro80-fpga', 'orangecrab').l('sw', 4, 7)], ['N17', ['N15', 'N17', 'M18', 'C10']]);
});
test('#10934 the LEDs of a design meant at \'1\' on the OrangeCrab\'s 0 and 1 still LD0 and LD1, active high; the bits 4 and 5 there LD4 and LD5, active low, numbered after the board\'s', () => {
  const b = board('orangecrab'), of = (net, loc) => { const r = resourceOfPin(b, loc, net); return [pinLabels(r.res)[r.idx], !!r.res.extra?.activeLow]; };
  assert.deepEqual([of('led<0>', 'N17'), of('led<1>', 'M18'), of('led<4>', 'N17'), of('led<5>', 'M18'), of('led<3>', 'N15'), of(null, 'N17')], [['led<0>', false], ['led<1>', false], ['led<4>', true], ['led<5>', true], ['led<3>', true], ['led<0>', false]]);
  assert.deepEqual([of('rx', 'N17'), of('btn<2>', 'N17'), of('sw<5>', 'N17'), of('led', 'N17')].map((x) => x[0]), ['rx', 'btn<2>', 'sw<5>', 'led<0>']);
  assert.deepEqual([spareAtPin(b, 'N17', (n) => n === 'led'), spareAtPin(b, 'N17', (n) => n === 'led', 0), spareAtPin(b, 'N17', (n) => n === 'led', 4)?.idx], [null, null, 1]);
  const led = { name: 'led', dir: 'out', sig: { t: { w: 8, left: 7, right: 0, desc: true, kind: 'logic' } } }, wired = (assignments) => boardWiring({ ports: [led], assignments, board: b }).bits.map((x) => [x.bit, x.res.name, x.idx, x.led, !!x.res.extra.activeLow]).sort();
  assert.deepEqual(wired({ 'led<0>': { loc: 'N17' }, 'led<1>': { loc: 'M18' } }), [['led<0>', 'led', 0, 0, false], ['led<1>', 'led', 1, 1, false]]);
  const all = wired(boardAutoAssign([bus('led', 'out', 8)], b, { generics: LOW }).assignments);
  assert.deepEqual(all, [['led<0>', 'rgb_n', 0, 2, true], ['led<1>', 'rgb_n', 1, 3, true], ['led<2>', 'rgb_n', 2, 4, true], ...[3, 4, 5, 6, 7].map((k) => [`led<${k}>`, 'led', k, k + 2, true])]);
  // (without LED_LOW: the header's two, no more)
  assert.deepEqual(boardAutoAssign([bus('led', 'out', 8)], b).unmatched, ['led[2..]']);
  // (the iCEBreaker's, after LEDR_N and LEDG_N)
  const ice = board('icebreaker'), lit = boardWiring({ ports: [led], assignments: boardAutoAssign([bus('led', 'out', 8)], ice, {}).assignments, board: ice }).bits.map((x) => x.led).sort((x, y) => x - y);
  assert.deepEqual(lit, [0, 1, 2, 3, 4, 7, 8, 9]);
});
test('#10934 all of a part or none: a design that uses one of its pins keeps it, and the board\'s own parts are where they were', () => {
  for (const id of ['icebreaker', 'orangecrab', 'orangecrab-vga']) {
    const b = board(id), without = { ...b, spare: undefined };
    for (const ports of [[bus('sw', 'in', 8), bus('led', 'out', 8), bus('btn', 'in', 4), bit('rx', 'in'), bit('tx', 'out')], [bus('led', 'out', 8), bus('sw', 'in', 2)], [bit('rx', 'in'), bit('tx', 'out'), bus('led', 'out', 8)], [bus('sw', 'in', 8)]])
      for (const generics of [[], LOW]) for (const byDirection of [false, true]) {
        const r = boardAutoAssign(ports, b, { byDirection, generics }), was = boardAutoAssign(ports, without, { byDirection, generics });
        for (const [net, a] of Object.entries(was.assignments)) assert.deepEqual(r.assignments[net], a, `${id} ${net}`);
        for (const s of b.spare.filter((x) => x.pins.length > 1)) {
          const n = s.pins.filter((_, i) => r.assignments[`${s.name}<${s.at + i}>`]).length;
          assert.ok([0, s.pins.length].includes(n), `${id} ${s.name}: ${n}`);
        }
        const l = Object.values(r.assignments).map((a) => a.loc);
        assert.equal(new Set(l).size, l.length, id);
      }
  }
  const ice = boardAutoAssign([bus('led', 'out', 8), bus('sw', 'in', 2)], board('icebreaker'));
  assert.deepEqual([ice.assignments['led<5>'], ice.unmatched], [undefined, ['led[5..]']]);
});
test('#10934 a pin with more than two parts: the error names the two the design uses, the board\'s own first; three of them, all', () => {
  const b = board('orangecrab'), N17 = (...nets) => bothPartsSaid(b, 'N17', nets), said = (x) => `: ${x} on it, and a design uses only one of them`;
  assert.deepEqual([N17('btn<2>', 'led<0>'), N17('sw<5>', 'rx'), N17('led<4>', 'led<0>'), N17('rx', 'led<0>', 'sw[5]')], [said('LED0 and BTN2 are both'), said('SW5 and RX are both'), said('LED0 and LED4 are both'), said('LED0, RX and SW5 are all')]);
  assert.deepEqual([N17(), N17('a', 'b')], [said('LED0 and RX are both'), said('LED0 and RX are both')]);
  assert.equal(bothPartsSaid(board('orangecrab-vga'), 'B9', ['sw<1>', 'led<4>']), said('LED4 and SW1 are both'));
  assert.equal(bothPartsSaid(board('icebreaker'), '38', ['sw<1>', 'led<5>']), said('SW1 and LED5 are both'));
  const x = board('orangecrab');
  assert.throws(() => planPins({ device: x.device, board: x, top: 't', ports: [...ALL, bit('rx', 'in')], pins: { 'sw<5>': 'N17', rx: 'N17' } }), { message: 'The pin N17 is given to sw<5> and rx: SW5 and RX are both on it, and a design uses only one of them.' });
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
