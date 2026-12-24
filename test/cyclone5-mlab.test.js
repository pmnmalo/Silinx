// The Cyclone V's small arrays with start values (#10492, packages/silinx-fpga/src/cyclone5-mlab.js): an MLAB starts at 0,
// so an array that starts all at 0 goes into MLABs, not into flip-flops; one that starts otherwise stays in flip-flops,
// with a warning that says why. The cells, the exact warnings, and each netlist simulated from power-up against its source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { MISTRAL } from '../packages/silinx-fpga/src/open-flow-mistral.js';
import { markStarts, mlabScript } from '../packages/silinx-fpga/src/cyclone5-mlab.js';

const lut = (n) => { const p = 'ABCDEF'.slice(0, n).split(''); return `module MISTRAL_ALUT${n}(input ${p.join(', ')}, output Q); parameter [${2 ** n - 1}:0] LUT = 0; assign Q = LUT >> {${p.reverse().join(', ')}}; endmodule`; };
// the cells, as Yosys's intel_alm models them; the MLAB starts at 0
const CELLS = `${[2, 3, 4, 5, 6].map(lut).join('\n')}
module MISTRAL_ALUT_ARITH(input A, B, C, D0, D1, CI, output SO, CO);
  parameter [15:0] LUT0 = 0; parameter [15:0] LUT1 = 0;
  wire x = LUT0 >> {D0, C, B, A}, y = LUT1 >> {D1, C, B, A};
  assign {CO, SO} = {1'b0, x} + {1'b0, ~y} + {1'b0, CI};
endmodule
module MISTRAL_NOT(input A, output Q); assign Q = ~A; endmodule
module MISTRAL_IB(input PAD, output O); assign O = PAD; endmodule
module MISTRAL_OB(output PAD, input I); assign PAD = I; endmodule
module MISTRAL_CLKBUF(input A, output Q); assign Q = A; endmodule
module MISTRAL_FF(input DATAIN, CLK, ACLR, ENA, SCLR, SLOAD, SDATA, output reg Q);
  initial Q = 0;
  always @(posedge CLK or negedge ACLR) if (!ACLR) Q <= 0; else if (ENA) begin if (SCLR) Q <= 0; else if (SLOAD) Q <= SDATA; else Q <= DATAIN; end
endmodule
module MISTRAL_MLAB(input [4:0] A1ADDR, input A1DATA, A1EN, CLK1, input [4:0] B1ADDR, output B1DATA);
  reg [31:0] mem; initial mem = 0;
  always @(posedge CLK1) if (A1EN) mem[A1ADDR] <= A1DATA;
  assign B1DATA = mem[B1ADDR];
endmodule
`;
// every word read at power-up, some written, every word read again
const TB = (n) => ({ path: 'tb.v', text: `module tb;
  reg clk = 0, we = 0; reg [${n - 1}:0] wa = 0, ra = 0; reg [7:0] d = 0; wire [7:0] q; integer i;
  c u(.clk(clk), .we(we), .wa(wa), .ra(ra), .d(d), .q(q));
  initial begin
    for (i = 0; i < ${2 ** n}; i = i + 1) begin ra = i; #5 $write("%h ", q); end
    we = 1;
    for (i = 0; i < ${2 ** n}; i = i + 3) begin wa = i; d = i * 7 + 1; #5 clk = 1; #5 clk = 0; end
    we = 0;
    for (i = 0; i < ${2 ** n}; i = i + 1) begin ra = i; #5 $write("%h ", q); end
    $display("end");
  end
endmodule
` });
const BITS = 'std_logic_vector(7 downto 0)', INT = 'integer range 0 to 255', ONE = 'integer range 1 to 256';
const TYPES = { [BITS]: ['d', 'M'], [INT]: ['to_integer(unsigned(d))', 'std_logic_vector(to_unsigned(M, 8))'], [ONE]: ['to_integer(unsigned(d)) + 1', 'std_logic_vector(to_unsigned(M - 1, 8))'],
  rec: ['w', 'M.p & bit_of(M.f)'] };
const vhdl = (type, n, start = '') => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk, we : in std_logic; wa, ra : in std_logic_vector(${n - 1} downto 0); d : in std_logic_vector(7 downto 0); q : out std_logic_vector(7 downto 0)); end;
architecture rtl of c is
  type rec is record p : std_logic_vector(6 downto 0); f : boolean; end record;
  type mem is array (0 to ${2 ** n - 1}) of ${type};
  signal m : mem${start};
  signal w : rec;
  function bit_of(b : boolean) return std_logic is begin if b then return '1'; end if; return '0'; end;
begin
  w.p <= d(7 downto 1); w.f <= d(0) = '1';
  process (clk) begin
    if rising_edge(clk) then
      if we = '1' then m(to_integer(unsigned(wa))) <= ${TYPES[type][0]}; end if;
    end if;
  end process;
  q <= ${TYPES[type][1].replaceAll('M', 'm(to_integer(unsigned(ra)))')};
end;
`;
async function build(text) {
  const d = elaborate(compile([{ path: 'c.vhd', text }]), 'c');
  assert.deepEqual(d.diags.map((e) => e.message), []);
  return MISTRAL.synth(synthesisInput(d), { run: yosysNode });
}
function run(sources, n) {
  const r = simulate([...sources, TB(n)], 'tb');
  assert.deepEqual(r.errors.map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join('').split(' ');
}
const why = (bits, end = '') => `the array m, ${bits} bits, is made of flip-flops because of its start values, not of MLABs, which start at 0: start it at 0, or with no value (elements of std_logic_vector)${end}`;
const CLOCK = ', or read it into a register on the clock edge';

const CASES = {
  'integers, their type\'s first value 0': [INT, 5, '', 8, []],
  'integers, 512 of them': [INT, 9, '', 128, []],
  'records, a boolean and bits with no value': ['rec', 5, '', 8, []],
  'a declared start of all 0': [BITS, 5, ' := (others => x"00")', 8, []],
  'bits with no start value, as before': [BITS, 5, '', 8, []],
  'integers from 1': [ONE, 5, '', 0, [why(288)]],
  'one word not 0': [BITS, 5, ' := (3 => x"09", others => x"00")', 0, [why(256)]],
  'one word not 0, an array that an M10K takes': [BITS, 6, ' := (3 => x"09", others => x"00")', 0, [why(512, CLOCK)]]
};
for (const [name, [type, n, start, mlabs, warnings]] of Object.entries(CASES)) {
  test(`#10492 Cyclone V, a small array read asynchronously: ${name}`, async () => {
    const text = vhdl(type, n, start), r = await build(text);
    assert.equal(r.cells.MISTRAL_MLAB ?? 0, mlabs);
    assert.equal(!r.cells.MISTRAL_FF, mlabs > 0, 'no flip-flops beside the MLABs');
    assert.deepEqual(r.warnings, warnings);
    assert.doesNotMatch(r.files['c.json'], /"INIT"/, 'nextpnr-mistral reads no contents');
    const net = run([{ path: 'c_yosys.v', text: r.files['c_yosys.v'] }, { path: 'cells.v', text: CELLS }], n), source = run([{ path: 'c.vhd', text }], n);
    assert.equal(net.length, source.length);
    // (a word that starts unknown, in the source, may be anything)
    source.forEach((v, i) => { if (/^[0-9a-f]+$/.test(v)) assert.equal(net[i], v, `read ${i}`); });
    assert.ok(source.filter((v) => /^[0-9a-f]+$/.test(v)).length > 10);
  });
}

test('#10492 Cyclone V: an array of each kind in one design, one of them a variable, and one written at two places', async () => {
  const text = `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk, we : in std_logic; wa, ra : in std_logic_vector(4 downto 0); d : in std_logic_vector(7 downto 0); q : out std_logic_vector(7 downto 0)); end;
architecture rtl of c is
  type mem is array (0 to 31) of integer range 0 to 255;
  signal zero, two : mem;
  signal some : mem := (4 => 200, others => 0);
  signal o : integer range 0 to 255;
begin
  process (clk)
    variable v : mem := (others => 3);
  begin
    if rising_edge(clk) then
      o <= v(to_integer(unsigned(ra)));
      if we = '1' then
        zero(to_integer(unsigned(wa))) <= to_integer(unsigned(d));
        some(to_integer(unsigned(wa))) <= to_integer(unsigned(d));
        v(to_integer(unsigned(wa))) := to_integer(unsigned(d));
        two(to_integer(unsigned(wa))) <= to_integer(unsigned(d));
        two(to_integer(unsigned(ra))) <= 0;
      end if;
    end if;
  end process;
  q <= std_logic_vector(to_unsigned(zero(to_integer(unsigned(ra))), 8) xor to_unsigned(some(to_integer(unsigned(ra))), 8) xor to_unsigned(o, 8) xor to_unsigned(two(to_integer(unsigned(ra))), 8));
end;
`;
  const r = await build(text);
  assert.equal(r.cells.MISTRAL_MLAB, 8, 'zero alone: two has two writes, which an MLAB has not');
  const end = 'is made of flip-flops because of its start values, not of MLABs, which start at 0: start it at 0, or with no value (elements of std_logic_vector)';
  assert.deepEqual([...r.warnings].sort(), [`a variable's array (c.vhd:11), 256 bits, ${end}`, `the array some, 256 bits, ${end}`]);
});

test('#10492 the arrays marked by their start values, and the script with none', () => {
  const text = 'module c;\n  logic [7:0] a [0:1];\n  (* ram_style = "logic" *) logic signed [3:0] \\u.b  [0:1];\n  logic [7:0] n [0:1];\n  initial begin\n    a[0] = 8\'h0;\n    \\u.b [0] = 4\'b0xx1;\n    \\u.b [1] = 4\'h0;\n  end\nendmodule';
  const r = markStarts(text);
  assert.deepEqual([...r.arrays], [['a', { start: 'zero', bits: 16, at: null }], ['u.b', { start: 'other', bits: 8, at: null }]]);
  assert.equal(r.text.split('\n')[1], '  (* silinx_start = "zero" *) logic [7:0] a [0:1];');
  assert.equal(r.text.split('\n')[2], '  (* silinx_start = "other" *) (* ram_style = "logic" *) logic signed [3:0] \\u.b  [0:1];');
  assert.equal(r.text.split('\n')[3], '  logic [7:0] n [0:1];');
  assert.equal(mlabScript('synth_intel_alm -top c', new Map()), 'synth_intel_alm -top c');
});
