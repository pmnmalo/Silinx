// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's communication cables (#6328, core/circuit-cables.js), on a multi-device project's bench (`bench()`: the
// circuit's path, its project's System and the drawings' and constraints' texts; drawings.js gives it): the Cable tool (a
// click on a board, its interface chosen in a menu, then on another board, one of that kind: the cable added, Esc or
// another tool: none), and the cables' wires, as the System's wiring resolves them, for the drawing. A circuit that is no
// System's bench has no cables to draw and no Cable tool.
import { popupMenu } from './ui.js';
import { partDef, partPins, partDefOf } from '/core/circuit-parts.js';
import { normalizeCircuit } from '/core/circuit.js';
import { addCable, cableWires, cableLabel, placeBoard, boardNodeText } from '/core/circuit-cables.js';
import { addNode, freeId } from '/core/system-edit.js';
import { analyzeSystem } from '/core/system-check.js';
import { isNodePart } from '/core/bench-system.js';
import { NODE_PROPS } from '/core/system-doc.js';

// (a board or an instrument, a Terminal: a cable's end, #6433)
const isBoard = (t) => isNodePart(partDef(t));
const CONSTRAINTS = /\.(ucf|xdc|pcf|lpf|cst|ccf|qsf)$/i;
// a board part's pins on the grid, with what its definition says of each (its name, its package pin)
const pinsOf = (p) => { const d = partDefOf(p); return partPins(p).map((q) => ({ ...d.pins.find((x) => x.n === q.n), x: q.x, y: q.y })); };

/** { available(), cables() (the drawing's: [{ cable, label, wires, wiring }]: `wiring` its wires as analyzeSystem gives
 *  them, #6657), click(hit, event) (true: the Cable tool's),
 *  placed(partId) (a part placed: a board's node added, #6328), reset() } of mountCircuitEditor. */
export function mountCircuitCables({ M, bench, applyEdit, setTool, status }) {
  let pending = null, memo = { key: null, list: null };
  const ctx = () => { const b = bench?.(); return b?.system?.nodes?.some((n) => n.circuit === b.path) ? b : null; };
  const lc = (s) => String(s ?? '').toLowerCase();
  // the node a board part stands for, and its interfaces
  const nodeOf = (b, p) => b.system.nodes.find((n) => lc(n.id) === lc(p.label || p.id)) ?? null;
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
    // (a board just placed: its node the project's once its reload is done, #7673: the menu then, not a refusal)
    if (!n && p && isBoard(p.type) && b.settled && !e.settled) { b.settled().then(() => click(t, { clientX: e.clientX, clientY: e.clientY, settled: true })); return true; }
    if (!n) { status(p ? `${p.id} is no board of the bench: a cable joins two boards' interfaces` : 'Cable: click a board on the bench', true); return true; }
    const ifaces = n.interfaces ?? [];
    if (!ifaces.length) { status(`${n.id} has no interface to join: add one in its Properties`, true); return true; }
    popupMenu(ifaces.map((f) => {
      const end = `${n.id}.${f.name}`;
      const off = (!hub(n) && used(b, end)) || (pending && (pending.kind !== f.kind || pending.node === n.id));
      return { label: `${f.name} (${f.kind.toUpperCase()})`, raw: true, disabled: !!off, action: () => pick(b, n, f, end) };
    }), e.clientX, e.clientY);
    return true;
  }
  function pick(b, n, f, end) {
    if (!pending) { pending = { end, kind: f.kind, node: n.id }; status(`Cable: from ${end}; now click the other board`); return; }
    const r = addCable(M(), b.system, { a: pending.end, b: end }, { isBoard });
    pending = null;
    if (r.error) { status(r.error, true); return; }
    // (an MQTT link, #6701: the broker's part's, drawn in the component view; no cable to select)
    if (applyEdit({ model: normalizeCircuit(r.model) }, r.model.cables?.some((c) => c.id === r.id) ? { kind: 'cable', id: r.id } : null)) setTool('select');
  }
  // a board placed on the bench (#6328's third step): its node added to the System (written by the bench's saveSystem),
  // the part labelled with it, said in the console
  async function placed(id) {
    const b = ctx();
    const r = b?.saveSystem ? placeBoard(M(), b.system, id, { defOf: partDef, addNode, freeId, bench: b.system.nodes.find((n) => n.circuit === b.path)?.id ?? null }) : null;
    if (!r) return;
    if (r.error) { status(r.error, true); return; }
    if (!applyEdit({ model: normalizeCircuit(r.model) }, { kind: 'part', id })) return;
    await b.saveSystem(r.system);
    status(boardNodeText(r.id, partDef(M().parts.find((p) => p.id === id).type).title, id));
  }
  return { available: () => !!ctx(), cables, click, placed, reset: () => { pending = null; } };
}
