// The rule that marks an FPGA example that shows nothing on a board alone (#9792, core/bare-board.js): the same as what
// test/bare-boards.test.js records of every board and example, though told from the examples' ports as the rule keeps them,
// which are their tops' own; no mark for what is not an FPGA's; the boards the user guide names are those marked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { aloneMark, examplePorts, showsNothing, isOwnPart, isKind, NOTHING_ALONE } from '../core/bare-board.js';
import { VGA_CLOCKS } from '../core/example-clock.js';
import { EXAMPLE_ORDER, CIRCUIT_ORDER, SIM_ORDER, PROCESSOR_ORDER, SYSTEM_ORDER } from '../core/examples.js';
import { BOARDS } from '../core/boards.js';
import { bareBoards, DESIGNS } from './bare-boards-lib.mjs';

const marked = id => EXAMPLE_ORDER.filter(n => showsNothing(n, id));

test('#9792 the ports the rule keeps of each FPGA example: its top\'s; none for the other examples', () => {
  assert.deepEqual(DESIGNS.map(d => d.name), EXAMPLE_ORDER);
  const byName = ports => Object.fromEntries(ports.map(p => [p.name, p]));
  for (const d of DESIGNS) {
    assert.deepEqual(byName(examplePorts(d.name)), byName(d.ports), d.name);
    // (the level generics the rule gives a top: those that place its ports, each where it has the port)
    if (d.name !== 'gates-fpga') for (const p of ['btn', 'sw', 'led', 'an']) assert.equal(d.generics.includes(`${p.toUpperCase()}_LOW`), d.ports.some(x => x.name === p), `${d.name} ${p}`);
  }
  for (const n of [...CIRCUIT_ORDER, ...SIM_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_ORDER, 'empty', 'constructor', undefined]) assert.equal(examplePorts(n), null, n);
});

test('#9792 the rule marks what the boards\' records call N, on every board and example, but vga-fpga on the boards chosen with their VGA (#10891)', () => {
  const records = bareBoards();
  assert.deepEqual(Object.fromEntries(BOARDS.map(({ id }) => [id, marked(id)])),
    Object.fromEntries(Object.entries(records).map(([id, b]) => [id, EXAMPLE_ORDER.filter((n, i) => b.sees[i] === 'N' && !(n === 'vga-fpga' && id.endsWith('-vga')))])));
});

test('#9792 no mark for a processor board, an unknown one, none, or an example that is not an FPGA\'s', () => {
  for (const b of ['pico', 'arduino-uno', 'nothere', '', null, undefined]) assert.deepEqual(marked(b), [], String(b));
  for (const n of ['blinky-pico', 'gates-circuit', 'uart-avr', 'empty', undefined]) assert.equal(showsNothing(n, 'tangnano4k'), false, n);
});

test('#9792 vga-fpga on a board whose clock is slower than a pixel\'s: marked with that, unless the pixels\' clock is made there (#10609, VGA_CLOCKS); the other examples there, and a board whose outputs have no pin, as before', () => {
  const slow = mhz => `no picture: its ${mhz} MHz clock is slower than a pixel's`;
  assert.deepEqual(Object.fromEntries(BOARDS.map(({ id }) => [id, aloneMark('vga-fpga', id)]).filter(([, m]) => m && m !== NOTHING_ALONE)), {
    'crosslink-nx-evn-vga': slow(12) });
  // (made there: a picture on the Elbert V2's own connector and the "+ VGA" boards', or on a VGA module, the user's part)
  assert.deepEqual(Object.fromEntries(Object.keys(VGA_CLOCKS).map(id => [id, aloneMark('vga-fpga', id)])), { 'icebreaker-vga': null, 'icestick-vga': null, 'upduino-vga': null, 'gatemate-evb-vga': null,
    'orangecrab-vga': null, 'tangnano9k-vga': null, 'tangnano20k-vga': null, 'tangprimer20k-vga': null, 'tangnano1k-vga': null,
    'cmod-s6': NOTHING_ALONE, 'cmod-a7': NOTHING_ALONE, 'arty-s7': NOTHING_ALONE, 'machxo3-sk-vga': null, 'elbert-v2': null, 'papilio-one': NOTHING_ALONE, 'papilio-one-vga': null });
  // (its VGA outputs on no pin: nothing to see is the reason)
  for (const id of ['icebreaker', 'icestick', 'crosslink-nx-evn', 'gatemate-evb', 'tangnano9k']) assert.equal(aloneMark('vga-fpga', id), NOTHING_ALONE, id);
  for (const { id } of BOARDS) for (const n of EXAMPLE_ORDER.filter(x => x !== 'vga-fpga')) assert.equal(aloneMark(n, id), showsNothing(n, id) ? NOTHING_ALONE : null, `${n} ${id}`);
  for (const id of ['nexys2', 'pico', 'nothere', '', null, undefined]) assert.equal(aloneMark('vga-fpga', id), null, String(id));
});

test('#10891 vga-fpga on the boards chosen with their VGA ("+ VGA"): no mark, but the CrossLink-NX\'s clock; every other mark of every board as it was', () => {
  const plus = ['papilio-one-vga', 'icebreaker-vga', 'icestick-vga', 'upduino-vga', 'ulx3s-vga', 'orangecrab-vga', 'step-mxo2-vga', 'machxo3-sk-vga', 'crosslink-nx-evn-vga', 'certus-nx-versa-vga',
    'tangnano9k-vga', 'tangnano20k-vga', 'tangprimer20k-vga', 'tangprimer25k-vga', 'tangnano4k-vga', 'tangnano1k-vga', 'gatemate-evb-vga'];
  // (the ids' ending, which the rule reads, and the names the user reads say the same)
  assert.deepEqual(BOARDS.filter(b => / \+ (Pmod)?VGA$/.test(b.name)).map(b => b.id), plus);
  assert.deepEqual(BOARDS.filter(b => b.id.endsWith('-vga')).map(b => b.id), plus);
  assert.deepEqual(plus.filter(id => aloneMark('vga-fpga', id)), ['crosslink-nx-evn-vga']);
  assert.match(aloneMark('vga-fpga', 'crosslink-nx-evn-vga'), /^no picture: its 12 MHz clock/);
  // vga-fpga's mark elsewhere: the boards with no VGA of their own, a VGA module on free Pmods still the user's
  assert.deepEqual(BOARDS.filter(b => aloneMark('vga-fpga', b.id) === NOTHING_ALONE).map(b => b.id), ['panologic-g1', 'atlys', 'cmod-s6', 'papilio-one', 'arty-a7', 'cmod-a7', 'arty-s7', 'zybo-z7',
    'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7', 'boolean', 'urbana', 'icebreaker', 'icestick', 'upduino', 'ulx3s', 'orangecrab', 'colorlight-i5', 'step-mxo2', 'machxo3-sk', 'crosslink-nx-evn',
    'certus-nx-versa', 'tangnano9k', 'tangnano20k', 'tangprimer20k', 'tangprimer25k', 'tangnano4k', 'tangnano1k', 'gatemate-evb', 'de10-nano', 'de0-nano']);
  // the other examples' marks: these boards' alone, the Tang Primer 25K + VGA's and the Papilio One + VGA's (#10936) their other parts still on the headers
  const others = EXAMPLE_ORDER.filter(n => n !== 'vga-fpga'), but = x => others.filter(n => n !== x);
  assert.deepEqual(Object.fromEntries(BOARDS.map(b => [b.id, others.filter(n => aloneMark(n, b.id))]).filter(([, l]) => l.length)), {
    'papilio-one': but('uart-fpga'), 'papilio-one-vga': but('uart-fpga'), tangprimer25k: but('uart-fpga'), 'tangprimer25k-vga': but('uart-fpga'), tangnano4k: but('gates-fpga'), tangnano1k: others });
});

test('#9792 a part of the board\'s own: not a header\'s, nor one its label says is on a breadboard or a Pmod, but the first bits of a bus that has both', () => {
  const r = (label, group = 'LEDs', name = 'led') => ({ name, label, group });
  assert.deepEqual([r('LEDs LD0..LD7'), r('LEDs', 'Headers'), r('LEDs (a breadboard)'), r('LEDs on the Pmod JA')].map(x => isOwnPart('kit', x, 0)), [true, false, false, false]);
  const btn = r('BTN0, BTN1 (KEY1, KEY2), the others on a breadboard', 'Buttons', 'btn');
  assert.deepEqual([0, 1, 2].map(i => isOwnPart('tangnano4k', btn, i)), [true, true, false]);
  // (the ULX3S's DIP switch and the header's after it, #10932)
  for (const id of ['ulx3s', 'ulx3s-vga']) assert.deepEqual([3, 4].map(i => isOwnPart(id, r('DIP switches SW1..SW4 and switches on J1 (a breadboard)', 'Switches', 'sw'), i)), [true, false], id);
  assert.deepEqual([['led', 'rgb0'], ['led', 'sw'], ['vga_red', 'vga_green'], ['tx', 'uart_tx'], ['tx', 'led']].map(([p, name]) => isKind(p, { name })), [true, false, true, true, false]);
});

test('#9792 the user guide\'s boards: every example on the Tang Nano 1K, all but gates-fpga on the Tang Nano 4K, all but uart-fpga on the Tang Primer 25K and the Papilio One, elsewhere vga-fpga alone', () => {
  const but = x => EXAMPLE_ORDER.filter(n => n !== x), noUart = but('uart-fpga');
  // (the Tang Nano 4K and 1K + VGA: their own LEDs, #10299)
  const want = { tangnano4k: but('gates-fpga'), tangnano1k: EXAMPLE_ORDER, tangprimer25k: noUart, 'tangprimer25k-vga': noUart.filter(n => n !== 'vga-fpga'), 'papilio-one': noUart, 'papilio-one-vga': noUart.filter(n => n !== 'vga-fpga') };
  for (const { id } of BOARDS) {
    const w = want[id];
    if (w) assert.deepEqual(marked(id), w, id); else assert.ok(marked(id).every(n => n === 'vga-fpga'), `${id}: ${marked(id)}`);
  }
  const guide = fs.readFileSync(new URL('../docs/user/en/examples.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  assert.ok(guide.includes(`**(${NOTHING_ALONE})**`));
  assert.ok(guide.includes('every example on the Tang Nano 1K, every one but gates-fpga on the Tang Nano 4K, every one but uart-fpga (its serial port) on the Tang Primer 25K and the Papilio One, and vga-fpga on a board with no VGA connector of its own, unless you choose the board with its VGA (the ones named "+ VGA" or "+ PmodVGA")'));
});
