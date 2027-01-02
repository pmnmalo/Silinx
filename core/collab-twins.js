// Two people who each make a file of one name, neither having seen the other's (#12139): in the shared document
// (core/collab-doc.js) one of the two stays under the name, whichever Yjs keeps, and the other is gone, unsaid. The first
// to reach the owner keeps the name; the later one is an editor's, kept whole beside it, <name>.late.<ext>
// (core/collab-late.js, which asks here at each editor's change).
import * as Y from 'yjs';
import { textBefore } from './collab-doc.js';

/** The files an editor's change puts under the name of another that it had not seen: [{ path, text (its own), first (the
 *  text of the one that was there), stays (the document keeps the editor's) }]. Read in the transaction's
 *  `afterTransaction`, before Yjs collects what it deleted. seen: what the change itself deletes (the file that was
 *  there, when its author had it). */
export function twinsOf(tr, files, seen) {
  const out = [];
  const isNew = i => i.id.clock >= (tr.beforeState.get(i.id.client) ?? 0), dropped = i => Y.isDeleted(seen, i.id);
  for (const path of tr.changed.get(files) ?? []) {
    if (path === null) continue;
    const chain = [];
    for (let i = files._map.get(path); i; i = i.left) chain.push(i);
    const was = chain.find(i => !isNew(i) && (!i.deleted || Y.isDeleted(tr.deleteSet, i.id)) && i.content.type instanceof Y.Text);
    const its = chain.find(i => isNew(i) && !dropped(i) && i.content.type instanceof Y.Text);
    if (!was || !its || dropped(was)) continue;
    const text = textOf(its.content.type, seen), first = textBefore(tr, was.content.type);
    if (text !== first) out.push({ path, text, first, stays: files._map.get(path) === its });
  }
  return out;
}

// a new text as its author made it: what the document took out with it stays in, what the author deleted does not
function textOf(yt, seen) {
  let s = '';
  for (let i = yt._start; i; i = i.right) {
    if (!(i.content instanceof Y.ContentString)) continue;
    for (let k = 0; k < i.length; k++) if (!Y.isDeleted(seen, { client: i.id.client, clock: i.id.clock + k })) s += i.content.str[k];
  }
  return s;
}
