// The local server runs the 7-series' back end on the Spartan-7's XC7S50 (#6842): every example (gates … lock) on the Arty
// S7-50, RealDigital's Boolean Board (both the xc7s50csga324-1) and Urbana (the -2), from HDL to its .bit as on the Basys 3
// (test/open-flow-xc7-server.test.js, test/xc7-examples-lib.mjs); a file of its own for its time. The Arty S7's examples'
// display, LEDs and switches the board lacks are on its Pmods (#3709), its clock the 12 MHz oscillator; the Boolean's and the
// Urbana's on their own (DISP1), their clock 100 MHz; the Urbana's switches, buttons and display at 2.5 V (bank 35).
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStatus } from '../server/open-flow.js';
import { openFlowDevice } from '../packages/silinx-fpga/src/parts.js';
import { XC7_TARGETS, SPARTAN7_BOARDS, targetName } from './examples-lib.mjs';
import { xc7ExampleTests } from './xc7-examples-lib.mjs';

const TARGETS = XC7_TARGETS.filter(t => SPARTAN7_BOARDS.includes(t.board));
// each board's part: its slices and their registers, its pins (the CSGA324's 210), its .bit's name and ID code, its frames
// (the part's, the tiles' fasm2frames writes), its clock (MHz)
const XC7S50 = { slices: 8150, regs: 65200, iobs: 210, bitPart: '7s50csga324', idcode: 0x362f093, frames: [5408, 4970] };
const PARTS = {
  'arty-s7-50': { ...XC7S50, part: 'xc7s50csga324-1', mhz: 12 },
  boolean: { ...XC7S50, part: 'xc7s50csga324-1', mhz: 100 },
  urbana: { ...XC7S50, part: 'xc7s50csga324-2', mhz: 100 },
};

test('#6842 openStatus: the Spartan-7\'s XC7S50 in its CSGA324 (-1 and -2) has its bit database; the XC7S25 is AMD Vivado\'s alone', () => {
  assert.deepEqual(TARGETS.map(targetName), ['arty-s7-50', 'boolean', 'urbana']);
  for (const speed of ['-1', '-2']) {
    const st = openStatus({ family: 'spartan7', part: 'xc7s50', package: 'csga324', speed });
    assert.deepEqual([st.available, st.part, st.bitDb], [true, `xc7s50csga324${speed}`, true]);
    assert.equal(st.reason, `xc7s50csga324${speed}: nextpnr-himbaechel (xilinx) and Project X-Ray's bit database (the 7-series, an experimental family, #3146)`);
  }
  const s25 = { family: 'spartan7', part: 'xc7s25', package: 'csga324', speed: '-1' };
  assert.deepEqual([openFlowDevice(s25), openStatus(s25).available], [false, false]);
});

// each example's LUTs, registers and frequency (MHz, nextpnr's estimate, router2, seed 1) on each board, measured with
// @silinx/nextpnr-himbaechel-xc7 0.6.0 (#6842), held as the Basys 3's are (#3147: 15 % more LUTs, the registers 10 % apart,
// the frequency 15 % lower at most, and the board's clock at least)
const QUALITY = {
  'arty-s7-50': { 'gates-fpga': [1, 0, null], 'breadboard-fpga': [4, 8, 250.31], 'traffic-fpga': [69, 54, 127.98], 'blinky-fpga': [76, 90, 191.83],
    'pong-fpga': [216, 236, 120.69], 'stopwatch-fpga': [161, 190, 150.01], 'clock-fpga': [132, 146, 146.84], 'vga-fpga': [115, 56, 146.41],
    'isqrt-fpga': [64, 84, 202.55], 'uart-fpga': [94, 130, 181.85], 'micro80-fpga': [154, 181, 110.18], 'lock-fpga': [99, 149, 143.31] },
  boolean: { 'gates-fpga': [1, 0, null], 'breadboard-fpga': [4, 8, 259.4], 'traffic-fpga': [74, 60, 144.2], 'blinky-fpga': [79, 96, 186.92],
    'pong-fpga': [244, 266, 126.45], 'stopwatch-fpga': [163, 208, 156.91], 'clock-fpga': [146, 164, 140.88], 'vga-fpga': [117, 58, 131.68],
    'isqrt-fpga': [67, 87, 189.43], 'uart-fpga': [104, 142, 163.67], 'micro80-fpga': [154, 187, 106.11], 'lock-fpga': [105, 161, 143] },
  urbana: { 'gates-fpga': [1, 0, null], 'breadboard-fpga': [4, 8, 250.31], 'traffic-fpga': [74, 60, 136.07], 'blinky-fpga': [79, 96, 193.27],
    'pong-fpga': [243, 266, 120.69], 'stopwatch-fpga': [163, 208, 157.88], 'clock-fpga': [147, 164, 140.85], 'vga-fpga': [116, 58, 137.1],
    'isqrt-fpga': [66, 87, 178.51], 'uart-fpga': [104, 142, 149.5], 'micro80-fpga': [153, 187, 111.11], 'lock-fpga': [106, 161, 141.66] },
};

xc7ExampleTests(TARGETS, { parts: PARTS, quality: QUALITY });
