// A part of a part written at an index past its part (#10399): nothing written, neither in the parts beside it. The index
// signed and unsigned, narrower than the part, as wide and wider (over 32 bits), a VHDL integer's with negatives, over
// ranges from 0, from a negative and ascending; several variable indices at once, whose places are added: their sum does
// not wrap round to a valid place. Every value of the index, in Yosys's netlist (the compiled simulator), against the bits
// worked out here from the definition.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate } from '../core/compile.js';
import { compileDesign } from '../core/compiled-sim.js';
import { sumWidth } from '../packages/silinx-hdl/src/synth-verilog.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const signed = (w) => (v) => (v >= 2 ** (w - 1) ? v - 2 ** w : v), plain = (v) => v;
// the bits of the whole of the part's w bits from p, the part of n bits from off
const part = (off, n, p, w = 1) => Array.from({ length: w }, (_, i) => p + i).filter((b) => b >= 0 && b < n).map((b) => off + b);
const two = (v) => v === 0 || v === 1;

// [the struct, the index's type, its bits, its value, the write, the bits it writes, the values tried (none: every one)]
const HML = 'struct packed { logic [7:0] h, m, l; } q;';
const SV = {
  'a signed index narrower than the part': [HML, 'signed [2:0]', 3, signed(3), 'q.m[k] <= 1;', (k) => part(8, 8, k)],
  'a signed index as wide as the part needs': [HML, 'signed [3:0]', 4, signed(4), 'q.m[k] <= 1;', (k) => part(8, 8, k)],
  'an unsigned index past the part': [HML, '[3:0]', 4, plain, 'q.m[k] <= 1;', (k) => part(8, 8, k)],
  '+: at a narrow signed index': [HML, 'signed [2:0]', 3, signed(3), "q.m[k +: 2] <= 2'b11;", (k) => part(8, 8, k, 2)],
  '-: at a narrow signed index': [HML, 'signed [2:0]', 3, signed(3), "q.m[k -: 2] <= 2'b11;", (k) => part(8, 8, k - 1, 2)],
  '+: at a wider signed index': [HML, 'signed [3:0]', 4, signed(4), "q.m[k +: 2] <= 2'b11;", (k) => part(8, 8, k, 2)],
  '-: at a wider signed index': [HML, 'signed [3:0]', 4, signed(4), "q.m[k -: 2] <= 2'b11;", (k) => part(8, 8, k - 1, 2)],
  'an ascending part': ['struct packed { logic [7:0] h; logic [0:7] m; logic [7:0] l; } q;', 'signed [3:0]', 4, signed(4), 'q.m[k] <= 1;', (k) => part(8, 8, 7 - k)],
  'a part from a negative bound': ['struct packed { logic [7:0] h; logic [5:-2] m; logic [7:0] l; } q;', 'signed [2:0]', 3, signed(3), 'q.m[k] <= 1;', (k) => part(8, 8, k + 2)],
  'an index of 40 bits': [HML, '[39:0]', 40, plain, 'q.m[k] <= 1;', (k) => part(8, 8, k), [0, 7, 8, 2 ** 32, 2 ** 32 + 3, 2 ** 39]],
  'three variable indices, signed': ['struct packed { logic [3:0] h; logic [1:0][1:0][3:0] p; logic [3:0] l; } q;', '[6:0]', 7, plain, 'q.p[$signed(k[1:0])][$signed(k[3:2])][$signed(k[6:4])] <= 1;',
    (k) => (two(k & 3) && two((k >> 2) & 3) ? part(4 + 8 * (k & 3) + 4 * ((k >> 2) & 3), 4, signed(3)(k >> 4)) : [])],
};
// (an array of arrays in a record: its element 0 at the bottom)
const REC = 'type rec is record h, m, l : std_logic_vector(7 downto 0); end record;';
const arrays = (n) => `type t1 is array (0 to 1) of std_logic_vector(3 downto 0);${Array.from({ length: n - 1 }, (_, i) => ` type t${i + 2} is array (0 to 1) of t${i + 1};`).join('')} type rec is record h : std_logic_vector(3 downto 0); p : t${n}; l : std_logic_vector(3 downto 0); end record;`;
const bits = (range) => `type arr is array (integer range <>) of std_logic; type rec is record h : std_logic_vector(7 downto 0); m : arr(${range}); l : std_logic_vector(7 downto 0); end record;`;
const EVERY = { m: "q.m(i) <= '0';", 1: 'q.p(i) <= x"0";', 3: 'for j in 0 to 1 loop for n in 0 to 1 loop q.p(i)(j)(n) <= x"0"; end loop; end loop;' };
const READ = { m: 'g : for i in 0 to 7 generate a(8 + i) <= q.m(FROM); end generate;', 1: 'g : for i in 0 to 1 generate a(4 + 4 * i + 3 downto 4 + 4 * i) <= q.p(i); end generate;',
  3: 'g : for i in 0 to 1 generate g1 : for j in 0 to 1 generate g2 : for n in 0 to 1 generate a(4 + 16 * i + 8 * j + 4 * n + 3 downto 4 + 16 * i + 8 * j + 4 * n) <= q.p(i)(j)(n); end generate; end generate; end generate;' };
const VHDL = {
  'an integer with negatives': [REC, 'm', '-4 to 3', "q.m(k) <= '1';", (k) => part(8, 8, k), 24, 'i'],
  'a wider integer with negatives': [REC, 'm', '-8 to 7', "q.m(k) <= '1';", (k) => part(8, 8, k), 24, 'i'],
  'a part from a negative bound': [bits('3 downto -4'), 'm', '-4 to 3', "q.m(k) <= '1';", (k) => part(8, 8, k + 4), 24, 'i - 4'],
  'an ascending part from a negative bound': [bits('-4 to 3'), 'm', '-8 to 7', "q.m(k) <= '1';", (k) => part(8, 8, 3 - k), 24, '3 - i'],
  'an element of an array in a record': [arrays(1), 1, '-4 to 3', 'q.p(k) <= x"f";', (k) => (two(k) ? part(4 + 4 * k, 4, 0, 4) : []), 16],
  'four variable indices': [arrays(3), 3, '-8 to 7', "q.p(k)(k)(k)(k) <= '1';", (k) => (two(k) ? part(4 + 28 * k, 4, k) : []), 40],
};

async function check(source, values, value, want, partly) {
  const d = elaborate(compile([source]), 'c');
  assert.deepEqual(d.diags.map((e) => e.message), []);
  const sim = await compileDesign(d, { run: yosysNode });
  assert.deepEqual(sim.warnings, []);
  for (const k of values) {
    sim.set('k', k < 2 ** 31 ? k : BigInt(k));
    sim.cycle(1);
    const written = want(value(k)), got = Number(sim.get('a'));
    // (a part-select partly past its part: its bits in it, or none, #10400)
    if (partly && written.length === 1 && got === 0) continue;
    assert.equal(got, written.reduce((a, b) => a + 2 ** b, 0), `k = ${value(k)}`);
  }
}
for (const [name, [decl, type, w, value, write, want, values]] of Object.entries(SV)) {
  test(`#10399 SystemVerilog, ${name}: past its part nothing is written`, () => check({ path: 'c.sv', text: `module c(input logic clk, input logic ${type} k, output logic [23:0] a);
  ${decl}
  always_ff @(posedge clk) begin q <= 0; ${write} end
  assign a = 24'(q);
endmodule
` }, values ?? Array.from({ length: 2 ** w }, (_, i) => i), value, want, /[+-]:/.test(write)));
}
for (const [name, [types, field, range, write, want, width, from]] of Object.entries(VHDL)) {
  const w = range === '-4 to 3' ? 3 : 4, end = field === 'm' ? 8 : 4;
  test(`#10399 VHDL, ${name}: past its part nothing is written`, () => check({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
entity c is port (clk : in std_logic; k : in integer range ${range}; a : out std_logic_vector(${width - 1} downto 0)); end;
architecture rtl of c is
  ${types}
  signal q : rec;
begin
  process (clk) begin
    if rising_edge(clk) then
      q.h <= (others => '0'); q.l <= (others => '0');
      for i in ${field === 'm' ? "q.m'range" : '0 to 1'} loop ${EVERY[field]} end loop;
      ${write}
    end if;
  end process;
  a(${width - 1} downto ${width - end}) <= q.h;
  a(${end - 1} downto 0) <= q.l;
  ${READ[field].replace('FROM', from)}
end;
` }, Array.from({ length: 2 ** w }, (_, i) => i), signed(w), want, false));
}

test('#10399 the width of a sum of places holds all of them past the whole, and a constant: it cannot wrap round', () => {
  for (const full of [2, 3, 8, 24, 31, 32, 33, 1000]) {
    for (let terms = 0; terms < 12; terms++) {
      // (terms + 1 positions of `full` each, and the constant part of a place, under `full`)
      assert.ok((terms + 1) * full + full - 1 < 2 ** sumWidth(full, terms), `${terms + 1} positions in ${full} bits`);
    }
  }
});
