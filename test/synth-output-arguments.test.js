// The output and inout arguments of a task's or a procedure's call (#11893): copied in and out where the variable they are given is of another
// width, is read back, or is reached another way; the circuit against the simulator, and the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const sv = (body, head = 'always @(c)') => [{ path: 't.sv', lang: 'verilog', text: `module t(input clk, input [7:0] c, output reg [3:0] q, output reg r);
  ${body.replace('PROCESS', head)}
endmodule
` }];
const vhdl = (decls, body) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (c : in unsigned(7 downto 0); q : out unsigned(3 downto 0); r : out std_logic); end;
architecture a of t is begin
  process (all) variable v : unsigned(3 downto 0); variable n : integer range 0 to 15; variable e : std_logic;
    ${decls}
  begin ${body} end process;
end;
` }];
const check = async (sources, warnings = []) => {
  const r = await diffSynth({ name: 't', sources, top: 't', sim: { cycles: 200 }, seed: 1 });
  assert.equal(r.status, 'pass', r.reason);
  assert.deepEqual(r.warnings.map(w => w.replace(/ See .*/, '')), warnings);
};

// [name, the design]
const FORMS = [
  ['an integer inout given an unsigned vector', sv(`reg [2:0] i;
  task automatic k(inout integer n); if (n < 3) n = n + 1; endtask
  PROCESS begin i = c[2:0]; k(i); q = i; r = 0; end`)],
  ['an output narrower than its variable', sv(`reg [3:0] v;
  task automatic k(output logic [1:0] n); n = c; endtask
  PROCESS begin k(v); q = v; r = 0; end`)],
  ['an inout wider than its variable, read after it is written', sv(`reg [2:0] v;
  task automatic k(inout logic [3:0] n); n = n + 4; if (n > 7) n = 1; endtask
  PROCESS begin v = c[2:0]; k(v); q = v; r = 0; end`)],
  ['an output of the same type read back', sv(`task automatic k(output logic [3:0] n, output logic e); n = c[3:0] + 1; e = n > 7; endtask
  PROCESS k(q, r);`)],
  ['the same in a clocked process', sv(`task automatic k(output logic [3:0] n, output logic e); n = c[3:0] + 1; e = n > 7; endtask
  PROCESS k(q, r);`, 'always @(posedge clk)')],
  ['a register given to an integer inout', sv(`task automatic k(inout integer n); if (n < 9) n = n + 1; else n = 0; endtask
  initial q = 0;
  PROCESS begin k(q); r = q[3]; end`, 'always @(posedge clk)')],
  ['a void function', sv(`reg [2:0] i;
  function automatic void k(inout integer n); if (n < 3) n = n + 1; endfunction
  PROCESS begin i = c[2:0]; k(i); q = i; r = 0; end`)],
  ['a static task', sv(`reg [3:0] v;
  task k(output [2:0] n, output e); begin n = c[2:0] + 1; e = n > 3; end endtask
  PROCESS begin k(v, r); q = v; end`)],
  ['slices, fields and a concatenation', sv(`reg [5:0] v; struct packed { logic [1:0] x; logic [2:0] y; } f;
  task automatic k(inout logic [3:0] n, output logic [3:0] m); n = n + c[7:6]; m = n ^ c[3:0]; endtask
  PROCESS begin v = c[5:0]; f = c[4:0]; k(v[4:3], f.y); k(f.x, {r, v[1:0]}); q = {v[4:3], f.y[1:0]} ^ {f.x, v[1:0]}; end`)],
  ['a variable that the task reads by its name', sv(`reg [3:0] v;
  task automatic k(output logic [3:0] n); n = c[3:0]; r = v == 3; endtask
  PROCESS begin v = c[7:4]; k(v); q = v; end`)],
  ['one variable given to two outputs: the last one', sv(`reg [3:0] v;
  task automatic k(output logic [3:0] n, output logic [3:0] m); m = c[3:0]; n = c[7:4]; endtask
  PROCESS begin k(v, v); q = v; r = 0; end`)],
  ['a bit whose index another argument moves', sv(`reg [3:0] v; reg [1:0] i;
  task automatic k(inout logic b, inout logic [1:0] j); j = j + 1; b = ~b; endtask
  PROCESS begin v = c[3:0]; i = c[5:4]; k(v[i], i); q = v; r = i[0]; end`)],
  ['a call in a loop, an early return, a call in the call', sv(`reg [2:0] v;
  task automatic g(inout integer n); if (n > 4) return; n = n + 3; endtask
  task automatic k(inout logic [3:0] n, output logic e); g(n); e = n > 4; endtask
  PROCESS begin v = c[2:0]; r = 0; for (int j = 0; j < 2; j++) k(v, r); q = v; end`)],
  ['VHDL-2008, an out parameter read back', vhdl(`procedure k(variable x : out unsigned(3 downto 0); variable y : out std_logic) is
    begin x := c(3 downto 0) + 1; if x > 7 then y := '1'; else y := '0'; end if; end;`, 'k(v, e); q <= v; r <= e;')],
  ['VHDL, an integer inout that leaves its variable\'s range on the way', vhdl(`procedure k(x : inout integer) is
    begin x := x + 9; if x > 15 then x := x - 16; end if; end;`, "n := to_integer(c(3 downto 0)); k(n); q <= to_unsigned(n, 4); r <= '0';")],
];
for (const [name, sources] of FORMS) test(`#11893 ${name}: the right circuit, no warning`, () => check(sources));

test('#11893 an array\'s output read back', () => check(sv(`reg [3:0] m [0:1];
  task automatic k(output logic [3:0] n [0:1]); n[0] = c[3:0]; n[1] = n[0] + 1; endtask
  PROCESS begin k(m); q = m[1]; r = m[0][0]; end`), ['Warning: Replacing memory \\m with list of registers.']));

test('#11893 an argument of its variable\'s width, not read back, is that variable, as before', () => {
  const text = body => toVerilog(designOf(sv(body), 't')).text;
  const V = 'reg [3:0] v;';
  for (const task of ['task automatic k(inout logic [3:0] n); n = n + 1; endtask', 'task automatic k(output logic signed [3:0] n); n = c[3:0]; endtask']) {
    assert.match(text(`${V} ${task} PROCESS begin v = c[3:0]; k(v); q = v; r = 0; end`), /always @\* begin\n    v = [^\n]*\n    v = [^\n]*\n    q = v;/);
  }
});
