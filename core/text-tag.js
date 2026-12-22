// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A file's revision as a writer saw it (#5915): a tag of its text, sent with a write as its precondition (If-Match), so
// that a file changed meanwhile by another writer (the System editor and the MCP's edit_system, two tabs, two processes)
// is not written over silently: the stores refuse it (412) and say so, as silinx.json's writes do (#4726). A tag of the
// text's content (FNV-1a, 64 bits as two 32-bit halves), the same in the browser and in Node: a precondition, never a
// security check. Isomorphic, no imports.

/** The tag of a text (a file's content as read or written): "t-" and 16 hexadecimal digits; none (null) for no text. */
export function textTag(text) {
  if (typeof text !== 'string') return null;
  // (a byte order mark is no part of it: a page's read of the file leaves it out, a server's has it, #9328)
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + i), 0x01000193) >>> 0;
  }
  return `t-${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

// a text as an editor shows it: a byte order mark and the line ends' form aside (a CRLF file is LF in the editor)
const shown = t => (typeof t === 'string' ? t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') : null);
/** Whether an open editor's save would write over another writer's change (#9328): the file's text now (null: none) is
 *  neither the one the editor had (`had`, its text when last read or saved) nor the one it saves; `own`: the tag of what
 *  this page wrote there last (a command's write the editor did not take: no other writer's). */
export const changedUnder = (now, { had, text, own = null }) => shown(now) !== shown(had) && shown(now) !== shown(text) && !(own && textTag(now) === own);

/** An open editor's save (#9328), over the text it had only: `read()` its file's text now (null: none), `write(text, opts)`,
 *  `own()` the tag this page wrote last. null once written, else the change found and not written over ('changed',
 *  'deleted'); keep: the user chose the editor's, written over the text read just now. Any other error is the caller's. */
export async function saveOver({ read, write, own = () => null, had, text, keep = false }) {
  const now = await read();
  if (!keep && changedUnder(now, { had, text, own: own() })) return now === null ? 'deleted' : 'changed';
  try { await write(text, { ifMatch: textTag(now) }); } catch (e) {
    if (e.status !== 412) throw e;
    return shown(await read()) === shown(text) ? null : 'changed';   // (written by another between the two: the same text, nothing to ask)
  }
  return null;
}

/** What a page wrote last in each file: its tag (api.js, api-local.js), for changedUnder. */
export function ownTexts() {
  const tags = new Map(), key = (name, path) => `${String(name).toLowerCase()}\u0000${path}`;
  return { note: (name, path, r) => { if (r?.tag) tags.set(key(name, path), r.tag); return r; }, of: (name, path) => tags.get(key(name, path)) ?? null };
}

/** The tag of no file: a write of a new one only (ifMatch). */
export const NO_FILE = 'none';
/** Why `path` may not be written: its text now (`current`, null: none) is not the one the writer read (`ifMatch`, its
 *  tag), else null (no precondition, or the same). One message for the local server, the browser edition and the MCP. */
export function changedMeanwhile(path, current, ifMatch) {
  if (!ifMatch || (textTag(current) ?? NO_FILE) === ifMatch) return null;
  return `'${path}' was changed meanwhile (by another window, tab or tool): not written over; reopen it to see that change, or save again to keep yours`;
}
