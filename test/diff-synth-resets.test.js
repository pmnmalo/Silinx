// The differential test's resets and its comparisons that tell nothing (#10717, test/diff-synth.js): a reset named i_rst or i_Rst_L was
// driven at random, the design hardly ever out of it, and the comparison passed. The reset is known by the netlist's asynchronous
// clears and presets, at their level, by its name, or as the caller says; a "pass" whose outputs never moved says so (idle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth, stimulus, rng, withResets, idleReason } from './diff-synth.js';

const counter = (rst, sens, cond) => [{ path: 't.v', lang: 'verilog', text: `module t(input i_Clk, input ${rst}, en, output reg [5:0] q);
initial q = 0;
always @(posedge i_Clk${sens}) if (${cond}) q <= 0; else if (en) q <= q + 1;
endmodule` }];
const run = (sources, spec = {}) => diffSynth({ name: 'resets', sources, top: 't', ...spec, sim: { cycles: 120, clock: 'i_Clk', ...spec.sim } });

test('#10717 an asynchronous reset is known by the flip-flops it clears, at the level that clears them, whatever its name', { timeout: 300000 }, async () => {
  for (const [rst, sens, cond, says] of [['i_Rst_L', ', negedge i_Rst_L', '!i_Rst_L', 'i_Rst_L (active low)'], ['go', ', posedge go', 'go', 'go (active high)'],
    ['rst', ', negedge rst', '!rst', 'rst (active low)']]) {   // (rst: the name says high, the netlist low)
    const r = await run(counter(rst, sens, cond));
    assert.deepEqual([r.status, r.idle, r.resets], ['pass', undefined, [says]], r.reason);
    assert.ok(r.states > 10, `${rst}: ${r.states} states`);
  }
});

test('#10717 a synchronous reset: by its name, or as the caller names it; an enable and a load are no reset', { timeout: 300000 }, async () => {
  const sync = counter('i_rst', '', 'i_rst');
  assert.equal((await run(sync)).resets, undefined, 'not known by itself');
  assert.deepEqual((await run(sync, { reset: { name: 'i_rst' } })).resets, ['i_rst (active high)']);
  assert.deepEqual((await run(counter('hold', '', '!hold'), { reset: { name: 'hold', active: 'low' } })).resets, ['hold (active low)']);
  assert.deepEqual((await run(counter('i_rst', ', posedge i_rst', 'i_rst'), { sim: { resets: ['i_rst'], lowResets: [] } })).resets, ['i_rst (active high)'], 'sim.resets as they are');
});

test('#10717 the level of a named reset by its name', () => {
  const none = { nets: [], ports: [], cells: [] };
  const low = (name) => withResets({}, [{ name, w: 1 }], none, { name }).lowResets.length === 1;
  for (const n of ['i_Rst_L', 'rst_ni', 'rstn_i', 'resetn', 'RESET_n', 'rst_b_i', 'nrst']) assert.equal(low(n), true, n);
  for (const n of ['i_rst', 'rst', 'wb_rst_i', 'reset_block', 'clear_left']) assert.equal(low(n), false, n);
});

test('#10717 a comparison that tells nothing says why: held in reset, outputs still, outputs at X; one that moves does not', { timeout: 300000 }, async () => {
  const slow = [{ path: 't.v', lang: 'verilog', text: 'module t(input i_Clk, i_rst, output y);\nreg [3:0] c = 0;\nassign y = c[3];\nalways @(posedge i_Clk) if (i_rst) c <= 0; else c <= c + 1;\nendmodule' }];
  const held = await run(slow, { reset: { name: 'i_rst', active: 'low' } });   // (the wrong level)
  assert.deepEqual([held.status, held.idle], ['pass', 'no output ever changes']);
  assert.equal((await run(slow, { reset: { name: 'i_rst' } })).idle, undefined, 'the right one');
  const still = await run([{ path: 't.v', lang: 'verilog', text: 'module t(input a, output y); assign y = 1\'b1; endmodule' }], { sim: { clock: undefined } });
  assert.deepEqual([still.status, still.idle], ['pass', 'no output ever changes']);
  const widths = [['y', 2]], sim = { resets: ['r'], lowResets: [] }, stim = (f) => Array.from({ length: 40 }, (_, k) => ({ r: f(k) ? 1n : 0n }));
  const rtl = (f) => Array.from({ length: 40 }, (_, k) => ({ y: f(k) }));
  assert.equal(idleReason({ rtl: rtl(() => ({ v: 0n, x: 3n })), stim: stim(k => k < 2), widths, sim }), 'every output bit is X in every cycle');
  assert.equal(idleReason({ rtl: rtl(k => ({ v: BigInt(k & 1), x: 0n })), stim: stim(k => k % 5 === 0), widths, sim }), 'at most 4 cycles in a row out of reset (r)');
  assert.equal(idleReason({ rtl: rtl(k => ({ v: BigInt(k & 1), x: 2n })), stim: stim(k => k < 2), widths, sim }), null);
});

test('#10717 the stimulus of a design whose reset the name tells is the one it was', () => {
  const inputs = [{ name: 'rst_n', w: 1 }, { name: 'd', w: 8 }], none = { nets: [], ports: [], cells: [] };
  assert.deepEqual(stimulus(rng('s'), withResets({}, inputs, none), inputs, 60), stimulus(rng('s'), {}, inputs, 60));
});
