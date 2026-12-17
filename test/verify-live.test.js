// Verify's liveness proof (#8774, core/verify-live.js): SystemVerilog's assert property (@(posedge clk) [disable iff (r)]
// [a |-> | a |=>] s_eventually b) proved by Verify Assertions (Yosys WASM, ABC's bmc3 and pdr on the liveness-to-safety
// translation made here): proved for every input sequence, or refuted by a loop (its clock cycles, the cycles before it,
// the property's place), the module's assumptions kept; with its safety assertions, both verdicts; its counterexample's
// test bench (the loop twice) simulated in VHDL and in Verilog; the console's messages; the translation's own pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { verifyAssertions, assertMessages } from '../core/verify-assert.js';
import { liveOf, liveText, toSafety } from '../core/verify-live.js';
import { counterexampleBench, benchName } from '../core/verify-bench.js';
import { simulate } from '../core/compile.js';

const run = (args, files, onLine) => yosysNode(args, files, onLine);
const check = (srcs, top, depth) => verifyAssertions(srcs, { top, depth, run });
const msgs = (r, o) => assertMessages(r, o).map(m => [m.kind, m.text.trim()]).filter(([, t]) => t);
// a request and its acknowledgement: busy, a design's own body, the property (its line 6 or later)
const T = (body, prop = 'req |-> s_eventually busy') => ({ path: 'src/t.v', lang: 'verilog', text: `module t (input clk, input rst, input req, output o);
${body}
  assign o = busy;
  assert property (@(posedge clk) ${prop});
endmodule
` });
// busy the cycle after req: it always comes
const ECHO = '  reg busy = 0;\n  always @(posedge clk) busy <= req;';
// a counter that moves only while req is low: busy at 3, never while req is held
const HELD = '  reg [1:0] k = 0;\n  always @(posedge clk) if (!req) k <= k + 1\'b1;\n  wire busy = (k == 2\'d3);';

test('#8774 a liveness property that holds: proved by ABC\'s pdr, with the module\'s safety assertion (both verdicts)', async () => {
  const r = await check([T(`${ECHO}\n  always @(posedge clk) assert (busy == busy);`)], 't');
  assert.deepEqual([r.status, r.safety, r.lives, r.asserts, r.live, r.warnings], ['proved', 'proved', 1, 1, { status: 'proved', method: 'pdr' }, []]);
  assert.deepEqual(msgs(r).slice(1), [
    ['info', 'Proving the 1 assertion(s) and the 1 liveness property of \'t\': Yosys\'s SAT solver, at most 20 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed); the liveness: ABC\'s bmc3 for a loop of at most 20 clock cycle(s), then its pdr.'],
    ['ok', 'Proved: the assertions of \'t\' hold for every input sequence (by induction over 1 clock cycle(s)).'],
    ['ok', 'Proved: the liveness property of \'t\' holds for every input sequence (no loop of its states leaves an obligation open: ABC\'s pdr).'],
    ['ok', 'Process "Verify Assertions" completed successfully'],
  ]);
});

test('#8774 a liveness property that fails: the loop (req held), its place, the cycles before it; the bench replays it twice, in VHDL and in Verilog', async () => {
  const r = await check([T(HELD)], 't');
  assert.deepEqual([r.status, r.asserts, r.live.property, r.live.loop, r.cycle], ['failed', 0, { file: 'src/t.v', line: 6 }, { from: 2, to: 2 }, 3]);
  // (the inputs alone, no clock: req held from the first cycle on, rst free)
  assert.deepEqual(r.cycles.map(c => c.in.req), ['1', '1', '1']);
  assert.deepEqual(msgs(r, { bench: 'sim/verify_t.v' }).slice(1), [
    ['info', 'Proving the 1 liveness property of \'t\': ABC\'s bmc3 for a loop of at most 20 clock cycle(s), then its pdr.'],
    ['err', 'ERROR:Verify - a liveness property of \'t\' fails: src/t.v:6: its obligation stays open forever when clock cycles 2 to 2 repeat, after the 1 before them.'],
    ['info', 'The counterexample\'s test bench: sim/verify_t.v (it replays the 3 clock cycle(s), the loop twice, in the simulator).'],
    ['err', 'Process "Verify Assertions" failed'],
  ]);
  for (const lang of ['vhdl', 'verilog']) {
    const tb = { path: `sim/${benchName('t')}.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, role: 'simulation', text: counterexampleBench(r, { lang }) };
    const s = simulate([T(HELD), tb], benchName('t'), { until: 1e15 });
    assert.deepEqual(s.errors, [], lang);
    assert.ok(s.sim.log.some(l => /^VERIFY: 3 clock cycle\(s\) replayed/.test(l.text)), lang);
  }
});

test('#8774 the module\'s assumptions kept: req never held two cycles, the counter moves, proved; disable iff: a reset held clears every obligation', async () => {
  const fair = `${HELD}\n  reg pr = 0;\n  always @(posedge clk) pr <= req;\n  always @(posedge clk) assume (!(req && pr));`;
  const r = await check([T(fair)], 't');
  assert.deepEqual([r.status, r.assumes, r.live.status], ['proved', 1, 'proved']);
  assert.match(msgs(r)[1][1], /^Proving the 1 liveness property of 't' \(1 assumption\(s\) taken as true\): /);
  // (busy never: fails, unless the reset is held)
  const never = "  wire busy = 1'b0;";
  assert.equal((await check([T(never, 'disable iff (rst) req |-> s_eventually busy')], 't')).status, 'failed');
  assert.equal((await check([T(`${never}\n  always @(posedge clk) assume (rst);`, 'disable iff (rst) req |-> s_eventually busy')], 't')).status, 'proved');
});

test('#8774 |=> and a property with no antecedent: b after a\'s cycle; b infinitely often', async () => {
  // (busy with req, combinationally: in a's cycle, not after it)
  const comb = '  wire busy = req;';
  assert.deepEqual([(await check([T(comb)], 't')).status, (await check([T(comb, 'req |=> s_eventually busy')], 't')).status], ['proved', 'failed']);
  const turn = '  reg [1:0] k = 0;\n  always @(posedge clk) k <= k + 1\'b1;\n  wire busy = (k == 2\'d3);';
  assert.deepEqual([(await check([T(turn, 's_eventually busy')], 't')).status, (await check([T(HELD, 's_eventually busy')], 't')).status], ['proved', 'failed']);
});

test('#8774 the pieces: the live wires of a flat module and their places, renamed for Yosys; no live wire, no problem', () => {
  const text = `  // assign_6 (src/t.v:6)
  always @* begin
    silinx$live1 = (silinx$pending1 || req) && !(busy);
  end
  // assign_7 (src/t.v:7)
  always @* begin
    silinx$live2 = !(ack);
  end
`;
  assert.deepEqual(liveOf(text), [{ name: 'silinx_live1_', file: 'src/t.v', line: 6 }, { name: 'silinx_live2_', file: 'src/t.v', line: 7 }]);
  assert.match(liveText(text), /silinx_live1_ = \(silinx\$pending1 \|\| req\)/);
  assert.equal(toSafety('aag 1 1 0 1 0\n2\n2\ni0 a\no0 y\n', ['silinx_live1_']), null);
});
