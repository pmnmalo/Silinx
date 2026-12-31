// The paths from the upper half of a 7-series block RAM read more than 18 bits wide (#12094): nextpnr takes them as clocked by
// the RAM's other port, and with its clock tied off they were in no clock's frequency. timedWideRams on reports made by hand
// (the flow's: test/timing-untimed.test.js, on a ROM of 36 bits; micro80's figures: the 7-series boards' tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromConstant, timedWideRams } from '../packages/silinx-fpga/src/xc7-wide-ram.js';
import { nextpnrUntimed } from '../packages/silinx-fpga/src/timing-untimed.js';

const CLK = 2, OTHER = 3, VCC = 4;
const ram = (o = {}, clock = CLK) => ({ type: 'RAMB18E1_RAMB18E1', parameters: { RAM_MODE: 'SDP', IS_CLKARDCLK_INVERTED: '0', ...o }, connections: { CLKARDCLK: [clock], CLKBWRCLK: [VCC] } });
const routed = cell => JSON.stringify({ modules: { top: { attributes: { top: '1' }, cells: { m: cell }, netnames: { 'clk$bufg': { bits: [CLK] }, other: { bits: [OTHER] }, $PACKER_VCC_NET: { bits: [VCC] } } } } });
const path = (from, to, port, ...delays) => ({ from, to, path: delays.map((delay, i) => ({ delay, from: { cell: i ? 'l' : 'm', port: i ? 'O6' : port }, to: { cell: 'l', port: 'A1' } })) });
const TIED = 'negedge $PACKER_VCC_NET', DESIGN = 'posedge clk$bufg';
const report = (cps, fmax = { 'clk$bufg': { achieved: 125, constraint: 100 } }) => ({ fmax, critical_paths: cps, utilization: { x: 1 } });
const mhz = () => 50;

test('#12094 the upper half\'s path lowers its clock\'s frequency, and starts on that clock', () => {
  const r = report([path(DESIGN, DESIGN, 'DOADO3', 2, 6), path(TIED, DESIGN, 'DOBDO5', 2.5, 7.5, 2.5)]);
  assert.equal(fromConstant(r), true);
  const t = timedWideRams(r, routed(ram()), mhz);
  assert.deepEqual(t.fmax, { 'clk$bufg': { achieved: 80, constraint: 100 } });
  assert.deepEqual(t.critical_paths.map(p => p.from), [DESIGN, DESIGN]);
  assert.deepEqual([t.utilization, nextpnrUntimed(t)], [{ x: 1 }, []]);
  // (the report given is not changed; the design as an object, its parity's output)
  assert.deepEqual([r.fmax['clk$bufg'].achieved, r.critical_paths[1].from], [125, TIED]);
  assert.equal(timedWideRams(report([path(TIED, DESIGN, 'DOPBDOP1', 10)]), JSON.parse(routed(ram())), mhz).fmax['clk$bufg'].achieved, 100);
});

test('#12094 a path faster than the clock\'s slowest leaves its frequency', () => {
  const t = timedWideRams(report([path(TIED, DESIGN, 'DOBDO5', 2, 3)]), routed(ram()), mhz);
  assert.deepEqual(t.fmax, { 'clk$bufg': { achieved: 125, constraint: 100 } });
});

test('#12094 a clock with no other path has its frequency from it, with its constraint', () => {
  const t = timedWideRams(report([path(TIED, DESIGN, 'DOBDO5', 8)], {}), routed(ram()), net => (net === 'clk$bufg' ? 40 : null));
  assert.deepEqual(t.fmax, { 'clk$bufg': { achieved: 125, constraint: 40 } });
});

test('#12094 between the clock\'s two edges: half its period', () => {
  const half = timedWideRams(report([path(TIED, 'negedge clk$bufg', 'DOBDO5', 5)]), routed(ram()), mhz);
  assert.deepEqual([half.fmax['clk$bufg'].achieved, half.critical_paths[0].from], [100, DESIGN]);
  const inverted = timedWideRams(report([path(TIED, 'negedge clk$bufg', 'DOBDO5', 5)]), routed(ram({ IS_CLKARDCLK_INVERTED: '00000001' })), mhz);
  assert.deepEqual([inverted.fmax['clk$bufg'].achieved, inverted.critical_paths[0].from], [125, 'negedge clk$bufg']);
});

test('#12094 read on another clock: a pair of clocks not timed, no frequency changed', () => {
  const t = timedWideRams(report([path(TIED, DESIGN, 'DOBDO5', 20)]), routed(ram({}, OTHER)), mhz);
  assert.deepEqual([t.fmax['clk$bufg'].achieved, nextpnrUntimed(t)], [125, [['clk$bufg', 'other']]]);
});

test('#12094 what stays out: an unused port\'s path, one to a constant, another cell\'s, a read clock tied off', () => {
  const kept = (cp, cell) => {
    const t = timedWideRams(report([cp]), routed(cell), mhz);
    assert.deepEqual([t.fmax['clk$bufg'].achieved, t.critical_paths[0], nextpnrUntimed(t)], [125, cp, []]);
  };
  kept(path(TIED, DESIGN, 'DOBDO5', 20), ram({ RAM_MODE: 'TDP' }));
  kept(path(TIED, DESIGN, 'DOADO5', 20), ram());
  kept(path(TIED, DESIGN, 'DOBDO5', 20), { ...ram(), type: 'DSP48E1_DSP48E1' });
  kept(path(TIED, DESIGN, 'DOBDO5', 20), ram({}, VCC));
  kept(path(DESIGN, TIED, 'DOBDO5', 20), ram());
  assert.deepEqual([fromConstant(report([path(DESIGN, TIED, 'Q', 1)])), fromConstant(report([path('<async>', DESIGN, 'O', 1)])), fromConstant({})], [false, false, false]);
});
