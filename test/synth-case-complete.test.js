// A VHDL case with no others that chooses every value of an enumeration, or of an integer's range, fewer than its code has (#11890): what it
// gives is given on every path. Yosys saw one more path in the codes left over: a latch of it, with a warning, and a wrong circuit where a
// variable was read after it. Yosys's netlist as the simulator, with no latch and no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const design = (decl, body) => ({ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (clk, a, b, c : in std_logic; s : in std_logic_vector(1 downto 0); y : out std_logic); end;
architecture r of t is
  type three is (p, q, r); type four is (p4, q4, r4, t4); type five is (e0, e1, e2, e3, e4); subtype some is four range p4 to r4;
  type pair is record st : three; n : std_logic; end record;
  ${decl}
begin
  ${body}
end;
` });
const latches = cells => Object.entries(cells).reduce((n, [k, v]) => n + (/^LD/.test(k) ? v : 0), 0);
const from = (p, q, r) => `e <= ${p} when s = "00" else ${q} when s = "01" else ${r};`;
const E3 = from('p', 'q', 'r');
const read = (sel, [p, q, r]) => `process (all) variable v : std_logic; begin
    case ${sel} is when ${p} => v := a; when ${q} => v := b; when ${r} => v := '1'; end case; y <= v; end process;`;
// the borders of a complete case: enumerations of 1 to 8 values and their subtypes, integers' ranges, choices that no circuit has
function borders() {
  const N = n => Array.from({ length: n }, (_, i) => `e${i}`), all = {};
  const given = (sel, choices) => `process (all) variable v : std_logic; begin case ${sel} is ${choices.map((c, i) => `when ${c} => v := ${['a', 'c', "'0'", "'1'", 'b', 'not a', 'not c', 'a xor c'][i]};`).join(' ')} end case; y <= v; end process;`;
  const at = k => `to_integer(unsigned(std_logic_vector'(c & s))) mod ${k}`;
  for (const n of [1, 2, 3, 4, 5, 7, 8]) all[`an enumeration of ${n}`] = [`type k is (${N(n).join(', ')}); signal e : k;`, `e <= k'val(${at(n)}); ${given('e', N(n))}`];
  for (const [range, from, to] of [['e2 to e5', 2, 5], ['e3 downto e0', 0, 3]]) {
    all[`an enumeration's subtype ${range}`] = [`type k is (${N(8).join(', ')}); subtype u is k range ${range}; signal e : u;`, `e <= k'val(${from} + ${at(4)}); ${given('e', N(8).slice(from, to + 1))}`];
  }
  for (const [lo, hi] of [[0, 0], [0, 3], [1, 4], [-2, 1], [0, 7], [4, 7]]) {
    all[`an integer of ${lo} to ${hi}`] = [`signal e : integer range ${lo} to ${hi};`, `e <= ${lo} + ${at(hi - lo + 1)}; ${given('e', Array.from({ length: hi - lo + 1 }, (_, i) => lo + i))}`];
  }
  const two = ['"00"', '"01"', '"10"', '"11"'];
  all["bits with a choice of 'X'"] = ['', given('s', [...two, '"XX"'])];
  const m = 'signal m : std_logic_vector(3 downto 0);';   // (an operation on a slice: Yosys sees its width by the cast alone)
  all["an operation with a choice of 'X'"] = [m, `m <= c & b & s; ${given('s xor m(3 downto 2)', [...two, '"XX"'])}`];
  all["an operation, 'Z' beside a value"] = [m, `m <= c & b & s; ${given('s and m(3 downto 2)', ['"00" | "ZZ"', '"01"', '"10"', '"11" | "--"'])}`];
  return all;
}
const COMPLETE = {
  'a variable read after it': ['signal e : three;', `${E3} ${read('e', ['p', 'q', 'r'])}`],
  'a signal, nothing read': ['signal e : three;', `${E3} process (all) begin case e is when p => y <= a; when q => y <= b; when r => y <= c; end case; end process;`],
  'the next state of a state machine': ['signal e, n : three;', `process (clk) begin if rising_edge(clk) then e <= n; end if; end process;
  process (all) begin case e is when p => if a = '1' then n <= q; else n <= p; end if; when q => n <= r; when r => n <= p; end case; end process;
  y <= '1' when e = r else '0';`],
  'a state machine of one process': ['signal e : three;', `process (clk) begin if rising_edge(clk) then
    case e is when p => if a = '1' then e <= q; end if; when q => e <= r; when r => e <= p; end case; end if; end process; y <= '1' when e = r else '0';`],
  'five values, two of them of one choice': ['signal e : five;', `e <= e0 when s = "00" else e1 when s = "01" else e2 when s = "10" else e3 when a = '1' else e4;
  process (all) variable v : std_logic; begin case e is when e0 => v := a; when e1 => v := b; when e2 => v := '1'; when e3 | e4 => v := c; end case; y <= v; end process;`],
  "an enumeration's subtype": ['signal e : some;', `${from('p4', 'q4', 'r4')} ${read('e', ['p4', 'q4', 'r4'])}`],
  "an integer's range": ['signal e : integer range 0 to 2;', `${from('0', '1', '2')} ${read('e', ['0', '1', '2'])}`],
  'one with negative values': ['signal e : integer range -1 to 1;', `${from('-1', '0', '1')} ${read('e', ['1', '0', '-1'])}`],
  'ranges as choices': ['signal e : integer range 0 to 6;', `${from('0', '2', '6')} ${read('e', ['0', '1 to 3', '6 downto 4'])}`],
  // choices written as ranges are a chain of ifs, whose end Yosys sees even where every code is a value (#12041)
  'ranges of a type with a value for every code': ['signal e : four;', `e <= p4 when s = "00" else q4 when s = "01" else r4 when s = "10" else t4;
  process (all) variable v : std_logic; begin case e is when p4 to q4 => v := a; when r4 to t4 => v := '1'; end case; y <= v; end process;`],
  "a boolean's range": ['signal e : boolean;', `e <= a = b; process (all) variable v : std_logic; begin case e is when false to false => v := c; when true => v := '1'; end case; y <= v; end process;`],
  'a slice': ['signal m : std_logic_vector(3 downto 0);', `m <= c & b & s; process (all) variable v : std_logic; begin
    case m(2 downto 1) is when "00" => v := a; when "01" => v := c; when "10" => v := '0'; when "11" => v := '1'; end case; y <= v; end process;`],
  ...borders(),
  "a record's field": ['signal m : pair;', `m.st <= p when s = "00" else q when s = "01" else r; m.n <= c; ${read('m.st', ['p', 'q', 'r'])}`],
  // an operation on a part of a vector: Yosys does not see its width, nor that four choices are all its values
  'an operation on slices': ['signal m : bit_vector(3 downto 0);', `m <= to_bitvector(c & b & s); process (all) variable v : std_logic; begin
    case m(1 downto 0) and m(3 downto 2) is when "00" => v := a; when "01" => v := c; when "10" => v := '0'; when "11" => v := '1'; end case; y <= v; end process;`],
  'an operation on slices of std_logic_vector': ['signal m : std_logic_vector(3 downto 0);', `m <= c & b & s; process (all) variable v : std_logic; begin
    case m(1 downto 0) xor m(3 downto 2) is when "00" => v := a; when "01" => v := c; when "10" => v := '0'; when "11" => v := '1'; end case; y <= v; end process;`],
  "a function's result": ['signal e : three; function nxt(x : three) return three is begin if x = p then return q; elsif x = q then return r; else return p; end if; end;', `${E3} ${read('nxt(e)', ['p', 'q', 'r'])}`],
  'a case within a case': ['signal e : three;', `${E3} process (all) variable v : std_logic; begin case e is when p => v := a;
    when q => case e is when p => v := c; when q => v := b; when r => v := '0'; end case; when r => v := '1'; end case; y <= v; end process;`],
};
for (const [name, [decl, body]] of Object.entries(COMPLETE)) {
  test(`#11890 a case complete by its type has no latch: ${name}`, { timeout: 120000 }, async () => {
    const r = await diffSynth({ name: 't', sources: [design(decl, body)], top: 't', sim: { cycles: 200 }, seed: 1 });
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells), r.warnings], ['pass', null, 0, []]);
  });
}

test('#11890 a choice that gives nothing is a latch still, with its warning', { timeout: 120000 }, async () => {
  const r = await diffSynth({ name: 't', sources: [design('signal e : three;', `${E3} process (all) begin case e is when p => y <= a; when q => null; when r => y <= '1'; end case; end process;`)],
    top: 't', sim: { cycles: 1 }, seed: 1 });
  assert.equal(latches(r.cells), 1);
  assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(\w+)'/.exec(w)?.[1] ?? w), ['y']);
});

test("#12055 a choice of 'X' stands for no value: a case with one value not chosen is a latch still", { timeout: 120000 }, async () => {
  const r = await diffSynth({ name: 't', sources: [design('signal m : std_logic_vector(3 downto 0);', `m <= c & b & s; process (all) begin case s and m(3 downto 2) is when "00" => y <= a; when "01" => y <= c; when "10" => y <= '0'; when "XX" => y <= '1'; end case; end process;`)],
    top: 't', sim: { cycles: 1 }, seed: 1 });
  assert.equal(latches(r.cells), 1);
  assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(\w+)'/.exec(w)?.[1] ?? w), ['y']);
});

test('#11890 the last choice is the default only where every value of the type is chosen', () => {
  const text = (decl, choices, sel = 'e') => toVerilog(designOf([design(decl, `process (all) begin case ${sel} is ${choices} end case; end process;`)], 't')).text;
  const given = t => /default: begin\n\s+y /.test(t);
  assert.ok(given(text('signal e : three;', 'when p => y <= a; when q => y <= b; when r => y <= c;')));
  // every code a value: as it was
  assert.ok(!given(text('signal e : four;', 'when p4 => y <= a; when q4 => y <= b; when r4 => y <= c; when t4 => y <= a;')));
  assert.ok(!given(text('signal e : boolean;', 'when true => y <= a; when false => y <= b;')));
  // so too with any other selector (#12041: T80's instruction bits, a default more and its register file was no longer LUT RAM)
  const bits = `when "00" => y <= a; when "01" => y <= b; when "10" => y <= c; when "11" => y <= a;`;
  for (const [decl, sel] of [['', 's and (a & b)'], ['signal m : std_logic_vector(3 downto 0);', 'm(2 downto 1)'], ['signal m : std_logic_vector(3 downto 0);', 'm(3 downto 2) xor m(1 downto 0)'],
    ['function f(x : std_logic_vector) return std_logic_vector is begin return not x; end;', 'f(s)']]) assert.ok(!given(text(decl, bits, sel)), sel);
  assert.ok(!given(text('signal m : std_logic_vector(3 downto 0);', "when '0' => y <= a; when '1' => y <= b;", 'm(2)')));
  // a value not chosen (an error of VHDL's, #11789, not told yet), a type with no range, a vector: as they were
  assert.ok(!given(text('signal e : three;', 'when p => y <= a; when q => y <= b;')));
  assert.ok(!given(text('signal e : integer range 0 to 5;', 'when 0 => y <= a; when 2 => y <= b; when 5 => y <= c;')));
  assert.ok(!given(text('signal e : integer;', 'when 0 => y <= a; when 1 => y <= b;')));
  assert.ok(!given(text('', 'when "00" => y <= a; when "01" => y <= b; when "10" => y <= c;', 's')));
  assert.ok(!given(text('', 'when "00" => y <= a; when "01" => y <= b; when "10" => y <= c;', 's and (a & b)')));
  assert.ok(!given(text('', 'when "00" => y <= a; when "01" => y <= b; when "10" => y <= c; when "11" => y <= a;', 's')));
  // others written: its own statements
  assert.match(text('signal e : three;', 'when p => y <= a; when q => y <= b; when others => y <= c;'), /default: begin\n\s+y <?= c;/);
});

test('#12041 a register file whose address a complete case gives, of a slice, is distributed RAM', { timeout: 120000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (clk, we : in std_logic; ir, d : in std_logic_vector(7 downto 0); y, z : out std_logic_vector(7 downto 0)); end;
architecture r of t is type rf is array (0 to 7) of std_logic_vector(7 downto 0); signal regs : rf; signal ra : std_logic_vector(2 downto 0);
begin
  process (all) begin case ir(4 downto 3) is when "00" => ra <= ir(2 downto 0); when "01" => ra <= "00" & ir(5); when "10" => ra <= ir(7 downto 5); when "11" => ra <= "111"; end case; end process;
  process (clk) begin if rising_edge(clk) then if we = '1' then regs(to_integer(unsigned(ra))) <= d; end if; end if; end process;
  y <= regs(to_integer(unsigned(ra))); z <= regs(to_integer(unsigned(ir(2 downto 0))));
end;`;
  const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 200 }, seed: 1 });
  assert.deepEqual([r.status, r.reason ?? null, r.cells.RAM16X1D, Object.keys(r.cells).some(c => /^(FD|LD)/.test(c)), r.warnings], ['pass', null, 8, false, []]);
});
