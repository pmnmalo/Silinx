// What a VHDL statement reads, in its Verilog (core/translate-reads.js): a process that reads no signal runs once, at the start (#11671), and
// a bit of a vector is read as the whole is, by a delayed assignment and by an asynchronous load (#11677).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { signalsRead } from '../core/translate-reads.js';
import { translateSource } from '../core/translate.js';

const S = 'std_logic_vector';
const unit = (body, signals = '') => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (c, r : in std_logic; s : in ${S}(3 downto 0); y : out ${S}(7 downto 0)); end;
architecture a of t is\n${signals}\nbegin\n${body}\nend;\n`;
const translated = (vhdl) => translateSource(vhdl, { path: 't.vhd', to: 'verilog' });
/** y after each of the steps { s, c, r }, 10 ns apart, in the VHDL and in its Verilog, the same; its Verilog. */
function check(vhdl, steps, expected) {
  const r = translated(vhdl);
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []]);
  for (const [path, lang, text] of [['t.vhd', 'vhdl', vhdl], ['t.v', 'verilog', r.text]]) {
    const d = designOf([{ path, lang, text }], 't');
    assert.deepEqual([...d.lib.errors, ...d.diags].map((m) => `${m.line}: ${m.message}`), [], lang);
    const sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name.toLowerCase(), p.sig]));
    const got = steps.map((step, i) => {
      for (const [n, v] of Object.entries({ ...(i ? {} : { c: 0, r: 0, s: 0 }), ...step })) sim.force(port[n], V.fromInt(BigInt(v), n === 's' ? 4 : 1, false));
      sim.run((i + 1) * 10000);
      return port.y.val.x ? 'x' : Number(port.y.val.v);
    });
    assert.deepEqual([lang, got, sim.log.map((l) => l.text)], [lang, expected, []]);
  }
  return r.text;
}

test('#11671 a process of constants alone, given to whole signals: an assign each, the only form that XST takes with no warning', () => {
  const two = [{ s: 1 }, { s: 2 }];
  for (const [vhdl, value, ...lines] of [
    [unit('process (s) begin y <= x"24"; end process;'), 36, "assign y = 8'h24;"],
    [unit('y <= k; process (all) begin k <= x"0F"; end process;', `signal k : ${S}(7 downto 0) := x"01";`), 15, "assign k = 8'h0F;"],
    [unit('process (s) begin k <= 9; m <= 3; end process; y <= std_logic_vector(to_unsigned(k + m, 8));', 'signal k, m : integer range 0 to 15;'), 12, 'assign k = 9;', 'assign m = 3;'],
    // (one that goes to an instance's input)
    [`library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in ${S}(7 downto 0); b : out ${S}(7 downto 0)); end;\narchitecture x of inv is begin b <= not a; end;\n${
      unit('process (s) begin k <= x"0F"; end process; u : entity work.inv port map (a => k, b => y);', `signal k : ${S}(7 downto 0);`)}`, 240, "assign k = 8'h0F;"],
  ]) {
    const text = check(vhdl, two, [value, value]);
    for (const l of lines) assert.ok(text.includes(`    ${l}\n`), text);
    assert.doesNotMatch(text, /initial|\breg\b/);
  }
});
test('#11671 constants given to parts of a signal, each bit once: an assign of each part, beside what gives the others', () => {
  const two = [{ s: 1 }, { s: 2 }];
  for (const [body, values, lines, signals = ''] of [
    ['process (s) begin y(7 downto 4) <= x"3"; end process; process (s) begin y(3 downto 0) <= x"C"; end process;', [60, 60], ["assign y[7:4] = 4'b0011;", "assign y[3:0] = 4'b1100;"]],
    ['process (s) begin y(7 downto 1) <= "0010110"; y(0) <= \'1\'; end process;', [45, 45], ["assign y[7:1] = 7'b0010110;", "assign y[0] = 1'b1;"]],
    ["g : for j in 0 to 7 generate process (s) begin y(j) <= '1'; end process; end generate;", [255, 255], ["    assign y[j] = 1'b1;"]],
    // (the other bits from a process: from a reg of its own)
    ['process (s) begin y(7 downto 4) <= x"A"; end process; process (s) begin y(3 downto 0) <= not s; end process;', [174, 173],
      ["assign y[7:4] = 4'b1010;", 'reg [7:0] y_value;', '    y_value[3:0] = ~s;', 'assign y[3:0] = y_value[3:0];']],
    ['process (s) begin k(7 downto 4) <= x"A"; end process; process (s) begin k(1 downto 0) <= s(1 downto 0); k(2) <= s(0); k(3) <= \'0\'; end process; y <= k;', [165, 162],
      ["assign k[7:4] = 4'b1010;", "reg [7:0] k_value = 8'hFF;", 'assign k[3:0] = k_value[3:0];', 'wire [7:0] k;'], `signal k : ${S}(7 downto 0) := x"FF";`],
    // (an ascending vector, an array's elements)
    ["process (s) begin k(0 to 5) <= \"000011\"; end process; process (s) begin k(6) <= s(0); k(7) <= s(1); end process; y <= k;", [14, 13],
      ["assign k[0:5] = 6'b000011;", 'assign k[6:7] = k_value[6:7];'], `signal k : ${S}(0 to 7);`],
    ['process (s) begin m(1) <= x"5"; end process; process (s) begin m(0) <= s; end process; y <= m(1) & m(0);', [81, 82],
      ["assign m[1] = 4'b0101;", 'assign m[0] = m_value[0];'], `type m_t is array (0 to 1) of ${S}(3 downto 0); signal m : m_t;`],
  ]) {
    const text = check(unit(body, signals), two, values);
    for (const l of lines) assert.ok(text.includes(`    ${l}\n`), `${l}\n${text}`);
    assert.doesNotMatch(text, /initial|output reg/);
  }
});
test('#11671 any other that reads no signal is an initial block that fills a whole reg first; an output has it from a reg of its own', () => {
  const X = "y_value = {8{1'bx}};";
  for (const [body, value, first, signals = '', inner = 'y_value'] of [
    ['process (s) variable v : integer range 0 to 255; begin v := 0; for i in 0 to 3 loop v := v + i; end loop; y <= std_logic_vector(to_unsigned(v, 8)); end process;', 6, 'v = 0;'],
    // (what an attribute asks is no value; a loop's variable, and the process's own, are not the signals of their names)
    ["process (s) variable c : integer; begin c := s'length; y <= std_logic_vector(to_unsigned(c, 8)); end process;", 4, 'c_2 = 4;'],
    ["process (s) begin y <= (others => '0'); for c in 0 to 1 loop y(c) <= '1'; end loop; end process;", 3, "y_value = 8'd0;"],
    ["process (s) begin for i in 0 to 7 loop y(i) <= '1'; end loop; y(7) <= '0'; end process;", 127, X],
    ["process (s) begin y <= x\"01\"; y <= x\"02\"; end process;", 2, "y_value = 8'h01;"],
    ['process (s) begin y <= x"00"; y(0) <= \'1\'; end process;', 1, "y_value_2 = 8'h00;", `signal y_value : ${S}(7 downto 0);`, 'y_value_2'],
  ]) {
    const text = check(unit(body, signals), [{ s: 1 }, { s: 2 }], [value, value]);
    assert.equal(/initial begin\n\s+(.*)\n/.exec(text)[1], first);
    assert.match(text, /output wire \[7:0\] y$/m);
    assert.equal(text.match(new RegExp(`^    assign y = ${inner};$`, 'gm'))?.length, 1, text);
    assert.doesNotMatch(text, /always/);
  }
  // (a signal of the architecture that one block gives is its own reg, its initial value the block's first statement)
  const text = check(unit("process (s) begin k(1) <= '1'; end process; y <= k;", `signal k : ${S}(7 downto 0) := x"80";`), [{ s: 1 }], [130]);
  assert.match(text, /^ {4}reg \[7:0\] k;$/m);
  assert.match(text, /initial begin\n\s+k = 8'h80;\n\s+k\[1\] = 1'b1;\n/);
  // (a generate's: a reg in each of its turns)
  assert.match(check(unit("g : for j in 0 to 7 generate process (s) begin y(j) <= '0'; y(j) <= '1'; end process; end generate;"), [{ s: 1 }], [255]), /reg \[7:0\] y_value;\n[^]*assign y\[j\] = y_value\[j\];/);
});
test('#11671 what cannot be told from another\'s bits, or would lose an initial value, is refused', () => {
  for (const [body, signals, message] of [
    ["process (s) begin for i in 1 to 7 loop y(i) <= '1'; end loop; end process; y(0) <= s(0);", '', "what a process gives to 'y' (which of its bits is not constant, and something else gives it too)"],
    ["process (s) begin k(1) <= '1'; end process; k(0) <= s(0); y <= k;", `signal k : ${S}(7 downto 0) := x"80";`, "the initial value of 'k' (some of its bits may have no other)"],
  ]) assert.deepEqual(translated(unit(body, signals)).errors.map((e) => [e.line, e.message]), [[6, `${message} cannot be translated to Verilog`]]);
});
test('#11690 a signal given by a process and by an assignment, some bits each: the process\'s from a reg of its own', () => {
  const text = check(unit('process (c) begin if rising_edge(c) then k(2 downto 0) <= k(1 downto 0) & s(0); end if; end process; k(7 downto 3) <= s & \'1\'; y <= k;', `signal k : ${S}(7 downto 0) := x"02";`),
    [{ s: 1, c: 0 }, { c: 1 }, { c: 0, s: 2 }, { c: 1 }], [26, 29, 45, 42]);
  for (const l of ['wire [7:0] k;', "reg [7:0] k_value = 8'h02;", 'k_value[2:0] <= {k[1:0], s[0]};', 'assign k[2:0] = k_value[2:0];', "assign k[7:3] = {s, 1'b1};"]) assert.ok(text.includes(`${l}\n`), `${l}\n${text}`);
});
test('#11671 one that reads a signal, in part, in a condition or in an index, waits for it as before', () => {
  for (const [body, f] of [
    ['process (s) begin y <= x"0" & s; end process;', (s) => s],
    ["process (s) begin y <= x\"00\"; y(0) <= s(2); end process;", (s) => s >> 2 & 1],
    ["process (s) begin if s(1 downto 0) = \"11\" then y <= x\"01\"; else y <= x\"02\"; end if; end process;", (s) => ((s & 3) === 3 ? 1 : 2)],
    ["process (s) begin y <= x\"00\"; y(to_integer(unsigned(s(2 downto 0)))) <= '1'; end process;", (s) => 1 << (s & 7)],
  ]) {
    const text = check(unit(body), [1, 3, 6].map((s) => ({ s })), [1, 3, 6].map(f));
    assert.match(text, /^ {4}always @\* begin$/m);
    assert.doesNotMatch(text, /initial/);
  }
});
test('#11671 one that reads no signal and keeps a variable from one event to the next is refused', () => {
  const r = translated(unit('process (s) variable v : integer range 0 to 255 := 0; begin v := v + 1; y <= std_logic_vector(to_unsigned(v, 8)); end process;'));
  assert.deepEqual(r.errors.map((e) => e.message), ["a process that reads no signal and keeps the value of its variable 'v' cannot be translated to Verilog"]);
});
test('#11677 a delayed assignment follows the bit it reads; one of a constant runs once', () => {
  assert.match(check(unit('y <= "0000000" & s(1) after 5 ns;'), [{ s: 2 }, { s: 1 }, { s: 6 }], [1, 0, 1]), /always @\(s\)/);
  assert.match(check(unit('y <= x"07" after 5 ns;'), [{ s: 2 }, { s: 1 }], [7, 7]), /^ {4}initial$/m);
});
test('#11677 an asynchronous load of a bit follows it while its control is held, as one of the whole does', () => {
  const load = (v) => unit(`process (c, r, s) begin if r = '1' then y <= ${v}; elsif rising_edge(c) then y <= x"80"; end if; end process;`);
  const steps = [{ r: 1, s: 1 }, { s: 0 }, { s: 1 }, { r: 0 }, { c: 1 }];
  for (const v of ['"0000000" & s(0)', 'x"0" & s']) assert.match(check(load(v), steps, [1, 0, 1, 1, 128]), /always @\(r or s\)/);
});
test('#11671 signalsRead: in the order written, what is assigned left out but for its indices', () => {
  const cx = { names: new Map([['a', { kind: 'port' }], ['b', { kind: 'signal' }], ['i', { kind: 'signal' }], ['v', { kind: 'var' }]]) }, ref = (name) => ({ op: 'ref', name });
  const assign = (target, value) => ({ kind: 'assign', target, value });
  const read = (n) => [...signalsRead(cx, n)];
  assert.deepEqual(read([assign(ref('a'), ref('b')), assign(ref('b'), ref('v'))]), ['b']);
  assert.deepEqual(read(assign({ op: 'slice', base: ref('a'), left: ref('b'), right: ref('i') }, ref('a'))), ['b', 'i', 'a']);
  assert.deepEqual(read(assign({ op: 'field', base: { op: 'apply', name: 'a', args: [ref('b')] }, name: 'f' }, ref('v'))), ['b']);
  assert.deepEqual(read([{ kind: 'forrange', var: 'i', range: { left: ref('a'), right: ref('v') }, body: ref('i') }]), ['a']);
  assert.deepEqual(read([{ op: 'attr', attr: 'length', prefix: ref('a') }, { op: 'attr', attr: 'event', prefix: ref('b') }]), ['b']);
  assert.deepEqual(read(null), []);
});
