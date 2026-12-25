// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's register maps (#5288, docs/SPECIFICATION.md): a map (.regs.json, core/regmap.js) opened in its editor
// (web/js/regmap-editor.js) and kept in sync with its HDL module, the FPGA's slave (the map its base, as a drawing's:
// core/view-hdl.js); its problems in the console's Errors and Warnings as it is edited, its Check's lines as the MCP
// server's check_drawing says them; its Header button the program's header (core/regmap-c.js) or Python module (core/regmap-py.js) written where
// core/regmap-header.js says, as the MCP's related_view header writes it (#8948).
import { S, activateDoc, findDoc, openDoc, setDirty } from './app.js';
import { h, popupMenu, removeItems } from './ui.js';   // (removeItems: its one Remove, #7625)
import { api } from './api.js';
import { log, logError, uiLog } from './console.js';
import { editorProblems } from './editor-problems.js';
import { removeModule, topMenuItem, renderHierarchy } from './design.js';
import { renameDialog } from './rename.js';
import { clashItem, drawnTop, newerOnly, setViewAsTop, syncDrawingHdl } from './drawings.js';
import { following, followNotice } from './collab-state.js';
import { phoneOnly } from './phone-readonly.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { readRegmap, writeRegmap } from '/core/regmap.js';

export async function openRegs(path) {
  const id = `regs:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  const pj = S.project.name;
  let r, had;
  try { r = readRegmap(had = await api.readFile(pj, path)); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  if (r.error) { logError(`cannot open ${path}: ${r.error}`); return; }
  const { mountRegmapEditor } = await import('./regmap-editor.js');
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its map (#1231)
  const name = path.split('/').pop();
  openDoc({
    id, path, title: name, icon: 'regmap',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      const problems = editorProblems({ file: path, tool: 'Register Map', what: 'Check Register Map', goto: () => activateDoc(d) });
      const ed = mountRegmapEditor(host, {
        model: r.regmap,
        onChange: () => setDirty(d, true),
        onProblems: diags => problems.set(diags),
        onCheck: diags => problems.log(diags),
        onHeader: () => writeHeader(path, ed.getModel()),
        onMessage: (text, kind) => (kind === 'error' ? logError(text) : uiLog(text, kind)),   // (its Try it's, #8654)
        ...(following() ? { readOnly: true, banner: followNotice() } : { ...phoneOnly(), ...newerOnly(path, r.regmap) }),
      });
      d.regsEditor = ed; d.had = had;
      return {
        save: async (opts) => {
          const text = writeRegmap(ed.getModel());
          if (!await (await import('./docs-written.js')).saveText(d, path, text, opts)) return { refused: true };   // (#9329)
          setDirty(d, false);
          designState.viewTexts = { ...designState.viewTexts, [path]: text };
          syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
          renderHierarchy();
        },
        destroy: () => { problems.clear(); ed.destroy?.(); },
      };
    },
  });
}

// the program's header or module written where core/regmap-header.js says (the MCP's related_view header's too, #8948); a map in
// error: none, said why
async function writeHeader(path, m) {
  const { regmapHeaderToWrite } = await import('/core/regmap-header.js');
  const h = await regmapHeaderToWrite(m, path, S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} });
  if (h.error) { logError(h.error); return; }
  const pj = S.project.name;
  await api.writeFile(pj, h.file, h.code);
  // (a new file: its row in the Design pane, and a run's, which takes the device's modules from the project's files, #10769)
  if (S.project?.name === pj && !filesState.fileTree?.includes(h.file)) await (await import('./project.js')).reloadProject();
  uiLog(h.message, 'ok');
}

/** A register map's row's menu in the Design pane. */
export function regsContextMenu(e, file) {
  popupMenu([
    { label: 'Open', action: () => openRegs(file) },
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862)
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}
