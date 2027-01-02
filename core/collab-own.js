// What an editor typed inside a change that the owner of the shared project never had (#12003): their page, loaded again to take the project
// as the owner has it, has changes of its own that build on that one (Yjs: items whose neighbours or parent are not there), which nobody can
// put where they were. The words are put in a file beside (src/top.late.vhd), without the change not taken, whoever's that was; a drawing's
// change, of a part that is not there, is only said.
//   ownKept(doc, { mine, before }) -> { kept: [[path, apart]], left: [path], mine }: after `mine` (the editor's own changes) was applied to
//   `doc`, the project as its owner has it; `before`: the document that page had. null: every one of them found its place.
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import { latePath, apartText } from './collab-late.js';
import { putFile } from './collab-doc.js';

/** An update that takes `len` of a client's clock from `clock`, with nothing in it: what that client changed there is given up by everyone alike,
 *  and its next change never has the number of one that another page may have seen. */
function blank(client, clock, len) {
  const e = encoding.createEncoder();
  for (const n of [1, 1, client, clock]) encoding.writeVarUint(e, n);   // (one client, one struct, from there)
  encoding.writeUint8(e, 0);                                            // (a struct deleted for good, Yjs's GC)
  encoding.writeVarUint(e, len);
  encoding.writeVarUint(e, 0);                                          // (nothing deleted besides)
  return encoding.toUint8Array(e);
}

// the root and the path of what an item is part of
function placeOf(roots, item) {
  let it = item;
  while (it?.parent?._item) it = it.parent._item;
  const root = Object.keys(roots).find(n => roots[n] === it?.parent);
  return root ? [root, it.parentSub] : null;
}

export function ownKept(doc, { mine, before }) {
  const me = doc.clientID, from = Y.getState(doc.store, me), to = Y.parseUpdateMeta(mine).to.get(me) ?? 0;
  if (to <= from) return null;
  const was = new Y.Doc();
  const roots = { files: was.getMap('files'), drawings: was.getMap('drawings') };
  Y.applyUpdate(was, before);
  const here = Y.decodeStateVector(Y.encodeStateVector(doc));
  // (what of an item stays: its characters the owner has, this editor's own; an item may hold some of both)
  const stays = it => (it.id.client === me ? it.length : Math.max(0, Math.min(it.length, (here.get(it.id.client) ?? 0) - it.id.clock)));
  const texts = new Map(), left = new Set();
  for (const s of was.store.clients.get(me) ?? []) {
    if (s.id.clock + s.length <= from || s.deleted) continue;
    const at = placeOf(roots, s);
    if (!at) continue;
    const t = at[0] === 'files' ? roots.files.get(at[1]) : null;
    if (!(t instanceof Y.Text)) { left.add(at[1]); continue; }
    if (texts.has(at[1])) continue;
    let text = '';
    for (let it = t._start; it; it = it.right) if (!it.deleted && typeof it.content.str === 'string') text += it.content.str.slice(0, stays(it));
    texts.set(at[1], text);
  }
  was.destroy();
  doc.store.pendingStructs = null;
  doc.clientID = 0;   // (Yjs takes an update of its own number from outside as another page's, and changes its own)
  try { Y.applyUpdate(doc, blank(me, from, to - from), 'own'); } finally { doc.clientID = me; }
  const files = doc.getMap('files'), kept = [];
  for (const [path, text] of texts) {
    left.delete(path);
    const apart = latePath(path, p => files.has(p));
    if (putFile(doc, apart, apartText(path, text), { shared: false })) kept.push([path, apart]); else left.add(path);
  }
  // (its own changes as they are now, to be sent: the others' are the owner's already)
  const others = new Map([...Y.decodeStateVector(Y.encodeStateVector(doc))].filter(([c]) => c !== me));
  return { kept, left: [...left], mine: onlyOwn(doc, others, mine, here) };
}

// `doc`'s changes that `others` have not, with the deletions of `mine` alone, of what the owner has: the document's own list holds
// everyone's, which an editor may not send
function onlyOwn(doc, others, mine, here) {
  const all = Y.encodeStateAsUpdate(doc, Y.encodeStateVector(others)), none = Y.encodeStateAsUpdate(doc, Y.encodeStateVector(doc));   // (none: no change, one byte, then that list)
  const e = encoding.createEncoder(), gone = [];
  encoding.writeUint8Array(e, all.subarray(0, all.length - none.length + 1));
  for (const [client, ranges] of Y.decodeUpdate(mine).ds.clients) {
    const end = here.get(client) ?? 0, r = ranges.filter(d => d.clock < end).map(d => [d.clock, Math.min(d.len, end - d.clock)]);
    if (r.length) gone.push([client, r]);
  }
  encoding.writeVarUint(e, gone.length);
  for (const [client, r] of gone) for (const n of [client, r.length, ...r.flat()]) encoding.writeVarUint(e, n);
  return encoding.toUint8Array(e);
}
