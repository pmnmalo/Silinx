// Verilog conformance: SystemVerilog's clocking blocks (#8836 part 2, #8664 phase 6; IEEE 1800-2017 14): a clocking
// block in a module or a program, its inputs sampled just before its event (#1step), its outputs driven at its event plus
// their skew (cb.x <= v), @(cb), ##n of the default clocking block (##0 too), inout signals; their errors. The reference:
// the cycles and values counted by hand from the stimulus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (clocking blocks are loaded with the interfaces and the classes, as the app's compiles await them)

// a test bench's printed lines, its other log entries after them; Check Syntax's diagnostics (none expected) checked
function run(text, top = 'tb') {
  const r = sim({ 't.sv': text }, top, { allowErrors: true });
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.sim.log.map(e => (e.kind === 'print' ? e.text : `${e.kind}: ${e.text}`));
}
const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);

const DUT = `module dut (input logic clk, input logic [7:0] d, input logic v, output logic [7:0] q, output logic seen);
  always_ff @(posedge clk) begin q <= d + 1; seen <= v; end
endmodule
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  logic [7:0] d, q;
  logic v, seen;
  int n = 0;
  always @(posedge clk) n = n + 1;
  dut u (.*);
  default clocking cb @(posedge clk);
    default output #1;
    input q, seen, n;
    output d, v;
  endclocking
  initial begin
    @(cb); cb.d <= 8'd10; cb.v <= 1;
    ##1 cb.d <= 8'd20; cb.v <= 0;
    $display("%0t d=%0d", $time, d);
    ##1 $display("%0t q=%0d seen=%0d n=%0d", $time, cb.q, cb.seen, cb.n);
    #1 $display("%0t n=%0d", $time, n);
    ##2 $display("%0t q=%0d seen=%0d", $time, cb.q, cb.seen);
    $finish;
  end
endmodule
`;
test('a clocking block drives a design\'s inputs at its event plus their skew, and samples its outputs just before it', () => {
  // (edges at 5, 15, 25, 35, 45 ns. At 5: d = 10, v = 1 driven at 6 (#1); at 15 the design takes them (q 11, seen 1) and
  // the test bench drives 20 and 0 at 16, d still 10. At 25: q and seen sampled before the edge, 11 and 1, and n
  // (blocking, at each edge) 2, before this edge's count; 3 a step later. At 45: 21 and 0)
  assert.deepEqual(run(DUT), ['15 d=10', '25 q=11 seen=1 n=2', '26 n=3', '45 q=21 seen=0', 'note: simulation finished ($finish) at 45 ns']);
});

test('##0, ##(n) of an expression, @(cb), an inout signal driven at the event (#0) and sampled before it; a program\'s clocking block', () => {
  const text = `module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  logic [3:0] r = 0;
  default clocking cb @(posedge clk);
    inout r;
  endclocking
  initial begin
    ##0 $display("%0t", $time);
    ##0 $display("%0t", $time);
    cb.r <= 4'd3;
    #1 $display("%0t r=%0d cb.r=%0d", $time, r, cb.r);
    ##(1+1) $display("%0t cb.r=%0d", $time, cb.r);
    @(cb) $display("%0t", $time);
    $finish;
  end
endmodule
`;
  // (##0 away from an event waits for one, 5 ns; at one, none. r driven 3 at 5 ns (#0: that time step's end), cb.r its
  // sample at 5, 0, until the edge at 15; ##2 from 6 ns: 25; @(cb): 35)
  assert.deepEqual(run(text), ['5', '5', '6 r=3 cb.r=0', '25 cb.r=3', '35', 'note: simulation finished ($finish) at 35 ns']);
  const prog = `program p (input logic clk);
  default clocking cb @(negedge clk);
  endclocking
  initial ##3 $display("%0t", $time);
endprogram
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  p t (.clk(clk));
endmodule
`;
  // (falling edges at 10, 20, 30 ns)
  assert.deepEqual(run(prog).slice(0, 1), ['30']);
});

test('clocking blocks\' errors', () => {
  const H = 'module tb;\n  logic clk = 0, a, b;\n  logic [3:0] w;\n';
  const CB = '  clocking cb @(posedge clk);\n    input a;\n    output b, w;\n  endclocking\n';
  assert.deepEqual(errs(H + '  initial ##1 a = 1;\nendmodule\n'), ['error 4: ##n waits on the default clocking block: declare one (default clocking cb @(posedge clk); … endclocking)']);
  assert.deepEqual(errs(H + CB + '  initial cb.a <= 1;\nendmodule\n'), ["error 8: 'a' is an input of clocking block cb: it is read, not driven"]);
  assert.deepEqual(errs(H + CB + '  initial cb.b = 1;\nendmodule\n'), ["error 8: clocking block cb's output 'b' is driven with <= (a synchronous drive), not ="]);
  assert.deepEqual(errs(H + CB + '  initial cb.w[0] <= 1;\nendmodule\n'), ["error 8: clocking block cb's output 'w' is driven whole, not a part of it"]);
  assert.deepEqual(errs(H + CB + '  initial cb.b <= #2 1;\nendmodule\n'), ["error 8: clocking block cb's output 'b': its drive's delay is its skew, or ##n before it"]);
  assert.deepEqual(errs(H + CB + '  initial $display(cb.zz);\nendmodule\n'), ["error 8: 'zz' is not a signal of clocking block cb"]);
  assert.deepEqual(errs(H + CB + '  initial @(posedge cb);\nendmodule\n'), ['error 8: @(posedge cb): a clocking block is waited on as @(cb)']);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    input nope;\n  endclocking\nendmodule\n'), ["error 5: 'nope' is not declared"]);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    input #2 a;\n  endclocking\nendmodule\n'), ['error 5: an input skew other than #1step is not supported yet: an input is sampled just before the clocking event']);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    output #1step b;\n  endclocking\nendmodule\n'), ['error 5: #1step is an input skew: an output is driven #0 or later']);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    input posedge a;\n  endclocking\nendmodule\n'), ['error 5: a clocking block\'s edge skew (posedge) is not supported yet: give a delay (#2) or none']);
  assert.deepEqual(errs(H + '  default clocking nope;\nendmodule\n'), ["error 4: default clocking nope: 'nope' is not a clocking block"]);
  assert.deepEqual(errs(H + '  global clocking gc @(posedge clk); endclocking\nendmodule\n'), ['error 4: a global clocking block is not supported yet: declare a clocking block (clocking cb @(posedge clk); … endclocking)']);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    input a, a;\n  endclocking\nendmodule\n'), ["error 5: clocking block cb: 'a' is declared twice"]);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    input x = a;\n  endclocking\nendmodule\n'), ["error 5: clocking block signal 'x' = expression is not supported yet: name a signal of the module"]);
  assert.deepEqual(errs(H + '  clocking cb @(posedge clk);\n    wire q;\n  endclocking\nendmodule\n'), ["error 5: 'wire' in a clocking block: it holds its signals (input, output, inout) and their default skews"]);
});

test('a clocking block\'s output read, or the block itself: an error when it runs', () => {
  const tb = stmt => `module tb;\n  logic clk = 0, b;\n  clocking cb @(posedge clk);\n    output b;\n  endclocking\n  initial ${stmt};\nendmodule\n`;
  const out = stmt => sim({ 't.sv': tb(stmt) }, 'tb', { allowErrors: true }).sim.log.filter(e => e.kind === 'error').map(e => e.text);
  assert.deepEqual(out('$display(cb.b)'), ["clocking block cb's output 'b' is driven, not read (in tb/initial_6)"]);
  assert.deepEqual(out('$display(cb)'), ['clocking block cb is waited on (@(cb)), not read (in tb/initial_6)']);
});

test('synthesis refuses a clocking block; Check Syntax warns of one, and of ##n, in a .v file', () => {
  const text = 'module q(input clk, input a, output reg y);\n  clocking cb @(posedge clk);\n    input a;\n  endclocking\n  always @(posedge clk) y <= cb.a;\nendmodule\n';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /SystemVerilog's clocking block cb cannot be synthesized: it belongs to a test bench/);
  const tb = 'module tb;\n  reg clk = 0, a;\n  default clocking cb @(posedge clk);\n    input a;\n  endclocking\n  initial ##2 $display(cb.a);\nendmodule\n';
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.line}: ${d.message}`),
    ["3: SystemVerilog construct 'clocking' in a Verilog file: rename it .sv", "6: SystemVerilog construct '##' in a Verilog file: rename it .sv"]);
});
