// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's component view (#6590, the bench-only design's phase 3): a System project's bench drawn as its
// components, each board and instrument part a block (its label, the node's id; its board or kind; its key setting: an
// FPGA's top module, a microcontroller's firmware, a Zynq's PS program) with its interfaces as its ports, each cable a
// link between two ports (its label, its kind and settings), each MQTT link to its broker dashed. The other parts (LEDs,
// switches, breadboards) are not drawn: the status line counts them. Each block stands where its part is on the bench,
// so the view has no layout of its own. A block is a group with data-kind part and data-id its part's id, a cable's link
// one with data-kind cable (a click selects it, as in the parts view). Loaded on first use (circuit-editor.js). Its
// look: web/css/circuit-editor.css.
import { sv } from './dom.js';
import { partDef } from '/core/circuit-parts.js';
import { benchSystem, partNodeKind, linkEnd } from '/core/system-doc.js';

const P = 20;   // (circuit-draw.js's grid step)
const W = 9 * P, ROW = 18, HEAD = 3 * ROW;
const KIND = { fpga: 'FPGA', mcu: 'Microcontroller', terminal: 'Terminal', broker: 'MQTT broker' };
const lc = (s) => String(s ?? '').toLowerCase();
// a node's key setting, its block's third line: [text, its own words (not translated)]
const keyOf = (n) => {
  if (n.module || n.firmware) return [n.ps ? `${n.module || '?'} · PS ${n.ps.split('/').pop()}` : n.module || n.firmware.split('/').pop(), true];
  return [{ fpga: 'no top module yet', mcu: 'no firmware yet' }[n.kind] ?? '', false];
};

/** The bench `m` (a circuit, normalized; its path `path`) as its components: { nodes ([{ part, node, kind }]), links
 *  ([{ id, a, b, label, cable }]: its cables, then its MQTT links), hidden (how many parts are not drawn) }. `labels`: the
 *  cables' labels by id (core/circuit-cables.js cableLabel's). */
export function componentsOf(m, { path, labels = {} } = {}) {
  const sys = benchSystem(m, { path, defOf: partDef });
  const nodes = [];
  for (const p of m.parts) {
    const kind = partNodeKind(p, partDef(p.type));
    const n = kind && sys.nodes.find((x) => lc(x.id) === lc(p.label || p.id));
    if (n) nodes.push({ part: p, node: n, kind });
  }
  const links = [
    ...(m.cables ?? []).map((c) => ({ id: c.id, a: c.a, b: c.b, label: labels[c.id] ?? null, cable: true })),
    ...sys.links.filter((l) => l.kind === 'mqtt').map((l) => ({ id: l.id, a: l.a, b: l.b, label: 'MQTT', cable: false })),
  ];
  return { nodes, links, hidden: m.parts.length - nodes.length };
}

/** The components `c` (componentsOf's) drawn: { g, counts (its status line's), box ({ l, t, r, b }: their bounds, for
 *  fit; null: none) }; `sel` the editor's selection. */
export function drawComponents(c, { sel = null } = {}) {
  const g = sv('g', { class: 'circ-components' }), at = new Map(), box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  // the blocks: where their parts are
  for (const { part: p, node: n, kind } of c.nodes) {
    const x = p.x * P, y = p.y * P, ifs = n.interfaces ?? [], h = HEAD + Math.max(1, ifs.length) * ROW + 6;
    const [key, own] = keyOf(n);
    const e = sv('g', { class: `circ-comp circ-comp-${kind}${sel?.kind === 'part' && sel.id === p.id ? ' circ-sel' : ''}`, 'data-kind': 'part', 'data-id': p.id });
    e.append(sv('rect', { x, y, width: W, height: h, rx: 6, class: 'circ-comp-box' }),
      sv('text', { x: x + 8, y: y + ROW - 3, class: 'circ-comp-id', 'data-no-i18n': 'true' }, n.id),
      sv('text', { x: x + 8, y: y + 2 * ROW - 3, class: 'circ-comp-kind' }, n.board ? partDef(p.type).title : KIND[kind]),
      sv('text', { x: x + 8, y: y + 3 * ROW - 3, class: 'circ-comp-key', ...(own ? { 'data-no-i18n': 'true' } : {}) }, key),
      sv('line', { x1: x, y1: y + HEAD + 2, x2: x + W, y2: y + HEAD + 2, class: 'circ-comp-rule' }));
    ifs.forEach((f, i) => {
      const py = y + HEAD + (i + 1) * ROW - 4;
      e.append(sv('text', { x: x + W / 2, y: py, 'text-anchor': 'middle', class: 'circ-comp-port', 'data-no-i18n': 'true' }, `${f.name} · ${String(f.kind).toUpperCase()}`));
      at.set(lc(`${n.id}.${f.name}`), { x, y: py - 4, w: W });
    });
    if (!ifs.length) e.append(sv('text', { x: x + W / 2, y: y + HEAD + ROW - 4, 'text-anchor': 'middle', class: 'circ-comp-none' }, 'no interface'));
    at.set(lc(n.id), { x, y: y + h / 2, w: W });
    g.append(e);
    Object.assign(box, { l: Math.min(box.l, x), t: Math.min(box.t, y), r: Math.max(box.r, x + W), b: Math.max(box.b, y + h) });
  }
  // the links: from the side of each port that faces the other block, under the blocks
  const under = sv('g', { class: 'circ-comp-links' });
  for (const l of c.links) {
    const a = at.get(lc(l.a)) ?? at.get(lc(linkEnd(l.a)?.node)), b = at.get(lc(l.b)) ?? at.get(lc(linkEnd(l.b)?.node));
    if (!a || !b) continue;
    const right = a.x + a.w / 2 <= b.x + b.w / 2;
    const x0 = right ? a.x + a.w : a.x, x1 = right ? b.x : b.x + b.w, mx = (x0 + x1) / 2;
    const d = `M${x0},${a.y}C${mx},${a.y} ${mx},${b.y} ${x1},${b.y}`;
    const e = sv('g', { class: `circ-comp-link${l.cable ? '' : ' circ-comp-mqtt'}${sel?.kind === 'cable' && sel.id === l.id ? ' circ-sel' : ''}`, ...(l.cable ? { 'data-kind': 'cable', 'data-id': l.id } : {}) });
    e.append(sv('path', { d, class: 'circ-cable-hit' }), sv('path', { d, class: 'circ-comp-wire' }),
      sv('text', { x: mx, y: (a.y + b.y) / 2 - 6, 'text-anchor': 'middle', class: 'circ-cable-label', 'data-no-i18n': 'true' }, l.label ? `${l.id} · ${l.label}` : l.id));
    under.append(e);
  }
  g.prepend(under);
  // (its status line: its components and links, the parts it does not draw)
  const counts = [`${c.nodes.length} component(s) · ${c.links.length} link(s)`, c.hidden ? `${c.hidden} other part(s): Components again shows them` : null].filter(Boolean);
  return { g, counts, box: Number.isFinite(box.l) ? { l: box.l - 2 * P, t: box.t - 2 * P, r: box.r + 2 * P, b: box.b + 2 * P } : null };
}
