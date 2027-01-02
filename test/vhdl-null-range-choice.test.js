// A null range as a VHDL case's choice, 3 to 1 or 1 downto 3, covers no value (IEEE 1076-1993 3.1, 8.8; #12263): it was taken as 1 to 3, in the
// simulation and in the synthesis. The expected values are GHDL's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { flowFrontEnd } from '../core/synth-front.js';

const vhdl = (text, vhdl2008 = false) => [{ path: 't.vhd', lang: 'vhdl', text, vhdl2008 }];
function notes(sources, top = 'tb') {
  const r = simulate(sources, top, { until: 1e7 });
  assert.deepEqual([(r.errors ?? []).map(e => e.message), r.design.diags.map(d => d.message)], [[], []]);
  return r.sim.log.map(l => l.text.trim());
}
function run(text, vhdl2008) {
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: vhdl(text, vhdl2008), lint: false }).diags.map(d => `${d.line}: ${d.message}`), []);
  return notes(vhdl(text, vhdl2008));
}
const bench = (decls, body) => `entity tb is end;\narchitecture a of tb is ${decls} begin\n${body}\nend;`;
const values = (choice, decls = '') => run(bench(decls, `process variable r : integer; begin for i in 0 to 4 loop case i is when 0 => r := 0; when ${choice} => r := 1; when others => r := 9; end case; report integer'image(r); end loop; wait; end process;`)).join('');

test('#12263 a null range covers no value, upwards, downwards, by a subtype\'s range and by constants; any other as before', () => {
  for (const [choice, want] of [['3 to 1', '09999'], ['1 downto 3', '09999'], ['3 to 1 | 2', '09199'], ['30 to -5', '09999'], ['1 to 3', '01119'], ['3 downto 1', '01119'], ['2 to 2', '09199'], ['2 downto 2', '09199']]) assert.equal(values(choice), want, choice);
  const decls = 'constant k : integer := 3; subtype n is integer range 1 to 3; type t is array (3 to 1) of bit; signal s : t; type w is array (1 to 3) of bit; signal v : w;';
  for (const [choice, want] of [['n range k to 1', '09999'], ['k to k - 1', '09999'], ['k - 2 to k', '01119'], ["s'range", '09999'], ["v'range", '01119'], ["v'reverse_range", '01119']]) assert.equal(values(choice, decls), want, choice);
});

test('#12263 an enumeration\'s, a character\'s and a boolean\'s, in with … select, in a constant\'s function and in case … generate', () => {
  assert.deepEqual(run(bench('type e is (p, q, v, w);', `process variable x : e; variable r : integer; begin for i in 0 to 3 loop x := e'val(i); case x is when w to q => r := 1; when p => r := 2; when others => r := 3; end case; report integer'image(r); end loop;
case character'('b') is when 'c' to 'a' => report "in"; when others => report "out"; end case; case boolean'(true) is when true to false => report "null"; when true => report "true"; when false => report "false"; end case; wait; end process;`)), ['2', '3', '3', '3', 'out', 'true']);
  assert.deepEqual(run(bench('signal s : integer range 0 to 7 := 2; signal q : integer;', "with s select q <= 1 when 3 to 1, 2 when 2, 3 when others;\nprocess begin wait for 1 ns; report integer'image(q); wait; end process;")), ['2']);
  assert.deepEqual(run(bench('function f(i : integer) return integer is begin case i is when 3 to 1 => return 1; when others => return 2; end case; end; constant k : integer := f(2);', "process begin report integer'image(k) & integer'image(f(3)); wait; end process;")), ['22']);
  assert.deepEqual(run(bench('constant k : integer := 2; signal q : integer := 0;', "g : case k generate when 3 to 1 => q <= 1; when 1 downto 3 => q <= 4; when 2 => q <= 2; when others => q <= 3; end generate;\nprocess begin wait for 1 ns; report integer'image(q); wait; end process;"), true), ['2']);
});

test('#12263 what such a choice would do is still checked, and an aggregate\'s null range gives no element, as before', () => {
  const bad = bench('', 'process variable r : integer; begin case 2 is when 3 to 1 => r := nothing; when others => null; end case; wait; end process;');
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: vhdl(bad), lint: false }).diags.map(d => d.message), ["'nothing' is not declared"]);
  assert.deepEqual(run(bench("type t is array (0 to 3) of integer; constant k : t := (3 to 1 => 7, 0 => 1, others => 5); constant s : string(1 to 4) := (3 to 1 => 'x', others => '.'); constant u : bit_vector := (3 to 1 => '1');",
    "process begin report integer'image(k(2)) & s & integer'image(u'length); wait; end process;")), ['5....0']);
});

test('#12263 the synthesis gives the same: beside others, alone with others, and in a case of every value', () => {
  const design = `entity t is port (s : in integer range 0 to 7; a, b, c : out integer range 0 to 15); end;
architecture a of t is begin process (s) begin case s is when 3 to 1 => a <= 1; when 4 => a <= 4; when 5 to 7 => a <= 5; when others => a <= 9; end case; case s is when 3 to 1 => b <= 1; when others => b <= s; end case;
case s is when 7 downto 4 => c <= 1; when 1 downto 3 => c <= 2; when 0 to 3 => c <= 3; end case; end process; end;`;
  const f = flowFrontEnd(vhdl(design), 't');
  assert.deepEqual([f.errors, f.warnings ?? []], [[], []]);
  const got = notes([{ path: 't.v', lang: 'verilog', text: `${f.input().text}\nmodule tb; reg [2:0] s; wire [3:0] a, b, c; integer i; t u(.s(s), .a(a), .b(b), .c(c)); initial for (i = 0; i < 8; i = i + 1) begin s = i; #1 $display("%0d %0d %0d", a, b, c); end endmodule` }]);
  const want = run(`${design}\n${bench('signal s : integer range 0 to 7; signal a, b, c : integer range 0 to 15;', "u : entity work.t port map (s, a, b, c);\nprocess begin for i in 0 to 7 loop s <= i; wait for 1 ns; report integer'image(a) & \" \" & integer'image(b) & \" \" & integer'image(c); end loop; wait; end process;")}`);
  assert.deepEqual(want, ['9 0 3', '9 1 3', '9 2 3', '9 3 3', '4 4 1', '5 5 1', '5 6 1', '5 7 1']);
  assert.deepEqual(got, want);
});
