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

test('#9792 the rule marks what the boards\' records call N, on every board and example', () => {
  const records = bareBoards();
  assert.deepEqual(Object.fromEntries(BOARDS.map(({ id }) => [id, marked(id)])),
    Object.fromEntries(Object.entries(records).map(([id, b]) => [id, EXAMPLE_ORDER.filter((n, i) => b.sees[i] === 'N')])));
});

test('#9792 no mark for a processor board, an unknown one, none, or an example that is not an FPGA\'s', () => {
  for (const b of ['pico', 'arduino-uno', 'nothere', '', null, undefined]) assert.deepEqual(marked(b), [], String(b));
  for (const n of ['blinky-pico', 'gates-circuit', 'uart-avr', 'empty', undefined]) assert.equal(showsNothing(n, 'tangnano4k'), false, n);
});

test('#9792 vga-fpga on a board whose clock is slower than a pixel\'s: marked with that, unless the pixels\' clock is made there (#10609, VGA_CLOCKS); the other examples there, and a board whose outputs have no pin, as before', () => {
  const slow = mhz => `no picture: its ${mhz} MHz clock is slower than a pixel's`;
  assert.deepEqual(Object.fromEntries(BOARDS.map(({ id }) => [id, aloneMark('vga-fpga', id)]).filter(([, m]) => m && m !== NOTHING_ALONE)), {
    'crosslink-nx-evn-vga': slow(12) });
  // (made there: a picture on the Elbert V2's own connector, or on a VGA module, the user's part, as on any other board with one)
  assert.deepEqual(Object.fromEntries(Object.keys(VGA_CLOCKS).map(id => [id, aloneMark('vga-fpga', id)])), { 'icebreaker-vga': NOTHING_ALONE, 'icestick-vga': NOTHING_ALONE, 'gatemate-evb-vga': NOTHING_ALONE,
    'cmod-a7': NOTHING_ALONE, 'arty-s7': NOTHING_ALONE, 'machxo3-sk-vga': NOTHING_ALONE, 'elbert-v2': null });
  // (its VGA outputs on no pin: nothing to see is the reason)
  for (const id of ['icebreaker', 'icestick', 'crosslink-nx-evn', 'gatemate-evb', 'tangnano9k']) assert.equal(aloneMark('vga-fpga', id), NOTHING_ALONE, id);
  for (const { id } of BOARDS) for (const n of EXAMPLE_ORDER.filter(x => x !== 'vga-fpga')) assert.equal(aloneMark(n, id), showsNothing(n, id) ? NOTHING_ALONE : null, `${n} ${id}`);
  for (const id of ['nexys2', 'pico', 'nothere', '', null, undefined]) assert.equal(aloneMark('vga-fpga', id), null, String(id));
});

test('#9792 a part of the board\'s own: not a header\'s, nor one its label says is on a breadboard or a Pmod, but the first bits of a bus that has both', () => {
  const r = (label, group = 'LEDs', name = 'led') => ({ name, label, group });
  assert.deepEqual([r('LEDs LD0..LD7'), r('LEDs', 'Headers'), r('LEDs (a breadboard)'), r('LEDs on the Pmod JA')].map(x => isOwnPart('kit', x, 0)), [true, false, false, false]);
  const btn = r('BTN0, BTN1 (KEY1, KEY2), the others on a breadboard', 'Buttons', 'btn');
  assert.deepEqual([0, 1, 2].map(i => isOwnPart('tangnano4k', btn, i)), [true, true, false]);
  assert.deepEqual([['led', 'rgb0'], ['led', 'sw'], ['vga_red', 'vga_green'], ['tx', 'uart_tx'], ['tx', 'led']].map(([p, name]) => isKind(p, { name })), [true, false, true, true, false]);
});

test('#9792 the user guide\'s boards: every example on the Tang Nano 1K, all but gates-fpga on the Tang Nano 4K, all but uart-fpga on the Tang Primer 25K and the Papilio One, elsewhere vga-fpga alone', () => {
  const but = x => EXAMPLE_ORDER.filter(n => n !== x), noUart = but('uart-fpga');
  // (the Tang Nano 4K and 1K + VGA: their own LEDs, #10299)
  const want = { tangnano4k: but('gates-fpga'), tangnano1k: EXAMPLE_ORDER, tangprimer25k: noUart, 'tangprimer25k-vga': noUart, 'papilio-one': noUart };
  for (const { id } of BOARDS) {
    const w = want[id];
    if (w) assert.deepEqual(marked(id), w, id); else assert.ok(marked(id).every(n => n === 'vga-fpga'), `${id}: ${marked(id)}`);
  }
  const guide = fs.readFileSync(new URL('../docs/user/en/examples.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  assert.ok(guide.includes(`**(${NOTHING_ALONE})**`));
  assert.ok(guide.includes('every example on the Tang Nano 1K, every one but gates-fpga on the Tang Nano 4K, every one but uart-fpga (its serial port) on the Tang Primer 25K and the Papilio One, and vga-fpga on a board with no VGA connector of its own'));
});
