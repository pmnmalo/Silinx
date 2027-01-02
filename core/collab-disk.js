// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An editor's change of a text file, written on the owner's disk when another program (a Git pull, an editor outside
// Silinx) may have changed the file there meanwhile, the shared document not having it yet (#9516): a write of the
// document's whole text would take that change back. The disk's text is read first; not the one the document was made
// from (core/collab-doc.js diskText), the two are merged by their lines, in the document and on the disk; both in the
// same lines, the disk's stays and the document's goes to a file of its own, <name>.late.<ext>, as a late change does. A
// drawing the same way (#9532), merged by its objects' fields.
import { docFile, editFile, putFile, gateEdit, diskText, noteDisk } from './collab-doc.js';
import { liveDrawing } from './drawing-kinds.js';
import { withoutSerials } from './usb-id.js';
import { latePath, bothChanged, apartText, mergedDrawing } from './collab-late.js';
import { drawingModel, drawingText, sameDrawing, syncDrawing, putDrawing } from './collab-model.js';
import { mergeText } from './text-merge.js';
import { shown, textTag } from './text-tag.js';

const TRIES = 5;   // (the file changed again between its read and its write)

// the file read (`read()`), its text no older than the one the document was last made from (`base()`): a save of the owner's
// that ended during the read may have written it after, and the older text would pass for another program's change; read again (#11389),
// with no limit: each new read needs another save that ended during it, so it ends at the owner's first pause, the change only waiting
async function readSince(base, read) {
  for (;;) {
    const was = base(), raw = await read();
    if (base() === was) return raw;
  }
}

/** Whether `text`, an editor's change just written in `path` over the text read, is what the file has last (#11391): the answer
 *  to that write may come after that to a save of the owner's written over it. store { saves(path) (how many of the owner's saves of the
 *  file have begun, where it has it: core/collab-files.js ownSaves), text(path) }; `n`: saves(path) before the text was read. None begun since:
 *  it is; else the file is read again, those saves ended. */
export async function wroteLast(path, text, n, store) {
  if (!store.saves || store.saves(path) === n) return true;
  try { return withoutSerials(path, await store.text(path)) === text; } catch { return false; }
}

/** `mine`, the document's text of `path`, with what another program changed in the file since the document had it (`now`,
 *  the disk's text): `mine` itself where nothing did; null: both in the same lines, or a drawing. */
export function withDisk(doc, path, mine, now) {
  const base = diskText(doc, path);
  now = withoutSerials(path, now);   // (a bench's boards' serial numbers: never shared, #8232)
  if (base === undefined || shown(now) === shown(base) || shown(now) === shown(mine)) return mine;
  return liveDrawing(path) ? mergedDrawing(path, base, mine, now) : mergeText(base, mine, now).text;
}

/** The document's text of `path` onto the disk. store { text(path), write(path, text, { ifMatch }) (a 412 when the file is
 *  no longer the text of that tag), saves(path) (wroteLast's), untrust(), held(path, clash) (where it has it: whether the owner chooses, now or next,
 *  which version of the file to keep; clash: both in the same lines) }; has(path): a path taken. Returns { text } (the
 *  disk's now), with { apart }: the document's text put in the document under that path, still to be written; or
 *  { gone }: no such file; or { held }: not written, the owner's choice writes it. */
export async function overDisk(doc, path, store, { warn = () => {}, has = () => false } = {}) {
  for (let n = 1; ; n++) {
    const n0 = store.saves?.(path);
    let raw;
    try { raw = await readSince(() => diskText(doc, path), () => store.text(path)); } catch (e) { if (e.status === 404) return { gone: true }; throw e; }
    const mine = docFile(doc, path), now = withoutSerials(path, raw);
    if (mine === null) return { gone: true };   // (deleted since: its own change)
    gateEdit(path, mine);   // (refused: undone, before the owner's own save, which has no gate, may take it)
    const text = withDisk(doc, path, mine, now);
    if (text !== mine && store.held?.(path, text === null)) { await store.untrust(); return { held: true }; }
    if (text === null) {
      const apart = latePath(path, has);
      if (!putFile(doc, apart, mine, { shared: false })) throw new Error('too large to be kept apart');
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
    if (await wroteLast(path, gated, n0, store)) noteDisk(doc, path, gated);   // (else as the owner's save noted it)
    return { text: gated };
  }
}

const parsed = t => { try { const m = JSON.parse(t); return m && typeof m === 'object' && !Array.isArray(m) ? m : null; } catch { return null; } };
/** A drawing edited live, before the shared structure of `path` is written on the disk: what another program changed in
 *  its file since `bases` (path -> the text last put or written, kept up to date) put into the structure, by its objects.
 *  store { text(path) }; has(path), warn(text): overDisk's. Returns { ifMatch } (the tag of the text read, for the write),
 *  with { without } (the shared one's text before, where another program's change was put into it), { apart } when both changed the same part, or the file is no drawing now: the structure is the disk's, the
 *  editors' drawing in the document under that path, still to be written; or { gone }: no such file. */
export async function drawingFromDisk(doc, path, store, bases, { warn = () => {}, has = () => false } = {}) {
  let raw;
  try { raw = await readSince(() => bases.get(path), () => store.text(path)); } catch (e) { if (e.status === 404) return { gone: true }; throw e; }
  const mine = drawingModel(doc, path)?.model, now = withoutSerials(path, raw), base = withoutSerials(path, bases.get(path)), ifMatch = textTag(raw);
  if (!mine || base === undefined || now === base || sameDrawing(now, base)) return { ifMatch };
  const theirs = parsed(now), was = parsed(base);
  if (theirs && was && !bothChanged(path, was, mine, theirs)) { const without = drawingText(path, mine); syncDrawing(doc, path, now, bases); return { ifMatch, without }; }
  const apart = latePath(path, has);
  if (!putFile(doc, apart, apartText(path, drawingText(path, mine)), { shared: false })) throw new Error('too large to be kept apart');
  if (theirs) { putDrawing(doc, path, theirs); bases.set(path, now); } else syncDrawing(doc, path, now, bases);
  putFile(doc, path, now);
  warn(`${path}: an editor's change, of what another program changed too, is kept in ${apart}`);
  return { ifMatch, apart };
}

/** `write(ifMatch)`: a file's write over the text of that tag only, made again from the file as it is now, a few times,
 *  when it is no longer that text (a 412). `read()`: what says the tag ({ ifMatch }); any other answer is returned. */
export async function overRead(read, write) {
  for (let n = 1; ; n++) {
    const r = await read();
    if (r.gone || r.apart) return r;
    try { return await write(r.ifMatch); } catch (e) { if (e.status !== 412 || n === TRIES) throw e; }
  }
}
