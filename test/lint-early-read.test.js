// The warning of a variable that a combinational block reads before it assigns it, on every path after (#12165), in Check Syntax and in synthesis, in
// Verilog and in VHDL; and that it comes only where the circuit and the simulation differ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hintFor } from '../core/hints.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const verilog = (body, decls = 'reg [3:0] x;') => ({ path: 't.sv', lang: 'verilog', text: `module t(input clk, input [3:0] a, b, output reg [3:0] q, p);
${decls}
${body}
endmodule
` });
const vhdl = (body, decls = 'variable x : std_logic_vector(3 downto 0);', signals = '') => ({ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (clk : in std_logic; a, b : in std_logic_vector(3 downto 0); q, p : out std_logic_vector(3 downto 0)); end;
architecture r of t is ${signals} begin process (all) ${decls} begin
${body}
end process; end;
` });
const TEXT = name => `Variable <${name}> is read before it is assigned in a combinational block: the simulation reads the value of the block's run before, the circuit the one assigned after`;
const early = src => designChecks(compile([src]), designOf([src], 't'), { sources: [src] }).filter(x => x.check === 'early-read').map(x => [x.severity, x.line, x.message]);
const synthesis = src => toVerilog(designOf([src], 't')).warnings.filter(w => w.startsWith('Variable <'));
const comb = body => verilog(`always @* begin p = a; ${body} end`);

// name: [the source, the variables warned of with their lines]: each is read on a path that has not assigned it, and the circuit gives another value
const DIFFER = {
  'read, then assigned': [comb('q = x; x = a;'), [['x', 3]]],
  'an always_comb': [verilog('always_comb begin p = a;\nq = x;\nx = a; end', 'logic [3:0] x;'), [['x', 4]]],
  'assigned on one path before': [comb('if (b[0]) x = b; q = x; x = a;'), [['x', 3]]],
  'read on the other path': [comb('q = 0; if (b[0]) x = b; else q = x; x = a;'), [['x', 3]]],
  'some bits not assigned yet': [comb('x[1:0] = a[1:0]; q = x; x[3:2] = b[1:0];'), [['x', 3]]],
  'a shift in a loop': [verilog('always @* begin p = a; for (i = 3; i > 0; i = i - 1) x[i] = x[i-1]; x[0] = a[0]; q = x; end', 'reg [3:0] x; integer i;'), [['x', 3]]],
  'an output': [verilog('always @* begin q = p; p = a; end'), [['p', 3]]],
  'a condition': [comb('if (x[0]) q = a; else q = b; x = a;'), [['x', 3]]],
  'an array': [verilog('always @* begin p = a; q = m[b[0]]; m[0] = a; m[1] = b; end', 'reg [3:0] m [0:1];'), [['m', 3]]],
  'in a task': [verilog('always @* begin p = a; k; end', 'reg [3:0] x; task k; begin q = x; x = a; end endtask'), [['x', 2]]],
  'a static task\'s own variable': [verilog('always @* begin p = a; k(q); end', 'task k(output [3:0] y); reg [3:0] x; begin y = x; x = a; end endtask'), [['x', 2]]],
  'a static task\'s output': [verilog('always @* begin p = a; k(p, q); end', 'task k(output [3:0] x, output [3:0] y); begin y = x; x = a; end endtask'), [['x', 2]]],
  'copied, and another bit given back': [verilog('always @* begin p = a; o = x; q = o; x = {o[2:0], a[0]}; end', 'reg [3:0] x, o;'), [['x', 3]]],
  'given to a task that reads it': [verilog('always @* begin p = a; k(x, q); x = a; end', 'reg [3:0] x; task automatic k(input [3:0] n, output [3:0] y); y = n; endtask'), [['x', 3]]],
  'VHDL': [vhdl('p <= a;\nq <= x;\nx := a;'), [['x', 5]]],
  'VHDL, on one path': [vhdl("p <= a; if b(0) = '1' then x := b; end if; q <= x; x := a;"), [['x', 4]]],
  'VHDL, in a case': [vhdl('p <= a; case b(1 downto 0) is when "00" => q <= x; when others => q <= a; end case; x := a;'), [['x', 4]]],
  'VHDL, two variables': [vhdl('p <= a; q <= y; y := x; x := a;', 'variable x, y : std_logic_vector(3 downto 0);'), [['y', 4], ['x', 4]]],
};
for (const [name, [src, vars]] of Object.entries(DIFFER)) test(`#12165 ${name}: a warning, and the circuit differs`, { timeout: 120000 }, async () => {
  assert.deepEqual(early(src), vars.map(([x, line]) => ['warning', line, TEXT(x)]));
  assert.deepEqual(synthesis(src), vars.map(([x, line]) => `${TEXT(x)} (line ${line})`));
  const r = await diffSynth({ name: 't', sources: [src], top: 't', sim: { cycles: 100 }, seed: 3 });
  assert.equal(r.status, 'mismatch');
});

// (no such warning: the circuit is the simulation's, but the latches', whose own warning is given)
const SAME = {
  'assigned, then read': [comb('x = a; q = x;')],
  'the bits read given before': [comb('x[1:0] = a[1:0]; q = x[1:0]; x[3:2] = b[1:0];')],
  'a loop\'s index, and a sum': [verilog('always @* begin p = a; x = 0; for (i = 0; i < 4; i = i + 1) x = x + a[i]; q = x; end', 'reg [3:0] x; integer i;')],
  'read under the condition that gives it': [comb('q = 0; if (b[0]) x = b; if (b[0]) q = x; x = a;')],
  'a word of an array given before': [verilog('always @* begin p = a; m[0] = a; q = m[0]; m[1] = b; end', 'reg [3:0] m [0:1];')],
  'assigned with <=': [comb('q <= x; x <= a;')],
  'a clocked block': [verilog('always @(posedge clk) begin p = a; q = x; x = a; end'), 'clk'],
  'the bits that a narrower variable takes': [verilog('always @* begin p = a; x[1:0] = a[1:0]; o = b[2] ? x : b; q = o; x[3:2] = b[1:0]; end', 'reg [3:0] x; reg [1:0] o;')],
  'the bits that a task\'s narrower argument takes': [verilog('always @* begin p = a; x[1:0] = a[1:0]; k(x, q); x[3:2] = b[1:0]; end', 'reg [3:0] x; task automatic k(input [1:0] n, output [3:0] y); y = n; endtask')],
  'the bits that a narrower copy takes': [comb('x[1:0] = a[1:0]; q = 2\'(x); x[3:2] = b[1:0];')],
  'a task\'s inout, and its own variable': [verilog('always @* begin p = a; x = a; k(x); q = x; end', 'reg [2:0] x; task automatic k(inout [3:0] n); reg [3:0] o; begin o = n + 1; n = o; end endtask')],
  'an automatic task\'s output of int, which starts at 0': [verilog('always @* begin p = a; k(n); q = n; end', 'int n; task automatic k(output int y); y = y + 1; endtask')],
  'VHDL: assigned, then read': [vhdl('p <= a; x := a; q <= x;')],
  'VHDL: a signal': [vhdl('p <= a; q <= x; x <= a;', '', 'signal x : std_logic_vector(3 downto 0);')],
  'VHDL: a loop': [vhdl('p <= a; x := "0000"; for i in 0 to 3 loop x(i) := a(3-i); end loop; q <= x;')],
  'VHDL: a clocked process': [vhdl('if rising_edge(clk) then p <= a; q <= x; x := a; end if;'), 'clk'],
};
for (const [name, [src, clock]] of Object.entries(SAME)) test(`#12165 ${name}: no warning, and the circuit is the simulation's`, { timeout: 120000 }, async () => {
  assert.deepEqual([early(src), synthesis(src)], [[], []]);
  const r = await diffSynth({ name: 't', sources: [src], top: 't', clock, sim: { cycles: 100, clock }, seed: 3 });
  assert.deepEqual([r.status, r.reason ?? null], ['pass', null]);
});

test('#12165 a latch has its own warning alone', async () => {
  for (const src of [comb('q = x; if (b[0]) x = a;'), vhdl("p <= a; q <= x; if b(0) = '1' then x := a; end if;")]) {
    assert.deepEqual([early(src), synthesis(src)], [[], []]);
    const r = await diffSynth({ name: 't', sources: [src], top: 't', sim: { cycles: 20 }, seed: 3 });
    assert.deepEqual(r.warnings.map(w => /^Warning: Latch inferred/.test(w)), [true]);
  }
});

test('#12165 a value kept through copies of it has the warning of that latch, or of the loop that Yosys finds, alone, and the circuit is the simulation\'s', { timeout: 120000 }, async () => {
  const loops = Array(4).fill('Warning: found logic loop in module t:');
  for (const [src, said] of [
    [verilog('always @* begin p = a; o = {1\'b0, x}; if (b[0]) o = {1\'b0, a}; x = o[3:0]; q = x; end', 'reg [3:0] x; reg [4:0] o;'), loops],
    [verilog('always @* begin p = a; o = x; if (b[0]) o = a; r = {o[1:0], o[3:2]}; x = {r[1:0], r[3:2]}; q = x; end', 'reg [3:0] x, o, r;'), loops],
    [vhdl("p <= a; o := x; x := o; if b(0) = '1' then x := a; end if; q <= x;", 'variable x, o : std_logic_vector(3 downto 0) := "0000";'), ['Warning: Latch inferred for signal `\\t.\\p0_v0']]]) {
    assert.deepEqual([early(src), synthesis(src)], [[], []], src.text);
    const r = await diffSynth({ name: 't', sources: [src], top: 't', sim: { cycles: 100 }, seed: 3 });
    assert.deepEqual([r.status, r.warnings.map(w => w.replace(/(p0_v0).*/, '$1'))], ['pass', said], src.text);
  }
});

test('#12165 a value that depends on itself is one too; the comment that silences it; its help', () => {
  assert.deepEqual(early(comb('x = x ^ a; q = x;')), [['warning', 3, TEXT('x')]]);
  assert.deepEqual(early(verilog('always @* begin p = a;\nq = x; // silinx: ignore early-read\nx = a; end')), []);
  const { en, pt } = hintFor({ check: 'early-read', message: TEXT('x') });
  assert.match(en.explain + en.fix, /'x' before it gives it a value.*Assign 'x' before the line that reads it/s);
  assert.match(pt.explain + pt.fix, /'x' antes de lhe dar um valor.*Atribua 'x' antes da linha que o lê/s);
});
