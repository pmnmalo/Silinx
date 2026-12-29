// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The builds of a project's devices in the browser edition as its bench is written (#11296, as the local server's
// server/device-builds.js): a renamed device's moved with it, a removed one's gone; in this session's build, and in the
// project's storage (its records, and in a workspace folder its outputs). This browser's serial numbers of their boards with
// them (#11295). Loaded when a bench so written is.
import { takenBack } from '../../core/take-back.js';
import { REWRITTEN, busyProblem, deviceBuildDir, movedByName, movingDir, namedInBuild, notMoved, remadeParts, remadeRecords, rewritten } from '../../core/bench-device-moves.js';

/** Refused: devices renamed or taken off (`moves`) while one of `jobs` runs for the project `name`. */
export function movable(name, moves, jobs) {
  const why = busyProblem(name, moves, jobs.some((j) => j.status === 'running' && String(j.project ?? '').toLowerCase() === name.toLowerCase()));
  if (why) throw Object.assign(new Error(why), { status: 409 });
}

/** The builds of the project `name` after `moves` (deviceMoves'): `store` its storage, `build` this session's or none. */
export async function moveLocalBuilds(name, moves, { store, build = null }) {
  const { renames, drop } = moves, gone = [...drop, ...renames.map((r) => r.to)];
  // (the storage's: all aside first, as two devices may swap their names; one with no build there: nothing to move. One that
  // fails: all as they were)
  const move = (a, b) => store.renamePath(name, a, b).then(() => true, (e) => { if (e.status === 404) return false; throw e; });
  const all = [...new Set([...renames.map((r) => r.from), ...gone])];
  // (a move that cannot be undone is said, with where the build is, #10853)
  await takenBack(async (undo) => {
    const step = async (id, a, b) => {
      try { if (await move(a, b)) undo(`${b} → ${a}`, () => move(b, a)); } catch (e) { throw Object.assign(new Error(notMoved(id, e.message)), { status: 409 }); }
    };
    for (const n of all) { await store.removePath(name, movingDir(n)); await step(n, deviceBuildDir(n), movingDir(n)); }
    for (const r of renames) await step(r.from, movingDir(r.from), deviceBuildDir(r.to));
  });
  for (const n of all) await store.removePath(name, movingDir(n)).catch(() => {});
  const again = remadeRecords(moves);
  for (const r of [...renames, ...again]) {
    const dir = deviceBuildDir(r.to);
    for (const f of REWRITTEN) {
      const text = await store.readText(name, `${dir}/${f}`) ?? (await store.load(name)).files[`${dir}/${f}`];
      // (one that cannot be written: gone, its device to be built again)
      if (typeof text === 'string') await store.writeFile(name, `${dir}/${f}`, rewritten(f, text, r)).catch(() => store.removePath(name, `${dir}/${f}`));
    }
    for (const [a, b] of namedInBuild(r)) await move(`${dir}/${a}`, `${dir}/${b}`).catch(() => {});
  }
  if (build) {
    const files = {};
    for (const [k, v] of Object.entries(build.files)) {
      const r = [...renames, ...again].find((x) => k.startsWith(`${deviceBuildDir(x.from)}/`));
      if (r) {
        const f = k.slice(deviceBuildDir(r.from).length + 1), named = namedInBuild(r).find(([a]) => a === f)?.[1] ?? f;
        files[`${deviceBuildDir(r.to)}/${named}`] = typeof v === 'string' ? rewritten(f, v, r) : v;
      } else if (!gone.some((n) => k.startsWith(`${deviceBuildDir(n)}/`))) files[k] = v;
    }
    build.files = files;
    if (build.nodeReports) build.nodeReports = movedByName(build.nodeReports, moves);
    if (build.nodeViews) build.nodeViews = movedByName(build.nodeViews, moves);   // (its implemented design, #11281)
  }
}

/** What is kept by the names of the devices of the project `name` after `moves`: this browser's serial numbers of their
 *  boards (`serials`: { read(name), write(name, { device: serial }) }), then their builds, then this session's captures (`captures`:
 *  core/capture-settings.js keptCaptures, #11281). One that fails throws, the serial numbers as they were. */
export async function devicesMoved(name, moves, { store, build = null, captures = null, serials }) {
  const was = serials.read(name), now = remadeParts(movedByName(was, moves), moves);
  if (Object.keys(was).length) serials.write(name, now);
  try { await moveLocalBuilds(name, moves, { store, build }); } catch (e) { if (Object.keys(was).length) serials.write(name, was); throw e; }
  captures?.move(name, (kept) => movedByName(kept, moves));
}
