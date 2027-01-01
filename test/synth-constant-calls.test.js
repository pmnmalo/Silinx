// A function that reads the module's signals and calls another, called with constants only (#11943): Yosys took the call for a constant and
// stopped at the inner one. Each form through Yosys against the simulator, no warning; a function of its arguments alone is written as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const G = 'function [3:0] g(input [3:0] w); g = {w[0], w[3:1]}; endfunction ', F = 'function [3:0] f(input [3:0] i); f = g(b) ^ i; endfunction ';
const M = (body, out = 'wire') => `module t (input clk, input [3:0] a, b, output ${out} [3:0] x);\n${body}\nendmodule\n`;
const FORMS = {
  'in an assignment': M(G + F + 'assign x = f(3);'),
  'called with a signal and with a constant': M(G + F + 'assign x = f(a) + f(3);'),
  'in a combinational block': M(G + F + 'always @* x = f(3);', 'reg'),
  'in a clocked block': M(G + F + 'always @(posedge clk) x <= f(3);', 'reg'),
  'in a function that is called with constants too': M(G + F + 'function [3:0] h(input [3:0] i); h = f(2) + i; endfunction assign x = h(1);'),
  'an argument that says a loop\'s turns': M(G + 'function [3:0] f(input integer n); integer k; begin f = 0; for (k = 0; k < n; k = k + 1) f = f + g(b); end endfunction assign x = f(3);'),
  'arithmetic on a signal, written as a table': M('function [3:0] f(input [3:0] i); f = (b * b + 3) ^ i; endfunction assign x = f(3);'),
  'a memory\'s word': M('reg [3:0] r [0:3]; initial begin r[0]=3; r[1]=7; r[2]=1; r[3]=9; end function [3:0] f(input [3:0] i); f = r[b[1:0]] ^ i; endfunction assign x = f(3);'),
  'no argument': M(G + 'function [3:0] f(); f = g(b); endfunction assign x = f();'),
  'a package\'s function': `package p; function automatic logic [3:0] g(input logic [3:0] w); return {w[0], w[3:1]}; endfunction endpackage\n${M('import p::*; function automatic [3:0] f(input [3:0] i); return g(b) ^ i; endfunction assign x = f(3);')}`,
  'in a generate loop': M(G + F + 'genvar k; generate for (k = 0; k < 4; k = k + 1) begin : u wire [3:0] y = f(k); assign x[k] = y[k]; end endgenerate'),
  'a signal of the added wire\'s name': M('wire still = a[0]; ' + G + F + 'assign x = f(3) + still;'),
  'in a task': M(G + F + 'task k(output [3:0] o); o = f(3); endtask always @(a or b) k(x);', 'reg'),
};
const VHDL = `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b : in std_logic_vector(3 downto 0); x : out std_logic_vector(3 downto 0)); end;
architecture r of t is
  function g(w : std_logic_vector(3 downto 0)) return std_logic_vector is begin return w(0) & w(3 downto 1); end;
  impure function f(i : std_logic_vector(3 downto 0)) return std_logic_vector is begin return g(b) xor i; end;
begin x <= f("0011"); end;
`;
const source = text => [text === VHDL ? { path: 't.vhd', lang: 'vhdl', text } : { path: 't.sv', lang: 'verilog', text }];
for (const [name, text] of [...Object.entries(FORMS), ['in VHDL, an impure function', VHDL]]) test(`#11943 ${name}`, async () => {
  const clock = /posedge/.test(text) ? 'clk' : undefined, r = await diffSynth({ name: 't', sources: source(text), top: 't', clock, sim: { cycles: 100, clock }, seed: 3 });
  assert.equal(r.status, 'pass', r.reason);
  assert.deepEqual(r.warnings, []);
});

test('#11943 the added input is of those functions alone', () => {
  const text = body => toVerilog(designOf(source(M(body)), 't')).text;
  assert.match(text(G + F + 'assign x = f(3);'), /wire still = 1'b0;[^]*fn_f\(.*, still\)/);
  for (const body of [G + 'assign x = g(a);', 'function [3:0] f(input [3:0] i); f = b ^ i; endfunction assign x = f(3);', G + 'function [3:0] f(input [3:0] i); f = g(i) ^ 1; endfunction assign x = f(a);'])
    assert.doesNotMatch(text(body), /still/);
});
