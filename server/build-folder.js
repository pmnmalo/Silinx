// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A folder of a project's build (build/, build/nodes/<device>/…) as a build empties and writes it: a folder of the
// project itself, never a link to another place, nor inside one: no part of its path, from the project's folder down, is
// a link (nor a junction), and it is really where its path says. Asked for right before the folder is emptied.
import path from 'node:path';
import * as P from './projects.js';
import { ownPath } from './own-files.js';
import { realOf } from './paths.js';
import { linkedFolderMessage } from '../core/build-folder.js';

/** The full path of the folder `rel` (the project's path) of the project's folder `dir`, checked; there or not yet. */
export async function ownFolder(dir, rel) {
  let at = '';
  for (const part of rel.split('/')) {
    at = at ? `${at}/${part}` : part;
    const refuse = () => { throw new P.HttpError(400, linkedFolderMessage(at)); };
    const full = await ownPath(dir, at).catch(e => (e.status === 400 ? refuse() : Promise.reject(e)));
    if (realOf(full) !== path.join(realOf(dir), at)) refuse();
  }
  return path.join(dir, rel);
}

/** The same of the project `name`. */
export const buildFolder = (name, rel) => ownFolder(P.projectDir(name), rel);
