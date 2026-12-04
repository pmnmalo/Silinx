// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A multi-device project of before migrated onto its bench when it opens (#6477, the bench-only design #6431's phase 2,
// core/bench-migrate.js): its version kept first ('before-migrate'), its bench written, its System document removed. A
// project not trusted (imported, cloned: the user's to open as it is) or one its migration refuses (a board with no bench
// part) stays on its System document. A single device project's bench of before, shield/shield.circ.json, is renamed
// bench/bench.circ.json the same way (#6788). A Circuit project or an FPGA single device project with no bench gets its bench
// (#6834, core/project-bench.js: its version kept first, as a System's). A single device's project of before, its files
// at its root, moved into its device's folder (#7013, core/device-folder.js singleDeviceLayout: its version kept first),
// said by the project's opening (its `moved` line). The project's opening (GET /projects/:p) and the MCP's tools run it.
import { isSystemProject } from '../core/project-kind.js';
import { isSystemFile, OLD_BENCH_PATH, BENCH_PATH } from '../core/system-doc.js';
import { readOwn, writeOwn } from './own-files.js';
import fsp from 'node:fs/promises';
import path from 'node:path';

const READ = /\.(sys\.json|circ\.json|stim\.json|ucf|xdc|pcf|lpf|cst|qsf|ccf)$/i;
const running = new Map();

/** The project `name` (P: server/projects.js) migrated onto its bench if it is a multi-device project of before: { migrated:
 *  [its bench's path], removed: [its document's], refused (why not, or null), moved (a single device's files moved into
 *  its folder: the line that says it, #7013) }, or null (nothing to do). Once at a time. */
export function migrateOnOpen(P, name) {
  if (!running.has(name)) running.set(name, migrate(P, name).finally(() => running.delete(name)));
  return running.get(name);
}

async function migrate(P, name) {
  const pj = await P.readProject(name);
  if (pj.trusted === false) return null;
  const files = await P.fileTree(name);
  const bench = (await import('../core/project-bench.js')).missingBench(pj, files);
  // (its bench made, #6834, and a single device's files moved into its folder, #7013: one version of it as it was kept
  // first)
  const plan = bench || !isSystemProject(pj) ? await folderPlan(P, name, files, bench) : null;
  if (bench || plan) {
    // (an older description rewritten by the move: its own version, as it was, before anything moved; else ours)
    if (!(plan && await olderDescription(P, name))) await (await import('./versions.js')).versionBefore(P, name, 'before-migrate');
    if (plan) await P.writeProject(name, plan.project);
    if (bench) await P.writeFile(name, bench.path, bench.text);
    if (plan) {
      for (const m of plan.moves) await P.renameFile(name, m.from, m.to);
      for (const w of plan.writes) await P.writeFile(name, w.path, w.text);
    }
    const { deviceFolderLine } = await import('../core/device-folder.js');
    return { migrated: bench ? [bench.path] : [], removed: [], refused: null, ...(plan ? { moved: deviceFolderLine(name, plan) } : {}) };
  }
  if (!isSystemProject(pj)) return null;
  if (!files.some(isSystemFile) && !files.includes(OLD_BENCH_PATH)) return null;   // (a single device project's bench of before too, #6788)
  const texts = Object.fromEntries(await Promise.all(files.filter((f) => READ.test(f)).map(async (f) => [f, await P.readFile(name, f).catch(() => '')])));
  const { migrateToBench } = await import('../core/bench-migrate.js');
  const r = migrateToBench(files, texts);
  if (!r) return null;
  if (r.error) return { migrated: [], removed: [], refused: r.error };
  await (await import('./versions.js')).versionBefore(P, name, 'before-migrate');
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  for (const f of r.removes) await P.deleteFile(name, f);
  // (the document's name kept, out of the project's files: a tool given it reads the bench, mcp-util.js systemFileArg)
  await writeOwn(P.projectDir(name), MIGRATED, JSON.stringify({ from: r.removes, to: r.writes.map((w) => w.path) }));
  return { migrated: r.writes.map((w) => w.path), removed: r.removes, refused: null };
}

// the plan that moves a single device's project of before into its device's folder (#7013, core/device-folder.js
// singleDeviceLayout: its bench `bench`'s when it has none yet), or null (nothing to move, or SILINX_DEVICE_FOLDERS off)
async function folderPlan(P, name, files, bench) {
  if (process.env.SILINX_DEVICE_FOLDERS !== '1') return null;   // (bin/silinx.js's: the tests of before run with it off)
  const { VIEW_RE } = await import('../core/view-hdl.js');
  const texts = Object.fromEntries(await Promise.all(files.filter((f) => f === BENCH_PATH || VIEW_RE.test(f)).map(async (f) => [f, await P.readFile(name, f).catch(() => '')])));
  if (bench) texts[bench.path] = bench.text;
  const { singleDeviceLayout } = await import('../core/device-folder.js');
  return singleDeviceLayout(await P.readProject(name), bench ? [...files, bench.path] : files, texts);
}

// whether the project `name`'s silinx.json is in an older format (its first write keeps a version of it, #5907)
async function olderDescription(P, name) {
  const { parseDescription, olderProject } = await import('../core/project-json.js');
  try { return olderProject(parseDescription(await fsp.readFile(path.join(P.projectDir(name), 'silinx.json'), 'utf8'), { migrate: false })); } catch { return false; }
}

// where a migration's record is kept: never a project file (as .silinx/merges/last.json, server/merge-projects.js), read
// and written as the project's other own files (server/own-files.js, #6948): no symbolic link followed, written atomically
const MIGRATED = '.silinx/bench-migrated.json';
/** The System documents the project `name`'s migration removed (their paths), [] when none. */
export async function migratedFrom(P, name) {
  try { return JSON.parse(await readOwn(P.projectDir(name), MIGRATED, 'utf8')).from ?? []; } catch { return []; }
}
