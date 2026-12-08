// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System as a project's top (#5402): a multi-device project's top is its System, its bench (bench.circ.json, #6590).
// Set as Top Module on it (the MCP's set_top) keeps it so; on a System document (.sys.json) of a project that is no System
// project it is refused (#6714: before, it made the project a multi-device project through a document; a multi-device project is made
// by a second device placed on its bench, #6906, core/bench-shape.js). Set as Top Module on a module of a
// multi-device project sets the top module of the FPGA node whose folder holds it, the System staying the project's top (#5583:
// before, it made the project an FPGA project again). Off in a release, as Systems are (#5202). One rule and one set of
// messages for the interface and the MCP server. Isomorphic module (browser + Node).
import { systemsOn, SYSTEMS_OFF } from './build-channel.js';
import { asSystemProject, isSystemProject } from './project-kind.js';
import { noDevice } from './project-devices.js';
import { changeNode, NODE_KIND_NAMES } from './system-edit.js';
import { nodeOfPath, builtFirmwarePath } from './system-layout.js';
import { mcuBoard } from './system-doc.js';


/** Why a process of the FPGA flow is refused in the project `name` whose top is its System (#5443): its FPGA nodes are
 *  implemented each on its own board, not yet (docs/SYSTEMS.md's phase 3). The interface offers none; the MCP says it. */
export const systemFlowRefusal = name => `the project '${name}' has its System as its top: its FPGA nodes are not implemented yet, each on its own board (Check Syntax and the simulation work on their modules)`;

/** Why the project `pj` cannot have a System as its top, or null. */
export function systemTopRefusal(pj) {
  if (!systemsOn()) return SYSTEMS_OFF;
  if (noDevice(pj)) return `the project '${pj.name}' has no device on its bench: its top is a drawing, a System a multi-device project's (devices placed on its bench make it one)`;
  if (!isSystemProject(pj)) return `the project '${pj.name}' is no multi-device project: a multi-device project's top is its bench (bench.circ.json), a second device placed on it makes it one (#6906; the MCP's edit_circuit)`;
  return null;
}

/**
 * The multi-device project `pj` (its silinx.json) with its System `file` (its bench, or an old project's System document) as
 * its top again: { pj, file }, its top type System (what it kept of a project of before, `fpga`, kept).
 */
export function toSystemTop(pj, file) {
  return { pj: { ...asSystemProject(pj), ...(pj.fpga ? { fpga: pj.fpga } : {}) }, file };
}

// a node's top by its kind (#5583, #7197): an FPGA's its module, a microcontroller's its program, the source its firmware
// is built from (or, MicroPython's, is): its `firmware`, what its build and its run choose its program by (core/avr-compile.js
// nodeSketch, core/node-try.js)
const TOPS = {
  fpga: (sys, n, mod) => {
    if (String(n.module || '').toLowerCase() === String(mod).toLowerCase()) return { system: null, node: n.id, text: `'${mod}' is already ${n.id}'s top module` };
    const r = changeNode(sys, n.id, { module: mod });
    return r.error ? r : { system: r.system, node: n.id, text: `'${mod}' is now ${n.id}'s top module (the System ${sys.name} stays the project's top)` };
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
 *  the .hex (or .elf) its .ino, C, C++ or assembly is built into, named after it, in its folder: { firmware }, or { error }. */
export function programFirmware(n, file) {
  const kinds = mcuBoard(n.board)?.firmwares ?? [];
  const py = kinds.includes('py'), name = String(file).split('/').pop();
  if (py ? !/\.py$/i.test(name) : !/\.(ino|c|cpp|s|asm)$/i.test(name)) return { error: `${file} is no program of ${n.id} (${py ? 'a MicroPython .py' : 'an .ino, a C or C++ source, or an assembly program'})` };
  // (a .hex in the node's build/, #7787, as its build names it: core/system-layout.js builtFirmwarePath)
  const ext = kinds[0] || 'hex', base = name.replace(/\.\w+$/, '');
  return { firmware: py ? file : ext === 'hex' ? builtFirmwarePath(n.id, base) : `${file.slice(0, file.length - name.length)}${base}.${ext}` };
}

/**
 * Set as Top Module of the module `mod` (its file `file`) in a multi-device project (#5583): the FPGA node whose folder holds it
 * gets it as its top module (its `module`, what Build Node, Implement and Program Node use); the System stays the
 * project's top. A microcontroller's program source (`file`; `mod` none, #7197): its node's program, its `firmware` built
 * from it. { system, node, text } (system null: already its top), or { error }.
 */
export function nodeTop(sys, mod, file) {
  const n = sys.nodes.find(x => x.id === nodeOfPath(file, sys.nodes.map(y => y.id)));
  if (!n) return { error: `'${mod || file}' is in no board's folder of the bench: a multi-device project's top is its bench, and an FPGA board's top module is a module of its folder` };
  const top = TOPS[n.kind];
  if (!top) return { error: `'${mod || file}' is in the folder of ${n.id}, a ${NODE_KIND_NAMES[n.kind] || n.kind} node: only an FPGA node has a top module, a microcontroller a program` };
  return top(sys, n, mod, file);
}

/** The FPGA nodes whose top module is `mod` (#7533: a device's top, its Unset as Top Module offered): their ids (an FPGA
 *  node's `module`, no other kind's). */
export const nodesWithTop = (sys, mod) => (sys?.nodes ?? []).filter(n => n.module && String(n.module).toLowerCase() === String(mod ?? '').toLowerCase()).map(n => n.id);

/**
 * Unset as Top Module of the module `mod` (its file `file`) in a multi-device project (#7533): the FPGA node whose folder
 * holds it, it its top module, has none then; the other nodes keep theirs (another node's module of the same name too), the
 * System stays the project's top. With no file: the one node whose top module it is. { system, node, text }, or { error }.
 */
export function nodeUntop(sys, mod, file = null) {
  const id = file ? nodeOfPath(file, sys.nodes.map(y => y.id)) : null;
  const ids = nodesWithTop(sys, mod).filter(x => !file || x === id);
  if (!ids.length) return { error: `'${mod}' is the top module of no FPGA board of the bench: ${NODE_UNSET_REFUSAL}` };
  if (ids.length > 1) return { error: `'${mod}' is the top module of ${ids.join(', ')}: give its file, in the folder of the board whose top it is no longer` };
  const r = changeNode(sys, ids[0], { module: null });
  return r.error ? r : { system: r.system, node: ids[0], text: `'${mod}' is no longer ${ids[0]}'s top module: ${ids[0]} has none (Set as Top Module makes one; the System ${sys.name} stays the project's top)` };
}

/** What a multi-device project's Unset as Top Module unsets (#5583, #7533): a board's top module, never the project's top,
 *  its System. */
export const NODE_UNSET_REFUSAL = 'a multi-device project\'s top is its bench: Unset as Top Module unsets an FPGA board\'s top module';
