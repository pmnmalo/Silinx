// A Verilog net declared with its assignment (IEEE 1800-2017 6.7, 10.3.1 and 10.3.3): a continuous assignment, of a non-ANSI
// output too (#11161), after its delay when it has one (#11154). The values are Icarus Verilog 13.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { diags, outW } from './lang-util.js';
import { diffCycles } from './compiled-diff.js';
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

test('#11161 the issue\'s case: an output\'s net with its assignment follows its inputs', () => {
  assert.deepEqual(outW({ 't.v': `module s(a, b, y); input a, b; output y; wire y = a & b; endmodule
module tb; reg a, b; wire y; s u(a, b, y);
  initial begin a = 0; b = 1; #1 $display("%b", y); a = 1; #1 $display("%b", y); b = 0; #1 $display("%b", y); end
endmodule` }), ['0', '1', '0']);
});

test('#11161 the net before its direction, a vector, an explicit port\'s; a variable\'s value is still its initial one', () => {
  assert.deepEqual(outW({ 't.v': `module s(a, y, .q(z), r); input [3:0] a; wire [3:0] y = a + 1; output [3:0] y; output [3:0] z; wire [3:0] z = ~a; output [3:0] r; reg [3:0] r = 6; endmodule
module tb; reg [3:0] a; wire [3:0] y, q, r; s u(.a(a), .y(y), .q(q), .r(r));
  initial begin a = 3; #1 $display("%0d %0d %0d", y, q, r); a = 9; #1 $display("%0d %0d %0d", y, q, r); end
endmodule` }), ['4 12 6', '10 6 6']);
});

test('#11161 the other kinds of net: tri, tri0, tri1, wand, wor and triand, a z on one left to its kind', () => {
  assert.deepEqual(outW({ 't.v': `module s1(a, y); input a; output y; tri1 y = a; endmodule
module s2(a, y); input a; output y; tri y = a; endmodule
module s3(a, b, y); input a, b; output y; wand y = a; assign y = b; endmodule
module s4(a, y); input a; output y; tri0 y = a; endmodule
module s5(a, b, y); input a, b; output [1:0] y; wor [1:0] y = {a, b}; assign y = 2'b01; endmodule
module s6(a, y); input a; output y; triand y = a; endmodule
module tb; reg a, b; wire y1, y2, y3, y4, y6; wire [1:0] y5; s1 u1(a, y1); s2 u2(a, y2); s3 u3(a, b, y3); s4 u4(a, y4); s5 u5(a, b, y5); s6 u6(a, y6);
  task show; #1 $display("%b %b %b %b %b %b", y1, y2, y3, y4, y5, y6); endtask
  initial begin a = 0; b = 1; show; a = 1; show; b = 0; a = 1'bz; show; end endmodule` }), ['0 0 0 0 01 0', '1 1 1 1 11 1', '1 z 0 0 01 z']);
});

const REG = `module m(clk, a, b, y, q); input clk; input [3:0] a, b; output [3:0] y; output [3:0] q; wire [3:0] y = a ^ b; reg [3:0] q = 0;
  always @(posedge clk) q <= q + y; endmodule`;
test('#11161 synthesized with no warning, and in the C model as in the simulation', async () => {
  const src = [{ path: 'm.v', lang: 'verilog', text: REG }], lib = compile(src), d = elaborate(lib, 'm');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  assert.deepEqual((await synthesisInput(d)).warnings, []);
  const m = await diffCycles(src, 'm', { cycles: 40, inputs: k => ({ a: (k * 7) % 16, b: (k * 3) % 16 }), clock: 'clk' });
  assert.deepEqual(m.mismatches, []);
});

test('#11154 the issue\'s case: a delay in a net\'s declaration, before and after its range', () => {
  assert.deepEqual(outW({ 't.v': `module tb; reg a; wire #5 w = a; wire [1:0] #2 v = {a, a};
  initial begin a = 1; #20 $display("%b %b", w, v); end endmodule` }), ['1 11']);
});

test('#11154 the delay\'s time, that of each net of the declaration, a parameter\'s, a tri\'s; a pulse shorter than it is not seen', () => {
  assert.deepEqual(outW({ 't.v': `module tb; reg a; wire #5 w = a; wire [1:0] #2 v = {a, a}; wire #(3) u = ~a, z = a; tri #1 k = a;
  wire signed [3:0] #(2) n = -a; parameter D = 4; wire #D d = a; wire #(D*2) e = a;
  initial begin a = 0; #20 a = 1; #1 $display("%b %b %b %b", w, v, u, z); #1 $display("%b %b %b %b %b %0d", w, v, u, z, k, n);
    #2 $display("%b %b", d, e); #2 $display("%b %b", w, v); #3 $display("%b", e); #20 a = 0; #3 a = 1; #10 $display("%b", w); end
  initial begin #45 ; $monitor("%0t %b %b", $time, a, w); end
endmodule` }), ['0 00 1 0', '0 11 1 0 1 -1', '1 0', '1 11', '1', '45 1 1', '49 0 1', '52 1 1', '1']);
});

test('#11154 two and three delays, rise, fall and turn-off, as an assign\'s', () => {
  assert.deepEqual(outW({ 't.v': `module tb; reg a = 0, en = 1; wire #(4,8) w = a; wire #(2,4,12) z = en ? a : 1'bz;
  initial begin #20 a = 1; #1 $display("%b %b", w, z); #2 $display("%b %b", w, z); #2 $display("%b", w);
    #20 a = 0; #3 $display("%b", z); #2 $display("%b %b", w, z); #2 $display("%b", w); #2 $display("%b", w);
    #20 en = 0; #11 $display("%b", z); #2 $display("%b", z); end endmodule` }),
  ['0 0', '0 1', '1', '1', '1 0', '1', '0', '0', 'z']);
});

test('#11154 of a non-ANSI output', () => {
  assert.deepEqual(outW({ 't.v': `module s(a, y); input a; output y; wire #3 y = ~a; endmodule
module tb; reg a = 0; wire y; s u(a, y); initial begin #5 a = 1; #2 $display("%b", y); #2 $display("%b", y); end endmodule` }), ['1', '0']);
});

test('#11154 a net\'s own delay, with no value: an error that says what to write, in Portuguese too', () => {
  const said = "'w': a net's delay with no value in its declaration is not supported: give the delay to the assignment that drives it (assign #5 w = …)";
  assert.deepEqual(diags({ 't.v': 'module tb; reg a;\n wire #5 w; assign w = a; endmodule' }).map(d => `${d.severity} ${d.line}: ${d.message}`), [`error 2: ${said}`]);
  assert.equal(hdlText(said), "'w': o atraso de uma net sem valor na sua declaração não é suportado: dê o atraso à atribuição que a comanda (assign #5 w = …)");
});

test('#11154 synthesized as the same net without its delay', async () => {
  const flat = async text => { const d = elaborate(compile([{ path: 'm.v', lang: 'verilog', text }]), 'm'), r = await synthesisInput(d); assert.deepEqual([d.diags, r.warnings], [[], []]); return r.text; };
  const m = d => `module m(input a, b, output y); wire ${d}w = a & b; assign y = ~w; endmodule`;
  assert.equal(await flat(m('#5 ')), await flat(m('')));
});
