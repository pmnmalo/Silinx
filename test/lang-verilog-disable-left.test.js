// SystemVerilog's disable and the threads that join_any and join_none leave running (#11168, IEEE 1800-2017 9.6.2, 9.6.3): a
// disable of the block, fork or task that started them ends them, their run over or not; `disable fork`, those a thread that has
// ended left. And a label on a statement that is no block, `M: for (…)`, a name for disable. The results are Icarus Verilog 13.0's and
// Verilator 5.054's (the order at one time apart), but where a test says otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const run = (items) => outW(`module tb; event e; int n = 0;\n${items}\nendmodule`);

test('#11168 from inside, the fork itself, the block still running, the block ended', () => {
  assert.deepEqual(run(`initial begin : a fork #1 $display("a1"); #3 $display("a2"); join_any disable a; end
  initial begin fork : b #1 $display("b1"); #3 $display("b2"); join_any disable b; end
  initial begin : c fork #1 $display("c1"); #3 $display("c2"); join_none #2; end
  initial begin : d fork #1 $display("d1"); #3 $display("d2"); join_any end
  initial begin #2 disable d; disable c; end`), ['a1', 'b1', 'c1', 'd1']);
});

test('#11168 a task that has ended; every earlier run of the block; what the threads themselves started; a thread of the fork that ends it', () => {
  assert.deepEqual(run('task tk; fork #3 $display("no"); join_none endtask\n initial begin tk; #1 disable tk; end'), []);
  assert.deepEqual(run('initial repeat (3) begin : q fork #4 $display("k%0t", $time); join_none #1; n = n + 1; if (n == 2) disable q; #1; end'), ['k7']);
  assert.deepEqual(run('initial begin : c fork begin fork #3 $display("no"); join_none end join_none #2; end\n initial #2 disable c;'), []);
  assert.deepEqual(run('initial begin fork : f #5 $display("no"); #1; begin #2 disable f; $display("no"); end join_any $display("on %0t", $time); #9; end'), ['on 1']);
});

test('#11168 what it leaves: threads started after the block, another block\'s, another thread\'s run; a wait fork goes on', () => {
  assert.deepEqual(run('initial begin begin : d fork #5 $display("no"); join_none end #1 fork #6 $display("keep"); join_none #1 disable d; end'), ['keep']);
  assert.deepEqual(run('initial begin : o begin : i fork #5 $display("no"); join_none end #1; fork #7 $display("keep"); join_none end\n initial #2 disable o.i;'), ['keep']);
  assert.deepEqual(run('initial begin fork : b #9 $display("no"); join_none fork #4 $display("keep"); join_none wait fork; $display("on %0t", $time); end\n initial #2 disable b;'), ['keep', 'on 4']);
  // (Verilator's: Icarus takes no automatic variable in a fork; each thread its own run of w)
  assert.deepEqual(run('initial for (int i = 0; i < 3; i++) fork automatic int k = i; begin : w #(k + 1) $display("w%0d", k); if (k == 0) disable w; #5 $display("x%0d", k); end join_none'), ['w0', 'w1', 'w2', 'x1', 'x2']);
});

test('#11168 the threads around and inside: the outer block\'s disable, and disable fork, end them all (Verilator\'s; Icarus leaves the inner ones)', () => {
  assert.deepEqual(run('initial begin : o begin : i fork #5 $display("no"); join_none end #1; fork #7 $display("no"); join_none end\n initial #2 disable o;'), []);
  assert.deepEqual(run('initial begin fork begin fork #3 $display("no"); begin fork #4 $display("no"); join_none end join_none end join_none #1 disable fork; #9 $display("end"); end'), ['end']);
  // (a wait fork waits for its own threads alone)
  assert.deepEqual(run('initial begin fork begin fork #3 $display("s"); join_none end join wait fork; $display("on %0t", $time); end'), ['on 0', 's']);
});

test('#11168 a label on an if, a case and a loop: disable ends the statement, from inside or from another process (Verilator\'s: Icarus refuses the label)', () => {
  assert.deepEqual(run('initial begin L: if (1) begin $display("in"); disable L; $display("no"); end $display("after"); end'), ['in', 'after']);
  assert.deepEqual(run('initial begin M: case (1) 1: begin $display("in"); disable M; $display("no"); end endcase $display("after"); end'), ['in', 'after']);
  assert.deepEqual(run('initial begin M: for (int i = 0; i < 4; i++) begin $display("i%0d", i); if (i == 1) disable M; end $display("after"); end'), ['i0', 'i1', 'after']);
  assert.deepEqual(run('initial begin M: while (1) begin n++; if (n == 3) disable M; end $display("n%0d", n); end'), ['n3']);
  assert.deepEqual(run('initial begin M: repeat (5) #2 $display("r"); $display("after %0t", $time); end\n initial #5 disable M;'), ['r', 'r', 'after 5']);
});
