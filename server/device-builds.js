// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The builds of a project's devices (build/nodes/<name>/) as its bench is written (#11296, core/bench-device-moves.js): a
// renamed device's moved with it, a removed one's gone, and this computer's serial numbers of their boards with them
// (#11295, server/board-serials.js). The browser edition's: web/js/api-local-moves.js.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { ownFolder } from './build-folder.js';
import { realOf } from './paths.js';
import { listJobs } from './jobs.js';
import { moveLocalSerials } from './board-serials.js';
import { takenBack } from '../core/take-back.js';
import { REWRITTEN, busyProblem, deviceBuildDir, movingDir, namedInBuild, notMoved, remadeRecords, rewritten } from '../core/bench-device-moves.js';

const there = f => fs.lstat(f).then(() => true, () => false);

/** Refused: devices renamed or taken off (`moves`) while a process of the project `name` runs (Rename Project's rule). */
export function movable(name, moves) {
  const why = busyProblem(name, moves, listJobs().some(j => j.status === 'running' && String(j.meta?.project ?? '').toLowerCase() === name.toLowerCase()));
  if (why) throw new P.HttpError(409, why);
}

/** What is kept by the names of the devices of the project `name` (`pj`, in the folder `dir`) after `moves` (deviceMoves'):
 *  their boards' serial numbers, then their builds. One that fails throws, both as they were. */
export async function devicesMoved(dir, pj, name, moves) {
  const back = await moveLocalSerials(pj, name, moves);
  try { await moveDeviceBuilds(dir, moves); } catch (e) { await back?.(); throw e; }
}

/** The builds under the project's folder `dir` after `moves` (deviceMoves'), all of them or none: one that cannot be moved
 *  throws, the others back. Nothing is moved nor removed through a link: build/ and build/nodes/ are the project's own folders
 *  (server/build-folder.js, its message). */
async function moveDeviceBuilds(dir, moves) {
  const { renames, drop } = moves, again = remadeRecords(moves);
  const at = n => path.join(dir, deviceBuildDir(n)), aside = n => path.join(dir, movingDir(n));
  const all = [];
  for (const n of new Set([...renames.map(r => r.from), ...drop, ...renames.map(r => r.to)])) if (await there(at(n))) all.push(n);
  if (!all.length && !again.length) return;
  try { await ownFolder(dir, 'build/nodes'); } catch (e) { if (!all.length) return; throw e; }
  // (all aside first: two devices that swap their names, a name that changes its case alone; what is no device's removed last)
  const moved = renames.filter(r => all.includes(r.from)), rel = f => path.relative(dir, f).split(path.sep).join('/');
  // (a move that cannot be undone is said, with where the build is, #10853)
  await takenBack(async undo => {
    const step = async (id, a, b) => {
      try { await fs.rename(a, b); } catch (e) { throw new P.HttpError(409, notMoved(id, e.code || e.message)); }
      undo(`${rel(b)} → ${rel(a)}`, () => fs.rename(b, a));
    };
    for (const n of all) { await fs.rm(aside(n), { recursive: true, force: true }).catch(() => {}); await step(n, at(n), aside(n)); }
    for (const r of moved) await step(r.from, aside(r.from), at(r.to));
  });
  for (const n of all) await fs.rm(aside(n), { recursive: true, force: true }).catch(() => {});
  for (const r of [...moved, ...again]) {
    const to = at(r.to), own = f => realOf(path.join(to, f)) === path.join(realOf(dir), deviceBuildDir(r.to), f);
    for (const f of REWRITTEN) {
      const text = own(f) ? await fs.readFile(path.join(to, f), 'utf8').catch(() => null) : null;
      // (one that cannot be written: gone, its device to be built again)
      if (text !== null) await fs.writeFile(path.join(to, f), rewritten(f, text, r)).catch(() => fs.rm(path.join(to, f), { force: true }));
    }
    for (const [a, b] of namedInBuild(r)) if (own(a)) await fs.rename(path.join(to, a), path.join(to, b)).catch(() => {});
  }
}
