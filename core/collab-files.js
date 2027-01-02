// What an editor of a shared project does to its files and its description (#4418), beyond the text of its files
// (#3182) and its drawings (#3183): a file created (New Source…, Add Source…), deleted (Delete File…), renamed
// (Rename…), and the project's description changed (its sources added and removed, its top, its settings). On the
// editor's side (the page's follower backend, the MCP's follow_project), each one into the shared document
// (core/collab-doc.js); on the owner's (the page's, share_project's), each one the document received written to the
// disk through the import gate, the project untrusted first (#3355), as Merge Contribution takes another's copy:
//   createFile(doc, path, text), deleteFile(doc, path), renameFile(doc, from, to), setDescription(doc, json)
//   sourceChange(doc, { action, path, to, text })    the MCP's: add / remove / delete / rename, file and description
//   editorDescription(owner, text) -> json | null      an editor's silinx.json, its id, name, origin and trust the owner's
//   applyEdits(doc, { changes, project }, store, opts) -> { written, removed, project, undone, refused }
// What the owner never takes: a new file over one of its folder's that is not shared (too large, unreadable), a change of
// such a file (core/collab-shared.js: a text's and a drawing's one rule), a change of
// a file an editor does not change as text (a drawing's generated HDL, a drawing edited live), what the gate refuses.
import { sharedPath, editablePath, docFile, putFile, dropFile, putProject, gateEdit, isShared, noteShared, noteDisk, diskText, descriptionText, editKey, FILE_MAX } from './collab-doc.js';
import { liveDrawing, VIEW_RE, drawingText } from './drawing-kinds.js';
import { addToProject, removeFromProject } from './project-entries.js';
import { drawingModel, putDrawing } from './collab-model.js';
import { textTag } from './text-tag.js';
import { BENCH_PATH } from './bench-doc.js';
import { benchFollows, benchWithout } from './bench-paths.js';
import { foldName } from './fold-name.js';
import { overDisk, withDisk } from './collab-disk.js';
import { whyNotWritten } from './collab-shared.js';

const fail = m => new Error(m);

/** A new file of the project, at an editor's (an error for a path a shared project may not hold, one it has, or a text
 *  too large). */
export function createFile(doc, path, text) {
  if (!sharedPath(path)) throw fail(`${path}: not a path of the project's files`);
  if (docFile(doc, path) !== null) throw fail(`${path}: a file of the project already`);
  if (typeof text !== 'string' || text.length > FILE_MAX) throw fail(`${path}: too large to share (${FILE_MAX >> 20} MB at most)`);
  putFile(doc, path, text);
}
/** A file of the project deleted, at an editor's. */
export function deleteFile(doc, path) {
  if (docFile(doc, path) === null) throw fail(`${path}: not a file of the project`);
  dropFile(doc, path);
}
/** A file renamed, at an editor's: the new one created with its text, the old one deleted, in one change. */
export function renameFile(doc, from, to) {
  const text = docFile(doc, from);
  if (text === null) throw fail(`${from}: not a file of the project`);
  if (!sharedPath(to)) throw fail(`${to}: not a path of the project's files`);
  if (docFile(doc, to) !== null) throw fail(`${to}: a file of the project already`);
  doc.transact(() => { putFile(doc, to, text); dropFile(doc, from); });
}
/** The project's description changed, at an editor's (its fileTree left out). */
// (#5064: and under a key of this participant's own, which only it sets: the owner's description published again at the
// same time wins the shared value, whose concurrent writes keep one, and would hide this change; the owner applies the
// editor's own, watchDoc's `description`)
// (#5103: none when it is the document's already, nothing of it changed here: Rename saves the description it read, whose
// files the owner renames on its side; proposed, it would put the old name back over the owner's rename)
// (#11495: the document's as this participant has it, its own not answered yet first: a source taken off and added again at once
// is a change, though the shared value may still have the owner's list from before)
export const setDescription = (doc, json) => {
  const { fileTree, ...pj } = json || {};   // eslint-disable-line no-unused-vars
  const text = JSON.stringify(pj);
  if (descriptionText(doc) === text) return;
  doc.transact(() => { putProject(doc, json); doc.getMap('project').set(editKey(doc), text); });
};

// the project's description as this participant has it (null: none, or not one)
function docDescription(doc) {
  try { const j = JSON.parse(descriptionText(doc) ?? 'null'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; }
}


/** The MCP's change of a source, at an editor's (follow_project's source): add (a new file with `text`, or a file of the
 *  room's, put in the project as Add to Project does), remove (out of the project, the file kept), delete (out of the
 *  project and of its folder), rename (the file, and the project's entries of it, to `to`). Returns its words. */
export function sourceChange(doc, { action, path, to, text }) {
  const pj = docDescription(doc);
  if (!pj) throw fail('the shared project has not arrived yet');
  const files = Array.isArray(pj.files) ? pj.files : [];
  if (action === 'add') {
    if (text === undefined && docFile(doc, path) === null) throw fail(`${path}: not a file of the project (text: a new file's)`);
    const next = addToProject({ ...pj, files: [...files] }, path);   // (core/project-entries.js, as the interface's, #4733)
    // (one change: the file and the description together)
    doc.transact(() => { if (text !== undefined) createFile(doc, path, String(text)); setDescription(doc, next); });
    const e = next.files.find(f => f.path === path);
    return `${path} added to the project${e ? ` (${e.lang}, ${e.role})` : ''}.`;
  }
  if (action === 'remove' || action === 'delete') {
    if (docFile(doc, path) === null) throw fail(`${path}: not a file of the project`);
    const next = removeFromProject({ ...pj, files: files.filter(f => f) }, [path]);   // (core/project-entries.js, #4733)
    if (action === 'delete') next.excluded = (pj.excluded || []).filter(f => f !== path);
    doc.transact(() => { setDescription(doc, next); if (action === 'delete') dropFile(doc, path); });
    return action === 'remove' ? `Removed ${path} from the project (the file is kept in the project folder).` : `${path} deleted.`;
  }
  if (action === 'rename') {
    if (typeof to !== 'string' || !to) throw fail('to: the file\'s new path');
    const next = { ...pj, files: files.map(f => (f?.path === path ? { ...f, path: to } : f)) };
    if (pj.constraints === path) next.constraints = to;
    if (Array.isArray(pj.excluded)) next.excluded = pj.excluded.map(f => (f === path ? to : f));
    doc.transact(() => { renameFile(doc, path, to); setDescription(doc, next); });
    return `${path} renamed ${to}.`;
  }
  throw fail('action: add, remove, delete or rename');
}

/** The fields of a project's description that stay the owner's whatever an editor writes (as Merge Contribution's,
 *  core/project-merge.js): its id, name, origin and trust, its layout's version. */
export const OWNER_FIELDS = Object.freeze(['id', 'name', 'origin', 'trusted', 'madeBy', 'version']);

/** An editor's silinx.json (its text, the document's) as the owner takes it: its fields, but OWNER_FIELDS the owner's
 *  (`owner`: its description now), its paths (sources, constraints, excluded) only the project's files' (null: not a
 *  project's description). */
export function editorDescription(owner, text) {
  let pj;
  try { pj = JSON.parse(text); } catch { return null; }
  if (!pj || typeof pj !== 'object' || Array.isArray(pj)) return null;
  const { fileTree, ...out } = pj;   // eslint-disable-line no-unused-vars
  for (const k of OWNER_FIELDS) { delete out[k]; if (owner && Object.hasOwn(owner, k)) out[k] = owner[k]; }
  if (out.files !== undefined) out.files = Array.isArray(out.files) ? out.files.filter(f => f && typeof f === 'object' && sharedPath(f.path)) : [];
  if (out.constraints && !sharedPath(out.constraints)) out.constraints = '';
  if (out.excluded !== undefined) out.excluded = Array.isArray(out.excluded) ? out.excluded.filter(sharedPath) : [];
  return out;
}
const fieldsOf = pj => { const { fileTree, ...rest } = pj || {}; return JSON.stringify(rest); };   // eslint-disable-line no-unused-vars

/** Whether an editor changes `path`'s text at the owner's (a change of an existing file): a text file an editor
 *  changes that no drawing generates (`generated`), or a drawing of no structure yet (one just created, as text). */
export const textEditable = (doc, path, generated = new Set()) => (editablePath(path) && !generated.has(path)) || (liveDrawing(path) && !drawingModel(doc, path));

/** The HDL files the project's drawings generate (never an editor's to change: the drawing's). */
export function generatedFiles(doc) {
  const out = new Set();
  for (const [path, yt] of doc.getMap('files')) {
    if (!/\.json$/i.test(path)) continue;
    try { const g = JSON.parse(yt.toString())?.generatedFile; if (typeof g === 'string') out.add(g); } catch { /* not a drawing */ }
  }
  return out;
}

// the bench on the owner's disk and in the document as `change(text)` makes it (null: as it is), after an editor's change of the files
// it names (#11753): `disk` its text there once changed
async function benchChanged(doc, store, change, disk) {
  const live = drawingModel(doc, BENCH_PATH), now = live && change(JSON.stringify(live.model));
  if (now) putDrawing(doc, BENCH_PATH, JSON.parse(now), { base: live.model });
  if (live) await store.drawing(BENCH_PATH); else await store.write(BENCH_PATH, disk);
}

// an editor's rename made on the owner's disk as the owner's own Rename (#9377): the file moved (its encoding kept, a
// generated HDL's text its drawing's), what an editor changed in it before written, the drawings linked to it linked to
// its new path (a drawing's structure, then its file from it)
async function renameOnDisk(doc, [from, to], tree, store, gated) {
  const linked = [];   // (the drawings of the disk whose HDL it is; a drawing is no other's HDL)
  for (const path of /\.json$/i.test(from) ? [] : tree) {
    if (!VIEW_RE.test(path)) continue;
    let d = null;
    try { d = JSON.parse(await store.text(path)); } catch { continue; }
    if (d?.generatedFile === from) linked.push([path, d]);
  }
  // (the bench, its devices' files following, #11753, #11754: `tree` has the project's other files)
  const follow = text => benchFollows(text, [from, ...tree], { from, to }), bench = tree.includes(BENCH_PATH) ? follow(await store.text(BENCH_PATH)) : null;
  // (the editor's text before the move: the new path never holds another)
  if (!linked.length) {
    // (#9516: what another program wrote in it meanwhile kept too)
    const now = await store.text(from), text = withDisk(doc, from, gated, now);
    if (text === null) throw fail(`another program changed the same lines of ${from}`);
    if (text !== gated) { gated = gateEdit(to, text); putFile(doc, to, gated); }
    if (now !== gated) await store.write(from, gated, { ifMatch: textTag(now) });
  }
  await store.rename(from, to);
  noteShared(doc, to);   // (before the drawings linked to it are written: core/collab-shared.js)
  for (const [path, d] of linked) {
    const live = liveDrawing(path) ? drawingModel(doc, path) : null;
    if (live) { putDrawing(doc, path, { ...live.model, generatedFile: to }, { base: live.model }); await store.drawing(path); }
    else await store.write(path, drawingText(path, { ...d, generatedFile: to }));
  }
  if (bench) await benchChanged(doc, store, follow, bench);
  return gated;
}

/** An editor's changes the owner received (core/collab-doc.js watchDoc's: { changes, project, description }), written to its disk:
 *  store { read() -> { json (its description), fileTree (its folder's files) }, write(path, text), remove(path),
 *  saveJson(json), untrust() (the project untrusted, said, once); where it has them, an editor's rename made as one,
 *  #9377: rename(from, to), text(path), drawing(path) (a drawing's file written from its structure), alone(fn) (no
 *  drawing written meanwhile) }; opts { wrote(path, text) (a file's text on the disk now, #9376), generated (its drawings' HDL files: never an
 *  editor's text to change), warn(text) }. A new or changed file through the import gate, the project untrusted before
 *  it is written; a file deleted (the caller's remove: into the .trash where there is one); the description as
 *  editorDescription takes it. Returns { written, removed, project (written), undone (paths: what was not taken, the
 *  caller publishes the project again from the disk), gone (when there are: paths changed that the disk no longer has: published again
 *  too, core/collab-late.js putting the change where the file is now), apart (when there are: the files made of the changes in
 *  the same lines as another program's, core/collab-disk.js), held (when there are: left to the owner's choice), refused (the gate refused one) }. */
export async function applyEdits(doc, { changes = [], renames = [], project = false, description = null }, store, { generated = new Set(), warn = () => {}, wrote = () => {} } = {}) {
  const out = { written: [], removed: [], project: false, undone: [], refused: false };
  let disk = await store.read();
  const onDisk = new Set(disk.fileTree || []);
  const deleted = new Set(changes.filter(x => x.kind === 'deleted').map(x => x.path)), kept = new Set();
  // (a rename first, as one: a file of the disk, to a path it does not have, in no other spelling, #6240; only a file the
  // owner shares is renamed)
  if (store.rename) for (const [from, to] of renames) {
    const text = docFile(doc, to);
    if (onDisk.has(from) && !isShared(doc, from)) { out.undone.push(from, to); changes = changes.filter(c => c.path !== from && c.path !== to); continue; }
    if (typeof text !== 'string' || !onDisk.has(from) || [...onDisk].some(f => foldName(f) === foldName(to))) continue;
    try {
      const why = whyNotWritten(doc, from, text, { files: onDisk, was: diskText(doc, from) });
      if (why) throw fail(why);
      let gated = gateEdit(to, text);
      await store.untrust();
      gated = await store.alone(() => renameOnDisk(doc, [from, to], [...onDisk].filter(f => f !== from), store, gated));
      noteDisk(doc, to, gated);
      dropFile(doc, from);   // (no longer shared)
      wrote(to, gated);
      out.written.push(to);
      out.removed.push(from);
    } catch (e) { if (e.offline) throw e; warn(`${to}: an editor's change not written: ${e.reason || e.message}`); out.refused = true; }
    changes = changes.filter(c => c.path !== from && c.path !== to);
  }
  // (a new file and a changed one first, the deleted ones after: a rename the gate refuses keeps its old file)
  const toWrite = changes.filter(x => x.kind !== 'deleted');
  for (const c of toWrite) {
    const text = docFile(doc, c.path);
    if (typeof text !== 'string') continue;   // (deleted since: its own change)
    // (#6240: a new file another spelling of one on the disk, src/COUNTER.vhd of src/counter.vhd, is that file to a
    // case-insensitive file system and to the owner's writes: a change of it, refused where that one's would be or when
    // it is not shared; a case-only rename keeps it, its deletion not made)
    const same = c.kind === 'created' && !onDisk.has(c.path) ? [...onDisk].find(f => foldName(f) === foldName(c.path)) : undefined;
    const path = same ?? c.path;
    const ok = c.kind === 'created'
      ? !onDisk.has(c.path) && (!same || (textEditable(doc, same, generated) && isShared(doc, same)))
      : onDisk.has(c.path) && isShared(doc, c.path) && textEditable(doc, c.path, generated);
    // (not taken, a drawing's: its own file stays, never deleted for its new spelling, #12092)
    if (!ok) { if (same) kept.add(same); (c.kind === 'changed' && !onDisk.has(c.path) && textEditable(doc, c.path, generated) ? (out.gone ||= []) : out.undone).push(c.path); continue; }
    // (a drawing whose HDL would be made over a file that is not shared)
    const why = whyNotWritten(doc, path, text, { files: onDisk, was: diskText(doc, path) });
    if (why) { warn(`${c.path}: an editor's change not written: ${why}`); out.refused = true; continue; }
    // (#9516: a file of the disk that another program changed, Git's pull, and the document has not yet: never written over)
    if (c.kind === 'changed' && store.text) {
      try {
        const r = await overDisk(doc, path, store, { warn, has: p => onDisk.has(p) || docFile(doc, p) !== null });
        if (r.gone) (out.gone ||= []).push(path);
        else if (r.held) (out.held ||= []).push(path);
        else if (r.apart) { (out.apart ||= []).push(r.apart); toWrite.push({ path: r.apart, kind: 'created' }); wrote(path, r.text); }
        else { out.written.push(path); noteShared(doc, path); wrote(path, r.text); }
      } catch (e) { if (e.offline) throw e; warn(`${path}: an editor's change not written: ${e.reason || e.message}`); out.refused = true; }
      continue;
    }
    let gated;
    try { gated = gateEdit(path, text); } catch (e) { warn(`${c.path}: an editor's change not written: ${e.reason || e.message}`); out.refused = true; continue; }
    try {
      await store.untrust();
      await store.write(path, gated);
      out.written.push(path);
      noteShared(doc, path);
      noteDisk(doc, path, gated);
      wrote(path, gated);
      if (same) kept.add(same);
    } catch (e) { if (e.offline) throw e; warn(`${c.path}: an editor's change not written: ${e.message}`); out.refused = true; }
  }
  // (a write refused: the deletions of the same change undone, a rename's old file kept)
  const gone = [];
  for (const c of changes.filter(x => x.kind === 'deleted')) {
    if (!onDisk.has(c.path) || docFile(doc, c.path) !== null || kept.has(c.path)) continue;
    // (only a file the owner shares is deleted by an editor: another of the folder stays, and the owner is told)
    if (!isShared(doc, c.path)) { warn(`${c.path}: an editor's deletion undone: the file is not shared`); continue; }
    if (out.refused) { out.undone.push(c.path); continue; }
    try { await store.remove(c.path); dropFile(doc, c.path); out.removed.push(c.path); gone.push(c.path); } catch (e) { if (e.offline) throw e; warn(`${c.path}: an editor's deletion not made: ${e.message}`); out.refused = true; }
  }
  // (a device whose program set as its top is among them: none set, as the owner's own deletion, #11753)
  if (gone.length && store.text && onDisk.has(BENCH_PATH) && !gone.includes(BENCH_PATH)) {
    const change = text => benchWithout(text, [...onDisk], gone)?.text ?? null;
    try {
      const bench = change(await store.text(BENCH_PATH));
      if (bench) { await (store.alone ?? (fn => fn()))(() => benchChanged(doc, store, change, bench)); if (!out.written.includes(BENCH_PATH)) out.written.push(BENCH_PATH); }
    } catch (e) { warn(`${BENCH_PATH}: a program deleted by an editor is still set as its device's top: ${e.message}`); out.refused = true; }
  }
  if (project) {
    const next = editorDescription(disk.json, typeof description === 'string' ? description : doc.getMap('project').get('json') ?? '');
    if (!next) out.undone.push('silinx.json');
    else if (fieldsOf(next) !== fieldsOf(disk.json)) {
      try {
        await store.untrust();
        disk = await store.read();   // (its trust as untrust() left it)
        const json = { ...next };
        for (const k of OWNER_FIELDS) { delete json[k]; if (Object.hasOwn(disk.json, k)) json[k] = disk.json[k]; }
        await store.saveJson(json);
        out.project = true;
      } catch (e) { if (e.offline) throw e; warn(`silinx.json: an editor's change not written: ${e.message}`); out.refused = true; }
    }
  }
  return out;
}

const textOnly = ev => Array.isArray(ev?.changes) && ev.changes.length > 0 && ev.changes.every(c => c.kind === 'changed') && !ev.project && !ev.renames && !ev.description && !ev.proposals;

const noAnswer = () => Object.assign(new Error('the Silinx server does not answer'), { offline: true });
/** The owner's queue of the editors' changes (watchDoc's callback, `push`): each one applied after the one before (#4110:
 *  `apply(ev)`, its result whether the project is to be published again from the disk), and the project published
 *  again (`publish()`) only once none is waiting (#4418: a change still to be written, a file an editor deleted after
 *  saving the description, would be put back). `again()`: the project published again (the disk changed), now or, while
 *  changes wait, after them; in the queue too, so that a read of the disk never publishes after a newer one (its
 *  promise, the publishing done). `publish(fresh)` puts what it read into the document only if `fresh()` (#4480: an
 *  editor's change that arrived during the read is in the document, not yet on the disk: the read published would put
 *  the old back over it and the change, applied from the document after, would be lost); it is published again after
 *  that change. `task(fn)`: a write of the editors' changes of another kind (a drawing's, #9189), in the same line.
 *  `own()`: a save of the owner's page begins, outside the line (#9489: its own, or a merged drawing's); what it returns ends it, once the document has its
 *  text: a read begun before that end may have an older text of the file, so it is not published, and the disk is read
 *  again after the save. A change that finds the server not running (the error's `offline`) waits in
 *  its place, tried again until it is back (#12152). `behind()`: for how long (ms) the oldest change has waited, 0 with none. `ended()`: once
 *  nothing waits, the owner's saves ended too (Stop Sharing's; the server not running is tried once more, no longer): the changes not made.
 *  A server that is there and answers nothing for `silent` ms is then taken for one that is not running, and what it answers later goes no
 *  further (`unanswered()`); one that is only slow is waited for
 *  (a whole `publish` counts as one answer).
 *  `patient(fn, made)`: one request of such a change, `fn()`, made again until the server is back, so that the change goes on where it
 *  stopped; `made()`: whether the folder has it already, the answer alone lost. `own(paths)`: a write of the editors' changes outside the line
 *  (a drawing's), counted as one that waits; ended with an error that says offline, among those not made.
 *  The changes of files' text that wait together are made as one (#12152: each key is a change of its own, and the disk would fall behind
 *  a class). */
export function editQueue(apply, publish, { retry = 2000, silent = 30000 } = {}) {
  const events = new Map();   // (the changes not dealt with yet, #12008: since when)
  let chain = Promise.resolve(), waiting = 0, due = false, saving = 0, saved = 0;   // (saving: the owner's saves on their way; saved: those ended)
  const writes = new Map();   // (the drawings' writes, outside the line: since when)
  let ending = false, wake = [], left = [];   // (wake: what waits for the server, or for a save to end)
  let last = null;   // (the change at the end of the line, not begun yet, of files' text only)
  const hung = new Set(), owns = new Set();   // (what waits for an answer: how each is given up; the writes outside the line, not ended)
  let cut = false, moved = 0;   // (given up; the last answer)
  const answer = async fn => {
    if (cut) throw noAnswer();
    let give;
    const given = new Promise((_, no) => { give = no; hung.add(no); });
    try { return await Promise.race([fn(), given]); } finally { hung.delete(give); moved = Date.now(); }
  };
  const giveUp = () => {
    cut = true;
    for (const no of [...hung]) no(noAnswer());
    for (const end of [...owns]) end(noAnswer());
  };
  const awake = () => { for (const f of wake.splice(0)) f(); };
  const idle = () => waiting === 0 && saving === 0;
  const flush = async () => {
    while (idle() && due) {
      due = false;
      const n = saved, fresh = () => !cut && idle() && saved === n;
      await answer(() => publish(fresh));
      if (!fresh()) due = true;
    }
  };
  const pause = () => new Promise(r => { const t = setTimeout(r, retry); wake.push(() => { clearTimeout(t); r(); }); });
  const patient = async (fn, made = async () => false) => {
    for (let lost = false; ;) {
      const last = ending;
      try { return await answer(fn); } catch (e) {
        if (cut) throw e;
        if (!e?.offline) { if (lost && await made().catch(() => false)) return undefined; throw e; }
        if (last) throw e;
        lost = true;
        await pause();
      }
    }
  };
  const made = async ev => {
    for (;;) {
      try { if (await answer(() => apply(ev))) due = true; return; } catch (e) {
        due = true;
        if (!e?.offline) return;
        if (ending) { left.push(ev); return; }
        await pause();
      }
    }
  };
  return {
    push(ev) {
      const text = textOnly(ev);
      if (text && last) {   // (each file's text is read when it is written: the last one)
        const since = events.get(last.ev);
        events.delete(last.ev);
        last.ev = { ...last.ev, changes: [...last.ev.changes, ...ev.changes.filter(c => !last.ev.changes.some(x => x.path === c.path))] };
        events.set(last.ev, since);
        return;
      }
      const item = { ev };
      last = text ? item : null;
      waiting++;
      events.set(ev, Date.now());
      chain = chain.then(async () => {
        if (last === item) last = null;
        try { await made(item.ev); } finally { waiting--; events.delete(item.ev); }
        await flush();
      }).catch(() => { /* the next change */ });
    },
    again() { last = null; due = true; chain = chain.then(flush).catch(() => {}); return chain; },
    // another write of the editors' changes (#9189: a drawing's merged model): in the same line, so that a read of the
    // disk is never published over it (one read between two writes of a drawing put the older back); `fn()` true: the
    // project published again after it
    task(fn) {
      last = null;
      waiting++;
      chain = chain.then(async () => {
        try { if (await answer(fn)) due = true; } catch { due = true; }
        finally { waiting--; }
        await flush();
      }).catch(() => { /* the next change */ });
      return chain;
    },
    own(paths = null) {
      saving++;
      let on = true;
      const ev = paths && { changes: paths.map(path => ({ path, kind: 'changed' })) };
      if (ev) writes.set(ev, Date.now());
      const end = (e = null) => {
        if (!on) return;
        owns.delete(end);
        moved = Date.now();
        if (ev) { writes.delete(ev); if (e?.offline) left.push(ev); }
        on = false; saving--; saved++; last = null;
        chain = chain.then(flush).catch(() => {});
        awake();
      };
      owns.add(end);
      return end;
    },
    busy: () => waiting > 0,
    patient,
    behind: () => (events.size || writes.size ? Math.max(1, Date.now() - Math.min(...events.values(), ...writes.values())) : 0),
    async ended() {
      ending = true;
      moved = Date.now();
      awake();
      const look = setInterval(() => { if (!cut && Date.now() - moved >= silent) giveUp(); }, Math.min(500, silent));
      try {
        for (let c; c !== chain || !idle();) {
          if (c === chain) await new Promise(r => wake.push(r));
          c = chain;
          await c;
        }
      } finally { clearInterval(look); }
      return left.splice(0);
    },
    unanswered: () => cut,
    /** The changes of `push` not dealt with yet, in their order: what a page loaded again takes up (core/collab-waiting.js, #12008). */
    waiting: () => [...events.keys()],
  };
}

/** The owner's saves on their way, by file, and the reads of a file for an editor's change (#11389). A save may write the file
 *  twice, its own text, then the shared one with the change that came meanwhile, and is noted only then: a text read during
 *  one would pass for another program's change. save(path, fn): `fn()`, a save of it. read(path, get): `get()`'s text, read
 *  while no save of that file was on its way: after those there are, and again when one began meanwhile. It ends at the
 *  owner's first pause; a save waits for no read. begun(path): how many saves of it have begun (#11391). */
export function ownSaves() {
  const begun = new Map(), going = new Map();
  return {
    save(path, fn) {
      begun.set(path, (begun.get(path) ?? 0) + 1);
      const p = fn();
      going.set(path, Promise.allSettled([going.get(path), p]));
      return p;
    },
    begun: path => begun.get(path) ?? 0,
    async read(path, get) {
      for (;;) {
        const n = begun.get(path);
        await going.get(path);
        if (begun.get(path) !== n) continue;
        const text = await get();
        if (begun.get(path) === n) return text;
      }
    },
  };
}
