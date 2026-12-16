// Arrange of an ASM chart and of a state diagram (#8614: core/asm-arrange.js arrangeAsm and core/fsm.js arrangeFsm, out of
// the editors, web/js/asm-layout.js and web/js/fsm-view.js, the MCP's set_fsm arrange through them): the examples' charts
// laid out as core/asm-layout.js asmLayout places them, their bends dropped; the layered layout when it fails; the
// diagrams' states where core/fsm.js autoLayout puts them, their bends and the reset's angle dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrangeAsm } from '../core/asm-arrange.js';
import { asmLayout, nodeSize } from '../core/asm-layout.js';
import { normalizeModel } from '../core/asm.js';
import { arrangeFsm, autoLayout, normalizeFsm } from '../core/fsm.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ASMS = ['examples/blinky-fpga/src/speed_ctrl.asm.json', 'examples/lock-fpga/src/timer.asm.json'];
const FSMS = ['examples/lock-fpga/src/lock.fsm.json', 'examples/traffic-fpga/src/traffic.fsm.json', 'test-designs/vending/src/vending.fsm.json'];

test('#8614 arrangeAsm: the examples\' charts where asmLayout places them, their bends dropped, nothing else changed', () => {
  for (const rel of ASMS) {
    const m = normalizeModel(read(rel));
    for (const n of m.nodes) { n.x += 333; n.y -= 77; }
    if (m.edges[0]) m.edges[0].points = [[1, 2]];
    const want = new Map(asmLayout(m).nodes.map((n) => [n.id, [n.x, n.y]]));
    const before = JSON.parse(JSON.stringify(m));
    assert.equal(arrangeAsm(m), true, rel);
    assert.deepEqual(m.nodes.map((n) => [n.x, n.y]), m.nodes.map((n) => want.get(n.id)), rel);
    assert.ok(m.edges.every((e) => !('points' in e)), rel);
    // (the boxes' contents, the edges, the chart's settings: as they were)
    const strip = (c) => ({ ...c, nodes: c.nodes.map(({ x, y, ...n }) => n), edges: c.edges.map(({ points, ...e }) => e) });
    assert.deepEqual(strip(m), strip(before), rel);
  }
});

test('#8614 arrangeAsm: an empty chart is left as it is', () => {
  const m = { name: 'x', nodes: [], edges: [] };
  assert.equal(arrangeAsm(m), false);
  assert.deepEqual(m, { name: 'x', nodes: [], edges: [] });
});

test('#8614 arrangeAsm: the layered layout when asmLayout fails, on the grid, top-down from the initial state, the false exit on the right', () => {
  const m = normalizeModel({ name: 'c', initial: 's0', nodes: [
    { id: 's0', type: 'state', name: 'S0', actions: [], x: 0, y: 0 },
    { id: 'd', type: 'decision', cond: 'go', x: 0, y: 0 },
    { id: 's1', type: 'state', name: 'S1', actions: [], x: 0, y: 0 },
    { id: 's2', type: 'state', name: 'S2', actions: [], x: 0, y: 0 },
  ], edges: [
    { id: 'e1', from: 's0', to: 'd', port: 'next' }, { id: 'e2', from: 'd', to: 's1', port: 'true' },
    { id: 'e3', from: 'd', to: 's2', port: 'false', points: [[5, 5]] }, { id: 'e4', from: 's1', to: 's0', port: 'next' },
    { id: 'e5', from: 's2', to: 's0', port: 'next' },
  ] });
  // (asmLayout fails: its copy of the chart cannot be made)
  Object.defineProperty(m, 'toJSON', { value() { throw new Error('no copy'); } });
  assert.throws(() => asmLayout(m), /no copy/);
  const sizes = [];
  assert.equal(arrangeAsm(m, (n) => { sizes.push(n.id); return nodeSize(n); }), true);
  assert.ok(sizes.length, 'the sizes given used');
  const at = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  for (const n of m.nodes) assert.ok(n.x % 20 === 0 && n.y % 20 === 0, `${n.id} on the grid`);
  assert.ok(at.s0.y < at.d.y && at.d.y < at.s1.y, 'top-down');
  assert.equal(at.s1.y, at.s2.y, 'one layer');
  assert.ok(at.s2.x > at.s1.x, 'the false exit on the right');
  assert.equal(at.s0.x, at.d.x);
  assert.ok(m.edges.every((e) => !('points' in e)));
});

test('#8614 arrangeFsm: the states where autoLayout puts them, the bends and the reset\'s angle dropped, in place', () => {
  for (const rel of FSMS) {
    const m = normalizeFsm(read(rel));
    for (const s of m.states) { s.x = 7; s.y = 9; }
    if (m.transitions[0]) { m.transitions[0].bend = 30; m.transitions[0].angle = 1; }
    m.entryAngle = 2;
    const want = autoLayout(m).states;
    assert.equal(arrangeFsm(m), m, rel);
    assert.deepEqual(m.states.map((s) => [s.x, s.y]), m.states.map((s) => { const p = want.find((x) => x.id === s.id); return [p.x, p.y]; }), rel);
    assert.ok(m.transitions.every((t) => !('bend' in t) && !('angle' in t)), rel);
    assert.ok(!('entryAngle' in m), rel);
  }
});
