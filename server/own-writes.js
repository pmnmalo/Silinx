// What this process wrote in the projects' folders itself (#4726), by path and by what it wrote (its hash): the
// watcher (server/project-watch.js) takes a change made while a page's request or a run holds the project for this
// server's own only when it is one of these, so that what another process (the MCP server, `silinx mcp`; an editor;
// git) wrote meanwhile is still told to the pages. A record is kept a few minutes (the watcher reads it within a look), and
// dropped once another text was seen in the place of its own: that program putting Silinx's text back is its change too (#11937).
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { wrote, moved, removed as gone } from './mcp-known.js';   // (what the MCP's assistant knows of them, #9426)

const KEEP = 5 * 60_000;
const written = new Map();   // key -> { hash, at, there }: a file written (its text's hash; there: known to be in its place)
const removed = new Map();   // key -> at: a file or a folder (all below it) removed or moved away

const keyOf = full => { const k = path.resolve(full); return process.platform === 'linux' ? k : k.toLowerCase(); };
const hashOf = data => crypto.createHash('sha256').update(data).digest('hex');
function prune(now) {
  for (const [k, r] of written) if (now - r.at > KEEP) written.delete(k);
  for (const [k, at] of removed) if (now - at > KEEP) removed.delete(k);
}

/** A file this process writes (before it is renamed in: the watcher never sees it first) -> its record, for noteInPlace. */
export function noteWritten(full, data) {
  wrote(full, data);
  return record(full, data);
}
/** The file of the record `r` renamed in: another text seen there from now on is another process's (#11937). */
export const noteInPlace = r => { r.there = true; };
function record(full, data) {
  const now = Date.now(), key = keyOf(full);
  prune(now);
  const r = { hash: hashOf(data), at: now, there: false };
  written.set(key, r);
  removed.delete(key);
  return r;
}

/** A file or a folder this process removes or moves away (everything below a folder). */
export function noteRemoved(full) {
  gone(full);
  forget(full);
}
function forget(full) {
  const now = Date.now(), key = keyOf(full);
  prune(now);
  removed.set(key, now);
  for (const k of [...written.keys()]) if (k === key || k.startsWith(key + path.sep)) written.delete(k);
}

/** A file or a folder this process is about to move from `src` to `dst` (a rename): what it holds, recorded as written
 *  at its new path (before it moves: the watcher never sees it first), its old path as removed. */
export async function noteMoving(src, dst) {
  const files = [];
  const read = async (from, to) => {
    const st = await fs.stat(from).catch(() => null);
    if (st?.isFile()) files.push([to, await fs.readFile(from)]);
    else if (st?.isDirectory()) for (const e of await fs.readdir(from)) await read(path.join(from, e), path.join(to, e));
  };
  await read(src, dst);
  moved(src, dst);
  forget(src);   // (first: a rename of its case only is one path on a case-insensitive file system)
  for (const [to, data] of files) record(to, data);
}

/** Whether the change `kind` ('created' | 'changed' | 'deleted') of the file `full` is this process's own: what it
 *  wrote there and what is there now the same, or a file it removed (or one in a folder it removed). One that is not drops
 *  the record of a file that was in its place (#11937). */
export async function isOwnChange(full, kind) {
  const key = keyOf(full), r = written.get(key), there = r?.there;   // (there: before the file is read, a write under way kept)
  const another = () => { if (there && written.get(key) === r) written.delete(key); return false; };
  if (kind === 'deleted') {
    if (r) return another();
    for (let k = key; ; k = path.dirname(k)) { if (removed.has(k)) return true; if (path.dirname(k) === k) return false; }
  }
  if (!r) return false;
  try { if (hashOf(await fs.readFile(full)) !== r.hash) return another(); } catch { return false; }
  return (r.there = true);
}
