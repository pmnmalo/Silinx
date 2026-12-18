// Verilog conformance: an event control or a wait on a block's or a task's local variable (#8895; IEEE 1364-2005 9.7.2,
// IEEE 1800-2017 9.4.2): it wakes as on a module's variable, the variable changed by another branch of a fork in the
// same activation; a static (not automatic) task's variable and an automatic one's, a whole variable, a bit, an edge,
// an expression and a level wait. The reference: the times the standard gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';

// a test bench's printed lines, its warnings and diagnostics (none expected) checked
function run(file, text) {
  const r = sim({ [file]: text }, 'tb', { until: 1e6 });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ [file]: text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('@ on a block\'s local variable and on an automatic task\'s (the issue\'s, Verilog-2005)', () => {
  assert.deepEqual(run('t.v', `module tb;
  task automatic w; reg q; begin q = 0; fork @q; #2 q = 1; join $display("q %0t", $time); end endtask
  initial begin
    begin : b reg r; r = 0; fork @r; #1 r = 1; join $display("r %0t", $time); end
    w;
    begin reg u; u = 0; fork @(u); begin #1 u = 0; #2 u = 1; end join $display("u %0t", $time); end
  end
endmodule
`), ['r 1', 'q 3', 'u 6']);
});

test('a local variable\'s edge, bit, expression and level wait; a static task\'s variable; a module\'s and a local\'s', () => {
  assert.deepEqual(run('t.sv', `module tb;
  int m = 0;
  task w2(); reg [1:0] q; q = 0; fork @(posedge q[1]); begin #1 q = 1; #1 q = 2; end join $display("w2 %0t", $time); endtask
  initial begin : blk
    logic c;
    int k;
    c = 0; k = 0;
    fork begin @(posedge c); $display("c %0t", $time); end begin #1 c = 0; #1 c = 1; end join
    fork begin wait (k == 2); $display("k %0t", $time); end begin #1 k = 1; #1 k = 2; end join
    fork begin @(k or m); $display("km %0t", $time); end #1 m = 5; join
    fork begin @(k + 1); $display("k1 %0t", $time); end #1 k++; join
    w2();
    w2();
  end
endmodule
`), ['c 2', 'k 4', 'km 5', 'k1 6', 'w2 8', 'w2 10']);
});

test('the same variable waited on by two branches: both wake; a write of the same value wakes none', () => {
  assert.deepEqual(run('t.sv', `module tb;
  initial begin
    int v;
    v = 3;
    fork
      begin @v; $display("a %0t %0d", $time, v); end
      begin @v; $display("b %0t %0d", $time, v); end
      begin #1 v = 3; #1 v = 4; end
    join
  end
endmodule
`).sort(), ['a 2 4', 'b 2 4']);
});
