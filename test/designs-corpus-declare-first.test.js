// The comparison with ISE's Verilog sources with their names declared before their first use (#6720):
// XST refuses a use before the declaration (HDLCompilers:28), FemtoRV32 Quark has them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { declareFirst, maskComments } from './designs-corpus/declare-first.mjs';
import { PROJECT_SHAPERS } from './designs-corpus/quality-cache.mjs';

// FemtoRV32 Quark's shapes: a reg read before it is declared, a wire with its value read before it, a
// localparam of a moved range, an attribute, a declaration under `ifdef / `else
const FEMTO = `module cpu(input clk, input [31:0] din, output [4:0] rd, output [1:0] st, output [7:0] n);
  wire [4:0] rdId = instr[11:7];          // instr: declared below
  assign rd = rdId ^ wb[4:0];
  assign st = state;
  always @(posedge clk) instr <= din;
  always @(*) cnt_n = cycles + 1;
  reg [7:0] cnt_n;
  assign n = cnt_n;
  reg [31:0] instr;
  wire [31:0] wb = instr + 1;
  localparam FETCH = 0, WAIT = 1;
  localparam NB = 2;
  (* onehot *)
  reg [NB-1:0] state;
  always @(posedge clk) state <= din[0] ? (1 << FETCH) : (1 << WAIT);
\`ifdef WIDE
  reg [15:0] cycles;
\`else
  reg [7:0] cycles;
\`endif
  always @(posedge clk) cycles <= cycles + 1;
endmodule
`;

const errors = text => {
  const srcs = [{ path: 'm.v', lang: 'verilog', text }];
  const lib = compile(srcs);
  const d = elaborate(lib, 'cpu');
  return [...lib.errors, ...d.diags].map(e => `${e.severity} ${e.line}: ${e.message}`);
};
// a name's first occurrence in the masked text after the header, at its declaration
const firstUseIsDeclaration = (text, name) => {
  const m = maskComments(text), body = m.slice(m.indexOf(';') + 1);
  const at = body.search(new RegExp(`\\b${name}\\b`));
  return /\b(reg|wire|localparam)\b[^;]*$/.test(body.slice(0, at).split(/;|\n/).pop());
};

test('declareFirst: every name used before its declaration is declared first, after the header', () => {
  const out = declareFirst(FEMTO);
  for (const name of ['instr', 'wb', 'cnt_n', 'state', 'NB', 'FETCH', 'cycles']) assert.ok(firstUseIsDeclaration(out, name), name);
  const head = out.slice(out.indexOf(';') + 1, out.indexOf('wire [4:0] rdId'));
  assert.equal(head, `
 // declared first for XST (the comparison with ISE)
reg [7:0] cnt_n;
reg [31:0] instr;
wire [31:0] wb;
localparam NB = 2;
(* onehot *)
  reg [NB-1:0] state;
\`ifdef WIDE
reg [15:0] cycles;
\`endif
\`ifdef WIDE
\`else
reg [7:0] cycles;
\`endif

  `);
  // FETCH is used after its declaration: it stays
  assert.match(out, /\n {2}localparam FETCH = 0, WAIT = 1;\n/);
  // a wire's value stays where it was, as an assign; the moved lines' places keep their line breaks
  assert.match(out, /\n {2}assign wb = instr \+ 1;\n/);
  // (the header's line break, FEMTO's own, is in head)
  assert.equal(out.split('\n').length, FEMTO.split('\n').length + head.split('\n').length - 2);
  assert.deepEqual(errors(out), [], 'Silinx compiles it with no warnings');
  assert.deepEqual(errors(FEMTO), []);
});

test('declareFirst: the moved module is equivalent to the original (proved), with each `ifdef branch', async () => {
  for (const define of ['', '`define WIDE\n']) {
    const r = await verifyEquivalence([{ path: 'a.v', lang: 'verilog', text: define + declareFirst(FEMTO) }], {
      top: 'cpu', reference: 'ref', referenceSources: [{ path: 'b.v', lang: 'verilog', text: define + FEMTO.replace('module cpu', 'module ref') }],
      depth: 8, run: yosysNode });
    assert.equal(r.status, 'proved', JSON.stringify(r.errors || r.differs));
  }
});

test('declareFirst: a source with no use before a declaration is returned as it is', () => {
  for (const text of [
    // non-ANSI ports declared again as regs
    'module m(a, q);\n  input a;\n  output q;\n  reg q;\n  always @(a) q = a;\nendmodule\n',
    // a name declared in both branches of an `ifdef, used after
    'module m(input a, output y);\n`ifdef X\n  wire t = a;\n`else\n  wire t = ~a;\n`endif\n  assign y = t;\nendmodule\n',
    // the names in comments and strings, a block's and a function's own declarations, always @(*)
    'module m(input [3:0] a, output reg [3:0] y);\n  // r is used here\n  function [3:0] f; input [3:0] x; reg [3:0] r; begin r = x; f = r; end endfunction\n'
      + '  always @(*) begin : b reg [3:0] r; r = f(a); y = r; $display("r"); end\n  /* reg r; */\nendmodule\n',
  ]) assert.equal(declareFirst(text), text);
});

test('declareFirst: each module of a file apart; a wire of several names with values', () => {
  const text = 'module a(output y);\n  assign y = t;\n  wire t = 1\'b1, u = t;\nendmodule\nmodule b(output z);\n  wire w = 1\'b0;\n  assign z = w;\nendmodule\n';
  const out = declareFirst(text);
  assert.equal(out, 'module a(output y);\n // declared first for XST (the comparison with ISE)\nwire t, u;\n\n  assign y = t;\n'
    + '  assign t = 1\'b1, u = t;\nendmodule\nmodule b(output z);\n  wire w = 1\'b0;\n  assign z = w;\nendmodule\n');
});

test('maskComments: comments and strings blanked, the offsets and the lines kept', () => {
  const t = 'a // b\n/* c\n d */ e "f // g" h\n';
  const m = maskComments(t);
  assert.equal(m.length, t.length);
  assert.equal(m, 'a     \n    \n      e          h\n');
});

test('the comparison\'s projects are keyed by declare-first.mjs too (a change rebuilds them)', () => {
  assert.ok(PROJECT_SHAPERS.includes('test/designs-corpus/declare-first.mjs'));
});
