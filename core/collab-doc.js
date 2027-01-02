// A shared project as a Yjs document (#3180, #3181): one document per project, no subdocuments.
//   meta     Y.Map   version (this layout's), owner (their name), answers (true: this owner answers the editors' descriptions)
//   project  Y.Map   json: silinx.json as the API gives it (its fileTree left out); edit:<client>: the one an editor
//                    proposed, until the owner's next publishing answers it (#5064, #11495)
//   files    Y.Map   path -> Y.Text: every file of the project's tree, text only (the HDL, the constraints, the test
//                    benches, the C, the drawings' JSON), FILE_MAX at most each; build/ and hidden files never
//   drawings Y.Map   path -> Y.Map: the drawings edited live, each as a structure of its own (#3183,
//                    core/collab-model.js); their files' texts the owner's, written from it
//   versions Y.Map   the owner's versions, an editor's request of one (#5742, core/collab-versions.js)
// No other root (DOC_ROOTS, #3527): a follower leaves a room whose owner sends one, or whose bytes pass its limit.
// The owner's Silinx writes it (publishProject, putFile, ...), a follower's reads it (docProject, docFile). A text is
// changed by the parts of it that differ, so an update carries the edit only (and phase 2's editors, bound to
// the same Y.Text, need no other layout).
import * as Y from 'yjs';
import { gateFile, GateError } from './import-gate.js';
import { syncDrawings, drawingObjects, DRAWING_OBJECTS_MAX } from './collab-model.js';
import { updateRoots } from './collab-roots.js';
import { sharedPath, editablePath } from './collab-shared-paths.js';
import { withoutSerials } from './usb-id.js';
import { textSpans, spansOver } from './text-spans.js';

export { sharedPath, editablePath } from './collab-shared-paths.js';

const LAYOUT_VERSION = 1;
export const FILE_MAX = 1 << 20;

/** A new document (for the owner, or the copy a follower receives). */
export const projectDoc = () => new Y.Doc();

/** A Y.Text set to `text`, only the parts that differ replaced (core/text-spans.js: a pair of surrogates never split,
 *  #9378: Yjs makes half of an emoji a replacement character). */
export const setText = (yt, text) => putSpans(yt, textSpans(yt.toString(), text));
/** What `text` changed in `base`, made in a Y.Text the others changed since `base` too (core/text-spans.js spansOver): what they put
 *  there stays (#11983). */
export const mergeInto = (yt, base, text) => putSpans(yt, spansOver(base, text, yt.toString()));
function putSpans(yt, parts) {
  if (!parts.length) return false;
  yt.doc.transact(() => {
    for (const { at, del, ins } of parts.reverse()) { if (del) yt.delete(at, del); if (ins) yt.insert(at, ins); }
  });
  return true;
}

export const shareable = (path, text) => sharedPath(path) && typeof text === 'string' && text.length <= FILE_MAX;

/** An editor's text of a file, at the owner's, before it is written (#3355): through the import gate, as any file from
 *  outside (core/import-gate.js gateFile: its sizes, its content), the text to write; or a GateError, its `reason` the
 *  console's. */
export function gateEdit(path, text) {
  const f = gateFile(path, text);
  if (f.path !== path) throw new GateError(`${path}: not a file of the project`, { path, reason: 'not a file of the project' });
  return f.text;
}

const SPANS_MAX = 100;
/** An editor's change of an existing file's text (an error for a file an editor may not change, or too large): each part
 *  of it that differs (core/text-spans.js) replaced on its own (#9374: what lies between two of them left, where others
 *  may be typing), in updates of `part` characters inserted at most, so that each frame stays as small as a follower's
 *  must (core/collab-room.js; a pair of surrogates never split). */
export function editFile(doc, path, text, { part = 8192 } = {}) {
  const yt = doc.getMap('files').get(path);
  if (!editablePath(path) || !(yt instanceof Y.Text)) throw new Error(`${path}: not a text file of the project that an editor can change`);
  if (typeof text !== 'string' || text.length > FILE_MAX) throw new Error(`${path}: too large to share (${FILE_MAX >> 20} MB at most)`);
  const old = yt.toString();
  if (old === text) return false;
  // (from the end, so that a part's place is the old text's; the small ones together in an update)
  let ops = [], size = 0;
  const flush = () => { const now = ops; ops = []; size = 0; if (now.length) doc.transact(() => { for (const f of now) f(); }); };
  for (const { at, del, ins } of textSpans(old, text).reverse()) {
    if (ops.length && (size + ins.length > part || ops.length >= SPANS_MAX)) flush();
    if (del) ops.push(() => yt.delete(at, del));
    for (let i = 0; i < ins.length;) {
      let j = Math.min(ins.length, i + part);
      if (j < ins.length && /[\uD800-\uDBFF]/.test(ins[j - 1])) j--;
      const piece = ins.slice(i, j), to = at + i;
      if (size && size + piece.length > part) flush();
      ops.push(() => yt.insert(to, piece));
      size += piece.length;
      i = j;
    }
  }
  flush();
  return true;
}

// (the files the owner's side put in the document, by document: those the project shares, not what an editor sets there)
const shared = new WeakMap();
const sharedOf = doc => { if (!shared.has(doc)) shared.set(doc, new Set()); return shared.get(doc); };
/** Whether the owner shares the file `path` of its project: it put its text in the document. */
export const isShared = (doc, path) => sharedOf(doc).has(path);
/** A file an editor made, written to the owner's disk: shared from now on. */
export const noteShared = (doc, path) => { sharedOf(doc).add(path); };
// (the text of the owner's disk that each file's text here was last made from, #9516: published from it, saved, written)
const disks = new WeakMap();
/** The owner's disk's text of `path` that the document already has (undefined: not known). */
export const diskText = (doc, path) => disks.get(doc)?.get(path);
export const noteDisk = (doc, path, text) => { if (!disks.has(doc)) disks.set(doc, new Map()); disks.get(doc).set(path, text); };

/** A file's text in the document (a new path added; one that may not be shared, or too large, left out: false). shared
 *  false: an editor's text, not the owner's disk's: the file no more shared than it was (core/collab-late.js). */
export function putFile(doc, path, text, { shared: own = true, base = null } = {}) {
  text = withoutSerials(path, text);   // (a bench's boards with no serial number: this computer's, never a share's, #8232)
  if (!shareable(path, text)) { dropFile(doc, path); return false; }
  const files = doc.getMap('files');
  doc.transact(() => {
    let yt = files.get(path);
    if (!(yt instanceof Y.Text)) { yt = new Y.Text(); files.set(path, yt); }
    if (base === null || !yt.length) setText(yt, text); else mergeInto(yt, base, text);
  });
  if (own) noteShared(doc, path);
  return true;
}
export function dropFile(doc, path) { sharedOf(doc).delete(path); disks.get(doc)?.delete(path); const files = doc.getMap('files'); if (files.has(path)) files.delete(path); }
export function moveFile(doc, from, to) {
  const t = docFile(doc, from);
  doc.transact(() => { dropFile(doc, from); if (t !== null) putFile(doc, to, t); });
}
/** The project's silinx.json (as the API gives it, without its fileTree). */
export function putProject(doc, json) {
  const { fileTree, ...pj } = json || {};
  const s = JSON.stringify(pj);
  const m = doc.getMap('project');
  if (m.get('json') !== s) m.set('json', s);
}

// (an editor's own description, under a key only it sets: core/collab-files.js setDescription)
const EDIT_KEY = 'edit:';
export const editKey = doc => `${EDIT_KEY}${doc.clientID}`;
// (#11999: what that one was made from, under another prefix: an older owner's page takes every `edit:` key for a description)
const BASE_KEY = 'was:';
export const baseKey = doc => `${BASE_KEY}${doc.clientID}`;
/** The project's description as this participant has it, its JSON text (undefined: none yet): the one it proposed itself
 *  while the owner has not answered it (#11495: the owner's, published at the same time, may be the one the shared value keeps,
 *  though it is older than the proposal the owner then takes), else the shared one. An owner that answers none (an older Silinx's): the shared one. */
export function descriptionText(doc) {
  const m = doc.getMap('project'), own = doc.getMap('meta').get('answers') === true ? m.get(editKey(doc)) : undefined;
  return typeof own === 'string' ? own : m.get('json');
}

/** The whole project into the document: { project, files: { path: text } }; the files no longer in it removed; the
 *  drawings edited live (#3183) from their files, each one's change since `bases` (path -> text, kept up to date: the
 *  owner's, core/collab-model.js syncDrawings). `unsaved`: the files whose text here has the owner's typing, not on the
 *  disk yet (#9491): their text here kept. `merged(path)`: a file whose text here may have an editor's change not written yet: what
 *  changed on the disk is put into it (#11985). What the editors proposed of the description is answered by it: each one
 *  received was written, or refused, before the disk was read: with one received since, that read is not published
 *  (core/collab-files.js editQueue's fresh()). */
export function publishProject(doc, { project, files, owner = '', bases = new Map(), unsaved = new Set(), merged = () => false }) {
  files = Object.fromEntries(Object.entries(files).map(([p, t]) => [p, withoutSerials(p, t)]));   // (#8232)
  doc.transact(() => {
    const meta = doc.getMap('meta');
    if (meta.get('version') !== LAYOUT_VERSION) meta.set('version', LAYOUT_VERSION);
    if (meta.get('owner') !== owner) meta.set('owner', owner);
    if (meta.get('answers') !== true) meta.set('answers', true);
    putProject(doc, project);
    const pj = doc.getMap('project');
    for (const k of [...pj.keys()]) if (k.startsWith(EDIT_KEY) || k.startsWith(BASE_KEY)) pj.delete(k);
    for (const [p, t] of Object.entries(files)) if ((!unsaved.has(p) || docFile(doc, p) === null) && putFile(doc, p, t, { base: merged(p) ? diskText(doc, p) ?? null : null })) noteDisk(doc, p, t);
    for (const p of [...doc.getMap('files').keys()]) if (!Object.hasOwn(files, p) || !shareable(p, files[p])) dropFile(doc, p);
    syncDrawings(doc, Object.fromEntries(Object.entries(files).filter(([p, t]) => shareable(p, t))), bases);
  });
}

/** What a follower takes of a room (#3361: the owner may be hostile): its files, their total size (characters; the
 *  document's encoded size too, its bytes, #3527). */
export const FOLLOW_LIMITS = Object.freeze({ files: 5000, total: 64 << 20, objects: DRAWING_OBJECTS_MAX });

const size = n => (n >= 1 << 20 ? `${Math.ceil(n / (1 << 20))} MB` : `${Math.ceil(n / 1024)} KB`);

/** Why a followed document is past what a follower takes (null: it is not); its bytes: docMeter. */
export function docTooLarge(doc, limits = FOLLOW_LIMITS) {
  const files = doc.getMap('files');
  if (files.size > limits.files) return `the shared project has more files than a follower takes (${files.size}, at most ${limits.files})`;
  let total = 0;
  for (const yt of files.values()) total += yt instanceof Y.Text ? yt.length : 0;
  if (total > limits.total) return `the shared project is larger than a follower takes (${size(total)}, at most ${size(limits.total)})`;
  const objects = drawingObjects(doc);
  if (objects > (limits.objects ?? DRAWING_OBJECTS_MAX)) return `the shared project's drawings hold more objects than a follower takes (${objects}, at most ${limits.objects ?? DRAWING_OBJECTS_MAX})`;
  return null;
}

/** The parts of a shared project's document (#3527): a root of any other name is no part of one. An editor's edit
 *  changes the files, the drawings and the project's description (#4418: its sources, its top, its settings; the owner
 *  takes it as core/collab-files.js editorDescription does), and asks for a version saved or restored (#5742: the
 *  owner's versions, core/collab-versions.js), never its meta. */
export const DOC_ROOTS = Object.freeze(['meta', 'project', 'files', 'drawings', 'versions']);
export const EDIT_ROOTS = Object.freeze(['project', 'files', 'drawings', 'versions']);
const rootName = n => JSON.stringify(String(n).slice(0, 64));

/** The bytes a document holds (#3527), whatever they are (every root, values that are no text, the updates waiting for
 *  others): its encoded size, measured again only when what came since (the updates received, counted with add(), and
 *  its own changes) may take it past a maximum. */
export function docMeter(doc) {
  let measured = Y.encodeStateAsUpdate(doc).length, since = 0;
  const own = (u, origin) => { if (origin !== 'remote') since += u.length; };
  doc.on('update', own);
  const measure = () => { measured = Y.encodeStateAsUpdate(doc).length; since = 0; return measured; };
  return {
    /** `n` bytes received (applied, or waiting for the updates they follow). */
    add: n => { since += n; },
    /** Why the document, with `n` bytes more, is past `max` (null: it is not). */
    over: (max, n = 0) => (measured + since + n <= max || measure() + n <= max ? null
      : `the shared project is larger than a follower takes (${size(measured + n)}, at most ${size(max)})`),
    stop: () => doc.off('update', own),
  };
}

// the first root outside `roots` that an update changes (undefined: none; null: it does not decode); `strict`: what it
// refers to that the document does not have yet counted as outside
function rootOutside(doc, bytes, roots, strict) {
  const r = updateRoots(doc, bytes);
  if (!r) return null;
  const out = [...r.roots].find(n => !roots.includes(n));
  return out ?? (strict && r.unknown ? '' : undefined);
}

/** Why an update the owner sent is past what a follower takes (#3527): it changes a root of no shared project's (null:
 *  it does not). */
export function updateOutside(doc, bytes) {
  const r = rootOutside(doc, bytes, DOC_ROOTS, false);
  return r === null ? 'an update of the shared project that does not decode' : r === undefined ? null : `the shared project holds a part that no shared project has (${rootName(r)})`;
}

/** editOutside's answer for an edit that builds on another's not come yet (core/collab-held.js). */
export const MISSING = 'it builds on changes the owner does not have';

/** Why an editor's edit (a Yjs update) is refused before it is applied (#3527): it changes a part of the document that
 *  an editor does not, or builds on changes the owner does not have (null: it does not). */
export function editOutside(doc, bytes) {
  const r = rootOutside(doc, bytes, EDIT_ROOTS, true);
  if (r === null) return 'it is not an update of the document';
  if (r === '') return MISSING;
  return r === undefined ? null : `it changes a part of the document that an editor does not (${rootName(r)})`;
}

/** A followed file's text through the import gate (#3361), as any file from outside: { text } (null: not in the
 *  project), or { reason } it is not shown (its size, a NUL byte, an HTML page, an XML DTD, ...). */
export function gatedDocFile(doc, path) {
  const text = docFile(doc, path);
  if (text === null) return { text: null };
  if (text.length > FILE_MAX) return { reason: `file larger than ${FILE_MAX >> 20} MB` };
  try {
    const f = gateFile(path, text);
    return f.path === path ? { text: f.text } : { reason: 'not a file of the project' };
  } catch (e) {
    if (e instanceof GateError) return { reason: e.reason || e.message };
    throw e;
  }
}

/** A file's text (null: not in the project). */
export function docFile(doc, path) {
  if (!sharedPath(path)) return null;
  const yt = doc.getMap('files').get(path);
  return yt instanceof Y.Text ? yt.toString() : null;
}

/** The project the document holds: { version, owner, project (null: none yet), fileTree (sorted) }. */
export function docProject(doc) {
  const meta = doc.getMap('meta');
  let project = null;
  try { project = JSON.parse(descriptionText(doc) ?? 'null'); } catch { /* not received yet */ }
  if (project !== null && (typeof project !== 'object' || Array.isArray(project))) project = null;
  const fileTree = [...doc.getMap('files').keys()].filter(sharedPath).sort();
  return { version: meta.get('version') ?? null, owner: String(meta.get('owner') ?? ''), project, fileTree };
}

/** A file's text before a transaction that changed it, or took it out of the document (read in its `afterTransaction`,
 *  before Yjs collects what it deleted). */
export function textBefore(tr, yt) {
  let s = '';
  for (let i = yt._start; i; i = i.right) {
    if (!(i.content instanceof Y.ContentString) || i.id.clock >= (tr.beforeState.get(i.id.client) ?? 0)) continue;
    if (!i.deleted || Y.isDeleted(tr.deleteSet, i.id)) s += i.content.str;
  }
  return s;
}

/** What each update received changes (the follower's page reloads it, as #2843's changes on disk): onChange({ changes:
 *  [{ path, kind: 'created' | 'changed' | 'deleted' }], renames (#9377: [from, to] of a file taken out and one put in
 *  with its text in the same change; when there is one), project (its silinx.json changed), description (#5064: the one an
 *  editor proposed in it, its JSON text, when it did) }). inOrder (#4110: an
 *  asynchronous onChange, the owner's writes of an editor's changes): each call once the one before has ended, so an
 *  earlier change's write never finishes after a later one's. Returns the unwatch. */
export function watchDoc(doc, onChange, { inOrder = false } = {}) {
  if (inOrder) {
    let chain = Promise.resolve();
    const call = onChange;
    onChange = ev => { chain = chain.then(() => call(ev)).catch(() => { /* the next change */ }); };
  }
  const files = doc.getMap('files'), project = doc.getMap('project');
  const known = new Set(files.keys());
  const fn = tr => {
    // (this page's own: only what it took off, so that one made again under that name is a new one, #12153; what it makes stays unknown:
    // another's made at the same moment under its name is a new one too, #12139)
    if (tr.local) { for (const p of tr.changed.get(files) ?? []) if (!files.has(p)) known.delete(p); return; }
    const changes = new Map();
    for (const [type, keys] of tr.changed) {
      if (type === files) for (const p of keys) if (p !== null) changes.set(p, files.has(p) ? (known.has(p) ? 'changed' : 'created') : 'deleted');
      if (type instanceof Y.Text && type.parent === files) { const p = type._item?.parentSub; if (p && !changes.has(p)) changes.set(p, 'changed'); }
    }
    for (const [p, k] of changes) { if (k === 'deleted') known.delete(p); else known.add(p); }
    const list = [...changes].filter(([p]) => sharedPath(p)).map(([path, kind]) => ({ path, kind })).sort((x, y) => x.path.localeCompare(y.path));
    const pj = tr.changed.has(project);
    // (#5064: the description an editor proposed in this change, under its own key: core/collab-files.js setDescription)
    const own = pj ? [...tr.changed.get(project)].filter(k => typeof k === 'string' && k.startsWith(EDIT_KEY)).map(k => ({ who: k, text: project.get(k), was: project.get(BASE_KEY + k.slice(EDIT_KEY.length)) })).filter(v => typeof v.text === 'string') : [];
    // (a Y.Map keeps the item of a key taken out, its content until it is collected)
    const made = list.filter(c => c.kind === 'created'), renames = [];
    for (const { path: from } of made.length ? list.filter(c => c.kind === 'deleted') : []) {
      const yt = files._map.get(from)?.content?.type, text = yt instanceof Y.Text ? textBefore(tr, yt) : null;
      const same = made.filter(c => !renames.some(r => r[1] === c.path) && docFile(doc, c.path) === text), name = from.split('/').at(-1);
      const to = same.find(c => c.path.split('/').at(-1) === name) ?? same[0];
      if (to) renames.push([from, to.path]);
    }
    if (list.length || pj) onChange({ changes: list, ...(renames.length ? { renames } : {}), project: pj, ...(own.length ? { description: own.at(-1).text, proposals: own } : {}) });
  };
  doc.on('afterTransaction', fn);
  return () => doc.off('afterTransaction', fn);
}
