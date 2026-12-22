// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An editor's change of a text file, written on the owner's disk when another program (a Git pull, an editor outside
// Silinx) may have changed the file there meanwhile, the shared document not having it yet (#9516): a write of the
// document's whole text would take that change back. The disk's text is read first; not the one the document was made
// from (core/collab-doc.js diskText), the two are merged by their lines, in the document and on the disk; both in the
// same lines, the disk's stays and the document's goes to a file of its own, <name>.late.<ext>, as a late change does.
import { docFile, editFile, putFile, gateEdit, diskText, noteDisk } from './collab-doc.js';
import { liveDrawing } from './collab-kinds.js';
import { withoutSerials } from './usb-id.js';
import { latePath } from './collab-late.js';
import { mergeText } from './text-merge.js';
import { shown, textTag } from './text-tag.js';

const TRIES = 5;   // (the file changed again between its read and its write)

/** `mine`, the document's text of `path`, with what another program changed in the file since the document had it (`now`,
 *  the disk's text): `mine` itself where nothing did; null: both in the same lines, or a drawing. */
export function withDisk(doc, path, mine, now) {
  const base = diskText(doc, path);
  now = withoutSerials(path, now);   // (a bench's boards' serial numbers: never shared, #8232)
  if (base === undefined || shown(now) === shown(base) || shown(now) === shown(mine)) return mine;
  return liveDrawing(path) ? null : mergeText(base, mine, now).text;
}

/** The document's text of `path` onto the disk. store { text(path), write(path, text, { ifMatch }) (a 412 when the file is
 *  no longer the text of that tag), untrust(), held(path, clash) (where it has it: whether the owner chooses, now or next,
 *  which version of the file to keep; clash: both in the same lines) }; has(path): a path taken. Returns { text } (the
 *  disk's now), with { apart }: the document's text put in the document under that path, still to be written; or
 *  { gone }: no such file; or { held }: not written, the owner's choice writes it. */
export async function overDisk(doc, path, store, { warn = () => {}, has = () => false } = {}) {
  for (let n = 1; ; n++) {
    let raw;
    try { raw = await store.text(path); } catch (e) { if (e.status === 404) return { gone: true }; throw e; }
    const mine = docFile(doc, path), now = withoutSerials(path, raw);
    if (mine === null) return { gone: true };   // (deleted since: its own change)
    gateEdit(path, mine);   // (refused: undone, before the owner's own save, which has no gate, may take it)
    const text = withDisk(doc, path, mine, now);
    if (text !== mine && store.held?.(path, text === null)) { await store.untrust(); return { held: true }; }
    if (text === null) {
      const apart = latePath(path, has);
      if (!putFile(doc, apart, mine)) throw new Error('too large to be kept apart');
      editFile(doc, path, now);
      noteDisk(doc, path, now);
      warn(`${path}: an editor's change, in the same lines as another program's, is kept in ${apart}`);
      return { text: now, apart };
    }
    const gated = gateEdit(path, text);
    if (text !== mine) { editFile(doc, path, text); noteDisk(doc, path, now); }
    await store.untrust();
    try { await store.write(path, gated, { ifMatch: textTag(raw) }); } catch (e) {
      if (e.status === 412 && n < TRIES) continue;
      throw e;
    }
    noteDisk(doc, path, gated);
    return { text: gated };
  }
}
