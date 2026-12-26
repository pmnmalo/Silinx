// The bench's devices' tops in the interface (#5402, core/bench-top.js): Set as Top Module on a module of a multi-device
// project sets the top module of the FPGA device whose folder holds it, the bench staying the project's top (#5583); Unset
// as Top Module on a device's top module leaves that device with none (#7533). (Set as Top Module on a System document is
// gone with the document, #7925: the migration of a project of before reads it.)
// A line in the console.
import { S, app } from './app.js';
import { api } from './api.js';
import { appLog, commandError } from './console.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { benchFileOf, readBenchModel, systemFileText } from '/core/bench-doc.js';
import { nodeTop, nodeUntop } from '/core/bench-top.js';
import { textTag } from '/core/text-tag.js';
import { takenBack } from '/core/take-back.js';

const what = 'Set as Top Module';

/** Set as Top Module of the module `mod` (its file `file`) in a multi-device project (#5583): the top module of the FPGA node
 *  whose folder holds it, written in the bench (its open document opened again on it, #6678); the bench stays the
 *  project's top. `node` (#8228): the board whose row it is, a Library module's top too (that board listing it). */
export const makeNodeTop = (mod, file, node = null) => nodeTopEdit(what, (sys) => nodeTop(sys, mod, file, { node, files: filesState.fileTree || [], modules: (designState.modules || []).map(m => m.name) }));

/** Unset as Top Module of the module `mod` (its file `file`) in a multi-device project (#7533): the FPGA node whose folder
 *  holds it, it its top module, has none then; the other nodes keep theirs. */
export const unsetNodeTop = (mod, file, node = null) => nodeTopEdit('Unset as Top Module', (sys) => nodeUntop(sys, mod, file, { node }));

// a node's top changed by f (the System -> { system, text } or { error }), as the command `title`, written in the System's
// bench; the Design and Processes panes drawn again; a line in the console
async function nodeTopEdit(title, f) {
  const pj = S.project;
  const sysFile = benchFileOf(filesState.fileTree || []);
  if (!sysFile) return commandError(title, `the project '${pj.name}' has no bench (bench.circ.json)`);
  const { systemDocOf, reopenSystemDoc } = await import('./bench-doc-open.js');   // (its open document: the bench's, #6678)
  const doc = systemDocOf(sysFile);
  if (doc?.dirty) return commandError(title, `${sysFile} has unsaved changes: save it first`);
  // (as it is on the disk now, not as the project read it: another program's change just before kept, #9394)
  const old = await api.readFile(pj.name, sysFile).catch(() => '');
  const r0 = readBenchModel(old, { path: sysFile, project: pj.name });
  if (r0.error) return commandError(title, `${sysFile}: ${r0.error}`);
  const r = f(r0.system);
  if (r.error) { commandError(title, r.error); return r; }   // (its `into`: the move asked, web/js/project-top-ui.js, #10770)
  if (r.system) {
    // (its constraints file renamed after its new top first, #8302: core/top-constraints.js; its rename refused, nothing done)
    // (a bench-only project's: its FPGA part's module, #6477)
    const text = systemFileText(sysFile, r.system, old);
    try {
      await takenBack(async (undo) => {   // (the bench not written: the file its old name again, or said, #10942)
        if (r.rename) {
          await api.renameFile(pj.name, r.rename.from, r.rename.to);
          undo(`${r.rename.to} → ${r.rename.from}`, () => api.renameFile(pj.name, r.rename.to, r.rename.from));
        }
        await api.writeFile(pj.name, sysFile, text, { ifMatch: textTag(old) });
      });
    } catch (e) { return commandError(title, e.message); }
    designState.viewTexts = { ...designState.viewTexts, [sysFile]: text };
    await reopenSystemDoc(sysFile);   // (its open bench on what was written, #6678)
    app.renderHierarchy();
    app.renderProcesses();
  }
  appLog(`${title}: ${r.text}.`, 'info');
  const { renamedLine } = r.rename ? await import('/core/top-constraints.js') : {};
  if (r.rename) { appLog(`${title}: ${renamedLine(r.node, r.rename.from, r.rename.to, r.rename.top)}.`, 'info'); await app.reloadProject(); }
}
