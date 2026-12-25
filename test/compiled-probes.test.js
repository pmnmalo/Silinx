// The oscilloscope's probes on the compiled engine (#5383): compileNetlist's watch.probes, CompiledSim.probe and
// CompiledNode.probeWaves (core/bench-sim-compiled.js), the channels' waveforms of an FPGA's box on the bench's Try it
// (core/bench-emu-watch.js scopeWaves). Each probe's changes checked against the net's value read after each cycle by
// CompiledSim.bits (an independent path: the variables' values, not the generated code's probe) and against the
// counter's own arithmetic; a probe set while running, moved, cleared, kept through a reset and a restart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileNetlist, CompiledSim } from '../core/compiled-sim.js';
import { compiledNodeModel, CompiledNode } from '../core/bench-sim-compiled.js';
import { scopeWaves } from '../core/bench-emu-watch.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const SRC = `module cnt(input clk, input rst, input [3:0] a, output [7:0] q, output odd, output [39:0] wide, output y);
  reg [7:0] r = 0;
  reg [39:0] w = 40'h00ffffffff;
  always @(posedge clk) begin r <= rst ? 8'd0 : r + 1; w <= w + 1; end
  assign q = r;
  assign odd = r[0];
  assign wide = w;
  assign y = ^a;
endmodule`;

let json;
async function netlist() {
  if (json) return json;
  const out = await yosysNode(['-q', '-p', 'read_verilog -sv cnt.v; prep -flatten -top cnt; memory -nomap; opt_clean -purge; write_json cnt.json'], { 'cnt.v': SRC });
  return (json = JSON.parse(out['cnt.json']));
}
const PERIOD = 20000;

test('compileNetlist with no probes: CompiledSim.probes null, probe() refused', async () => {
  const cs = new CompiledSim(compileNetlist(await netlist(), { top: 'cnt', clock: 'clk' }));
  assert.equal(cs.probes, null);
  assert.throws(() => cs.probe(0, cs.model.nets.get('q')), /compiled with no probes/);
});

test('a probe records each change of its net, its cycle and its value, as CompiledSim.bits reads it after each cycle', async () => {
  const model = compileNetlist(await netlist(), { top: 'cnt', clock: 'clk', watch: { probes: true } });
  const cs = new CompiledSim(model), ref = new CompiledSim(model);
  const q = model.nets.get('q'), odd = model.nets.get('odd');
  cs.probe(0, q); cs.probe(1, odd);
  cs.cycle(40);
  const raw = cs.probes.take();
  // (the reference: the same design one cycle at a time, its nets read after each)
  const want = [[], []];
  const last = [null, null];
  for (let c = 0; c <= 40; c++) {
    if (c) ref.cycle(1);
    [q, odd].forEach((bits, k) => { const v = ref.bits(bits); if (v !== last[k]) { want[k].push([c, v]); last[k] = v; } });
  }
  const got = [[], []];
  for (let j = 0; j < raw.length; j += 3) got[raw[j + 1]].push([raw[j], raw[j + 2]]);
  assert.deepEqual(got[0], want[0]);
  assert.deepEqual(got[1], want[1]);
  // (the counter's own: q is the cycle number, odd its bit 0)
  assert.deepEqual(got[0].map(([c, v]) => Number(v) - c), got[0].map(() => 0));
  assert.equal(got[1].length, 41);
  assert.deepEqual(cs.probes.take(), [], 'taken once');
});

test('a probe across two variables, a 40-bit net (BigInt), a combinational output of the inputs; moved and cleared', async () => {
  const model = compileNetlist(await netlist(), { top: 'cnt', clock: 'clk', watch: { probes: true } });
  const cs = new CompiledSim(model);
  cs.probe(0, model.nets.get('wide'));
  cs.cycle(3);
  const vals = (raw, k) => { const o = []; for (let j = 0; j < raw.length; j += 3) if (raw[j + 1] === k) o.push(raw[j + 2]); return o; };
  assert.deepEqual(vals(cs.probes.take(), 0), [0xffffffffn, 0x100000000n, 0x100000001n, 0x100000002n]);
  // (the parity of a: seen at the next cycle's sample, as the pins')
  cs.probe(0, model.nets.get('y'));
  cs.set('a', 1); cs.cycle(1); cs.set('a', 3); cs.cycle(1); cs.set('a', 7); cs.cycle(1);
  assert.deepEqual(vals(cs.probes.take(), 0), [1n, 0n, 1n]);
  // (a net of the probe's own constant bits: a mixed list of bits)
  cs.probe(1, ['1', ...model.nets.get('odd'), '0', '1']);
  cs.cycle(2);
  // (its value when set first, odd 0 after six cycles: 1001, then 1011, 1001)
  assert.deepEqual(vals(cs.probes.take(), 1), [0b1001n, 0b1011n, 0b1001n]);
  cs.probe(0, null); cs.probe(1, null);
  cs.cycle(5);
  assert.deepEqual(cs.probes.take(), []);
});

test('a probe kept through a reset: recorded again from the start', async () => {
  const model = compileNetlist(await netlist(), { top: 'cnt', clock: 'clk', watch: { probes: true } });
  const cs = new CompiledSim(model);
  cs.probe(0, model.nets.get('q'));
  cs.cycle(5);
  cs.probes.take();
  cs.reset();
  cs.cycle(2);
  const raw = cs.probes.take();
  assert.deepEqual([raw[0], raw[2]], [0, 0n]);
  assert.equal(raw.at(-1), 2n);
});

test('CompiledNode.probeWaves: each value after a cycle\'s rising edge at k periods, from `from`, let go once read; scopeWaves on the compiled engine', async () => {
  const { model, pins, index } = compiledNodeModel(await netlist(), { top: 'cnt', clock: 'clk', probes: true });
  const node = new CompiledNode({ model, pins, index, period: PERIOD });
  const [first, none] = node.probeWaves(['odd', 'nope'], 0);
  assert.equal(none, null, 'no such net');
  assert.deepEqual(first.t, [0]);
  assert.deepEqual(first.v.map((v) => Number(v.v)), [0]);
  node.advanceTo(5 * PERIOD + 7);
  const [w] = node.probeWaves(['odd', null], 0);
  assert.deepEqual(w.t, [0, PERIOD, 2 * PERIOD, 3 * PERIOD, 4 * PERIOD, 5 * PERIOD]);
  assert.deepEqual(w.v.map((v) => Number(v.v)), [0, 1, 0, 1, 0, 1]);
  assert.ok(w.v.every((v) => v.w === 1 && !v.x));
  // (read again: what is before `from` is let go, its value at `from` first)
  node.advanceTo(7 * PERIOD);
  const [w2] = node.probeWaves(['odd', null], 6 * PERIOD);
  assert.deepEqual(w2.t, [6 * PERIOD, 7 * PERIOD]);
  assert.deepEqual(w2.v.map((v) => Number(v.v)), [0, 1]);
  // (another net: recorded from now)
  const [, q] = node.probeWaves(['odd', 'q'], 7 * PERIOD);
  assert.deepEqual(q.t, [7 * PERIOD]);
  assert.equal(Number(q.v[0].v), 7);
  assert.equal(q.v[0].w, 8);
  // (the bench's scopeWaves reads them, as the page names a signal: { path, net, w })
  node.advanceTo(9 * PERIOD);
  const sim = { nodes: new Map([['fpga', node]]) };
  const [a, b] = scopeWaves(sim, 'fpga', [{ path: 'cnt.odd', net: 'odd', w: 1 }, { path: 'cnt.q', net: 'q', w: 8 }], 7 * PERIOD);
  assert.deepEqual(a.v.map((v) => Number(v.v)), [1, 0, 1]);
  assert.deepEqual(b.t, [7 * PERIOD, 8 * PERIOD, 9 * PERIOD]);
  assert.deepEqual(b.v.map((v) => Number(v.v)), [7, 8, 9]);
});

test('CompiledNode.restart: a probe goes on at the restart\'s time, the counter from 0', async () => {
  const { model, pins, index } = compiledNodeModel(await netlist(), { top: 'cnt', clock: 'clk', probes: true });
  const node = new CompiledNode({ model, pins, index, period: PERIOD });
  node.probeWaves(['q'], 0);
  node.advanceTo(10 * PERIOD);
  node.restart();
  node.advanceTo(12 * PERIOD);
  const [q] = node.probeWaves(['q'], 9 * PERIOD);
  assert.deepEqual(q.t, [9 * PERIOD, 10 * PERIOD, 10 * PERIOD, 11 * PERIOD, 12 * PERIOD]);
  assert.deepEqual(q.v.map((v) => Number(v.v)), [9, 10, 0, 1, 2]);
});

test('a node compiled with no probes (compiledNodeModel with no board): its channels null', async () => {
  const { model, pins, index } = compiledNodeModel(await netlist(), { top: 'cnt', clock: 'clk' });
  const node = new CompiledNode({ model, pins, index, period: PERIOD });
  assert.deepEqual(node.probeWaves(['q', 'odd'], 0), [null, null]);
});

// (#9235) a behavioural design's own signals kept as nets of its netlist (prepCommands' opt_clean without -purge): an
// alias (`tick <= cnt(2)`) and a register that only drives a port (`cnt`, led's), read by a probe and by the Watch
test('a design\'s internal signals are nets of its compiled netlist: a probe on an alias, its value as the register\'s bit', async () => {
  const { designOf } = await import('./compiled-diff.js');
  const { netlistOf } = await import('../core/compiled-sim.js');
  const TICK8 = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tick8 is port (clk : in std_logic; led : out std_logic_vector(7 downto 0)); end tick8;
architecture rtl of tick8 is
  signal cnt : unsigned(7 downto 0) := (others => '0');
  signal tick : std_logic;
begin
  process (clk) begin if rising_edge(clk) then cnt <= cnt + 1; end if; end process;
  tick <= cnt(2);
  led <= std_logic_vector(cnt);
end rtl;`;
  const n = await netlistOf(designOf([{ path: 't.vhd', lang: 'vhdl', role: 'design', text: TICK8 }], 'tick8'), { run: yosysNode });
  const { model, pins, index } = compiledNodeModel(n.json, { top: n.top, clock: 'clk', probes: true });
  assert.deepEqual(['cnt', 'tick'].map((x) => model.nets.has(x)), [true, true]);
  const node = new CompiledNode({ model, pins, index, period: PERIOD });
  node.probeWaves(['tick', 'cnt'], 0);
  node.advanceTo(16 * PERIOD);
  const [tick, cnt] = node.probeWaves(['tick', 'cnt'], 0);
  // (tick: cnt's bit 2, high from the 4th edge to the 8th, from the 12th to the 16th)
  assert.deepEqual(tick.t.slice(1), [4, 8, 12, 16].map((k) => k * PERIOD));
  assert.deepEqual(tick.v.map((v) => Number(v.v)), [0, 1, 0, 1, 0]);
  assert.deepEqual(cnt.v.map((v) => Number(v.v)), Array.from({ length: 17 }, (_, k) => k));
});

test('prepCommands keeps a behavioural design\'s names, purges a netlist of logic primitives (logicCells)', async () => {
  const { prepCommands, logicCells } = await import('../core/compiled-sim.js');
  assert.equal(prepCommands('t'), 'prep -flatten -top t; memory -nomap; opt_clean');
  assert.equal(prepCommands('t', { names: false }), 'prep -flatten -top t; memory -nomap; opt_clean -purge');
  assert.equal(prepCommands('t', { gates: true }), 'prep -flatten -top t; opt_expr -full; memory -nomap; opt_clean -purge');
  for (const p of [['LUT4'], ['FDRE'], ['CARRY4', 'FD'], ['X_LUT4'], ['X_FF', 'X_LUT2'], ['MUXF7'], ['SRL16E'], ['RAM32X1S'], ['RAM64M'], ['LDCE']]) assert.equal(logicCells(p), true, p.join());
  for (const p of [[], ['BUFG'], ['DCM_SP', 'RAMB16_S9'], ['MMCME2_ADV', 'XADC'], ['IBUFG', 'OBUF']]) assert.equal(logicCells(p), false, p.join());
});

// (#10520: a bench's FPGA runs a microsecond at a time)
test('the watched levels\' and pairs\' counts are the same however the cycles are split in runs, and a net\'s own values\' sum', async () => {
  const json = await netlist(), bitsOf = json.modules.cnt.ports, q = bitsOf.q.bits, y = bitsOf.y.bits[0];
  const watch = { levels: [{ bit: q[0], on: 1 }, { bit: q[3], on: 0 }, { bit: y, on: 1 }], pairs: [[{ bit: q[1], on: 1 }, { bit: y, on: 1 }]], probes: true };
  const model = compileNetlist(json, { top: 'cnt', clock: 'clk', watch });
  const splits = { whole: [100], halves: [50, 50], ones: new Array(100).fill(1), uneven: [27, 0, 1, 0, 45, 27] };
  for (const [name, split] of Object.entries(splits)) {
    const cs = new CompiledSim(model), ref = new CompiledSim(model);
    // (an input changed between two runs: seen from the next run on, the time before it at its level before)
    const got = [], want = [];
    for (const a of [0, 1, 3, 7]) {
      cs.set('a', a); ref.set('a', a);
      for (const n of split) cs.cycle(n);
      got.push(cs.take().counts);
      // (the reference: the nets read cycle by cycle, half a cycle before the first rising edge, half after the last)
      const sum = [0, 0, 0, 0];
      ref.cycle(0);
      for (let c = 0; c <= 100; c++) {
        if (c) ref.cycle(1);
        const v = Number(ref.get('q')), p = Number(ref.get('y')), w = c === 0 || c === 100 ? 0.5 : 1;
        [v & 1, 1 - ((v >> 3) & 1), p, (v >> 1) & p & 1].forEach((x, i) => { sum[i] += x * w; });
      }
      want.push(sum);
    }
    assert.deepEqual(got, want, name);
    assert.deepEqual(cs.take().counts, [0, 0, 0, 0], `${name}: taken once`);
  }
});

test('the probes add no function that reads run()\'s variables, which would keep them all out of the registers (#10520)', async () => {
  const json = await netlist();
  for (const probes of [false, true]) {
    const { code } = compileNetlist(json, { top: 'cnt', clock: 'clk', watch: { pins: [json.modules.cnt.ports.odd.bits[0]], probes } });
    const run = code.slice(code.indexOf('function run(n)') + 15, code.indexOf('\nfunction take()'));
    assert.ok(run.length > 200);
    assert.doesNotMatch(run, /function|=>/, `probes ${probes}`);
  }
});
