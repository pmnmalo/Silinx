// A server's project read with none of its files changed meanwhile (#9931, core/file-bytes.js readWhole): for a version and a
// merge (server/merge-projects.js), an export and a link (#9937, server/project-zip.js, server/mcp-link.js), a share
// (server/mcp-collab.js). Not under the project's lock: another program's changes hold none.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_FILE } from '../core/fold-name.js';
import { changedInRead, readWhole, sameFiles } from '../core/file-bytes.js';
import { readWithin } from './paths.js';
import { systemError } from './http-errors.js';

// a file of the project read: one gone since the list, or a folder now, is a change of the project (on Windows a file being
// removed is refused, not absent: the list says); one that is there and cannot be read is said, with no path of the server's
async function readListed(P, name, rel) {
  try { return await readWithin(P.projectDir(name), P.safeJoin(P.projectDir(name), rel)); } catch (e) {   // (the file opened checked, #6931)
    if (!systemError(e)) throw e;
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(e.code) || !(await P.fileTree(name)).includes(rel)) throw changedInRead(`${rel} went away`);
    throw Object.assign(new Error(`${rel}: could not be read (${e.code})`), { status: 500 });
  }
}

// its files' stamps, path -> size, date and inode (another when a file is replaced whole), none of them read
async function stampsOf(P, name, tree) {
  return new Map(await Promise.all(tree.map(async rel => {
    const st = await fsp.lstat(path.join(P.projectDir(name), rel), { bigint: true }).catch(e => { throw ['ENOENT', 'ENOTDIR'].includes(e.code) ? changedInRead(`${rel} went away`) : e; });
    return [rel, `${st.size}:${st.mtimeNs}:${st.ino}`];
  })));
}

/** The project whole: { text (its silinx.json's), first (what `first(text)` gave, read with it), tree (its files' paths), files
 *  (path -> its bytes, a Buffer) }; read again when a file went away, came or was written meanwhile, then refused (409).
 *  skip(rel): a file left out. unreadable(rel, error): told of a file that is there and cannot be read, left out then;
 *  with none, it fails. */
export function readProjectWhole(P, name, { first = () => null, skip = () => false, unreadable = null } = {}) {
  const described = () => fsp.readFile(path.join(P.projectDir(name), PROJECT_FILE), 'utf8');
  return readWhole(async () => {
    const text = await described(), begun = await first(text), tree = await P.fileTree(name);
    const before = await stampsOf(P, name, tree), files = new Map(), left = [];
    for (const rel of tree) {
      if (skip(rel)) continue;
      try { files.set(rel, await readListed(P, name, rel)); } catch (e) {
        if (!unreadable || e.changedInRead) throw e;
        left.push([rel, e]);
      }
    }
    // (listed again: a file moved into a folder listed already was in neither place)
    sameFiles(before, await stampsOf(P, name, await P.fileTree(name)));
    if (await described() !== text) throw changedInRead(`${PROJECT_FILE} was written`);
    for (const l of left) unreadable(...l);
    return { text, first: begun, tree, files };
  });
}
