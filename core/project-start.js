// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project starts with (#6906's phase 2; #7925 A3: no mode nor profile, a project is what its bench holds): New
// Project's Start with, its cards, and the MCP's `start`. A circuit (no device on its bench), a single device (one FPGA or
// processor board) or multi-device (several devices linked: not in a release, #5202). Each makes its new project as it
// always did, its `kind` (core/project-kind.js createRefusal, core/project-defaults.js newProjectJson: design, fpga,
// system); nothing of it is kept: the project's bench says what it is. Isomorphic module (browser + Node).
import { systemsOn, SYSTEMS_OFF } from './build-channel.js';

/** The starts, each with its card's name (`label`), the kind New Project makes of it, what it is for (the card's words)
 *  and `short`, the MCP server's words for it. */
export const STARTS = Object.freeze([
  { id: 'circuit', label: 'Circuit', kind: 'design',
    about: 'No device at start: a breadboard and its supply on its bench, where gates, flip-flops and chips are wired; schematics, truth tables and state machines, drawn and simulated.',
    short: 'no device' },
  { id: 'single', label: 'Single device', kind: 'fpga',
    about: 'One device at start: an FPGA, an evaluation board, a processor or a processor board, with its flow, its emulator and its programming.',
    short: 'one device, the default' },
  { id: 'multi', label: 'Multi-device', kind: 'system',
    about: 'Several devices at start, linked on one bench (UART, SPI, Pmods): FPGA boards and microcontrollers, cabled, simulated as one.',
    short: 'devices linked' },
]);
/** The starts' ids: circuit, single, multi. */
export const START_IDS = STARTS.map((s) => s.id);
/** A start by its id, or null. */
export const startById = (id) => STARTS.find((s) => s.id === id) ?? null;
/** Whether the start `id` is offered in this build (multi-device: not in a release, #5202). */
export const startOn = (id) => !!startById(id) && (id !== 'multi' || systemsOn());
/** The kind of project New Project makes for the start `id`, or { error } (no such start, or not in this build). */
export function startKind(id) {
  const s = startById(id);
  if (!s) return { error: `no start '${id}' (the starts: ${START_IDS.join(', ')})` };
  if (!startOn(id)) return { error: SYSTEMS_OFF };
  return { kind: s.kind };
}
/** The kind of project a request to make one asks for (#8645, the maintainer's decision): its `start` (circuit, single,
 *  multi: startKind), or `kind`, its older name (a kind as createRefusal takes it: design, fpga, system, or a profile's
 *  id), never both: { kind } (null: none asked) or { error }. The local server's POST /api/projects and the browser
 *  edition's store, one rule and one message. */
export function requestKind({ start = null, kind = null } = {}) {
  if (start == null || start === '') return { kind: kind ?? null };
  if (kind != null && kind !== '') return { error: 'start and kind: give start alone (kind is its older name)' };
  return startKind(String(start));
}
