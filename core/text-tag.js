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
export const shown = t => (typeof t === 'string' ? t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') : null);
/** Whether an open editor's save would write over another writer's change (#9328): the file's text now (null: none) is
 *  neither the one the editor had (`had`, its text when last read or saved) nor the one it saves; `own`: the tag of what
 *  this page wrote there last (a command's write the editor did not take: no other writer's). */
export const changedUnder = (now, { had, text, own = null }) => shown(now) !== shown(had) && shown(now) !== shown(text) && !(own && textTag(now) === own);

/** A file's text (`read()`, null: none) no older than this page's own writes of it: read again when one ended meanwhile
 *  (`own()`, the tag of the last one, moved; `sent()`: those on their way answered), the text read being then the one
 *  before it, which would pass for another program's (#11393, #11392). settled(text): one that needs no such look. With no
 *  limit: each new read needs another write of this page's that ended during it. One that does not answer within `wait` ms
 *  is waited for no longer: the text read is taken as it is. A `sent()` that fails counts as answered, an `own()` that is an
 *  object, a promise, as none (#11412). */
export async function readSettled({ read, own = () => null, sent = async () => {}, settled = () => false, wait = WRITE_WAIT }) {
  const last = () => { const t = own(); return t && typeof t === 'object' ? null : t; };
  for (;;) {
    const was = last(), now = await read();
    if (settled(now)) return now;
    let timer;
    await Promise.race([(async () => sent())().catch(() => {}), new Promise(r => { timer = setTimeout(r, wait); })]).finally(() => clearTimeout(timer));
    if (last() === was) return now;
  }
}
const WRITE_WAIT = 10_000;

/** An open editor's save (#9328), over the text it had only: `read()` its file's text now (null: none), `write(text, opts)`,
 *  `own()` the tag this page wrote last, `sent()` its writes on their way answered. null once written, else the change
 *  found and not written over ('changed', 'deleted'); keep ({ over }): the user chose the editor's over that text of the
 *  file (null: deleted), over it too, never over a newer one they were not asked about (#9497). Any other error is the caller's. */
export async function saveOver({ read, write, own = () => null, sent, had, text, keep = null }) {
  const changed = now => changedUnder(now, { had, text, own: own() });
  const look = () => readSettled({ read, own, sent, settled: now => !changed(now) });
  let now = await look();
  for (let k = 0; ; k++) {
    if (changed(now) && !(keep && shown(now) === shown(keep.over))) return now === null ? 'deleted' : 'changed';
    const was = own();
    try { await write(text, { ifMatch: textTag(now) ?? NO_FILE }); return null; } catch (e) {
      if (e.status !== 412) throw e;
      now = await look();
      if (shown(now) === shown(text)) return null;   // (written by another between the two: the same text, nothing to ask)
      if (own() !== was) k = -1;   // (this page's own write between the two, the live sharing's of an editor's change: #11393)
      else if (k >= 3) return 'changed';   // (else looked at again: this page's own project save between the two, #9474)
    }
  }
}

/** What a page wrote last in each file: its tag (api.js, api-local.js), for changedUnder. rewrote (#9474): a file a store
 *  wrote again by itself for this page's save of the project ({ was, now }: rewriteOf's), the bench; `of` with the text an
 *  editor `had`: that rewrite's when it was made over that text, or over this page's own write, alone, so that another
 *  program's change under it is still found. send: a write on its way, its note made once it is answered; sent(): those
 *  asked so far answered (#10226), or one file's alone (#11393). read(name, path, get): `get()`'s text, a file's: another
 *  than the last written there, with no write of it on its way, is another program's, and that last one the page's no longer:
 *  put back by the other program, it is a change as any (#11403). readAll(name, get): the same of a project's files read at
 *  once ([{ path, text, missing }]). */
export function ownTexts() {
  const tags = new Map(), over = new Map(), sending = new Map(), key = (name, path) => `${String(name).toLowerCase()}\u0000${path}`;
  // (a text read, as they were when the read began: none a write ended during tells anything)
  const saw = (k, was, o, text) => {
    if ((was || o) && tags.get(k) === was && over.get(k) === o && ![...sending.values()].includes(k) && ![was, o?.now].includes(textTag(text))) { tags.delete(k); over.delete(k); }
  };
  return {
    note: (name, path, r) => { if (r?.tag) { tags.set(key(name, path), r.tag); over.delete(key(name, path)); } return r; },
    send: (write, name, path) => { const end = () => sending.delete(write); sending.set(write, key(name, path)); write.then(end, end); return write; },
    sent: async (name = null, path = null) => { await Promise.allSettled([...sending].filter(([, k]) => name === null || k === key(name, path)).map(([w]) => w)); },
    read: async (name, path, get) => {
      const k = key(name, path), was = tags.get(k), o = over.get(k), text = await get();
      saw(k, was, o, text);
      return text;
    },
    readAll: async (name, get) => {
      const was = new Map(tags), o = new Map(over), files = await get();
      for (const f of files) if (!f.missing) { const k = key(name, f.path); saw(k, was.get(k), o.get(k), f.text); }
      return files;
    },
    rewrote: (name, path, w) => {
      if (!w) return;
      const k = key(name, path), o = over.get(k);
      over.set(k, { now: w.now, from: [...(o?.now === w.was ? o.from : []), w.was] });   // (one after another: from the first's on)
    },
    of: (name, path, had = null) => {
      const k = key(name, path), o = over.get(k), last = tags.get(k) ?? null;
      return o && [textTag(had), last].some(t => t && o.from.includes(t)) ? o.now : last;
    },
  };
}

// a project saved whose store wrote its bench again (a single device's settings are its part's, #7191) -> { was, now }
const rewrites = new WeakMap();
/** The saved description `saved` made its store write its bench: its text before and now (#9474). */
export function noteRewrite(saved, was, now) { rewrites.set(saved, { was: textTag(was ?? null) ?? NO_FILE, now: textTag(now) }); return saved; }
/** That rewrite's tags ({ was, now }), or null. */
export const rewriteOf = saved => rewrites.get(saved) ?? null;

/** The tag of no file: a write of a new one only (ifMatch). */
export const NO_FILE = 'none';
/** Why `path` may not be written: its text now (`current`, null: none) is not the one the writer read (`ifMatch`, its
 *  tag), else null (no precondition, or the same). One message for the local server, the browser edition and the MCP. */
export function changedMeanwhile(path, current, ifMatch) {
  if (!ifMatch || (textTag(current) ?? NO_FILE) === ifMatch) return null;
  return `'${path}' was changed meanwhile (by another window, tab or tool): not written over; reopen it to see that change, or save again to keep yours`;
}
