// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System as a project's top (#5402): a multi-device project's top is its System, its bench (bench.circ.json, #6590).
// Set as Top Module on it (the MCP's set_top) keeps it so; on a System document (.sys.json) of a project that is no System
// project it is refused (#6714: before, it made the project a multi-device project through a document; a multi-device project is made
// by a second device placed on its bench, #6906, core/bench-shape.js). Set as Top Module on a module of a
// multi-device project sets the top module of the FPGA node whose folder holds it, the System staying the project's top (#5583:
// before, it made the project an FPGA project again). One rule and one set of
// messages for the interface and the MCP server. Isomorphic module (browser + Node).
import { systemOnBench, noDevice } from './project-devices.js';
import { asSystemProject } from './project-start.js';
import { changeNode, NODE_KIND_NAMES } from './bench-edit.js';
import { nodeOfPath, builtFirmwarePath, inLibrary } from './bench-layout.js';
import { mcuBoard } from './bench-doc.js';
import { isCByChoice } from './bench-plan.js';
import { topConstraints } from './top-constraints.js';
import { nodeDevice } from './bench-fpga-project.js';

/** Why the project `pj` cannot have a System as its top, or null. */
export function systemTopRefusal(pj) {
  if (noDevice(pj)) return `the project '${pj.name}' has no device on its bench: its top is a drawing (devices placed on its bench make the bench its top)`;
  if (!systemOnBench(pj)) return `the project '${pj.name}' has no bench of several devices: a bench of several devices is its project's top (bench.circ.json); place a second device on it (#6906; the MCP's edit_circuit)`;
  return null;
}

/**
 * The multi-device project `pj` (its silinx.json) with its System `file` (its bench, or an old project's System document) as
 * its top again: { pj, file }, its top type System (what it kept of a project of before, `fpga`, kept).
 */
export function toSystemTop(pj, file) {
  return { pj: { ...asSystemProject(pj), ...(pj.fpga ? { fpga: pj.fpga } : {}) }, file };
}

const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

// a node's top by its kind (#5583, #7197): an FPGA's its module, a microcontroller's its program, the source its firmware
// is built from (or, MicroPython's, is): its `firmware`, what its build and its run choose its program by (core/avr-compile.js
// nodeSketch, core/device-try.js)
const TOPS = {
  fpga: (sys, n, mod, file, { files = [], modules = [] } = {}) => {
    if (String(n.module || '').toLowerCase() === String(mod).toLowerCase()) return { system: null, node: n.id, text: `'${mod}' is already ${n.id}'s top module` };
    // (a Library module, #8228: listed by the device too, its build taking it so)
    const list = inLibrary(file) && !(n.modules ?? []).some(x => same(x, mod)) ? { modules: [...(n.modules ?? []), mod] } : {};
    // (its constraints file its top's, #8302: core/top-constraints.js; the device's current one renamed when it is named
    // after no module, else kept for its own top)
    const c = topConstraints({ folder: n.id, top: mod, device: nodeDevice(n), current: n.constraints || null, files, modules });
    const r = changeNode(sys, n.id, { module: mod, ...list, constraints: c.constraints });
    return r.error ? r : { system: r.system, node: n.id, rename: c.rename && { ...c.rename, top: mod }, constraints: c.constraints, text: `'${mod}' is now ${n.id}'s top module (the bench stays the project's top)` };
  },
  mcu: (sys, n, mod, file) => {
    const fw = programFirmware(n, file);
    if (fw.error) return fw;
    // (its firmware named so, in build/ or beside its sources as before #7787: its build picks the program by that name)
    if (n.firmware === fw.firmware || String(n.firmware).split('/').pop() === fw.firmware.split('/').pop()) return { system: null, node: n.id, text: `${file} is already ${n.id}'s program` };
    const r = changeNode(sys, n.id, { firmware: fw.firmware });
    return r.error ? r : { system: r.system, node: n.id, firmware: fw.firmware, text: `${file} is now ${n.id}'s program, its top (its firmware ${fw.firmware})` };
  },
};

/** A microcontroller node's firmware when its program is the source `file` (#7197): a MicroPython board's the .py itself; another's
 *  (a Pico's or an ESP32-C3's in C too, #9231, #9232) the .hex (or .elf) its .ino, C, C++ or assembly is built into, named after it, in its folder: { firmware }, or { error }. */
export function programFirmware(n, file) {
  // (a board of both, the Pico, the ESP32-C3: its node's language's, C's .hex or MicroPython's .py, #9231)
  const kinds = isCByChoice(n) ? ['hex'] : mcuBoard(n.board)?.firmwares ?? [];
  const py = kinds.includes('py'), name = String(file).split('/').pop();
  if (py ? !/\.py$/i.test(name) : !/\.(ino|c|cpp|s|asm)$/i.test(name)) return { error: `${file} is no program of ${n.id} (${py ? 'a MicroPython .py' : 'an .ino, a C or C++ source, or an assembly program'})` };
  // (a .hex in the node's build/, #7787, as its build names it: core/bench-layout.js builtFirmwarePath)
  const ext = kinds[0] || 'hex', base = name.replace(/\.\w+$/, '');
  return { firmware: py ? file : ext === 'hex' ? builtFirmwarePath(n.id, base) : `${file.slice(0, file.length - name.length)}${base}.${ext}` };
}

// the node whose top the module `mod` (its file `file`) is to be (#8228): `node` (the device whose row it is, the MCP's
// node), which a module of another device's folder is not; else the one whose folder holds it; a Library module's, the one
// board listing it: the node, or { error }
function topNode(sys, mod, file, node) {
  const ids = sys.nodes.map(y => y.id), at = nodeOfPath(file, ids);
  if (node != null) {
    const n = sys.nodes.find(x => same(x.id, node));
    if (!n) return { error: `no board '${node}' on the bench (${sys.nodes.filter(x => TOPS[x.kind]).map(x => x.id).join(', ') || 'none'})` };
    if ((at && !same(at, n.id)) || (!at && !inLibrary(file))) return { error: `'${mod || file}' is neither in ${n.id}'s folder nor in the Library` };
    return n;
  }
  if (at) return sys.nodes.find(x => x.id === at);
  if (inLibrary(file)) {
    const users = sys.nodes.filter(x => TOPS[x.kind] && (x.modules ?? []).some(m => same(m, mod)));
    if (users.length === 1) return users[0];
    return { error: `'${mod}' is a Library module: say which board's top it is (${users.map(x => x.id).join(', ') || 'none lists it'})` };
  }
  return { error: `'${mod || file}' is in no board's folder of the bench: with several devices on the bench the project's top is its bench, and an FPGA board's top module is a module of its folder` };
}

/**
 * Set as Top Module of the module `mod` (its file `file`) in a multi-device project (#5583): the FPGA node whose folder holds it
 * gets it as its top module (its `module`, what Build Node, Implement and Program Node use); the System stays the
 * project's top. A microcontroller's program source (`file`; `mod` none, #7197): its node's program, its `firmware` built
 * from it. `node` (#8228): the device whose row it is (a Library module's: that device's top, listed by it); with none, a
 * Library module's is the one board listing it. An FPGA's constraints file follows its top (#8302: `files` the project's paths,
 * `modules` its modules' names; `rename` the file renamed, core/top-constraints.js topConstraints). { system, node, text,
 * rename, constraints } (system null: already its top), or { error }.
 */
export function nodeTop(sys, mod, file, { node = null, files = [], modules = [] } = {}) {
  const n = topNode(sys, mod, file, node);
  if (n.error) return n;
  const top = TOPS[n.kind];
  if (!top) return { error: `'${mod || file}' is in the folder of ${n.id}, a ${NODE_KIND_NAMES[n.kind] || n.kind} node: only an FPGA node has a top module, a microcontroller a program` };
  return top(sys, n, mod, file, { files, modules });
}

/** The FPGA nodes whose top module is `mod` (#7533: a device's top, its Unset as Top Module offered): their ids (an FPGA
 *  node's `module`, no other kind's). */
export const nodesWithTop = (sys, mod) => (sys?.nodes ?? []).filter(n => n.module && String(n.module).toLowerCase() === String(mod ?? '').toLowerCase()).map(n => n.id);

/**
 * Unset as Top Module of the module `mod` (its file `file`) in a multi-device project (#7533): the FPGA node whose folder
 * holds it, it its top module, has none then; the other nodes keep theirs (another node's module of the same name too), the
 * System stays the project's top. With no file (or a Library module's, #8228): the one node whose top module it is; `node`:
 * that board's. { system, node, text }, or { error }.
 */
export function nodeUntop(sys, mod, file = null, { node = null } = {}) {
  // (a Library module's file is no board's folder, #8228: the node said, else every board whose top it is)
  const id = node != null ? node : file && !inLibrary(file) ? nodeOfPath(file, sys.nodes.map(y => y.id)) : null;
  const ids = nodesWithTop(sys, mod).filter(x => (node == null && (!file || inLibrary(file))) || same(x, id));
  if (!ids.length) return { error: node != null && nodesWithTop(sys, mod).length ? `'${mod}' is not ${node}'s top module (it is ${nodesWithTop(sys, mod).join(', ')}'s)` : `'${mod}' is the top module of no FPGA board of the bench: ${NODE_UNSET_REFUSAL}` };
  if (ids.length > 1) return { error: `'${mod}' is the top module of ${ids.join(', ')}: say which board's top it is no longer` };
  const r = changeNode(sys, ids[0], { module: null });
  return r.error ? r : { system: r.system, node: ids[0], text: `'${mod}' is no longer ${ids[0]}'s top module: ${ids[0]} has none (Set as Top Module makes one; the bench stays the project's top)` };
}

/** What a multi-device project's Unset as Top Module unsets (#5583, #7533): a board's top module, never the project's top,
 *  its System. */
export const NODE_UNSET_REFUSAL = 'with several devices on the bench the project\'s top is its bench: Unset as Top Module unsets an FPGA board\'s top module';
