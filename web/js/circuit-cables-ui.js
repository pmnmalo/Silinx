// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's communication cables (#6328, core/circuit-cables.js), on a multi-device project's bench (`bench()`: the
// circuit's path, its project's System and the drawings' and constraints' texts; drawings.js gives it): the Cable tool (a
// click on a board, its interface chosen in a menu, then on another board, one of that kind: the cable added, Esc or
// another tool: none; a board with no interface: a menu of those its board takes, the one chosen added, #7790), and the cables' wires, as the System's wiring resolves them, for the drawing. A circuit that is no
// System's bench has no cables to draw and no Cable tool.
import { popupMenu } from './ui.js';
import { partDef, partPins, partDefOf } from '/core/circuit-parts.js';
import { normalizeCircuit } from '/core/circuit.js';
import { addCable, cableWires, cableLabel, placeBoard, boardNodeText, withBenchInterfaces } from '/core/circuit-cables.js';
import { addNode, freeId } from '/core/bench-edit.js';
import { analyzeSystem } from '/core/bench-check.js';
import { isNodePart } from '/core/bench-doc.js';
import { NODE_PROPS, BENCH_PATH, benchModelOf } from '/core/bench-doc.js';
import { firstDeviceLabelled } from '/core/device-folder.js';

import { cableAdds, addCableInterface, addKey, noCableInterface } from '/core/bench-node.js';
import { addLabel } from './circuit-device-ifaces.js';

// the root's folders of the project `pj`'s files
const rootFolders = (pj) => [...new Set((pj?.files ?? []).map((f) => String(f.path ?? f).split('/')).filter((s) => s.length > 1).map((s) => s[0]))];
// (a board or an instrument, a Terminal: a cable's end, #6433)
const isBoard = (t) => isNodePart(partDef(t));
const CONSTRAINTS = /\.(ucf|xdc|pcf|lpf|cst|ccf|qsf|pdc)$/i;
// a board part's pins on the grid, with what its definition says of each (its name, its package pin)
const pinsOf = (p) => { const d = partDefOf(p); return partPins(p).map((q) => ({ ...d.pins.find((x) => x.n === q.n), x: q.x, y: q.y })); };

/** { available(), cables() (the drawing's: [{ cable, label, wires, wiring }]: `wiring` its wires as analyzeSystem gives
 *  them, #6657), click(hit, event) (true: the Cable tool's),
 *  placed(added) (a part placed, addPart's result: applied, a board's node added with it, #6328, #9261), reset() } of mountCircuitEditor. */
export function mountCircuitCables({ M, bench, applyEdit, setTool, status }) {
  let pending = null, memo = { key: null, list: null };
  let placing = Promise.resolve();   // (the boards placed: their nodes being saved, #7867)
  const ctx = () => { const b = bench?.(); return b?.system?.nodes?.some((n) => n.circuit === b.path) ? b : null; };
  const lc = (s) => String(s ?? '').toLowerCase();
  // the node a board part stands for, and its interfaces
  const nodeOf = (b, p) => sysOf(b).nodes.find((n) => lc(n.id) === lc(p.label || p.id)) ?? null;
  // (its interfaces its board parts' on the bench, those added and not saved yet among them, #7790)
  const sysOf = (b) => withBenchInterfaces(b.system, M(), { path: b.path, defOf: partDef });
  const used = (b, e) => (M().cables ?? []).some((c) => [c.a, c.b].includes(e)) || (b.system.links ?? []).some((l) => [l.a, l.b].includes(e));
  // (a network's hub, an MQTT broker: its MQTT interface every client's link's end, #6701)
  const hub = (n) => !!NODE_PROPS[n.kind]?.includes('links');

  function cables() {
    const b = ctx();
    if (!b || !M().cables?.length) return null;
    // (a route's bend left out of the key, #7818: a cable dragged, its wiring not worked out again at each step)
    const bends = (list) => list.map((c) => ({ ...c, bend: M().cables.find((x) => x.id === c.cable)?.bend ?? null }));
    const key = JSON.stringify([M().parts, M().cables.map(({ bend, ...c }) => c)]);
    if (memo.key === key && memo.texts === b.texts && memo.system === b.system) return bends(memo.list);
    const constraints = Object.fromEntries(Object.entries(b.texts ?? {}).filter(([f]) => CONSTRAINTS.test(f)));
    const wiring = analyzeSystem(b.system, { circuits: { [b.path]: M() }, constraints }).wires;
    const list = cableWires(M(), wiring, pinsOf, isBoard).map((c) => ({ ...c, label: cableLabel(b.system, M().cables.find((x) => x.id === c.cable)), wiring: wiring.filter((w) => w.link === c.cable) }));
    memo = { key, texts: b.texts, system: b.system, list };
    return bends(list);
  }

  // the Cable tool's click: a board's interfaces in a menu; the first end, then the other's of its kind
  function click(t, e) {
    const b = ctx(), p = t?.kind === 'part' ? M().parts.find((x) => x.id === t.id) : null;
    if (!b) return false;
    const n = p && isBoard(p.type) ? nodeOf(b, p) : null;
    // (a board just placed: its node the project's once its save (#7867: pressed before it, the reload not asked yet) and
    // its reload are done, #7673: the menu then, not a refusal)
    if (!n && p && isBoard(p.type) && !e.settled) {
      placing.then(() => b.settled?.()).then(() => click(t, { clientX: e.clientX, clientY: e.clientY, settled: true }));
      return true;
    }
    if (!n) { status(p ? `${p.id} is no board of the bench: a cable joins two boards' interfaces` : 'Cable: click a board on the bench', true); return true; }
    const ifaces = n.interfaces ?? [];
    if (!ifaces.length) { addMenu(b, p, n, e); return true; }
    popupMenu(ifaces.map((f) => {
      const end = `${n.id}.${f.name}`;
      const off = (!hub(n) && used(b, end)) || (pending && (pending.kind !== f.kind || pending.node === n.id));
      return { label: `${f.name} (${f.kind.toUpperCase()})`, raw: true, disabled: !!off, action: () => pick(b, n, f, end) };
    }), e.clientX, e.clientY);
    return true;
  }
  function pick(b, n, f, end) {
    if (!pending) { pending = { end, kind: f.kind, node: n.id }; status(`Cable: from ${end}; now click the other board`); return; }
    const r = addCable(M(), sysOf(b), { a: pending.end, b: end }, { isBoard });
    pending = null;
    if (r.error) { status(r.error, true); return; }
    // (an MQTT link, #6701: the broker's part's, drawn in the component view; no cable to select)
    if (applyEdit({ model: normalizeCircuit(r.model) }, r.model.cables?.some((c) => c.id === r.id) ? { kind: 'cable', id: r.id } : null)) setTool('select');
  }
  // a board with no interface (#7790): a menu of those its board takes (of the cable's kind, its other end chosen), the one
  // chosen added as its Properties add it (core/bench-node.js addCableInterface: one Undo), then its end; none: why, in the
  // console
  function addMenu(b, p, n, e) {
    const kind = pending?.kind ?? null, adds = cableAdds(M(), p.id, { path: b.path, kind });
    if (!adds.length) { status(noCableInterface(n.id, kind), true); return; }
    popupMenu(adds.map((a) => ({ label: addLabel(n, a)[0], action: () => addFor(b, p, a, kind) })), e.clientX, e.clientY);
  }
  function addFor(b, p, a, kind) {
    const r = addCableInterface(M(), p.id, addKey(a), { path: b.path, kind });
    if (r.error) { status(r.error, true); return; }
    if (!applyEdit({ model: normalizeCircuit(r.model) }, { kind: 'part', id: p.id })) return;
    status(r.line);
    const n = nodeOf(b, p), f = n?.interfaces.find((x) => `${n.id}.${x.name}` === r.end);
    if (f) pick(b, n, f, r.end);
  }
  // a part placed (`r`, core/circuit-edit.js addPart's): on the bench a board's or an instrument's node added to the System
  // (written by the bench's saveSystem), the part labelled with it in the same edit (#9261: one Undo), said in the console
  function placed(r) {
    const job = place(r);
    placing = Promise.all([placing, job.catch(() => {})]);
    return job;
  }
  async function place(r) {
    const id = r.id, b = ctx(), m = r.model, select = id ? { kind: 'part', id } : null;
    // (a bench with no System yet, whatever its project began as: its devices named as a System's all the same, from the
    // bench before this part, its label its node's and its folder's, #7925: no type of project, one way to place a device)
    const fresh = id && !b?.saveSystem && bench?.()?.path === BENCH_PATH ? benchModelOf(M(), { defOf: partDef }) : null;
    const sys = fresh ?? (id && b?.saveSystem ? b.system : null);
    const model = fresh ? firstDeviceLabelled(m, id, rootFolders(bench?.()?.project)) : m;
    const n = sys ? placeBoard(model, sys, id, { defOf: partDef, addNode, freeId, bench: sys.nodes.find((x) => x.circuit === BENCH_PATH || x.circuit === b?.path)?.id ?? null }) : null;
    if (!applyEdit(!n || n.error ? r : { model: normalizeCircuit(n.model) }, select) || !n) return;
    if (n.error) { status(n.error, true); return; }
    if (!fresh) await b.saveSystem(n.system);
    status(boardNodeText(n.id, partDef(M().parts.find((p) => p.id === id).type).title, id));
  }
  return { available: () => !!ctx(), cables, click, placed, reset: () => { pending = null; } };
}
