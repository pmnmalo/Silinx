// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What an editor of a shared project may have written on the owner's disk: one rule, for a text and a drawing, on the
// owner's page (web/js/collab-share.js) and in the MCP's share_project (server/mcp-collab.js). A file that is on the
// disk is changed only when its owner shares it (core/collab-doc.js isShared: the owner's side put it in the document;
// one too large, or unreadable, is not); a drawing's HDL or code is not made over such a file either. A device of the bench that
// has files is renamed by the owner alone (#11641): its folder is its name, and moves with it.
import { isShared } from './collab-doc.js';
import { VIEW_RE } from './drawing-kinds.js';
import { foldName } from './fold-name.js';
import { BENCH_PATH } from './bench-doc.js';
import { benchRenames } from './bench-node.js';

const CODE = /\.(vhdl?|s?vh?|c|cc|cpp|cxx|h|hh|hpp|ino|py)$/i;
const stem = p => foldName(p).replace(CODE, '');
/** The file a drawing's text says its HDL or its code is made in (null: none, or not a drawing). */
function madeIn(path, text) {
  if (!VIEW_RE.test(path)) return null;
  try { const g = JSON.parse(text)?.generatedFile; return typeof g === 'string' && g ? g : null; } catch { return null; }
}

// the device with files (`has`, the disk's paths) that the bench's `text` renames from what it was, or null
function renamedDevice(was, text, has) {
  let list;
  try { list = benchRenames(JSON.parse(was), JSON.parse(text)); } catch { return null; }   // (no bench: said by what reads it)
  const files = [...has].map(foldName);
  return list.find(r => files.some(f => f.startsWith(`${foldName(r.from)}/`)))?.from ?? null;
}

const ownersName = device => `the device ${device} is renamed by the project's owner, its folder with it`;
/** What the editor whose change makes the bench `was` the bench `now` (models) is told (#11688), or null: the owner's side
 *  will not write it, whyNotWritten's reason, by the files the project's document `doc` shows; the owner's alone decides. */
export function renameNotKept(doc, path, was, now) {
  const device = path === BENCH_PATH && was ? renamedDevice(JSON.stringify(was), JSON.stringify(now), doc.getMap('files').keys()) : null;
  return device === null ? null : `${path}: your change is not written, and is put back: ${ownersName(device)}`;
}

/** Why an editor's `text` of the file `path` is not written on the owner's disk (null: it is). files: the disk's paths
 *  (any list); was: the drawing's text the disk has, whose link to its HDL is the owner's already. A link to a
 *  file is one to that name in any of the languages: a drawing put in another language has its file there. */
export function whyNotWritten(doc, path, text, { files, was = null }) {
  const has = new Set(files);
  if (has.has(path) && !isShared(doc, path)) return 'the file is not shared';
  const device = path === BENCH_PATH && was ? renamedDevice(was, text, has) : null;
  if (device !== null) return ownersName(device);
  const to = madeIn(path, text);
  if (to === null || to === madeIn(path, was ?? '')) return null;
  const over = [...has].find(f => (f === to || (CODE.test(f) && stem(f) === stem(to))) && !isShared(doc, f));
  return over ? `its HDL would be made in ${over}, which is not shared` : null;
}
