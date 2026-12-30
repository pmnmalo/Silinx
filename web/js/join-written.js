// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a command, its Undo or its Redo wrote in a source being typed in, joined with the text in its editor (#11868): merged by its lines
// (core/text-merge.js) from the text the editor had of the file, when the two changed different places; the command's lines alone go into
// the editor, one step of its own Undo, so that the cursor, the selection and the view stay on what is being typed.
import { isolateHistory } from '@codemirror/commands';
import { mergeText } from '/core/text-merge.js';
import { lineChanges } from '/core/text-diff.js';
import { shown } from '/core/text-tag.js';

/** `text`, its file's now, joined into the source editor `ed`, whose text is not saved: 'joined'; 'none', nothing of it to join (the
 *  editor has it, or the file is as the editor had it); null, the two changed the same lines or lines that touch: the user's choice. The
 *  editor's file is then `text`: what is left to save is the user's own. */
export function joinWritten(ed, text) {
  const base = ed.cleanText(), mine = ed.getValue(), theirs = shown(text);
  if (theirs === shown(base) || theirs === mine) return 'none';
  const merged = mergeText(base, mine, theirs).text;
  if (merged === null) return null;
  ed.markClean(theirs);
  ed.view.dispatch({ changes: lineChanges(mine, merged), annotations: isolateHistory.of('full') });
  return 'joined';
}
