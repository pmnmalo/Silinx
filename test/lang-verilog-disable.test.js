// Verilog's disable of a block, a fork or a task that another process, or another branch of a fork, runs (#11134, IEEE
// 1800-2017 9.6.2): its run ends, whatever it waits for, and its process goes on after it. The results are Icarus Verilog 13.0's
// (the order of the processes at one time apart; a name that is not found is an error there).
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';

const mod = (items, warnings) => outW(`module sub;
  initial begin : sb #50 $display("sub block"); end
  task st; #50 $display("sub task"); endtask
  initial begin st; $display("st over %0t", $time); end
endmodule
module tb; event ev; integer n = 0; ${items} endmodule`, warnings);
const over = '$display("over %0t", $time);';

test('#11134 a block and a task of another process end, and what follows them runs', () => {
  assert.deepEqual(mod(`task tk; begin #20 $display("task"); end endtask
  initial begin begin : nb #20 $display("block"); end $display("after the block %0t", $time); end
  initial begin tk; $display("after the task %0t", $time); end
  initial #7 begin disable nb; disable tk; $display("disabled"); end`), ['disabled', 'after the block 7', 'after the task 7']);
});

test('#11134 whatever the block waits for: an event, a condition never true, a fork, a loop, a #0', () => {
  for (const [what, body] of Object.entries({ event: '@(ev) $display("no");', wait: 'wait (0);', fork: 'fork #30 $display("no"); @(ev) $display("no"); join',
    nested: 'fork begin fork #40 $display("no"); join end #41 $display("no"); join', loop: 'forever #3 n = n + 1;', 'wait fork': 'fork #30 $display("no"); join_none wait fork;',
    inner: 'begin : in #30 $display("no"); end $display("no");' })) {
    assert.deepEqual(mod(`initial begin begin : b ${body} end ${over} end initial #12 disable b;`), ['over 12'], what);
  }
  assert.deepEqual(mod(`initial begin begin : b #5; #0; $display("no"); end ${over} end initial #5 disable b;`), ['over 5']);
});

test('#11134 beside it in a fork: the join is passed; a named fork; a join_none\'s threads of the block; the block around the fork', () => {
  assert.deepEqual(mod(`initial begin fork begin : fb #9 $display("no"); end #4 disable fb; join ${over} end`), ['over 4']);
  assert.deepEqual(mod(`initial begin fork : ff #30 $display("no"); @(ev) $display("no"); join ${over} end initial #12 disable ff;`), ['over 12']);
  assert.deepEqual(mod(`initial begin fork #30 $display("kept"); join_none begin : b fork #20 $display("no"); join_none #15; end ${over} end initial #12 disable b;`), ['over 12', 'kept']);
  assert.deepEqual(mod(`initial begin begin : w fork begin #10 $display("one"); disable w; end #20 $display("no"); join $display("no"); end ${over} end`), ['one', 'over 10']);
});

test('#11134 every run of a task ends, its own too; a block run again after it can be ended again; one that has ended is left alone', () => {
  assert.deepEqual(mod(`task automatic two(input integer k); begin #(10 * k) $display("no %0d", k); end endtask
  initial begin fork two(3); two(4); #15 disable two; join ${over} end`), ['over 15']);
  assert.deepEqual(mod(`task automatic self(input integer k); begin #(10 * k); if (k == 1) disable self; $display("no"); end endtask
  initial begin fork self(1); self(2); join ${over} end`), ['over 10']);
  assert.deepEqual(mod(`always begin : a #5 n = n + 1; end initial #21 $finish; initial begin #8 disable a; #7 disable a; end always @(n) if (n) $display("%0d %0t", n, $time);`),
    ['1 5', '2 13', '3 20']);
  assert.deepEqual(mod(`initial begin begin : b #5; end #10 ${over} end initial #9 disable b;`), ['over 15']);
});

test('#11134 by a hierarchical name, and in a generate; a name that is not found is an error (#11218)', () => {
  assert.deepEqual(mod('sub u(); initial #14 begin disable u.sb; disable u.st; end'), ['st over 14']);
  assert.deepEqual(mod(`genvar g; generate for (g = 0; g < 2; g = g + 1) begin : G initial begin begin : b #(20 + g) $display("b%0d", g); end ${over} end initial if (g == 0) #6 disable b; end endgenerate`),
    ['over 6', 'b1', 'over 21']);
  for (const name of ['none', 'u.none', 'tb.none']) {
    assert.deepEqual(diags(`module sub; initial begin : sb #1; end endmodule\nmodule tb; sub u();\ninitial disable ${name};\nendmodule`).map(d => `${d.severity} ${d.line}: ${d.message}`),
      [`error 3: disable: no block or task named '${name}' is found`]);
  }
});

test('#11218 a label on a loop, an if, a case or a repeat is a name for disable: the values are Verilator\'s', () => {
  assert.deepEqual(outW(`module tb; integer v, i; initial begin v = 0;
  L: for (i = 0; i < 5; i = i + 1) begin v = v + 1; if (i == 2) disable L; end
  $display("v %0d i %0d", v, i);
  M: if (1) begin v = 1; disable M; v = 2; end $display("v %0d", v);
  N: repeat (4) begin v = v + 1; if (v == 3) disable N; end $display("v %0d", v);
  P: case (v) 3: begin v = 9; disable P; v = 8; end endcase $display("v %0d", v);
  end endmodule`), ['v 3 i 2', 'v 1', 'v 3', 'v 9']);
});
