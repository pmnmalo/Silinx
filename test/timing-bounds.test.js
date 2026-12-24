// Silinx - the least period of a routed Spartan-3E design (#10235, packages/silinx-fpga/src/fpga/timing-bounds.js): with its placement and
// with its logic as packed. Each connection's bound compared, on real routed designs, with a search of another kind (a plain
// relaxation until nothing changes, no order by delay, which costs below zero cannot mislead: a LUT's faster pins have them);
// the bounds in order, under the period; in the flow's report and its text; none for a clock with a skew of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exampleProject, silinxFlow } from './examples-lib.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { SPEED_4, analyzeTiming, nodeDelays, routedDelays, timingGraph } from '../packages/silinx-fpga/src/fpga/timing.js';
import { boundsText, periodBounds } from '../packages/silinx-fpga/src/fpga/timing-bounds.js';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a}, the reference ${b}`);
const pinsLike = p => { const m = /^([FG])[1-4]$/.exec(p); return m ? [1, 2, 3, 4].map(i => m[1] + i) : [p]; };

/** The delay of the fastest route to every node within `most` ns of any source: relaxed until nothing changes. */
function relaxed(device, sources, most) {
  const cost = nodeDelays(device), at = new Map(sources.map(s => [s, 0]));
  for (let front = new Set(at.keys()); front.size;) {
    const next = new Set();
    for (const n of front) device.forEachPip(n, (to, tile, pip, flags) => {
      const x = at.get(n) + cost[to];
      if (!(flags & 2) && x <= most && x < (at.get(to) ?? Infinity) - 1e-12) { at.set(to, x); next.add(to); }
    });
    front = next;
  }
  return at;
}

/** The two bounds of the periods, by relaxed(). */
function reference(design, device) {
  const tg = timingGraph(design), routed = routedDelays(design, device, tg);
  const insts = new Map(design.insts.map(i => [i.name, i])), node = (i, p) => device.sitePinNode(insts.get(i).site, p);
  const slice = i => /^SLICE[LM]$/.test(insts.get(i).type);
  const slices = [...device.sites('SLICEL'), ...device.sites('SLICEM')].map(s => s.name);
  const placed = Float64Array.from(routed), packed = new Float64Array(routed.length), from = new Map(), kinds = new Map();
  tg.conns.forEach(({ fromPin: a, toPin: b }, i) => {
    if (!(routed[i] > 0)) return;
    const s = node(a.inst, a.pin);
    // (a margin over the longest: a way that ends in a LUT's faster pin goes over it before)
    if (!from.has(s)) from.set(s, relaxed(device, [s], Math.max(...tg.conns.map((c, k) => (c.fromPin === a ? routed[k] : 0))) + 0.2));
    placed[i] = Math.min(routed[i], ...pinsLike(b.pin).map(p => Math.max(0, (from.get(s).get(node(b.inst, p)) ?? Infinity) + SPEED_4.base)));
    // (between slices alone: the examples here have no block RAM nor multiplier)
    if (!slice(a.inst) || !slice(b.inst)) return;
    if (!kinds.has(a.pin)) kinds.set(a.pin, relaxed(device, slices.map(x => device.sitePinNode(x, a.pin)).filter(n => n >= 0), 0.8));
    const ends = /^[FG][1-4]$/.test(b.pin) ? [...pinsLike('F1'), ...pinsLike('G1')] : [b.pin];
    let least = Infinity;
    for (const x of slices) for (const p of ends) least = Math.min(least, kinds.get(a.pin).get(device.sitePinNode(x, p)) ?? Infinity);
    packed[i] = Math.min(placed[i], Math.max(0, least + SPEED_4.base));
  });
  return { placement: tg.analyze(placed).clocks, logic: tg.analyze(packed).clocks };
}

for (const name of ['blinky-fpga', 'traffic-fpga']) {
  test(`#10235 ${name} on the Basys2: the least periods as a search of another kind gives them, in the report and its text; no warnings`, { timeout: 300000 }, async (t) => {
    const into = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-bounds-'));
    t.after(() => fs.rmSync(into, { recursive: true, force: true }));
    const { dir, project } = exampleProject(name, { board: 'basys2', variant: '100' }, into);
    const job = await silinxFlow(dir, project, ['synth', 'translate', 'map', 'par', 'trce']);
    assert.equal(job.status, 'ok');
    assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    const design = parseXdl(fs.readFileSync(path.join(dir, 'build/open/routed.xdl'), 'utf8')), device = loadDeviceCache(design.part);
    const sta = analyzeTiming(design, device), [b, ...others] = periodBounds(design, device, sta), want = reference(design, device);
    assert.deepEqual([others, b.clock, b.period], [[], sta.clocks[0].clock, sta.clocks[0].period]);
    near(b.placement, want.placement[0].period, 'with this placement');
    near(b.logic, want.logic[0].period, 'with this logic');
    // (each below the one before it, and not by nothing: these designs have something left)
    assert.ok(b.period > b.placement && b.placement > b.logic && b.logic > 0, JSON.stringify(b));
    const text = fs.readFileSync(path.join(dir, 'build/open/timing.txt'), 'utf8');
    assert.ok(text.endsWith(`\n\n${boundsText([b], () => 'clk').join('\n')}\n`), text.slice(-700));
    const { timing } = JSON.parse(fs.readFileSync(path.join(dir, 'build/reports.json'), 'utf8'));
    assert.deepEqual(timing.clocks.map(c => c.leastNs), [{ placement: +b.placement.toFixed(3), logic: +b.logic.toFixed(3) }]);
    // a clock with a skew of its own (off the global lines, or through a LUT): none given
    assert.deepEqual(periodBounds(design, device, { ...sta, detours: [{ clock: b.clock }] }), []);
    assert.deepEqual(periodBounds(design, device, { ...sta, derived: [{ clock: b.clock }] }), []);
  });
}

test('#10235 the report\'s text: each clock\'s period and its two bounds; nothing with no clock', () => {
  assert.deepEqual(boundsText([]), []);
  assert.deepEqual(boundsText([{ clock: 'n1', period: 7.5351, placement: 6.77, logic: 4.879 }], c => (c === 'n1' ? 'clk' : c)), [
    'The least period, by the same delays (what is over it is what is left to gain, not a fault: the implementation aims at the constraint):',
    'clock clk: 7.535 ns',
    '  with this placement, each connection on its fastest route: never under 6.770 ns',
    '  with this logic as packed, each connection the shortest of its kind on the device: never under 4.879 ns']);
});
