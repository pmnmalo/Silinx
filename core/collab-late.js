// The editors' changes that reach the owner of a shared project after their file is gone (#9376): an editor offline, or
// a frame still on its way, while the file is renamed or deleted. In the shared document (core/collab-doc.js) a file is
// a text under its path, a drawing a structure: once its path is taken out, a change made in it is dropped, unsaid.
// The owner keeps the document as it was before each removal, for LATE_MS, and applies there too every editor's change
// that comes; what one changed of a removed file is then put where the file is now, as a merge:
//   - renamed (by the owner, by another editor, by a program on its disk), or there again: into it, its own changes kept
//     (a text by its lines, core/text-merge.js; a drawing by its objects' fields, core/collab-model.js);
//   - deleted, or both changed the same part: into a file of its own, <name>.late.<ext>, said.
// A change that came just before the removal, not written on the disk yet, the same way (`dirty`).
//   lateEdits(doc, { bases, write, say, warn, kept }) -> { take, written, synced, snapshot, off }
import * as Y from 'yjs';
import { docFile, putFile, editFile, editablePath, watchDoc, textBefore } from './collab-doc.js';
import { liveDrawing, drawingKind, VIEW_KINDS } from './drawing-kinds.js';
import { drawingModel, drawingText, drawingClashes, drawingPathsOf, putDrawing, pruneDrawing } from './collab-model.js';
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
 *  written(path, text): the owner's disk has this text of it. */
export function lateEdits(doc, { bases = new Map(), write = () => {}, say = () => {}, warn = () => {}, kept = [], waiting = [], edited = false, now = Date.now } = {}) {
  const files = doc.getMap('files'), drawings = doc.getMap('drawings');
  const known = new Set([...files.keys(), ...drawings.keys()]);
  const dirty = new Map(waiting);      // path -> its text before the changes that the disk does not have yet
  let log = [Y.encodeStateAsUpdate(doc)];   // (the document as it was: its updates, applied only when a file goes)
  let removals = [], lost = kept.length > 0, seen = Y.createDeleteSet();   // (seen: what the change being taken deletes)
  const due = [];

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
      if (docFile(doc, to) !== base) return false;
      return putFile(doc, to, mine, { shared: false });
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
  const settle = (g, path) => {
    const e = g.entries.get(path), mine = contentOf(g, path), base = e.text;
    if (mine === null || mine === base) return;
    e.text = mine;
    const to = placeOf(path, e), was = to && nowOf(to);
    if (to && (to === e.apart ? merged(to, apartText(path, base), apartText(path, mine)) : merged(to, base, mine))) {
      if (nowOf(to) === was) return;
      write(to, 'changed');
      if (to !== path && to !== e.apart && !e.said) { e.said = true; say(`${path}: an editor's change made before it was renamed is in ${to}`); }
      return;
    }
    const apart = latePath(path, p => files.has(p));
    if (!putFile(doc, apart, apartText(path, mine), { shared: false })) { warn(`${path}: an editor's change made before it was ${to ? 'renamed' : 'deleted'} could not be kept`); return; }
    e.apart = apart;
    write(apart, 'created');
    warn(to ? `${path}: an editor's change made before it was renamed, of what ${to} changed too, is kept in ${apart}` : `${path}: an editor's change made before it was deleted is kept in ${apart}`);
  };

  const onUpdate = u => { log.push(u); if (log.length > LOG_MAX) log = [Y.mergeUpdates(log)]; };
  const onTransaction = tr => {
    if (!tr.local) edited = true;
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
    lost = true;
    const g = removal({ at: now(), state: log, entries: [] });
    const was = Object.fromEntries(gone.map(p => [p, docFile(g.ghost, p)]).filter(([, t]) => t !== null)), is = Object.fromEntries(fresh.map(p => [p, docFile(doc, p)]));
    const to = renamesOf(was, is, dirty);
    for (const p of gone) {
      const text = contentOf(g, p);
      if (text === null) continue;
      // (changes of the editors' that the disk did not have yet: put where the file is now; one an editor deleted having
      // seen them, let go with it)
      const base = dirty.get(p), late = base !== undefined && (tr.local || to.has(p) || unseen(tr, files._map.get(p), drawings._map.get(p)));
      dirty.delete(p);
      g.entries.set(p, { text: late ? base : text, file: base === undefined || liveDrawing(p) ? was[p] : base, to: to.get(p) ?? null, apart: null, said: false });
      if (late) due.push([g, p]);
    }
    for (const x of removals) for (const e of x.entries.values()) { if (e.to && to.has(e.to)) e.to = to.get(e.to); if (e.apart && to.has(e.apart)) e.apart = to.get(e.apart); }
    if (g.entries.size) removals.push(g);
    removals = removals.slice(-REMOVALS_MAX);
  };
  // (once the change is told to all: a file it created is first written so)
  const onDone = () => { for (const [g, p] of due.splice(0)) settle(g, p); };
  // whether an editor's removal of a file was made without all that is in it
  const unseen = (tr, ...items) => {
    const has = i => i && ((!Y.isDeleted(tr.deleteSet, i.id) ? !i.deleted : !Y.isDeleted(seen, i.id)) || (i.content instanceof Y.ContentType && inside(i.content.type)));
    const inside = t => { for (let i = t._start; i; i = i.right) if (has(i)) return true; return [...t._map.values()].some(has); };
    return items.some(i => i?.content instanceof Y.ContentType && inside(i.content.type));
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
      for (const g of before) g.both.take(bytes, () => Y.applyUpdate(g.ghost, bytes, 'remote'));
      seen = Y.decodeUpdate(bytes).ds;
      apply();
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
    /** The document has the disk's texts (published from it, no change waiting). */
    synced() { for (const p of dirty.keys()) if (!liveDrawing(p)) dirty.delete(p); },
    /** The files with editors' changes the disk does not have yet, with their texts before them: [[path, text]]. */
    waiting: () => [...dirty],
    /** Whether an editor changed anything since the project is shared: a text that waits may be theirs, under another name too (#12008). */
    edited: () => edited,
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

// whether an update's text went into a text that is no longer in the document (collected as it came)
function droppedText(doc, bytes) {
  for (const s of Y.decodeUpdate(bytes).structs) {
    if (!(s instanceof Y.Item) || !(s.content instanceof Y.ContentString)) continue;
    const list = doc.store.clients.get(s.id.client);
    if (list && Y.getState(doc.store, s.id.client) > s.id.clock && list[Y.findIndexSS(list, s.id.clock)] instanceof Y.GC) return true;
  }
  return false;
}
