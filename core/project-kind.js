// A project's kind (#3780), read as its profile since #5440 (core/project-profile.js: Digital Logic ⊂ FPGA ⊂ Embedded / SoC
// ⊂ System): an FPGA project (every project before, `kind` absent), or a design and simulation project (`kind: 'design'`,
// the Digital Logic profile) for the classes that never touch an FPGA: drawings and simulation only, no board, no constraints, no
// implementation, emulation or programming, and no HDL shown. The core stays HDL-based: every drawing still makes its HDL
// file, checked and simulated as in any project; the project keeps an internal device (the default) for the core's
// checks, never shown. One set of rules and messages for the interface, the local server, the browser edition and the
// MCP server. Isomorphic module (browser + Node).

import { systemsOn, SYSTEMS_OFF } from './build-channel.js';
import { SYSTEM_ORDER, CIRCUIT_EXAMPLES, CIRCUIT_ORDER, PROCESSOR_ORDER } from './examples.js';
import { profileOf, systemProfile, withProfile } from './project-profile.js';
import { CONSTRAINTS_ALT } from '../packages/silinx-fpga/src/parts.js';
import { BENCH_PATH } from './system-doc.js';

export const DESIGN_KIND = 'design';
/** The design and simulation project's kind, as New Project, Design Properties and Open Project name it (#5133: for
 *  the introductory courses, whose students need not know what an FPGA is: no FPGA or HDL in its name). */
export const DESIGN_ONLY_LABEL = 'Digital Logic';

/** A multi-device project's kind (roadmap #4695, #4702): FPGA and microcontroller nodes linked in its one System document
 *  (`<name>.sys.json`, core/system-doc.js), its top; no board of its own (each FPGA node names its own). Its profile
 *  (System, or Embedded / SoC) is written as `profile` (#5440; the old ids of before, 'codesign', not read: #5411's
 *  projects were the developers' tests only). */
export const SYSTEM_KIND = 'system';
/** The System examples (New Project's Start from for a multi-device project; the others are FPGA projects'). */
export const SYSTEM_EXAMPLES = SYSTEM_ORDER;
/** The examples offered in this build (New Project, the MCP's list_examples): the System ones only where Systems are
 *  on (#5202), the processor boards' too (#5874: their machinery is a System's). */
export const offeredExamples = names => names.filter(n => systemsOn() || !(SYSTEM_EXAMPLES.includes(n) || PROCESSOR_ORDER.includes(n)));
/** Whether a new project of the kind or profile `k` is a multi-device project (its System document made): System, or
 *  Embedded / SoC (#5440). */
export const newSystemKind = k => k === SYSTEM_KIND || k === 'embedded';
/** Whether a project (its silinx.json) is a multi-device project: its profile Embedded / SoC or System (#5440). */
export const isSystemProject = pj => systemProfile(profileOf(pj));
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

/** A new multi-device project's silinx.json: no board, no constraints, no top module (its System is its top); its profile
 *  System, or Embedded / SoC if it had that one (#5440). */
export const asSystemProject = json => ({ ...withProfile(json, isSystemProject(json) ? profileOf(json) : 'system'), board: null, constraints: null, top: '' });

/** Whether a project (its silinx.json) is a design and simulation project: its profile Digital Logic (#5440). */
export const isDesignOnly = pj => profileOf(pj) === 'logic';

// the files that belong to the HDL side of a project: HDL, C / C++ (Silinx HLS), constraints, memory images
const CONSTRAINTS = new RegExp(`\\.(${CONSTRAINTS_ALT})$`, 'i');
const HDL_SIDE = new RegExp(`\\.(vhdl?|v|sv|vh|svh|c|cc|cpp|cxx|h|hh|hpp|${CONSTRAINTS_ALT}|mem|hex|coe)$`, 'i');   // (the constraints: the formats' registry's, #6071)
const HDL_FILE = /\.(vhdl?|v|sv)$/i;
/** Whether `path` is a file of the HDL side (an HDL, C, constraints or memory file): none is added to a design project. */
export const hdlSideFile = path => HDL_SIDE.test(String(path || ''));
/** Whether `path` is an HDL file (generated from a drawing or a test bench in a design project: never shown). */
export const hdlFile = path => HDL_FILE.test(String(path || ''));

/** The messages (the interface's console and dialogs and the MCP server's results say the same). */
export const DESIGN_ONLY_MESSAGES = {
  ise: name => `the project '${name}' is a design and simulation project (no FPGA): it is exported as a Silinx project, not as an ISE project`,
  hdl: path => `${path}: a design and simulation project has drawings only: choose a board in Design Properties to add HDL sources`,
  hidden: path => `${path}: a design and simulation project does not show its HDL (its drawings are its sources)`,
  notation: n => `notation ${n}: a design and simulation project shows no HDL (its drawings are its sources)`,
  flow: name => `the project '${name}' is a design and simulation project (no FPGA): choose a board in Design Properties to implement, emulate or program it`,
  language: () => 'a design and simulation project has no HDL language (its drawings are its sources)',
  toDesign: (name, files) => `the project '${name}' cannot become a design and simulation project: its HDL and C sources are not drawings (${files.join(', ')})`,
  // what a change of kind does, said in Design Properties as the kind is chosen (#5041): nothing is deleted
  toDesignNote: 'Its board and its constraints file leave the project (the file stays on the disk); its drawings stay, their HDL and the test benches hidden, none deleted.',
  toFpgaNote: 'Its HDL and the FPGA flow are shown, nothing lost: choose its board or its device.',
};

/** Why `path` cannot be added to the project `pj` (an HDL-side file in a design project), or null. */
export const addRefusal = (pj, path) => (isDesignOnly(pj) && hdlSideFile(path) ? DESIGN_ONLY_MESSAGES.hdl(path) : null);

/** A Circuit example made a design project (#5757): its silinx.json with no board nor constraints, and the files to leave
 *  out of the copy (its constraints file: a new project's, nothing lost). */
export const circuitExample = json => ({ project: asDesignProject(json), drop: json.constraints ? [json.constraints] : [] });

/** A new project's silinx.json made a design project: no board, no constraints (the device kept, internal). */
export const asDesignProject = json => ({ ...withProfile(json, 'logic'), board: null, constraints: null });

/**
 * The project made an FPGA project for `board` and `device` (Design Properties' board, #3780): the kind dropped, the
 * board's device, its constraints file to be written (`constraints` the path, by the device's format: `ext`).
 */
export function asFpgaProject(pj, { board, device, ext = '.ucf' }) {
  return { ...withProfile(pj, 'fpga'), board: board ?? null, device: device || pj.device, constraints: pj.constraints || `constraints/top${ext}` };
}

/**
 * The design sources that keep an FPGA project from becoming a design project: its HDL and C sources that no drawing
 * makes (`generated`: the paths the project's drawings generate). Its test benches (simulation sources) are kept, as
 * the Test Bench Wizard's are: hidden.
 */
export function ownSources(pj, generated = []) {
  const gen = new Set(generated);
  return (pj.files || []).filter(f => f.role !== 'sim' && hdlSideFile(f.path) && !CONSTRAINTS.test(f.path) && !gen.has(f.path)).map(f => f.path);
}

/** The project made a design project, or { error } (its own HDL or C sources, `ownSources`): no board, no constraints
 *  (the file left on the disk, out of the project). */
export function toDesignProject(pj, generated = []) {
  const own = ownSources(pj, generated);
  if (own.length) return { error: DESIGN_ONLY_MESSAGES.toDesign(pj.name, own) };
  return { project: asDesignProject(pj) };
}
