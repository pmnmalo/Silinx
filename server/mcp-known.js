// What the MCP's assistant knows of the projects' files (#9426): the text each one had when this session last read it
// (read_file) or wrote it, so that a tool that writes a whole file the assistant gives (write_file, import_source's
// replace, a PNML net in place of a net) never replaces what someone else saved since, or a file it never read. An MCP
// session is a process (`silinx mcp`): one memory.
//   readBy(full, text, from, to)  the assistant read the file, or a part of it (its characters from `from` to `to`): known
//                                 once every part of one text was read, in any order; one that changed between two, from
//                                 the start again
//   unreadRefusal(full, rel, now, text)   why `text` may not replace `now`, the file's text on the disk: neither what
//                                 it knows nor `text` (null: it may)
//   asOwn(own, fn)                a tool's call: what it writes is the assistant's own (own false: a tool that brings in
//                                 others' text, a pull, a merge, a version put back: not known until read)
//   wrote, moved, removed         the projects' writes (server/own-writes.js): in a call of its own, a file it knew as
//                                 it was, or a new one, stays known (its set_top, its edit_circuit, a drawing's HDL made
//                                 again); one it did not know, or changed by someone else before, is not
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { textOfBytes } from '../core/file-bytes.js';

const known = new Map();   // the file -> its text's hash
const partly = new Map();   // the file -> { hash, length, parts: [[from, to]] }: read in part
const calls = new AsyncLocalStorage();   // -> { own }: the call that runs (ended, its late writes are not its own)

const keyOf = full => { const k = path.resolve(full); return process.platform === 'linux' ? k : k.toLowerCase(); };
const plain = text => text.replace(/^\ufeff/, '');   // (a byte order mark is no change)
const hashOf = text => crypto.createHash('sha256').update(plain(text)).digest('hex');
const own = () => !!calls.getStore()?.own;
const below = (key, of = known) => [...of.keys()].filter(k => k === key || k.startsWith(key + path.sep));

export function readBy(full, text, from = 0, to = text.length) {
  const key = keyOf(full), hash = hashOf(text);
  if (known.get(key) === hash) return;
  const p = partly.get(key)?.hash === hash ? partly.get(key) : { hash, length: text.length, parts: [] };
  p.parts.push([from, to]);
  partly.set(key, p);
  if (nextUnread(p) !== null) return;
  partly.delete(key);
  known.set(key, hash);
}
// the first character of a file read in part that no part holds (null: none)
function nextUnread({ length, parts }) {
  let at = 0;
  for (const [from, to] of [...parts].sort((a, b) => a[0] - b[0])) { if (from > at) break; at = Math.max(at, to); }
  return at < length ? at : null;
}

export async function asOwn(isOwn, fn) {
  const call = { own: isOwn };
  try { return await calls.run(call, fn); } finally { call.own = false; }
}

/** What a file is written with, just before: `data` its text or its bytes. */
export function wrote(full, data) {
  if (!own()) return;
  const key = keyOf(full);
  partly.delete(key);
  let was = null;
  try { was = textOfBytes(fs.readFileSync(full)); } catch { /* a new file */ }
  if (was === null || known.get(key) === hashOf(was)) known.set(key, hashOf(typeof data === 'string' ? data : textOfBytes(data)));
}

/** A file or a folder moved. */
export function moved(src, dst) {
  if (!own()) return;
  const [from, to] = [keyOf(src), keyOf(dst)];
  for (const of of [known, partly]) for (const [k, v] of below(from, of).map(k => [k, of.get(k)])) { of.delete(k); of.set(to + k.slice(from.length), v); }
}

/** A file or a folder deleted. */
export function removed(full) { if (own()) for (const of of [known, partly]) for (const k of below(keyOf(full), of)) of.delete(k); }

const MANY = 'then write your change of it';
export const changedSince = rel => `'${rel}' not written: it was changed since you last read or wrote it (by the user, or another program): read it again (read_file), ${MANY}`;

/** The refusal of a whole file's text (null: it may be written). */
export function unreadRefusal(full, rel, now, text) {
  if (now === null || plain(now) === plain(text)) return null;
  const h = known.get(keyOf(full)), p = partly.get(keyOf(full));
  if (h === hashOf(now)) return null;
  if (p?.hash === hashOf(now)) return `'${rel}' not written: you have read a part of it only: read on from its character ${nextUnread(p)} (read_file, start: ${nextUnread(p)}), to its end, ${MANY}`;
  return h || p ? changedSince(rel) : `'${rel}' not written: it is in the project already and you have not read it in this session: read it first (read_file), ${MANY}`;
}
