// Silinx - a System's FPGA node as a project of its own, to implement it on its own board (#5446, roadmap #4695's
// phase 3, docs/SPECIFICATION.md): its module the top, its board and variant the device, its constraints made from its pins
// (port bit -> package pin) in the device's format, each pin with what its board's resource says of it (pull, drive,
// slew, a clock's period and its route), as Update Constraints writes a board's (core/board-constraints.js). The
// project's own description is not changed: the node's is derived, its build its own (server/bench-implement.js:
// build/nodes/<id>/). Isomorphic module (browser + Node).
import { boardConstraintsText, bitName, constraintsExtOf, deviceLabel, periodNs, withStandards } from '../packages/silinx-fpga/src/parts.js';
import { resolveBoard } from './devices.js';
import { chipDevice } from './bench-shape.js';
import { ON_BENCH, psAlone } from './project-devices.js';
import { isName } from './ident.js';
import { nodeIdError } from './bench-doc.js';
import { relInNode } from './bench-layout.js';
import { isPsPath, psOfBoard } from './zynq-ps.js';
import { inLibrary } from './bench-layout.js';
import { deviceLanguage, withLanguage } from './preferred-language.js';


const same = (a, b) => String(a ?? '').toUpperCase() === String(b ?? '').toUpperCase();

/** An FPGA node's board ({ …board, device, resources }: its variant's), or null when it names none known. */
export function nodeBoard(node) {
  const r = node?.board ? resolveBoard(node.board, { variant: node.variant }) : null;
  return r ? { ...r.board, device: r.device, resources: r.resources } : null;
}

/** An FPGA node's device ({ family, part, package, speed }): its board's, else its own chip's (#6840: chip:<part>-<package>,
 *  #8049), or null. */
export function nodeDevice(node) {
  const b = nodeBoard(node);
  if (b) return b.device;
  // (its speed grade its part's, else its chip's default, as a device's alone, #11630: core/device-settings.js partDevice)
  const d = node?.chip ? chipDevice(`chip:${node.chip}`) : null, speed = node?.speed ?? d?.speed;
  return d?.part ? { family: d.family, part: d.part, package: d.package, ...(speed ? { speed: String(speed) } : {}) } : null;
}

/** What an FPGA node's build says it is built on: its board and its variant, or its own chip (#11630). */
export const onWhat = (node) => (node.board ? `${node.board}${node.variant ? ` (${node.variant})` : ''}` : `its own chip (${String(node.chip).toUpperCase()})`);

/** Whether the FPGA node `node` with no constraints file is built with none, as when alone: its own chip, no pin given (#11630). */
export const noConstraints = (node) => !node.board && !Object.keys(node.pins || {}).length && !Object.keys(node.psEmio || {}).length;

/** Why the FPGA node `node` cannot be implemented, or null: not an FPGA node, no module, neither board nor chip of
 *  its own (a chip is built as when alone, its ports with no pin placed by the tools, #11630); with `pins`, the bench's Build
 *  All's and programming's (its build plan), no pin either: a run of its own processes goes on, as a device alone's (#11281: read
 *  its schematic or its resources before its pins are chosen), its ports placed by the tools. */
export function nodeRefusal(node, { pins = true } = {}) {
  if (!isName(String(node?.id ?? ''))) return nodeIdError(node?.id ?? '');   // (its id names its build folder, #5446)
  if (node?.kind !== 'fpga') return `${node?.id ?? '?'}: only an FPGA is implemented on a board`;
  if (!node.module && !psAlone(node)) return `${node.id}: an FPGA with no module`;   // (a Zynq's program on its EMIO lines needs none, #9657)
  if (!node.board && nodeDevice(node)) return null;
  if (!node.board) return `${node.id}: an FPGA with no board`;
  if (!nodeBoard(node)) return `${node.id}: no FPGA board '${node.board}'${node.variant ? ` (variant ${node.variant})` : ''}`;
  // (a Zynq's PS's EMIO lines are on its board's pins too, #9245: a design of theirs alone)
  if (pins && !Object.keys(node.pins || {}).length && !Object.keys(node.psEmio || {}).length) return `${node.id}: its module's ports are on no pin of its board (its I/O Pin Planning)`;
  return null;
}

/**
 * The constraints of the FPGA node `node` (its module's `ports`: core/board-constraints.js ucfPort's): { path (its
 * file's name, `<id>` and the device's format's extension), text }. Each of its pins with its board's resource's
 * attributes; a pin of a clock its period.
 */
export function nodeConstraints(node, ports) {
  const board = nodeBoard(node), d = nodeDevice(node);   // (its own chip's, no board: its pins as they are given, #11630)
  const assignments = {}, clocks = [];
  const scalar = new Set(ports.filter(p => (p.width ?? 1) === 1 && (p.msb === null || p.msb === undefined)).map(p => bitName(p.name)));
  for (const [net, pin] of Object.entries(psAlone(node) ? {} : node.pins)) {   // (a Zynq's with no module of its own: a pin left of one it had, #9657)
    const r = board?.resources.find(x => x.pins.some(q => same(q, pin)));
    const a = { loc: String(pin).toUpperCase() };
    if (r?.pull) a.pull = r.pull;
    if (r?.drive) a.drive = r.drive;
    if (r?.slew) a.slew = r.slew;
    if (r?.clockDedicatedRoute === false) a.clockDedicatedRoute = false;
    Object.defineProperty(assignments, net, { value: a, enumerable: true, writable: true, configurable: true });
    if (r?.group === 'Clock' && scalar.has(net)) clocks.push({ net, period: periodNs(r.extra?.period || '20 ns'), duty: 50 });
  }
  if (board) withStandards(board, assignments);   // (a new file: each pin's I/O standard its board's, #10539)
  const text = boardConstraintsText({ device: d, board, ports, assignments, clocks,
    header: `UCF for the device '${node.id}' (${node.module ? `top '${node.module}'` : 'no module of its own'}) on ${board ? `${board.name} (${deviceLabel(d)})` : deviceLabel(d)}, generated by Silinx` });
  return { path: `${node.id}${constraintsExtOf(d)}`, text };
}

/** The files of the Library modules the node `node` lists (#7197: its `modules`; the Library's alone, lib/, #7428), `modules`
 *  the project's ([{ name, file }], every file of a name, #10308: core/rename-module.js projectModules's `all`): their files, once each; and the names of those that are no Library module (one in its folder is its own). */
export function listedFiles(node, modules) {
  const files = [], missing = [];
  for (const name of node.modules || []) {
    const of = modules.filter(m => String(m.name).toLowerCase() === String(name).toLowerCase()).map(m => m.file);
    // (one in its folder its own already; one elsewhere but lib/ no Library module, #7428)
    if (of.some(f => relInNode(f, node.id) != null)) continue;
    const f = of.find(inLibrary);
    if (!f) missing.push(name); else if (!files.includes(f)) files.push(f);
  }
  return { files, missing };
}

/** The project `pj` as the FPGA node `node` implements it: an FPGA project, its top the node's module, its board and
 *  device the node's, its constraints `constraints` (nodeConstraints's path), its files those of the node's folder
 *  (#5488) and those of the modules placed in it from outside it (`listed`: listedFiles's, #7197), its language the node's
 *  (its own, else the project's: deviceLanguage, #7718: Vivado's and ISE's VHDL standard its); nothing else changed. */
export function nodeProject(pj, node, constraints, listed = []) {
  // (its PS's program not the PL's, #4686)
  const files = (pj.files || []).filter(f => (relInNode(f.path, node.id) != null && !isPsPath(relInNode(f.path, node.id))) || listed.includes(f.path));
  // (psDir: its PS's folder, whose C its build leaves to the Cortex-A9, not Silinx HLS: core/drawing-code.js inCpuNode, #4687)
  // (otherDevices: whose drawings are not its own, #10308: core/drawing-code.js deviceScopes)
  // (capture: its own logic analyzer's, #11281, never another's nor the project's of before)
  const otherDevices = (pj[ON_BENCH] || []).map(d => d.id).filter(id => id !== node.id);
  return { ...withLanguage({ ...pj, capture: node.capture ?? undefined, otherDevices, [ON_BENCH]: [{ id: node.id, kind: 'fpga', board: node.board ?? null, type: null }] }, deviceLanguage(node, pj)), top: node.module, board: node.board ?? null, device: { ...nodeDevice(node) }, constraints, files,
    ...(psOfBoard(node.board, node.variant) ? { psDir: `${node.id}/ps` } : {}) };
}
