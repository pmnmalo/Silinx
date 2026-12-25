// A struct's member written through two indices or more, m[1][0].n = 9 (#10528): a syntax error, "expected '=' but found
// '.'", though the same was read. Each form of a write, simulated; for fixed arrays the synthesis input too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';

function run(decls, stmts) {
  const files = { 't.sv': `module tb;
${decls}
initial begin
${stmts}
end
endmodule` }, r = sim(files);
  assert.deepEqual(r.sim.log.filter((e) => e.kind === 'warning').map((e) => e.text), [], 'no warnings');
  assert.deepEqual(diags(files).map((d) => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.sim.log.map((l) => l.text).join('; ');
}
const R = 'typedef struct { int k; } s; typedef struct { int n; logic [7:0] v; s i; } r;';
const SET = "m[1][0].n = 5; m[0][1].n = 6; m[1][0].v = 8'h50;", SHOW = '$display("%0d %0d %h", m[1][0].n, m[0][1].n, m[1][0].v);';

test('#10528 the forms of a write, of an array of two dimensions', () => {
  const w = { 'm[1][0].n = 9;': '9 6 50', 'm[1][0].n <= 9; #1;': '9 6 50', 'm[1][0].n++;': '6 6 50', 'm[1][0].n += 4;': '9 6 50', 'm[1][0].v[3:0] = 9;': '5 6 59', 'm[1][0].v[0] = 1;': '5 6 51',
    '{m[1][0].n, m[0][1].n} = 64\'h0000000700000008;': '7 8 50', 'i = 1; m[i][i - 1].n = 9;': '9 6 50', 'set(m[1][0].n);': '9 6 50', '++m[1][0].n;': '6 6 50' };
  for (const [st, want] of Object.entries(w)) assert.equal(run(`${R} r m[2][2]; int i; task set(output int x); x = 9; endtask`, `${SET} ${st} ${SHOW}`), want, st);
});

test('#10528 three dimensions, a nested struct\'s member, a whole nested struct', () => {
  assert.equal(run(`${R} r m[2][2][2];`, 'm[1][0][1].n = 9; m[1][0][1].i.k = 7; m[0][0][0].i = m[1][0][1].i; $display("%0d %0d %0d", m[1][0][1].n, m[1][0][1].i.k, m[0][0][0].i.k);'), '9 7 7');
});

test('#10528 a queue in an associative array, an associative array of two keys, an object\'s member and its array', () => {
  assert.equal(run(`${R} r e; r w[int][$]; r a[int][string];`, 'w[1].push_back(e); w[1][0].n = 9; a[2]["x"].n = 8; $display("%0d %0d %0d", w[1][0].n, a[2]["x"].n, a.num());'), '9 8 1');
  assert.equal(run('class C; int n; int m[int]; int q[4]; endclass C h[2][2];', 'h[1][0] = new; h[1][0].n = 9; h[1][0].m[3] = 8; h[1][0].q[2] = 7; $display("%0d %0d %0d", h[1][0].n, h[1][0].m[3], h[1][0].q[2]);'), '9 8 7');
});

test('#10528 synthesized: a register written so, a continuous assignment too', () => {
  const c = { path: 'c.sv', lang: 'verilog', text: `module c(input logic clk, input logic [1:0] a, input logic [7:0] d, output logic [7:0] y, z);
typedef struct { logic [7:0] n, k; } r;
r m[2][2]; r w[2][2];
always_ff @(posedge clk) begin m[a[1]][a[0]].n <= d; m[1][0].k[3:0] <= d[3:0]; end
assign w[1][0].n = d + 8'd1;
assign y = m[1][0].n; assign z = w[1][0].n ^ {4'd0, m[1][0].k[3:0]};
endmodule` };
  const tb = `module tb; logic clk = 0; logic [1:0] a = 2; logic [7:0] d = 8'h35, y, z; c u(.*); always #5 clk = ~clk;
initial begin #12 $display("%h %h", y, z); a = 1; d = 8'h77; #10 $display("%h %h", y, z); a = 2; #10 $display("%h %h", y, z); $finish; end endmodule`;
  const out = (dut) => sim({ 'c.sv': dut, 'tb.sv': tb }).sim.log.map((l) => l.text).filter((t) => /^[0-9a-f]{2} /.test(t)).join('; ');
  const syn = toVerilog(frontEnd([c], 'c').design);
  assert.deepEqual(syn.warnings ?? [], []);
  assert.equal(out(c.text), '35 33; 35 7f; 77 7f');
  assert.equal(out(syn.text ?? syn), '35 33; 35 7f; 77 7f');
});

test('#10528 a misspelt one keeps its message', () => {
  assert.throws(() => sim({ 't.sv': `module tb;\n${R} r m[2][2];\ninitial m[1][0].zz = 9;\nendmodule` }), /no member 'zz'/);
});
