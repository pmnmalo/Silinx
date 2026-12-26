// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's communication cables (#6328, the assembly model's phase 3, roadmap #6313): a System's link drawn and stored
// as an object of the bench, as a ribbon or a bundle of jumpers on the real one. A cable joins an interface of one board
// on the bench to an interface of the same kind on another (`uno.Serial` and `fpga.uart`: a UART), each end
// `node.interface`, the board the part labelled with that node's id (core/bench-circuit.js boardNodeId). It is stored in
// the bench's circuit file (`cables: [{ id, a, b, bend?, shifter? }]`: its route's bend, #7818; through a level shifter, #5498); its kind and its settings (baud, frame, an SPI's mode) are its
// interfaces', the System's. Its wires are the link's as the System's wiring resolves them (core/bench-check.js
// analyzeSystem: TX crossed with RX, an FPGA's port on its package pin), each from one board part's pin to the other's.
// The bench is the one source of truth: its cables are the System's links (benchLinks), nothing kept in step elsewhere.
// Isomorphic module.
import { linkEnd, mcuBoard, NODE_PROPS, benchModelOf, BENCH_PATH } from './bench-doc.js';
import { isName } from './ident.js';
import { cableBend, MAX_BEND } from './circuit.js';
const lc = (s) => String(s ?? '').toLowerCase();

/** A circuit's cables as they are written (core/circuit.js's, the circuit's normal form: #6344, out of the page's start-up). */
export { normalCables } from './circuit.js';

// whether a node is a network's hub, its MQTT links its own (an MQTT broker, #5500: its part's `links`)
const hub = (n) => !!NODE_PROPS[n.kind]?.includes('links');
// the board parts of a circuit `m`, by the node each names (its label, else its id), lower case
const boardsOf = (m, isBoard) => new Map((m.parts ?? []).filter((p) => isBoard(p.type)).map((p) => [lc(p.label || p.id), p]));

/**
 * Why the cable `{ a, b }` cannot be on the bench `m` (a circuit, normalized) of the System `sys`, or null. `isBoard(type)`:
 * whether a part is a board (core/circuit-parts.js's kind). `except`: a cable's id not counted as using its interfaces
 * (the cable itself, checked again). An end names a node whose board is on the bench and one of its interfaces; the two of
 * one kind, on two nodes, not a network's (MQTT); an interface on one cable or link.
 */
export function cableRefusal(sys, m, { a, b }, { isBoard, except = null } = {}) {
  const boards = boardsOf(m, isBoard), ends = [];
  for (const e of [a, b]) {
    const x = linkEnd(e);
    if (!x) return `'${e}' is not a cable's end: device.interface`;
    const n = sys?.nodes?.find((q) => lc(q.id) === lc(x.node));
    if (!n) return `no device '${x.node}' on the bench`;
    if (!boards.has(lc(n.id))) return `${n.id}: its board is not on the bench (a board part labelled ${n.id})`;
    const f = (n.interfaces ?? []).find((i) => i.name === x.iface);
    if (!f) return `${n.id}: no interface '${x.iface}'`;
    ends.push({ e, n, f });
  }
  if (ends[0].n === ends[1].n) return `a cable joins two boards: ${a} and ${b} are both of ${ends[0].n.id}`;
  if (ends[0].f.kind !== ends[1].f.kind) return `${a} is ${ends[0].f.kind.toUpperCase()}, ${b} is ${ends[1].f.kind.toUpperCase()}: a cable joins two interfaces of one kind`;
  // (an MQTT link, #6701: a board's MQTT interface to a broker's, a link of its network kept by the broker's part; the
  // broker's interface the end of every client's)
  const mqtt = ends[0].f.kind === 'mqtt';
  if (mqtt && ends.filter((x) => hub(x.n)).length !== 1) return `${a} and ${b}: an MQTT link joins a board's MQTT interface to an MQTT broker's`;
  const used = (e) => (m.cables ?? []).find((c) => c.id !== except && [c.a, c.b].includes(e))?.id ?? (sys.links ?? []).find((l) => l.id !== except && [l.a, l.b].includes(e))?.id;
  for (const { e, n } of ends) { const u = !(mqtt && hub(n)) && used(e); if (u) return `${e} is on ${u} already: an interface joins one cable or link`; }
  return null;
}

/** The System `sys` with its nodes' interfaces those their board parts on the bench `m` (at `path`) carry (#7790: an
 *  interface added in a part's Properties or by the Cable tool, the bench not saved yet; one an Undo took off, saved
 *  before it, #11102: a part that carries none has its board's), each node's own else; none changed: `sys`. `defOf`: a
 *  part's definition. */
export function withBenchInterfaces(sys, m, { path = BENCH_PATH, defOf }) {
  if (!sys?.nodes || !m?.parts?.length) return sys;
  const mine = benchModelOf({ parts: m.parts }, { path, defOf }).nodes.filter((n) => !n.circuit), same = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  const nodes = sys.nodes.map((n) => { const x = mine.find((q) => lc(q.id) === lc(n.id)); return x && !same(x.interfaces, n.interfaces) ? { ...n, interfaces: x.interfaces } : n; });
  return nodes.some((n, i) => n !== sys.nodes[i]) ? { ...sys, nodes } : sys;
}

/** The bench `m` with a cable added ({ a, b, id }: its id, cN by default): { model, id } or { error }. Two MQTT interfaces
 *  (a board's and a broker's, #6701): an MQTT link, kept by the broker's part (its `links`), drawn as no cable. */
export function addCable(m, sys, { a, b, id = null } = {}, { isBoard }) {
  const why = cableRefusal(sys, m, { a, b }, { isBoard });
  if (why) return { error: why };
  const taken = new Set([...(m.parts ?? []), ...(m.wires ?? []), ...(m.cables ?? []), ...(sys?.links ?? [])].map((x) => lc(x.id)));
  let cid = id;
  for (let k = 1; !cid; k++) if (!taken.has(`c${k}`)) cid = `c${k}`;
  if (!isName(cid)) return { error: `'${cid}' is not a cable's id: a letter, then letters, digits and _` };
  if (taken.has(lc(cid))) return { error: `${cid}: the circuit has a part, a wire, a cable or a link named so` };
  // (an MQTT link: the broker's, its end the client's first)
  const node = (e) => sys.nodes.find((n) => lc(n.id) === lc(linkEnd(e)?.node));
  const broker = [a, b].map(node).find((n) => n && hub(n) && (n.interfaces ?? []).some((f) => f.kind === 'mqtt' && [a, b].includes(`${n.id}.${f.name}`)));
  if (broker) {
    const [client, own] = lc(node(a)?.id) === lc(broker.id) ? [b, a] : [a, b];
    const parts = (m.parts ?? []).map((p) => (lc(p.label || p.id) === lc(broker.id) ? { ...p, links: [...(p.links ?? []), { id: cid, a: client, b: own }] } : p));
    return { model: { ...m, parts }, id: cid };
  }
  return { model: { ...m, cables: [...(m.cables ?? []), { id: cid, a, b }] }, id: cid };
}

/** The bench `m` with the cable `id`'s route moved (#7818, as the Circuit editor's drag of a cable): its middle `bend`
 *  ([dx, dy], whole grid steps) off its own, the drawing's bow; it follows its boards as they move. [0, 0]: its own route.
 *  { model } or { error }. */
export function setCableBend(m, id, bend) {
  const c = (m.cables ?? []).find((x) => lc(x.id) === lc(id));
  if (!c) return { error: `no cable ${id} in the circuit` };
  const b = cableBend(bend);
  if (!b) return { error: `bend: [dx, dy], two whole numbers of grid steps (at most ${MAX_BEND} each way), the cable's middle moved by` };
  const { bend: _, ...rest } = c;
  return { model: { ...m, cables: m.cables.map((x) => (x === c ? (b[0] || b[1] ? { ...rest, bend: b } : rest) : x)) } };
}

/** The bench `m` with the cable `id` marked as going through a level shifter on the real bench, or not (#5498, as its Properties'
 *  Level shifter): the check compares no levels on it; the simulation is the same. { model } or { error }. */
export function setCableShifter(m, id, on) {
  const c = (m.cables ?? []).find((x) => lc(x.id) === lc(id));
  if (!c) return { error: `no cable ${id} in the circuit` };
  if (typeof on !== 'boolean') return { error: 'shifter: true (the cable goes through a level shifter) or false' };
  const { shifter: _, ...rest } = c;
  return { model: { ...m, cables: m.cables.map((x) => (x === c ? (on ? { ...rest, shifter: true } : rest) : x)) } };
}

/** The bench `m` with the cable `id` deleted: { model } or { error }. */
export function deleteCable(m, id) {
  const left = (m.cables ?? []).filter((c) => lc(c.id) !== lc(id));
  return left.length === (m.cables ?? []).length ? { error: `no cable ${id} in the circuit` } : { model: { ...m, cables: left } };
}

/** The bench `m`'s cables as the System `sys`'s links ([{ id, kind, a, b }]: its kind its first end's interface's), those
 *  whose ends name interfaces of its nodes. */
export function benchLinks(sys, m) {
  const iface = (e) => { const x = linkEnd(e); return sys?.nodes?.find((n) => lc(n.id) === lc(x?.node))?.interfaces?.find((i) => i.name === x?.iface) ?? null; };
  return (m?.cables ?? []).filter((c) => iface(c.a) && iface(c.b)).map((c) => ({ id: c.id, kind: iface(c.a).kind, a: c.a, b: c.b, ...(c.shifter ? { shifter: true } : {}) }));
}

/**
 * Each cable's wires on the bench `m`: [{ cable, kind, wires: [{ signal, from: { part, n, x, y }, to }], missing: [the
 * signals whose pin is on no board part's pin], bend: its route's (#7818, setCableBend's) or null }], from the System's wiring (`wiring`: analyzeSystem's wires of `sys` with
 * the bench's cables among its links). `pinsOf(part)`: a board part's pins on the grid ({ n, name, x, y, loc, as }).
 */
export function cableWires(m, wiring, pinsOf, isBoard) {
  const boards = boardsOf(m, isBoard);
  const at = (end) => {
    const p = boards.get(lc(end.node));
    if (!p) return null;
    const up = String(end.loc ?? end.pin).toUpperCase();
    const q = pinsOf(p).find((x) => (end.loc ? String(x.loc ?? '').toUpperCase() === up : [x.name, x.as].some((s) => String(s ?? '').toUpperCase() === up)));
    return q ? { part: p.id, n: q.n, x: q.x, y: q.y } : null;
  };
  return (m.cables ?? []).map((c) => {
    const mine = wiring.filter((w) => w.link === c.id), wires = [], missing = [];
    for (const w of mine) {
      const from = at(w.from), to = at(w.to);
      if (from && to) wires.push({ signal: w.signal, from, to });
      else missing.push(w.signal);
    }
    return { cable: c.id, kind: mine[0]?.kind ?? null, wires, missing, warnings: mine.flatMap((w) => w.warnings ?? []), bend: c.bend ?? null };
  });
}

/** What a cable carries, as its label says it: its kind and its first end's interface's settings (`UART · 9600 8N1`, `SPI ·
 *  mode 0 · 125 kHz`, `I²C · 100 kHz`, `GPIO · 4 wires`), or its kind's alone when its interface is not known. */
export function cableLabel(sys, c) {
  const x = linkEnd(c.a), f = sys?.nodes?.find((n) => lc(n.id) === lc(x?.node))?.interfaces?.find((i) => i.name === x?.iface);
  if (!f) return 'cable';
  const hz = (v) => (v >= 1e6 ? `${+(v / 1e6).toPrecision(3)} MHz` : `${+(v / 1e3).toPrecision(3)} kHz`);
  if (f.kind === 'uart') return `UART · ${f.baud ?? 9600} ${f.frame ?? '8N1'}`;
  if (f.kind === 'spi') return `SPI · mode ${f.mode ?? 0}${f.hz ? ` · ${hz(f.hz)}` : ''}`;
  if (f.kind === 'i2c') return `I²C${f.hz ? ` · ${hz(f.hz)}` : ''}`;
  if (f.kind === 'gpio') { const w = Array.isArray(f.pins) ? f.pins.length : f.width ?? null; return `GPIO${w ? ` · ${w} wire${w === 1 ? '' : 's'}` : ''}`; }
  return f.kind.toUpperCase();
}

/**
 * The System `sys` with its benches' cables among its links (#6328): each circuit node's circuit (`circuits`: { node id:
 * its circuit, normalized }) gives its cables, each a link of its interfaces' kind, as the run takes them (the System's
 * check says the ones refused, core/bench-check-circuit.js withBenchCables; here they are left out). `isBoard(type)`:
 * whether a part is a board. The System itself when no bench has a cable.
 */
export function withCableLinks(sys, circuits, { isBoard }) {
  const links = [...(sys?.links ?? [])];
  for (const n of (sys?.nodes ?? []).filter((x) => circuits?.[x.id]?.cables?.length)) {
    const m = circuits[n.id];
    for (const c of m.cables) {
      if (links.some((l) => lc(l.id) === lc(c.id)) || cableRefusal({ ...sys, links: sys.links ?? [] }, m, c, { isBoard, except: c.id })) continue;
      links.push(...benchLinks(sys, { cables: [c] }));
    }
  }
  return links.length === (sys?.links ?? []).length ? sys : { ...sys, links };
}

// a board's node's id by default, its board's (the examples' own: uno, esp32, pico, pic; an FPGA board's fpga)
const NODE_BASE = { 'arduino-uno': 'uno', 'uno-r4-minima': 'unor4', 'uno-r4-wifi': 'unor4wifi', 'arduino-nano': 'nano', 'arduino-mega': 'mega', 'arduino-leonardo': 'leonardo', 'arduino-pro-mini': 'mini', 'arduino-pro-mini-3v3': 'mini', 'pro-micro': 'micro', 'pro-micro-3v3': 'micro', 'esp32-devkitc': 'esp32', 'esp32-devkit-v1': 'devkitv1', 'esp32-c3-devkitm': 'esp32c3', 'esp32-s3-devkitc': 'esp32s3', 'xiao-esp32c3': 'xiaoc3', 'xiao-esp32s3': 'xiaos3', 'esp32c3-supermini': 'supermini', 'nano-esp32': 'nanoesp32', 'd1-mini': 'd1mini', 'nodemcu-v1': 'nodemcu', 'nano-33-ble': 'nano33ble', pico: 'pico', 'pico-w': 'pico', pico2: 'pico2', 'pico2-w': 'pico2', 'explorer-1632': 'pic', 'explorer-1632-dspic33': 'dspic', 'explorer-1632-pic32': 'pic32', picdem2plus: 'pic16', picdem4: 'picdem4', 'microbit-v2': 'microbit', 'nucleo-f401re': 'nucleo', 'nucleo-f446re': 'nucleof446', bluepill: 'bluepill', blackpill: 'blackpill', 'msp-exp430g2et': 'g2et', 'msp-exp430fr2433': 'fr2433' };

/**
 * A board part placed on the bench `m` (its id `partId`; #6328's third step): its node of the System `sys`. A part
 * labelled with a node's id that is on its board is that node's already (null: nothing to do); else a node of its board is
 * added (`addNode`, core/bench-edit.js's: a microcontroller's, its UARTs its interfaces, or an FPGA's), its id the
 * label's when free, else its board's (uno, esp32, fpga…), and the part labelled with it. `defOf(type)`: a part's
 * definition; `bench`: the circuit node's id, marked the System's bench (#6328). Returns { model, system, id } or null or { error }.
 */
export function placeBoard(m, sys, partId, { defOf, addNode, freeId, bench = null }) {
  const p = (m.parts ?? []).find((x) => lc(x.id) === lc(partId)), d = p && defOf(p.type);
  if (!p || (d?.kind !== 'board' && d?.kind !== 'node' && d?.kind !== 'chip')) return null;
  const named = sys.nodes.find((n) => lc(n.id) === lc(p.label || p.id));
  // (a Terminal or an MQTT broker, #6433: a node of its kind, its id the label's when free, else term or broker)
  if (d.kind === 'node') {
    if (named?.kind === d.node) return null;
    const x = Math.max(-300, ...sys.nodes.map((n) => n.x ?? 0)) + 300;
    const r = addNode(sys, { kind: d.node, id: freeId(sys, p.label && !named ? p.label : d.node === 'terminal' ? 'term' : 'broker'), x, y: 0 });
    if (r.error) return r;
    return { model: { ...m, parts: m.parts.map((q) => (q === p ? { ...q, label: r.id } : q)) }, system: r.system, id: r.id };
  }
  // (a bare chip, #7658: an FPGA's node, named after its part, xc3s250e; a microcontroller's, #7662: its board's node,
  // atmega328p)
  const chip = d.kind === 'chip' ? String(p.type).replace(/^chip:/, '') : null;
  if (named && (chip ? named.chip === chip : named.board === d.board)) return null;
  const mcu = !!mcuBoard(d.board), want = p.label && !named ? p.label : chip ? String(d.device).toLowerCase().replace(/[^a-z0-9_]/g, '_') : NODE_BASE[d.board] ?? (mcu ? 'mcu' : 'fpga');
  // (beside the System's other nodes in its diagram)
  const x = Math.max(-300, ...sys.nodes.map((n) => n.x ?? 0)) + 300;
  const r = addNode(sys, { kind: mcu ? 'mcu' : 'fpga', ...(chip ? { chip } : {}), ...(!chip || mcu ? { board: d.board } : {}), id: freeId(sys, want), x, y: 0 });
  if (r.error) return r;
  // (the circuit node `bench` holding it: the System's bench, run with its boards)
  const system = bench ? { ...r.system, nodes: r.system.nodes.map((n) => (lc(n.id) === lc(bench) ? { ...n, bench: true } : n)) } : r.system;
  return { model: { ...m, parts: m.parts.map((x) => (x === p ? { ...x, label: r.id } : x)) }, system, id: r.id };
}

/** What placing a board said (the Circuit editor's console line, the MCP's edit_circuit's): its node added, its part. */
export const boardNodeText = (id, title, partId) => `${id}: on the bench, its ${title} (${partId}, labelled ${id})`;

/**
 * The System `sys` without its bare benches (#6328): a circuit node whose circuit (`circuits`: { node id: its circuit })
 * holds boards and nothing else (no wire, no other part) has nothing of its own to run, its cables the System's links
 * already; the run and the System Emulator leave it out. `isBoard(type)`: whether a part is a board. Returns { system,
 * circuits } (the System itself when it has none).
 */
export function withoutBareBenches(sys, circuits, { isBoard }) {
  const bare = (sys?.nodes ?? []).filter((n) => { const m = circuits?.[n.id]; return m && m.parts.length && m.parts.every((p) => isBoard(p.type)) && !m.wires.length; }).map((n) => n.id);
  if (!bare.length) return { system: sys, circuits };
  return { system: { ...sys, nodes: sys.nodes.filter((n) => !bare.includes(n.id)) }, circuits: Object.fromEntries(Object.entries(circuits).filter(([id]) => !bare.includes(id))) };
}

/** A bench `m` with nodes renamed (`renames`: [{ from, to }], #6328): its boards' labels and its cables' ends follow
 *  them; the bench itself when nothing names a renamed node. */
export function renamedInBench(m, renames = []) {
  const to = (id) => renames.find((r) => lc(r.from) === lc(id))?.to ?? null;
  const end = (e) => { const x = linkEnd(e); const t = x && to(x.node); return t ? `${t}.${x.iface}` : e; };
  const parts = (m.parts ?? []).map((p) => (p.label && to(p.label) ? { ...p, label: to(p.label) } : p));
  const cables = (m.cables ?? []).map((c) => ({ ...c, a: end(c.a), b: end(c.b) }));
  const changed = parts.some((p, i) => p !== m.parts[i]) || cables.some((c, i) => c.a !== m.cables[i].a || c.b !== m.cables[i].b);
  return changed ? { ...m, parts, ...(m.cables ? { cables } : {}) } : m;
}
