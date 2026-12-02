// A project's own files, the server's (#6931): its hidden folder's (.silinx/: the snapshots, the versions, the last
// merge's backup) and build/'s (the reports, the FPGA view's cache, a capture), read and written by the server itself,
// never by a file route. A project folder put in the workspace by hand may hold symbolic links: no part of such a path,
// from the project's folder down, may be one (nor a junction); a file is read once it is open and checked to be inside
// the project (paths.js readWithin), and written whole beside it then renamed over it (projects.js writeAtomic), which
// replaces a link at its place rather than writing through it.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { readWithin } from './paths.js';
import { writeAtomic } from './projects.js';

const refused = () => Object.assign(new Error('path escapes project'), { status: 400 });

/** The full path of `rel` ('.silinx/snapshots/x.json', '/' or the system's separator) in the project's folder `dir`,
 *  refused (400, 'path escapes project') when a part of it is '.', '..' or a symbolic link (its last one too unless
 *  `last` is false: a file to be replaced or removed, not followed); the parts not there yet are fine (a folder made
 *  later by mkdirOwn or writeOwn). */
export async function ownPath(dir, rel, { last = true } = {}) {
  const parts = String(rel).split(/[\\/]/).filter(Boolean);
  if (!parts.length || parts.some(p => p === '.' || p === '..')) throw refused();
  let at = dir;
  for (const [k, p] of parts.entries()) {
    at = path.join(at, p);
    let st;
    try { st = await fsp.lstat(at); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') break; throw e; }
    if (st.isSymbolicLink() && (last || k < parts.length - 1)) throw refused();
  }
  return path.join(dir, ...parts);
}

/** A project's own file's contents (encoding: readFile's), checked by ownPath and once open (readWithin). */
export async function readOwn(dir, rel, encoding) {
  return readWithin(dir, await ownPath(dir, rel), encoding);
}

/** A project's own folder, made (with its parents) where none of its parts is a link. -> its full path. */
export async function mkdirOwn(dir, rel) {
  const full = await ownPath(dir, rel);
  await fsp.mkdir(full, { recursive: true });
  return ownPath(dir, rel);   // (checked again: made, or there already)
}

/** A project's own file written whole (its folder made), atomically: a link at its place replaced, never followed. */
export async function writeOwn(dir, rel, data) {
  const full = await ownPath(dir, rel, { last: false });
  const folder = path.relative(dir, path.dirname(full));
  if (folder) await mkdirOwn(dir, folder);
  await writeAtomic(full, data, dir);
}

/** A project's own file or folder removed (fs.rm's options: recursive, force); a link at its place would be removed
 *  itself, but one on its way is refused. */
export async function removeOwn(dir, rel, opts = { force: true }) {
  await fsp.rm(await ownPath(dir, rel, { last: false }), opts);
}
