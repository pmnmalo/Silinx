// Critical-path swaps against nextpnr's seeds in the same time (#9521, scripts/critical-swaps.mjs and -families.mjs): a swap
// undone gives the placement back, the search keeps the circuit and is never slower than where it started, on the iCE40, the
// ECP5 and the Gowin; the comparison sees a changed connection, and through the Gowin's pass-through LUTs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Placement, candidate, circuitDifferences, criticalCells, measureWay, random, routeRun, seedRun, swapSearch, windowSearch, wire } from '../scripts/critical-swaps.mjs';
import { FAMILIES, Places, measureFamily, pick, runner, search } from '../scripts/critical-swaps-families.mjs';
import { runYosys } from '@yowasp/yosys';

const DESIGN = `module d(input clk, input [5:0] a, output reg [5:0] q);
  reg [5:0] r = 0, s = 0;
  always @(posedge clk) begin r <= a ^ {s[2:0], s[5:3]}; s <= (r & a) | (s ^ {r[0], r[5:1]}); q <= s[0] ? r : (s & ~a); end
endmodule\n`;
const quiet = { stdout: null, stderr: null };
const synth = async cmd => { const o = (await runYosys(['-q', '-p', `read_verilog -sv d.v; ${cmd} -top d -json n.json`], { 'd.v': DESIGN }, quiet))['n.json']; return typeof o === 'string' ? o : new TextDecoder().decode(o); };
const CST = ['clk 52', ...[25, 26, 27, 28, 29, 30].map((p, i) => `a[${i}] ${p}`), ...[31, 32, 33, 34, 35, 40].map((p, i) => `q[${i}] ${p}`)].map(l => l.split(' ')).map(([n, p]) => `IO_LOC "${n}" ${p};`).join('\n');
const HAND = (drive, extra = {}) => ({ modules: { d: { cells: {
  a: { type: 'LUT4', parameters: { INIT: '01' }, port_directions: { F: 'output', I0: 'input' }, connections: { F: [drive], I0: ['0'] } },
  b: { type: 'DFF', parameters: {}, port_directions: { D: 'input', Q: 'output' }, connections: { D: [drive], Q: [9] } }, ...extra } } } });

test('random repeats for a seed, wire grows with the distance', () => {
  const a = random(3), b = random(3), v = Array.from({ length: 5 }, a);
  assert.deepEqual(v, Array.from({ length: 5 }, b));
  assert.ok(v.every(x => x >= 0 && x < 1));
  assert.ok(wire(0, 1) < wire(2, 2) && wire(2, 2) < wire(3, 4) && wire(3, 4) < wire(8, 8));
});

test('circuitDifferences: none for nets numbered again or a pass-through LUT, a changed connection or cell found', () => {
  assert.deepEqual(circuitDifferences(HAND(5), HAND(7)), []);
  const through = HAND(5);
  through.modules.d.cells.b_passthrough_lut$ = { type: 'LUT4', parameters: { INIT: '00000000000000001111111100000000' }, port_directions: { F: 'output', I3: 'input' }, connections: { F: [12], I3: [5] } };
  through.modules.d.cells.b.connections.D = [12];
  assert.deepEqual(circuitDifferences(HAND(5), through), []);
  const wrong = HAND(5); wrong.modules.d.cells.b.connections.D = ['1'];
  assert.deepEqual(circuitDifferences(HAND(5), wrong), ['b']);
  assert.deepEqual(circuitDifferences(HAND(5), HAND(5, { c: HAND(6).modules.d.cells.a })), ['c']);
});

test('the iCE40: a swap undone gives the placement back; the search keeps the circuit and is never slower', { timeout: 120000 }, async () => {
  const net = await synth('synth_ice40'), start = await seedRun(net, 1), P = new Placement(start.placed), before = P.text(), crit = P.critical();
  assert.ok(crit > 0);
  const path = criticalCells(start.report, P), c = candidate(P, path, random(1), new Set());
  assert.ok(path.length && c, 'a swap to try');
  P.swap(c.from, c.to); assert.notEqual(P.text(), before);
  P.swap(c.from, c.to); assert.deepEqual([P.text(), P.critical()], [before, crit]);
  assert.deepEqual(circuitDifferences(start.placed, (await routeRun(before)).placed), []);
  const s = await swapSearch(start, { routes: 6 });
  assert.ok(s.best.mhz >= start.mhz && s.routed <= 6);
  assert.deepEqual(circuitDifferences(start.placed, s.best.placed), []);
  assert.deepEqual(await windowSearch(start, { ms: 10 }), { best: start, routed: 0, aborted: null });   // (no time left)
  const m = await measureWay('seeds', net, { seconds: 1, head: 2 });
  assert.ok(m.mhz >= m.ten && m.ten >= m.start && m.seeds >= 1);
  assert.equal(m.differences, 0);
});

for (const [family, cst] of [['ecp5', ''], ['gowin', CST]]) {
  test(`the ${family}: a swap undone gives the places back; the search keeps the circuit and is never slower`, { timeout: 120000 }, async () => {
    const net = await synth(FAMILIES[family].synth), nextpnr = await runner(family, net, cst), start = await nextpnr.seed(1), P = new Places(family, start.placed);
    const before = [...P.bels()].sort(), path = criticalCells(start.report, P), c = pick(P, path, random(1), new Set());
    assert.ok(path.length && c, 'a swap to try');
    P.swap(c.from, c.to); assert.notDeepEqual([...P.bels()].sort(), before);
    P.swap(c.from, c.to); assert.deepEqual([...P.bels()].sort(), before);
    const s = await search(family, nextpnr, start, { routes: 4 });
    assert.ok(s.best.mhz >= start.mhz && s.routed <= 4);
    assert.deepEqual(circuitDifferences(start.placed, s.best.placed), []);
    const m = await measureFamily(family, 'seeds', net, cst, { seconds: 1, head: 2 });
    assert.deepEqual([m.family, m.differences, m.mhz >= m.start], [family, 0, true]);
  });
}
