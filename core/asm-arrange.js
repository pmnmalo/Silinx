// An ASM chart's Arrange (#8614: out of web/js/asm-layout.js, the editor's and the MCP's): the layout of the charts
// extracted from HDL (core/asm-layout.js asmLayout: state blocks top-down in BFS order, every-cycle blocks in a column on
// the right), or a layered layout when it is not available.
import { asmLayout, nodeSize as coreSize } from './asm-layout.js';

const GRID = 20;

/** Arrange the chart `m` in place (its boxes moved, its edges' bends dropped); `nodeSize` the boxes' sizes (the
 *  editor's, as drawn in its notation). False when the chart has no box. */
export function arrangeAsm(m, nodeSize = coreSize) {
  if (!m.nodes.length) return false;
  try {
    const pos = new Map(asmLayout(m).nodes.map((n) => [n.id, n]));
    for (const n of m.nodes) { const p = pos.get(n.id); if (p) { n.x = p.x; n.y = p.y; } }
    for (const e of m.edges) delete e.points;
    return true;
  } catch { /* fallback */ }
  layeredArrange(m, nodeSize);
  return true;
}

function layeredArrange(m, nodeSize) {
  const nodeById = (id) => m.nodes.find((n) => n.id === id);
  const exitsOf = (id) => {
    const o = {};
    for (const e of m.edges) if (e.from === id && !o[e.port]) o[e.port] = e;
    return o;
  };
  const caseExits = (id) => m.edges.filter((e) => e.from === id);
  const layer = new Map(), parentOf = new Map();
  const order = [];
  const bfs = (start) => {
    if (layer.has(start)) return;
    let base = 0;
    for (const v of layer.values()) base = Math.max(base, v + 1);
    layer.set(start, base); order.push(start);
    const q = [start];
    while (q.length) {
      const id = q.shift();
      const ex = exitsOf(id);
      const ports = nodeById(id)?.type === 'case' ? caseExits(id).map((e) => e.port) : ['next', 'true', 'false'];
      for (const p of ports) {
        const e = ex[p];
        if (!e || layer.has(e.to) || !nodeById(e.to)) continue;
        layer.set(e.to, layer.get(id) + 1); parentOf.set(e.to, { id, port: p }); order.push(e.to); q.push(e.to);
      }
    }
  };
  if (nodeById(m.initial)) bfs(m.initial);
  for (const n of m.nodes) if (n.type === 'state') bfs(n.id);
  for (const n of m.nodes) bfs(n.id);
  const layers = [];
  for (const id of order) (layers[layer.get(id)] ||= []).push(nodeById(id));
  let y = 0;
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    if (!L) continue;
    const maxH = Math.max(...L.map((n) => nodeSize(n).h));
    const hasState = L.some((n) => n.type === 'state');
    y += maxH / 2 + (hasState && li ? 24 : 0);
    const want = L.map((n) => {
      const p = parentOf.get(n.id);
      if (!p) return 0;
      const par = nodeById(p.id);
      if (p.port === 'false') {
        const dir = par.flip ? -1 : 1;
        return par.x + dir * (nodeSize(par).w / 2 + nodeSize(n).w / 2 + 50);
      }
      return par.x;
    });
    const idxs = L.map((_, i) => i).sort((a, b) => want[a] - want[b] || a - b);
    const xs = [];
    idxs.forEach((i, k) => {
      let x = want[i];
      if (k) {
        const pi = idxs[k - 1];
        const min = xs[pi] + nodeSize(L[pi]).w / 2 + nodeSize(L[i]).w / 2 + 50;
        x = Math.max(x, min);
      }
      xs[i] = x;
    });
    const shift = xs.reduce((s, x, i) => s + (x - want[i]), 0) / xs.length;
    L.forEach((n, i) => { n.x = Math.round((xs[i] - shift) / GRID) * GRID; n.y = Math.round(y / GRID) * GRID; });
    y += maxH / 2 + 60;
  }
  for (const e of m.edges) delete e.points;
}

