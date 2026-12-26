// Verilog: a parameter of a module's body whose value or range uses a localparam, a type or a function declared before it (#11166,
// IEEE 1800-2017 6.20). The values are Icarus Verilog 13.0's and Verilator's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';

const errors = src => diags(src).filter(d => d.severity === 'error').map(d => d.message);

test('#11166 localparams and parameters in the order they are written, an instance\'s and a defparam\'s value in the default\'s place', () => {
  assert.deepEqual(outW(`module old; localparam w = 4; parameter [w-1:0] C = 9; localparam D = C + 1; parameter E = D; localparam F = E;
  initial $display("%m %0d %0d %0d %0d", C, D, E, F);
endmodule
module list #(localparam A = 3, parameter B = A + 1)(); localparam w = 4; parameter [w-1:0] C = 9; initial $display("%m %0d %0d", B, C); endmodule
module tb; localparam a = 3; parameter S = a; parameter R = S + 1; localparam L = R;
  old u(); old #(.C(5)) v(); old #(.E(1)) x(); old y(); defparam y.C = 2; list z();
  initial $display("%0d %0d %0d", S, R, L);
endmodule`).sort(), ['3 4 4', 'tb.u 9 10 10 10', 'tb.v 5 6 6 6', 'tb.x 9 10 1 1', 'tb.y 2 3 3 3', 'tb.z 4 9']);
});

test('#11166 a type and a function declared before the parameter, that use a localparam', () => {
  assert.deepEqual(outW(`module tb; localparam n = 3; typedef logic [n:0] nt; parameter nt P = 12;
  function integer f(input integer x); f = x + n; endfunction
  parameter Q = f(2); initial $display("%0d %0d %0d", P, Q, $bits(P));
endmodule`), ['12 5 4']);
});

test('#11166 a localparam declared after the parameter is still an error, and one that is wrong is said once', () => {
  assert.deepEqual(errors('module tb; parameter S = a; localparam a = 3; endmodule'), ["'a' is not declared"]);
  assert.deepEqual(errors('module tb; localparam b = zip; parameter Q = 1; endmodule'), ["'zip' is not declared"]);
});
