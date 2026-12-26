// Verilog's #(rise, fall, turn-off) of a gate and a continuous assignment: the delay by the change (#11153, IEEE 1800-2017 28.16,
// and 10.3.3 for a vector). One bit's times are Icarus Verilog 13.0's; a vector's are Verilator's (Icarus takes its slowest bit's).
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const times = (decls, stim, name) => outW(`\`timescale 1ns/1ns
module tb; ${decls}
  initial begin ${stim} end
  always @(${name}) if ($time > 0) $display("%0t %b", $time, ${name});
endmodule`);

test('#11153 one bit: to 1, to 0, to x and to z, with two and with three delays, either the longer', () => {
  const stim = "#20 s = 1; #20 s = 1'bx; #20 s = 0; #20 s = 1'bz; #20 s = 1; #20 s = 1'bz; #20 s = 1'bx;";
  assert.deepEqual(times('reg s = 0; wire y; assign #(7,3,5) y = s;', stim, 'y'), ['3 0', '27 1', '43 x', '63 0', '85 z', '107 1', '125 z', '143 x']);
  assert.deepEqual(times('reg s = 0; wire y; assign #(3,7) y = s;', stim, 'y'), ['7 0', '23 1', '43 x', '67 0', '83 z', '103 1', '123 z', '143 x']);
  assert.deepEqual(times('reg s = 0; wire y; assign #4 y = s;', stim, 'y'), ['4 0', '24 1', '44 x', '64 0', '84 z', '104 1', '124 z', '144 x']);
});

test('#11153 the gates: an and, a not with two outputs, a bufif1 turned off, and a pulse shorter than the delay', () => {
  assert.deepEqual(times("reg a = 0; wire y; and #(3,5) g(y, a, 1'b1);", '#20 a = 1; #20 a = 0; #20 a = 1; #2 a = 0;', 'y'), ['5 0', '23 1', '45 0']);
  assert.deepEqual(times('reg a = 0; wire p, q; not #(3,5) g(p, q, a);', '#20 a = 1; #20 a = 0;', 'q'), ['3 1', '25 0', '43 1']);
  assert.deepEqual(times('reg a = 1, e = 0; wire y; bufif1 #(2,4,7) g(y, a, e);', '#20 e = 1; #20 a = 0; #20 e = 0;', 'y'), ['7 z', '22 1', '44 0', '67 z']);
});

test('#11153 a vector: the fall to all 0, the turn-off to all z, the rise to any other', () => {
  const stim = "#20 a = 3; #20 a = 5; #20 a = 4; #20 a = 0; #20 a = 8; #20 a = 4'b1x00; #20 a = 4'bz; #20 a = 4'b00zz; #20 a = 0;";
  assert.deepEqual(times('reg [3:0] a = 0; wire [3:0] y; assign #(7,3,5) y = a;', stim, 'y'),
    ['3 0000', '27 0011', '47 0101', '67 0100', '83 0000', '107 1000', '127 1x00', '145 zzzz', '167 00zz', '183 0000']);
});
