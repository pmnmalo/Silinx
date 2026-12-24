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
import { boundsBy, boundsText, periodBounds } from '../packages/silinx-fpga/src/fpga/timing-bounds.js';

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
  // the sites an instance may take: any slice's, a block RAM's or a multiplier's of its type; the others' connections take none
  const sites = new Map(), sitesOf = i => {
    const { type } = insts.get(i), kind = /^SLICE[LM]$/.test(type) ? 'SLICE' : /^(RAMB|MULT)/.test(type) ? type : null;
    if (kind && !sites.has(kind)) sites.set(kind, (kind === 'SLICE' ? ['SLICEL', 'SLICEM'] : [kind]).flatMap(t => device.sites(t)).map(s => s.name));
    return [kind, sites.get(kind)];
  };
  const placed = Float64Array.from(routed), packed = new Float64Array(routed.length), from = new Map(), kinds = new Map(), best = new Map();
  tg.conns.forEach(({ fromPin: a, toPin: b }, i) => {
    if (!(routed[i] > 0)) return;
    const s = node(a.inst, a.pin);
    // (a margin over the longest: a way that ends in a LUT's faster pin goes over it before)
    if (!from.has(s)) from.set(s, relaxed(device, [s], Math.max(...tg.conns.map((c, k) => (c.fromPin === a ? routed[k] : 0))) + 0.2));
    placed[i] = Math.min(routed[i], ...pinsLike(b.pin).map(p => Math.max(0, (from.get(s).get(node(b.inst, p)) ?? Infinity) + SPEED_4.base)));
    const [ka, sa] = sitesOf(a.inst), [kb, sb] = sitesOf(b.inst), out = `${ka} ${a.pin}`;
    if (!ka || !kb) return;
    if (!kinds.has(out)) kinds.set(out, relaxed(device, sa.map(x => device.sitePinNode(x, a.pin)).filter(n => n >= 0), 1.5));
    const ends = /^[FG][1-4]$/.test(b.pin) ? [...pinsLike('F1'), ...pinsLike('G1')] : [b.pin];
    const key = `${out} ${kb} ${ends}`;
    if (!best.has(key)) best.set(key, sb.reduce((x, s1) => ends.reduce((y, p) => Math.min(y, kinds.get(out).get(device.sitePinNode(s1, p)) ?? Infinity), x), Infinity));
    packed[i] = Math.min(placed[i], Math.max(0, best.get(key) + SPEED_4.base));
  });
  return { placement: tg.analyze(placed).clocks, logic: tg.analyze(packed).clocks };
}

for (const [name, board, variant] of [['blinky-fpga', 'basys2', '100'], ['traffic-fpga', 'basys2', '100'], ['micro80-fpga', 'nexys2', '500']]) {
  test(`#10235 ${name} on the ${board}-${variant}: the least periods as a search of another kind gives them, in the report and its text; no warnings`, { timeout: 300000 }, async (t) => {
    const into = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-bounds-'));
    t.after(() => fs.rmSync(into, { recursive: true, force: true }));
    const { dir, project } = exampleProject(name, { board, variant }, into);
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

// a random device of one tile, a node per wire: routes of uneven lengths, which the real devices' regular slices do not have
function smallDevice(rand) {
  const n = 40, from = [], to = [], flags = [], outs = [0, 1, 2, 3, 4, 5], ins = [34, 35, 36, 37, 38, 39];
  for (let i = 0; i < 130; i++) { from.push(Math.floor(rand() * 34)); to.push(6 + Math.floor(rand() * 34)); flags.push(rand() < 0.1 ? 2 : 0); }
  const outStart = new Int32Array(n + 1), outPips = [];
  for (let w = 0; w < n; w++) { from.forEach((f, i) => { if (f === w) outPips.push(i); }); outStart[w + 1] = outPips.length; }
  const wires = Int32Array.from({ length: n }, (_, i) => i);
  // two sites, each with the outputs P, Q, R and the inputs F1, F2 (a LUT's, one another's) and C
  const pins = { P: 0, Q: 1, R: 2, F1: 0, F2: 1, C: 2 }, node = (s, p) => (/[PQR]/.test(p) ? outs : ins)[3 * +s.slice(1) + pins[p]];
  return { nodeCount: n, nodeStart: Int32Array.from({ length: n + 1 }, (_, i) => i), nodeWires: wires, nodeOf: wires, wireTile: new Int32Array(n), tileTemplate: [0], tileWireBase: [0],
    templates: [{ from, to, flags, outStart, outPips }], sites: () => [{ name: 'S0' }, { name: 'S1' }], sitePinNode: node,
    forEachPip: (a, fn) => { for (let q = outStart[a]; q < outStart[a + 1]; q++) fn(to[outPips[q]], 0, outPips[q], flags[outPips[q]]); } };
}

test('#10258 the short cuts of the search on 400 small random devices: each connection\'s least as a search of every route gives it', () => {
  let seed = 10258, shorter = 0;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let run = 0; run < 400; run++) {
    const device = smallDevice(rand), cost = Float64Array.from({ length: 40 }, () => (rand() < 0.1 ? 0 : rand() * 0.3)), last = Float64Array.from({ length: 40 }, () => rand() * 0.3 - 0.06);
    const design = { insts: [{ name: 'a', type: 'S', site: 'S0', placed: true }, { name: 'b', type: 'S', site: 'S1', placed: true }] };
    const conns = ['P', 'Q', 'R'].flatMap(p => ['F1', 'C'].map(q => ({ net: p, fromPin: { inst: 'a', pin: p }, toPin: { inst: 'b', pin: `${q}` } })));
    const all = (starts, ends) => {
      const at = new Float64Array(40).fill(Infinity);
      for (const s of starts) at[s] = 0;
      for (let i = 0; i < 40; i++) for (let n = 0; n < 40; n++) device.forEachPip(n, (to, t, p, flags) => { if (!(flags & 2)) at[to] = Math.min(at[to], at[n] + cost[to]); });
      return Math.min(...ends.map(e => at[e] + last[e]));
    };
    const like = pin => (/^F/.test(pin) ? ['F1', 'F2'] : [pin]), of = (s, pins) => pins.map(p => device.sitePinNode(s, p));
    conns.forEach((c, i) => {
      const placement = Math.max(0, all(of('S0', [c.fromPin.pin]), of('S1', like(c.toPin.pin))) + 0.1);
      const logic = Math.max(0, all(['S0', 'S1'].flatMap(s => of(s, [c.fromPin.pin])), ['S0', 'S1'].flatMap(s => of(s, like(c.toPin.pin)))) + 0.1);
      const routed = conns.map(() => 1 + rand());
      // (a graph whose slowest path is one connection alone, i, asked first or after another of the same output or input)
      const graph = { conns, analyze: d => ({ clocks: [{ clock: 'k', period: d[i], path: [{ kind: 'net', ...c.toPin, pin: c.toPin.pin }] }] }) };
      const one = { ...graph, conns: conns.map((x, k) => (k === i ? x : { ...x, toPin: { ...x.toPin, inst: `b${k}` } })) };
      const sites = { insts: [...design.insts, ...conns.map((x, k) => ({ name: `b${k}`, type: 'S', site: 'S1', placed: true }))] };
      const [b] = boundsBy(sites, device, [{ clock: 'k', period: routed[i] }], { cost, end: n => last[n], base: 0.1, extra: () => 0, pinsLike: like, lutPins: ['F1', 'F2'], slices: ['S'],
        siteKind: () => 'SLICE', graph: one, packed: one, routed });
      near(b.placement, Math.min(routed[i], placement), `device ${run}, ${c.fromPin.pin} to ${c.toPin.pin}, as placed`);
      near(b.logic, Math.min(routed[i], placement, logic < Infinity ? logic : 0), `device ${run}, ${c.fromPin.pin} to ${c.toPin.pin}, anywhere`);
      if (logic < placement) shorter++;
    });
  }
  assert.ok(shorter > 500, `${shorter} shorter elsewhere`);
});
