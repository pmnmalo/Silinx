// The local server runs the 7-series' back end on the Arty A7 (#6635): every example (gates … lock) on the Arty A7-35
// (XC7A35T) and the Arty A7-100 (XC7A100T), both in their CSG324, from HDL to its .bit as on the Basys 3 and the Nexys A7
// (test/open-flow-xc7-server.test.js, test/xc7-examples-lib.mjs); a file of its own for its time. The examples' display,
// LEDs and switches the board lacks are on its Pmods (#3709). Its clock is the Basys 3's 100 MHz: no warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStatus } from '../server/open-flow.js';
import { XC7_TARGETS, targetName } from './examples-lib.mjs';
import { xc7ExampleTests } from './xc7-examples-lib.mjs';
import { SLOW_100 } from './xc7-slow.mjs';

const TARGETS = XC7_TARGETS.filter(t => t.board === 'arty-a7');
// each variant's part: its slices and their registers, its pins (the CSG324's 210), its .bit's name and ID code, its frames
// (the part's, the tiles' fasm2frames writes: the xc7a35t's those of the Basys 3's, its fabric the xc7a50t's), its clock (MHz)
const PARTS = {
  'arty-a7-35': { part: 'xc7a35tcsg324-1', slices: 5200, regs: 41600, iobs: 210, bitPart: '7a35tcsg324', idcode: 0x362d093, frames: [5408, 4974], mhz: 100 },
  'arty-a7-100': { part: 'xc7a100tcsg324-1', slices: 15850, regs: 126800, iobs: 210, bitPart: '7a100tcsg324', idcode: 0x3631093, frames: [9448, 9012], mhz: 100 },
};

test('#6635 openStatus: the Arty A7-35\'s xc7a35t in its CSG324 has its bit database, as the Arty A7-100\'s xc7a100t', () => {
  assert.deepEqual(TARGETS.map(targetName), ['arty-a7-35', 'arty-a7-100']);
  for (const part of ['xc7a35t', 'xc7a100t']) {
    const st = openStatus({ family: 'artix7', part, package: 'csg324', speed: '-1' });
    assert.deepEqual([st.available, st.part, st.bitDb], [true, `${part}csg324-1`, true]);
    assert.equal(st.reason, `${part}csg324-1: nextpnr-himbaechel (xilinx) and Project X-Ray's bit database (the 7-series, an experimental family, #3146)`);
  }
});

// each example's LUTs, registers and frequency (MHz, nextpnr's estimate, router2, seed 1) on each variant, measured with
// @silinx/nextpnr-himbaechel-xc7 0.5.0 (#6635), held as the Basys 3's are (#3147: 15 % more LUTs, the registers 10 % apart,
// the frequency 15 % lower at most, and the board's 100 MHz at least)
// (micro80's measured again after its DAA's correction, #10524, and with the paths of its ROM's upper half, #12094)
const QUALITY = {
  'arty-a7-35': { 'gates-fpga': [1, 0, null], 'traffic-fpga': [76, 60, 147.97], 'blinky-fpga': [79, 96, 176.03],
    'pong-fpga': [243, 266, 113.58], 'stopwatch-fpga': [162, 208, 158.5], 'clock-fpga': [145, 164, 135.63], 'vga-fpga': [117, 58, 133.33],
    'isqrt-fpga': [67, 87, 169.35], 'uart-fpga': [106, 142, 154.23], 'micro80-fpga': [151, 187, 98.07], 'lock-fpga': [105, 161, 143.33], 'selftest-fpga': [86, 63, 174.49] },
  'arty-a7-100': { 'gates-fpga': [1, 0, null], 'traffic-fpga': [75, 60, 135.43], 'blinky-fpga': [79, 96, 169],
    'pong-fpga': [243, 266, 114.23], 'stopwatch-fpga': [162, 208, 159.36], 'clock-fpga': [147, 164, 138.26], 'vga-fpga': [118, 58, 134.07],
    'isqrt-fpga': [67, 87, 188.82], 'uart-fpga': [105, 142, 144.7], 'micro80-fpga': [150, 187, 96.39], 'lock-fpga': [105, 161, 139.2], 'selftest-fpga': [86, 63, 169.55] },
};

xc7ExampleTests(TARGETS, { parts: PARTS, quality: QUALITY, expected: { 'arty-a7-35': SLOW_100, 'arty-a7-100': SLOW_100 } });
