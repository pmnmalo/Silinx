// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The sources each kind of device takes (#5873, after the project modes #5753): what New Source offers and Import Source
// copies for an FPGA, a design and simulation project's (Circuit) logic, and each microcontroller (an AVR's Arduino, a
// RP2040's Pico, an ESP32, a PIC24's Explorer 16/32), the Design pane's [New] and [Import] of its row, the MCP server's
// new_source and import_source. A type is named as new_source names it. No constraints file: user constraints are made by
// I/O Pin Planning (#5642), and Import Source takes an existing one. Isomorphic module (browser + Node).
import { nodeArch } from './bench-doc.js';
import { PLACES, classOf } from './device-classes.js';
import { sourcePlace } from './bench-layout.js';
import { nodeBoard } from './bench-fpga-project.js';
import { CONSTRAINTS_EXTS, constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';

// the drawings a microcontroller's program is generated from (#5486: core/reactive-from.js REACTIVE_KINDS)
const CPU_DRAWINGS = ['fsm', 'asm', 'petri', 'boolean'];
/** The source types of each kind of device, in New Source's order. */
export const DEVICE_SOURCES = {
  // (no circuit, #8042, the maintainer's: a circuit is the bench's, the Library's or a project's with no device, never
  // inside an FPGA's design)
  fpga: ['boolean', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'clock_manager', 'block_memory', 'xadc', 'test_bench', 'mem', 'lab', 'c', 'cpp', 'ps', 'package'],   // (ps: a Zynq board's PS program, #4686)
  // (a project with no device: its sources the bench's, hand-written HDL too; a drawing's HDL made in memory, no file, #8219)
  design: ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'test_bench', 'mem', 'package', 'lab', 'c', 'cpp'],
  // (the bench's own modules, #7427: a virtual chip's, HDL or drawn; their test benches; Silinx HLS's C and C++, register
  // maps and memory files too, simulated there, #8132, the maintainer's; no constraints nor IP, a device's)
  bench: ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'test_bench', 'mem', 'package', 'lab', 'c', 'cpp'],
  // (the Library's modules, #7428: shared by the devices and the bench, HDL or drawn; their test benches; its circuits, the
  // benches' sub-circuits, #7716)
  library: ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'test_bench', 'package'],
  avr: ['sketch', 'c_source', 'cpp_source', 'assembly', ...CPU_DRAWINGS],
  // (its C too, #9231: a node whose language is C, its Build's)
  rp2040: ['python', 'c_source', 'c_header', 'assembly', ...CPU_DRAWINGS],
  esp32: ['python', ...CPU_DRAWINGS],
  rp2350: ['python', ...CPU_DRAWINGS],
  // (a micro:bit's, #6646: its program; a drawing's generated MicroPython is the ESP32's or the Pico's machine, not microbit's)
  nrf52: ['python'],
  // (XC16's C and headers, xc16-as's assembly: Compile Firmware builds them, #5482; its drawings' C, #5552; #6093)
  pic24: ['c_source', 'assembly', 'c_header', ...CPU_DRAWINGS],
  // (an STM32 board's C, its headers and its GNU assembly, #6647: its Build's; its drawings' C, #7842)
  stm32: ['c_source', 'c_header', 'assembly', ...CPU_DRAWINGS],
  // (an MSP430 LaunchPad's C, its headers and its GNU assembly, #6648: its Build's; its drawings' C, #7842)
  msp430: ['c_source', 'c_header', 'assembly', ...CPU_DRAWINGS],
};
// the files Import Source copies for each kind of device (by their names' ends: a drawing's .json; one with a capital
// letter, its case too: a sketch's .S is gcc's preprocessed assembly, a .s not compiled)
const HDL = ['.v', '.sv', '.vh', '.vhd', '.vhdl'], DRAWING = ['.json'];
// each FPGA family's constraints file: a device's own only (constraintsExtOf, #6096)
const CONSTRAINTS = CONSTRAINTS_EXTS;   // (the formats' registry's, #6071)
/** The files Import Source takes for each kind of device. */
export const DEVICE_IMPORTS = {
  // (Silinx HLS's C and C++ and their headers, #6097)
  fpga: [...HDL, ...CONSTRAINTS, '.mem', '.hex', '.c', '.cpp', '.h', '.hpp', ...DRAWING],
  // (#7892: HDL too; Silinx HLS's C and C++ and their headers, memory files, #8132)
  design: [...HDL, '.mem', '.hex', '.c', '.cpp', '.h', '.hpp', ...DRAWING],
  bench: [...HDL, '.mem', '.hex', '.c', '.cpp', '.h', '.hpp', ...DRAWING],   // (#7427, #8132)
  library: [...HDL, ...DRAWING],   // (#7428)
  // (what arduino-cli compiles of a sketch's folder, core/avr-compile.js firmwareSources, #6094)
  avr: ['.ino', '.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.S', '.asm', '.hex', ...DRAWING],
  // (CircuitPython's drive's files too, core/bench-run.js: its settings.toml, #6095; MicroPython's file system's, #6098)
  rp2040: ['.py', '.toml', '.txt', '.csv', '.c', '.h', '.s', '.S', '.hex', ...DRAWING],
  // (its MicroPython's file system's: its modules and data files, core/micropython-files.js, #6098, #6112)
  esp32: ['.py', '.toml', '.txt', '.csv', ...DRAWING],
  rp2350: ['.py', '.toml', '.txt', '.csv', ...DRAWING],
  nrf52: ['.py', '.txt', '.csv'],
  pic24: ['.c', '.h', '.s', '.asm', '.hex', ...DRAWING],
  // (an STM32's sources, a firmware made elsewhere, #6647: core/bench-plan.js nodeStm32)
  stm32: ['.c', '.h', '.s', '.S', '.hex', ...DRAWING],
  // (an MSP430's sources, a firmware made elsewhere, #6648: core/bench-plan.js nodeMsp430)
  msp430: ['.c', '.h', '.s', '.S', '.hex', ...DRAWING],
};
// a source type's file's end of its own on a kind of device (a PIC24's assembly xc16-as's .s, #6093)
const DEVICE_EXT = { pic24: { assembly: '.s' }, stm32: { assembly: '.s' }, msp430: { assembly: '.s' }, rp2040: { assembly: '.s' } };
/** The end of a source of type `type` (new_source's name) for the kind of device `kind`: its own, else `ext`. */
export const sourceExtOf = (kind, type, ext) => DEVICE_EXT[kind]?.[type] ?? ext;
// the views a drawing of each kind of device shows beside it (#6157): its gate-level schematic (a truth table's, a
// circuit's, a state diagram's) and its HDL an FPGA's, the bench's and a project's with no device (#7892: its HDL shown,
// made in memory on the bench, #8219);
// a microcontroller's its program generated from it (its node's language, core/drawing-code.js), no hardware view
const DEVICE_VIEWS = { fpga: { gates: true, hdl: true }, design: { gates: true, hdl: true }, bench: { gates: true, hdl: true }, library: { gates: true, hdl: true } };
/** The views a drawing of the kind of device `kind` shows beside it: { gates (its gate-level schematic), hdl (its HDL) };
 *  none for a microcontroller (its program its own) nor for a node that is no device (a circuit, a processor board's
 *  shield, a terminal: its drawing only). */
export const deviceViews = kind => (Object.hasOwn(DEVICE_VIEWS, kind ?? '') ? DEVICE_VIEWS[kind] : { gates: false, hdl: false });

// a kind of device in a sentence
const DEVICE_TEXT = { bench: 'the bench', library: 'the Library', fpga: 'an FPGA', design: 'the bench', avr: 'an AVR (Arduino)', rp2040: 'an RP2040 (Pico)', esp32: 'an ESP32', rp2350: 'an RP2350 (Pico 2)', nrf52: 'an nRF52 (micro:bit)', stm32: 'an STM32', msp430: 'an MSP430 (LaunchPad)', pic24: 'a PIC24' };

/** The kind of device of a node (core/project-device-info.js's, a System's or a project's implicit one): fpga, design, or its
 *  microcontroller's architecture (avr, rp2040, rp2350, esp32, nrf52, pic24, stm32, msp430); null for a node with no sources of its own (a terminal, a
 *  circuit, a broker). */
export function deviceKind(node) {
  // (a place's own modules: the bench's, #7427; the Library's, #7428)
  const place = PLACES.find((p) => node?.[p] === true);
  if (place) return place;
  if (node?.kind === 'fpga' || node?.kind === 'design') return node.kind;
  if (node?.kind !== 'mcu') return null;
  const arch = nodeArch(node);
  return classOf(arch) === 'mcu' ? arch : null;
}

/** The source types of the kind of device `kind` ([] for none). */
export const sourceTypesOf = kind => (Object.hasOwn(DEVICE_SOURCES, kind ?? '') ? DEVICE_SOURCES[kind] : []);
/** The files Import Source takes for the kind of device `kind`: their names' ends ([] for none); an FPGA's `device`
 *  given (silinx.json's, a System node's board's: deviceOf), its family's constraints file only (#6096). */
export function importsOf(kind, device = null) {
  const ends = Object.hasOwn(DEVICE_IMPORTS, kind ?? '') ? DEVICE_IMPORTS[kind] : [];
  if (!device) return ends;
  const own = constraintsExtOf(device);   // (a kind with no constraints file: its own ends)
  return ends.filter(e => !CONSTRAINTS.includes(e) || e === own);
}
/** Import Source's `accept` for the kind of device `kind` (an FPGA's `device`: importsOf's). */
export const importAcceptOf = (kind, device = null) => importsOf(kind, device).join(',');
/** The device of a node (a project's implicit one: silinx.json's; a System's FPGA node: its board's, a processor board
 *  none), or null. */
export const deviceOf = node => node?.device ?? nodeBoard(node)?.device ?? null;

const what = kind => DEVICE_TEXT[kind] ?? 'this device';
/** A kind of device in a sentence: "a PIC24", "the bench" (its refusals', core/source-guard.js too). */
export const deviceText = what;

/** Why New Source makes no source of type `type` (its name `label`) for the kind of device `kind`, or null. */
export function sourceTypeRefusal(kind, type, label = type) {
  if (sourceTypesOf(kind).includes(type)) return null;
  return `${label}: not a source of ${what(kind)}${TYPES_NOTE[kind] ?? ''}`;
}
// what a kind's refusal adds (#7484: the bench's types, agreed on #7189)
const TYPES_NOTE = { bench: ': its drawings and HDL modules (virtual chips), Silinx HLS\'s C and C++, register maps, memory files, sub-circuits and test benches; constraints, IP and programs are a device\'s' };   // (#8132)

/** Why Import Source copies no file named `name` for the kind of device `kind` (an FPGA's `device`: importsOf's), or null. */
export function importRefusal(kind, name, device = null) {
  const s = String(name ?? ''), n = s.toLowerCase(), ends = importsOf(kind, device);
  if (ends.some(e => (e === e.toLowerCase() ? n : s).endsWith(e))) return null;
  return ends.length ? `${name}: not a file of ${what(kind)} (${ends.join(', ')})` : `${name}: ${what(kind)} takes no source`;
}

/** No source for the kind of device `kind`, neither new nor imported (a terminal's): what Add Source says (#6417). */
export const noSourcesText = kind => `${what(kind)[0].toUpperCase()}${what(kind).slice(1)} takes no source.`;

/** The device a new or imported source of a System `sys` goes to (#5873): the node `id` when it has sources of its own,
 *  else its first FPGA or design node, else its first node that has (a processor board's single device project's one): its place
 *  (core/bench-layout.js sourcePlace: { node, location, lang }), its kind of device and its device (deviceOf's: an FPGA
 *  node's, #6096); null when no node has sources. */
export function devicePlace(sys, { id = null, dir = 'src', preferred = null } = {}) {
  const nodes = sys?.nodes ?? [];
  const n = nodes.find(x => x.id === id && deviceKind(x)) ?? nodes.find(x => x.kind === 'fpga' || x.kind === 'design') ?? nodes.find(x => deviceKind(x));
  const place = n ? sourcePlace(sys, { id: n.id, dir, preferred }) : null;
  return place && { ...place, kind: deviceKind(n), device: deviceOf(n) };
}
