// The order of a vector aggregate's named choices (#9727, #9777): an aggregate qualified by an unconstrained vector type takes
// its direction from the type's index subtype, natural, which rises: its least choice is the leftmost, whatever the order
// they are written in and the direction of a range among them (IEEE 1076-2002 7.3.2, array aggregates); one given to a vector takes that
// vector's range. The values worked out by hand from that rule; the VHDL and its translation to Verilog, both simulated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';

const entity = (range, expr) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity e is port (a, b : in std_logic; y : out std_logic_vector(${range})); end e;
architecture r of e is
begin
  y <= ${expr};
end r;`;
/** y's bits, from its leftmost, with a = 1 and b = 0; no error. */
function value(path, text, n) {
  const tb = `module tb; reg a = 1, b = 0; wire [${n - 1}:0] y; e dut (.a(a), .b(b), .y(y)); initial begin #10 $display("%b", y); $finish; end endmodule`;
  const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual(r.errors, [], text);
  return r.sim.log.map((l) => String(l.text).trim()).find((x) => /^[01xz]+$/.test(x));
}
const CASES = [
  // qualified: the least choice on the left
  ['1 downto 0', "std_logic_vector'(1 => a, 0 => b)", '01'],
  ['1 downto 0', "std_logic_vector'(0 => b, 1 => a)", '01'],
  ['0 to 1', "std_logic_vector'(1 => a, 0 => b)", '01'],
  ['1 downto 0', "std_logic_vector(unsigned'(1 => a, 0 => b))", '01'],
  ['3 downto 0', "std_logic_vector(resize(unsigned'(1 => a, 0 => b), 4))", '0001'],
  ['3 downto 0', "std_logic_vector'(3 downto 2 => a, 1 downto 0 => b)", '0011'],
  ['2 downto 0', "std_logic_vector'(5 => a, 4 downto 3 => b)", '001'],
  // a vector's own range
  ['1 downto 0', '(1 => a, 0 => b)', '10'],
  ['0 to 1', '(1 => a, 0 => b)', '01'],
  ['3 downto 0', '(3 => a, others => b)', '1000'],
  ['0 to 3', '(0 => a, others => b)', '1000'],
  ['0 to 3', "(1 to 2 => a, others => '0')", '0110'],
  ['0 to 3', "(1 downto 0 => a, others => '0')", '1100'],
];

test('#9727 a named aggregate\'s order in VHDL: its type\'s direction when qualified, its target\'s when given to a vector', () => {
  for (const [range, expr, want] of CASES) assert.equal(value('e.vhd', entity(range, expr), want.length), want, `${range}: ${expr}`);
});

test('#9777 its translation to Verilog gives the same bits', () => {
  for (const [range, expr, want] of CASES) {
    const t = translateSource(entity(range, expr), { path: 'e.vhd', to: 'verilog' });
    assert.deepEqual([t.ok, t.errors ?? []], [true, []], expr);
    assert.equal(value('e.v', t.text, want.length), want, `${range}: ${expr}: ${t.text}`);
  }
});
