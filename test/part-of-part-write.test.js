// A part of a part written (#10399): a bit or a slice of a record's field, of a slice's alias or of a packed array's element.
// The synthesis input wrote it as two selects, q[7:4][3], which a simulator reads but Yosys drops (the flip-flops left out,
// with its warning "used but has no driver" alone) or, at a variable index, puts in the whole's low bits. One select of the
// whole now: each design's netlist simulated against its source, its flip-flops counted, no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const vhdl = (body, { decl = '', vars = '', out = 'a <= q.h & q.l;' } = {}) => ({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is
  port (clk : in std_logic; k : in unsigned(1 downto 0); x : in std_logic_vector(7 downto 0); a : out std_logic_vector(7 downto 0));
end;
architecture rtl of c is
  type rec is record h, l : std_logic_vector(3 downto 0); end record;
  type recs is array (0 to 1) of rec;
  signal s : std_logic_vector(7 downto 0);
  signal q : rec;
  signal r : recs;
  ${decl}
begin
  process (clk)
    ${vars}
  begin
    if rising_edge(clk) then
      ${body}
    end if;
  end process;
  ${out}
end;
` });
const sv = (body) => ({ path: 'c.sv', text: `module c(input logic clk, input logic [2:0] k, input logic [7:0] x, output logic [7:0] a);
  typedef struct packed { logic [3:0] h, l; } rec;
  rec q;
  logic [1:0][3:0] p;
  ${body}
endmodule
` });
const S = { out: 'a <= s;' };
const DESIGNS = {
  'a record\'s field, by bits and slices': vhdl('q.h(3) <= x(7); q.h(2 downto 0) <= x(6 downto 4); q.l <= x(3 downto 0);'),
  'a record\'s field, in a loop': vhdl('for i in 0 to 3 loop q.h(i) <= x(4 + i); q.l(3 - i) <= x(3 - i); end loop;'),
  'a record\'s field, at a variable index': vhdl('q.h <= x(7 downto 4); q.l <= x(3 downto 0); q.h(to_integer(k)) <= not x(0); q.l(to_integer(k)) <= x(1);'),
  'a field of an array of records': vhdl('for i in 0 to 1 loop r(i).h(3 downto 2) <= x(2 * i + 1 downto 2 * i); r(i).h(1) <= x(4 + i); r(i).h(0) <= x(6 + i); r(i).l <= "0000"; end loop;', { out: 'a <= r(1).h & r(0).h;' }),
  'an alias of a slice, by bits': vhdl('o(4) <= x(7); o(3 downto 1) <= x(6 downto 4); s(3 downto 0) <= x(3 downto 0);', { ...S, decl: 'alias o : std_logic_vector(4 downto 1) is s(7 downto 4);' }),
  'an alias of a slice, in a loop': vhdl('for i in 0 to 3 loop o(4 - i) <= x(7 - i); end loop; s(3 downto 0) <= x(3 downto 0);', { ...S, decl: 'alias o : std_logic_vector(4 downto 1) is s(7 downto 4);' }),
  'an alias of a slice, at a variable index': vhdl('s <= x; o(to_integer(k)) <= not x(0);', { ...S, decl: 'alias o : std_logic_vector(0 to 3) is s(5 downto 2);' }),
  'an alias of a variable\'s slice': vhdl('v := x; o(to_integer(k)) := not x(0); s <= v;', { ...S, vars: 'variable v : std_logic_vector(9 downto 2); alias o : std_logic_vector(0 to 3) is v(7 downto 4);' }),
  'SystemVerilog: a struct\'s member': sv('always_ff @(posedge clk) begin q <= x; q.h[k[1:0]] <= ~x[0]; q.l[k[1:0]] <= x[1]; end assign a = q;'),
  'SystemVerilog: a part-select of a member': sv('always_ff @(posedge clk) begin q <= x; q.l[k[1:0] >> 1 +: 2] <= ~x[1:0]; q.h[3 -: 2] <= x[1:0]; end assign a = q;'),
  'SystemVerilog: a bit of a packed array\'s element': sv('always_ff @(posedge clk) begin p <= x; p[k[0]][k[2:1]] <= ~x[0]; end assign a = p;'),
};
for (const [name, source] of Object.entries(DESIGNS)) {
  test(`#10399 a part of a part written: ${name}`, async () => {
    const d = elaborate(compile([source]), 'c');
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
    assert.equal(Object.entries(r.cells).reduce((n, [t, k]) => n + (/^FD/.test(t) ? k : 0), 0), 8);
    // (an array's registers: Yosys's warning of any memory written at constant indices)
    assert.deepEqual(r.warnings.map((w) => w.replace(/ See .*$/, '')), /array of records/.test(name) ? ['Warning: Replacing memory \\r with list of registers.'] : []);
    const same = compareNetlist(d, r, { name });
    assert.equal(same.status, 'pass', JSON.stringify(same, (_, v) => (typeof v === 'bigint' ? String(v) : v)).slice(0, 400));
    assert.doesNotMatch(synthesisInput(d).text, /:[^\]\n]*\]\[/, 'one select of the whole');
  });
}

test('#10399 an index past its field writes nothing, neither in the field beside it (IEEE 1800-2017 11.5.1)', () => {
  // q after q <= 0 and the write, for k from 0 to 7, worked out by hand (the synthesis input simulated; the source: #10400)
  const NOTHING = Array(4).fill('00000000');
  for (const [write, want] of [
    ['q.l[k] <= 1;', ['00000001', '00000010', '00000100', '00001000', ...NOTHING]],
    ['q.h[k] <= 1;', ['00010000', '00100000', '01000000', '10000000', ...NOTHING]],
    ['p[k[2]][k[1:0]] <= 1;', ['00000001', '00000010', '00000100', '00001000', '00010000', '00100000', '01000000', '10000000']],
    // (constant ones; the slices': test/part-of-part-forms.test.js, by Yosys)
    ['q.l[7] <= 1;', Array(8).fill('00000000')],
    ['q.h[-1] <= 1;', Array(8).fill('00000000')],
    ['p[0][7] <= 1;', Array(8).fill('00000000')],
  ]) {
    const v = write[0], source = sv(`always_ff @(posedge clk) begin ${v} <= 0; ${write} end assign a = ${v};`);
    const tb = { path: 'tb.v', text: `module tb;
  reg clk = 0; reg [2:0] k; wire [7:0] a; integer i;
  c u(.clk(clk), .k(k), .x(8'h00), .a(a));
  initial for (i = 0; i < 8; i = i + 1) begin k = i; #1 clk = 1; #1 clk = 0; #1 $display("%b", a); end
endmodule
` };
    const r = simulate([{ path: 'c.v', text: synthesisInput(elaborate(compile([source]), 'c')).text }, tb], 'tb');
    assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
    assert.deepEqual(r.sim.log.map((l) => l.text), want, write);
  }
});

test('#10399 a bit of a memory\'s word, or of a vector: written as before', () => {
  const text = synthesisInput(elaborate(compile([{ path: 'c.sv', text: 'module c(input logic clk, input logic [1:0] k, input logic x, output logic [3:0] a); logic [3:0] m [0:3], v; always_ff @(posedge clk) begin m[k][k] <= x; v[k] <= x; v[1:0] <= {x, x}; end assign a = m[0] ^ v; endmodule' }]), 'c')).text;
  assert.match(text, /m\[k\]\[k\] <= x;/);
  assert.match(text, /v\[k\] <= x;/);
  assert.match(text, /v\[1:0\] <= /);
});
