// The editors' changes that reach the owner of a shared project after their file is gone (#9376): an editor offline, or
// a frame still on its way, while the file is renamed or deleted. In the shared document (core/collab-doc.js) a file is
// a text under its path, a drawing a structure: once its path is taken out, a change made in it is dropped, unsaid.
// The owner keeps the document as it was before each removal, for LATE_MS, and applies there too every editor's change
// that comes; what one changed of a removed file is then put where the file is now, as a merge:
//   - renamed (by the owner, by another editor, by a program on its disk), or there again: into it, its own changes kept
//     (a text by its lines, core/text-merge.js; a drawing by its objects' fields, core/collab-model.js);
//   - deleted, or both changed the same part: into a file of its own, <name>.late.<ext>, said.
// A change that came just before the removal the same way: one not written on the disk yet (`dirty`) when the owner's side removes it;
// one its editor had not seen (#12001: seenOf), whoever made it, the owner too, written or not, when an editor does.
//   lateEdits(doc, { bases, write, say, warn, kept }) -> { take, written, synced, snapshot, off }
import { foldName } from './fold-name.js';
import * as Y from 'yjs';
import { withoutDeletions } from './collab-update.js';
import { twinsOf } from './collab-twins.js';
import { docFile, isShared, putFile, editFile, editablePath, watchDoc, textBefore, mergeInto } from './collab-doc.js';
import { liveDrawing, drawingKind, VIEW_KINDS } from './drawing-kinds.js';
import { drawingModel, drawingText, drawingClashes, drawingPathsOf, putDrawing, pruneDrawing, sameDrawing, withView } from './collab-model.js';
import { generatedFiles } from './collab-files.js';
import { keepBoth } from './collab-both.js';
import { mergeText, findRenames } from './text-merge.js';
import { diffLines } from './text-diff.js';

/** How long after a file's removal the changes made in it are still taken (a follower's connection is made again for 5
 *  minutes, core/collab-client.js RECONNECT), and how many removals at most. */
export const LATE_MS = 10 * 60_000;
const REMOVALS_MAX = 16;
const LOG_MAX = 256;     // (updates kept before they are made one)
const CELLS = 5e6;       // (two texts with little in common, not merged past it: core/text-diff.js)
const SIMILAR_MAX = 200_000;   // (characters: a renamed file's text changed too, compared up to it)

const parsed = t => { try { return JSON.parse(t); } catch { return null; } };

const idsOf = x => new Set(Object.values(x).filter(Array.isArray).flat().map(o => o?.id).filter(Boolean));
/** Whether `mine` and `theirs`, two models of the drawing `path` made from `base`, both changed the same part of it, or
 *  each added an object of the same id (a circuit's parts, named in sequence: not one object). */
export function bothChanged(path, base, mine, theirs) {
  if (drawingClashes(path, base, mine, theirs).length) return true;
  if (drawingKind(path) !== 'circ') return false;
  const was = idsOf(base), there = idsOf(theirs);
  return [...idsOf(mine)].some(i => !was.has(i) && there.has(i));
}
/** A file's text to be kept apart: a drawing's with no file of HDL, the other's. */
export function apartText(path, text) {
  const m = liveDrawing(path) ? parsed(text) : null;
  if (!m) return text;
  delete m.generatedFile;
  return drawingText(path, m);
}

// (a drawing's text as its structure gives it back: what a file leaves out, a field empty, is no change; not one: as it is)
function asShared(path, text) {
  const m = parsed(text), d = new Y.Doc();
  if (!m) return text;
  d.getMap('files').set(path, new Y.Text());
  putDrawing(d, path, m);
  const live = drawingModel(d, path);
  return live ? drawingText(path, live.model) : text;
}

/** `mine` and `now`, two texts of a drawing made from `base`, in one, by its objects' fields (#9532); null: one of them both changed, or a text is no drawing. */
export function mergedDrawing(path, base, mine, now) {
  const [was, ours, theirs] = [base, mine, now].map(t => parsed(asShared(path, t)));
  if (!was || !ours || !theirs || bothChanged(path, was, ours, theirs)) return null;
  const one = new Y.Doc();
  putDrawing(one, path, was);
  for (const m of [theirs, ours]) putDrawing(one, path, m, { base: was });
  return drawingText(path, withView(path, drawingModel(one, path).model, parsed(now)));
}
/** Whether `there` has each line that `text` changed of `was` already: those it made, none of those it took out. */
function hasChange(there, was, text) {
  const lines = t => new Set(t.split('\n')), had = lines(was), now = lines(text), has = lines(there);
  return [...now].every(l => had.has(l) || has.has(l)) && [...had].every(l => now.has(l) || !has.has(l));
}
const NAMED = new RegExp(`^(.*?)((?:\\.(?:${VIEW_KINDS}))?\\.[^./]+)?$`, 'is');   // (a file's stem and extension, a drawing's two)
/** The path of a late change kept apart: src/top.late.vhd, src/m.late.fsm.json, then .late-2 … (`has(path)`: taken). */
export function latePath(path, has) {
  const [, stem, ext] = NAMED.exec(path);
  for (let n = 1; ; n++) { const p = `${stem}.late${n > 1 ? `-${n}` : ''}${ext ?? ''}`; if (!has(p)) return p; }
}

/** The owner's keeper of late changes. bases: the drawings' last texts put (core/collab-model.js syncDrawings').
 *  write(path, kind): a file of the document changed or created by it, for the owner to write on its disk;
 *  say(text), warn(text): a change taken into the renamed file, one kept apart. kept: snapshot()'s, of the page before
 *  it was loaded again; waiting: waiting()'s, of that page (#12008). take(bytes, apply): an editor's admitted change, `apply()` applying it to the document;
 *  went(path): an editor removed that file. typed(path, text): below;
 *  written(path, text): the owner's disk has this text of it. */
export function lateEdits(doc, { bases = new Map(), write = () => {}, say = () => {}, warn = () => {}, kept = [], waiting = [], edited = false, went = () => {}, now = Date.now } = {}) {
  const files = doc.getMap('files'), drawings = doc.getMap('drawings');
  const known = new Set([...files.keys(), ...drawings.keys()]);
  const dirty = new Map(waiting);      // path -> its text before the changes that the disk does not have yet
  let log = [Y.encodeStateAsUpdate(doc)];   // (the document as it was: its updates, applied only when a file goes)
  let removals = [], lost = kept.length > 0, seen = Y.createDeleteSet(), added = null;   // (seen: what the change being taken deletes; added: what it adds)
  const due = [], twins = [];

  const removal = ({ at, state, entries }) => {
    const ghost = new Y.Doc();
    for (const u of state) Y.applyUpdate(ghost, u, 'remote');
    // (two editors' changes of one value of a removed drawing: both kept there too, #9379)
    const g = { at, ghost, both: keepBoth(ghost), entries: new Map(entries), touched: new Set() };
    watchDoc(ghost, ({ changes }) => { for (const c of changes) g.touched.add(c.path); });
    ghost.on('afterTransaction', tr => { for (const p of drawingPathsOf(tr)) g.touched.add(p); });
    return g;
  };
  // a removed file as the ghost has it: a drawing's model, a text (null: gone there too, or never an editor's to change)
  const contentOf = (g, path) => {
    if (liveDrawing(path)) { const m = drawingModel(g.ghost, path); if (m) return drawingText(path, m.model); }
    else if (!editablePath(path) || generatedFiles(g.ghost).has(path)) return null;
    return docFile(g.ghost, path);
  };
  // where the file is now (null: nowhere)
  const placeOf = (path, e) => [e.apart, path, e.to].find(p => p && docFile(doc, p) !== null) ?? null;

  // `mine`, made from `base`, into the file `to` as it is now; false: both changed the same part
  const merged = (to, base, mine) => {
    if (liveDrawing(to)) {
      const live = drawingModel(doc, to);
      if (live) {
        const b = parsed(base), m = parsed(mine);
        if (!b || !m || bothChanged(to, b, m, live.model)) return false;
        putDrawing(doc, to, m, { base: b });
        pruneDrawing(doc, to);
        return true;
      }
      const there = docFile(doc, to);
      if (there !== base && !sameDrawing(asShared(to, there), base)) { const both = mergedDrawing(to, base, mine, there); return both !== null && putFile(doc, to, both, { shared: false }); }
      return putFile(doc, to, drawingText(to, withView(to, parsed(mine), docFile(doc, to))), { shared: false });   // (its wires' style is not shared: the file's)
    }
    const there = docFile(doc, to);
    let text = mine;
    if (there !== base) {
      if (!diffLines(base, mine, { cells: CELLS }) || !diffLines(base, there, { cells: CELLS })) return false;
      ({ text } = mergeText(base, mine, there));
      if (text === null) return false;
    }
    if (editablePath(to)) editFile(doc, to, text); else putFile(doc, to, text, { shared: false });
    return true;
  };
  const nowOf = path => (drawingModel(doc, path) ? JSON.stringify(drawingModel(doc, path).model) : docFile(doc, path));
  const settle = (g, path, who = 'an editor\'s change') => {
    const e = g.entries.get(path), mine = contentOf(g, path), base = e.text;
    if (mine === null || mine === base) return;
    e.text = mine;
    const to = placeOf(path, e), was = to && nowOf(to);
    if (to && (to === e.apart ? merged(to, apartText(path, base), apartText(path, mine)) : merged(to, base, mine))) {
      if (nowOf(to) === was) return;
      write(to, 'changed');
      if (to !== path && to !== e.apart && foldName(to) !== foldName(path) && !e.said && !linkOnly(path, base, mine)) { e.said = true; say(`${path}: ${who} made before it was renamed is in ${to}`); }
      return;
    }
    const apart = latePath(path, p => files.has(p));
    if (!putFile(doc, apart, apartText(path, mine), { shared: false })) { warn(`${path}: ${who} made before it was ${to ? 'renamed' : 'deleted'} could not be kept`); return; }
    e.apart = apart;
    write(apart, 'created');
    warn(to ? `${path}: ${who} made before it was renamed, of what ${to} changed too, is kept in ${apart}` : `${path}: ${who} made before it was deleted is kept in ${apart}`);
  };

  const onUpdate = u => { log.push(u); if (log.length > LOG_MAX) log = [Y.mergeUpdates(log)]; };
  const onTransaction = tr => {
    if (!tr.local) edited = true;
    if (!tr.local && added) twins.push(...twinsOf(tr, files, seen));
    const gone = [], fresh = [];
    for (const map of [files, drawings]) for (const p of tr.changed.get(map) ?? []) {
      if (p === null) continue;
      const here = files.has(p) && (map === files || drawings.has(p));
      if (!here && known.has(p) && !gone.includes(p)) gone.push(p); else if (files.has(p) && !known.has(p)) fresh.push(p);
      if (here) known.add(p); else known.delete(p);
    }
    if (!tr.local) {
      for (const type of tr.changed.keys()) {
        const p = type instanceof Y.Text && type.parent === files ? type._item?.parentSub : null;
        if (p && files.get(p) === type && !dirty.has(p)) dirty.set(p, textBefore(tr, type));
      }
      for (const p of drawingPathsOf(tr)) if (bases.has(p) && !dirty.has(p)) dirty.set(p, bases.get(p));
    }
    // (a file that came later than the one it was went, two readings of the disk: the same text)
    for (const g of removals) for (const [p, e] of g.entries) if (!e.to && !files.has(p)) e.to = fresh.find(q => docFile(doc, q) === e.file) ?? null;
    if (!gone.length) return;
    // (renamed to another spelling of its own name too, notes.txt to NOTES.txt, one file on many disks, #6240: what a text's editor here shows
    // may lack that editor's last change, #12231; a drawing's takes the structure, which stays)
    if (!tr.local) for (const p of gone) if (!liveDrawing(p) || ![...files.keys()].some(f => foldName(f) === foldName(p))) went(p);
    lost = true;
    // (with what the same change adds, an editor's typed before renaming it, both sent once the connection is back: theirs, not the owner's)
    const g = removal({ at: now(), state: !tr.local && added ? [...log, added] : log, entries: [] });
    const before = !tr.local && added ? removal({ at: 0, state: log, entries: [] }) : g;   // (what the owner's editor of it shows)
    const was = Object.fromEntries(gone.map(p => [p, docFile(g.ghost, p)]).filter(([, t]) => t !== null)), is = Object.fromEntries(fresh.map(p => [p, docFile(doc, p)]));
    // (an editor's removal: each file as it had it, where that is not all there was)
    const seenBy = new Map(tr.local ? [] : gone.filter(p => !liveDrawing(p) && unseen(tr, files._map.get(p))).map(p => [p, seenOf(p, Object.values(is))]).filter(([, t]) => t !== null));
    // (renamed with what the owner, or another editor, had just taken off it, an Undo's: off the copy too, when that is what it was there)
    for (const p of tr.local ? [] : gone) if (!seenBy.has(p) && !liveDrawing(p) && typeof was[p] === 'string') {
      const had = tookOff(tr, files._map.get(p)) ? seenOf(p, Object.values(is)) : null;
      if (had !== null && had !== was[p] && Object.values(is).includes(had)) seenBy.set(p, had);
    }
    const to = renamesOf(was, is, new Map([...dirty, ...seenBy]));
    // (a drawing, whose structure the owner alone takes out: its last text put, when it has more; written already, the copy that editor made as it renamed it, or its file's text as that editor had it)
    for (const p of tr.local ? [] : gone) if (liveDrawing(p) && drawings._map.has(p)) {
      const q = to.get(p), text = contentOf(g, p), put = dirty.get(p) ?? bases.get(p) ?? null, last = put === null ? null : asShared(p, put), waits = last !== null && text !== null && !sameDrawing(last, text);
      const copy = q ? asShared(p, is[q]) : waits ? last : unseen(tr, files._map.get(p)) ? seenOf(p, []) : null;
      if (copy !== null && !sameDrawing(copy, contentOf(g, p) ?? copy)) seenBy.set(p, copy);
    }
    for (const p of gone) {
      const text = contentOf(g, p);
      if (text === null) continue;
      // (changes of the editors' that the disk did not have yet: put where the file is now; one an editor deleted having
      // seen them, let go with it)
      const base = seenBy.get(p) ?? dirty.get(p), late = base !== undefined && (tr.local || seenBy.has(p));
      dirty.delete(p);
      g.entries.set(p, { was: contentOf(before, p) ?? text, text: late ? base : text, file: base === undefined || liveDrawing(p) ? was[p] : base, to: to.get(p) ?? null, apart: null, said: false });
      if (late) due.push([g, p, seenBy.has(p) && [files, drawings].every(m => ownOnly(m._map.get(p))) ? othersIn(p) ? 'a change' : 'your change' : undefined]);
    }
    for (const x of removals) for (const e of x.entries.values()) { if (e.to && to.has(e.to)) e.to = to.get(e.to); if (e.apart && to.has(e.apart)) e.apart = to.get(e.apart); }
    if (g.entries.size) removals.push(g);
    removals = removals.slice(-REMOVALS_MAX);
  };
  // (once the change is told to all: a file it created is first written so)
  const onDone = () => {
    for (const [g, p, who] of due.splice(0)) { settle(g, p, who); }
    for (const t of twins.splice(0)) twin(t);
  };
  // (a new file of a name another has just taken: the first keeps it, this one beside it, #12139)
  const twin = ({ path, text, first, stays }) => {
    if (generatedFiles(doc).has(path)) return;
    if (stays) putFile(doc, path, first);
    const apart = latePath(path, p => files.has(p));
    if (!putFile(doc, apart, apartText(path, text), { shared: false })) { warn(`${path}: an editor's new file, of the name of another just made, could not be kept`); return; }
    write(apart, 'created');
    warn(`${path}: an editor's new file, of the name of another just made, is kept in ${apart}`);
  };
  // whether an editor's removal of a file was made without all that is in it
  // (character by character: those typed one after the other are one item here, of which that editor may have had the first ones only)
  const had = (i, k = 0) => Y.isDeleted(seen, { client: i.id.client, clock: i.id.clock + k });
  const allHad = i => { for (let k = 0; k < i.length; k++) if (!had(i, k)) return false; return true; };
  const missed = tr => i => (!Y.isDeleted(tr.deleteSet, i.id) ? !i.deleted : !allHad(i));
  const unseen = (tr, ...items) => {
    const has = i => i && (missed(tr)(i) || (i.content instanceof Y.ContentType && inside(i.content.type)));
    const inside = t => { for (let i = t._start; i; i = i.right) if (has(i)) return true; return [...t._map.values()].some(has); };
    return items.some(i => i?.content instanceof Y.ContentType && inside(i.content.type));
  };
  // whether it deletes what was deleted here already: that editor had it still
  const tookOff = (tr, item) => { for (let i = item?.content?.type?._start; i; i = i.right) if (i.deleted && !Y.isDeleted(tr.deleteSet, i.id) && had(i)) return true; return false; };
  // a removed text as the editor that removed it had it: what its removal deletes. What others took off it since is known by its length
  // only: `copy`, the renamed file, when that is what it was (none of that editor's later changes in it), else without that
  const seenOf = (path, copies) => {
    const yt = files._map.get(path)?.content?.type, out = [];
    if (!(yt instanceof Y.Text)) return null;
    for (let i = yt._start; i; i = i.right) for (let k = 0; k < i.length; k++) if (had(i, k)) out.push(i.content instanceof Y.ContentString ? i.content.str[k] : null);
    return copies.find(t => t.length === out.length && out.every((c, k) => c === null || c === t[k])) ?? out.join('');
  };
  // (whether what the removal had not seen of it is all the owner's own)
  const ownOnly = item => {
    const mine = i => allHad(i) || i.id.client === doc.clientID;
    const all = i => mine(i) && (!(i.content instanceof Y.ContentType) || inType(i.content.type));
    const inType = t => { for (let i = t._start; i; i = i.right) if ((i.content instanceof Y.ContentString || i.content instanceof Y.ContentType) && !all(i)) return false; return [...t._map.values()].every(all); };
    return !item || all(item);
  };
  // (a drawing others drew in too: what its renamed copy lacks may be theirs, their changes known there or not)
  const othersIn = p => {
    const inside = t => { for (let i = t._start; i; i = i.right) if (other(i)) return true; return [...t._map.values()].some(other); };
    const other = i => i.id.client !== doc.clientID || (i.content instanceof Y.ContentType && inside(i.content.type));
    const it = drawings._map.get(p);
    return !!it && other(it);
  };
  doc.on('update', onUpdate);
  doc.on('afterTransaction', onTransaction);
  doc.on('afterAllTransactions', onDone);
  const prune = () => { removals = removals.filter(g => now() - g.at <= LATE_MS); };
  removals = kept.map(removal);
  for (const g of removals) g.touched.clear();
  prune();

  return {
    take(bytes, apply) {
      prune();
      const before = removals;
      seen = Y.decodeUpdate(bytes).ds;
      added = withoutDeletions(bytes, seen);
      // (from one who has the removal, the connection back: all that was ever deleted comes with it, the file too, which stays here
      // for what others still send of it)
      const has = g => [...g.entries.keys()].some(p => ['files', 'drawings'].some(m => { const i = g.ghost.getMap(m)._map.get(p); return !!i && Y.isDeleted(seen, i.id); }));
      for (const g of before) { const b = has(g) ? added : bytes; g.both.take(b, () => Y.applyUpdate(g.ghost, b, 'remote')); }
      try { apply(); } finally { added = null; }
      let any = false;
      for (const g of before) {
        for (const p of g.touched) if (g.entries.has(p)) { any = true; settle(g, p); }
        g.touched.clear();
      }
      if (lost && !any && droppedText(doc, bytes)) warn('an editor\'s change came too long after its file was removed: it could not be kept');
    },
    written(path, text) {
      if (!dirty.has(path)) return;
      const live = liveDrawing(path) ? drawingModel(doc, path) : null;
      if (live || docFile(doc, path) === text) dirty.delete(path); else dirty.set(path, text);
    },
    /** The owner writes `text` in a new file, of a name an editor's may have taken, not on the disk yet: that one is kept beside it (#12139). */
    taken(path, text) { const t = isShared(doc, path) ? null : docFile(doc, path); if (t !== null && t !== text) twin({ path, text: t, first: text, stays: true }); },
    /** The document has the disk's texts (published from it, no change waiting). */
    synced() { for (const p of dirty.keys()) if (!liveDrawing(p)) dirty.delete(p); },
    /** The files with editors' changes the disk does not have yet, with their texts before them: [[path, text]]. */
    waiting: () => [...dirty],
    /** Whether an editor changed anything since the project is shared: a text that waits may be theirs, under another name too (#12008). */
    edited: () => edited,
    /** What the owner's editor of a file an editor removed has now: what was typed or drawn in it until it closes, put where the file is. Another program's too, `had` its file before.
     *  `from`: what that editor had when it followed the shared file last (what came after is not taken off for not being in it, #12287). */
    typed(path, text, had = null, from = null) {
      const g = removals.findLast(x => x.entries.has(path)), was = had ?? from ?? g?.entries.get(path).was;   // (as it was when it was removed: the editors' since stay)
      if (!g) return;
      if (typeof was !== 'string' || was === text) return;
      const yt = g.ghost.getMap('files').get(path);
      if (drawingModel(g.ghost, path)) { const m = parsed(text); if (m) putDrawing(g.ghost, path, m, { base: parsed(was), apart: true }); } else if (yt instanceof Y.Text) {
        // (another program's, there already where the owner's document brought it: once)
        if (had === null || !hasChange(yt.toString(), had, text)) mergeInto(yt, was, text);
      } else return;
      if (had === null) g.entries.get(path).was = text;
      g.touched.clear();
      settle(g, path, had === null ? 'your change' : 'another program\'s change');
    },
    /** The removals kept, for the page loaded again (core/collab-resume.js). */
    snapshot() { prune(); return removals.map(g => ({ at: g.at, state: [Y.encodeStateAsUpdate(g.ghost)], entries: [...g.entries] })); },
    off() { doc.off('update', onUpdate); doc.off('afterTransaction', onTransaction); doc.off('afterAllTransactions', onDone); removals = []; log = []; },
  };
}

// the files removed and created in one change paired: the same text (its name's too, first), then a text changed as it was renamed
function renamesOf(was, is, dirty) {
  const out = new Map(), name = p => p.split('/').at(-1), taken = new Set();
  const pair = (p, q) => { if (q) { out.set(p, q); taken.add(q); } };
  const like = (p, q) => !taken.has(q) && drawingKind(p) === drawingKind(q);
  for (const p of Object.keys(was)) {
    const texts = [was[p], dirty.get(p)], all = Object.keys(is).filter(q => like(p, q) && texts.includes(is[q]));
    pair(p, all.find(q => name(q) === name(p)) ?? all[0]);
  }
  const small = o => Object.fromEntries(Object.entries(o).filter(([p, t]) => !out.has(p) && !taken.has(p) && t.length <= SIMILAR_MAX));
  for (const { from, to } of findRenames(small(was), small(is))) if (like(from, to)) pair(from, to);
  return out;
}

// whether all that changed in a drawing is the HDL file it names, which followed that file's own rename: nobody's to be told of
function linkOnly(path, base, mine) {
  const a = liveDrawing(path) && parsed(base), b = a && parsed(mine);
  return !!b && a.generatedFile !== b.generatedFile && sameDrawing(JSON.stringify({ ...a, generatedFile: b.generatedFile }), JSON.stringify(b));
}

// whether an update's text went into a text that is no longer in the document (collected as it came)
function droppedText(doc, bytes) {
  for (const s of Y.decodeUpdate(bytes).structs) {
    if (!(s instanceof Y.Item) || !(s.content instanceof Y.ContentString)) continue;
    const list = doc.store.clients.get(s.id.client);
    if (list && Y.getState(doc.store, s.id.client) > s.id.clock && list[Y.findIndexSS(list, s.id.clock)] instanceof Y.GC) return true;
  }
  return false;
}
