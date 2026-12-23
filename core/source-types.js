// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The sources each kind of device takes (#5873, after the project modes #5753): what New Source offers and Import Source
// copies for an FPGA, a design and simulation project's (Circuit) logic, and each microcontroller (an AVR's Arduino, a
// RP2040's Pico, an ESP32, a PIC24's Explorer 16/32), the Design pane's [New] and [Import] of its row, the MCP server's
// new_source and import_source. A type is named as new_source names it. No constraints file: user constraints are made by
// I/O Pin Planning (#5642), and Import Source takes an existing one. Isomorphic module (browser + Node).
import { boardKind, mcuBoard } from './bench-doc.js';
import { DEVICE_CLASSES, MCU_KINDS, PLACES, classOf } from './device-classes.js';
import { sourcePlace } from './bench-layout.js';
import { nodeBoard } from './bench-fpga-project.js';
import { CONSTRAINTS_EXTS, constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';

// every kind of device's row: an FPGA's, each place's (a project with no device's sources the bench's: `design`), each
// microcontroller's kind's (its architecture's, or its chip's own)
const ROWS = { fpga: DEVICE_CLASSES.fpga, design: PLACES.bench, ...PLACES, ...MCU_KINDS };
const tableOf = (field, of = (v) => v) => Object.fromEntries(Object.entries(ROWS).map(([k, r]) => [k, of(r[field])]));
/** The source types of each kind of device, in New Source's order (core/device-classes.js `sources`). */
export const DEVICE_SOURCES = tableOf('sources');
// each FPGA family's constraints file: a device's own only (constraintsExtOf, #6096)
const CONSTRAINTS = CONSTRAINTS_EXTS;   // (the formats' registry's, #6071)
/** The files Import Source takes for each kind of device (`imports`; 'constraints' in it every format's end). */
export const DEVICE_IMPORTS = tableOf('imports', (ends) => ends.flatMap((e) => (e === 'constraints' ? CONSTRAINTS : [e])));
/** The end of a source of type `type` (new_source's name) for the kind of device `kind`: its own, else `ext`. */
export const sourceExtOf = (kind, type, ext) => (Object.hasOwn(ROWS, kind ?? '') ? ROWS[kind].exts?.[type] : null) ?? ext;
/** The views a drawing of the kind of device `kind` shows beside it: { gates (its gate-level schematic), hdl (its HDL) };
 *  none for a microcontroller (its program its own) nor for a node that is no device (a circuit, a processor board's
 *  shield, a terminal: its drawing only). */
export const deviceViews = kind => (Object.hasOwn(ROWS, kind ?? '') && ROWS[kind].views) || { gates: false, hdl: false };

/** The kind of device of a node (core/project-device-info.js's, a System's or a project's implicit one): fpga, design, or its
 *  microcontroller's kind (core/device-classes.js mcuKind: avr, rp2040, rp2350, esp32, nrf52, pic24, stm32, msp430); null for a node with no sources of its own (a terminal, a
 *  circuit, a broker). */
export function deviceKind(node) {
  // (a place's own modules: the bench's, #7427; the Library's, #7428)
  const place = Object.keys(PLACES).find((p) => node?.[p] === true);
  if (place) return place;
  if (node?.kind === 'fpga' || node?.kind === 'design') return node.kind;
  if (node?.kind !== 'mcu') return null;
  const kind = boardKind(mcuBoard(node.board));
  return classOf(kind) === 'mcu' ? kind : null;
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

const what = kind => (Object.hasOwn(ROWS, kind ?? '') ? ROWS[kind].text : null) ?? 'this device';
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
