// Verilog's #0: what follows it runs once every active event of the time is done, a fork's branches too, and before the
// nonblocking assignments (#11135, IEEE 1800-2017 4.4.2). The results are Icarus Verilog 13.0's and Verilator's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

test('#11135 a branch of a fork sees an event and an edge after a #0 at time 0, at any depth; a #0 comes before the nonblocking', () => {
  assert.deepEqual(outW(`module tb; event e; reg c = 0, n = 0;
  initial begin #0; ->e; c = 1; end
  initial begin fork @(e) $display("event"); @(posedge c) $display("edge"); fork @(e) $display("deep"); join join $display("join %0t", $time); end
  initial begin n <= 1; #0 $display("before %b", n); #1 $display("after %b", n); end
endmodule`).sort(), ['after 1', 'before 0', 'deep', 'edge', 'event', 'join 0']);
});

test('#11135 one #0 after another, in a branch and in an intra-assignment delay, and at a later time', () => {
  assert.deepEqual(outW(`module tb; event e; reg a = 0;
  initial begin #5; a = #0 1; ->e; end
  initial begin #5; fork begin #0 #0 $display("two"); end @(e) $display("event %b", a); join $display("%0t", $time); end
endmodule`), ['event 1', 'two', '5']);
});
