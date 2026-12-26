// Verilog's %t and $timeformat (IEEE 1800-2017 20.4.3, #11111): until $timeformat, a time in the smallest precision of the
// design's `timescales, no decimals, no suffix, 20 characters (%0t: no blanks); then as $timeformat says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const NS_PS = '`timescale 1ns/1ps\n';

test('#11111 %t of $time and $realtime until $timeformat, and after it', () => {
  assert.deepEqual(outW(`${NS_PS}module tb; initial begin
    #25 $display("[%0t] [%t]", $time, $time);
    #1.5 $display("[%0t] [%0t]", $time, $realtime);
    $timeformat(-9, 2, " ns", 12); $display("[%0t] [%t] [%5t] [%14t]", $realtime, $realtime, $realtime, $realtime);
    $timeformat(-6, 3, " us", 0); $display("[%0t] [%t]", $realtime, $realtime);
    $timeformat(-9, 0, " ns", 0); $display("[%0t] [%0t]", $realtime, 64'd3);
    $timeformat; $display("[%0t] [%t]", $realtime, $realtime);
    $display("%0d %0.1f", $time, $realtime);
  end endmodule`), [
    '[25000] [               25000]', '[27000] [26500]',
    '[26.50 ns] [    26.50 ns] [26.50 ns] [      26.50 ns]',
    '[0.027 us] [0.027 us]', '[27 ns] [3 ns]',
    '[26500] [               26500]', '27 26.5',
  ]);
});

test('#11111 the unit is the smallest precision of the design, another module\'s too; each module\'s times are in its own unit', () => {
  const src = {
    'tb.v': '`timescale 1us/1ns\nmodule tb; a u(); initial #2 $display("tb %0t", $time); endmodule',
    'a.v': '`timescale 1ns/100ps\nmodule a; initial #30 $display("a %0t", $time); endmodule',
  };
  assert.deepEqual(outW(src), ['a 300', 'tb 20000']);
});

test('#11111 a design with no `timescale: its unit, 1 ns, as before; an unknown time and a negative one', () => {
  assert.deepEqual(outW(`module tb; reg [7:0] r; integer i; initial begin i = -4; #7 $display("%0t %0t %0t", $time, r, i); $timeformat(-6, 4, "u", 0); $display("%0t", i); end endmodule`), ['7 x -4', '-0.0040u']);
});

test('#11111 $timeformat holds for the whole design, $monitor and $sformatf too', () => {
  assert.deepEqual(outW(`${NS_PS}module tb; reg a = 0; a u(); initial begin $timeformat(-9, 1, "ns", 8); $monitor("%t a=%b", $realtime, a); #2.5 a = 1; end endmodule
module a; string s; initial begin #4 s = $sformatf("<%0t>", $time); $display("%s", s); end endmodule`), ['   0.0ns a=0', '   2.5ns a=1', '<4.0ns>']);
});
