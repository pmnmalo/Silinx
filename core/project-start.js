// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project starts with (#6906's phase 2; #7925 A3, #7892: no mode, profile nor kind, a project is what its bench
// holds): New Project's Start with, its cards, and the MCP's `start`. A circuit (no device on its bench), a single device
// (one FPGA or processor board) or multi-device (several devices linked); nothing of it is kept:
// the project's bench says what it is. Its rules too (core/project-kind.js's before, #7892): the examples offered, why a
// start or an example is refused, a new project's silinx.json made with no device or for several. Isomorphic module
// (browser + Node).
import { SYSTEM_ORDER, NO_DEVICE_EXAMPLES, CIRCUIT_ORDER, PROCESSOR_ORDER, simulationExample, exampleCircuitType } from './examples.js';
import { ON_BENCH, systemOnBench } from './project-devices.js';

/** The starts, each with its card's name (`label`), what it is for (the card's words) and `short`, the MCP server's words
 *  for it. */
export const STARTS = Object.freeze([
  { id: 'circuit', label: 'Circuit',
    about: 'No device at start: a breadboard and its supply on its bench. A digital circuit (gates, flip-flops, chips, schematics, truth tables, state machines) or an analog one (resistors, capacitors, comparators, instruments), drawn and simulated.',
    short: 'no device' },
  { id: 'single', label: 'Single device',
    about: 'One device at start: an FPGA, an evaluation board, a processor or a processor board, with its flow, its Try it and its programming.',
    short: 'one device, the default' },
  { id: 'multi', label: 'Multi-device',
    about: 'Several devices at start, linked on one bench (UART, SPI, Pmods): FPGA boards and microcontrollers, cabled, simulated as one.',
    short: 'devices linked' },
]);
/** The Circuit card's own choice, its Circuit Type (#12125): the examples it offers and what an empty one's bench holds
 *  (core/analog-bench.js); nothing of it is kept, every part there in both. The first is the one chosen at first. */
export const CIRCUIT_TYPES = Object.freeze([{ id: 'digital', label: 'Digital' }, { id: 'analog', label: 'Analog' }]);
/** Their ids: digital, analog. */
export const CIRCUIT_TYPE_IDS = CIRCUIT_TYPES.map((t) => t.id);
/** Why the Circuit Type `type` cannot be asked for with the start `start` (no such type; another start than a circuit's),
 *  or null (none asked: a circuit's is digital). */
export function circuitTypeRefusal(start, type = null) {
  if (type == null) return null;
  if (!CIRCUIT_TYPE_IDS.includes(type)) return `no circuit type '${type}' (the circuit types: ${CIRCUIT_TYPE_IDS.join(', ')})`;
  return start === 'circuit' ? null : `circuit type ${type}: a circuit's alone (start circuit)`;
}
/** The starts' ids: circuit, single, multi. */
export const START_IDS = STARTS.map((s) => s.id);
/** A start by its id, or null. */
export const startById = (id) => STARTS.find((s) => s.id === id) ?? null;
/** Why the start `id` cannot be asked for (no such start), or null. */
export function startRefusal(id) {
  return startById(id) ? null : `no start '${id}' (the starts: ${START_IDS.join(', ')})`;
}
/** The start a request to make a project asks for (the local server's POST /api/projects and the browser edition's
 *  store, one rule and one message): its `start` (circuit, single, multi; none: a single device, the default), or
 *  { error }; `kind`, its older name (#8645), no longer taken (#7892). */
export function requestStart({ start = null, kind = null } = {}) {
  if (kind != null && kind !== '') return { error: `kind: no longer taken: give start (${START_IDS.join(', ')})` };
  if (start == null || start === '') return { start: null };
  const refused = startRefusal(String(start));
  return refused ? { error: refused } : { start: String(start) };
}
/** Whether a new project of the start `s` is made with no device on its bench (a circuit). */
export const noDeviceStart = (s) => s === 'circuit';
/** Whether a new project of the start `s` is made multi-device (its bench empty, its devices placed on it then). */
export const multiStart = (s) => s === 'multi';

/** The System examples (New Project's Start from for a multi-device project; the others are FPGA projects'). */
export const SYSTEM_EXAMPLES = SYSTEM_ORDER;
/** Why a project of the start `start` (null: a single device, none asked) cannot start from `template`, or why `start` is
 *  none (New Project, the server's and the browser edition's stores, the MCP's new_project: one rule, one message), or
 *  null; `circuitType`: a circuit's Circuit Type asked for (#12125), an example of the other refused. */
export function createRefusal(start, template = 'empty', circuitType = null) {
  const empty = !template || template === 'empty';
  if (start != null && !startById(start)) return `no start '${start}' (the starts: ${START_IDS.join(', ')})`;
  const type = circuitTypeRefusal(start, circuitType);
  if (type) return type;
  // (a Circuit example, #5757: drawings only, made with no board; a simulation-only one, #9116: its modules and test benches)
  if (start === 'circuit' && !empty && !NO_DEVICE_EXAMPLES.includes(template)) return `a circuit starts empty or from a Circuit or simulation-only example (${NO_DEVICE_EXAMPLES.join(', ')})`;
  if (circuitType != null && !empty && exampleCircuitType(template) !== circuitType) return `${template} is an example of circuit type ${exampleCircuitType(template)}, not ${circuitType}`;
  if (start === 'single' && SYSTEM_EXAMPLES.includes(template)) return `a single device starts from an FPGA or a processor board's example: ${template} is a System example (start multi)`;
  // (a Circuit version: a circuit's alone, #5757; a simulation-only one too, no device on its bench, #9116)
  if ((start === 'single' || start === 'multi') && CIRCUIT_ORDER.includes(template)) return `${template} is a Circuit example: a circuit starts from it (start circuit)`;
  if ((start === 'single' || start === 'multi') && simulationExample(template)) return `${template} is a simulation-only example, with no device: a circuit starts from it (start circuit)`;
  // (a processor board's example, #5874: a single device of that board, not a multi-device start)
  if (start === 'multi' && PROCESSOR_ORDER.includes(template)) return `${template} is a processor board's example: a single device starts from it (start single)`;
  if (start === 'multi' && !empty && !SYSTEM_EXAMPLES.includes(template)) return `multi-device starts empty or from a System example (${SYSTEM_EXAMPLES.join(', ')})`;
  return null;
}

/** Why an example of `json` (its silinx.json) cannot be made with a board or a device, or null: one whose bench holds
 *  several devices has none (each device of its bench its own). */
export function boardRefusal(json, { board, device } = {}) {
  return systemOnBench(json) && (board || device) ? `${json.name}: its bench holds several devices, each its own board: give no board nor device` : null;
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
