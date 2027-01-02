// Silinx - a System's build and programming plan (#5489, roadmap #5479's phase 2, docs/SPECIFICATION.md): each node's steps,
// the FPGA nodes first, then the microcontrollers (which leave reset once the FPGAs are configured): its build (the
// Silinx toolchain to its bitstream, Silinx's avr-gcc or arduino-cli to its sketch's .hex (the one that builds it here,
// #6123), XC16 to a PIC24's C's, #5482), its image, its programmer, and its state: up to
// date, out of date (a source changed, added or removed, or its description), not built, given (a .hex with no sketch, or made
// outside Silinx beside its source, #10453: nothing to build), or not buildable, said why. A node's build records what it was built from (`buildRecord`: its
// description and its sources' hashes), written next to its output (server/bench-plan.js) whichever process built it.
//
//   const plan = systemBuildPlan(sys, { files, hashes, records, exists, sketch });
//   plan.nodes.map(planLine);   // the console's lines, one a node
//
// Isomorphic ES module, no DOM.
import { boardKind, mcuBoard, nodeMcuBoard, nodeArch } from './bench-doc.js';
import { pickitOf } from './boards-mcu.js';
import { BUILDS, USB_WAYS, archProgrammer, compiles, programmedSaid, runsPython } from './device-classes.js';
import { relInNode, builtFirmwarePath, listedDrawings, missingProgram } from './bench-layout.js';
import { firmwareRefusal, firmwareSources, nodeAssembly, nodeSketch } from './avr-compile.js';
import { isXc16, nodeProgram, pic24Sources } from './xc16-compile.js';
import { nodePic24Assembly } from './pic24-asm-program.js';
import { listedFiles, nodeBoard, nodeDevice, nodeRefusal } from './bench-fpga-project.js';
import { bitstreamExtOf } from '../packages/silinx-fpga/src/parts.js';
import { REACTIVE_KINDS, drawingKind } from './reactive-from.js';
import { builtTopName } from './zynq-ps-map.js';
import { otherDevice } from './device-identity.js';
import { psAlone } from './project-devices.js';

export { PLAN_KINDS } from './bench-doc.js';   // (the kinds of node the plan builds or programs)

// what of a node's description its build depends on (its place on the canvas, its interfaces' names do not)
const DESCRIBED = ['kind', 'board', 'chip', 'variant', 'module', 'constraints', 'firmware', 'runtime', 'mcu', 'lang', 'psMap', 'psFn', 'psEmio', 'capture'];   // (its pins: its constraints file's, a source of its folder, #5581; a Zynq's PL top's, #9245)
const DESCRIBED_NAMES = { mcu: 'chip', psMap: 'PS–PL register map', psFn: 'PL function', psEmio: 'PS\'s EMIO lines', capture: 'logic analyzer' };
const sorted = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);

/** The node's description as its build reads it: its kind, board, variant, module, constraints file, firmware, chip and language. */
export function describedNode(node) {
  const out = {};
  for (const k of DESCRIBED) if (node?.[k] !== undefined && node[k] !== null && node[k] !== '') out[k] = sorted(node[k]);
  // (its own chip, no board, with its speed grade, #11630; a board's is its board's)
  if (out.board) delete out.chip; else if (out.chip && node.speed) out.chip += ` ${node.speed}`;
  return out;
}

/** The files an FPGA node is built from: its folder's (`files` the project's), but its test benches' (sim/), a build/ and
 *  a Zynq board's PS's program (ps/, #4686). */
export const fpgaSources = (files, id) => files.filter(f => {
  const rel = relInNode(f, id);
  return rel != null && !/^(build|sim|ps)\//i.test(rel);
}).sort();

/** The files the FPGA node `node` is built from: its folder's (fpgaSources) and the Library's modules' it lists (#9572; `modules`:
 *  the project's, core/rename-module.js projectModules's). */
export const fpgaBuildSources = (files, node, modules = []) => [...new Set([...fpgaSources(files, node.id), ...listedFiles(node, modules).files])].sort();

/** The files an Arduino node is built from: its sketch's (`files` the project's) and the drawings that make it (#5486). */
/** An assembly node's sources (#5933): its folder's .asm files (its build folder's left out). */
export const asmSources = (files, id) => files.filter(f => /\.asm$/i.test(f) && relInNode(f, id) != null && !/^build\//.test(relInNode(f, id))).sort();

export const sketchSources = (files, id) => [...new Set([...firmwareSources(files, id),
  ...files.filter(f => relInNode(f, id) != null && REACTIVE_KINDS.includes(drawingKind(f)))])].sort();

/** The files a PIC24 node is built from: its C, headers and assembly (`files` the project's) and the drawings that make
 *  its C (#5552). */
export const pic24PlanSources = (files, id) => [...new Set([...pic24Sources(files, id),
  ...files.filter(f => relInNode(f, id) != null && REACTIVE_KINDS.includes(drawingKind(f)))])].sort();

/** Where a node's build record is (#7787: the local server's and the browser edition's): its build's folder, an FPGA
 *  node's build/nodes/<id>/, a microcontroller's firmware/ in it. */
export const buildRecordPath = node => `build/nodes/${node.id}/${mcuBoard(node.board) ? 'firmware/' : ''}built-from.json`;

/** The record of a node's build (`hashes`: each source's hash; `part`: its part's id on the bench, core/device-identity.js): { node
 *  (describedNode's), part, sources: { path: hash } }. */
export function buildRecord(node, sources, hashes = {}, part = null) {
  return { node: describedNode(node), ...(part ? { part } : {}), sources: Object.fromEntries(sources.map(f => [f, hashes[f] ?? null])) };
}

// why a node built from `record` is out of date with `sources` (their hashes `hashes`), or null: up to date
/** An image there with no record of what it was built from (made outside Silinx, or before its records): its reason. */
export const NO_RECORD = 'its last build left no record of its sources';

export function staleness(node, record, sources, hashes) {
  if (!record || typeof record !== 'object' || !record.sources) return NO_RECORD;
  const was = record.sources;
  for (const f of sources) {
    if (!(f in was)) return `${f} is new since its last build`;
    if (was[f] !== (hashes[f] ?? null)) return `${f} changed since its last build`;
  }
  const gone = Object.keys(was).find(f => !sources.includes(f));
  if (gone) return `${gone} was removed since its last build`;
  const now = describedNode(node), then = record.node || {};
  const changed = DESCRIBED.find(k => JSON.stringify(now[k] ?? null) !== JSON.stringify(then[k] ?? null));
  if (changed) return `its ${DESCRIBED_NAMES[changed] ?? changed} changed since its last build`;
  return null;
}

// an FPGA node's entry
function fpgaEntry(n, { files, hashes, records, exists, modules, parts }) {
  const why = nodeRefusal(n);
  // (its family's bitstream: a .bit, the iCE40's .bin, the Gowin's .fs, the Cyclone V's .rbf, #9571; named by the top it is
  // built from: a Zynq's PL top's, <module>_zynq)
  const image = n.module || psAlone(n) ? `build/nodes/${n.id}/build/${builtTopName(n)}${why ? '.bit' : bitstreamExtOf(nodeDevice(n))}` : null;
  // (a board programmed by its own USB, not over JTAG, #9909: an iCE40's, the OrangeCrab's)
  const way = nodeBoard(n)?.programmer?.tools?.openFPGALoader?.webusb, usb = USB_WAYS[way] ? { usb: way } : {};
  const e = { id: n.id, kind: 'fpga', board: n.board || null, build: 'silinx', image, programmer: 'jtag', ...usb, sources: why ? [] : fpgaBuildSources(files, n, modules) };
  if (why) return { ...e, build: null, image: null, state: 'not buildable', reason: why.replace(new RegExp(`^${n.id}: `), '') };
  const s = withState(e, n, { hashes, records, exists, parts });
  // (no bitstream, but a build all the same, a netlist model's, #9827: why it is out of date)
  return s.state === 'not built' && records[n.id] !== undefined ? { ...s, changed: otherDevice(records[n.id], parts[n.id]) ?? staleness(n, records[n.id], e.sources, hashes) } : s;
}

/** Why what the last build of an FPGA node's entry `e` made is out of date, its netlist models with no bitstream too (#9827:
 *  its folder is emptied at each run, so its record is that of all it holds), or null: up to date. */
export const buildStale = e => (e.state === 'not built' ? e.changed ?? null : e.state === 'up to date' ? null : e.reason);

// an STM32 node's program (#6647, phase 5: the Nucleo-F401RE and -F446RE, the Blue Pill, the Black Pill; MCU_BOARDS' build 'stm32'): the C and
// assembly of its folder (its build/ left out) built by arm-none-eabi-gcc (server/stm32-device-build.js) or the browser's
// clang (core/stm32-device-build.js) into its ELF, written as <id>/build/<id>.hex (#7787), the node's firmware (a project's files are
// text; the ELF kept for its debugger in build/nodes/<id>/firmware.elf.b64, as an Arduino's), or a firmware given
const STM32_SOURCE = /\.(c|h|s|S|ld)$/;
const STM32_UNIT = /\.(c|s|S)$/;

// an MSP430 node's program (#6648, phase 4b: the MSP-EXP430G2ET, the MSP-EXP430FR2433; MCU_BOARDS' build 'msp430'): the
// C, headers and assembly of its folder (its build/ left out) built by @silinx/msp430-gcc (core/msp430-device-build.js)
// into its ELF and Intel HEX, written as <id>/build/<id>.hex (#7787), the node's firmware (the ELF kept for its debugger in
// build/nodes/<id>/firmware.elf.b64, as an STM32's), or a firmware given
const MSP430_SOURCE = /\.(c|h|s|S)$/;

/** Whether the node (a System's) is on an MSP430 LaunchPad. */
export const isMsp430 = node => nodeArch(node) === 'msp430';

/** The node's program: { device (the build's -mmcu), sources, hex (its firmware: <id>/build/<id>.hex, #7787, or the node's own .hex) }
 *  or { error }. */
export function nodeMsp430(node, files) {
  const b = mcuBoard(node?.board);
  if (b?.build !== 'msp430') return { error: `${node?.id}: its board ${node?.board} is not an MSP430 LaunchPad` };
  const sources = files.filter(f => f.startsWith(`${node.id}/`) && MSP430_SOURCE.test(f) && !f.startsWith(`${node.id}/build/`)).sort();
  if (!sources.some(f => /\.(c|s|S)$/.test(f))) return { error: `${node.id}: no C or assembly in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { device: b.chip, sources, hex: fw || builtFirmwarePath(node.id, node.id) };
}

// a PIC16 node's program (#10325: the PICDEM 2 Plus, the PICDEM 4; MCU_BOARDS' build 'pic16'): the C and headers of its folder
// (its build/ left out) built by Silinx's own compiler (core/pic16-device-build.js) into <id>/build/<id>.hex, or a firmware
// given (XC8's)
const C_SOURCE = /\.(c|h)$/i;
/** Whether the node (a System's) is on a PIC16 board. */
export const isPic16 = node => mcuBoard(node?.board)?.build === 'pic16';

/** The node's program: { chip (the compiler's: its board's device, or its node's, #10068), sources, hex (its firmware: <id>/build/<id>.hex, or the
 *  node's own .hex) } or { error }. */
export function nodePic16(node, files) {
  const b = nodeMcuBoard(node);
  if (b?.build !== 'pic16') return { error: `${node?.id}: its board ${node?.board} is not a PIC16 board` };
  const sources = files.filter(f => f.startsWith(`${node.id}/`) && C_SOURCE.test(f) && !f.startsWith(`${node.id}/build/`)).sort();
  if (!sources.some(f => /\.c$/i.test(f))) return { error: `${node.id}: no C in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { chip: b.mcu, sources, hex: fw || builtFirmwarePath(node.id, node.id) };
}

// a PIC32 node's program (#11103: the Explorer 16/32 with its PIC32MX360F512L; MCU_BOARDS' build 'pic32'): the C and headers
// of its folder (its build/ left out) built by @silinx/mips-gcc (core/pic32-device-build.js) into <id>/build/<id>.hex, or a
// firmware given (XC32's)
const PIC32_SOURCE = /\.(c|h|s)$/i;   // (a .S: preprocessed; #12186)
/** Whether the node (a System's) is on a PIC32 board. */
export const isPic32 = node => C_PROGRAMS[mcuBoard(node?.board)?.build] === nodePic32;

/** The node's program: { device (the build's, its part in lower case), sources, hex (its firmware: <id>/build/<id>.hex, or the
 *  node's own .hex) } or { error }. */
export function nodePic32(node, files) {
  if (!isPic32(node)) return { error: `${node?.id}: its board ${node?.board} is not a PIC32 board` };
  const sources = files.filter(f => f.startsWith(`${node.id}/`) && PIC32_SOURCE.test(f) && !f.startsWith(`${node.id}/build/`)).sort();
  if (!sources.some(f => /\.(c|s)$/i.test(f))) return { error: `${node.id}: no C or assembly in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { device: mcuBoard(node.board).mcu.toLowerCase(), sources, hex: fw || builtFirmwarePath(node.id, node.id) };
}

/** Whether the node (a System's) is on an STM32 board. */
export const isStm32 = node => nodeArch(node) === 'stm32';

/** The node's sources: its folder's C, headers, assembly and linker script, its build/ left out. */
const stm32Sources = (files, id) => files.filter(f => f.startsWith(`${id}/`) && STM32_SOURCE.test(f) && !f.startsWith(`${id}/build/`)).sort();

/** The node's program: { part, sources, hex (its firmware: <id>/build/<id>.hex, #7787, or the node's own .hex) } or { error }. */
export function nodeStm32(node, files) {
  const b = mcuBoard(node?.board);
  if (b?.build !== 'stm32') return { error: `${node?.id}: its board ${node?.board} is not an STM32 board` };
  const sources = stm32Sources(files, node.id);
  if (!sources.some(f => STM32_UNIT.test(f) && /\.c$/.test(f))) return { error: `${node.id}: no C in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { part: b.chip, sources, hex: fw || builtFirmwarePath(node.id, node.id) };
}

/** Whether the node (a System's) is on an Arduino Uno R4 (#10124: its RA4M1's program in C). */
export const isRa4m1 = node => mcuBoard(node?.board)?.build === 'ra4m1';
/** The node's program: { part, sources, hex (its firmware: <id>/build/<id>.hex, or the node's own .hex) } or { error }, as an STM32's. */
export function nodeRa4m1(node, files) {
  if (!isRa4m1(node)) return { error: `${node?.id}: its board ${node?.board} is not an Arduino Uno R4` };
  const sources = stm32Sources(files, node.id);
  if (!sources.some(f => STM32_UNIT.test(f) && /\.c$/.test(f))) return { error: `${node.id}: no C in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { part: 'ra4m1', sources, hex: fw || builtFirmwarePath(node.id, node.id) };
}
/** The program of a node on an STM32 board or on an Arduino Uno R4: nodeStm32's or nodeRa4m1's. */
export const nodeArm = (node, files) => (isRa4m1(node) ? nodeRa4m1 : nodeStm32)(node, files);

/** Whether the node (a System's) is a Raspberry Pi Pico's C program (#9231: a board that takes C, its node's language C). */
export const isRp2040C = node => nodeArch(node) === 'rp2040' && node?.lang === 'c';
/** Why the node's MQTT link cannot run, or null: a Pico W's program in C (its Wi-Fi is its MicroPython's here, #9231). */
export const mqttRefusal = node => (isCByChoice(node) ? `${node.id}: its program is in C, which has no Wi-Fi in Silinx yet: its MQTT link needs its Base language to be MicroPython, in its Properties` : null);

/** Whether the node's program is in C on a board that runs MicroPython too (a Pico's, #9231, an ESP32-C3's, #9232): its
 *  firmware its Build's .hex, no Python file its. */
export const isCByChoice = node => { const k = boardKind(mcuBoard(node?.board)); return node?.lang === 'c' && runsPython(k) && compiles(k, 'c'); };

/** The node's C program: { part, sources, hex (its firmware: <id>/build/<id>.hex, or the node's own .hex), led (its
 *  board's LED's GPIO, null: the Pico W's, on its wireless chip) } or { error }. As an STM32's (its sources the same kinds). */
export function nodeRp2040(node, files) {
  const b = mcuBoard(node?.board);
  if (!isRp2040C(node)) return { error: `${node?.id}: it is not a Raspberry Pi Pico's C program (its board ${node?.board}, its language ${node?.lang ?? 'none'})` };
  const sources = stm32Sources(files, node.id);
  if (!sources.some(f => STM32_UNIT.test(f) && /\.c$/.test(f))) return { error: `${node.id}: no C in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { part: b.arch, sources, hex: fw || builtFirmwarePath(node.id, node.id), led: b.network ? null : 25 };
}

/** Whether the node (a System's) is an ESP32-C3's C program (#9232); the ESP32 and the ESP32-S3 (Xtensa) take none. */
export const isEsp32c3C = node => mcuBoard(node?.board)?.chip === 'esp32c3' && node?.lang === 'c';
/** The node's C program: { sources, hex (its firmware: <id>/build/<id>.hex, or the node's own .hex) } or { error }, as a Pico's. */
export function nodeEsp32c3(node, files) {
  if (!isEsp32c3C(node)) return { error: `${node?.id}: it is not an ESP32-C3's C program (its board ${node?.board}, its language ${node?.lang ?? 'none'})` };
  const sources = stm32Sources(files, node.id);
  if (!sources.some(f => STM32_UNIT.test(f) && /\.c$/.test(f))) return { error: `${node.id}: no C in its folder ${node.id}/ (its main.c: write one)` };
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  return { sources, hex: fw || builtFirmwarePath(node.id, node.id) };
}

/** Whether the microcontroller node's firmware, a file there in the project, was made outside Silinx (#10453), which no build
 *  writes over: an .elf (a Build makes a .hex), or a .hex outside its folder's build/ that its last build's `record` does not say it made. */
export function isGivenFirmware(node, record) {
  const fw = String(node?.firmware ?? '');
  if (/\.elf$/i.test(fw)) return true;
  return /\.hex$/i.test(fw) && !fw.startsWith(`${node.id}/build/`) && record?.node?.firmware !== fw;
}

// a built entry's state from its image and its record
function withState(e, n, { hashes, records, exists, parts }) {
  // (its firmware made outside Silinx, with source beside it, #10453: Build All and a run leave it as it is; its own Build makes
  // another, core/device-program-build.js buildTarget)
  if (BUILDS[e.build]?.firmware && exists.has(n.firmware) && isGivenFirmware(n, records[n.id])) {
    return { ...e, image: n.firmware, state: 'given', reason: `its .${n.firmware.split('.').pop().toLowerCase()} ${n.firmware}, made outside Silinx` };
  }
  if (!exists.has(e.image)) return { ...e, state: 'not built', reason: `no ${e.image} yet` };
  // (its last build another device's, that had its name, #11362: never taken for its own)
  const other = otherDevice(records[n.id], parts[n.id]);
  if (other) return { ...e, state: 'not built', reason: other };
  // (its firmware the image its build makes when it names none, as its record says it, #7787)
  const stale = staleness(!n.firmware && BUILDS[e.build]?.firmware ? { ...n, firmware: e.image } : n, records[n.id], e.sources, hashes);
  return stale ? { ...e, state: 'out of date', reason: stale } : { ...e, state: 'up to date', reason: null };
}

/** A micro:bit node's .hex, its Build's and its Program's (#6646: core/microbit-build.js). */
export const microbitHexPath = n => `${n.id}/build/${n.id}.hex`;
/** What a micro:bit node's .hex is built from, its build record's: every file of its folder but its build/'s (those its
 *  file system takes among them, core/microbit-build.js; a change of any other marks it out of date too). */
export const microbitSources = (n, files) => files.filter(f => { const r = relInNode(f, n.id); return r != null && !/^build\//i.test(r); }).sort();

// a program's sources with the Library's drawings its node lists, whose code its build makes (core/listed-code.js, #9572: its
// record has them; an assembly program's build makes none)
const withDrawings = (sources, n, files) => [...new Set([...sources, ...listedDrawings(n, files).drawings])];

/** The programs of the boards of C and assembly alone, by their `build`: (node, files) → { sources, hex, … } or { error }. */
export const C_PROGRAMS = { stm32: nodeStm32, ra4m1: nodeRa4m1, msp430: nodeMsp430, pic16: nodePic16, pic32: nodePic32 };

// a node's entry whose program set as its top is not there (`why`: core/bench-layout.js missingProgram's, #11753): neither built,
// run nor programmed, whatever its firmware's file is
const missingEntry = (e, why) => { const missing = why.replace(new RegExp(`^${e.id}: `), ''); return { ...e, state: 'not buildable', reason: missing, missing }; };

// a microcontroller node's entry
function mcuEntry(n, { files, hashes, records, exists, sketch: compiler, parts }) {
  const b = mcuBoard(n.board);
  const e = { id: n.id, kind: 'mcu', board: n.board || null, build: null, image: null, programmer: null, sources: [] };
  if (!b) return { ...e, state: 'not buildable', reason: `no microcontroller board '${n.board ?? ''}'` };
  if (isRp2040C(n)) {
    // (a Raspberry Pi Pico's C, #9231: built by clang-arm in WebAssembly into <id>/build/<id>.hex, on the local server and in
    // the browser alike; its Program its .uf2, which the user copies to its RPI-RP2 drive)
    const prog = nodeRp2040(n, files);
    if (!prog.error) return withState({ ...e, build: 'rp2040', image: prog.hex, programmer: 'uf2', sources: withDrawings(prog.sources, n, files) }, n, { hashes, records, exists, parts });
    return { ...e, state: 'not buildable', reason: prog.error.replace(new RegExp(`^${n.id}: `), '') };
  }
  if (isEsp32c3C(n)) {
    // (an ESP32-C3's C, #9232: built by clang-riscv in WebAssembly, as a Pico's; its programming the next phase)
    const prog = nodeEsp32c3(n, files);
    if (!prog.error) return withState({ ...e, build: 'esp32c3', image: prog.hex, sources: withDrawings(prog.sources, n, files) }, n, { hashes, records, exists, parts });
    return { ...e, state: 'not buildable', reason: prog.error.replace(new RegExp(`^${n.id}: `), '') };
  }
  const python = runsPython(boardKind(b));
  // (MicroPython on a board that does not run it, an Arduino's: said, #9619)
  if (n.lang === 'micropython' && !python) return { ...e, state: 'not buildable', reason: firmwareRefusal(n).replace(new RegExp(`^${n.id}: `), '') };
  if (python) {
    const py = files.filter(f => /\.py$/i.test(f) && relInNode(f, n.id) != null).sort(), gone = missingProgram(n, py);
    if (gone) return missingEntry(e, gone);
    // (a micro:bit's, #6646's phase 4: its .hex built, MicroPython's with its files, copied to its MICROBIT drive)
    if (b.port === 'microbit') {
      if (!py.length) return { ...e, state: 'not buildable', reason: `no .py in its folder ${n.id}/ yet` };
      return withState({ ...e, build: 'microbit-hex', image: microbitHexPath(n), programmer: 'microbit', sources: withDrawings(microbitSources(n, files), n, files) }, n, { hashes, records, exists, parts });
    }
    // (CircuitPython's, #5697: its program copied as code.py, with its other files, to its CIRCUITPY drive)
    if (n.runtime === 'circuitpython') return { ...e, programmer: 'circuitpy', image: n.firmware || null, sources: py, state: 'nothing to build', reason: py.length ? 'a CircuitPython program runs as it is' : `no .py in its folder ${n.id}/ yet` };
    // (MicroPython's, #8945: its program, its top or its folder's main.py, written as main.py over its raw REPL with its folder's other .py files)
    const program = n.firmware || py.find(f => relInNode(f, n.id) === 'main.py') || null;
    return { ...e, programmer: 'repl', image: program, sources: py, state: 'nothing to build', reason: py.length ? 'a MicroPython program runs as it is' : `no .py in its folder ${n.id}/ yet` };
  }
  if (C_PROGRAMS[b.build]) {
    // (an STM32 board's C, #6647: built by arm-none-eabi-gcc or the browser's clang; an Arduino Uno R4's, #10124, by clang; an MSP430 LaunchPad's C and assembly,
    // #6648: by TI's msp430-elf-gcc in WebAssembly, on the local server and in the browser alike; into <id>/build/<id>.hex
    // (#7787); a PIC16's C, #10325, by Silinx's own compiler, a PIC32's, #11103, by GNU GCC in WebAssembly; else an .elf or a .hex made elsewhere)
    const prog = C_PROGRAMS[b.build](n, files), by = { programmer: archProgrammer(boardKind(b)), ...(b.pickit ? { pickit: b.pickit } : {}) };
    if (!prog.error) return withState({ ...e, build: b.build, image: prog.hex, ...by, sources: withDrawings(prog.sources, n, files) }, n, { hashes, records, exists, parts });
    const fw = n.firmware;
    if (fw && exists.has(fw)) return { ...e, image: fw, ...by, state: 'given', reason: `its firmware ${fw}, no C to build` };
    return { ...e, ...by, state: 'not buildable', reason: fw ? `its firmware ${fw} is missing and there is no C to build` : prog.error.replace(new RegExp(`^${n.id}: `), '') };
  }
  if (isXc16(n)) {
    // (its assembly alone by silinx-pic24's assembler, #5932; its C and assembly compiled by XC16, #5482, as a dsPIC33's,
    // #11044; else a .hex given, made outside Silinx)
    const by = { programmer: archProgrammer(boardKind(b)), ...(b.pickit ? { pickit: b.pickit } : {}) };
    const asm = nodePic24Assembly(n, files);
    if (asm?.missing) return missingEntry(e, asm.error);
    if (asm && !asm.error) return withState({ ...e, build: 'pic24-asm', image: asm.hex, ...by, sources: asm.sources }, n, { hashes, records, exists, parts });
    const prog = nodeProgram(n, files);
    if (!prog.error) return withState({ ...e, build: 'xc16', image: prog.hex, ...by, sources: withDrawings(pic24PlanSources(files, n.id), n, files) }, n, { hashes, records, exists, parts });
    const fw = /\.hex$/i.test(n.firmware || '') ? n.firmware : null;
    if (fw && exists.has(fw)) return { ...e, image: fw, ...by, state: 'given', reason: `its .hex ${fw}, made outside Silinx` };
    return { ...e, ...by, state: 'not buildable',
      reason: `no C or assembly in its folder ${n.id}/ and no .hex for its firmware${fw ? ` (${fw} is missing)` : ''}: write its C, or give it the .hex XC16 made` };
  }
  const refused = firmwareRefusal(n);
  // (an assembly program, its folder's .asm with no sketch: Silinx's AVR assembler, #5933)
  const asm = refused ? null : nodeAssembly(n, files);
  if (asm?.missing) return missingEntry(e, asm.error);
  if (asm) return withState({ ...e, build: 'avr-asm', image: asm.hex, programmer: 'avrdude', sources: asmSources(files, n.id) }, n, { hashes, records, exists, parts });
  const sketch = refused ? null : nodeSketch(n, files);
  if (sketch?.missing) return missingEntry(e, sketch.error);
  if (sketch && !sketch.error) {
    return withState({ ...e, build: compiler, image: sketch.hex, programmer: 'avrdude', sources: withDrawings(sketchSources(files, n.id), n, files) }, n, { hashes, records, exists, parts });
  }
  const fw = n.firmware || null;
  if (fw && exists.has(fw)) return { ...e, image: fw, programmer: 'avrdude', state: 'given', reason: `its firmware ${fw}, no sketch to compile` };
  return { ...e, programmer: 'avrdude', state: 'not buildable', reason: fw ? `its firmware ${fw} is missing and there is no sketch to compile` : (refused || sketch.error).replace(new RegExp(`^${n.id}: `), '') };
}

// a System's FPGA nodes, in its document's order
const fpgasOf = sys => (sys?.nodes || []).filter(n => n.kind === 'fpga');

/** Whether an FPGA node of the System `sys` lists modules: its plan then needs the project's `modules` (#9572). */
export const listsLibrary = sys => fpgasOf(sys).some(n => n.modules?.length);

/**
 * The System `sys`'s plan: { nodes: [entry] } in the order they are built and programmed, the FPGA nodes first (in the
 * document's order), then the microcontrollers. An entry: { id, kind, board, build ('silinx' | 'avr-gcc' | 'arduino-cli' | 'avr-asm' | 'xc16' | 'pic24-asm' | 'stm32' | 'msp430' | 'pic16' | 'pic32' | null),
 * image (the bitstream or the firmware it programs, or null), programmer ('jtag' | 'avrdude' | 'pickit' | 'ipe' (#5506) | 'repl' (#8945) | 'stlink' | 'mspdebug', or null), sources (the
 * files it is built from), state ('up to date' | 'out of date' | 'not built' | 'given' | 'nothing to build' | 'not
 * buildable'), reason (text, or null), missing (its program set is not there, #11753: the reason too) }. `files`: the project's; `hashes`: their hashes; `records`: each node's
 * buildRecord of its last build (or none); `exists`: the files that are there (the images among them); `sketch`: what
 * compiles an Arduino's sketch here (#6123: server/avr-compile.js sketchCompiler's kind, 'avr-gcc' or 'arduino-cli';
 * the browser's avr-gcc); `modules`: the project's modules (core/rename-module.js projectModules's), for the files of the
 * Library's an FPGA node lists (#9572), needed only when one does (listsLibrary); `parts`: the devices' parts
 * (core/device-identity.js deviceParts): a build whose record says another part is another device's (#11362).
 */
export function systemBuildPlan(sys, { files = [], hashes = {}, records = {}, exists = null, sketch = 'avr-gcc', modules = [], parts = {} } = {}) {
  const ctx = { parts, files, hashes, records, exists: exists instanceof Set ? exists : new Set(exists || files), sketch, modules };
  const nodes = sys?.nodes || [];
  return { nodes: [
    ...fpgasOf(sys).map(n => fpgaEntry(n, ctx)),
    ...nodes.filter(n => n.kind === 'mcu').map(n => mcuEntry(n, ctx)),
  ] };
}

/** Whether Build builds the entry: it has a build and is not up to date, nor its firmware given (`force`: those too, a node's
 *  own Build). */
export const needsBuild = (e, force = false) => !!e.build && (force || !['up to date', 'given'].includes(e.state));

/** The plan's microcontroller entries whose firmware is built before they run (#7787): Silinx builds it, and it is not
 *  built, or out of date by the record of its last build (one made outside Silinx, or an image with no record, runs as it is:
 *  never overwritten unasked); `ids`: the nodes that run, or null: every one. */
export const firmwareFirst = (plan, ids = null) => plan.nodes.filter(e => BUILDS[e.build]?.firmware
  && (!ids || ids.includes(e.id)) && needsBuild(e) && e.reason !== NO_RECORD);

/** Why the plan's nodes that run (`ids`, or null: every one) do not, or null: the first whose program set as its top is not there
 *  (#11753), its firmware an earlier program's. */
export const runRefusal = (plan, ids = null) => { const e = plan.nodes.find(x => x.missing && (!ids || ids.includes(x.id))); return e ? `${e.id}: ${e.missing}` : null; };

/** The console's line of a node's firmware built before it runs (#7787): `Building uno's firmware first (no uno/blinky.hex yet)`. */
export const firmwareFirstLine = e => `Building ${e.id}'s firmware first (${e.reason})`;

/** The console's line of a plan's entry: `<id>: <state> (<reason>): <built…> to <image>, programmed <how>`. */
export function planLine(e) {
  const builds = e.build && e.state !== 'given';
  const how = [builds && `${BUILDS[e.build].said}${e.image ? ` to ${e.image}` : ''}`, !builds && e.image && `its image ${e.image}`,
    e.programmer && `programmed ${programmedSaid(e)}`].filter(Boolean).join(', ');
  return `${e.id}: ${e.state}${e.reason ? ` (${e.reason})` : ''}${how ? `; ${how}` : ''}`;
}

/** The plan's lines, the console's (Build Plan's, Build All's first, check_drawing's last): none when it has no node. */
export const planLines = plan => (plan.nodes.length ? ['Build plan (the FPGA devices first, then the microcontrollers):', ...plan.nodes.map(e => `  ${planLine(e)}`)] : []);

/** Why a plan's entry is not programmed, or null (Program Device's, the Implement tree's tip of a node Silinx does not program). */
export function programRefusal(e) {
  if (e.missing) return `it cannot be programmed: ${e.missing}`;   // (its program set as its top, #11753)
  if (['circuitpy', 'repl'].includes(e.programmer) && !e.image) return 'it has no program (a .py of its folder, its Program)';
  // (a firmware for a board Silinx does not program yet: an Arduino Uno R4's, #10124, an ESP32-C3's C, #9232)
  if (!e.programmer && e.image) return `Silinx does not program its board yet (its firmware is ${e.image})`;
  if (!e.programmer) return `it has nothing to program (${e.reason || e.state})`;
  if (e.state === 'not built') return `not built yet (${e.reason}): Build All first`;
  if (e.state === 'not buildable') return `it cannot be programmed: ${e.reason}`;
  if (e.programmer === 'ipe') return `Silinx does not program its board: load ${e.image} with MPLAB IPE, ${pickitOf(e)}`;   // (#5506)
  return null;
}

/** Which lines of a Build All's (or a device's Build's) are Silinx's own, said in the interface's language (#9265), the
 *  others a tool's output, as it wrote them: a function of each line in turn. The plan's, each device's (`devices`: their
 *  ids, a device's own Build's, #9463; the plan names its own), a drawing's unit its program does not call, a memory
 *  report's, the count, the devices that failed (the job's error). */
export function ownBuildLines(devices = []) {
  const ids = new Set(devices);
  let block = null;
  return line => {
    if (/^Build plan \(/.test(line)) { block = 'plan'; return true; }
    if (/^Memory of [A-Za-z]\w* \(/.test(line)) { block = 'memory'; return true; }
    const row = block && /^ {2}([^\s:][^:]*): /.exec(line);
    if (row) { if (block === 'plan') ids.add(row[1]); return true; }
    block = null;
    return /^Build: \d/.test(line) || /^ERROR: the device\(s\) .+ failed$/.test(line) || /^\w+ \(\S+\): not built: /.test(line) || ids.has(/^(?:(?:ERROR|WARNING): )?([A-Za-z]\w*): /.exec(line)?.[1]);
  };
}
