// The open documents, out of web/js/app.js: their tabs, a document opened, brought to the front, saved as it is edited and
// closed; docsState (web/js/state-docs.js) holds them.
import { VIEW_RE } from '/core/drawing-kinds.js';
import { api } from './api.js';
import { icon } from './icons.js';
import { h, confirmDlg, popupMenu, longPressMenu } from './ui.js';
import { isLabFile } from '/core/labs.js';
import { tabPlaces } from '/core/tab-names.js';
import { uiLog } from './console.js';
import { reloadProject } from './project.js';
import { adoptDrawnHdl, drawnHdlClashes } from './drawings.js';
import { markStale, renderProcesses } from './processes.js';
import { followNames } from './bench-implement-tree.js';
import { renderHierarchy } from './design.js';
import { refreshSteps } from './menus.js';
import { docEditorItems } from './open-editor.js';
import { placeSplit, splitClosed, splitItems, tabInSight, tabTip } from './split-view.js';
import { saveViewState } from './view-state.js';
import { editChecked, editRefusals, following, sharedLive } from './collab-state.js';
import { docsState } from './state-docs.js';
import { panes } from './state-panes.js';
import { designState } from './state-design.js';
import { S, circuitsReady, compileProject, history } from './app.js';

const $ = id => document.getElementById(id);
export const docPath = d => d.path || (/^(file|sch|asm|tt|fsm):/.test(String(d.id || '')) ? String(d.id).replace(/^[a-z]+:/, '') : null);

function docTab(doc) {
  const tab = h('div', { class: 'tab', role: 'tab', 'aria-selected': 'false', title: tabTip(doc), tabindex: '0' }, icon(doc.icon || 'file'), h('span', { class: 'tlabel', ...(doc.path && { 'data-no-i18n': '' }) }, doc.title),   // a file's name: not translated (#4705)
    h('span', { class: 'tclose', title: 'Close', 'aria-hidden': 'true' }, '✕'));
  tab.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('.tclose')) activateDoc(doc); });
  tab.querySelector('.tclose').addEventListener('click', e => { e.stopPropagation(); closeDoc(doc); });
  tab.addEventListener('auxclick', e => { if (e.button === 1) closeDoc(doc); });
  tab.addEventListener('contextmenu', e => {
    e.preventDefault();
    popupMenu([
      { label: 'Close', action: () => closeDoc(doc) },
      { label: 'Close Others', action: () => docsState.docs.filter(d => d !== doc).forEach(closeDoc) },
      { label: 'Close All', action: () => [...docsState.docs].forEach(closeDoc) },
      ...splitItems(doc),   // (two documents side by side, #1619)
      // (a text file in the user's editor, at the cursor's line, #4017)
      ...docEditorItems(doc),
    ], e.clientX, e.clientY);
  });
  longPressMenu(tab);
  return tab;
}

// whose each tab's document is, where two open have one title (#11303): after the title, in an element of its own (the title
// as it is, translated as before; a device's name never)
function nameTabs() {
  tabPlaces(docsState.docs).forEach((at, i) => {
    const l = docsState.docs[i].tab.querySelector('.tlabel'), old = l.querySelector('.tplace'), text = at == null ? '' : ` (${at})`;
    if ((old?.textContent ?? '') === text) return;
    old?.remove();
    if (text) l.append(h('span', { class: 'tplace', 'data-no-i18n': '' }, text));
  });
}

/** The document `doc` under another `id` and `title`, its tab too (a view of a device renamed, web/js/device-follow.js). */
export function retitleDoc(doc, { id, title }) {
  Object.assign(doc, { id, title });
  doc.tab.querySelector('.tlabel').textContent = title;
  nameTabs();
  doc.tab.title = tabTip(doc);
  saveViewState();
}

export function findDoc(id) { return docsState.docs.find(d => d.id === id); }

// doc: { id, title, icon, create(el) -> controller }, controller: { onActivate, save, destroy, editor }
// (a diagram editor fits its view once, when its canvas first has a size, never on activation: the
// view is the user's, and a late fit moved the drawing under the pointer, #233, #244)
export function openDoc(spec) {
  let doc = findDoc(spec.id);
  if (doc) { activateDoc(doc, spec); return doc; }
  doc = { ...spec, el: h('div', { class: 'doc' }), project: S.project?.name };
  // the user's own actions in the document (Edit ▸ Undo: was the last change an edit of theirs?)
  for (const ev of ['keydown', 'pointerdown', 'input', 'paste', 'drop']) doc.el.addEventListener(ev, () => { doc._userAt = Date.now(); }, true);
  $('workspace').append(doc.el);
  doc.tab = docTab(doc);
  $('doc-tabs').append(doc.tab);
  docsState.docs.push(doc);
  nameTabs();
  activateDoc(doc, spec);
  Object.assign(doc, spec.create(doc.el, doc) || {});
  doc.onActivate?.();
  refreshSteps();   // (its editor made: the toolbar's Undo / Redo follow it at once, not at the next click or second, #2589)
  saveViewState();
  dispatchEvent(new CustomEvent('silinx:doc-opened', { detail: doc }));   // (its file changed while it was opening: web/js/project-watch.js, #10113)
  return doc;
}

// background: opened with the project, not by the user
export function activateDoc(doc, { background = false } = {}) {
  docsState.active = doc;
  for (const d of docsState.docs) { d.el.hidden = d !== doc; d.tab.classList.toggle('active', d === doc); d.tab.setAttribute('aria-selected', String(d === doc)); }
  placeSplit(doc);   // (on its side, the other side's document shown beside it, #1619, #1652)
  // (its tab in sight in a full strip, once the Tasks layout and the split have placed it: web/js/tab-sight.js, #3304)
  tabInSight();
  doc.onActivate?.();
  saveViewState();
  refreshSteps();   // (the toolbar's buttons follow the document in front, #2589)
  // (said, for the Tasks layout to bring its task forward, also when it was in front already behind another task: #1191)
  dispatchEvent(new CustomEvent('silinx:doc-activated', { detail: { doc, background } }));
}

// Editing always saves: a document with changes is written ~0.8 s after the last edit.
// user (the text editor says it, #534): true, the change is the user's own in the editor; false, written
// by the application; undefined (the other editors), judged by the timing below.
export function setDirty(doc, dirty, { user } = {}) {
  if (following()) dirty = false;   // (a project followed, #3181: read only, nothing of it saved)
  doc.dirty = dirty;
  // (an edit of the user: a change right after their action in the document, while no command,
  // Undo or Redo writes; a document opened or updated by a command is not edited by the user. The text
  // editor knows: typing while a command's tail still runs after its Rename is the user's edit, #534)
  if (dirty) { if (user === true || (user === undefined && !history.busy() && Date.now() - (doc._userAt || 0) < 2000)) doc._editedAt = Date.now(); doc._edits = (doc._edits || 0) + 1; }   // (Edit ▸ Undo: the last action was an edit or a removal?)
  doc.tab.classList.toggle('dirty', dirty);
  clearTimeout(doc._autosave);
  if (dirty && doc.save) doc._autosave = setTimeout(() => flushDoc(doc, { auto: true }), 800);
  if (!dirty) doc._asked = false;   // (its Ctrl+S held, nothing left to save: its next autosave is not one, #11931)
}
/** The page no longer seen (another tab or program in front, a tablet's screen off): its documents with changes saved at once, not
 *  after the autosave's wait; the system may end such a page with nothing asked, a tablet's above all (#11575). */
export function saveWhenHidden() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') for (const d of docsState.docs) if (d.dirty) flushDoc(d, { auto: true });
  });
}
// A document's autosave, or its Ctrl+S, asked while a command, an Undo or a Redo runs, which may write its file: made once that ends, what it
// wrote joined first (#11868), the document shown as not saved until then. Only these two are held: a save that a command asks itself, the
// closing's and the hidden page's are made at once, so nothing waits for itself. One that does not end in HOLD ms (a request with no
// answer) holds nothing more; in a project shared live the sharing joins the texts, nothing is held.
const HOLD = 30000;
let holding = { end: null, since: 0 };
function heldSave(doc, opts) {
  if (!doc.dirty || !(opts?.auto || opts?.user) || !docPath(doc) || sharedLive() || document.visibilityState === 'hidden' || history.settled()) return false;
  const end = history.ended();
  if (holding.end !== end) holding = { end, since: Date.now() };
  if (Date.now() - holding.since >= HOLD) return false;
  if (opts.user) doc._asked = true;   // (Ctrl+S: made at the end as one)
  doc._autosave = setTimeout(() => flushDoc(doc, opts), 200);
  return true;
}
// opts: auto, the autosave's; user, Ctrl+S; keep, the editor's version chosen over the disk's (a bench's save, #9296)
// again: how many times made again
export async function flushDoc(doc, opts, again = 0) {
  clearTimeout(doc._autosave);
  if (heldSave(doc, opts)) return false;
  if (doc._asked) { doc._asked = false; if (opts?.auto) opts = { user: true }; }
  // one save at a time per document: two at once could reach the server in the wrong order (its whole flush awaited, its
  // work after the save too: its save's promise, already resolved, awaited again and again starved the page, #6686)
  while (doc._flush) await doc._flush;
  // (made again, a shared drawing with an editor's change that is not allowed: once that change is put back, #3355)
  for (let check, end = Date.now() + 5000; again && Date.now() < end && (check = editChecked(docPath(doc)));) { await check; while (doc._flush) await doc._flush; }
  if (!doc.dirty || !doc.save) return true;
  // never write a document into another project (e.g. a retry after the project was switched)
  if (doc.project && S.project?.name !== doc.project) return false;
  if (doc._diskHeld) return false;   // (its file changed outside, told and not shown or asked yet: web/js/project-watch.js, #9301)
  const edits = doc._edits;
  let flushed, stale = false;
  doc._flush = new Promise((r) => { flushed = r; });
  try {
    doc._refusals = editRefusals(docPath(doc));
    doc._saving = history.unrecorded(() => doc.save(opts));
    // (a save refused, said already: nothing written, nothing after it, #6686: a bench changed meanwhile, its If-Match; still
    // to save: closing asks, a process does not start, #9296; not tried again by itself)
    if ((await doc._saving)?.refused) return false;
    if (doc._saveFailed) { doc._saveFailed = false; uiLog(`${doc.path || doc.title} saved.`, 'ok'); }
    // edited while it was being saved (the save marked it clean): those edits are saved next
    if (doc._edits !== edits) setDirty(doc, true);
    dispatchEvent(new CustomEvent('silinx:doc-saved', { detail: { doc } }));   // (I/O Pin Planning follows its file's editor, #5788)
    // a drawn source without an HDL file: its module follows (#177), and it gets its HDL file as soon
    // as it has no errors (#207)
    const vp = docPath(doc);
    if (isLabFile(vp) && S.project) import('./lab-view.js').then(m => m.labFileSaved(vp)).catch(() => {});   // (a guided lab checked as it is edited, #3179)
    if (vp && VIEW_RE.test(vp) && !designState.schOwners?.[vp] && S.project) {
      try {
        designState.viewTexts = { ...(designState.viewTexts || {}), [vp]: await api.readFile(S.project.name, vp) };
        await circuitsReady();   // (the text saved: a bench's first chip, #9987)
        compileProject();
        if (await adoptDrawnHdl()) { await reloadProject(false); markStale(); } else { await drawnHdlClashes(); renderHierarchy(); if (panes.leftPage === 'impl') renderProcesses(); }   // (its devices' rows there, #11521)
        followNames();   // (a device renamed or taken off: its open views follow at once, whichever side tab is shown, #11308)
      } catch { /* read later */ }
    }
  } catch (e) {
    // (its text had an editor's change that was not allowed, put back since or now: saved as it is then, #3355)
    if (e.uncheckedEdit && again < 3) stale = true;
    else {
      // keep the changes and retry; report once until it works again
      // (its file changed outside, #9301: told at the same time, the question which to keep coming)
      // (its first save, its module not loaded yet: the server not there, not a fault of the page's, #11445)
      if (api.notRunning && /dynamically imported module|module script failed/i.test(e.message)) e.message = api.notRunning;
      // (another reason: said too, #11445: the server not running, then started again)
      if (doc._saveFailed !== e.message && !doc._diskHeld) uiLog(`ERROR: cannot save ${doc.path || doc.title}: ${e.message}. Your changes are kept and saved as soon as it is possible again.`, 'err');
      doc._saveFailed = e.message;
      doc.dirty = true; doc.tab.classList.add('dirty');
      clearTimeout(doc._autosave);
      doc._autosave = setTimeout(() => flushDoc(doc, opts), 3000);
      return false;
    }
  } finally { doc._saving = null; doc._flush = null; flushed(); }
  return stale ? flushDoc(doc, opts, again + 1) : true;
}

export async function closeDoc(doc, { saved = null } = {}) {   // (`saved`: whether it was, when it was saved just now)
  if (!(saved ?? await flushDoc(doc)) && doc.dirty && !await confirmDlg('Close', `${doc.path || doc.title} could not be saved. Close it and lose the unsaved changes?`)) return false;
  doc._went?.typed();   // (its file renamed or deleted by an editor of the shared project: what is typed in it, put where the file is, #12001)
  clearTimeout(doc._autosave);
  doc.closed = true;
  doc.destroy?.();
  doc.el.remove(); doc.tab.remove();
  docsState.docs = docsState.docs.filter(d => d !== doc);
  nameTabs();
  const other = splitClosed(doc);   // (its side's next document in front, #1619, #1652)
  if (docsState.active === doc) { const last = other || docsState.docs[docsState.docs.length - 1]; if (last) activateDoc(last); else docsState.active = null; }
  saveViewState();
  return true;
}

export function closeDocByPath(path) { for (const d of [...docsState.docs]) if (d.path === path) { d.dirty = false; closeDoc(d); } }
