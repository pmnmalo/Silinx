// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The open documents of the files a project command wrote (#7541): web/js/history.js records each command's files, and
// once it ends an open document with no changes of its own that no longer shows its file is shown it again: a text
// editor's text set, a drawing opened again from its file (a bench rewritten by Move to Library, while it is open). Its
// own save is no change (the text it last read or wrote, its diskTag); a document with changes of its own is left as it
// is. The changes made outside the page: web/js/project-watch.js.
import { api } from './api.js';
import { S, activateDoc, closeDoc, flushDoc, openFile, setDirty } from './app.js';
import { projectSaved } from './design.js';
import { docsState } from './state-docs.js';
import { saveOver, textTag } from '/core/text-tag.js';
import { isStimulusFile } from '/core/bench-stimulus-file.js';
import { commandWrote, noticed } from './project-watch.js';
import { sharedLive } from './collab-state.js';
import { filesState } from './state-files.js';
import { appLog as log } from './console.js';

// (a document's file: its path, or a drawing's in its id, as app.js's docPath)
const docPath = d => d.path || (/^(file|sch|asm|tt|fsm|pn|circ|regs):/.test(String(d.id || '')) ? String(d.id).replace(/^[a-z]+:/, '') : null);

// (a save on its way as an editor of the shared project renames or deletes its file: not written, what the document has is put where the
// file is as it closes, web/js/collab-share.js, #12231)
const WENT = new Error('its file went');

/** A text editor's save (#9328), a drawing's, a symbol's, an exercise's and I/O Pin Planning's (#9329; `d.had`: its file's
 *  text as last read or saved): `text` written over the text its editor had only, as a bench's is (#5915). Changed on the
 *  disk by another program and not told yet: not written, told now, which to keep asked (web/js/project-watch.js). keep: the
 *  user chose the editor's (saveOver's: over which text). Whether it was written. */
export async function saveText(d, path, text, { keep = null } = {}) {
  const name = S.project.name, had = d.editor ? d.editor.cleanText() : d.had ?? null;
  const found = await saveOver({
    // (no file: deleted; any other error: the save's, tried again)
    // (this page's project saves done first, failed or not: they may write the bench too, #9474)
    read: () => projectSaved().catch(() => {}).then(() => api.readFile(name, path)).catch(e => { if (e.status === 404 || /^file '.*' not found$/.test(e.message)) return null; throw e; }),
    write: (t, opts) => { if (d._went) throw WENT; return api.writeFile(name, path, t, opts); },
    own: () => api.ownTag?.(name, path, had) ?? null,
    sent: () => api.ownSent?.(name, path),   // (#11393)
    had, text, keep,
  }).catch(e => { if (e !== WENT) throw e; return WENT; });
  if (found === WENT) return false;
  if (found) noticed(name, path, found); else if (!d.editor) d.had = text;
  return !found;
}

/** The open stimulus files saved, before a device or a terminal they name is renamed in them (#10016): an Error when one
 *  cannot be. */
export async function saveStimuli() {
  for (const d of docsState.docs.filter(x => isStimulusFile(docPath(x)))) if (!await flushDoc(d)) throw new Error(`${docPath(d)} is not saved`);
}

/** The open bench `d` (its file `path`) made as its file is now, on the disk, when its devices' languages alone changed (an Undo or a Redo of
 *  Change Language, #11714): in place, each step of its own Undo with them (core/device-language.js languageChange). Whether it was. */
export async function languageFollowed(d, path) {
  const { languageChange } = await import('/core/device-language.js'), from = d.had, name = S.project?.name;
  const to = await api.readFile(name, path).catch(() => null), change = typeof from === 'string' && to != null ? languageChange(from, to) : null;
  if (!change || d.dirty || d.closed) return false;
  await d.rewritten(async () => ({ from, to, change }));
  return true;
}

// what was `made` ('by the command'…) in the file `path` (`text`; null: deleted) of the document `d`, edited since: joined with a source's
// text where the two are apart (#11868); else which to keep asked (#11863)
async function underEdit(d, path, text, made) {
  if (typeof text === 'string' && isSource(d)) {
    const { joinWritten } = await import('./join-written.js');
    if (d.closed || S.project?.name !== d.project) return;
    const r = joinWritten(d.editor, text);
    if (r === 'joined') log(`${path}: what was changed ${made} was joined with the text being typed, not saved yet.`, 'info');
    if (r) return;
  } else if (typeof text === 'string' && (d.editor ? [d.editor.getValue(), d.editor.cleanText()].includes(text) : seenTag(d) === textTag(text))) return;
  commandWrote(d.project, [{ path, kind: text === null ? 'deleted' : 'changed' }], made);
}
// a drawing's file, as its editor last read or wrote it
const seenTag = d => d.diskTag?.() ?? (typeof d.had === 'string' ? textTag(d.had) : null);
// (a project shared live: its sharing joins the texts itself)
const isSource = d => !!d.editor && !d.editor.readOnly?.() && !sharedLive();

/** The files `paths` that an Undo, a Redo or a command wrote while their open documents were edited: underEdit, each. */
export async function writtenUnder(paths, made) {
  for (const d of docsState.docs.filter(x => paths.includes(docPath(x)) && x.dirty)) {
    const p = docPath(d), there = (filesState.diskTree || []).includes(p), text = there ? await api.readFile(d.project, p).catch(() => undefined) : null;
    if (text !== undefined && !d.closed && d.dirty) await underEdit(d, p, text, made);
  }
}

/** The open documents of `paths` (a command's files) shown what is on disk now, those with no changes of their own; one edited meanwhile
 *  kept (underEdit), one edited since before the command ended too; in a project shared live, left to its sharing. */
export async function followWritten(paths) {
  const front = docsState.active;
  for (const d of [...docsState.docs]) {
    const p = docPath(d);
    if (!p || !paths.includes(p) || (d.dirty && sharedLive()) || d._saving || !S.project) continue;
    const edits = d._edits;
    let text;
    try { text = await api.readFile(S.project.name, p); } catch { continue; }
    if (d.closed || S.project?.name !== d.project) continue;   // (its project left meanwhile, #9391)
    if (d.dirty || d._edits !== edits) { if (d.dirty) await underEdit(d, p, text, 'by the command'); continue; }
    if (d.editor && !d.editor.readOnly?.()) {
      if (d.editor.getValue() !== text) { d.editor.setValue(text); d.editor.markClean(); setDirty(d, false); }
    } else if (d.diskTag && d.diskTag() !== textTag(text)) {
      // (a drawing: opened again from its file, the one in front kept)
      await closeDoc(d);
      await openFile(p);
    }
  }
  if (front && docsState.active !== front && docsState.docs.includes(front)) activateDoc(front);
}
