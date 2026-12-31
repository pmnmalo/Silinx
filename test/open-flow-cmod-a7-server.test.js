// The local server runs the 7-series' back end on the Cmod A7-35T (#6636): every example (gates … lock) on its XC7A35T in its
// CPG236 (the Basys 3's part and bit database), from HDL to its .bit as on the Basys 3 (test/open-flow-xc7-server.test.js,
// test/xc7-examples-lib.mjs); a file of its own for its time. The examples' display, LEDs, switches and buttons past its own
// two LEDs and two buttons are on its DIP pins (#3709); its clock the 12 MHz oscillator, met with no warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { XC7_TARGETS, targetName } from './examples-lib.mjs';
import { xc7ExampleTests } from './xc7-examples-lib.mjs';

const TARGETS = XC7_TARGETS.filter(t => t.board === 'cmod-a7');
// its part: its slices and their registers, its pins (the CPG236's 106), its .bit's name and ID code, its frames (the
// Basys 3's), its clock (MHz)
const PARTS = { 'cmod-a7-35': { part: 'xc7a35tcpg236-1', slices: 5200, regs: 41600, iobs: 106, bitPart: '7a35tcpg236', idcode: 0x362d093, frames: [5408, 4974], mhz: 12 } };

test('#6636 the Cmod A7\'s target: its -35T alone (its -15T\'s XC7A15T AMD Vivado\'s)', () => {
  assert.deepEqual(TARGETS.map(targetName), ['cmod-a7-35']);
});

// each example's LUTs, registers and frequency (MHz, nextpnr's estimate, router2, seed 1), measured with
// @silinx/nextpnr-himbaechel-xc7 0.5.0 (#6636), held as the Basys 3's are (#3147); its counters sized from its 12 MHz clock
// (#3710): fewer registers than the Basys 3's
// (micro80's measured again after its DAA's correction, #10524, and with the paths of its ROM's upper half, #12094)
const QUALITY = {
  'cmod-a7-35': { 'gates-fpga': [1, 0, null], 'traffic-fpga': [70, 54, 131.77], 'blinky-fpga': [76, 90, 140.86],
    'pong-fpga': [219, 236, 124.44], 'stopwatch-fpga': [162, 190, 150.58], 'clock-fpga': [133, 146, 139.74], 'vga-fpga': [115, 56, 140.75],
    'isqrt-fpga': [64, 84, 224.72], 'uart-fpga': [95, 130, 184.23], 'micro80-fpga': [151, 181, 99.49], 'lock-fpga': [101, 149, 143.7], 'selftest-fpga': [79, 57, 145.88] },
};

xc7ExampleTests(TARGETS, { parts: PARTS, quality: QUALITY });
