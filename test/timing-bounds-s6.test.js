// Silinx - the least period of a routed Spartan-6 design (#10258, packages/silinx-fpga/src/fpga/s6/timing-bounds.js): with its placement
// and with its logic as packed. Compared, on real routed designs of both speed grades, with every connection's bound by a search of
// another kind (a plain relaxation until nothing changes, over all the connections, a block RAM's too: micro80), which the module's
// short cuts (only the slowest paths' connections, back from the inputs, ended early) must not leave; in the flow's report; what its proof rests on:
// a global buffer reaches every clock pin of every supported device by as many nodes; none for a clock whose loads do not arrive together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_WARNINGS, exampleProject, silinxFlow } from './examples-lib.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { timingGraph } from '../packages/silinx-fpga/src/fpga/timing.js';
import { S6_CLOCK_PIN, analyzeTimingS6, arcsS6, connDelaysS6, nodeWire, pathCounts, speedModelS6, wireDelay } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { boundsText } from '../packages/silinx-fpga/src/fpga/timing-bounds.js';
import { periodBoundsS6 } from '../packages/silinx-fpga/src/fpga/s6/timing-bounds.js';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a}, the reference ${b}`);
const pinsLike = p => { const m = /^([A-D])[1-6]$/.exec(p); return m ? [1, 2, 3, 4, 5, 6].map(i => m[1] + i) : [p]; };

/** The routes' delays to every node within `most` ns of any source, base and last pin left out: relaxed until nothing changes.
 *  A node's own by the model's function itself, less that of no node. */
function relaxed(device, cost, sources, most) {
  const at = new Float64Array(device.nodeCount).fill(Infinity);
  for (const s of sources) at[s] = 0;
  for (let front = new Set(sources); front.size;) {
    const next = new Set();
    for (const n of front) device.forEachPip(n, (to, tile, pip, flags) => {
      const x = at[n] + cost[to];
      if (!(flags & 2) && x <= most && x < at[to] - 1e-12) { at[to] = x; next.add(to); }
    });
    front = next;
  }
  return at;
}

function reference(design, device) {
  const model = speedModelS6(design.part), w = model.wires, free = { ...w, base: 10, fanout: 0, pins: {} };
  const costs = new Map(), cost = Float64Array.from({ length: device.nodeCount }, (_, n) => {
    const name = nodeWire(device, n)[1];
    if (!costs.has(name)) costs.set(name, wireDelay(free, { ...pathCounts(device, [n, n]), fanout: 1 }) - 10);
    return costs.get(name);
  });
  const pinOf = n => wireDelay({ base: 10, fanout: 0, pins: w.pins, classes: {}, types: {}, other: 0 }, { ...pathCounts(device, [n, n]), fanout: 1 }) - 10;
  const graph = arcs => timingGraph(design, model, { arcs, clockPin: S6_CLOCK_PIN });
  const tg = graph(arcsS6(design, model)), routed = connDelaysS6(design, device, tg, model), insts = new Map(design.insts.map(i => [i.name, i]));
  const load = new Map(design.nets.map(n => [n.name, w.fanout * Math.max(0, n.inpins.length - 1)]));
  const node = (i, p) => (insts.get(i)?.placed ? device.sitePinNode(insts.get(i).site, p) : -1);
  // the sites an instance may take: any slice's, a block RAM's or a DSP48A1's of its type; the others' connections take none
  const sites = new Map(), sitesOf = i => {
    const { type } = insts.get(i), kind = /^SLICE/.test(type) ? 'SLICE' : /^(RAMB|DSP48)/.test(type) ? type : null;
    if (kind && !sites.has(kind)) sites.set(kind, (kind === 'SLICE' ? ['SLICEL', 'SLICEM', 'SLICEX'] : [kind]).flatMap(t => device.sites(t)).map(s => s.name));
    return [kind, sites.get(kind)];
  };
  const placed = Float64Array.from(routed), packed = new Float64Array(routed.length), from = new Map(), kinds = new Map(), ends = new Map(), best = new Map();
  tg.conns.forEach(({ net, fromPin: a, toPin: b }, i) => {
    const s = node(a.inst, a.pin), least = (at, nodes) => nodes.reduce((x, n) => (at[n] < Infinity ? Math.min(x, Math.max(0, at[n] + pinOf(n) + w.base + load.get(net))) : x), routed[i]);
    if (!(routed[i] > 0) || s < 0) return;
    if (!from.has(s)) from.set(s, relaxed(device, cost, [s], Math.max(...tg.conns.map((c, k) => (c.fromPin.inst === a.inst && c.fromPin.pin === a.pin ? routed[k] : 0))) - w.base));
    placed[i] = least(from.get(s), pinsLike(b.pin).map(p => node(b.inst, p)));
    const [ka, sa] = sitesOf(a.inst), [kb, sb] = sitesOf(b.inst), out = `${ka} ${a.pin}`;
    if (!ka || !kb) return;
    if (!kinds.has(out)) kinds.set(out, relaxed(device, cost, sa.map(x => device.sitePinNode(x, a.pin)).filter(n => n >= 0), 1.6));
    const pins = /^[A-D][1-6]$/.test(b.pin) ? ['A1', 'B1', 'C1', 'D1'].flatMap(pinsLike) : [b.pin], k = `${kb} ${pins}`;
    if (!ends.has(k)) ends.set(k, sb.flatMap(x => pins.map(p => device.sitePinNode(x, p))).filter(n => n >= 0));
    const key = `${out} ${k}`;   // (the ends' least, before the net's own fanout)
    if (!best.has(key)) best.set(key, ends.get(k).reduce((x, n) => Math.min(x, kinds.get(out)[n] + pinOf(n)), Infinity));
    packed[i] = Math.min(routed[i], Math.max(0, best.get(key) + w.base + load.get(net)));
  });
  // each slice's arcs the shortest of those of a site of each kind (its class is of its tile's kind and its column's parity)
  const { classes, ...plain } = model.arcs, all = [plain, ...Object.values(classes).map(c => ({ ...plain, ...c }))].map(arcs => arcsS6(design, { ...model, arcs }));
  const shortest = inst => {
    const of = all.map(f => f(inst)), pick = (k, at) => of[0][k].map((x, i) => x.map((y, j) => (j === at ? Math.min(...of.map(o => o[k][i][at])) : y)));
    return { ...of[0], comb: pick('comb', 2), setup: pick('setup', 1), clkToOut: pick('clkToOut', 1) };
  };
  return { placement: tg.analyze(placed).clocks, logic: graph(shortest).analyze(packed).clocks };
}

for (const [name, board] of [['blinky-fpga', 'nexys3'], ['traffic-fpga', 'mimas-v2'], ['micro80-fpga', 'nexys3']]) {
  test(`#10258 ${name} on the ${board}: the least periods as a search of another kind gives them, in the report and its text; the board's warnings alone`, { timeout: 300000 }, async (t) => {
    const into = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-bounds-s6-'));
    t.after(() => fs.rmSync(into, { recursive: true, force: true }));
    const { dir, project } = exampleProject(name, { board }, into);
    const job = await silinxFlow(dir, project, ['synth', 'translate', 'map', 'par', 'trce']);
    assert.equal(job.status, 'ok');
    assert.deepEqual([...new Set(job.lines.filter(l => /warning/i.test(l)))], board === 'mimas-v2' ? BOARD_WARNINGS['mimas-v2'][name] : []);
    const design = parseXdl(fs.readFileSync(path.join(dir, 'build/open/routed.xdl'), 'utf8')), device = loadDeviceCache(design.part);
    const sta = analyzeTimingS6(design, device), [b, ...others] = periodBoundsS6(design, device, sta), want = reference(design, device);
    assert.deepEqual([others, b.clock, b.period], [[], sta.clocks[0].clock, sta.clocks[0].period]);
    near(b.placement, want.placement[0].period, 'with this placement');
    near(b.logic, want.logic[0].period, 'with this logic');
    assert.ok(b.period > b.placement && b.placement > b.logic && b.logic > 0, JSON.stringify(b));
    const text = fs.readFileSync(path.join(dir, 'build/open/timing.txt'), 'utf8');
    assert.ok(text.endsWith(`\n\n${boundsText([b], () => 'clk').join('\n')}\n`), text.slice(-700));
    const { timing } = JSON.parse(fs.readFileSync(path.join(dir, 'build/reports.json'), 'utf8'));
    assert.deepEqual(timing.clocks.map(c => c.leastNs), [{ placement: +b.placement.toFixed(3), logic: +b.logic.toFixed(3) }]);
    // a clock through a LUT: none given; nor one with a load off its global buffer's tree (its PIPs to one flip-flop taken away)
    assert.deepEqual(periodBoundsS6(design, device, { ...sta, derived: [{ clock: b.clock }] }), []);
    const clock = design.nets.find(n => n.name === b.clock), last = device.sitePinNode(design.insts.find(i => i.name === clock.inpins[0].inst).site, clock.inpins[0].pin);
    const [tile, wire] = nodeWire(device, last), cut = { ...clock, pips: clock.pips.filter(p => !(p.tile === tile && p.to === wire)) };
    assert.ok(cut.pips.length < clock.pips.length, `${tile} ${wire}`);
    assert.deepEqual(periodBoundsS6({ ...design, nets: design.nets.map(n => (n === clock ? cut : n)) }, device, sta), []);
  });
}

test('#10258 a global buffer reaches every clock pin of the slices, block RAMs and DSP48A1s by as many nodes, on every supported Spartan-6', { timeout: 200000 }, () => {
  for (const [part, nodes] of [['xc6slx16csg324-3', 10], ['xc6slx45csg324-3', 12], ['xc6slx9csg324-2', 10], ['xc6slx9tqg144-2', 10]]) {
    const device = loadDeviceCache(part), level = new Int32Array(device.nodeCount).fill(-1), counts = new Map();
    let front = device.sites().filter(s => /^BUFG(MUX)?$/.test(s.type)).map(s => device.sitePinNode(s.name, 'O')).filter(n => n >= 0);
    for (const n of front) level[n] = 0;
    // (through the clock regions' own buffers, BUFH, which are PIPs through a site)
    while (front.length) {
      const next = [];
      for (const n of front) device.forEachPip(n, (to, tile, pip, flags) => {
        if (level[to] >= 0 || ((flags & 2) && !/BUFH|HCLK|CLK/.test(nodeWire(device, to)[1]))) return;
        level[to] = level[n] + 1; next.push(to);
      });
      front = next;
    }
    for (const s of device.sites()) if (/^(SLICE|RAMB|DSP48)/.test(s.type)) for (const p of ['CLK', 'CLKA', 'CLKB', 'CLKAWRCLK', 'CLKBRDCLK']) {
      const n = device.sitePinNode(s.name, p);
      if (n >= 0) counts.set(level[n], (counts.get(level[n]) ?? 0) + 1);
    }
    assert.deepEqual([...counts.keys()], [nodes], `${part}: ${JSON.stringify([...counts])}`);
  }
});
