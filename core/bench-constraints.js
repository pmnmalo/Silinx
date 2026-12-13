// Silinx - a System's FPGA node's constraints file (#5581's part 2, docs/SYSTEMS.md): each FPGA node's pins are in a
// constraints file of its folder, in its board's family's format (`fpga/uart.ucf`; a 7-series' .xdc, an iCE40's .pcf…),
// as an FPGA project's are, named by the node's `constraints` (else `<id>/<module><ext>`). I/O Pin Planning and Edit
// Constraints (Text) edit it; the System's check, its runs (Simulate, Emulate) and its builds (Implement) read the
// node's pins from it (withNodePins: each node's `pins` filled, the engines as before). A System document's `pins` (a
// document written before, an edit_system's `pins`) are moved into the file when it is saved (pinsToConstraints).
// Isomorphic module (browser + Node).
import { readPins, writePins } from './constraints-format.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { nodeBoard, nodeDevice, nodeConstraints } from './bench-fpga-project.js';
import { BOARD_PARTS } from './circuit-boards.js';

const isFpga = n => n?.kind === 'fpga';

/** The path of the FPGA node `n`'s constraints file: its `constraints`, else `<id>/<module><its board's format's ext>`. */
export function nodeConstraintsPath(n) {
  if (n.constraints) return n.constraints;
  const d = nodeDevice(n);
  return `${n.id}/${n.module || n.id}${d ? constraintsExtOf(d) : '.ucf'}`;
}

/** The target a System's FPGA node checks its constraints file `path` against: { top (its module), board, device (its
 *  board's) }, or null (no node's file). `sys`: the System (readSystem's). Check Constraints' (the MCP's), the editor's
 *  live check and completion (#6476). */
export function nodeConstraintsTarget(sys, path) {
  const n = (sys?.nodes || []).find(x => isFpga(x) && nodeConstraintsPath(x) === path);
  const board = n && nodeBoard(n);
  return board ? { top: n.module, board: n.board, device: board.device } : null;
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
    const path = nodeConstraintsPath(n), text = texts[path];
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
 *  pin): { name: package pin }, upper case; none for a board with no bench part. */
export function boardPinLocs(board) {
  const d = BOARD_PARTS.find((x) => x.type === `fpga-${board}`);
  return new Map((d?.pins ?? []).filter((q) => q.loc).map((q) => [String(q.name).toUpperCase(), String(q.loc).toUpperCase()]));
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

/** The paths of the FPGA nodes' constraints files of `sys` (the texts withNodePins reads). */
export const constraintsPaths = sys => (sys?.nodes || []).filter(isFpga).map(nodeConstraintsPath);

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
  const m = readPins(board.device, text);
  const assignments = { ...(m.assignments || {}) };
  for (const [port, pin] of Object.entries(pins)) {
    if (pin == null || pin === '') delete assignments[port];
    else assignments[port] = { ...(assignments[port] || {}), loc: String(pin).trim().toUpperCase() };
  }
  return writePins(board.device, { assignments, clocks: m.clocks || [], other: m.other || [] });
}

/**
 * A System's pins moved into its FPGA nodes' constraints files (a document of before, an edit's `pins`): { system (its
 * nodes with `constraints`, no `pins`), writes: [{ path, text }], lines (what moved, the console's) }. `texts` the
 * project's constraints files' texts, `portsOf(module)` a module's ports (core/board-constraints.js ucfPort's; null: not
 * known, no clock period).
 */
export function pinsToConstraints(sys, { texts = {}, portsOf = () => null } = {}) {
  const writes = [], lines = [];
  const nodes = sys.nodes.map(n => {
    if (!isFpga(n) || !n.pins || !Object.keys(n.pins).length) return n;
    const path = nodeConstraintsPath(n), { pins, ...rest } = n;
    if (!nodeBoard(n)) return n;   // (no board: its pins kept, its check says why)
    writes.push({ path, text: pinsText(rest, texts[path] ?? null, pins, portsOf(n.module) || []) });
    lines.push(`${n.id}: its pins ${texts[path] == null ? 'written to' : 'set in'} its constraints file ${path}`);
    return { ...rest, constraints: path };
  });
  return { system: { ...sys, nodes }, writes, lines };
}
