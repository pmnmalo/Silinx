// Verilog: a localparam of an instance by its hierarchical name (#11317, IEEE 1364-2005 12.5), as its parameters and signals are
// read. The values are Icarus Verilog 13.0's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';

const S = `module s #(parameter W = 4)(); localparam H = W * 100; localparam signed [7:0] N = -3; localparam real R = 1.5;
 typedef enum logic [1:0] {A, B, C} e_t; e_t st = C; reg [3:0] q = 5;
 for (genvar i = 0; i < 3; i = i + 1) begin : g localparam Z = i * 10; if (i == 1) begin : k localparam Y = 77; end end
endmodule
module m; s #(.W(6)) v(); endmodule`;
const tb = (value, format = '%0d') => `${S}\nmodule tb; s #(.W(2)) u1(); s u2(); m u3(); localparam H = 55;\ninitial #1 $display("${format}", ${value}); endmodule`;

test('#11317 a localparam of an instance, of one in it, of its generate blocks; its value, type and size; no warning', () => {
  const rows = { 'u1.H': '200', 'u2.H': '400', H: '55', 'u3.v.H': '600', 'tb.u3.v.H': '600', 'u1.W': '2', 'u1.q': '5', 'u1.N': '-3', 'u1.N >>> 1': '-2', '$bits(u1.N)': '8', 'u1.H[3:0]': '8', 'u1.H + u2.H * 2': '1000',
    'u1.g[2].Z': '20', 'u1.g[1].k.Y': '77', 'u3.v.g[1].Z': '10', 'u1.st == u1.C': '1' };
  for (const [value, want] of Object.entries(rows)) assert.deepEqual(outW(tb(value)), [want], value);
  assert.deepEqual(outW(tb('u1.R', '%0.2f')), ['1.50']);
  assert.deepEqual(outW(`${S}\nmodule tb; s u1(); wire [15:0] w = u1.H + 1; initial begin #1 case (u1.H) 400: $display("%0d", w); default: $display("no"); endcase end endmodule`), ['401']);
});

test('#11317 a name the instance does not have, a block without its index or past them, a type: not declared, as before', () => {
  for (const name of ['u1.nope', 'u1.g[5].Z', 'u1.g.Z', 'u1.e_t']) assert.deepEqual(diags({ 't.sv': tb(name) }).map((d) => `${d.severity}: ${d.message}`), [`error: '${name}' is not declared`]);
});
