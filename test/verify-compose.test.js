// Compositional proofs (#8774, core/verify-compose.js): a module's assertions proved part by part. Its instantiated
// modules with assertions proved alone first; then the module, each proved instance replaced by its contract (its
// registers free, its assertions assumed, its assumptions to prove): proved so, or, when that fails, proved whole with a
// warning; a module not proved alone kept whole; a module with no assertion of its own proved whole; in Verilog and in
// VHDL; the console's messages exact; the pieces (the instances chosen, the abstraction).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { verifyComposed, composedMessages, partsOf, abstracted } from '../core/verify-compose.js';
import { compile } from '../core/compile.js';
import { moduleOf } from '../core/verify.js';
import { countAssertions } from '../core/verify-assert.js';

const run = (args, files, onLine) => yosysNode(args, files, onLine);
const msgs = r => composedMessages(r).map(m => [m.kind, m.text.trim()]).filter(([, t]) => t).slice(1);
const prove = (srcs, top = 'top') => verifyComposed(srcs, { top, run });
const INDUCTION = 'Yosys\'s SAT solver, at most 20 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed)';

// a counter of 0 to 9 and its assertion; two of them, u2's never enabled
const CNT = (as = "c <= 4'd9", extra = '') => ({ path: 'src/cnt.v', lang: 'verilog', text: `module cnt (input clk, input en, output reg [3:0] c = 0);
  always @(posedge clk) if (en) c <= (c == 4'd9) ? 4'd0 : c + 1'b1;
  always @(posedge clk) assert (${as});
${extra}endmodule
` });
const TOP = (as, en2 = "1'b0") => ({ path: 'src/top.v', lang: 'verilog', text: `module top (input clk, input a, output [3:0] x, output [3:0] y);
  cnt u1 (.clk(clk), .en(a), .c(x));
  cnt u2 (.clk(clk), .en(${en2}), .c(y));
${as ? `  always @(posedge clk) assert (${as});\n` : ''}endmodule
` });

test('#8774 the instances\' contract enough: x never 15, proved with each counter replaced by its assertion', async () => {
  const r = await prove([CNT(), TOP("x != 4'd15")]);
  assert.deepEqual([r.status, r.whole, r.parts, r.abstracted, r.asserts, r.assumes, r.warnings],
    ['proved', undefined, [{ module: 'cnt', instances: ['top.u1', 'top.u2'], status: 'proved', induction: 2 }], ['top.u1', 'top.u2'], 1, 2, []]);
  assert.deepEqual(msgs(r), [
    ['info', 'Proving \'top\' part by part: first the modules it instantiates that have assertions, each alone.'],
    ['ok', '\'cnt\' (u1, u2): proved by induction over 2 clock cycle(s): its instances replaced by its assertions.'],
    ['info', `Proving the 1 assertion(s) of 'top' (2 assumption(s) taken as true): ${INDUCTION}.`],
    ['ok', 'Proved: the assertions of \'top\' hold for every input sequence (by induction over 1 clock cycle(s)).'],
    ['ok', 'Process "Verify Assertions" completed successfully'],
  ]);
});

test('#8774 the contract not enough (y stays 0: u2 never enabled), or an instance\'s assumption not met: proved whole, a warning', async () => {
  const r = await prove([CNT(), TOP("y == 4'd0")]);
  assert.deepEqual([r.status, r.whole, r.asserts, r.assumes], ['proved', true, 3, 0]);
  assert.deepEqual(msgs(r), [
    ['info', 'Proving \'top\' part by part: first the modules it instantiates that have assertions, each alone.'],
    ['ok', '\'cnt\' (u1, u2): proved by induction over 2 clock cycle(s).'],
    ['warn', 'WARNING:Verify - \'top\' fails with its instances replaced by their assertions (an instance\'s assumption not met, or its assertions not saying enough of what it does): proved with the instances whole.'],
    ['info', `Proving the 3 assertion(s) of 'top': ${INDUCTION}.`],
    ['ok', 'Proved: the assertions of \'top\' hold for every input sequence (by induction over 2 clock cycle(s)).'],
    ['ok', 'Process "Verify Assertions" completed successfully with 1 warning(s)'],
  ]);
  // (cnt assumes c is never 5 while enabled: u2, always enabled, cannot promise it)
  const a = await prove([CNT("c <= 4'd9", "  always @(posedge clk) assume (!en || c != 4'd5);\n"), TOP("x != 4'd15", "1'b1")]);
  assert.deepEqual([a.status, a.whole], ['proved', true]);
});

test('#8774 a module not proved alone kept whole: its failure the module\'s; a module with no assertion of its own proved whole', async () => {
  const r = await prove([CNT("c <= 4'd8"), TOP("x != 4'd15")]);
  assert.deepEqual([r.status, r.parts[0].status, r.cycle, r.failure], ['failed', 'failed', 10, { file: 'src/cnt.v', line: 3, text: 'Assertion violation.' }]);
  assert.deepEqual(msgs(r).slice(1, 4), [
    ['warn', '\'cnt\' (u1, u2): failed: its instances kept whole in \'top\'.'],
    ['info', `Proving the 3 assertion(s) of 'top': ${INDUCTION}.`],
    ['err', 'ERROR:Verify - an assertion of \'top\' fails at clock cycle 10: src/cnt.v:3: Assertion violation.'],
  ]);
  const n = await prove([CNT(), TOP('')]);
  assert.deepEqual([n.status, n.abstracted, n.asserts, msgs(n)[1][1]], ['proved', [], 2, '\'cnt\' (u1, u2): proved by induction over 2 clock cycle(s).']);
  // (no instance with assertions: Verify Assertions alone)
  const c = await prove([CNT()], 'cnt');
  assert.deepEqual([c.status, c.parts, msgs(c)[0][1]], ['proved', [], `Proving the 1 assertion(s) of 'cnt': ${INDUCTION}.`]);
});

test('#8774 VHDL: a counter\'s register free, its output\'s logic kept, its assertion assumed; proved', async () => {
  const H = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
  const cnt = { path: 'src/cnt.vhd', lang: 'vhdl', text: `${H}entity cnt is port (clk, en : in std_logic; c : out unsigned(3 downto 0)); end cnt;
architecture a of cnt is
  signal q : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then if en = '1' then if q = 9 then q <= (others => '0'); else q <= q + 1; end if; end if; end if; end process;
  c <= q;
  process (clk) begin if rising_edge(clk) then assert q <= 9 report "q above 9" severity error; end if; end process;
end a;
` };
  const top = { path: 'src/top.vhd', lang: 'vhdl', text: `${H}entity top is port (clk, a : in std_logic; x : out unsigned(3 downto 0)); end top;
architecture a of top is
  signal v : unsigned(3 downto 0);
begin
  u1 : entity work.cnt port map (clk => clk, en => a, c => v);
  x <= v;
  process (clk) begin if rising_edge(clk) then assert v /= 15 report "v is 15" severity error; end if; end process;
end a;
` };
  const r = await prove([cnt, top]);
  assert.deepEqual([r.status, r.whole, r.abstracted, r.parts.map(p => [p.module, p.status]), r.warnings], ['proved', undefined, ['top.u1'], [['cnt', 'proved']], []]);
});

test('#8774 the pieces: the outermost instances with assertions, by module; the abstraction (registers free, assertions assumed)', () => {
  const lib = compile([CNT(), TOP("x != 4'd15")]);
  const d = moduleOf(lib, 'top', 'm').design;
  assert.deepEqual([...partsOf(d)], [['cnt', ['top.u1', 'top.u2']]]);
  const a = abstracted(d, ['top.u1']);
  assert.deepEqual([countAssertions(d), countAssertions(a)], [{ asserts: 3, assumes: 0 }, { asserts: 2, assumes: 1 }]);
  assert.deepEqual([...a.free].map(s => s.path), ['top.x']);
  // (the design itself unchanged)
  assert.equal(d.procs.length, a.procs.length + 1);
});
