// What a new project starts with (#4828), the same for the local server (server/projects.js createProject) and the
// browser edition (web/js/project-store.js emptyProjectJson): its Process Properties, its device, its silinx.json, and
// that file's text (#4766). Isomorphic module (browser + Node).

import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { asDesignProject, asSystemProject, multiStart, noDeviceStart } from './project-start.js';
import { migrateProject } from './project-json.js';
import { ON_BENCH } from './project-devices.js';
import { DOCUMENTS } from './doc-envelope.js';
import { escRegExp } from './escape.js';
import { resolveBoard } from './devices.js';

const PROJECT_VERSION = DOCUMENTS.find(d => d.type === 'project').version;

/** A new project's Process Properties: Optimization Fast (Speed, Normal: GOAL_IMPL.fast of the toolchain's package,
 *  #4828), the FPGA start-up clock the JTAG clock. A project read with none keeps reading as Fast (synthGoal, #2470). */
export const NEW_IMPL = Object.freeze({ optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' });

/** A new project's device when none is chosen: the Basys2's Spartan-3E. */
export const DEFAULT_DEVICE = Object.freeze({ family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });

/** A board's own device (its default variant's), a new project's when its board is given alone (#8241, #10276: the local
 *  server's and the browser edition's), as the MCP's boardDevice gives it; null: no such board. */
export function boardsDevice(id) {
  const r = resolveBoard(id);
  return r && { family: r.device.family || 'spartan3e', part: r.device.part, package: r.device.package, speed: r.device.speed };
}

/** A new empty project's silinx.json (#4766, one for the server and the browser): its device and board (none: the
 *  default device, no board), its constraints file the device's format (no profile nor kind: its bench says what it is,
 *  #7925 A3, #7892); its `start` (core/project-start.js): circuit, no device (#3780: no board, no constraints), multi,
 *  several devices (its bench empty), single or none, one; `folder`: its device's folder (#7013,
 *  core/import-source.js newDeviceFolder: basys2/constraints/top.ucf), a single device's only. */
export function newProjectJson(name, { device, board, start = null, folder = null } = {}) {
  const json = {
    name, version: PROJECT_VERSION, device: { ...(device || DEFAULT_DEVICE) }, board: board ?? null, top: '', simTop: '', files: [],
    constraints: `${folder ? `${folder}/` : ''}constraints/top${constraintsExtOf(device)}`, stimuli: {}, impl: { ...NEW_IMPL },
  };
  // (a multi-device project, #4702: its bench empty, its devices placed on it then, #7925)
  if (multiStart(start)) return { ...asSystemProject({ ...json, device: { ...DEFAULT_DEVICE } }), [ON_BENCH]: [] };
  return noDeviceStart(start) ? asDesignProject({ ...json, device: { ...DEFAULT_DEVICE } }) : json;
}

/** A new empty project's folders (one list for the server and the browser): an FPGA project's src/, sim/ and
 *  constraints/ (a project with a constraints file), a circuit's (start circuit) src/ and sim/; multi-device's none
 *  (#6111: a processor board's single device project too, each device's sources in its own folder, #5488); a single
 *  device's in its device's folder `folder` (#7013). */
export function newProjectDirs(start = null, folder = null) {
  if (multiStart(start)) return [];
  // (in its device's folder when its constraints are: an FPGA project's, not a design project's, which has none)
  const c = newProjectJson('', { start, folder }).constraints, at = c && folder && c.startsWith(`${folder}/`) ? `${folder}/` : '';
  return ['src', 'sim', ...(c ? ['constraints'] : [])].map((d) => `${at}${d}`);
}

/** silinx.json's text (#4766, as both stores write it): 2-space JSON and a final newline, its name the project's, no
 *  fileTree (the interface's, never stored), no Top-Level Source Type (a project's of before #5786: dropped); in this
 *  Silinx's version (#5907: core/project-json.js migrateProject, an older description's next save). */
export function projectJsonText(name, pj) {
  const clean = { ...migrateProject(pj), name };
  delete clean.fileTree;
  delete clean.topSourceType;
  delete clean[ON_BENCH];   // (its bench's devices, read from its bench, #7892)
  return JSON.stringify(clean, null, 2) + '\n';
}

/** Whether `path` is a new project's default constraints file for `device`, not written yet until its first Update
 *  Constraints (constraints/top.ucf, #4288, #4356): at its root, or in its device's folder (basys2/constraints/top.ucf,
 *  #7013, #7308); or its top `top`'s, named after it and written when its I/O Pin Planning is saved
 *  (basys2/constraints/counter.ucf, a constraints file per top module, #8302, #8347). An import does not count it missing. */
export const isDefaultConstraints = (path, device, top = '') => {
  const names = ['top', ...(top ? [escRegExp(top)] : [])].join('|');
  return new RegExp(`^(?:[^/]+/)?constraints/(?:${names})\\${constraintsExtOf(device)}$`).test(String(path ?? ''));
};
