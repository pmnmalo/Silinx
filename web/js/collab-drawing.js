// A shared project's drawings edited live (#3183, phase 3): an open drawing's editor bound to its structure in the
// project's document (core/collab-model.js), on the owner's page and on an editor's, as collab-bind.js binds a text
// editor to its Y.Text. The editor keeps its "model in, model out" interface:
// - each change it commits is pushed at once (putDrawing: what it changed since the model it last had, so that what the
//   others changed meanwhile is kept; its new objects' ids made its own);
// - the others' changes are applied in place (applyModel: its view, selection and tool kept), once a change under way
//   is done (a drag, a field being typed: busy());
// - each participant's own undo: a Y.UndoManager on the drawing's structure that tracks this binding's changes only, so
//   that Undo / Redo (the main toolbar's, the keys) undo this participant's changes, never the others';
// - a connection whose end another participant deleted (a transition to a state deleted at once) goes with it: taken
//   out of the structure and said in the console (nothing is changed silently); the editor's check runs on the merge.
//   bindDrawing(d, doc, path, { mine, say }) -> unbind()      keepDrawingsBound(bound, docs, doc, editable, opts)
import * as Y from 'yjs';
import { putDrawing, drawingModel, drawingMap, pruneDrawing, sameModel, withView } from '/core/collab-model.js';
import { renameNotKept } from '/core/collab-shared.js';
import { editorOf, modelOf } from './collab-editor.js';

const RETRY_MS = 120, MERGE_MS = 1500;
// (a drawing's editor and its model: a module of their own, without Yjs, read at start-up, #8442)
export { editorOf, modelOf };
const same = sameModel;
// (the drawing of a document's file, as last read or saved)
const fileModel = d => { try { return JSON.parse(d.had); } catch { return null; } };

/** A drawing's editor (d: its document, its editor editorOf(d)) bound to its structure; first made the same, what
 *  was drawn and is not saved into the structure, then the structure's into the editor (mine: the owner's). say(text):
 *  a line of the console (a connection removed with what it connected); accept(model): whether a merged model is shown
 *  (an editor's page: through the import gate). Returns { unbind(), flush() } (null: nothing to bind, no structure yet). */
function bindDrawing(d, doc, path, { mine = false, say = () => {}, accept = () => true } = {}) {
  const ed = editorOf(d);
  if (!ed) return null;
  if (mine && !drawingMap(doc, path)) putDrawing(doc, path, modelOf(ed));
  const ymap = drawingMap(doc, path);
  if (!ymap) return null;
  const origin = { path }, prune = { prune: path };
  const um = new Y.UndoManager(ymap, { trackedOrigins: new Set([origin]), captureTimeout: MERGE_MS });
  // (drawn in the editor since its file was read or saved, before it was bound: put into the structure, what the others changed in
  // it since kept, #11983; nothing drawn: the disk's is the structure's)
  const base = d.dirty || ed.canUndo?.() ? fileModel(d) : null;   // (dirty: said a while after the change)
  const drawn = base && !same(base, modelOf(ed)) ? putDrawing(doc, path, modelOf(ed), { base, client: doc.clientID, origin, apart: true }).renamed : null;
  let last = null, lastKey = null, timer = null, closed = false;
  const told = new Set();
  // the structure's model into the editor (a connection left out pruned and said)
  const apply = ({ renamed = null, own = false } = {}) => {
    clearTimeout(timer);
    if (closed) return;
    if (ed.busy?.()) { timer = setTimeout(() => apply({ renamed, own }), RETRY_MS); return; }
    const r = drawingModel(doc, path);
    if (!r) return;
    for (const x of r.dropped) {
      if (told.has(x.id)) continue;
      told.add(x.id);
      say(`WARNING: ${path}: a ${x.coll === 'transitions' ? 'transition' : 'connection'} (${x.id}) removed with what it connected, deleted by another participant.`);
    }
    if (r.dropped.length) pruneDrawing(doc, path, prune);
    if (!accept(r.model, path)) return;
    last = r.model;
    // (its own wires' style kept: how each participant sees it, never shared, #4239)
    const m = withView(path, r.model, modelOf(ed));
    if (!same(m, modelOf(ed))) ed.applyModel(m, { renamed, mine: own });
  };
  const observer = (_events, tr) => { if (tr.origin !== origin && tr.origin !== prune) apply({ own: tr.origin === um }); };
  ymap.observeDeep(observer);
  ed.setShared({
    push(model, key) {
      if (closed) return;
      if (key === undefined || key !== lastKey) um.stopCapturing();
      lastKey = key ?? null;
      // (an editor's rename of a device that has files, #11688: the owner's side puts it back; said here too)
      const kept = mine ? null : renameNotKept(doc, path, last, model);
      if (kept) say(`WARNING: ${kept}.`);
      const { renamed } = putDrawing(doc, path, model, { base: last, client: doc.clientID, origin });
      last = drawingModel(doc, path)?.model ?? last;
      if (renamed.size || !same(withView(path, last, modelOf(ed)), modelOf(ed))) apply({ renamed });
    },
    undo: () => { um.undo(); },
    redo: () => { um.redo(); },
    canUndo: () => um.canUndo(),
    canRedo: () => um.canRedo(),
  });
  apply({ renamed: drawn });
  // (what its editor had of the structure as that one went, before what is drawn in it until it is unbound, #12287)
  const followed = () => (last ? structuredClone(withView(path, last, modelOf(ed))) : null);
  const drawings = doc.getMap('drawings'), went = ev => { if (ev.keysChanged.has(path) && drawingMap(doc, path) !== ymap) d.followed ??= followed(); };
  drawings.observe(went);
  const unbind = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    ymap.unobserveDeep(observer);
    drawings.unobserve(went);
    um.destroy();
    ed.setShared(null);
  };
  // what the editor has and did not say, put into the structure (a drawing given to it, `applyModel`, then saved, #11984); `last` is
  // what it was given last, so that what the others added since is not taken off
  const flush = () => {
    if (closed || !last || ed.busy?.() || same(withView(path, last, modelOf(ed)), modelOf(ed))) return;
    const { renamed } = putDrawing(doc, path, modelOf(ed), { base: last, client: doc.clientID, origin });
    apply({ renamed });
  };
  // (what was drawn here put again over the disk's, an editor's change put back: a step of its own, undone as any)
  const put = (model, base) => {
    um.stopCapturing();
    putDrawing(doc, path, model, { base, client: doc.clientID, origin });
    um.stopCapturing();
    apply();
  };
  return { unbind, flush, put, followed };
}

/** The open drawings kept bound, those `editable(path)` says, each to its structure (`bound`: d -> { ymap, unbind });
 *  one whose document closed, whose structure changed (the drawing put again) or that may no longer be edited,
 *  unbound. */
export function keepDrawingsBound(bound, docs, doc, editable, opts = {}) {
  for (const [d, b] of bound) if (!docs.includes(d) || drawingMap(doc, d.path) !== b.ymap || !editable(d.path) || !editorOf(d)) { d.followed ??= b.followed(); b.unbind(); bound.delete(d); d.liveBound = false; }
  for (const d of docs) {
    if (bound.has(d) || !d.path || !editorOf(d) || !editable(d.path) || !(opts.ready?.(d) ?? true)) continue;
    const b = bindDrawing(d, doc, d.path, opts);
    // (d.liveBound: its editor bound now, what it draws shared; the UI tests wait for it, as a text editor's, #6284)
    if (b) { bound.set(d, { ymap: drawingMap(doc, d.path), ...b }); d.followed = null; d.liveBound = true; }
  }
}
/** Every drawing unbound. */
export function unbindDrawings(bound) { for (const [d, b] of bound) { b.unbind(); d.liveBound = false; } bound.clear(); }
