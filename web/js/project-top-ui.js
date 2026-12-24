// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Set as Top Module and Unset as Top Module of the Design pane (#1220), loaded on their first use (#8258: out of start-up,
// web/js/design.js keeping their names): the project's top, or in a multi-device project a device's (web/js/bench-top-ui.js).
import { S, app, moduleInfo } from './app.js';
import { api } from './api.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { appLog, uiLog } from './console.js';
import { markStale, renderProcesses } from './processes.js';
import { topRefusal } from '/core/project-entries.js';
import { cState } from './state-c.js';
import { panes } from './state-panes.js';
import { devicesInFolders } from './design-bench.js';
import { inView, renderHierarchy, saveProjectJson } from './design.js';

/** Unset as Top Module (#1220): the project's top; in a multi-device project the top module `mod` (its file `file`) of the
 *  FPGA device whose folder holds it (#7533: web/js/bench-top-ui.js). */
export async function unsetTop(mod = null, file = null, node = null) {
  if (devicesInFolders()) return (await import('./bench-top-ui.js')).unsetNodeTop(mod ?? panes.sel?.module, file ?? moduleInfo(mod ?? panes.sel?.module)?.file ?? null, node);
  return unsetProjectTop();
}
async function unsetProjectTop() {
  const old = S.project?.top;
  if (!old) return;
  S.project.top = '';
  await saveProjectJson();
  markStale();
  renderHierarchy();
  renderProcesses();
  uiLog(`Top-level module '${old}' unset: the project has no top module (Set as Top Module makes one).`, 'info');
}

/** Set as Top Module of the module `mod`: the project's top (`sim`: its simulation top), or in a multi-device project the
 *  device `node`'s (its row's, #8228), else that of the device whose folder holds it. */
export async function setTop(mod, sim, node = null) {
  // (core/project-entries.js topRefusal, the MCP's set_top's rule, #4733: a module of the view, even one with errors; a C
  // source's module not made for now too, #2995)
  const same = n => String(n || '').toLowerCase() === String(mod).toLowerCase();
  const has = () => { const m = moduleInfo(mod); return (!!m && inView(m.role || 'design', sim)) || Object.values(cState.cFailed || {}).some(c => same(c.module)); };
  const refusal = topRefusal(mod, sim, has);
  if (refusal) { uiLog(`ERROR: Set as Top Module: ${refusal}.`, 'err'); return; }
  // (a module of a multi-device project: the top module of the FPGA node whose folder holds it, the System still the project's
  // top, #5583)
  if (!sim && devicesInFolders()) return (await import('./bench-top-ui.js')).makeNodeTop(mod, (node == null ? null : (await import('/core/device-sources.js')).deviceModuleFile(designState.sources || [], mod, node)) ?? moduleInfo(mod)?.file ?? Object.entries(cState.cFailed || {}).find(([, c]) => same(c.module))?.[0] ?? null, node);
  // (a lone FPGA's constraints file its top's, #8302: core/top-constraints.js, the MCP's set_top's; its current one renamed
  // when it is named after no module)
  // (loaded when needed: the start-up's budget, #5093)
  const [{ projectTopConstraints, renamedLine }, { deviceDir }] = await Promise.all([import('/core/top-constraints.js'), import('/core/import-source.js')]);
  const c = sim ? null : projectTopConstraints(S.project, mod, { files: filesState.fileTree || [], modules: (designState.modules || []).map(m => m.name) });
  if (c?.rename) { try { await api.renameFile(S.project.name, c.rename.from, c.rename.to); } catch (e) { uiLog(`ERROR: Set as Top Module: ${e.message}.`, 'err'); return; } }
  if (sim) S.project.simTop = mod; else S.project.top = mod;
  if (c) S.project.constraints = c.constraints;
  await saveProjectJson();
  markStale();
  renderHierarchy();
  appLog(`Top-level ${sim ? 'simulation ' : ''}module set to '${mod}'.`, 'info');   // (in the interface's language, #5223)
  if (c?.rename) { appLog(`Set as Top Module: ${renamedLine(deviceDir(S.project) ?? '', c.rename.from, c.rename.to, mod)}.`, 'info'); await app.reloadProject(); }
}
