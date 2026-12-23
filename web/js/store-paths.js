// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The paths of a project's files as the browser edition's stores take them (moved from web/js/project-store.js, #405): a path
// normalised or refused, silinx.json told apart, a path spelled as the project spells it. No browser global touched.
import { filePath, normalizePath } from '../../core/import-gate.js';
import { foldsToProjectFile, PROJECT_FILE, spelledAs } from '../../core/fold-name.js';

/** A refusal, with the status the local server gives it (#9761): 400, what was asked for is wrong; 404, not there; 409, a
 *  name taken; 500, the storage's or the disk's own failure. */
export const fail = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
/**
 * A project-relative path normalised: forward slashes, no empty or '.' segments. null when it would
 * leave the project (#483): not a string, empty, absolute ('/x', '\\\\host\\x', 'C:\\x'), a '..' segment,
 * or a control character in it: core/import-gate.js normalizePath's syntax, a backslash read as '/' (#4769). Every
 * operation of the stores and the imports go through it: the code does not rely on the platform (the File System
 * Access API's TypeError, the server's safeJoin).
 */
export function safePath(p) {
  return normalizePath(p, { names: false, backslashes: true }).path ?? null;
}
/** The path a store's operation is given, by the server's rule (core/import-gate.js filePath, #3598), or its error. */
export function cleanPath(p) { const r = filePath(p); return r.reason ? fail(r.message) : r.path; }
/** A path's folders and its last name. */
export const split = path => { const parts = cleanPath(path).split('/'); return { parts, last: parts.pop() }; };
// (silinx.json is the project's description, not one of its files: never written, renamed or deleted as one; by its
// folded name, as a case-insensitive file system reads it: SILINX.JSON, ſilinx.json are the same file, #3034)
export const isDescriptor = foldsToProjectFile;
export const notDescriptor = (p, what = 'is the project\'s description') => (isDescriptor(p) ? fail(`${PROJECT_FILE} ${what}`) : p);
export const under = (k, dir) => k === dir || k.startsWith(`${dir}/`);
// the names in a project's folder ('' its root), from its files' paths: the paths spelled as the project spells its
// folders and files (core/fold-name.js spelledAs, as the local server does, #3536)
export const namesOf = files => folder => [...new Set(Object.keys(files).filter(k => !folder || k.startsWith(`${folder}/`))
  .map(k => k.slice(folder ? folder.length + 1 : 0).split('/')[0]))];
export const spelled = (p, path, opts) => spelledAs(path, namesOf(p.files), opts);
