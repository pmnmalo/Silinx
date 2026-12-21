// The examples in SystemVerilog (#8034, phase 5; the maintainer's D7: no example of its own, every example opens with
// SystemVerilog as its Preferred Language, as with any of the other three, and its tests run in it too). Each example made
// in SystemVerilog as New Project and new_project_from_example make it (core/example-language.js): the console's lines, its
// drawings' HDL a .sv each (core/sv-writer.js), its HDL written by hand the example's; its sources read with no error, no
// warning and no design-check message; its self-checking testbench passes in Silinx's simulator, no warning; built by the
// Silinx toolchain on the Basys2-250, the Verilog build's bitstream byte for byte and its warnings. The other boards:
// examples-sv-s3e-s6, -lattice, -gowin, -xc7, -cyclone5 (test/examples-sv-lib.mjs). The examples gates to vga here, isqrt to
// selftest in examples-sv-2.test.js (test/examples-sv-basys2-lib.mjs; #9257: each file within a test file's 15 minutes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from './examples-lib.mjs';
import { DRAWN_EXAMPLES, bitBytes } from './examples-sv-lib.mjs';
import { DRAWN, svExampleTests } from './examples-sv-basys2-lib.mjs';

test('the examples whose drawings make HDL: DRAWN_EXAMPLES, the others\' HDL all written by hand', () => {
  assert.deepEqual(Object.keys(DRAWN), DRAWN_EXAMPLES);
  assert.ok(DRAWN_EXAMPLES.every(n => EXAMPLES.includes(n)));
});

test('bitBytes: a Xilinx .bit\'s bytes but its header\'s date and time; any other bitstream as it is', () => {
  const field = (key, text) => Buffer.concat([Buffer.from([key.charCodeAt(0), 0, text.length + 1]), Buffer.from(`${text}\0`, 'latin1')]);
  const bit = (date, time, data) => Buffer.concat([Buffer.from([0x00, 0x09, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x00, 0x00, 0x01]),
    field('a', 'gates;UserID=0XFFFFFFFF'), field('b', '7a35tcpg236'), field('c', date), field('d', time), Buffer.from([0x65, 0, 0, 0, data.length]), Buffer.from(data)]);
  const a = bit('2026/12/10', '23:48:18', [0xaa, 0x99, 0x55, 0x66]);
  assert.ok(bitBytes(a).equals(bitBytes(bit('2027/01/01', '00:00:00', [0xaa, 0x99, 0x55, 0x66]))));
  assert.ok(!bitBytes(a).equals(bitBytes(bit('2026/12/10', '23:48:18', [0xaa, 0x99, 0x55, 0x67]))));
  assert.equal(bitBytes(a).length, a.length - 14 - 12);   // (c and d gone: a key, a 2-byte length, 11 and 9 bytes)
  const bin = Buffer.from([0x7e, 0xaa, 0x99, 0x7e]);
  assert.equal(bitBytes(bin), bin);
});

svExampleTests(['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga']);
