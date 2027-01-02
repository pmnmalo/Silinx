// The open project kept as it is on disk (#2843): what another process changes in its folder (the MCP server,
// `silinx mcp`, working in the same workspace) the local server tells (GET /api/projects/:p/events,
// server/project-watch.js), and the page reloads it: the Design pane's rows, the processes' marks, the Design
// Summary, and an open document with no changes of its own in the editor (I/O Pin Planning too, its constraints file's:
// fileOf, fileText, #5788). A document changed in the editor and on disk asks which to keep. The page's own writes are not told back to it. The browser edition tells
// the same of a project in a folder on the disk, looked at by the page itself (#9301, web/js/folder-watch.js); its own storage has no events.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { appLog as log, logError } from './console.js';   // (the application's lines, under every filter, #4729)
import { S, activateDoc, closeDoc, history, openFile, refreshSummary, setDirty, flushDoc } from './app.js';
import { currentProject, reloadProject } from './project.js';
import { restoreImplStatus, saveImplStatus } from './processes.js';
import { collab, editsDrawingHere, editsHere } from './collab-state.js';
import { editorOf, modelOf } from './collab-editor.js';
import { withView, drawingText, VIEW_RE } from '/core/drawing-kinds.js';
import { changedUnder, readSettled, textTag } from '/core/text-tag.js';
import { runState } from './state-run.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';
import { filesState } from './state-files.js';
import { procState } from './state-proc.js';

const REPORTS = 'build/reports.json', STATUS = 'build/silinx-status.json', SIMS = 'build/simulation.json';
// (a drawing's document: its path in its id, as app.js's docPath)
const docPath = d => d.path || (/^(file|sch|asm|tt|fsm|pn|circ|regs):/.test(String(d.id || '')) ? String(d.id).replace(/^[a-z]+:/, '') : null);
// (a document that shows a file it has no path of: I/O Pin Planning's constraints file, #5788)
const showsFile = (d, path) => docPath(d) === path || d.fileOf?.() === path;
const wait = ms => new Promise(r => setTimeout(r, ms));

let watching = null;   // { name, ctl }
let chain = Promise.resolve();

// the documents whose file a change told and not shown yet is of (#9301): not saved over it meanwhile (their autosave, a
// dialog open for another file), each by how many (d._diskHeld, read by app.js flushDoc)
const heldBy = ({ project, changes = [] }) => (S.project?.name === project ? docsState.docs.filter(d => changes.some(c => showsFile(d, c.path))) : []);
let held = [];   // the event's being applied
function letGo(d) {
  if (!held.includes(d)) return;
  held = held.filter(o => o !== d);
  d._diskHeld--;
  if (!d._diskHeld && d.dirty && !d.closed) setDirty(d, true, { user: false });   // (its autosave asked again)
}
function told(ev) {
  remember(ev);
  const docs = heldBy(ev);
  for (const d of docs) d._diskHeld = (d._diskHeld || 0) + 1;
  for (const n of [...found]) if (n.project === ev.project && (ev.changes || []).some(c => c.path === n.path)) n.drop();
  chain = chain.then(() => { held = docs; return applyChanges(ev); })
    .catch(e => log(`ERROR: cannot reload what changed on disk: ${e.message}`, 'err'))
    .then(() => { for (const d of [...held]) letGo(d); });
}

/** What a command, an Undo or a Redo of this page's wrote (`made`: 'by the command'…) in the files of documents edited while it ended: told
 *  as another program's change is, those documents kept as they are until the user chooses (#11863). */
export const commandWrote = (project, changes, made) => told({ project, changes, made });

/** A change of `path` a save found before it was told (#9328, web/js/docs-written.js): its documents held, and told
 *  here if the watch does not tell it within `after` ms (its stream broken), once either way: the watch knows who made it. */
const found = new Set();
export function noticed(project, path, kind, after = 1500) {
  const docs = heldBy({ project, changes: [{ path, kind }] });
  if (!docs.length || docs.some(d => d._diskHeld)) return;   // (told already)
  for (const d of docs) d._diskHeld = 1;
  const n = { project, path, drop: () => { clearTimeout(timer); found.delete(n); for (const d of docs) d._diskHeld--; } };
  const timer = setTimeout(() => told({ project, changes: [{ path, kind }] }), after);
  found.add(n);
}

/** Listens to the project's changes made outside the page (the local server's, a workspace folder's), until another is
 *  opened. opened: a project being opened, read from here on: a promise of its opening's end, the changes told meanwhile
 *  shown then (#10113); with none, the project was read before, and what changed since is looked for. Resolved once it
 *  listens (or cannot yet: looked for once it does), OPENING_WAIT ms at most. */
export async function watchProject(name, opened = null) {
  stopWatching();
  if (typeof api.events !== 'function') return;
  const ctl = new AbortController();
  watching = { name, ctl };
  // (nothing in an opening waits for `chain`, this module's own: no opening waits for itself)
  if (opened) chain = chain.then(() => opened);
  // (before: the opening still waits, its files not read yet; ended once, by the first of the listening and the wait's end)
  const opening = { before: !!opened };
  const ready = new Promise(r => { opening.go = () => { opening.before = false; r(); }; });
  const timer = setTimeout(opening.go, opened ? OPENING_WAIT : 0);
  listen(name, ctl.signal, opening);
  await ready;
  clearTimeout(timer);
}
const OPENING_WAIT = 100;   // (a big folder's first look, or a slow server's, holds no opening: looked back at instead)
export function stopWatching() { watching?.ctl.abort(); watching = null; recent.clear(); many = null; }

// (the stream broken, the server restarted: listened to again, a little later each time; before the project is read:
// nothing missed. Any other time, what changed before it listened is looked for, #10113)
async function listen(name, signal, opening) {
  let delay = 1000;
  const on = ev => {
    if (!ev.watching) { told(ev); return; }
    if (opening.before) opening.go();
    else chain = chain.then(() => (signal.aborted ? null : catchUp(name))).catch(e => log(`ERROR: cannot reload what changed on disk: ${e.message}`, 'err'));
  };
  while (!signal.aborted) {
    try { await api.events(name, on, signal); delay = 1000; } catch { /* again below */ }
    opening.go();
    if (signal.aborted) return;
    await wait(delay);
    delay = Math.min(delay * 2, 30_000);
  }
}

// the texts of the project's files as the page has them: its sources, its drawings, its open documents'
function textsHere() {
  const out = new Map([...designState.sources.filter(s => !s.view).map(s => [s.path, s.text]), ...Object.entries(designState.viewTexts), ...Object.entries(designState.symbolFiles)]);
  for (const d of docsState.docs) { const p = docPath(d), had = d.editor ? d.editor.cleanText() : d.had; if (p && typeof had === 'string') out.set(p, had); }
  return out;
}
/** What another program changed in the open project while the page did not listen (#10113): the project read again, and
 *  what is not as the page had it, nor as this page wrote it, shown as a change told. */
async function catchUp(name) {
  await currentProject();
  if (S.project?.name !== name) return;
  const tree = new Set(filesState.diskTree), had = textsHere();
  await reloadProject();
  if (S.project?.name !== name) return;
  const now = new Set(filesState.diskTree), read = new Map([...designState.sources.filter(s => !s.view).map(s => [s.path, s.text]), ...Object.entries(designState.viewTexts), ...Object.entries(designState.symbolFiles)]);
  const changes = [...[...now].filter(p => !tree.has(p)).map(path => ({ path, kind: 'created' })), ...[...tree].filter(p => !now.has(p)).map(path => ({ path, kind: 'deleted' }))];
  for (const [path, text] of had) {
    if (!now.has(path) || !tree.has(path)) continue;
    const disk = read.get(path) ?? await api.readFile(name, path).catch(() => text);
    const other = () => changedUnder(disk, { had: text, text, own: api.ownTag?.(name, path, text) ?? null });
    if (!other()) continue;
    await api.ownSent?.();   // (this page's own write, its answer not come yet: known by it, #10226)
    if (other()) changes.push({ path, kind: 'changed' });
  }
  if (changes.length) await applyChanges({ project: name, changes });
}

// a document whose file was told changed while it was being opened (its file read, its editor not made yet: no document to
// reload then, #10113): read again once it is open
// (RECENT files at most; past them, `many`: any document opened is looked at once)
const recent = new Map(), RECENT = 500;   // path -> who told it: { project, by, tab, own, command }
let many = null;
function remember({ changes = [], ...who }) {
  for (const c of changes) recent.set(c.path, who);
  if (recent.size > RECENT) { recent.clear(); many = who; }
}
addEventListener('silinx:doc-opened', ({ detail: d }) => {
  const path = [...recent.keys()].find(p => showsFile(d, p)) ?? (many ? docPath(d) : null), ev = recent.get(path) ?? many;
  if (!path || !ev || S.project?.name !== ev.project) return;
  recent.delete(path);
  chain = chain.then(async () => {
    if (d.closed || S.project?.name !== ev.project) return;
    let there = true, text = null;
    try { text = await api.readFile(ev.project, path); } catch (e) { there = !missing(e); }
    const had = d.editor ? d.editor.cleanText() : d.had;
    if (typeof had === 'string' && text !== null && !changedUnder(text, { had, text: had })) return;   // (opened with it)
    await reloadDoc(d, { path, kind: there ? 'changed' : 'deleted' }, ev.by, whereOf(ev));
  }).catch(e => log(`ERROR: cannot reload what changed on disk: ${e.message}`, 'err'));
});
const missing = e => e.status === 404 || /^file '.*' not found$/.test(e.message);

// the page's own Git commands, as their changes are said (#9544)
const COMMANDS = { pull: 'by Pull from GitHub', switch: 'by Switch Branch', merge: 'by Merge Branch' };

const whereOf = ({ by = null, tab = false, own = false, command = null, made = null }) => (made ? made : own ? 'by the restore' : COMMANDS[command] && !by ? COMMANDS[command] : tab && !by ? 'in another tab' : null);

/** The changes another process made in the open project, shown: { project, changes: [{ path, kind }] } (by: the
 *  owner of a project followed, #3181, whose changes they are; tab: another page's of this server, #3972; command: this
 *  page's Git command that made them, 'pull', 'switch' or 'merge', #9544; own: the page's own restore's, #9255: the
 *  documents read again, nothing said, its line having said it). */
export async function applyChanges({ project, changes = [], by = null, tab = false, own = false, command = null, made = null }) {
  const where = whereOf({ by, tab, own, command, made }), left = () => S.project?.name !== project;   // (another project opened meanwhile: its documents not touched, #9391)
  if (!S.project || S.project.name !== project || !changes.length) return;
  if (!by) dispatchEvent(new CustomEvent('silinx:disk-changes', { detail: { project, changes } }));   // (a project shared: read again, #3181)
  let files = changes.filter(c => !c.path.startsWith('build/'));
  // (a file deleted and written again, as some editors save, #5872: back a moment later, a change, its editor kept)
  if (!by && !own && files.some(c => c.kind === 'deleted')) {
    await new Promise(r => setTimeout(r, 300));
    files = await Promise.all(files.map(async c => (c.kind === 'deleted' && await api.readFile(project, c.path).then(() => true, () => false) ? { ...c, kind: 'changed' } : c)));
  }
  // (a project followed: a text file whose open editor shows it live already, #3182, not reloaded nor said again)
  if (by) files = (await Promise.all(files.map(async c => (c.kind === 'changed' && await shownLive(c.path) ? null : c)))).filter(Boolean);
  if (left()) return;
  const run = changes.some(c => c.path === REPORTS);
  if (files.length) {
    if (!own) log(`${by ? `Changed by ${by}` : where ? `Changed ${where}` : 'Changed outside Silinx'}: ${files.map(c => `${c.path}${c.kind === 'changed' ? '' : ` (${c.kind})`}`).join(', ')}.`, 'info');
    for (const c of files) for (const d of left() ? [] : docsState.docs.filter(o => showsFile(o, c.path))) { try { await reloadDoc(d, c, by, where, own); } finally { d._asking = false; } letGo(d); }   // (shown: its own edits from here on saved, not held while the project is read again)
    // (while a command runs, or is taken back: the project as it is, never an opening, which would write its bench, #11854)
    await reloadProject(true, { asIs: !history.settled() });
    // (a drawing, its symbol or an HDL file changed on disk: the drawings' HDL files and symbols checked once the folder
    // is quiet, the drawing winning, #5872; after the open editors were reloaded or the user chose theirs)
    if (!by && files.some(c => c.kind !== 'deleted' && (VIEW_RE.test(c.path) || /\.sym\.json$|\.(vhdl?|s?v)$/i.test(c.path)))) (await import('./drawing-check.js')).checkWhenQuiet();
  }
  if (files.length || changes.some(c => c.path === SIMS)) import('./sim-status.js').then(m => m.loadSimStatus()).catch(() => {});   // (a simulation run by the MCP server, a source changed: the test benches' marks, #11307)
  if (by || left()) return;   // (a project followed: its runs are its owner's, not shared)
  if (procState.busy || runState.currentJob) return;   // (a run of the page's own: its marks are its own)
  if (files.length || run || changes.some(c => c.path === STATUS)) {
    // a run made outside the page: its marks from its summary, kept for the next opening
    await restoreImplStatus({ fromReports: run });
    if (left()) return;
    if (run) { log('A run made outside Silinx: the processes\' marks and the Design Summary updated.', 'info'); await saveImplStatus(); }
  }
  if (run) refreshSummary();
}

/** A version restored by this page (`r`: api.restoreVersion's answer): the files it touched read again by the open
 *  documents and the Design pane, as the page's own (#9255): only its own line says it. */
export const showRestored = (project, r) => applyChanges({ project, changes: r.changes, own: true });

// whether an open text editor of `path` shows its file's text already (a drawing an editor's link edits: bound live to
// its structure, #3183)
async function shownLive(path) {
  if (docsState.docs.some(o => o.fileOf?.() === path)) return false;   // (I/O Pin Planning's file: its views follow it, #5788)
  if (editsDrawingHere(path) && docsState.docs.some(o => docPath(o) === path && editorOf(o))) return true;
  const d = docsState.docs.find(o => docPath(o) === path && o.editor);
  if (!d) return false;
  try { return d.editor.getValue() === await api.readFile(S.project.name, path); } catch { return false; }
}

// the editor's version written over the disk's, as the user chose: over the text they were asked about (null: deleted) only,
// a newer one asked about in its turn (#9497) (held still for the same change told again: written then)
async function keepEditors(d) {
  await flushDoc(d, { keep: { over: d._keptOver } });
  if (!d.dirty) delete d._keptOver;
}

// why `text` is no JSON, a drawing's file read while another program writes it (null: it is)
function notJson(path, text) {
  if (!/\.json$/i.test(path)) return null;
  try { JSON.parse(text); return null; } catch (e) { return e.message; }
}
// the file `path` of the document `d`, read again for a second while a drawing's is half written (#10113)
async function readWhole(d, path) {
  const name = S.project.name;
  for (let k = 0; ; k++) {
    const text = await api.readFile(name, path);
    if (d.editor || k >= 4 || !notJson(path, text)) return text;
    await wait(250);
  }
}

// the same, never the text from before a save of this page's own that ended meanwhile, which would take back what it wrote (#11392)
const readNow = (d, path) => {
  const name = S.project.name;
  return readSettled({ read: () => readWhole(d, path), own: () => api.ownTag?.(name, path) ?? null, sent: () => api.ownSent?.(name, path) });
};

// an open document whose file changed on disk: reloaded, or the user asked when it has changes of its own
async function reloadDoc(d, { path, kind }, by = null, where = null, own = false) {
  const gone = kind === 'deleted';
  const ed = d.editor || d.fileText;   // (a text editor's, or I/O Pin Planning's model of its file, #5788)
  let text = null;
  // (its project left meanwhile, #9391; its file renamed or deleted by an editor: another program's change of it goes where the file is now,
  // core/collab-late.js, never into this editor, where it would be taken for the owner's own, #12001)
  const left = () => d.closed || (d.project && S.project?.name !== d.project) || (!gone && !!d._went);
  if (left()) return;
  // (#12001: the owner's document of a file an editor renamed or deleted: what is typed or drawn in it and not in the shared one is put
  // where the file is now, or in a .late one, and said, core/collab-late.js; nothing left to ask)
  if (gone && !by) collab.removed?.(path);   // (an editor's rename or deletion of it, told by the disk's watch first: a tab opened as it was made)
  if (gone && d._went) { d._went.typed(); d.dirty = false; }
  // (a project shared live, #9516: a line of an editor's that comes while the file is read is in this editor, and may be
  // on the disk already: `before` is this editor's text without it; saved meanwhile, the file read again)
  const before = ed?.getValue();
  if (!gone) {
    try {
      let seen;
      do { seen = ed?.getValue(); text = await readNow(d, path); } while (ed && !d.dirty && collab.role && ed.getValue() !== seen && !left());
    } catch { return; }
  }
  // (a text an editor of the project edits: bound to the shared one, or bound in a moment, what was typed in it kept, which brings the
  // others' changes itself; the text read here may be older, and would take what was typed since off, for everyone: #11983)
  if (by && ed && !gone && (d.liveBound || (editsHere(path) && d.editor && !d.editor.readOnly?.() && !d.editor.isClean()))) return;
  // its own save on its way (two tabs saving at once, #4859: the server told this one the other's write first): waited
  // for, and the disk read again; its write the later one, nothing left to reload or ask
  if (d._saving && !gone && !(ed && ed.getValue() === text)) {
    await d._saving.catch(() => {});
    try { text = await readNow(d, path); } catch { return; }
  }
  if (left()) return;
  if (ed && !gone && ed.getValue() === text) { if (d.dirty) { ed.markClean(); setDirty(d, false); } return; }
  // (a drawing whose file on disk is the text it last read or wrote: a change told late, its own or one it opened with;
  // not opened again from it, its edits since kept, #6707)
  if (!ed && !gone && (d.had === text || (d.diskTag && d.diskTag() === textTag(text)))) return;
  // (a drawing the owner shares live: what is on the disk comes into its editor with the shared one, never opened again from it, which
  // would take off what was drawn a moment ago, not told as a change yet, #11985)
  if (!ed && !gone && !by && !d.dirty && !d._saving && d.liveBound && !d.diskTag && collab.role === 'owner' && !notJson(path, text)) {
    await collab.settled?.();
    // (what the shared one still has not of it: a change of an editor's being written puts that off, and the next save would take it off)
    text = await collab.pulled?.(path) ?? text;
    if (left()) return;
    if (!d.dirty) { d.had = text; if (!own) log(`${path} reloaded: changed ${where || 'outside Silinx'}.`, 'info'); return; }
  }
  const mine = d.dirty;
  if (d.dirty || (d._saving && !(gone && d._went))) {
    // (the version on the disk the user kept the editor's over already, told again by the watch: not asked twice, #9328)
    if (d._keptOver === text) { letGo(d); await keepEditors(d); return; }
    // (not saved over the disk's while the user chooses)
    clearTimeout(d._autosave);
    // (given back once the last question about it is answered: an editor's deletion may be asked while this one is still on the screen;
    // held by an editor's rename of it that waits too: by whichever ends last, #12285)
    const mute = d._mute ??= { save: d._went?.save ?? d.save, n: 0 };
    mute.n++;
    d.save = null;
    let keep, asked = ed?.getValue();
    try {
      // (a project shared live, #9516: the editors' changes received are written first, with what the other program wrote:
      // what is left to choose, if anything, is asked; those that come from here on, after the answer: collab-share.js's held)
      if (collab.role === 'owner' && ed && !gone && !by) {
        await collab.settled?.();
        d._asking = true;
        text = await readNow(d, path).catch(() => text);
        if (left()) return;
        if (ed.getValue() === text) { ed.markClean(); setDirty(d, false); return; }
        asked = before;
      }
      keep = await askKeep(path, gone, where);
      // (those that came meanwhile looked at before the answer is carried out: held, never merged with what was not chosen)
      // (an editor's own rename or deletion asked about: this runs in the owner's line of changes, which would wait for itself, #12295)
      if (d._asking && !by) await collab.settled?.();
      // (the disk's as it is at the answer, not as it was read for the question: a line written there meanwhile is in it,
      // #11393; deleted meanwhile: told next)
      if (!keep && !gone && !left()) text = await readNow(d, path).catch(() => text);
    } finally { if (!--mute.n) { if (d._went) d._went.save = mute.save; else d.save = mute.save; delete d._mute; } }
    if (left()) return;
    if (keep) { log(`${path}: the editor's version kept${gone ? ', written again' : ', written over the disk\'s'}.`, 'warn'); d._keptOver = text;
      // (taken back to what it was while it was asked: kept all the same, over the disk's)
      if (ed && !d.dirty && ed.getValue() !== text) setDirty(d, true, { user: false });
      letGo(d); await keepEditors(d); return; }
    d.dirty = false;
    if (d._asking) collab.took?.(path, text);
    // (a drawing shared live: the version loaded is everyone's, never the one not chosen given back to its editor, #11986)
    else if (!by && !ed && !gone && !notJson(path, text)) collab.took?.(path, text);
    // (a project shared live, #9491: what its editors wrote while the user chose is in this editor too, and written on the
    // disk: put into the version loaded, and saved with it)
    if (ed && !gone && ed.getValue() !== asked) {
      const { mergeText } = await import('/core/text-merge.js');
      if (left()) return;
      const merged = mergeText(asked, ed.getValue(), text).text;
      if (merged === null) log(`WARNING: ${path}: what the editors of the shared project wrote meanwhile, in the same places, is not in the version loaded from the disk.`, 'warn');
      ed.setValue(merged ?? text);
      ed.markClean(text);   // (the disk's: the save after this is over it, no other program's change, #9516)
      setDirty(d, true, { user: false });
      if (!own) log(`${path} reloaded: changed ${where || 'outside Silinx'}.`, 'info');
      return;
    }
  }
  if (gone) { if (!own) log(by ? `${path} was deleted by ${by}: closed.` : `${path} was deleted ${where || 'outside Silinx'}: closed.`, 'warn'); await closeDoc(d); return; }
  if (ed) {
    ed.setValue(text);
    ed.markClean();
    setDirty(d, false);
    d.liveCheck?.();
  } else if (!(api.following && inPlace(d, text))) {
    // (still not whole: its document kept, never closed on a file that cannot be opened, #10113)
    const bad = notJson(path, text);
    if (bad) { logError(`cannot open ${path}: ${bad}`); if (mine) setDirty(d, true, { user: false }); return; }
    // a drawing: opened again from its file, where it was among the documents (a followed one: in place, #4193)
    const front = docsState.active === d ? null : docsState.active;
    d.stepsOver = true;   // (its own Undo's steps not kept: another program's text, #11787)
    await closeDoc(d);
    if (S.project?.name === d.project) await openFile(path);
    if (front && docsState.docs.includes(front)) activateDoc(front);
  }
  if (!own) log(by ? `${path} reloaded: changed by ${by}.` : `${path} reloaded: changed ${where || 'outside Silinx'}.`, 'info');
}

// a followed project's drawing changed by its owner (#4193): its model put in place, its view kept (a truth table's
// SOP / POS, its map and Quine-McCluskey's shown; the zoom, the selection), not made again from its file
function inPlace(d, text) {
  const ed = editorOf(d);
  if (!ed?.applyModel) return false;
  // (its own wires' style kept: the owner's choice does not change a follower's view, #4239)
  try { ed.applyModel(withView(d.path, JSON.parse(text), modelOf(ed))); return true; } catch { return false; }
}

/** Changed in the editor and on disk (deleted there): true, keep the editor's (closed: kept too, the user's work). */
async function askKeep(path, gone, where = null) {
  const v = await dialog({
    title: 'File Changed on Disk',
    className: 'disk-change-dlg',
    body: h('div', {},
      h('p', {}, h('code', { 'data-no-i18n': '' }, path)),
      h('p', {}, `This file was ${gone ? 'deleted' : 'changed'} ${where || 'outside Silinx'}, and it has changes in the editor not saved yet.`),
      h('p', {}, 'Which version do you keep?')),
    buttons: [
      { label: 'Keep the Editor\'s', value: 'editor', primary: true },
      { label: gone ? 'Close It' : 'Load from Disk', value: 'disk' },
    ],
  });
  return v !== 'disk';
}
