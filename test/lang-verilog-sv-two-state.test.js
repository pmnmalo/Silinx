// Verilog conformance: SystemVerilog's 2-state types (#8805, #8824; IEEE 1800-2017 6.3.2, 6.8 and its Table 6-7,
// 7.2.1): a variable of bit, byte, shortint, int, longint (and of a packed struct of 2-state members only) starts at
// 0, an array's, a queue's, a class's and a block's too, and an x or a z written to it becomes 0; the 4-state types
// (logic, reg, integer) start at x as before. Synthesis: a 2-state register starts at 0 (its flip-flops' INIT), as it
// is simulated. The reference: the standard's values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (classes are loaded with the interfaces' flattening, as the app's compiles await it)

// a SystemVerilog test bench's printed lines, its warnings and diagnostics (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('the 2-state types start at 0, an array\'s elements too (#8824\'s example); a counter never cleared counts (#8805\'s)', () => {
  assert.deepEqual(run(`module tb;
  int m;  bit b;  byte y;
  int n[4];
  shortint sh; longint lg; bit [7:0] bv; int unsigned iu; byte unsigned yu; bit signed [3:0] bs;
  int count;
  initial begin
    $display("%0d %0d %0d %0d", m, b, y, n[1]);
    $display("%0d %0d %b %0d %0d %0d", sh, lg, bv, iu, yu, bs);
    count++;
    n[2]++;
    $display("%0d %0d", count, n[2]);
  end
endmodule
`), ['0 0 0 0', '0 0 00000000 0 0 0', '1 1']);
});

test('the 4-state types start at x as before; a packed struct is 2-state when all its members are', () => {
  assert.deepEqual(run(`module tb;
  integer ig; logic lo; reg [3:0] r; logic [1:0] lv [2];
  typedef struct packed { bit [3:0] a; byte c; } s2_t;
  typedef struct packed { bit [3:0] a; logic [3:0] c; } s4_t;
  s2_t s2; s4_t s4;
  bit [1:0][3:0] pk;
  initial begin
    $display("%0d %b %b %b", ig, lo, r, lv[1]);
    $display("%b %b %b", s2, s4, pk);
  end
endmodule
`), ['x x xxxx xx', '000000000000 xxxxxxxx 00000000']);
});

test('an x or a z written to a 2-state variable is 0: whole, a part, an element, a queue\'s, a class\'s, a block\'s', () => {
  assert.deepEqual(run(`module tb;
  class C; int a; bit [3:0] b; logic [3:0] c; endclass
  int m; bit b; bit [7:0] bv; int n[2]; int q[$]; int d[]; logic [7:0] lv;
  initial begin
    C o;
    o = new;
    $display("%0d %b %b", o.a, o.b, o.c);
    m = 'x; b = 1'bz; bv = 8'b1x0z_1111; n[0] = 'z;
    $display("%0d %0d %b %0d", m, b, bv, n[0]);
    bv[3:0] = 4'bxx1x; $display("%b", bv);
    q.push_back(5); q.push_back('x); $display("%0d %0d", q[0], q[1]);
    d = new[3]; $display("%0d", d[2]);
    o.a = 'x; o.c = 4'b1x0z; $display("%0d %b", o.a, o.c);
    lv = 8'bxz; bv = lv; $display("%b", bv);
    begin int l; bit [3:0] l2; $display("%0d %b", l, l2); l2 = 4'bx1z0; $display("%b", l2); end
  end
endmodule
`), ['0 0000 xxxx', '0 0 10001111 0', '10000010', '5 0', '0', '0 1x0z', '00000000', '0 0000', '0100']);
});

test('a function\'s int result and an output argument start at 0; a declaration\'s x initializer is 0', () => {
  assert.deepEqual(run(`module tb;
  function int f(); int r; return r + 1; endfunction
  task automatic t(output int o); endtask
  int w = 'x;
  bit [3:0] v = 4'bz01x;
  initial begin
    int x;
    x = 5; t(x);
    $display("%0d %0d %0d %b", f(), x, w, v);
  end
endmodule
`), ['1 0 0 0010']);
});

test('synthesis: a 2-state register starts at 0 (its INIT), a 4-state one is left free; no warnings', () => {
  const text = `module top(input logic clk, input logic en, output logic [7:0] q, output logic [7:0] r, output logic [7:0] s);
  bit [7:0] cnt;
  int k;
  logic [7:0] l;
  always_ff @(posedge clk) begin if (en) cnt <= cnt + 1; k <= k + 3; l <= l + 1; end
  assign q = cnt; assign r = k[7:0]; assign s = l;
endmodule
`;
  const fe = frontEnd([{ path: 't.sv', text }], 'top');
  assert.ok(fe.design, fe.reason);
  const r = toVerilog(fe.design);
  assert.deepEqual(r.warnings, []);
  const decl = name => r.text.split('\n').find(line => new RegExp(`\\b${name}\\b.*;$`).test(line) && /^\s*logic\b/.test(line))?.trim();
  assert.equal(decl('cnt'), "logic [7:0] cnt = 8'h0;");
  assert.equal(decl('k'), "logic signed [31:0] k = 32'h0;");
  assert.equal(decl('l'), 'logic [7:0] l;');
});
