// Merge Contribution… on the server's projects (#4206, core/merge-apply.js): the storage the merge works on (the
// project's files and description, its snapshots: server/project-snapshots.js, the drawings' HDL made again:
// core/drawing-sync.js), what the project was before the last merge kept for Undo Merge in its hidden folder
// (.silinx/merges/last.json: never a project file, never served, exported or shared), and a contribution read from the
// entries the import gate let through. Used by the merge routes and the MCP's merge tools, with the same messages.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_FILE } from '../core/fold-name.js';
import { changedInRead, exactly, exactText, readWhole, sameFiles } from '../core/file-bytes.js';
import { markMerged } from '../core/trust.js';
import { readSnapshot } from './project-snapshots.js';
import { syncDrawing } from './drawing-sync.js';
import { parseDescription } from '../core/project-json.js';
import { lockProject } from './projects.js';
import { readOwn, removeOwn, writeOwn } from './own-files.js';
import { readWithin } from './paths.js';
import { systemError } from './http-errors.js';

// (no symbolic link on its way, one at its place replaced when written: server/own-files.js, #6931)
const BACKUP = '.silinx/merges/last.json';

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

// the project read once: { json, files, bytes }, or changedInRead thrown
async function readOnce(P, name) {
  const described = () => fsp.readFile(path.join(P.projectDir(name), PROJECT_FILE), 'utf8');
  const text = await described(), json = parseDescription(text), tree = await P.fileTree(name);
  const before = await stampsOf(P, name, tree);
  const files = {}, bytes = {};
  // (a binary file, not UTF-8 text, apart, as its bytes: a version keeps it (#9292); never merged, nor written back by
  // Undo Merge decoded as text, #4757)
  for (const rel of tree) {
    if (/\.xise$/i.test(rel)) continue;
    const data = await readListed(P, name, rel), t = exactText(data);
    if (t !== null) files[rel] = t; else bytes[rel] = new Uint8Array(data);
  }
  // (listed again: a file moved into a folder listed already was in neither place)
  sameFiles(before, await stampsOf(P, name, await P.fileTree(name)));
  if (await described() !== text) throw changedInRead(`${PROJECT_FILE} was written`);
  return { json, files, bytes };
}

/** The storage core/merge-apply.js merges on: a server's projects (P: server/projects.js). */
export function mergeStorage(P) {
  return {
    // (#9931: read again when a file went away, came or was written meanwhile, its files and its description the same after
    // as before. Not under the project's lock: another program's changes hold none)
    read: name => readWhole(() => readOnce(P, name)),
    // (a merge's or an undo's writes all under the project's lock: no other write in between, #4757)
    locked: (name, fn) => lockProject(name, fn),
    write: (name, rel, text) => P.writeFile(name, rel, exactly(text)),
    remove: (name, rel) => P.deleteFile(name, rel, { trash: true }),   // (into the .trash, #9290)
    rename: (name, from, to) => P.renameFile(name, from, to, { checkName: false }),   // (its case alone: a name the project or the gate had)
    saveJson: (name, json) => P.writeProject(name, json),
    regenerate: (name, drawing) => syncDrawing(P, name, drawing),
    kept: (name, rev) => readSnapshot(P, name, rev),
    markMerged: name => P.updateProject(name, markMerged),
    backup: {
      async get(name) { try { return JSON.parse(await readOwn(P.projectDir(name), BACKUP, 'utf8')); } catch { return null; } },
      async set(name, data) {
        if (data === null) { await removeOwn(P.projectDir(name), BACKUP); return; }
        await writeOwn(P.projectDir(name), BACKUP, JSON.stringify(data));   // (whole or not at all: the pre-merge backup, #4758)
      },
    },
  };
}
