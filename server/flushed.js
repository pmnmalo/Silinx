// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Files put on the disk before they are counted on (#11552): a power cut loses what a program wrote and the system had not
// flushed yet, though the file's name, or its rename, is kept: an empty file, or a part of one. So a file is flushed before it
// is renamed into place, and a new folder's files before the folder is; then the folder it is renamed in, which holds its name.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { filesOf, mapLimit } from './concurrent.js';

// Windows refuses to rename a file, or over one, that another operation has open at that moment (a concurrent
// read of it, a scan of a file just written: EPERM / EACCES / EBUSY), where other systems rename it: retried a few
// times, briefly (#4569: a file moved into the .trash, renamed, a project deleted, too)
export async function renameOver(from, to, { tries = 10, wait = 15 } = {}) {
  for (let k = 0; ; k++) {
    try { return await fs.rename(from, to); } catch (e) {
      if (k >= tries - 1 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise(r => setTimeout(r, wait * (k + 1)));
    }
  }
}

/** The names in the folder `dir` flushed: what was made, renamed or removed in it. Windows flushes no folder (nor do some
 *  network disks): passed over. */
export async function flushFolder(dir, platform = process.platform) {
  if (platform === 'win32') return;
  const fh = await fs.open(dir, 'r').catch(() => null);
  if (!fh) return;
  try { await fh.sync(); } catch { /* as it is */ } finally { await fh.close(); }
}

/** renameOver, then both folders flushed: a move that stays. */
export async function moveFlushed(from, to) {
  await renameOver(from, to);
  for (const d of new Set([path.dirname(to), path.dirname(from)])) await flushFolder(d);
}

/** A new file `file` with `data`, on the disk; `mode`: its own. */
export async function writeFlushed(file, data, { mode } = {}) {
  const fh = await fs.open(file, 'wx', mode);
  try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
}

/** The file `file` replaced by one with `data`, whole or not at all: a hidden file beside it, flushed, then renamed over it.
 *  `write(tmp, data)`: how the hidden file is written and flushed; `folder`: its folder flushed too (not one that is flushed
 *  whole before it is moved into place, flushTree). */
export async function replaceFlushed(file, data, { mode, write = (tmp, d) => writeFlushed(tmp, d, { mode }), folder = true } = {}) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);   // (hidden: not listed)
  try {
    await write(tmp, data);
    await renameOver(tmp, file);
  } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
  if (folder) await flushFolder(path.dirname(file));
}

/** Every file of the new folder `dir`, and its folders, flushed, before it is moved into place; git's objects left out (git
 *  flushes them, and they are read-only). One that cannot be (no right to write it) is left as it is: the folder is no less
 *  made. `files` or `folders` false: the others alone. */
export async function flushTree(dir, { files = true, folders = true } = {}) {
  const all = await filesOf(dir, { skip: (name, rel, isDir) => isDir && rel === '.git/objects' });
  if (files) await mapLimit(all, 16, async f => {
    // (open to be written: Windows flushes no other)
    const fh = await fs.open(path.join(dir, f), 'r+').catch(() => null);
    if (!fh) return;
    try { await fh.sync(); } catch { /* as it is */ } finally { await fh.close(); }
  });
  if (!folders) return;
  const under = new Set(['.']);
  for (const f of all) for (let d = path.posix.dirname(f); !under.has(d); d = path.posix.dirname(d)) under.add(d);
  await mapLimit(under, 16, d => flushFolder(path.join(dir, d)));
}
