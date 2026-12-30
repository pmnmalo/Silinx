// A slice, or an element, of an expression that is not a name, in the Verilog of a VHDL unit (#11720): Verilog has a part-select of a name alone, so the
// value is shifted and cut. The values are GHDL 6.1's; the Verilog is read by Yosys, as Verilog, too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const S = 'std_logic_vector', INPUTS = [[200, 3], [0x5a, 6], [0xa5, 0], [255, 7], [1, 4]];
const unit = (body, more = '') => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (N : positive := 12); port (a, b : in unsigned(7 downto 0); y : out ${S}(3 downto 0)); end;
architecture r of t is subtype byte is ${S}(7 downto 0); subtype yb is ${S}(0 to 7); subtype hb is ${S}(10 downto 3); signal p : byte; ${more}
function f(x : unsigned(7 downto 0)) return byte is begin return ${S}(not x); end;
function g(x : unsigned(7 downto 0)) return yb is begin return ${S}(x); end;
function h(x : unsigned(7 downto 0)) return hb is begin return ${S}(x); end;
begin p <= ${S}(a); ${body} end;`;
function valuesOf(path, text) {
  const d = designOf([{ path, text }], 't'), sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((x) => [x.name, x.sig]));
  assert.deepEqual(d.diags.map((x) => x.message), []);
  return INPUTS.map(([a, b], i) => {
    sim.force(port.a, V.fromInt(BigInt(a), 8, false));
    sim.force(port.b, V.fromInt(BigInt(b), 8, false));
    sim.run((i + 1) * 1000);
    return V.toBin(port.y.val);
  }).join(' ');
}
// [the statement, the value given in Verilog, y for each input]
const CASES = [
  ['y <= f(a)(7 downto 4);', 'low_4($unsigned(f(a) >> 4))', '0011 1010 0101 0000 1111'],
  ['y <= f(a)(3 downto 0);', 'low_4(f(a))', '0111 0101 1010 0000 1110'],
  ['y <= g(a)(1 to 4);', 'low_4($unsigned(g(a) >> 3))', '1001 1011 0100 1111 0000'],
  ['y <= h(a)(9 downto 6);', 'low_4($unsigned(h(a) >> 3))', '1001 1011 0100 1111 0000'],
  [`y <= ${S}(resize(a, 12)(7 downto 4));`, "low_4($unsigned({{4{1'b0}}, a} >> 4))", '1100 0101 1010 1111 0000'],
  [`y <= ${S}(shift_right(a, 1)(3 downto 0));`, null, '0100 1101 0010 1111 0000'],
  [`y <= ${S}(resize(signed(a), 12)(11 downto 8));`, null, '1111 0000 1111 1111 0000'],
  [`y <= ${S}(resize(a, 40)(9 downto 6));`, "low_4_of_40($unsigned({{32{1'b0}}, a} >> 6))", '0011 0001 0010 0011 0000'],
  // (an element, its index not constant too)
  ['y <= (others => resize(a, 12)(3));', "{4{low_1($unsigned({{4{1'b0}}, a} >> 3))}}", '1111 1111 0000 1111 0000'],
  ['y <= (others => f(a)(to_integer(b(2 downto 0))));', '{4{low_1($unsigned(f(a) >> b[2:0]))}}', '0000 0000 0000 0000 1111'],
  ['y <= (others => g(a)(to_integer(b(2 downto 0))));', '{4{low_1($unsigned(g(a) >> 7 - b[2:0]))}}', '0000 1111 1111 1111 0000'],
  // (of a name: a part-select, of a slice of it too)
  ['y <= p(7 downto 4)(6 downto 5) & "00";', "{p[6:5], 2'b00}", '1000 1000 0100 1100 0000'],
];

test('#11720 a slice or an element of a function\'s result is shifted and cut, with the VHDL\'s values', async () => {
  for (const [body, form, want] of CASES) {
    const vhdl = unit(body), { text, errors } = translateSource(vhdl, { path: 't.vhd', to: 'verilog' });
    assert.deepEqual(errors, [], body);
    const y = /assign y = (.*);/.exec(text)[1];
    if (form) assert.equal(y, form);
    assert.doesNotMatch(y, /[)}]\[/, body);
    assert.deepEqual([body, valuesOf('t.vhd', vhdl), valuesOf('t.v', text)], [body, want, want]);
    await yosysNode(['-q', '-p', 'read_verilog t.v; prep -top t'], { 't.v': text });
  }
});
test('#11720 one of a width that is a generic\'s is refused, with its line', () => {
  const { errors } = translateSource(unit(`\ny <= ${S}(resize(a, N)(7 downto 4));`), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(errors.map((e) => [e.line, e.message]), [[8, 'a slice of an expression, of a width or bounds not known, cannot be translated to Verilog']]);
});
