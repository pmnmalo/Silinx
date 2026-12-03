// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's component view (web/js/circuit-components.js, #6590): a multi-device project's bench as its components.
// Its boards and instruments each a block where its part is (its label, its board or kind, its key setting, its
// interfaces as ports), its cables links between two ports (their labels), its MQTT links dashed to their broker, the
// other parts counted, not drawn; a block and a cable's link selectable as in the parts view (data-kind, data-id). Drawn
// on a small stand-in for the DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';

class El {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...c) { this.children.push(...c); }
  prepend(...c) { this.children.unshift(...c); }
}
globalThis.Node ??= El;
globalThis.document ??= { createElementNS: (_, tag) => new El(tag), createElement: (tag) => new El(tag), createTextNode: (t) => t };
const { componentsOf, drawComponents } = await import('../web/js/circuit-components.js');
const { normalizeCircuit } = await import('../core/circuit.js');
const { partDef } = await import('../core/circuit-parts.js');

// every element of `e`, depth first
const all = (e) => [e, ...(e.children ?? []).filter((c) => c instanceof El).flatMap(all)];
const texts = (e) => all(e).filter((x) => x.tag === 'text').map((x) => x.children.join(''));
const BENCH = normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'bench', system: 's',
  parts: [
    { id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', firmware: 'uno/hello.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }] },
    { id: 'F1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga', module: 'uart', interfaces: [{ name: 'uart', kind: 'uart', tx: 'JA2', rx: 'JA3', baud: 9600, frame: '8N1' }] },
    { id: 'T1', type: 'terminal', x: 40, y: 30, label: 'term' },
    { id: 'D1', type: 'led', x: 9, y: -4, color: 'green' }],
  wires: [], cables: [{ id: 'serial', a: 'uno.Serial', b: 'fpga.uart' }] });

test('#6590 a bench\'s components: its boards and instruments, its cables, the other parts counted', () => {
  const c = componentsOf(BENCH, { path: 'bench/bench.circ.json', labels: { serial: 'UART · 9600 8N1' } });
  assert.deepEqual(c.nodes.map((n) => [n.part.id, n.node.id, n.kind]), [['A1', 'uno', 'mcu'], ['F1', 'fpga', 'fpga'], ['T1', 'term', 'terminal']]);
  assert.deepEqual(c.links, [{ id: 'serial', a: 'uno.Serial', b: 'fpga.uart', label: 'UART · 9600 8N1', cable: true }]);
  assert.equal(c.hidden, 1, 'the LED');
  // (no bench part: none)
  assert.deepEqual(componentsOf(normalizeCircuit({ name: 'c', parts: [{ id: 'D1', type: 'led', x: 0, y: 0 }], wires: [] })), { nodes: [], links: [], hidden: 1 });
});

test('#6590 drawn: a block each where its part is, its lines and ports; the cable a link with its label; selection; counts and bounds', () => {
  const c = componentsOf(BENCH, { path: 'bench/bench.circ.json', labels: { serial: 'UART · 9600 8N1' } });
  const d = drawComponents(c, { sel: { kind: 'part', id: 'F1' } });
  const blocks = all(d.g).filter((e) => e.attrs['data-kind'] === 'part');
  assert.deepEqual(blocks.map((b) => [b.attrs['data-id'], b.attrs.class]), [['A1', 'circ-comp circ-comp-mcu'], ['F1', 'circ-comp circ-comp-fpga circ-sel'], ['T1', 'circ-comp circ-comp-terminal']]);
  assert.deepEqual(texts(blocks[0]), ['uno', 'Arduino Uno', 'hello.hex', 'Serial · UART']);
  assert.deepEqual(texts(blocks[1]), ['fpga', 'Digilent Basys2', 'uart', 'uart · UART']);
  assert.deepEqual(texts(blocks[2]).slice(0, 2), ['term', 'Terminal']);
  // (each where its part is, over its footprint, scaled to it as far as its aspect lets it, #6718: 20 px a grid step; the
  // Terminal's smaller than a block, not scaled)
  const at = blocks.map((b) => b.children[0].attrs.transform.match(/^translate\(([-\d.]+),([-\d.]+)\) scale\(([\d.]+)\)$/).slice(1).map(Number));
  const want = BENCH.parts.filter((p) => p.label).map((p) => {
    const z = partDef(p.type).size, w = (z.x1 - z.x0) * 20, h = (z.y1 - z.y0) * 20;
    return [(p.x + z.x0) * 20, (p.y + z.y0) * 20, Math.max(1, Math.min(w / 180, h / 78))];
  });
  assert.deepEqual(at.map((v) => v.map((x) => +x.toFixed(2))), want.map((v) => v.map((x) => +x.toFixed(2))));
  assert.deepEqual(at.map(([, , k]) => +k.toFixed(2)), [3, 4.81, 1]);
  // (the cable: from uno's right side (its block 180 px wide, scaled) to fpga's left side, under the blocks, its label)
  const link = all(d.g).find((e) => e.attrs['data-kind'] === 'cable');
  assert.equal(link.attrs['data-id'], 'serial');
  const [x0, x1] = [at[0][0] + 180 * at[0][2], at[1][0]];
  assert.ok(link.children[0].attrs.d.startsWith(`M${x0},`) && link.children[0].attrs.d.includes(` ${x1},`), link.children[0].attrs.d);
  assert.deepEqual(texts(link), ['serial · UART · 9600 8N1']);
  assert.equal(d.g.children[0].attrs.class, 'circ-comp-links', 'the links under the blocks');
  assert.deepEqual(d.counts, ['3 components · 1 link', '1 other part: Components again shows it']);
  // (its bounds: its blocks', two grid steps around)
  const r = Math.max(...at.map(([x, , k]) => x + 180 * k)), b = Math.max(...at.map(([, y, k]) => y + 78 * k));
  assert.deepEqual(d.box, { l: Math.min(...at.map(([x]) => x)) - 40, t: Math.min(...at.map(([, y]) => y)) - 40, r: r + 40, b: b + 40 });
  // (plurals: two other parts)
  const two = componentsOf(normalizeCircuit({ ...BENCH, parts: [...BENCH.parts, { id: 'D2', type: 'led', x: 20, y: -4 }] }), { path: 'bench/bench.circ.json' });
  assert.deepEqual(drawComponents(two).counts.at(-1), '2 other parts: Components again shows them');
  // (a cable selected; a node with no setting yet, no interface)
  const sel = drawComponents(c, { sel: { kind: 'cable', id: 'serial' } });
  assert.equal(all(sel.g).find((e) => e.attrs['data-kind'] === 'cable').attrs.class, 'circ-comp-link circ-sel');
  const bare = componentsOf(normalizeCircuit({ name: 'b', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga' }], wires: [] }), { path: 'bench/bench.circ.json' });
  assert.deepEqual(texts(drawComponents(bare).g), ['fpga', 'Digilent Basys2', 'no top module yet', 'no interface']);
});
