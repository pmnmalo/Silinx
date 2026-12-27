// A module's symbol as a document (#3755): Edit Symbol of a module (the Design pane's right-click menu, a module
// instance's in a schematic) opens its <module>.sym.json in the Symbol Editor (symbol-editor.js), made first with the
// default symbol when it has none; saved, the schematics' module symbols are drawn from it (Update Symbol on their
// instances: core/schdoc-modsym.js). Its messages in the console.
import { api } from './api.js';
import { h } from './dom.js';
import { S, activateDoc, closeDoc, findDoc, openDoc, setDirty } from './app.js';
import { logError, uiLog } from './console.js';
import { projectGone, schModules } from './drawings.js';
import { reloadProject } from './project.js';
import { following, followNotice } from './collab-state.js';
import { phoneOnly } from './phone-readonly.js';
import { findMod, newSymbol, readSymbol, symbolFileOf, symbolText } from '/core/schdoc.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';

/** Edit Symbol of the module `name`: its symbol file opened, made first when it has none (`of`: its row's file, or the
 *  schematic's it is in: its place's module, several with one of that name, #11301). */
export async function editSymbol(name, of = null) {
  if (!S.project) return;
  const m = findMod(await schModules(of), name);
  if (!m) { logError(`Edit Symbol: no module '${name}' in the project's sources`); return; }
  const path = m.symbolFile || symbolFileOf(m.file, m.name);
  if (!filesState.fileTree.includes(path)) {
    if (following()) { logError(`Edit Symbol: module '${m.name}' has no symbol of its own (a followed project is read only)`); return; }
    const text = symbolText(newSymbol(m));
    await api.writeFile(S.project.name, path, text);
    uiLog(`${path}: the symbol of module '${m.name}' made (its default one): its pins' order and sides edited in the Symbol Editor`, 'info');
    await reloadProject();
  }
  return openSymbol(path);
}

/** The schematics' module symbols drawn again from the project's symbols. */
async function refreshSchematics() {
  for (const d of docsState.docs.filter(x => x.schEditor)) d.schEditor.setModules(await schModules(d.path));
}

export async function openSymbol(path) {
  const id = `sym:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  const pj = S.project.name, gone = projectGone();
  let text;
  try { text = await api.readFile(pj, path); } catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  if (gone()) return;   // another project opened meanwhile, or this one again (#1231, #10310)
  const { symbol, errors } = readSymbol(text);
  if (!symbol) { logError(`cannot open ${path}: ${errors.join('; ')}`); return; }
  for (const e of errors) uiLog(`WARNING: ${path}: ${e}`, 'warn');
  const [{ mountSymbolEditor }, mods] = await Promise.all([import('./symbol-editor.js'), schModules(path)]);
  if (gone()) return;
  const module = findMod(mods, symbol.module);
  if (!module) uiLog(`WARNING: ${path}: no module '${symbol.module}' in the project's sources: its pins as the symbol has them`, 'warn');
  const file = path.split('/').pop();
  openDoc({
    id, path, title: file, tooltip: path, icon: 'schematic',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      const ed = mountSymbolEditor(host, {
        symbol, module, ...(following() ? { readOnly: true, banner: followNotice() } : phoneOnly()),   // (a phone's, #5121)
        onChange: () => setDirty(d, true),
        // (the interface's own lines, drawn in its language, #7495: the Symbol Editor's pins added and removed)
        onMessage: (msg, warn) => uiLog(warn ? `WARNING: ${msg}` : msg, warn ? 'warn' : 'info'),
        onExit: () => closeDoc(d),   // (as the tab's ×: saved first, asked if it cannot be, #3943)
      });
      d.symEditor = ed; d.had = text;
      return {
        save: async (opts) => {
          const t = symbolText(ed.getSymbol());
          if (!await (await import('./docs-written.js')).saveText(d, path, t, opts)) return { refused: true };   // (#9329)
          designState.symbolFiles = { ...(designState.symbolFiles || {}), [path]: t };
          setDirty(d, false);
          await refreshSchematics();
        },
        destroy: () => ed.destroy(),
      };
    },
  });
}
