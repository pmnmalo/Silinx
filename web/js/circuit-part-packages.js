// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The circuit editor's part packages (#6394, core/part-check.js, core/part-package.js, core/part-library.js): the Parts
// panel's Import Part…, New Part… and Parts Catalogue… (#6563), and on a part's ⋮ menu Edit Part…, Export Part…, Save to Your Library and
// Remove…; a part of your library placed (copied into the project's parts/ first, so the project stays whole). A
// package comes in only from the file the user picks or the JSON the user writes, as data: checked, written back from
// what passed (the MCP's import_part, new_part, edit_part and export_part, through the same functions and messages).
// Your library, in the page, is this browser's storage (the MCP's is the configuration folder's, server/part-library.js),
// checked again on every read. Nothing of a package is run or put in the page as markup; its names are shown as
// text, and the console's lines that quote them take no button from them (action: []). Loaded on first use.
import { h, dialog, confirmDlg, downloadText } from './ui.js';
import { api } from './api.js';
import { S } from './app.js';
import { appLog } from './console.js';
import { kicadStore, loadCircuitParts } from './circuit-kicad-import.js';
import { filesState } from './state-files.js';
import { LIBRARY_KEY } from './part-library-key.js';
import { checkPartText, partFile, PartError, PART_LIMITS } from '/core/part-check.js';
import { importPartText, isPartPackageFile, partDefOf, partSummary, partWarnings, partTests, testSummary, testWarnings } from '/core/part-package.js';
import { readLibrary, libraryPart, addToLibrary, removeFromLibrary } from '/core/part-library.js';

// a file's name as the console says it: its last part, at most 60 characters
const fileName = (f) => { const n = String(f.name || '').split(/[\\/]/).pop(); return n.length > 60 ? `${n.slice(0, 57)}…` : n; };
const say = (text, cls = 'info') => appLog(text, cls, { action: [] });
const takenIds = () => (filesState.fileTree || []).filter(isPartPackageFile).map((f) => f.slice('parts/'.length, -'.silinx-part.json'.length));
const refusal = (e) => (e instanceof PartError || e?.name === 'GateError' ? e.message : null);

// ------------------------------------------------------------------ your library: this browser's storage
const KEY = LIBRARY_KEY;
const kept = () => {
  let o = null;
  try { o = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null'); } catch { /* storage unavailable, or not JSON */ }
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
};
const keep = (o) => globalThis.localStorage?.setItem(KEY, JSON.stringify(o));
/** Your library's store in this browser (core/part-library.js). */
const browserLibrary = () => ({
  list: async () => Object.entries(kept()).filter(([, t]) => typeof t === 'string').map(([id, text]) => ({ id, text })),
  write: async (id, text) => keep({ ...kept(), [id]: text }),
  remove: async (id) => { const o = kept(); delete o[id]; keep(o); },
});

let shown = null;   // (your library's parts as the panel shows them, read again after each change)
/** Your library's parts for the Parts panel: [{ id, def }] (each checked again; one left out said once). */
async function libraryParts() {
  const r = await readLibrary(browserLibrary());
  for (const d of r.dropped) if (!shown?.dropped.includes(d)) say(`WARNING: Your library: a part left out: ${d}.`, 'warn');
  shown = { parts: r.parts.map((x) => ({ id: x.part.id, def: partDefOf(`library:${x.part.id}`, x.part) })), dropped: r.dropped };
  return shown.parts;
}

// ------------------------------------------------------------------ into the project
// a package written into the project's parts/ and the project's parts read again: its lines said; true, or the reason
async function write(text, { replace = false, from = '' } = {}) {
  let r;
  try { r = await importPartText(kicadStore(), S.project.name, text, { replace }); } catch (e) { if (refusal(e)) return refusal(e); throw e; }
  for (const l of r.lines) say(/^WARNING: /.test(l) ? l : `${l}${from}`, /^WARNING: /.test(l) ? 'warn' : 'ok');
  await loadCircuitParts();
  return true;
}

/** Import Part…: a .silinx-part.json picked, checked, and copied into the project's parts/ or your library (one of the
 *  same id replaced once confirmed); true once imported, null otherwise. */
async function importPartDialog() {
  if (!S.project) return null;
  const inp = h('input', { type: 'file', accept: '.json,application/json', 'data-field': 'part-file' });
  const into = h('select', { 'data-field': 'part-into' }, h('option', { value: 'project' }, 'This project'), h('option', { value: 'library' }, 'Your library'));
  const ok = await dialog({
    title: 'Import Part', width: 520,
    body: h('div', {}, h('div', { class: 'hint' }, 'Pick a part package (.silinx-part.json): a part with its own behaviour, as data. It is checked, then copied.'),
      h('div', { style: { marginTop: '8px' } }, inp), h('label', { style: { display: 'block', marginTop: '8px' } }, h('span', {}, 'Into:'), ' ', into)),
    buttons: [{ label: 'Import', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  const f = ok && inp.files?.[0];
  if (!f) return null;
  const refuse = (why) => { say(`ERROR: The part file '${fileName(f)}' was not imported: ${why}.`, 'err'); return null; };
  // (a file too big is not read at all)
  if (f.size > PART_LIMITS.bytes) return refuse(`the part's file is over ${PART_LIMITS.bytes / 1024} KB`);
  const text = await f.text();
  let part;
  try { part = checkPartText(text); } catch (e) { if (refusal(e)) return refuse(refusal(e)); throw e; }
  if (into.value === 'library') return toLibrary(text, part, ` from '${fileName(f)}'`) || null;
  const had = takenIds().includes(part.id);
  if (had && !(await confirmDlg('Import Part', `The project has a part ${part.id} already. Replace it?`, { yes: 'Replace', no: 'Cancel' }))) return null;
  const r = await write(text, { replace: had, from: ` (from '${fileName(f)}')` });
  return r === true ? true : refuse(r);
}

// a package added to your library (one of the same id replaced once confirmed): true, or null (said)
async function toLibrary(text, part, from = '') {
  const L = browserLibrary(), had = !!(await libraryPart(L, part.id));
  if (had && !(await confirmDlg('Your Library', `Your library has a part ${part.id} already. Replace it?`, { yes: 'Replace', no: 'Cancel' }))) return null;
  try { await addToLibrary(L, text, { replace: had }); } catch (e) {
    if (refusal(e)) { say(`ERROR: The part was not added to your library: ${refusal(e)}.`, 'err'); return null; }
    say(`ERROR: The part was not added to your library: this browser did not keep it (${e.message}).`, 'err');
    return null;
  }
  const t = partTests(part);   // (its test vectors, #6394 phase 3)
  say(`${part.id} ${had ? 'replaced in' : 'added to'} your library${from}: ${part.number}, ${part.name}: ${partSummary(part)}${testSummary(t)}`, 'ok');
  for (const w of [...partWarnings(part), ...testWarnings(t)]) say(`WARNING: ${part.id}: ${w}`, 'warn');
  await libraryParts();
  return true;
}

// the JSON's dialog of New Part… and Edit Part…: the text checked when it is saved, its reason said beside it
async function partJsonDialog(title, text, editing = null) {
  const area = h('textarea', { 'data-field': 'part-json', spellcheck: 'false', rows: '20', 'data-no-i18n': '',
    style: { width: '100%', fontFamily: 'var(--mono)', fontSize: '12px', boxSizing: 'border-box' } });
  area.value = text;
  const info = h('div', { class: 'hint', 'data-field': 'part-why', 'data-no-i18n': '', style: { minHeight: '16px', marginTop: '6px' } });
  let part = null;
  const why = (t) => { info.textContent = t; return false; };
  const check = () => {
    try { part = checkPartText(area.value); } catch (e) { if (refusal(e)) return why(`Not saved: ${refusal(e)}.`); throw e; }
    if (editing && part.id !== editing) return why(`Not saved: a part keeps its id (${editing}): New Part… makes another.`);
    if (!editing && takenIds().includes(part.id)) return why(`Not saved: the project has a part ${part.id} already.`);
    info.textContent = '';
    return true;
  };
  const ok = await dialog({
    title, width: 680,
    body: h('div', {},
      h('div', { class: 'hint' }, 'The part\'s package, as in its .silinx-part.json: its pins, its footprint, its behaviour (drawn only, or a truth table). It is checked when it is saved.'),
      h('div', { style: { marginTop: '8px' } }, area), info),
    buttons: [{ label: 'Save', primary: true, value: true, validate: check }, { label: 'Cancel', value: null }],
  });
  if (!ok || !part) return null;
  const r = await write(area.value, { replace: !!editing });
  if (r !== true) { say(`ERROR: The part was not saved: ${r}.`, 'err'); return null; }
  return true;
}

/** New Part… (#6394 phase 4): its id asked (the next my_part free by default), a small part (an AND of two,
 *  core/part-edit.js newDraft) written into the project, then opened in the Part editor; true, or null. */
async function newPartDialog() {
  if (!S.project) return null;
  let def = 'my_part', n = 2;
  while (takenIds().includes(def)) def = `my_part${n++}`;
  const id = h('input', { type: 'text', class: 'mono', 'data-field': 'part-id', value: def, spellcheck: 'false' });
  const info = h('div', { class: 'hint', 'data-field': 'part-why', 'data-no-i18n': '', style: { minHeight: '16px', marginTop: '6px' } });
  const ID = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
  const check = () => {
    const v = id.value.trim();
    if (v.length < 2 || v.length > 32 || !ID.test(v)) { info.textContent = 'Its id: 2 to 32 lower-case letters, digits and single underscores, starting with a letter.'; return false; }
    if (takenIds().includes(v)) { info.textContent = `The project has a part ${v} already.`; return false; }
    return true;
  };
  const ok = await dialog({
    title: 'New Part', width: 460,
    body: h('div', {}, h('div', { class: 'hint' }, 'A new part with its own behaviour, in the project\'s parts/ folder: its id is its file\'s name. It opens in the Part editor.'),
      h('label', { style: { display: 'block', marginTop: '8px' } }, h('span', {}, 'Id:'), ' ', id), info),
    buttons: [{ label: 'Create', primary: true, value: true, validate: check }, { label: 'Cancel', value: null }],
  });
  if (!ok) return null;
  const { newDraft } = await import('/core/part-edit.js');
  const r = await write(JSON.stringify(newDraft(id.value.trim())));
  if (r !== true) { say(`ERROR: The part was not made: ${r}.`, 'err'); return null; }
  await (await import('./app.js')).openFile(`parts/${id.value.trim()}.silinx-part.json`);
  return true;
}

// a project's part package by its type (its path), checked again: the part and its text, or null (said)
async function projectPart(type) {
  try { const text = await api.readFile(S.project.name, type); return { part: checkPartText(text), text }; } catch (e) { say(`ERROR: ${type}: ${e.message}`, 'err'); return null; }
}

/** Edit Part… (#6394 phase 4): a project's part package opened in the Part editor. */
async function editPartDialog(type) {
  if (!S.project || !isPartPackageFile(type)) return null;
  await (await import('./app.js')).openFile(type);
  return true;
}

/** The Part editor's ⋮ ▸ Edit as JSON…: a project's part package's JSON, edited (its id kept); true once saved. */
export async function editPartJson(type) {
  const p = S.project && await projectPart(type);
  return p ? partJsonDialog('Edit Part', partFile(p.part).text, p.part.id) : null;
}

/** A Part editor's draft saved (#6394 phase 4): checked as an import, written over its file; true, or the reason. */
export const savePartDraft = (draft) => write(JSON.stringify(draft), { replace: true });

/** Export Part…: a project's part package downloaded as <id>.silinx-part.json (written back from what passed). */
async function exportPart(type) {
  const p = S.project && await projectPart(type);
  if (!p) return null;
  const f = partFile(p.part);
  downloadText(f.name, f.text, 'application/json');
  say(`${f.name} exported: the part ${p.part.id} (${p.part.number}).`);
  return f.name;
}

/** Save to Your Library: a project's part package added to your library. */
async function saveToLibrary(type) {
  const p = S.project && await projectPart(type);
  return p ? toLibrary(p.text, p.part) : null;
}

/** Remove…: a project's part package deleted from parts/ once confirmed (a circuit that uses it then lacks it, as
 *  Check Circuit says). */
async function removePart(type) {
  if (!S.project || !isPartPackageFile(type)) return null;
  if (!(await confirmDlg('Remove Part', `Remove ${type} from the project? A circuit that uses it will lack it.`, { yes: 'Remove', no: 'Cancel' }))) return null;
  try {
    await api.deleteFile(S.project.name, type);
    say(`${type} removed.`);
  } catch (e) {
    say(`ERROR: cannot delete ${type}: ${e.message}`, 'err');
    if (e.status !== 404) return null;   // (not there any more: off the panel all the same, #9761)
  }
  if (filesState.fileTree) filesState.fileTree = filesState.fileTree.filter((f) => f !== type);
  await loadCircuitParts();
  return true;
}

/** A part of your library placed: copied into the project's parts/ (one of the same id there replaced once
 *  confirmed, kept when the same); its type there, or null. */
async function useLibraryPart(id) {
  if (!S.project) return null;
  const x = await libraryPart(browserLibrary(), id);
  if (!x) { say(`ERROR: Your library has no part ${id}.`, 'err'); return null; }
  const path = `parts/${id}.silinx-part.json`, text = partFile(x.part).text;
  if (takenIds().includes(id)) {
    let same = false;
    try { same = (await api.readFile(S.project.name, path)) === text; } catch { /* unreadable: replaced */ }
    if (same) return path;
    if (!(await confirmDlg('Place Part', `The project has another part ${id}. Replace it with your library's?`, { yes: 'Replace', no: 'Cancel' }))) return null;
  }
  const r = await write(text, { replace: takenIds().includes(id), from: ' (from your library)' });
  if (r !== true) { say(`ERROR: The part ${id} was not placed: ${r}.`, 'err'); return null; }
  return path;
}

/** Remove from Your Library…: once confirmed. */
async function removeLibraryPart(id) {
  if (!(await confirmDlg('Your Library', `Remove ${id} from your library?`, { yes: 'Remove', no: 'Cancel' }))) return null;
  try { await removeFromLibrary(browserLibrary(), id); } catch (e) { if (refusal(e)) { say(`ERROR: The part ${id} was not removed from your library: ${refusal(e)}.`, 'err'); return null; } throw e; }
  say(`${id} removed from your library.`);
  await libraryParts();
  return true;
}

/** The Parts panel's actions, by name (web/js/drawings.js runs them, this module loaded on first use). */
// ------------------------------------------------------------------ a part's link (#6394 phase 5, core/part-link.js)
// a link copied: to the clipboard, and said in the console (as text: its address the reader's to use)
async function copyLink(part) {
  const { partLink } = await import('/core/part-link.js');
  let link;
  try { link = await partLink(location.href, part); } catch (e) { say(`ERROR: The part's link was not made: ${e.message}.`, 'err'); return null; }
  try { await navigator.clipboard.writeText(link); } catch { /* no clipboard: the console's line */ }
  say(`The link of the part ${part.id} (${part.number}), copied: ${link}`);
  return link;
}
/** Copy Part Link: a project's part package's link. */
async function copyPartLink(type) { const p = S.project && await projectPart(type); return p ? copyLink(p.part) : null; }
/** Copy Part Link: a part of your library's link. */
async function copyLibraryPartLink(id) {
  const x = await libraryPart(browserLibrary(), id);
  if (!x) { say(`ERROR: Your library has no part ${id}.`, 'err'); return null; }
  return copyLink(x.part);
}
/** A part from a link (web/js/part-link-open.js) or the parts catalogue, its text checked: added to your library or the
 *  open project (`into`), one of the same id replaced once confirmed; true, or null. `from`: where it comes from. */
export async function addLinkedPart(text, part, into, from = 'a link') {
  if (into === 'library') return toLibrary(text, part, ` from ${from}`);
  if (!S.project) return null;
  const had = takenIds().includes(part.id);
  if (had && !(await confirmDlg('Import Part', `The project has a part ${part.id} already. Replace it?`, { yes: 'Replace', no: 'Cancel' }))) return null;
  const r = await write(text, { replace: had, from: ` (from ${from})` });
  if (r !== true) { say(`ERROR: The part was not imported: ${r}.`, 'err'); return null; }
  return true;
}

/** Parts Catalogue… (#6563, web/js/part-catalogue-dialog.js, loaded on first use): a part of Silinx's online catalogue
 *  added to the project or your library; true, or null. */
async function catalogueParts() {
  const r = await (await import('./part-catalogue-dialog.js')).catalogueDialog();
  return r ? addLinkedPart(r.text, r.part, r.into, 'the parts catalogue') : null;
}

export const PART_ACTIONS = { catalogueParts, importPartDialog, newPartDialog, editPartDialog, exportPart, saveToLibrary, removePart, useLibraryPart, removeLibraryPart, libraryParts, copyPartLink, copyLibraryPartLink };
