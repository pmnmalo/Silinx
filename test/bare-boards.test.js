// What the examples show on a board with nothing wired to it, on every FPGA board New Project offers them on (#9752, #9753,
// #8770): recorded here, so that a new board or example, or a pin or a level changed, says what a student with the bare board
// will see. A test that fails here is not mended by its new record alone: is what the board shows now what is meant?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bareBoards, onBareBoard } from './bare-boards-lib.mjs';
import { EXAMPLES } from './examples-lib.mjs';

// a letter an example, in this order: C complete on the board itself, P part of it (an LED, the display, a VGA monitor or the
// serial port), N nothing without parts of the user's
const ORDER = ['gates', 'traffic', 'blinky', 'pong', 'stopwatch', 'clock', 'vga', 'isqrt', 'uart', 'micro80', 'lock', 'selftest'];
const SEES = {
  's3e-starter': 'CPPPPPPPPPPP', 'panologic-g1': 'PPPPPPNPPPPP', 'panologic-g2': 'PPPPPPNPPPPP', 'panologic-g2-parts': 'CPPPPPCPPPPP', basys2: 'CCCCCCCCPCCC', nexys2: 'CCCCCCCCCCCC', nexys3: 'CCCCCCCCCCCC',
  atlys: 'CPPPPPNPPPPP', 'mimas-v2': 'CPPPPPCPPPPP', 'edge-spartan6': 'CCCCCCCCCCCC', 'cmod-s6': 'PPPPPPNPPPPP',
  's3a-starter': 'CPPPPPCPPPPP', 's3-starter': 'CCCCCCPCCCCC', 'papilio-one': 'NNNNNNNNPNNN', 'papilio-one-vga': 'NNNNNNPNPNNN',
  'elbert-v2': 'CPPPPPCPPPPP', basys3: 'CCCCCCCCCCCC', 'nexys-a7': 'CCCCCCCCCCCC', 'arty-a7': 'CPPPPPNPPPPP',
  'cmod-a7': 'PPPPPPNPPPPP', 'arty-s7': 'PPPPPPNPPPPP', 'zybo-z7': 'CPPPPPNPPPPP', 'arty-z7': 'PPPPPPNPPPPP',
  'pynq-z1': 'PPPPPPNPPPPP', 'pynq-z2': 'PPPPPPNPPPPP', 'cora-z7': 'PPPPPPNPPPPP',
  boolean: 'CCCCCCNCCCCC', urbana: 'CCCCCCNCCCCC', icebreaker: 'PPPPPPNPPPPP', 'icebreaker-vga': 'PPPPPPNPPPPP',
  icestick: 'PPPPPPNPPPPP', 'icestick-vga': 'PPPPPPNPPPPP', upduino: 'PPPPPPNPPPPP', 'upduino-vga': 'PPPPPPNPPPPP', ulx3s: 'CPPPPPNPPPPP',
  'ulx3s-vga': 'CPPPPPNPPPPP', orangecrab: 'PPPPPPNPPPPP', 'orangecrab-vga': 'PPPPPPNPPPPP',
  'colorlight-i5': 'PPPPPPNPPPPP', 'step-mxo2': 'PPPPPPNPPPPP', 'step-mxo2-vga': 'PPPPPPNPPPPP',
  'machxo3-sk': 'PPPPPPNPPPPP', 'machxo3-sk-vga': 'PPPPPPNPPPPP', 'crosslink-nx-evn': 'PPPPPPNPPPPP',
  'crosslink-nx-evn-vga': 'PPPPPPNPPPPP', 'certus-nx-versa': 'CPPPPPNPPPPP',
  'certus-nx-versa-vga': 'CPPPPPNPPPPP', tangnano9k: 'PPPPPPNPPPPP', 'tangnano9k-vga': 'PPPPPPNPPPPP',
  tangnano20k: 'PPPPPPNPPPPP', 'tangnano20k-vga': 'PPPPPPNPPPPP', tangprimer20k: 'PPPPPPNPPPPP', 'tangprimer20k-vga': 'PPPPPPNPPPPP',
  tangprimer25k: 'PPPPPPNPPPPP', 'tangprimer25k-vga': 'PPPPPPNPPPPP', tangnano4k: 'PPPPPPNPPPPP',
  'tangnano4k-vga': 'PPPPPPNPPPPP', tangnano1k: 'PPPPPPNPPPPP', 'tangnano1k-vga': 'PPPPPPNPPPPP',
  'gatemate-evb': 'PPPPPPNPPPPP', 'gatemate-evb-vga': 'PPPPPPNPPPPP', 'de10-lite': 'CPPPPPPPPPPP',
  'de0-cv': 'CPPPPPCPPPPP', 'de1-soc': 'CPPPPPCPPPPP', 'de10-nano': 'CPPPPPNPPPPP', 'de0-nano': 'CPPPPPNPPPPP',
  'de2-115': 'CPPPPPCPPPPP',
};
// known faults, each with its issue: none (gates' on parts active low corrected by its inverters, #9753)
const FAULTS = {};
const BOARDS = bareBoards();

test('what each example shows on each FPGA board with nothing wired to it: as recorded; a new board or example says it here', () => {
  assert.deepEqual(EXAMPLES, ORDER.map(n => `${n}-fpga`));
  assert.deepEqual(Object.fromEntries(Object.entries(BOARDS).map(([id, b]) => [id, b.sees])), SEES);
});

test('no example gives a pin twice, puts a port on another kind\'s part or reads or lights a part of the board at the wrong level, but the known ones', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(BOARDS).filter(([, b]) => Object.keys(b.faults).length).map(([id, b]) => [id, b.faults])), FAULTS);
});

test('the rules themselves: a board of its own parts, one of a header\'s, one part active low for a top without its level generic', () => {
  const ports = [{ name: 'sw', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'led', dir: 'out', width: 1, msb: null, lsb: null }];
  const board = (sw = {}, led = {}) => ({ id: 'kit', name: 'Kit', resources: [{ name: 'sw', label: 'Switch', pins: ['A1'], dir: 'in', group: 'Switches', ...sw }, { name: 'led', label: 'LED', pins: ['A2'], dir: 'out', group: 'LEDs', ...led }] });
  const top = (...generics) => ({ name: 'x', ports, generics }), low = { extra: { activeLow: true } };
  assert.deepEqual(onBareBoard(board(), top()), { sees: 'C', faults: [] });
  assert.deepEqual(onBareBoard(board({ label: 'Switch on J1 (a breadboard)' }), top()), { sees: 'P', faults: [] });
  assert.deepEqual(onBareBoard(board({}, { label: 'LED on J1 (a breadboard)' }), top()), { sees: 'N', faults: [] });
  assert.deepEqual(onBareBoard(board(low), top()), { sees: 'P', faults: ['sw at the wrong level'] });
  assert.deepEqual(onBareBoard(board(low), top('SW_LOW')), { sees: 'C', faults: [] });
  // (a header's part too: what the user is told to wire)
  assert.deepEqual(onBareBoard(board({ label: 'Switch on J1 (a breadboard)', ...low }), top()), { sees: 'P', faults: ['sw at the wrong level'] });
  assert.deepEqual(onBareBoard(board({ label: 'Switch on J1 (a breadboard)', ...low }), top('SW_LOW')), { sees: 'P', faults: [] });
  assert.ok(onBareBoard(board({ pins: ['A2'] }), top()).faults.includes('led and sw both on A2'));
  // (a display's point on an LED's pin: a fault, unless the board's data says the LED shares that line, #10299)
  const point = (led) => onBareBoard({ id: 'kit', name: 'Kit', resources: [{ name: 'dp', label: 'Point on J1 (a breadboard)', pins: ['A2'], dir: 'out', group: 'Display' }, { name: 'led_board', label: 'LED', pins: ['A2'], dir: 'out', group: 'LEDs', ...led }] }, { name: 'x', ports: [{ name: 'dp', dir: 'out', width: 1, msb: null, lsb: null }], generics: [] });
  assert.deepEqual(point({}).faults, ['dp on led_board<0>']);
  assert.deepEqual(point({ shares: 'an' }).faults, ['dp on led_board<0>']);
  assert.deepEqual(point({ shares: 'dp' }), { sees: 'N', faults: [] });
});
