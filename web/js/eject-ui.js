// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's Eject (#7193, core/eject.js): a drawing's generated HDL file made a source of its own, its module
// <module>_copy, its file beside the drawing's HDL, said in the console and opened; as the MCP's eject. Loaded on first use.
import { api } from './api.js';
import { S, openFile } from './app.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { reloadProject } from './project.js';
import { uiLog, commandError } from './console.js';
import { ejectHdl } from '/core/eject.js';

/** Eject the HDL file `file` (made from a drawing). */
export async function ejectFile(file) {
  const drawing = designState.hdlToSch?.[file];
  if (!drawing || !S.project) return;
  try {
    const lang = /\.(v|sv)$/i.test(file) ? 'verilog' : 'vhdl';
    let module = file.split('/').pop().replace(/\.[^.]+$/, '');
    try { module = JSON.parse(await api.readFile(S.project.name, drawing)).name || module; } catch { /* its file's name */ }
    const r = ejectHdl({ path: file, text: await api.readFile(S.project.name, file), lang, module, drawing,
      taken: (designState.modules || []).map((m) => m.name), files: filesState.fileTree || [] });
    if (r.error) { commandError('Eject', r.error); return; }
    await api.writeFile(S.project.name, r.path, r.text);
    await reloadProject(false);
    uiLog(`${file} ejected as ${r.path}: the module ${r.module}, a source of its own, no longer made from ${drawing} (Rename… names it).`, 'info');
    openFile(r.path);
  } catch (e) { commandError('Eject', e.message); }
}
