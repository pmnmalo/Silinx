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
import { sharedPath, editablePath, docFile, putFile, dropFile, putProject, gateEdit, isShared, noteShared, noteDisk, diskText, descriptionText, editKey, baseKey, shareable, FILE_MAX, moveFile } from './collab-doc.js';
import { liveDrawing, VIEW_RE, drawingText } from './drawing-kinds.js';
import { addToProject, removeFromProject } from './project-entries.js';
import { drawingModel, putDrawing, sameDrawing } from './collab-model.js';
import { mergeDescription } from './project-desc-merge.js';
import { textTag } from './text-tag.js';
import { BENCH_PATH } from './bench-doc.js';
import { benchFollows, benchWithout } from './bench-paths.js';
import { foldName } from './fold-name.js';
import { overDisk, withDisk } from './collab-disk.js';
import { latePath, apartText } from './collab-late.js';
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
  // (#11999: what it was made from goes with it, so that the owner takes what it changes, and no more: the shared one, then this
  // participant's own not answered yet, each made from the one before; the first and the last few)
  const m = doc.getMap('project'), own = m.get(editKey(doc)), steps = m.get(baseKey(doc));
  const was = typeof own === 'string' ? [...(Array.isArray(steps) ? steps : []), own] : [m.get('json')];
  if (was.length > 16) was.splice(1, was.length - 16);
  doc.transact(() => { putProject(doc, json); m.set(baseKey(doc), was.filter(x => typeof x === 'string')); m.set(editKey(doc), text); });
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
// (#11999: an editor's change of it alone: against the last of the steps it was made from that the owner took already, else the first;
// what the owner, or another editor, changed since stays; no steps, an older Silinx's: whole, as it came)
const taken = new WeakMap();   // doc -> who -> the last description taken from them
function proposed(doc, owner, { text, who, was }) {
  const next = editorDescription(owner, text), steps = Array.isArray(was) ? was.filter(x => typeof x === 'string') : [];
  const last = taken.get(doc)?.get(who);
  let base = null;
  try { base = JSON.parse((steps.includes(last) ? last : steps[0]) ?? 'null'); } catch { /* whole */ }
  if (!next || !base || typeof base !== 'object' || Array.isArray(base)) return next;
  return editorDescription(owner, JSON.stringify(mergeDescription(base, next, owner)));
}
function tookProposal(doc, { who, text }) {
  if (who === undefined) return;
  if (!taken.has(doc)) taken.set(doc, new Map());
  taken.get(doc).set(who, text);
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
const sameFile = (path, a, b) => a === b || (liveDrawing(path) && typeof b === 'string' && sameDrawing(a, b));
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
    if (text === null) throw Object.assign(fail(`another program changed the same lines of ${from}`), { clash: true });
    if (text !== gated) { const was = gated; gated = gateEdit(to, text); putFile(doc, to, gated, { base: was }); }   // (what came in it meanwhile kept)
    if (now !== gated) await store.write(from, gated, { ifMatch: textTag(now) });
  }
  await store.rename(from, to);
  noteShared(doc, to);   // (before the drawings linked to it are written: core/collab-shared.js)
  for (const [path, d] of linked) {
    const live = liveDrawing(path) ? drawingModel(doc, path) : null;
    if (live) { putDrawing(doc, path, { ...live.model, generatedFile: to }, { base: live.model }); await store.drawing(path); }
    else await store.write(path, drawingText(path, { ...d, generatedFile: to }));
  }
  // (one of them renamed too, its own change not written yet: the shared one's link, #12001)
  if (!/\.json$/i.test(from)) for (const [path] of [...doc.getMap('files')]) {
    if (!VIEW_RE.test(path) || tree.includes(path)) continue;
    let d = null;
    try { d = JSON.parse(docFile(doc, path)); } catch { continue; }
    if (d?.generatedFile === from) putFile(doc, path, drawingText(path, { ...d, generatedFile: to }), { shared: false });
  }
  if (bench) await benchChanged(doc, store, follow, bench);
  return gated;
}

/** An editor's changes the owner received (core/collab-doc.js watchDoc's: { changes, project, description }), written to its disk:
 *  store { read() -> { json (its description), fileTree (its folder's files) }, write(path, text), remove(path),
 *  saveJson(json), untrust() (the project untrusted, said, once); where it has them, an editor's rename made as one,
 *  ended() (whether the sharing has ended, a change then under way going on),
 *  #9377: rename(from, to), text(path), drawing(path) (a drawing's file written from its structure), alone(fn) (no
 *  drawing written meanwhile) }; opts { wrote(path, text) (a file's text on the disk now, #9376), over(path, text, had) (what another program
 *  wrote in a file deleted, `had` before: core/collab-late.js typed), generated (its drawings' HDL files: never an
 *  editor's text to change), warn(text) }. A new or changed file through the import gate, the project untrusted before
 *  it is written; a file deleted (the caller's remove: into the .trash where there is one); the description as
 *  editorDescription takes it. Returns { written, removed, project (written), undone (paths: what was not taken, the
 *  caller publishes the project again from the disk), gone (when there are: paths changed that the disk no longer has: published again
 *  too, core/collab-late.js putting the change where the file is now), apart (when there are: the files made of the changes in
 *  the same lines as another program's, core/collab-disk.js), held (when there are: left to the owner's choice), refused (the gate refused one) }. */
export async function applyEdits(doc, { changes = [], renames = [], project = false, description = null, proposals = null }, store, { generated = new Set(), warn = () => {}, wrote = () => {}, over = () => {}, respelled = () => {} } = {}) {
  const out = { written: [], removed: [], project: false, undone: [], refused: false };
  let disk = await store.read();
  const onDisk = new Set(disk.fileTree || []);
  const deleted = new Set(changes.filter(x => x.kind === 'deleted').map(x => x.path)), kept = new Set();
  // (a rename first, as one: a file of the disk, to a path it does not have, in no other spelling, #6240; only a file the
  // owner shares is renamed)
  const late = [];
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
    } catch (e) {
      // (renamed or deleted by the owner meanwhile: the editor's a file of its own, as when the owner's came first, #12001)
      if (!((await store.read()).fileTree ?? []).includes(from)) { onDisk.delete(from); continue; }
      warn(`${to}: an editor's change not written: ${e.reason || e.message}`); out.refused = true;
      // (what they typed or drew in it before, which goes with that name: kept whole beside the disk's, as when they only change it, #9516)
      const theirs = e.clash ? docFile(doc, to) : null, apart = latePath(from, p => onDisk.has(p) || docFile(doc, p) !== null);
      if (theirs !== null && !sameFile(from, theirs, diskText(doc, from)) && putFile(doc, apart, apartText(from, theirs), { shared: false })) {
        (out.apart ||= []).push(apart); late.push({ path: apart, kind: 'created' });
        warn(`${from}: an editor's change, in the same lines as another program's, is kept in ${apart}`);
      }
    }
    changes = changes.filter(c => c.path !== from && c.path !== to);
  }
  // (a new file and a changed one first, the deleted ones after: a rename the gate refuses keeps its old file)
  // (one made by the owner too since, its text here already: a change of it, #12139)
  const since = c => c.kind === 'created' && onDisk.has(c.path) && isShared(doc, c.path) && textEditable(doc, c.path, generated);
  const toWrite = [...changes, ...late].filter(x => x.kind !== 'deleted').map(c => (since(c) ? { ...c, kind: 'changed' } : c));
  for (const c of toWrite) {
    const text = docFile(doc, c.path);
    if (typeof text !== 'string') continue;   // (deleted since: its own change)
    // (#6240: a new file another spelling of one on the disk, src/COUNTER.vhd of src/counter.vhd, is that file to a
    // case-insensitive file system and to the owner's writes: a change of it, refused where that one's would be or when
    // it is not shared; a case-only rename keeps it, its deletion not made; what is typed under the new spelling until the
    // project is published again goes there too, #12231)
    const same = !onDisk.has(c.path) ? [...onDisk].find(f => foldName(f) === foldName(c.path) && (c.kind === 'created' || docFile(doc, f) === null)) : undefined;
    const path = same ?? c.path;
    const ok = c.kind === 'created' || same
      ? !onDisk.has(c.path) && (!same || (textEditable(doc, same, generated) && isShared(doc, same)))
      : onDisk.has(c.path) && isShared(doc, c.path) && textEditable(doc, c.path, generated);
    // (a new file of a name the owner has just taken, not in the document yet: the owner's keeps it, this one beside it, #12139)
    const twin = !ok && c.kind === 'created' && onDisk.has(c.path) && !isShared(doc, c.path) && !generated.has(c.path) && store.text ? await store.text(c.path).catch(() => null) : null;
    if (shareable(c.path, twin)) {
      (out.gone ||= []).push(c.path);
      if (twin === text) continue;
      const apart = latePath(c.path, p => onDisk.has(p) || docFile(doc, p) !== null);
      if (putFile(doc, apart, apartText(c.path, text), { shared: false })) {
        (out.apart ||= []).push(apart); toWrite.push({ path: apart, kind: 'created' });
        warn(`${c.path}: an editor's new file, of the name of another just made, is kept in ${apart}`);
        continue;
      }
    }
    // (not taken, a drawing's: its own file stays, never deleted for its new spelling, #12092)
    if (!ok) { if (same) kept.add(same); (c.kind === 'changed' && !onDisk.has(c.path) && textEditable(doc, c.path, generated) ? (out.gone ||= []) : out.undone).push(c.path); continue; }
    // (a drawing whose HDL would be made over a file that is not shared)
    const why = whyNotWritten(doc, path, text, { files: onDisk, was: diskText(doc, path) });
    if (why) { warn(`${c.path}: an editor's change not written: ${why}`); out.refused = true; continue; }
    // (under another spelling: back under the disk's in the document, then a change of it as any other, #12255)
    const back = !!same && !!store.text && docFile(doc, same) === null;
    if (back) { moveFile(doc, c.path, same); respelled(same); kept.add(same); (out.gone ||= []).push(c.path); }
    // (#9516: a file of the disk that another program changed, Git's pull, and the document has not yet: never written over)
    if ((back || (c.kind === 'changed' && !same)) && store.text) {
      try {
        const r = await overDisk(doc, path, store, { warn, has: p => onDisk.has(p) || docFile(doc, p) !== null });
        if (r.gone) (out.gone ||= []).push(path);
        else if (r.held) (out.held ||= []).push(path);
        else if (r.apart) { (out.apart ||= []).push(r.apart); toWrite.push({ path: r.apart, kind: 'created' }); wrote(path, r.text); }
        else { out.written.push(path); noteShared(doc, path); wrote(path, r.text); }
      } catch (e) { warn(`${path}: an editor's change not written: ${e.reason || e.message}`); out.refused = true; }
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
      if (same) { kept.add(same); (out.gone ||= []).push(c.path); }   // (the disk has it under its own spelling: published again)
    } catch (e) { warn(`${c.path}: an editor's change not written: ${e.message}`); out.refused = true; }
  }
  // (a write refused: the deletions of the same change undone, a rename's old file kept)
  const gone = [];
  for (const c of changes.filter(x => x.kind === 'deleted')) {
    if (!onDisk.has(c.path) || docFile(doc, c.path) !== null || kept.has(c.path)) continue;
    // (only a file the owner shares is deleted by an editor: another of the folder stays, and the owner is told)
    if (!isShared(doc, c.path)) { warn(`${c.path}: an editor's deletion undone: the file is not shared`); continue; }
    if (out.refused) { out.undone.push(c.path); continue; }
    // (what another program wrote in it since, which nobody has seen: put where the file is now, or beside it, #12001)
    // (a save of the owner's ended during that read: read again, its text is theirs and what was read may be the one before it)
    const follows = store.text && !generated.has(c.path) && diskText(doc, c.path) !== undefined;
    let had, now, k = 0;
    do { had = diskText(doc, c.path); now = follows ? await store.text(c.path).catch(() => undefined) : undefined; } while (now !== undefined && diskText(doc, c.path) !== had && ++k < 5);
    const last = now ?? had;
    // (the sharing ended meanwhile: what is in it since is nobody else's to delete)
    if (last !== had && store.ended?.()) { warn(`${c.path}: an editor's deletion not made: it was changed after the sharing ended`); continue; }
    try { await store.remove(c.path); dropFile(doc, c.path); if (last !== had) over(c.path, last, had); out.removed.push(c.path); gone.push(c.path); } catch (e) { warn(`${c.path}: an editor's deletion not made: ${e.message}`); out.refused = true; }
  }
  // (a device whose program set as its top is among them: none set, as the owner's own deletion, #11753)
  if (gone.length && store.text && onDisk.has(BENCH_PATH) && !gone.includes(BENCH_PATH)) {
    const change = text => benchWithout(text, [...onDisk], gone)?.text ?? null;
    try {
      const bench = change(await store.text(BENCH_PATH));
      if (bench) { await (store.alone ?? (fn => fn()))(() => benchChanged(doc, store, change, bench)); if (!out.written.includes(BENCH_PATH)) out.written.push(BENCH_PATH); }
    } catch (e) { warn(`${BENCH_PATH}: a program deleted by an editor is still set as its device's top: ${e.message}`); out.refused = true; }
  }
  if (project) for (const one of proposals ?? [{ text: typeof description === 'string' ? description : doc.getMap('project').get('json') ?? '' }]) {
    const next = proposed(doc, disk.json, one);
    if (!next) out.undone.push('silinx.json');
    else if (fieldsOf(next) === fieldsOf(disk.json)) tookProposal(doc, one);
    else {
      try {
        await store.untrust();
        disk = await store.read();   // (its trust as untrust() left it)
        const json = proposed(doc, disk.json, one);
        await store.saveJson(json);
        disk = { ...disk, json };
        tookProposal(doc, one);
        out.project = true;
      } catch (e) { warn(`silinx.json: an editor's change not written: ${e.message}`); out.refused = true; }
    }
  }
  return out;
}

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
 *  again after the save. */
export function editQueue(apply, publish) {
  const events = new Set();   // (the changes not dealt with yet, #12008)
  let chain = Promise.resolve(), waiting = 0, due = false, saving = 0, saved = 0;   // (saving: the owner's saves on their way; saved: those ended)
  const idle = () => waiting === 0 && saving === 0;
  const flush = async () => {
    while (idle() && due) {
      due = false;
      const n = saved, fresh = () => idle() && saved === n;
      await publish(fresh);
      if (!fresh()) due = true;
    }
  };
  return {
    push(ev) {
      waiting++;
      events.add(ev);
      chain = chain.then(async () => {
        try { if (await apply(ev)) due = true; } catch { due = true; }
        finally { waiting--; events.delete(ev); }
        await flush();
      }).catch(() => { /* the next change */ });
    },
    again() { due = true; chain = chain.then(flush).catch(() => {}); return chain; },
    // another write of the editors' changes (#9189: a drawing's merged model): in the same line, so that a read of the
    // disk is never published over it (one read between two writes of a drawing put the older back); `fn()` true: the
    // project published again after it
    task(fn) {
      waiting++;
      chain = chain.then(async () => {
        try { if (await fn()) due = true; } catch { due = true; }
        finally { waiting--; }
        await flush();
      }).catch(() => { /* the next change */ });
      return chain;
    },
    own() {
      saving++;
      let on = true;
      return () => {
        if (!on) return;
        on = false; saving--; saved++;
        chain = chain.then(flush).catch(() => {});
      };
    },
    busy: () => waiting > 0,
    /** The changes of `push` not dealt with yet, in their order: what a page loaded again takes up (core/collab-waiting.js, #12008). */
    waiting: () => [...events],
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
