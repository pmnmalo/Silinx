// A System as the project's top in the interface (#5402, core/system-top.js): Set as Top Module on a System document
// (its file's menu in an FPGA project) refused, said (#6714: a multi-device project is made by Project Properties' Project Mode,
// its bench with it); Set as Top Module on a module of a System
// project sets the top module of the FPGA node whose folder holds it, the System staying the project's top (#5583); Unset as Top
// Module on a node's top module leaves that node with none (#7533).
// A line in the console.
import { S, app } from './app.js';
import { api } from './api.js';
import { appLog, commandError } from './console.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { systemFileOf, readSystem, writeSystem, isSystemFile, systemFileText } from '/core/system-doc.js';
import { systemTopRefusal, toSystemTop, nodeTop, nodeUntop } from '/core/system-top.js';

const what = 'Set as Top Module';

/** The multi-device project's top its System `file` again (none: the project's System); refused in a project that is no System
 *  project (#6714). */
export async function makeSystemTop(file = null, title = what) {
  const pj = S.project;
  const why = systemTopRefusal(pj);
  if (why) return commandError(title, why);
  const sys = file || systemFileOf(filesState.fileTree || []) || null;
  if (!sys) return commandError(title, `the multi-device project '${pj.name}' has no bench (bench.circ.json)`);
  const r = toSystemTop(pj, sys);
  try {
    const saved = { ...r.pj };
    delete saved.fileTree;
    await api.saveProject(pj.name, saved);
    await app.openProject(pj.name);
  } catch (e) { return commandError(title, e.message); }
  appLog(`${pj.name}: its System ${r.file} its top.`, 'info');
}

/** Set as Top Module of the module `mod` (its file `file`) in a multi-device project (#5583): the top module of the FPGA node
 *  whose folder holds it, written in the System's bench (its open document opened again on it, #6678); the System
 *  stays the project's top. */
export const makeNodeTop = (mod, file) => nodeTopEdit(what, (sys) => nodeTop(sys, mod, file));

/** Unset as Top Module of the module `mod` (its file `file`) in a multi-device project (#7533): the FPGA node whose folder
 *  holds it, it its top module, has none then; the other nodes keep theirs. */
export const unsetNodeTop = (mod, file) => nodeTopEdit('Unset as Top Module', (sys) => nodeUntop(sys, mod, file));

// a node's top changed by f (the System -> { system, text } or { error }), as the command `title`, written in the System's
// bench; the Design and Processes panes drawn again; a line in the console
async function nodeTopEdit(title, f) {
  const pj = S.project;
  const sysFile = systemFileOf(filesState.fileTree || []);
  if (!sysFile) return commandError(title, `the multi-device project '${pj.name}' has no System document (.sys.json)`);
  const { systemDocOf, reopenSystemDoc } = await import('./system-doc-open.js');   // (its open document: the bench's, #6678)
  const doc = systemDocOf(sysFile);
  if (doc?.dirty) return commandError(title, `${sysFile} has unsaved changes: save it first`);
  const old = designState.viewTexts?.[sysFile] ?? await api.readFile(pj.name, sysFile).catch(() => '');
  const r0 = readSystem(old, { path: sysFile, project: pj.name });
  if (r0.error) return commandError(title, `${sysFile}: ${r0.error}`);
  const r = f(r0.system);
  if (r.error) return commandError(title, r.error);
  if (r.system) {
    // (a bench-only project's: its FPGA part's module, #6477)
    const text = isSystemFile(sysFile) ? writeSystem(r.system) : systemFileText(sysFile, r.system, old);
    try { await api.writeFile(pj.name, sysFile, text); } catch (e) { return commandError(title, e.message); }
    designState.viewTexts = { ...designState.viewTexts, [sysFile]: text };
    await reopenSystemDoc(sysFile);   // (its open bench on what was written, #6678)
    app.renderHierarchy();
    app.renderProcesses();
  }
  appLog(`${title}: ${r.text}.`, 'info');
}
