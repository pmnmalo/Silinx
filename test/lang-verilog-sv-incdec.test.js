// Verilog conformance: SystemVerilog's increment and decrement operators inside an expression (#8809; IEEE 1800-2017
// 11.4.2): n++ and n-- give the operand's value before it changes, ++n and --n after; the operand is assigned at once (a
// blocking assignment), as the statement n++; does, wrapping at its width and x staying x. ++n; and --n; are statements
// too. Where the standard leaves the order open (n++ + n++, n + n++), the operands are evaluated from left to right and
// each operator assigns when it is evaluated. Synthesis refuses them inside an expression, naming them, as XST refuses an
// assignment in an expression; the statement form is synthesized. The reference: the values the standard gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';

// a SystemVerilog test bench's printed lines, its warnings and diagnostics (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('n++, ++n, n--, --n: the value before or after, the operand assigned at once', () => {
  assert.deepEqual(run(`module tb;
  int n, a;
  initial begin
    n = 1;
    a = n++; $display("post %0d %0d", a, n);
    a = ++n; $display("pre %0d %0d", a, n);
    a = n--; $display("postd %0d %0d", a, n);
    a = --n; $display("pred %0d %0d", a, n);
    $display("arg %0d %0d", n++, n);
  end
endmodule
`), ['post 1 2', 'pre 3 3', 'postd 3 2', 'pred 1 1', 'arg 1 2']);
});

test('an index q[i++], a loop\'s condition, a block\'s variable, a width\'s wrap, x', () => {
  assert.deepEqual(run(`module tb;
  int q[4];
  int i, a, b;
  logic [3:0] l;
  initial begin
    i = 0;
    q[i++] = 7; q[i++] = 8; $display("q %0d %0d %0d", q[0], q[1], i);
    a = 0; while (a++ < 3) ; $display("while %0d", a);
    begin int k; k = 4; b = --k + 10; $display("local %0d %0d", b, k); end
    l = 4'hf; b = l++; $display("wrap %0d %0d", b, l);
    l = 4'bx; $display("x %b %b", l--, l);
  end
endmodule
`), ['q 7 8 2', 'while 4', 'local 13 3', 'wrap 15 0', 'x xxxx xxxx']);
});

test('the order the standard leaves open: left to right, each operator assigning when it is evaluated', () => {
  assert.deepEqual(run(`module tb;
  int n, a;
  initial begin
    n = 1; a = n++ + n++; $display("%0d %0d", a, n);
    n = 1; a = n + n++; $display("%0d %0d", a, n);
    n = 1; a = n++ + n; $display("%0d %0d", a, n);
    n = 1; n = n++; $display("%0d", n);
  end
endmodule
`), ['3 3', '2 2', '3 2', '1']);
});

test('++n; and --n; as statements (they stopped Check Syntax), with n++; and n--;', () => {
  assert.deepEqual(run(`module tb;
  int i = 5;
  initial begin i++; ++i; ++i; i--; --i; $display("%0d", i); end
endmodule
`), ['6']);
});

test('Check Syntax: no message in a .sv file; in a .v file, the SystemVerilog construct named', () => {
  const tb = 'module tb; integer n, a; initial begin n = 1; a = n++; ++n; $display("%0d", a); end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct '++' in a Verilog file: rename it .sv"]);
});

test('synthesis: n++ inside an expression refused by name; the statement n++; synthesized with no warnings', () => {
  const synth = body => {
    const fe = frontEnd([{ path: 't.sv', text: `module top(input logic clk, output logic [7:0] y);
  logic [7:0] m = 0;
  ${body}
endmodule
` }], 'top');
    assert.ok(fe.design, fe.reason);
    try { return toVerilog(fe.design).warnings; } catch (e) { return e.message; }
  };
  assert.equal(synth('always_ff @(posedge clk) y <= m++;'),
    "SystemVerilog's m++ inside an expression cannot be synthesized: write m++; as a statement of its own");
  assert.equal(synth('always_ff @(posedge clk) y <= --m;'),
    "SystemVerilog's --m inside an expression cannot be synthesized: write m--; as a statement of its own");
  assert.deepEqual(synth('always_ff @(posedge clk) begin m++; y <= m; end'), []);
});

// #8665 (Accellera's UVM): ++i and --i as a for loop's step, a procedural one and a generate one, as i++ and i-- are
test('++i and --i as a loop\'s step', () => {
  assert.deepEqual(run(`module tb;
  int pos;
  genvar g;
  for (g = 0; g < 2; ++g) begin : gen initial $display("g %0d", g); end
  initial begin
    #1 for (pos = 2; pos > 0; --pos) $display("p %0d", pos);
    for (int i = 0; i < 2; ++i) $display("i %0d", i);
  end
endmodule
`), ['g 0', 'g 1', 'p 2', 'p 1', 'i 0', 'i 1']);
});
