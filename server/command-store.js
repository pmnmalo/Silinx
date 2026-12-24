// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's commands of several writes, done whole or not at all (#9369, core/take-back.js): the project store of
// server/projects.js with what taking back a folder sent to the trash needs, moved back from it. A command's steps, in
// whatever module, write through the store it is given: one that writes through server/projects.js itself is not taken back.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as projects from './projects.js';
import { allOrNothing } from '../core/take-back.js';

/** What deleteFile sent to the trash (`trashed`, its path in the workspace) back at `rel` in the project `name`; an Error
 *  when something is there now, both left as they are. Its entries in silinx.json are the caller's to put back. */
export async function untrash(name, trashed, rel) {
  const bin = path.join(projects.workspaceDir(), '.trash'), from = projects.safeJoin(projects.workspaceDir(), trashed), to = projects.safeJoin(projects.projectDir(name), rel);
  await projects.lockProject(name, async () => {
    if (await fs.lstat(to).then(() => true, () => false)) throw new Error(`${rel} is there again; its files are in ${trashed}`);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await projects.renameOver(from, to);
  });
  // (the folders made in the trash for it, empty now)
  for (let d = path.dirname(from); d.startsWith(bin + path.sep); d = path.dirname(d)) if (!await fs.rmdir(d).then(() => true, () => false)) break;
}

/** `fn(P)` run on the project `name`, `P` its store: all it writes or nothing. `store`: another command's, this one part of it. */
export const wholeCommand = (name, fn, store = null) => allOrNothing(store ?? { ...projects, untrash }, name, fn);

/** An error's message saying that the bench was not written: after its own words, its first line, before what was taken
 *  back, on a line of its own (core/take-back.js). */
export function benchNotWritten(e) {
  const [own, ...takenBack] = e.message.split('\n');
  return [`${own} (the bench not written)`, ...takenBack].join('\n');
}
