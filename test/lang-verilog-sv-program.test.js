// Verilog conformance: SystemVerilog's program blocks (#8814, #8664 phase 3; IEEE 1800-2017 24): a program with ports
// instantiated in a module or a top of its own; its initial procedures in the reactive region, after the design's time
// step has settled (so a program reads a flip-flop's new value, not the race of a module's initial block, 24.3); the
// simulation's end when all its initial procedures have ended (24.7); its rules: no always procedure, no module
// instance; synthesis refuses it. The reference: the values and times the standard gives, computed by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';

// a SystemVerilog design's printed lines and its notes, its warnings (none expected) checked
function run(text, top = 'top') {
  const r = sim({ 't.sv': text }, top);
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }, top).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return { out: r.out, notes: r.sim.log.filter(e => e.kind === 'note').map(e => e.text) };
}

const COUNTER = `module top;
  logic clk = 0, rst;
  logic [3:0] q;
  always #5 clk = ~clk;
  always_ff @(posedge clk) q <= rst ? 4'd0 : q + 1;
  test t (.clk(clk), .rst(rst), .q(q));
endmodule
`;

test('a program instantiated in a module: it reads the counter after its edge (the reactive region); the run ends with its initial procedures', () => {
  const r = run(`${COUNTER}program test (input logic clk, output logic rst, input logic [3:0] q);
  initial begin
    rst = 1;
    repeat (2) @(posedge clk);
    rst = 0;
    repeat (5) @(posedge clk);
    $display("q %0d at %0t", q, $time);
  end
  initial #12 $display("second at %0t", $time);
endprogram
`);
  // (rst falls after the edge at 15, in its reactive region: the edges at 25…65 count 1…5, each read after its update)
  assert.deepEqual(r.out, ['second at 12', 'q 5 at 65']);
  assert.deepEqual(r.notes, ['simulation finished (its program blocks ended) at 65 ns']);
});

test('the same bench as a module: its initial block races the flip-flop, and the run goes on to its end', () => {
  const r = sim({ 't.sv': COUNTER.replace('test t', 'testm t') + `module testm (input logic clk, output logic rst, input logic [3:0] q);
  initial begin
    rst = 1;
    repeat (2) @(posedge clk);
    rst = 0;
    repeat (5) @(posedge clk);
    $display("q %0d at %0t", q, $time);
  end
endmodule
` }, 'top', { until: 100000 });
  assert.deepEqual(r.out, ['q 4 at 65']);   // (the active region: before the edge's nonblocking update)
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'note').map(e => e.text), []);
});

test('a program as a top of its own, with tasks and fork; $finish in it ends the run as before', () => {
  const r = run(`program p;
  int n = 0;
  task automatic step(int k); #k n += k; endtask
  initial begin
    fork step(2); step(3); join
    $display("n %0d at %0t", n, $time);
  end
endprogram
`, 'p');
  assert.deepEqual(r.out, ['n 5 at 3']);
  assert.deepEqual(r.notes, ['simulation finished (its program blocks ended) at 3 ns']);
  const f = run('program p; initial begin #4 $finish; end initial #9 $display("late"); endprogram\n', 'p');
  assert.deepEqual(f.out, []);
  assert.deepEqual(f.notes, ['simulation finished ($finish) at 4 ns']);
});

test('a program waits for the module it tests; a module\'s initial block alone does not end the run', () => {
  const r = run(`module top;
  logic done = 0;
  initial #7 done = 1;
  initial #50 $display("module at %0t", $time);
  p t (.done(done));
endmodule
program p (input logic done);
  initial begin wait (done); $display("done at %0t", $time); end
endprogram
`);
  assert.deepEqual(r.out, ['done at 7']);
  assert.deepEqual(r.notes, ['simulation finished (its program blocks ended) at 7 ns']);
});

test('the errors: an always procedure, a module instance, no endprogram', () => {
  const errs = text => diags({ 't.sv': text }, 'p').map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errs('program p;\n  logic c = 0;\n  always #1 c = ~c;\nendprogram\n'), ['error 3: a program block has no always: its processes are initial ones']);
  assert.deepEqual(errs('program p (input clk);\n  logic q;\n  always_ff @(posedge clk) q <= 1;\nendprogram\n'), ['error 3: a program block has no always_ff: its processes are initial ones']);
  assert.deepEqual(errs('module m; endmodule\nprogram p;\n  m u ();\nendprogram\n'),
    ["error 3: a program block instantiates no module: 'm' is instantiated in a module, the program given its signals as ports"]);
  assert.deepEqual(errs('program p;\n  initial $display("x");\n'), ["error 3: expected 'endprogram'"]);
  // (an end label, a continuous assignment: read)
  assert.deepEqual(errs('program p (output logic y);\n  assign y = 1;\n  initial $display("x");\nendprogram : p\n'), []);
});

test('synthesis refuses a program; Check Syntax reads it, and warns of one in a .v file', () => {
  const text = 'program p (input logic a, output logic y);\n  initial y = a;\nendprogram\n';
  const { design } = frontEnd([{ path: 'p.sv', lang: 'verilog', text }], 'p');
  assert.throws(() => toVerilog(design), /SystemVerilog's program 'p' cannot be synthesized: it belongs to a test bench/);
  assert.deepEqual(hdlCheck({ path: 'p.sv', sources: [{ path: 'p.sv', text }] }).diags, []);
  const vtext = text.replace(/logic /g, 'reg ').replace('input reg', 'input');
  assert.deepEqual(hdlCheck({ path: 'p.v', sources: [{ path: 'p.v', text: vtext }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct 'program' in a Verilog file: rename it .sv"]);
});

test('a program with an interface port, its modport: the bench drives the design through the interface', async () => {
  const { simulate } = await import('../core/compile.js');
  const text = `interface bus_if (input logic clk);
  logic [7:0] d; logic v;
  modport tb (output d, output v, input clk);
endinterface
module dut (bus_if b);
  logic [7:0] sum = 0;
  always_ff @(posedge b.clk) if (b.v) sum <= sum + b.d;
endmodule
program test (bus_if.tb b);
  initial begin
    b.v = 1;
    for (int i = 1; i <= 3; i++) begin b.d = i; @(posedge b.clk); end
    b.v = 0;
    @(posedge b.clk);
    $display("sum %0d at %0t", top.u.sum, $time);
  end
endprogram
module top;
  logic clk = 0;
  always #5 clk = ~clk;
  bus_if bus (.clk(clk));
  dut u (.b(bus));
  test t (.b(bus));
endmodule
`;
  const r = simulate([{ path: 't.sv', lang: 'verilog', text }], 'top', { until: 1000000 });
  assert.deepEqual(r.errors.map(e => `${e.line}: ${e.message}`), []);
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'print').map(e => e.text), ['sum 6 at 35']);
});
