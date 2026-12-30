// Silinx - a System's FPGA node's constraints file (#5581's part 2, docs/SPECIFICATION.md): each FPGA node's pins are in a
// constraints file of its folder, in its board's family's format (`fpga/constraints/uart.ucf`; a 7-series' .xdc, an iCE40's
// .pcf…), as an FPGA project's are, named by the node's `constraints` (else nodeConstraintsPath's, #11660). I/O Pin Planning and Edit
// Constraints (Text) edit it; the System's check, its runs (Simulate, Emulate) and its builds (Implement) read the
// node's pins from it (withNodePins: each node's `pins` filled, the engines as before). A System document's `pins` (a
// document written before, an edit_system's `pins`) are moved into the file when it is saved (pinsToConstraints).
// Isomorphic module (browser + Node).
import { readPins } from './constraints-format.js';
import { readToEdit, writeEdited } from './constraints-edit.js';
import { constraintsExtOf, standardOnPin } from '../packages/silinx-fpga/src/parts.js';
import { nodeBoard, nodeDevice, nodeConstraints } from './bench-fpga-project.js';
import { BOARD_PARTS } from './circuit-boards.js';
import { CONSTRAINTS_FILE } from './flow-files.js';
import { psTopped } from './project-devices.js';

/** Whether the bench node `n` is an FPGA device (#8301: the devices with a constraints file). */
export const isFpga = n => n?.kind === 'fpga';

// the places of the FPGA node `n`'s constraints file: its `constraints` alone; naming none, its top's in its folder, where a
// bench of before #8302 has it, then in its constraints/, where a new one is made (#11660)
function constraintsPlaces(n) {
  if (n.constraints) return [n.constraints];
  const d = nodeDevice(n), file = `${n.module || n.id}${d ? constraintsExtOf(d) : '.ucf'}`;
  return [`${n.id}/${file}`, `${n.id}/constraints/${file}`];
}

/** The path of the FPGA node `n`'s constraints file, among the project's paths `files`: its `constraints`, else the file
 *  `<id>/<module><its board's format's ext>` that is there (a bench's of before), else `<id>/constraints/<module><ext>`
 *  (#8302), there or to be made (#11660). */
export function nodeConstraintsPath(n, files = []) {
  const places = constraintsPlaces(n);
  return places.find(p => files.includes(p)) ?? places.at(-1);
}

// the paths of the `texts` ({ path: text }) that are there (null: a file that is not)
const readPaths = texts => Object.keys(texts).filter(f => texts[f] != null);

/** The FPGA node of `sys` (readBenchModel's) whose constraints file is `path` (#8301): the one whose file it is
 *  (nodeConstraintsPath), else the one whose folder holds it and that names none (its `constraints`: a device placed on a
 *  bench of several devices names none), or null. */
export function constraintsNodeOf(sys, path) {
  const fpgas = (sys?.nodes || []).filter(isFpga);
  const exact = fpgas.find(n => constraintsPlaces(n).includes(path));
  if (exact) return exact;
  const head = String(path ?? '').split('/')[0].toLowerCase();
  return String(path ?? '').includes('/') ? fpgas.find(n => !n.constraints && String(n.id).toLowerCase() === head) ?? null : null;
}

/** The constraints file of the FPGA node `n` among the project's paths `tree` (#8301): its `constraints`; naming none,
 *  its top's there (nodeConstraintsPath), else the one of its folder (`<id>/constraints/top<ext>` first, a device's folder's
 *  as a single device's), else `<id>/constraints/<module><ext>`, to be made. */
export function nodeConstraintsIn(n, tree = []) {
  const path = nodeConstraintsPath(n, tree);
  if (n.constraints) return path;
  const d = nodeDevice(n), ext = d ? constraintsExtOf(d) : '.ucf', id = String(n.id).toLowerCase();
  const mine = tree.filter(p => CONSTRAINTS_FILE.test(p) && !/^build\//i.test(p) && String(p).split('/')[0].toLowerCase() === id);
  return mine.find(p => p === path) ?? mine.find(p => p.toLowerCase() === `${id}/constraints/top${ext}`) ?? mine[0] ?? path;
}

/** The target a System's FPGA node checks its constraints file `path` against: { top (its module), node (its id:
 *  the device whose module of the name it is, #11532), board, device (its board's), and a Zynq's psMap, psFn and psEmio when
 *  Silinx writes its top, #11742 }, or null (no node's file). `sys`: the System (readBenchModel's). Check Constraints' (the MCP's), the editor's
 *  live check and completion (#6476). */
export function nodeConstraintsTarget(sys, path) {
  const n = constraintsNodeOf(sys, path);   // (a node naming no constraints file, its folder's, #8301)
  const board = n && nodeBoard(n);
  return board ? { top: n.module, node: n.id, board: n.board, device: board.device, ...(psTopped(n) ? { psMap: n.psMap, psFn: n.psFn, psEmio: n.psEmio } : {}) } : null;
}

/** The pins ({ port: package pin }) of the constraints text `text` of the FPGA node `n` (its board's format), or
 *  { error } when it cannot be read. */
export function nodePinsOf(n, text) {
  const d = nodeDevice(n);   // (a device's own chip's too, #8049)
  if (!d) return { pins: {} };
  try {
    const a = readPins(d, text).assignments || {};
    return { pins: Object.fromEntries(Object.entries(a).filter(([, v]) => v?.loc).map(([k, v]) => [k, String(v.loc).toUpperCase()])) };
  } catch (e) { return { error: e.message }; }
}

/**
 * The System `sys` with each FPGA node's `pins` read from its constraints file (`texts`: { path: text }, the project's;
 * a node with pins of its own and no constraints file, a document of before, keeps them): { system, problems: [{ node,
 * severity, message }] } (its file missing: no pin, a warning; not read: an error).
 */
export function withNodePins(sys, texts = {}) {
  const problems = [];
  if (!sys) return { system: sys, problems };
  const nodes = sys.nodes.map(n => {
    // (a document of before: its own pins, a removed one's '' left out)
    if (!isFpga(n) || (!n.constraints && Object.keys(n.pins || {}).length)) return isFpga(n) ? { ...n, pins: Object.fromEntries(Object.entries(n.pins || {}).filter(([, v]) => v)) } : n;
    const path = nodeConstraintsPath(n, readPaths(texts)), text = texts[path];
    if (text == null) {
      problems.push({ node: n.id, severity: 'warning', message: `${n.id}: no constraints file ${path} yet: its module's ports are on no pin of its board (its I/O Pin Planning)` });
      return { ...n, pins: {} };
    }
    const r = nodePinsOf(n, text);
    if (r.error) problems.push({ node: n.id, severity: 'error', message: `${n.id}: its constraints file ${path} cannot be read: ${r.error}` });
    // (its interfaces' signals on its board's pins, #6433: each the port its constraints put there)
    const f = interfacePorts(n, r.pins || {});
    problems.push(...f.problems);
    return { ...n, pins: r.pins || {}, interfaces: f.interfaces };
  });
  return { system: { ...sys, nodes }, problems };
}

// an interface's signals, by its kind (a GPIO's its pins)
const SIGNALS = { uart: ['tx', 'rx'], spi: ['sck', 'mosi', 'miso', 'ss'], i2c: ['scl', 'sda'] };
/** A board's pins on its connectors as its bench part names them (core/circuit-boards.js: JA1…, each with its package
 *  pin): { name: package pin }, upper case; none for a board with no bench part. `io`: its own I/O's pins too (#8931:
 *  LED0, SW3). */
export function boardPinLocs(board, { io = false } = {}) {
  const d = BOARD_PARTS.find((x) => x.type === `fpga-${board}`);
  return new Map((d?.pins ?? []).filter((q) => q.loc && (io || !q.onboard)).map((q) => [String(q.name).toUpperCase(), String(q.loc).toUpperCase()]));
}

/**
 * The FPGA node `n`'s interfaces with each signal named by a pin of its board (an interface of its bench part, #6433, the
 * bench-only design: a UART's tx on JA2) named by the port its constraints put on that pin's package pin (`pins`: { port:
 * package pin }); a signal named by a port, as a System document's, kept: { interfaces, problems } (a pin no port is on,
 * a warning, the signal left as it is).
 */
export function interfacePorts(n, pins) {
  const locs = boardPinLocs(n.board), problems = [];
  if (!locs.size || !(n.interfaces ?? []).length) return { interfaces: n.interfaces ?? [], problems };
  const portAt = new Map(Object.entries(pins).map(([port, loc]) => [String(loc).toUpperCase(), port]));
  const port = (f, sig, v) => {
    const loc = locs.get(String(v ?? '').toUpperCase());
    if (!loc || Object.hasOwn(pins, v)) return v;
    const p = portAt.get(loc);
    if (!p) problems.push({ node: n.id, severity: 'warning', message: `${n.id}: its ${f.name}'s ${sig} on ${v} (${loc}): no port of its module is there (its constraints file)` });
    return p ?? v;
  };
  const interfaces = n.interfaces.map((f) => {
    if (f.kind === 'gpio') return { ...f, pins: (f.pins ?? []).map((v) => port(f, 'pin', v)) };
    const out = { ...f };
    for (const sig of SIGNALS[f.kind] ?? []) if (f[sig] != null) out[sig] = port(f, sig, f[sig]);
    return out;
  });
  return { interfaces, problems };
}

/** The paths of the FPGA nodes' constraints files of `sys` (the texts withNodePins reads), there or not: a node naming none,
 *  both its places. */
export const constraintsPaths = sys => (sys?.nodes || []).filter(isFpga).flatMap(constraintsPlaces);

/**
 * The constraints text of the FPGA node `n` (`text` its file's, null: none yet) with its pins `pins` ({ port: package pin,
 * '' or null: none }) set, the others kept. A new file is written as Implement wrote a node's (its board's attributes,
 * its clock's period: core/bench-fpga-project.js nodeConstraints, `ports` its module's).
 */
export function pinsText(n, text, pins, ports = []) {
  const board = nodeBoard(n);
  if (!board) throw new Error(`${n.id}: no FPGA board '${n.board}'`);
  if (text == null || text === '') {
    const set = Object.fromEntries(Object.entries(pins).filter(([, v]) => v != null && v !== ''));
    return nodeConstraints({ ...n, pins: set }, ports).text;
  }
  const m = readToEdit(board.device, text);
  const assignments = { ...(m.assignments || {}) };
  for (const [port, pin] of Object.entries(pins)) {
    if (pin == null || pin === '') delete assignments[port];
    else {
      const loc = String(pin).trim().toUpperCase();
      assignments[port] = { ...(assignments[port] || {}), loc, ...standardOnPin(board, assignments, port, loc) };   // (#10539)
    }
  }
  return writeEdited(board.device, text, { assignments, clocks: m.clocks || [], other: m.other || [] });
}

/**
 * A System's pins moved into its FPGA nodes' constraints files (a document of before, an edit's `pins`): { system (its
 * nodes with `constraints`, no `pins`), writes: [{ path, text }], lines (what moved, the console's), left (what is said
 * of pins taken off a node whose file, named and there, has others: the file's are its own, #10178), changed }. `texts` the
 * project's constraints files' texts, `portsOf(module)` a module's ports (core/board-constraints.js ucfPort's; null: not
 * known, no clock period).
 */
export function pinsToConstraints(sys, { texts = {}, portsOf = () => null } = {}) {
  const writes = [], lines = [], left = [];
  const nodes = sys.nodes.map(n => {
    if (!isFpga(n) || !n.pins || !Object.keys(n.pins).length) return n;
    const path = nodeConstraintsPath(n, readPaths(texts)), { pins, ...rest } = n;
    if (!nodeBoard(n)) return n;   // (no board: its pins kept, its check says why)
    // (its file named and there: its pins are the file's, as withNodePins reads them, #10178; one of before names none)
    if (n.constraints && texts[path] != null) {
      const own = nodePinsOf(n, texts[path]);
      if (own.error) return n;   // (not read: its check says why)
      const others = Object.entries(pins).filter(([p, loc]) => loc && own.pins[p] !== String(loc).toUpperCase());
      if (others.length) left.push(`${n.id}: its pins are its constraints file ${path}'s; the older ones left on its part taken off (${others.map(([p, loc]) => `${p} ${loc}, ${own.pins[p] ? `the file's ${own.pins[p]}` : 'none in the file'}`).join('; ')})`);
      return rest;
    }
    writes.push({ path, text: pinsText(rest, texts[path] ?? null, pins, portsOf(n.module) || []) });
    lines.push(`${n.id}: its pins ${texts[path] == null ? 'written to' : 'set in'} its constraints file ${path}`);
    return { ...rest, constraints: path };
  });
  return { system: { ...sys, nodes }, writes, lines, left, changed: nodes.some((n, i) => n !== sys.nodes[i]) };
}

/** The pins moved out of a bench (its text `was`, then `now`: pinsToConstraints' written) as a change of a model of it, an
 *  editor's with its own edits since (#10155): each part's pins that were moved leave it and its constraints file is named;
 *  pins changed there meanwhile, or a part taken off, as they are. */
export function pinsMovedOut(was, now) {
  const at = new Map((JSON.parse(now).parts ?? []).map(p => [p.id, p]));
  const moved = new Map((JSON.parse(was).parts ?? []).filter(p => p.pins && at.has(p.id) && !at.get(p.id).pins).map(p => [p.id, p]));
  const key = pins => JSON.stringify(Object.entries(pins ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
  return m => ({ ...m, parts: m.parts.map((p) => {
    if (!moved.has(p.id) || key(p.pins) !== key(moved.get(p.id).pins)) return p;
    const { pins, ...rest } = p, file = at.get(p.id).constraints;   // eslint-disable-line no-unused-vars
    return { ...rest, ...(file ? { constraints: file } : {}) };
  }) });
}
