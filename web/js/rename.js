// Renaming (#405: out of app.js): Rename Symbol (F2) in an HDL editor, and renaming a source (its file and / or the
// module it defines) with everything that refers to it updated: instances, the drawings' links, the constraints.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S, activateDoc, circuitsReady, closeDoc, compileProject, openFile, saveViewState } from './app.js';
import { keepCursor } from './doc-cursor.js';
import { orderTabs } from './tab-order.js';
import { splitState } from './split-view.js';
import { appLog, commandError } from './console.js';
import { reloadProject } from './project.js';
import { markStale, saveAll } from './processes.js';
import { reservedError } from '/core/reserved.js';
import { isName } from '/core/ident.js';
import { renamedPath } from '/core/import-source.js';
import { moduleOwner, placeOfFile } from '/core/module-places.js';
import { nameTaken, takenMessage } from '/core/module-names.js';
import { pageStore, serialDrawings } from './page-store.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';

// (whether a file as it was read declares the module `name`)
const declares = (p, name) => p.units.some(u => u.kind === 'module' && u.name.toLowerCase() === String(name).toLowerCase());

// ---- Rename Symbol (F2) in an HDL editor: the name under the cursor, everywhere it means the same
// object in the file; a port / generic also in the instances of its module in the other files
export function renameSymbolIn(d, lang, path) {
  if (!d.editor) return;
  // (several places of the project with a module of that name, #9242: the one this file uses)
  const findModule = name => {
    const m = designState.modules.find(x => x.name.toLowerCase() === String(name).toLowerCase());
    if (!m) return null;
    const files = [m.file, ...designState.lib.parsed.filter(p => p.file !== m.file && declares(p, m.name)).map(p => p.file)], home = moduleOwner(files, m.file)(placeOfFile(path));
    return { ...m, file: files.find(f => placeOfFile(f).toLowerCase() === home) ?? m.file };
  };
  // (loaded with the HDL editor, web/js/app.js's openFile, not at the page's start-up, #10526)
  return import('./refactor.js').then(({ renameSymbolAtCursor, applyEdits }) => renameSymbolAtCursor({
    editor: d.editor, lang, path,
    // (not the HDL generated from a drawing, with a file of its own or not: it follows the drawing, read-only, #1176)
    sources: () => designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && !s.view && !designState.hdlToSch?.[s.path]).map(s => ({ ...s, text: docsState.docs.find(o => o.path === s.path && o.editor)?.editor.getValue() ?? s.text })),
    drawings: () => designState.sources.filter(s => s.view || designState.hdlToSch?.[s.path]).map(s => (s.view ? s : { ...s, path: designState.hdlToSch[s.path] })),
    isModule: name => !!findModule(name),
    renameModule: name => renameDialog(findModule(name)?.file || path, findModule(name)?.name || name),
    // an open file is edited in its editor (its own Undo); the others are written
    writeSource: async (p, text, edits, name) => {
      const od = docsState.docs.find(o => o.path === p && o.editor);
      if (od) { applyEdits(od.editor, edits, name); return; }
      await api.writeFile(S.project.name, p, text);
      const src = designState.sources.find(x => x.path === p);
      if (src) src.text = text;
      await circuitsReady();
      compileProject();
    },
  }));
}

// ---- rename a source (file and/or the module it defines), updating everything that refers to it
const extOf = p => (/\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/i.exec(p) || /\.[^./]+$/.exec(p) || [''])[0];
const dirOf = p => (p.includes('/') ? p.replace(/\/[^/]*$/, '/') : '');

export async function renameDialog(file, mod = null) {
  if (!S.project) return;
  if (!await saveAll()) return;
  let mods = designState.modules.filter(m => m.file === file && m.kind !== 'package').map(m => m.name);
  // (a module another place has one of too, #9242: a library keeps one alone)
  if (!mods.length) mods = (designState.lib?.parsed.find(p => p.file === file)?.units ?? []).filter(u => u.kind === 'module').map(u => u.name);
  const modName = mod || (mods.length === 1 ? mods[0] : null);
  const base = file.slice(dirOf(file).length, file.length - extOf(file).length);
  const fIn = h('input', { type: 'text', value: file, style: { width: '100%' } });
  const mIn = modName ? h('input', { type: 'text', value: modName, style: { width: '100%' } }) : null;
  const follow = h('input', { type: 'checkbox', checked: !!modName && base.toLowerCase() === modName.toLowerCase() });
  if (mIn) mIn.addEventListener('input', () => { if (follow.checked) fIn.value = dirOf(file) + mIn.value.trim() + extOf(file); });
  const w = mIn ? await import('./wizards.js') : null, names = w?.declaredModules() ?? [], ids = w?.deviceIds() ?? null;
  const err = h('div', { class: 'hint', style: { color: 'var(--error-fg)', minHeight: '16px' } });
  const r = await dialog({
    title: 'Rename', width: 520,
    body: h('div', {},
      h('div', { class: 'form-grid' },
        ...(mIn ? [h('label', {}, designState.modules.find(m => m.name === modName)?.lang === 'vhdl' ? 'Entity:' : 'Module:'), mIn] : []),
        h('label', {}, 'File:'), fIn,
        ...(mIn ? [h('span'), h('label', {}, follow, ' File name follows the module name')] : [])),
      h('div', { class: 'hint', style: { marginTop: '8px' } }, mIn
        ? 'Renaming the module also updates its instances in the other sources, schematics, linked charts and the project top.'
        : 'References to this file in the project (synchronized schematics/charts, constraints) are updated.'),
      err),
    buttons: [{ label: 'Rename', primary: true, value: true, validate: () => { const m = check(); err.textContent = m || ''; return !m; } }, { label: 'Cancel', value: null }],
  });
  function check() {
      const typed = fIn.value.trim(), to = renamedPath(S.project, file, typed), nm = mIn?.value.trim();
      if (!typed || typed.startsWith('/') || typed.split('/').includes('..')) return 'Enter a file path inside the project.';
      if (to !== file && filesState.fileTree.some(f => f.toLowerCase() === to.toLowerCase()) && to.toLowerCase() !== file.toLowerCase()) return `${to} already exists.`;
      if (mIn) {
        if (!isName(nm)) return 'The module name must start with a letter and contain only letters, digits and _.';
        // not a reserved word of VHDL or Verilog, in any letter case (#679)
        const r = nm.toLowerCase() !== modName.toLowerCase() && reservedError(nm);
        if (r) return `${r}: choose another name.`;
        // (in its place, or the Library's, #9242: Rename Module's own rule)
        const other = nm.toLowerCase() !== modName.toLowerCase() && nameTaken(names, nm, dirOf(to), [file], ids);
        if (other) return takenMessage(nm, other, dirOf(to));
      }
      return null;
  }
  if (!r) return;
  // (one typed outside its device's folder in it, where the file goes, #7409)
  const to = renamedPath(S.project, file, fIn.value);
  // (a kind its new place does not take: its end changed, or another device's folder, #7863)
  if (to !== file && await (await import('./source-guard-ui.js')).refusedRename('Rename', file, to)) return;
  await renameSource(file, to, modName, mIn ? mIn.value.trim() : null);
}

// close the editors of the files that move or change: their places, to open them again there (#5250): the tabs' order
// (each closed one by the path it is opened again at), the one in front, a closed one's side and task, its cursor
export async function closeTouched(paths, moved) {
  const pj = S.project.name, keep = { order: [], active: null, reopen: [] };
  // (the one in front before any is closed: closing it brings the last tab forward, not the one to keep there, #7885)
  const front = docsState.active;
  for (const d of [...docsState.docs]) {
    if (d.path && (paths.has(d.path) || moved.has(d.path))) {
      const p = moved.get(d.path) || d.path;
      keep.order.push({ path: p, side: d.side, task: d.task });
      keep.reopen.push(p);
      if (front === d) keep.active = p;
      if (d.editor?.getCursor) keepCursor(pj, p, d.editor.getCursor());   // (the renamed file's too: under its new path)
      d.dirty = false; clearTimeout(d._autosave); await closeDoc(d);
    } else {
      keep.order.push({ doc: d });
      if (front === d) keep.active = d;
    }
  }
  // a document brought to the front meanwhile, by the user or another command (#6006: the reload after the rename has
  // the project's new files a while before it ends, and the document opened then was put behind the one in front before)
  keep.seen = ({ detail: { doc, background } }) => { if (!keep.reopening && !background) keep.other = doc; };
  addEventListener('silinx:doc-activated', keep.seen);
  return keep;
}
const unwatch = (keep) => keep && removeEventListener('silinx:doc-activated', keep.seen);

// the closed editors opened again where their tabs were, the one in front before in front again
export async function reopenTouched(keep) {
  keep.reopening = true;
  try { for (const p of keep.reopen) await openFile(p); } finally { unwatch(keep); }
  const docs = keep.order.map(o => {
    const d = o.doc || docsState.docs.find(x => x.path === o.path);
    if (d && !o.doc) Object.assign(d, { task: o.task }, splitState().on && { side: o.side });   // (its side: while split still)
    return d;
  }).filter(d => d && docsState.docs.includes(d));
  docsState.docs = [...docs, ...docsState.docs.filter(d => !docs.includes(d))];
  orderTabs();
  const front = keep.other && docsState.docs.includes(keep.other) ? keep.other
    : typeof keep.active === 'string' ? docsState.docs.find(d => d.path === keep.active) : keep.active;
  if (front && docsState.docs.includes(front) && front !== docsState.active) activateDoc(front); else saveViewState();
}

// A module (and its file): core/rename-module.js, the MCP's rename_module's (#4731): its references, its drawing (its
// HDL made again by its kind, core/drawing-sync.js), its symbol, the project's top; the files moved all or nothing.
async function renameModuleNow(from, to, oldMod, newMod) {
  const { renameModule } = await import('/core/rename-module.js');
  let reopen = null;
  try {
    // (in the drawings' queue: no drawing's HDL made again in the middle of it, #4750)
    const r = await serialDrawings(() => renameModule(pageStore(), S.project.name, oldMod, newMod, {
      to: to !== from ? to : null, file: from,
      before: async ({ changed, moved }) => { reopen = await closeTouched(new Set(changed), new Map(moved)); },
    }));
    await reloadProject(false);
    markStale();
    appLog(r.message, 'ok');   // (in the interface's language, #5254)
    for (const m of r.hdl) appLog(m, /^ERROR/.test(m) ? 'err' : /^WARNING/.test(m) ? 'warn' : 'info');
    if (reopen) await reopenTouched(reopen);
  } catch (e) {
    unwatch(reopen);
    commandError('Rename', e.message);
    await reloadProject(false);
  }
}

async function renameSource(from, to, oldMod, newMod) {
  if (oldMod && newMod) return renameModuleNow(from, to, oldMod, newMod);
  // a file that defines no module, or several: the file alone, the drawings' links to it following it
  const pj = S.project;
  const changed = new Map();                      // path -> new text
  const moved = new Map();                        // old path -> new path
  let reopen = null;
  try {
    if (to && to !== from) {
      moved.set(from, to);
      for (const f of filesState.fileTree.filter(f => /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/i.test(f))) {
        let d;
        try { d = JSON.parse(await api.readFile(pj.name, f)); } catch { continue; }
        if (d.generatedFile === from && !api.following) { d.generatedFile = to; changed.set(f, JSON.stringify(d, null, /\.(asm|tt|bool|fsm|regs)\.json$/i.test(f) ? 2 : 1)); }
      }
    }
    reopen = await closeTouched(new Set(changed.keys()), moved);
    await serialDrawings(async () => {
      for (const [a, b] of moved) await api.renameFile(pj.name, a, b);
      for (const [p, text] of changed) await api.writeFile(pj.name, p, text);
    });
    await reloadProject(false);
    markStale();
    const parts = [];
    for (const [a, b] of moved) parts.push(`${a} → ${b}`);
    appLog(`Rename: ${parts.join('; ')}.`, 'ok');
    await reopenTouched(reopen);
  } catch (e) {
    unwatch(reopen);
    commandError('Rename', e.message);
    await reloadProject(false);
  }
}
