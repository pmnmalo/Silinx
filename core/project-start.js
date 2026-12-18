// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project starts with (#6906's phase 2; #7925 A3: no mode nor profile, a project is what its bench holds): New
// Project's Start with, its cards, and the MCP's `start`. A circuit (no device on its bench), a single device (one FPGA or
// processor board) or multi-device (several devices linked: not in a release, #5202). Each makes its new project as it
// always did, its `kind` (createRefusal below, core/project-defaults.js newProjectJson: design, fpga,
// system); nothing of it is kept: the project's bench says what it is. Its rules too (core/project-kind.js's before, #7892):
// the examples offered, why a start or an example is refused, a new project's silinx.json made a circuit's or a
// multi-device one's. Isomorphic module (browser + Node).
import { systemsOn, SYSTEMS_OFF } from './build-channel.js';
import { SYSTEM_ORDER, CIRCUIT_EXAMPLES, CIRCUIT_ORDER, PROCESSOR_ORDER } from './examples.js';
import { ON_BENCH, systemOnBench } from './project-devices.js';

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

export const DESIGN_KIND = 'design';

/** A multi-device project's kind (roadmap #4695, #4702): FPGA and microcontroller nodes linked in its one System document
 *  (`<name>.sys.json`, core/bench-doc.js; its bench since), its top; no board of its own (each FPGA node names its own):
 *  New Project's kind for a multi-device start (core/project-start.js), none kept (#7925 A3). */
export const SYSTEM_KIND = 'system';
/** The System examples (New Project's Start from for a multi-device project; the others are FPGA projects'). */
export const SYSTEM_EXAMPLES = SYSTEM_ORDER;
/** The examples offered in this build (New Project, the MCP's list_examples): the System ones only where Systems are
 *  on (#5202), the processor boards' too (#5874: their machinery is a System's). */
export const offeredExamples = names => names.filter(n => systemsOn() || !(SYSTEM_EXAMPLES.includes(n) || PROCESSOR_ORDER.includes(n)));
/** Whether a new project of the kind `k` is a multi-device project (its bench made empty): system ('embedded' too, a
 *  description of before's). */
export const newSystemKind = k => k === SYSTEM_KIND || k === 'embedded';
/** Whether a new project's kind (New Project's, the MCP's new_project's) is an FPGA project's: none given, or fpga (#8241:
 *  a board given alone its own device). */
export const newFpgaKind = given => !given || given === 'fpga';
/** Why a project of `kind` cannot start from `template`, or why `kind` is no kind (New Project, the server's and the
 *  browser edition's stores, the MCP's new_project: one rule, one message), or null. */
export function createRefusal(given, template = 'empty') {
  const empty = !template || template === 'empty';
  // (a profile's id too, #5440: logic a design project's, fpga none, embedded a multi-device project's)
  const kind = given === 'logic' ? DESIGN_KIND : given === 'fpga' ? null : newSystemKind(given) ? SYSTEM_KIND : given;
  if (kind != null && kind !== DESIGN_KIND && kind !== SYSTEM_KIND) return `unknown project kind '${given}'`;
  // (a Circuit example, #5757: drawings only, made with no board)
  if (kind === DESIGN_KIND && !empty && !CIRCUIT_EXAMPLES.includes(template)) return `a design and simulation project starts empty or from a Circuit example (${CIRCUIT_EXAMPLES.join(', ')})`;
  if (given === 'fpga' && SYSTEM_EXAMPLES.includes(template)) return `an FPGA project starts from an FPGA example: ${template} is a System example`;
  // (a Circuit version: a Circuit project's alone, #5757)
  if ((given === 'fpga' || newSystemKind(given)) && CIRCUIT_ORDER.includes(template)) return `${template} is a Circuit example: a Circuit project starts from it (mode circuit)`;
  // (a processor board's example, #5874: a single device project of that board, not a System's start)
  if (newSystemKind(given) && PROCESSOR_ORDER.includes(template)) return `${template} is a processor board's example: a single device project starts from it (mode board)`;
  // (Systems not in a release yet, #5202: core/build-channel.js; a processor board's machinery is a System's, #5874)
  if ((kind === SYSTEM_KIND || SYSTEM_EXAMPLES.includes(template) || PROCESSOR_ORDER.includes(template)) && !systemsOn()) return SYSTEMS_OFF;
  if (kind === SYSTEM_KIND && !empty && !SYSTEM_EXAMPLES.includes(template)) return `a multi-device project starts empty or from a System example (${SYSTEM_EXAMPLES.join(', ')})`;
  return null;
}

/** Why an example of `json` (its silinx.json) cannot be made with a board or a device, or null: a System example has
 *  none (its System names each FPGA node's). */
export function boardRefusal(json, { board, device } = {}) {
  return systemOnBench(json) && (board || device) ? `${json.name}: a multi-device project has no board: its System names each FPGA node's` : null;
}

/** A multi-device project's silinx.json: no board, no constraints, no top module (its System is its top). */
export const asSystemProject = json => ({ ...json, board: null, constraints: null, top: '' });

/** A Circuit example made a design project (#5757): its silinx.json with no board nor constraints, and the files to leave
 *  out of the copy (its constraints file: a new project's, nothing lost). */
export const circuitExample = json => ({ project: asDesignProject(json), drop: json.constraints ? [json.constraints] : [] });

/** A new project's silinx.json made a design project: no board, no constraints (the device kept, internal); its bench to
 *  be made holding no device (#7925 A3). */
export const asDesignProject = ({ kind, profile, ...json }) => ({ ...json, board: null, constraints: null, [ON_BENCH]: [] });   // eslint-disable-line no-unused-vars
// (what a description of before said it was dropped: its bench holds no device, #7925 A3)
