// I/O Pin Planning's constraints file followed (#5788): its views and the file one model. Opened, the file's text
// editor's text is read (its edits not saved yet too, not the disk's); saved by that editor in the page
// (`silinx:doc-saved`, web/js/app.js flushDoc: the page's own writes are not told by project-watch.js), the model is
// read again from it; changed outside the page (the MCP server, another program, a live share's owner), the planner's
// document is reloaded as a text editor's (web/js/project-watch.js: its `fileOf` and `fileText`, a conflict asked).
import { app, setDirty } from './app.js';
import { logError } from './console.js';
import { writeEdited } from '/core/constraints-edit.js';

/**
 * ctx: { doc (the planner's document), file() (its constraints file), text() (the text it would save), reload(text) (the
 * model read again from a text) }. Returns { openText() (the file's text editor's text, null with none open), doc (the
 * document's fileOf and fileText, for project-watch.js), destroy() }.
 */
export function followPinFile({ doc, file, text, reload }) {
  const editorOf = () => (file() ? app.findDoc(`file:${file()}`)?.editor : null);
  const onSaved = (e) => {
    const d = e.detail?.doc;
    if (!d || d === doc || doc.closed || !file() || d.id !== `file:${file()}` || !d.editor) return;
    doc.had = d.editor.getValue();
    reload(doc.had);
    setDirty(doc, false);
  };
  addEventListener('silinx:doc-saved', onSaved);
  return {
    openText: () => { const ed = editorOf(); if (ed) doc.had = ed.cleanText(); return ed?.getValue() ?? null; },   // (doc.had: its file's text, #9329)
    doc: { fileOf: file, fileText: { getValue: text, setValue: t => { doc.had = t; reload(t); }, markClean: (t = null) => { if (t !== null) doc.had = t; } } },
    destroy: () => removeEventListener('silinx:doc-saved', onSaved),
  };
}

// The file's text and the model read from it: base, the text (null with no file yet), edited in place (#10805); unread, why it
// cannot be read (#10806), and then nothing changes it but its text editor.
/** The text of the model (`model` writeEdited's arguments); one that cannot be read, as the user wrote it. */
export const editedText = (device, { base, unread }, model) => (unread ? base ?? '' : writeEdited(device, base, model));

/** Whether the file cannot take a change (`text`: makes its text, throws), said with the line that stops it. */
export function refused({ file, unread, text }) {
  try { if (unread) throw new Error(unread); text(); return false; } catch (e) {
    logError(`I/O Pin Planning: ${file} not changed: ${e.message}`);
    return true;
  }
}

/** Whether the file could not even be opened, said: never written over. */
export function notRead({ file, base, unread }) {
  if (!unread || base != null) return false;
  logError(`cannot open ${file}: ${unread}`);
  return true;
}
