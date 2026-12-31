// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the owner of a shared project had not written on its disk yet when its page is loaded again (#12008): the shared document its
// page keeps (core/collab-resume.js) has it, the disk has not. Kept with it, it is taken up where it was, through the same checks;
// the disk's texts put over the document would take it off for everyone, as another program's change does.
//   waitingOf(doc, { events, dirty, refused, sent, bases }) -> what is kept: { events, disks, dirty, refused, sent }
//   waitingRead(w) -> it, checked when read back (null: not one)
//   takeUp(doc, files, w, { bases, editable }) -> what is still to be done: { events, texts, own, drawings, ownDrawings, refused }
import * as Y from 'yjs';
import { docFile, diskText, noteDisk, noteShared, sharedPath, FILE_MAX } from './collab-doc.js';
import { drawingModel, drawingText, sameDrawing, syncDrawing, withView } from './collab-model.js';
import { liveDrawing } from './drawing-kinds.js';
import { withoutSerials } from './usb-id.js';

const pathsOf = events => events.flatMap(e => [...e.changes.map(c => c.path), ...(e.renames ?? []).flat()]);

/** events: the editors' changes received and not dealt with (core/collab-files.js editQueue waiting()); dirty: [path, its text before
 *  the editors' changes the disk has not] (core/collab-late.js waiting()); refused: the paths to be put back as the disk has them; sent: path -> the
 *  last texts of it whose write was asked for, whose answer may never come; bases: the drawings' texts of the disk. */
export function waitingOf(doc, { edited = true, events = [], dirty = [], refused = [], sent = new Map(), bases = new Map() } = {}) {
  const disks = [], kept = [];
  for (const p of new Set([...doc.getMap('files').keys(), ...pathsOf(events)])) {
    const disk = diskText(doc, p) ?? null;
    if (!liveDrawing(p) && docFile(doc, p) !== disk) disks.push([p, disk]);
  }
  for (const [p, texts] of sent) {
    const l = texts.filter(t => t !== (liveDrawing(p) ? bases.get(p) : diskText(doc, p)) && (liveDrawing(p) || t !== docFile(doc, p)));
    if (l.length) kept.push([p, l]);
  }
  return { edited, events, disks, dirty: [...dirty], refused: [...refused], sent: kept };
}

const isPath = p => typeof p === 'string' && p.length <= 1000;
const isText = t => typeof t === 'string';
const listOf = (l, ok) => Array.isArray(l) && l.every(ok);
const isEvent = e => !!e && listOf(e.changes, c => isPath(c?.path) && ['created', 'changed', 'deleted'].includes(c.kind))
  && (e.renames === undefined || listOf(e.renames, r => Array.isArray(r) && r.length === 2 && r.every(isPath)))
  && (e.description === undefined || isText(e.description));
/** What was kept, read back (null: none, or not one). */
export function waitingRead(w) {
  const pair = ok => l => listOf(l, x => Array.isArray(x) && isPath(x[0]) && ok(x[1]));
  return w && typeof w === 'object' && typeof w.edited === 'boolean' && listOf(w.events, isEvent) && pair(t => t === null || isText(t))(w.disks) && pair(isText)(w.dirty) && listOf(w.refused, isPath)
    && pair(l => listOf(l, isText))(w.sent) ? w : null;
}

// a drawing's text without its fields that hold nothing: an editor that opens it writes them (a transition's outputs: {}), a change of no one's
const bare = text => { try { return JSON.stringify(JSON.parse(text), (_k, v) => (v === '' || (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) ? undefined : v)); } catch { return text; } };

// a drawing's text as its shared structure gives it, the fields its file leaves out filled in
const filled = (path, text) => { const doc = new Y.Doc(); syncDrawing(doc, path, text, new Map()); const m = drawingModel(doc, path); return m ? drawingText(path, withView(path, m.model, text)) : text; };

/** The document `doc`, its page loaded again, as it was before: what its disk had is known again, and what is on it now (`files`: path ->
 *  text) of what was asked to be written. Returns what is still to be done: events, for the queue, those done meanwhile
 *  left out; texts: the files an editor changed; own: those only the owner changed, not saved; drawings, ownDrawings: the same;
 *  refused; edited: whether an editor changed anything (own and ownDrawings may be theirs then: written as an editor's change is, the
 *  project untrusted; not known: so); pending: an editor's
 *  change was not known to be on the disk. editable(path): a text that may be changed here. */
export function takeUp(doc, files, w, { bases = new Map(), editable = () => true } = {}) {
  w = w ?? { edited: true, events: [], disks: [], dirty: [], refused: [], sent: [] };
  files = new Map(Object.entries(files).map(([p, t]) => [p, withoutSerials(p, t)]));
  const disks = new Map(w.disks), sent = new Map(w.sent), dirty = new Map(w.dirty), refused = new Set(w.refused);
  const made = new Set(w.events.flatMap(e => e.changes.filter(c => c.kind === 'created').map(c => c.path)));
  const shareable = p => files.has(p) && sharedPath(p) && files.get(p).length <= FILE_MAX;
  // (a text of this page's, written though its answer never came: the disk's, not another program's change)
  const ours = (p, from = p) => files.has(p) && [...(sent.get(from) ?? []), ...(sent.get(p) ?? [])].includes(files.get(p));
  for (const p of new Set([...doc.getMap('files').keys(), ...pathsOf(w.events)])) {
    const disk = ours(p) ? files.get(p) : disks.has(p) ? disks.get(p) : docFile(doc, p);
    if (disk !== null) noteDisk(doc, p, disk);
    if (shareable(p) && !made.has(p)) noteShared(doc, p);
  }
  for (const p of [...bases.keys()]) if (ours(p)) bases.set(p, files.get(p));
  const events = w.events.map(e => {
    const done = (e.renames ?? []).filter(([from, to]) => !files.has(from) && shareable(to));   // (made before the page went)
    const renames = (e.renames ?? []).filter(r => !done.includes(r));
    const base = new Map(done.map(([from, to]) => [to, ours(to, from) ? files.get(to) : diskText(doc, from) ?? files.get(to)]));
    const changes = e.changes.filter(c => !done.some(r => r[0] === c.path)).map(c => {
      if (c.kind !== 'created' || !shareable(c.path)) return c;
      // (a file made before the page went; not known to be: what is there and the editor's are both kept, core/collab-disk.js)
      noteShared(doc, c.path);
      noteDisk(doc, c.path, base.get(c.path) ?? (ours(c.path) || files.get(c.path) === docFile(doc, c.path) ? files.get(c.path) : ''));
      return { path: c.path, kind: 'changed' };
    });
    return { ...e, changes, renames };
  });
  const inEvents = new Set(pathsOf(events));
  const waits = p => !inEvents.has(p) && !refused.has(p) && editable(p) && !liveDrawing(p) && docFile(doc, p) !== null && docFile(doc, p) !== diskText(doc, p);
  const texts = [...doc.getMap('files').keys()].filter(waits);
  const textOf = p => drawingText(p, withView(p, drawingModel(doc, p).model, bases.get(p)));
  const drawn = [...bases.keys()].filter(p => drawingModel(doc, p) && !sameDrawing(textOf(p), bases.get(p)));
  return {
    events, refused, edited: w.edited, pending: w.dirty.length > 0,
    texts: texts.filter(p => dirty.has(p)), own: texts.filter(p => !dirty.has(p) && files.has(p)),
    drawings: drawn.filter(p => dirty.has(p)), ownDrawings: drawn.filter(p => !dirty.has(p) && files.has(p) && bare(textOf(p)) !== bare(filled(p, bases.get(p)))),
  };
}
