// The start value of a struct whose members are 2-state and 4-state (#10529; IEEE 1800-2017 6.8, 7.2, 7.2.1): an unpacked
// struct's members each start at their own type's default, an int at 0 and a logic at x, at any depth; a packed struct is
// 4-state as a whole and starts at x, its 2-state members read as 0. The int started, and read, x. The registers that
// synthesis writes start at the same values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { compileDesign } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { CC } from './c-helpers.js';
import { runModel, runSim } from './hdl-c-helpers.js';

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

const NESTED = 'typedef struct { int k; } s; typedef struct { int n; logic [3:0] v; s i; } r;';

test('#10529 an unpacked struct: each member its own type\'s default, at any depth', () => {
  assert.equal(run(`${NESTED} r e;`, '$display("%0d %b %0d", e.n, e.v, e.i.k);'), '0 xxxx 0');
  assert.equal(run('typedef struct { bit b; integer i; byte c; reg q; } r; r e;', '$display("%b %b %0d %b", e.b, e.i[1:0], e.c, e.q);'), '0 xx 0 x');
  assert.equal(run('typedef enum { A, B } t; typedef struct { logic v; t s; } r; r e;', '$display("%s %b", e.s.name(), e.v);'), 'A x');
  assert.equal(run('typedef struct { logic v; int k; } s; typedef struct { s i; } r; r e;', '$display("%b %0d", e.i.v, e.i.k);'), 'x 0');   // (a struct of one member)
});

test('#10529 the elements of a fixed, a dynamic and an associative array, a class\'s property, a task\'s variable', () => {
  assert.equal(run(`${NESTED} r a[2]; r d[]; r m[int];`, 'd = new[1]; m[3].v = 1; $display("%0d %b %0d %b %0d %0d", a[1].i.k, a[1].v, d[0].i.k, d[0].v, m[3].i.k, m[3].v);'), '0 xxxx 0 xxxx 0 1');
  assert.equal(run(`${NESTED} class C; r e; endclass C c; task automatic t; r e; $display("%0d %b", e.i.k, e.v); endtask`, 'c = new; $display("%0d %b", c.e.i.k, c.e.v); t;'), '0 xxxx; 0 xxxx');
});

test('#10529 a packed struct starts at x as a whole; its 2-state member reads 0', () => {
  assert.equal(run('typedef struct packed { logic [3:0] v; bit [3:0] k; } r; r e;', '$display("%b %b %0d", e, e.k, e.k + 1);'), 'xxxxxxxx 0000 1');
});

test('#10529 an x written to a 2-state member is 0, to the 4-state one x', () => {
  for (const p of ['', 'packed ']) {
    assert.equal(run(`typedef struct ${p}{ logic [3:0] v; bit [3:0] k; } r; r e;`, 'e.v = 4\'b1x0z; e.k = 4\'b1x0z; $display("%b %b", e.v, e.k); e.k[1:0] = 2\'bx1; $display("%b", e.k);'), '1x0z 1000; 1001', p);
  }
});

test('#10529 a declared initial value, and a struct of one kind of members, are as they were', () => {
  assert.equal(run('typedef struct { int n; logic [3:0] v; } r; r e = \'{1, 2};', '$display("%0d %0d", e.n, e.v);'), '1 2');
  assert.equal(run('typedef struct { int a; bit b; } t; typedef struct { logic a; reg b; } f; t x; f y;', '$display("%0d %b %b%b", x.a, x.b, y.a, y.b);'), '0 0 xx');
});

test('#10529 synthesized: the register starts at the values of the simulation, counted from 0', () => {
  for (const [p, want] of [['', '36\'bxxxx00000000000000000000000000000000'], ['packed ', '36\'bxxxx00000000000000000000000000000000']]) {
    const text = `module c(input logic clk, output logic [3:0] y);\ntypedef struct ${p}{ logic [3:0] v; int k; } r;\nr e;\nalways_ff @(posedge clk) begin e.k <= e.k + 1; e.v <= 4'd2; end\nassign y = e.k[3:0] ^ e.v;\nendmodule`;
    const syn = toVerilog(frontEnd([{ path: 'c.sv', lang: 'verilog', text }], 'c').design), v = syn.text ?? syn;
    assert.deepEqual(syn.warnings ?? [], []);
    assert.match(v, new RegExp(`logic \\[35:0\\] e = ${want};`), p);
    const tb = 'module tb; logic clk = 0; logic [3:0] y; c u(.*); always #5 clk = ~clk;\ninitial begin repeat (3) begin #10 $display("%h", y); end $finish; end endmodule';
    const out = (dut) => sim({ 'c.sv': dut, 'tb.sv': tb }).sim.log.map((l) => l.text).filter((t) => /^[0-9a-fx]$/.test(t)).join(' ');
    assert.equal(out(text), '3 0 1', p);
    assert.equal(out(v), '3 0 1', p);
  }
  const only4 = toVerilog(frontEnd([{ path: 'c.sv', lang: 'verilog', text: 'module c(input logic clk, d, output logic y);\ntypedef struct { logic a, b; } r;\nr e;\nalways_ff @(posedge clk) begin e.a <= d; e.b <= e.a; end\nassign y = e.b;\nendmodule' }], 'c').design);
  assert.match(only4.text ?? only4, /logic \[1:0\] e;/);   // (no start value where none is known)
});

// (the simplest one: a logic and an int, no struct in it)
const SIMPLE = `module c(input logic clk, d, output logic [31:0] y);
struct { logic l; int i; } e;
always_ff @(posedge clk) begin e.i <= e.i + 3; e.l <= d; end
assign y = e.i;
endmodule
`;

test('#10529 struct { logic l; int i; }: the int starts at 0, the logic at x, as a variable, a member of a module and a local', () => {
  assert.equal(run('struct { logic l; int i; } e;', '$display("%b %0d", e.l, e.i);'), 'x 0');
  assert.equal(run('typedef struct { logic l; int i; } r; function automatic int f(); r e; return e.i + 1; endfunction', '$display("%0d", f());'), '1');
});

test('#10529 the same in the compiled engine', { timeout: 120000 }, async () => {
  const s = await compileDesign(frontEnd([{ path: 'c.sv', lang: 'verilog', text: SIMPLE }], 'c').design, { run: yosysNode, clock: 'clk' });
  const seen = [s.get('y')];
  for (let k = 0; k < 3; k++) { s.cycle(); seen.push(s.get('y')); }
  assert.deepEqual(seen.map(Number), [0, 3, 6, 9]);
});

test('#10529 the same in the C model, as the simulator', { skip: !CC && 'no C compiler' }, () => {
  const src = [{ path: 'c.sv', lang: 'verilog', text: SIMPLE }], vectors = [{ d: 1n }, { d: 0n }, { d: 1n }];
  const { model, lines } = runModel(src, 'c', vectors);
  assert.deepEqual(lines, ['3', '6', '9']);
  assert.deepEqual(runSim(src, 'c', model, vectors), lines);
});
