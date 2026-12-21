// Merge Contribution… on the server's projects (#4206, core/merge-apply.js): the storage the merge works on (the
// project's files and description, its snapshots: server/project-snapshots.js, the drawings' HDL made again:
// core/drawing-sync.js), what the project was before the last merge kept for Undo Merge in its hidden folder
// (.silinx/merges/last.json: never a project file, never served, exported or shared), and a contribution read from the
// entries the import gate let through. Used by the merge routes and the MCP's merge tools, with the same messages.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_FILE } from '../core/fold-name.js';
import { exactly, exactText } from '../core/file-bytes.js';
import { markMerged } from '../core/trust.js';
import { readSnapshot } from './project-snapshots.js';
import { syncDrawing } from './drawing-sync.js';
import { parseDescription } from '../core/project-json.js';
import { lockProject } from './projects.js';
import { readOwn, removeOwn, writeOwn } from './own-files.js';
import { readWithin } from './paths.js';

// (no symbolic link on its way, one at its place replaced when written: server/own-files.js, #6931)
const BACKUP = '.silinx/merges/last.json';

/** The storage core/merge-apply.js merges on: a server's projects (P: server/projects.js). */
export function mergeStorage(P) {
  return {
    async read(name) {
      const json = parseDescription(await fsp.readFile(path.join(P.projectDir(name), PROJECT_FILE), 'utf8'));
      const files = {}, bytes = {};
      // (a binary file, not UTF-8 text, apart, as its bytes: a version keeps it (#9292); never merged, nor written back by
      // Undo Merge decoded as text, #4757)
      for (const rel of await P.fileTree(name)) {
        if (/\.xise$/i.test(rel)) continue;
        const data = await readWithin(P.projectDir(name), P.safeJoin(P.projectDir(name), rel)), text = exactText(data);   // (the file opened checked, #6931)
        if (text !== null) files[rel] = text; else bytes[rel] = new Uint8Array(data);
      }
      return { json, files, bytes };
    },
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
