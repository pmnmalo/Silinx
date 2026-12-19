// Silinx - SystemVerilog's streaming concatenations (#8665, for Accellera's UVM; IEEE 1800-2017 11.4.14): {>> {…}} and
// {<< s {…}} as a value and as a target, over vectors, strings, queues and dynamic arrays; their errors at elaboration
// and at run time. The references: the values the standard gives in 11.4.14's examples, and each worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (streams are loaded with the classes, as the app's compiles await them)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const errs = body => simulate([{ path: 't.sv', text: `module tb;\n${body}\nendmodule\n` }], 'tb', { until: 1e9 }).errors.map(e => `${e.line}: ${e.message}`);
const runtime = body => sim({ 't.sv': `module tb;\n${body}\nendmodule\n` }, 'tb', { allowErrors: true }).sim.log.filter(e => e.kind === 'error').map(e => e.text);

test('#8665 streaming: {>> …} and {<< s …} as a value, the standard\'s examples', () => {
  assert.deepEqual(run(`module tb;
  bit [31:0] w; bit [5:0] s6; bit [7:0] b8; bit [15:0] h;
  initial begin
    w = {<< 8 {32'h11223344}}; $display("%h", w);      // (bytes in the opposite order)
    w = {>> {32'h11223344}}; $display("%h", w);        // (as it is)
    s6 = {<< 4 {6'b11_0101}}; $display("%b", s6);      // (a shorter last slice, as the standard's example)
    s6 = {>> 4 {6'b11_0101}}; $display("%b", s6);
    b8 = {<< {8'b0000_0011}}; $display("%b", b8);      // (bits reversed, slices of 1)
    h = {<< byte {8'hAB, 8'hCD}}; $display("%h", h);   // (a type's width: byte's 8)
    h = {<< int {16'h1234}}; $display("%h", h);        // (a slice wider than the stream: one slice)
    w = {<< {8'b0000_0001}}; $display("%h", w);        // (into a wider target: from its left, 0s after)
    $display("%h", {<< 8 {16'hA1B2}});                 // (no target: its own width)
  end
endmodule
`), ['44332211', '11223344', '010111', '110101', '11000000', 'cdab', '1234', '80000000', 'b2a1']);
});

test('#8665 streaming: strings, queues and dynamic arrays as its parts and as its value', () => {
  assert.deepEqual(run(`module tb;
  typedef bit bit_q_t[$];
  string sq[$], j;
  byte p[];
  bit [7:0] q8[$];
  bit_q_t bq;
  bit [15:0] h;
  initial begin
    sq = '{"ab", "c", "def"}; j = {>> {sq}}; $display("%s", j);            // (a queue of strings joined, UVM's)
    j = {>> {"x", 8'h79, 16'h7A21}}; $display("%s", j);                    // (8 bits a character)
    p = {>> {16'h0102, 8'h03}}; $display("%0d %h %h", p.size(), p[0], p[2]);   // (one element per 8 bits)
    p = {>> {12'hABC}}; $display("%0d %h %h", p.size(), p[0], p[1]);       // (the last element's bits after the stream 0)
    h = 16'hF001; bq = {<< {h}}; $display("%0d %0d %0d", bq.size(), bq[0], bq[15]);
    q8 = '{8'h12, 8'h80};
    bq = {<< 8 {bit_q_t'({<< {q8}})}};                                     // (UVM's uvm_reg_map: a byte stream to bits)
    $display("%0d %0d %0d", bq.size(), bq[1], bq[15]);
  end
endmodule
`), ['abcdef', 'xyz!', '3 01 03', '2 ab c0', '16 1 1', '16 1 1']);
});

test('#8665 streaming: {>> {…}} = e and {<< s {…}} = e share the source out among their parts', () => {
  assert.deepEqual(run(`module tb;
  bit [7:0] a, b; bit [3:0] n;
  byte d[];
  bit bits[];
  string s;
  initial begin
    {>> {a, b}} = 16'hABCD; $display("%h %h", a, b);
    {<< 8 {a, b}} = 16'h1234; $display("%h %h", a, b);          // (the source's bytes reversed first)
    {>> {a, n}} = 16'hABCD; $display("%h %h", a, n);            // (the bits left over ignored)
    d = '{8'h01, 8'h02, 8'h03};
    {>> {d}} = {<< byte {d}}; $display("%0d %h %h %h", d.size(), d[0], d[1], d[2]);   // (UVM's uvm_reg_map)
    {>> {a, d, n}} = 32'h11223344; $display("%h %0d %h %h", a, d.size(), d[1], n);   // (d all of the whole bytes the rest leaves)
    bits = new[16];
    {<< bit {bits}} = 16'hF001; $display("%0d %0d %0d", bits[0], bits[3], bits[15]);  // (UVM's packer)
    {>> {s}} = 24'h616263; $display("%s", s);
  end
endmodule
`), ['ab cd', '34 12', 'ab c', '3 03 02 01', '11 2 33 4', '1 0 1', 'abc']);
});

test('#8665 streaming: its errors', () => {
  assert.deepEqual(errs("  bit [7:0] a; initial a = {>> {16'h1234}};"), ["2: a streaming concatenation's 16 bits do not fit its 8-bit target"]);
  assert.deepEqual(errs('  real r; bit [63:0] a; initial a = {>> {r}};'), ['2: a streaming concatenation {<< …} holds vectors, strings and arrays of them, not a real']);
  assert.deepEqual(errs('  int m[string]; bit [63:0] a; initial a = {>> {m}};'), ['2: a streaming concatenation {<< …} holds vectors, strings and arrays of them, not an associative array']);
  assert.deepEqual(errs('  bit [7:0] a; initial a = {<< 0 {a}};'), ["2: a streaming concatenation's slice size is a positive constant, not 0"]);
  assert.deepEqual(errs('  bit [7:0] a; initial a = {<< foo {a}};'), ["2: 'foo' is not a slice size of a streaming concatenation: a number or a type of fixed width"]);
  assert.deepEqual(errs("  bit [7:0] a, b; initial {>> {a, b}} = 8'h12;"), ["2: a streaming concatenation's source has 8 bits: its targets take 16"]);
  assert.deepEqual(errs("  bit [7:0] a; initial {>> {a}} <= 8'h12;"), ['2: a streaming concatenation {<< …} is assigned with =, not <=']);
  assert.deepEqual(errs('  byte q[$]; int n; initial n = $bits({>> {q}});'), ['2: a streaming concatenation {<< …} of a size set as it runs is assigned to a vector, a queue, a dynamic array or a string']);
  // (at run time: a stream of a size set as it runs too long for its target, a source too short for its targets)
  assert.deepEqual(runtime("  byte q[$]; bit [7:0] a; initial begin q = '{1, 2}; a = {>> {q}}; end"), ["a streaming concatenation's 16 bits do not fit its 8-bit target (in tb/initial_2)"]);
  assert.deepEqual(runtime("  byte q[$]; bit [15:0] a; initial begin q = '{1}; {>> {a}} = q; end"), ["a streaming concatenation's source has 8 bits: its targets take 16 (in tb/initial_2)"]);
  // (in a .v file: read, with the warning that it is SystemVerilog's)
  const tb = "module tb; reg [7:0] a; initial begin a = {<< {8'h01}}; $display(\"%h\", a); end endmodule\n";
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`),
    ["warning 1: SystemVerilog construct 'streaming {<< …}' in a Verilog file: rename it .sv"]);
});
