// An expression cut to a number of bits in the Verilog of a VHDL unit (#11675): a function of the module's or a part-select, never SystemVerilog's
// size cast. The text, its values beside the VHDL's, and Yosys, which reads a .v as Verilog. Random expressions: translate-widths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const INPUTS = [[200, 100], [3, 0], [0, 255], [90, 7]];
const unit = (decls, body) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (N : positive := 9); port (a, b : in unsigned(7 downto 0); z : out std_logic_vector(7 downto 0)); end;
architecture r of t is ${decls} begin ${body} end;`;
function valuesOf(path, text) {
  const lib = compile([{ path, text }]), design = elaborate(lib, 't'), sim = new Simulator(design, {}), port = Object.fromEntries(design.top.ports.map((p) => [p.name, p.sig]));
  const messages = [...lib.errors, ...design.diags, ...designChecks(lib, elaborate(lib, 't'))].filter((m) => m.severity !== 'info').map((m) => m.message);
  return [messages, INPUTS.map(([a, b], i) => {
    sim.force(port.a, V.fromInt(BigInt(a), 8, false));
    sim.force(port.b, V.fromInt(BigInt(b), 8, false));
    sim.run((i + 1) * 1000);
    return Number(BigInt(`0b${V.toBin(port.z.val)}`));
  })];
}
// [the form, its declarations, its statements, what its Verilog has, z for each input, worked out by hand]
const CASES = [
  ['a sum in a concatenation', '', 'z <= std_logic_vector(resize(a - b, 4)) & "0011";', /assign z = \{low_4\(a - b\), 4'b0011\};/, [67, 51, 19, 51]],
  ['one bit', '', 'z <= "0000000" & std_logic_vector(resize(a - b, 1));', /low_1 = value\[0\];/, [0, 1, 1, 1]],
  ['a sum shifted: its carry is not in it', '', 'z <= std_logic_vector(resize(shift_right(a + b, 1), 6)) & "00";', /low_6\(\$unsigned\(a \+ b >> 1\)\)/, [88, 4, 252, 192]],
  ['a signed one made longer', 'signal q : signed(11 downto 0);', 'q <= resize(signed(a) + signed(b), 12); z <= std_logic_vector(q(11 downto 4));', /q = low_12_signed\(\$signed\(/, [2, 0, 255, 6]],
  ['a constant and an initial value', 'constant K : unsigned(7 downto 0) := to_unsigned(N * 30, 8); signal r : unsigned(7 downto 0) := to_unsigned(N * 5, 8);', 'z <= std_logic_vector(K + r + a + b);', /localparam \[7:0\] K = low_8_signed\(N \* 30\);/, [103, 62, 58, 156]],
  ['a genvar', '', "g : for i in 0 to 7 generate z(i) <= '1' when a + b = to_unsigned(i + 1, 8) + b else '0'; end generate;", /low_8_signed\(i \+ 1\)/, [0, 4, 0, 0]],
  ['of more than 32 bits', 'signal q : unsigned(39 downto 0);', 'q <= (a & a & a & a & a) + b; z <= std_logic_vector(resize(q - 3, 8));', /function \[7:0\] low_8_of_40\(input \[39:0\] value\);/, [41, 0, 252, 94]],
  ['a name of the unit', 'signal low_4, LOW_4_2 : unsigned(3 downto 0);', 'low_4 <= resize(a - b, 4); LOW_4_2 <= low_4; z <= "0000" & std_logic_vector(LOW_4_2);', /assign low_4 = low_4_3\(a - b\);/, [4, 3, 1, 3]],
];

test('#11675 an expression cut to a number of bits: a function of the module, with the VHDL\'s values, read as Verilog', async () => {
  for (const [name, decls, body, form, want] of CASES) {
    const vhdl = unit(decls, body), { text, errors } = translateSource(vhdl, { path: 't.vhd', to: 'verilog' });
    assert.deepEqual(errors, [], name);
    if (form) assert.match(text, form, name);
    assert.doesNotMatch(text, /\d'\(|\u0001/, name);
    const [messages, values] = valuesOf('t.vhd', vhdl);
    assert.deepEqual([values, valuesOf('t.v', text)], [want, [messages, want]], `${name}: ${text}`);
    await yosysNode(['-q', '-p', 'read_verilog t.v; prep -top t'], { 't.v': text });
  }
});
test('#11675 one function for each width and sign, however many times it is called', () => {
  const { text } = translateSource(unit('', "z <= x\"01\" when a + b > 100 else x\"02\" when a + b > 50 else std_logic_vector(resize(a - b, 4)) & x\"3\";"), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(text.match(/function .*/g), ['function [7:0] low_8(input [31:0] value);', 'function [3:0] low_4(input [31:0] value);']);
  assert.equal(text.match(/low_8\(a \+ b\)/g).length, 2);
});
test('#11675 a loop\'s integer: its bits', () => {
  const { text, errors } = translateSource(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end; architecture s of tb is signal x : unsigned(3 downto 0); begin
process begin for n in 0 to 15 loop x <= to_unsigned(n, 4); wait for 10 ns; end loop; wait; end process; end;`, { path: 'tb.vhd', to: 'verilog' });
  assert.deepEqual(errors, []);
  assert.match(text, /x = \$?\w*\(?n\[3:0\]\)?;/);
  assert.doesNotMatch(text, /function/);
});
test('#11675 no example\'s Verilog has a size cast', () => {
  let count = 0;
  for (const f of readdirSync('examples', { recursive: true }).filter((x) => x.endsWith('.vhd'))) {
    const { text } = translateSource(readFileSync(`examples/${f}`, 'utf8'), { path: f, to: 'verilog' });
    if (text) { count++; assert.doesNotMatch(text, /\d'\(|\u0001/, f); }
  }
  assert.ok(count > 20, `${count} files`);
});
