// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Mutation checks (#8707, core/mutation.js): a module's mutants in VHDL and in Verilog (each kind, inside its body
// only: no port, no range, no assignment's `<=`, no sign), a bench run on each (killed, survived, did not compile),
// the score, a weak bench warned of, a bench failing on the design refused; the examples' benches (gates-fpga's
// survivors its equivalent mutants). The MCP's: test/mcp-mutation.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mutantsOf, mutationCheck, mutationLines, benchUut } from '../core/mutation.js';
import { example } from './examples-lib.mjs';

const V = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is
  port (clk, rst, en : in std_logic; q : out unsigned(3 downto 0); top : out std_logic);
end cnt;
architecture rtl of cnt is
  type st_t is (IDLE, RUN);
  signal state : st_t := IDLE;
  signal n : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then n <= "0000"; state <= IDLE;
      elsif en = '1' then
        state <= RUN;
        if n = 9 then n <= "0000"; else n <= n + 1; end if;
      end if;
    end if;
  end process;
  q <= n;
  top <= '1' when n = 9 and not (state = IDLE) else '0';
end rtl;
`;
const L = `module cnt (input clk, input rst, input en, output reg [3:0] q = 0, output top);
  reg state = 1'b0;
  always @(posedge clk) begin
    if (rst) begin q <= 4'b0000; state <= 1'b0; end
    else if (en && !rst) begin
      state <= 1'b1;
      if (q == 4'd9) q <= 4'b0000; else q <= q + 1;
    end
  end
  assign top = (q == 4'd9) & ~(state == 1'b0) ? 1'b1 : 1'b0;
endmodule
`;
const list = (text, lang) => mutantsOf(text, lang, 'cnt').map(m => `${m.line}:${m.col} ${m.kind}: ${m.from} => ${m.to}`);

// a bench that checks the count, its wrap and `top`; a weak one that only runs it
const TB_V = (checks = true) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end tb;
architecture sim of tb is
  signal clk, rst, en, top : std_logic := '0';
  signal q : unsigned(3 downto 0);
begin
  uut: entity work.cnt port map (clk => clk, rst => rst, en => en, q => q, top => top);
  process
    procedure tick is begin clk <= '1'; wait for 5 ns; clk <= '0'; wait for 5 ns; end procedure;
  begin
    rst <= '1'; tick; rst <= '0';
    ${checks ? `assert q = 0 report "not reset" severity error;` : ''}
    tick;
    ${checks ? `assert q = 0 report "counted while disabled" severity error;` : ''}
    en <= '1';
    for k in 1 to 12 loop
      tick;
      ${checks ? `assert to_integer(q) = k mod 10 report "count " & integer'image(to_integer(q)) & ", expected " & integer'image(k mod 10) severity error;
      assert (top = '1') = (k mod 10 = 9) report "top wrong at " & integer'image(k) severity error;` : ''}
    end loop;
    rst <= '1'; tick;
    ${checks ? `assert q = 0 report "not reset again" severity error;` : ''}
    report "TEST PASSED";
    wait;
  end process;
end sim;
`;
const TB_L = (checks = true) => `module tb;
  reg clk = 0, rst = 0, en = 0;
  wire [3:0] q;
  wire top;
  integer k;
  cnt uut (.clk(clk), .rst(rst), .en(en), .q(q), .top(top));
  task tick; begin clk = 1; #5; clk = 0; #5; end endtask
  initial begin
    rst = 1; tick; rst = 0;
    ${checks ? `if (q !== 0) $error("not reset");` : ''}
    tick;
    ${checks ? `if (q !== 0) $error("counted while disabled");` : ''}
    en = 1;
    for (k = 1; k <= 12; k = k + 1) begin
      tick;
      ${checks ? `if (q !== k % 10) $error("count %0d, expected %0d", q, k % 10);
      if (top !== (k % 10 == 9)) $error("top wrong at %0d", k);` : ''}
    end
    rst = 1; tick;
    ${checks ? `if (q !== 0) $error("not reset again");` : ''}
    $display("TEST PASSED");
    $finish;
  end
endmodule
`;
const SRCS = (lang, checks) => (lang === 'vhdl'
  ? [{ path: 'src/cnt.vhd', lang, role: 'design', text: V }, { path: 'sim/tb.vhd', lang, role: 'sim', text: TB_V(checks) }]
  : [{ path: 'src/cnt.v', lang, role: 'design', text: L }, { path: 'sim/tb.v', lang, role: 'sim', text: TB_L(checks) }]);

test('#8707 the mutants of a VHDL module: each kind, in its architecture only (no port, no range, no `<=`), in the text\'s order', async () => {
  assert.deepEqual(list(V, 'vhdl'), [
    '8:49 constant: \'0\' => \'1\'',
    '11:5 condition inverted: rising_edge(clk) => not (rising_edge(clk))',
    '12:7 condition inverted: rst = \'1\' => not (rst = \'1\')',
    '12:14 operator: = => /=',
    '12:16 constant: \'1\' => \'0\'',
    '12:30 constant: "0000" => "0001"',
    '12:38 transition dropped: state <= IDLE; => null;',
    '13:7 condition inverted: en = \'1\' => not (en = \'1\')',
    '13:16 operator: = => /=',
    '13:18 constant: \'1\' => \'0\'',
    '14:9 transition dropped: state <= RUN; => null;',
    '15:9 condition inverted: n = 9 => not (n = 9)',
    '15:14 operator: = => /=',
    '15:16 constant: 9 => 10',
    '15:28 constant: "0000" => "0001"',
    '15:48 operator: + => -',
    '15:50 constant: 1 => 2',
    '20:10 constant: \'1\' => \'0\'',
    '20:21 operator: = => /=',
    '20:23 constant: 9 => 10',
    '20:25 operator: and => or',
    '20:29 not dropped: not => ',
    '20:40 operator: = => /=',
    '20:53 constant: \'0\' => \'1\'',
  ]);
  // (only the module asked for: another's, none)
  assert.deepEqual(mutantsOf(V, 'vhdl', 'other'), []);
});

test('#8707 the mutants of a Verilog module: each kind, in its module only (no header, no range, no `<=`)', async () => {
  assert.deepEqual(list(L, 'verilog'), [
    '2:15 constant: 1\'b0 => 1\'b1',
    '4:5 condition inverted: rst => !(rst)',
    '4:25 constant: 4\'b0000 => 4\'b0001',
    '4:34 transition dropped: state <= 1\'b0; => ;',
    '4:43 constant: 1\'b0 => 1\'b1',
    '5:10 condition inverted: en && !rst => !(en && !rst)',
    '5:17 operator: && => ||',
    '5:20 not dropped: ! => ',
    '6:7 transition dropped: state <= 1\'b1; => ;',
    '6:16 constant: 1\'b1 => 1\'b0',
    '7:7 condition inverted: q == 4\'d9 => !(q == 4\'d9)',
    '7:13 operator: == => !=',
    '7:16 constant: 4\'d9 => 4\'d10',
    '7:27 constant: 4\'b0000 => 4\'b0001',
    '7:48 operator: + => -',
    '7:50 constant: 1 => 2',
    '10:19 operator: == => !=',
    '10:22 constant: 4\'d9 => 4\'d10',
    '10:28 operator: & => |',
    '10:30 not dropped: ~ => ',
    '10:38 operator: == => !=',
    '10:41 constant: 1\'b0 => 1\'b1',
    '10:49 constant: 1\'b1 => 1\'b0',
    '10:56 constant: 1\'b0 => 1\'b1',
  ]);
  // (a sign is no operator; a range's numbers no constants)
  assert.deepEqual(list('module cnt (output [3:0] q);\n  wire [3:0] w = -4\'d2;\n  assign q = w[3:0];\nendmodule\n', 'verilog'), ['2:19 constant: 4\'d2 => 4\'d3']);
});

const run = (lang, checks = true, more = {}) => mutationCheck({ srcs: SRCS(lang, checks), bench: 'tb', module: 'cnt', ...more });
const kinds = r => Object.fromEntries(['killed', 'survived', 'stillborn'].map(k => [k, r.mutants.filter(m => m.status === k).map(m => `${m.line} ${m.kind}`)]));

test('#8707 a mutation check, in VHDL and in Verilog: a bench that checks the count kills every mutant but those it cannot see (an initial value the reset overrides, the reset\'s transition, the clock\'s edge); its score', async () => {
  const r = await run('vhdl');
  assert.deepEqual(r.design.status, 'passed');
  assert.deepEqual(r.counts, { mutants: 24, killed: 21, survived: 3, stillborn: 0, made: 24 });
  assert.equal(r.score, 21 / 24);
  assert.equal(r.weak, false);
  assert.deepEqual(mutationLines(r), [
    '  survived: src/cnt.vhd:8: \'0\' → \'1\' (constant)',
    '  survived: src/cnt.vhd:11: rising_edge(clk) inverted (condition inverted)',
    '  survived: src/cnt.vhd:12: state <= IDLE; dropped (transition dropped)',
    'Mutation check of cnt by tb: 21 of 24 mutants killed (88%).',
    'WARNING: 3 mutants survived: tb does not check what they change (or they are equivalent to the design).',
  ]);
  // (a killed mutant: why, its bench's first error)
  assert.deepEqual(r.mutants.find(m => m.kind === 'operator'), { line: 12, col: 14, kind: 'operator', from: '=', to: '/=', status: 'killed', why: 'count 0, expected 1 (sim/tb.vhd:18)' });
  const l = await run('verilog');
  assert.deepEqual(l.counts, { mutants: 24, killed: 21, survived: 3, stillborn: 0, made: 24 });
  assert.deepEqual(mutationLines(l), [
    '  survived: src/cnt.v:2: 1\'b0 → 1\'b1 (constant)',
    '  survived: src/cnt.v:4: state <= 1\'b0; dropped (transition dropped)',
    '  survived: src/cnt.v:4: 1\'b0 → 1\'b1 (constant)',
    'Mutation check of cnt by tb: 21 of 24 mutants killed (88%).',
    'WARNING: 3 mutants survived: tb does not check what they change (or they are equivalent to the design).',
  ]);
});

test('#8707 a weak bench (it only runs the design): it kills no mutant, warned; at most `max` mutants, spread over the module', async () => {
  for (const [lang, f] of [['vhdl', 'cnt.vhd'], ['verilog', 'cnt.v']]) {
    const r = await run(lang, false);
    assert.equal(r.weak, true, lang);
    assert.deepEqual(mutationLines(r).slice(-3), ['  … 4 more survived', 'Mutation check of cnt by tb: 0 of 24 mutants killed (0%).', 'WARNING: tb is weak: it kills no mutant of cnt.'], lang);
    assert.ok(mutationLines(r)[0].startsWith(`  survived: src/${f}:`), lang);
  }
  const r = await run('vhdl', true, { max: 6 });
  assert.deepEqual(r.mutants.map(m => m.line), [8, 12, 13, 15, 15, 20], 'every fourth');
  assert.equal(mutationLines(r).at(-2), 'Mutation check of cnt by tb: 5 of 6 mutants killed (83%) (6 of its 24, spread over it).');
});

test('#8707 refused: a bench that fails on the design itself, a module that is none; a module with nothing to change; a mutant that does not compile left out of the score', async () => {
  const bad = SRCS('vhdl', true).map(s => (s.role === 'design' ? { ...s, text: s.text.replace('n <= n + 1', 'n <= n + 2') } : s));
  const r = await mutationCheck({ srcs: bad, bench: 'tb', module: 'cnt' });
  assert.deepEqual(mutationLines(r), ['Mutation check of cnt by tb: tb does not pass on the design itself (failed: count 2, expected 1 (sim/tb.vhd:18)): fix it first.']);
  assert.deepEqual(r.mutants, []);
  assert.deepEqual(mutationLines(await run('vhdl', true, { module: 'nope' })), ['Mutation check of nope by tb: no module nope in the design.']);
  // (a module of wires only: no mutant)
  const wires = [{ path: 'src/w.v', lang: 'verilog', role: 'design', text: 'module w (input a, output y);\n  assign y = a;\nendmodule\n' },
    { path: 'sim/tb.v', lang: 'verilog', role: 'sim', text: 'module tb;\n  reg a = 0; wire y;\n  w uut (.a(a), .y(y));\n  initial begin #1 if (y !== a) $error("y"); $finish; end\nendmodule\n' }];
  assert.deepEqual(mutationLines(await mutationCheck({ srcs: wires, bench: 'tb', module: 'w' })), ['Mutation check of w by tb: 0 of 0 mutants killed.', 'WARNING: w has no mutant: no operator, constant, condition or transition of its own to change.']);
  // (a mutant that does not compile, left out of the score: a generate's choice made a module that is none)
  const gen = [{ path: 'src/g.v', lang: 'verilog', role: 'design', text: 'module g (input [3:0] a, output [3:0] y);\n  localparam N = 4;\n  generate if (N == 4) begin : b\n    assign y = ~a;\n  end else begin : c\n    wide u (.a(a), .y(y));\n  end endgenerate\nendmodule\n' },
    { path: 'sim/tb.v', lang: 'verilog', role: 'sim', text: 'module tb;\n  reg [3:0] a = 4\'b0101; wire [3:0] y;\n  g uut (.a(a), .y(y));\n  initial begin #1 if (y !== 4\'b1010) $error("y"); $finish; end\nendmodule\n' }];
  const st = await mutationCheck({ srcs: gen, bench: 'tb', module: 'g' });
  assert.deepEqual(st.mutants.map(m => [m.line, m.kind, m.status, m.why]), [[2, 'constant', 'stillborn', "src/g.v:6: module/entity 'wide' not found (instance 'u')"],
    [3, 'condition inverted', 'stillborn', "src/g.v:6: module/entity 'wide' not found (instance 'u')"], [3, 'operator', 'stillborn', "src/g.v:6: module/entity 'wide' not found (instance 'u')"],
    [3, 'constant', 'stillborn', "src/g.v:6: module/entity 'wide' not found (instance 'u')"], [4, 'not dropped', 'killed', 'y (sim/tb.v:4)']]);
  assert.deepEqual(mutationLines(st), ['Mutation check of g by tb: 1 of 1 mutant killed (100%); 4 did not compile.']);
  // (a VHDL if-generate's condition inverted to its `generate`, never past it)
  const vg = 'library ieee; use ieee.std_logic_1164.all;\nentity g is generic (W : natural := 4); port (a : in std_logic; y : out std_logic); end g;\narchitecture rtl of g is\nbegin\n  b: if W = 4 generate\n    y <= a;\n  end generate;\nend rtl;\n';
  assert.deepEqual(mutantsOf(vg, 'vhdl', 'g').map(m => `${m.kind}: ${m.from} => ${m.to}`), ['condition inverted: W = 4 => not (W = 4)', 'operator: = => /=', 'constant: 4 => 5']);
});

test('#8707 #8709 the examples\' benches: gates-fpga\'s kills all but its equivalent mutants (`c and c` → `c or c`); clock-fpga\'s, its failures printed as ERROR lines, kills its mutants', async () => {
  const g = await mutationCheck({ srcs: example('gates-fpga').sources, bench: 'tb_gates', module: 'gates' });
  assert.deepEqual(mutationLines(g), [
    '  survived: src/gates.vhd:52: and → or (operator)',
    '  survived: src/gates.vhd:53: and → or (operator)',
    '  survived: src/gates.vhd:54: and → or (operator)',
    'Mutation check of gates by tb_gates: 33 of 36 mutants killed (92%).',
    'WARNING: 3 mutants survived: tb_gates does not check what they change (or they are equivalent to the design).',
  ]);
  const c = await mutationCheck({ srcs: example('clock-fpga').sources, bench: 'tb_clock', module: 'digital_clock', max: 20 });
  assert.equal(c.weak, false);
  assert.ok(c.counts.killed >= 10, JSON.stringify(c.counts));
  assert.ok(c.mutants.some(m => m.status === 'killed' && /^ERROR: /.test(m.why)), 'killed by its own ERROR line');
});

test('#8707 the module a bench tests, its unit under test (the Simulation tab\'s): the mutated module when none is named; a bench that tests none refused', async () => {
  const ex = example('traffic-fpga');
  assert.equal(benchUut(ex.sources, 'tb_traffic'), 'top');
  assert.equal(benchUut(SRCS('vhdl', true), 'tb'), 'cnt');
  assert.equal(benchUut(SRCS('verilog', true), 'tb'), 'cnt');
  const r = await mutationCheck({ srcs: SRCS('verilog', true), bench: 'tb' });
  assert.equal(r.module, 'cnt');
  assert.equal(r.counts.killed, 21);
  const alone = [{ path: 'sim/tb.v', lang: 'verilog', role: 'sim', text: 'module tb;\n  initial $finish;\nendmodule\n' }];
  assert.equal(benchUut(alone, 'tb'), null);
  assert.deepEqual(mutationLines(await mutationCheck({ srcs: alone, bench: 'tb' })), ['Mutation check by tb: tb tests no module of the design: name the module.']);
});
