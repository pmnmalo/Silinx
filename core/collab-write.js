// What a participant writes of a file from an older reading of it (#9374): the MCP's follow_project, whose assistant reads
// a file, thinks, and writes the whole of it back, while the others go on. Its change is what it wrote against what it
// read (`base`), merged with the file as it is now: a text by its lines (core/text-merge.js), a drawing by its objects'
// fields (core/collab-model.js). Nothing of the others' goes: where both changed the same part, or with no reading of
// the file, an error, and nothing is written.
//   writeFrom(doc, path, text, base, { client }) -> { others, renamed }
//     others: the file had changes of the others since `base`, kept; renamed: a drawing's new objects given other ids
import { docFile, editFile, gateEdit } from './collab-doc.js';
import { liveDrawing } from './drawing-kinds.js';
import { drawingModel, drawingClashes, putDrawing, pruneDrawing, sameModel, withView } from './collab-model.js';
import { mergeText } from './text-merge.js';
import { diffLines } from './text-diff.js';

const CELLS = 5e6;   // (two texts with little in common, not merged past it: core/text-diff.js)
const again = 'read it again (path), then write your change of it';
const unread = path => new Error(`${path}: not written: read it here first (path), so that what the others change in it is kept`);
const clash = (path, what) => new Error(`${path}: not written: the others changed the same part of it since you read it (${what}): ${again}`);
const some = l => (l.length > 5 ? `${l.slice(0, 5).join(', ')}, … ${l.length} in all` : l.join(', '));

function mergedText(path, text, base, now) {
  if (now === base) return text;
  // (a byte order mark: the gate's reading, the base's, has none)
  const bom = now.startsWith('\ufeff') && !base.startsWith('\ufeff') ? '\ufeff' : '';
  const theirs = now.slice(bom.length);
  if (theirs === base) return bom + text;
  if (!diffLines(base, text, { cells: CELLS }) || !diffLines(base, theirs, { cells: CELLS })) throw clash(path, 'most of its lines');
  const m = mergeText(base, text, theirs);
  if (m.text === null) throw clash(path, some(m.hunks.filter(h => h.kind === 'conflict').map(h => (h.theirs.length > 1 ? `lines ${h.at.theirs} to ${h.at.theirs + h.theirs.length - 1}` : `line ${h.at.theirs}`))));
  return bom + m.text;
}

export function writeFrom(doc, path, text, base, { client = null } = {}) {
  if (!liveDrawing(path)) {
    const now = docFile(doc, path);
    editFile(doc, path, now ?? text);   // (what an editor may not change: its own error; nothing changed)
    if (base === undefined) throw unread(path);
    if (text !== base) editFile(doc, path, mergedText(path, text, base, now));
    return { others: now !== base, renamed: [] };
  }
  const live = drawingModel(doc, path);
  if (!live) throw new Error(`${path}: not a drawing of the project that an editor can change`);
  let m;
  try { m = JSON.parse(text); } catch { m = null; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`${path}: not a drawing's JSON`);
  gateEdit(path, text);
  if (base === undefined) throw unread(path);
  const was = JSON.parse(base), others = !sameModel(withView(path, live.model, null), withView(path, was, null));
  if (others) {
    const c = drawingClashes(path, was, m, live.model);
    if (c.length) throw clash(path, some(c));
  }
  const { renamed } = putDrawing(doc, path, m, { base: was, client });
  pruneDrawing(doc, path);
  return { others, renamed: [...renamed] };
}
