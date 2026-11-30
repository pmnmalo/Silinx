// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package opened as a document (#6394, phase 4): parts/<id>.silinx-part.json in the Part editor
// (web/js/part-editor.js), its problems in the console's Errors and Warnings as it is edited (core/part-edit.js
// draftProblems), its Check's lines; saved through the same check and write as Import Part… and the MCP's edit_part
// (web/js/circuit-part-packages.js savePartDraft: core/part-package.js importPartText), a draft that does not pass kept
// unsaved with its reason; the project's parts read again after a save. ⋮ ▸ Edit as JSON… edits its text, the editor
// then showing what was saved.
import { S, activateDoc, findDoc, openDoc, setDirty } from './app.js';
import { h } from './ui.js';
import { api } from './api.js';
import { logError } from './console.js';
import { editorProblems } from './editor-problems.js';
import { following, followNotice } from './collab-state.js';
import { phoneOnly } from './phone-readonly.js';

/** Opens a part package (its path) in the Part editor. */
export async function openPart(path) {
  const id = `part:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  const pj = S.project.name;
  let model;
  try { model = JSON.parse(await api.readFile(pj, path)); } catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  // (a file that does not pass the reader is opened as it is, its reason in the console: the editor is how it is fixed)
  const [{ mountPartEditor }, P] = await Promise.all([import('./part-editor.js'), import('./circuit-part-packages.js')]);
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its part (#1231)
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'circuit',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      const problems = editorProblems({ file: path, tool: 'Part', what: 'Check Part', goto: () => activateDoc(d), inLanguage: true });
      const ed = mountPartEditor(host, {
        model,
        onChange: () => setDirty(d, true),
        onProblems: (diags) => problems.set(diags),
        onCheck: (diags) => problems.log(diags),
        onMessage: (text) => logError(`${path.split('/').pop()}: ${text}`),   // (a test step's levels that are not levels, #6394 phase 4b)
        onJson: async () => {
          if (d.dirty && !(await save())) return;
          if (await P.editPartJson(path)) { ed.setModel(JSON.parse(await api.readFile(S.project.name, path))); setDirty(d, false); }
        },
        ...(following() ? { readOnly: true, banner: followNotice() } : phoneOnly()),
      });
      d.partEditor = ed;
      // (saved when it passes the check; else kept, dirty, its reason said)
      async function save() {
        const r = await P.savePartDraft(ed.getModel());
        if (r !== true) { logError(`${path.split('/').pop()}: not saved: ${r}`); return false; }
        setDirty(d, false);
        return true;
      }
      return { save, destroy: () => { problems.clear(); ed.destroy?.(); } };
    },
  });
}
