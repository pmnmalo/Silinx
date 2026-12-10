// A project's kind (#3780), what New Project makes (#7925 A3: no kind nor profile kept, a project what its bench holds,
// core/project-devices.js): an FPGA project (every project before, `kind` absent), or a design and simulation project (`kind: 'design'`,
// the Digital Logic profile) for the classes that never touch an FPGA: drawings and simulation only, no board, no constraints, no
// implementation, emulation or programming, and no HDL shown. The core stays HDL-based: every drawing still makes its HDL
// file, checked and simulated as in any project; the project keeps an internal device (the default) for the core's
// checks, never shown. One set of rules and messages for the interface, the local server, the browser edition and the
// MCP server. Isomorphic module (browser + Node).

import { systemsOn, SYSTEMS_OFF } from './build-channel.js';
import { SYSTEM_ORDER, CIRCUIT_EXAMPLES, CIRCUIT_ORDER, PROCESSOR_ORDER } from './examples.js';
import { ON_BENCH, systemOnBench } from './project-devices.js';
import { BENCH_PATH, isSystemFile } from './system-doc.js';
import { describedShape } from './project-migrations.js';

export const DESIGN_KIND = 'design';
/** The design and simulation project's kind, as New Project, Design Properties and Open Project name it (#5133: for
 *  the introductory courses, whose students need not know what an FPGA is: no FPGA or HDL in its name). */
export const DESIGN_ONLY_LABEL = 'Digital Logic';

/** A multi-device project's kind (roadmap #4695, #4702): FPGA and microcontroller nodes linked in its one System document
 *  (`<name>.sys.json`, core/system-doc.js; its bench since), its top; no board of its own (each FPGA node names its own):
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
/** Whether a project (its silinx.json, read) is a multi-device project: its bench holding several devices, an instrument or
 *  a processor board, whose machinery is a System's (#7925 A3: core/project-devices.js systemOnBench). */
export const isSystemProject = pj => systemOnBench(pj);
/** Whether the project `pj` (its paths `files`) is read as a multi-device one: its bench's, or, while it holds a System
 *  document of before (a .sys.json its migration refused: no board part for a node, a document of version 1…), as its
 *  description of before said (its profile system), till that document is gone (#8045: the Design pane's System row, the
 *  document's reason said). */
export const readAsSystem = (pj, files = []) => isSystemProject(pj) || (files.some(isSystemFile) && ['mcu', 'multi'].includes(describedShape(pj)));
/** Whether `path` is the bench of the project `pj` when it is no multi-device project (#6834: a Circuit project's, an FPGA Board
 *  project's, core/project-bench.js): a drawing alone, neither a module of its design nor made into HDL (a System
 *  project's is its System's). */
export const ownBench = (pj, path) => path === BENCH_PATH && !!pj && !isSystemProject(pj);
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
  return isSystemProject(json) && (board || device) ? `${json.name}: a multi-device project has no board: its System names each FPGA node's` : null;
}

/** A multi-device project's silinx.json: no board, no constraints, no top module (its System is its top). */
export const asSystemProject = json => ({ ...json, board: null, constraints: null, top: '' });

/** The messages (the interface's console and dialogs and the MCP server's results say the same). */
export const DESIGN_ONLY_MESSAGES = {
  ise: name => `the project '${name}' has no device on its bench: it is exported as a Silinx project, not as an ISE project`,
  flow: name => `the project '${name}' has no device on its bench: place a board or a device on it to implement, emulate or program it`,
};

/** A Circuit example made a design project (#5757): its silinx.json with no board nor constraints, and the files to leave
 *  out of the copy (its constraints file: a new project's, nothing lost). */
export const circuitExample = json => ({ project: asDesignProject(json), drop: json.constraints ? [json.constraints] : [] });

/** A new project's silinx.json made a design project: no board, no constraints (the device kept, internal); its bench to
 *  be made holding no device (#7925 A3). */
export const asDesignProject = ({ kind, profile, ...json }) => ({ ...json, board: null, constraints: null, [ON_BENCH]: [] });   // eslint-disable-line no-unused-vars
// (what a description of before said it was dropped: its bench holds no device, #7925 A3)
