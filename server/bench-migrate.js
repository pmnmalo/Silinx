// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System project of before migrated onto its bench when it opens (#6477, the bench-only design #6431's phase 2,
// core/bench-migrate.js): its version kept first ('before-migrate'), its bench written, its System document removed. A
// project not trusted (imported, cloned: the user's to open as it is) or one its migration refuses (a board with no bench
// part) stays on its System document. A Board project's bench of before, shield/shield.circ.json, is renamed
// bench/bench.circ.json the same way (#6788). A Circuit project or an FPGA Board project with no bench gets its bench
// (#6834, core/project-bench.js: its version kept first, as a System's). The project's opening (GET /projects/:p) and
// the MCP's tools run it.
import { isSystemProject } from '../core/project-kind.js';
import { isSystemFile, OLD_BENCH_PATH } from '../core/system-doc.js';
import fsp from 'node:fs/promises';
import path from 'node:path';

const READ = /\.(sys\.json|circ\.json|stim\.json|ucf|xdc|pcf|lpf|cst|qsf|ccf)$/i;
const running = new Map();

/** The project `name` (P: server/projects.js) migrated onto its bench if it is a System project of before: { migrated:
 *  [its bench's path], removed: [its document's], refused (why not, or null) }, or null (nothing to do). Once at a time. */
export function migrateOnOpen(P, name) {
  if (!running.has(name)) running.set(name, migrate(P, name).finally(() => running.delete(name)));
  return running.get(name);
}

async function migrate(P, name) {
  const pj = await P.readProject(name);
  if (pj.trusted === false) return null;
  const files = await P.fileTree(name);
  const bench = (await import('../core/project-bench.js')).missingBench(pj, files);
  if (bench) {
    await (await import('./versions.js')).versionBefore(P, name, 'before-migrate');   // (the project as it was, Pedro's #6834)
    await P.writeFile(name, bench.path, bench.text);
    return { migrated: [bench.path], removed: [], refused: null };
  }
  if (!isSystemProject(pj)) return null;
  if (!files.some(isSystemFile) && !files.includes(OLD_BENCH_PATH)) return null;   // (a Board project's bench of before too, #6788)
  const texts = Object.fromEntries(await Promise.all(files.filter((f) => READ.test(f)).map(async (f) => [f, await P.readFile(name, f).catch(() => '')])));
  const { migrateToBench } = await import('../core/bench-migrate.js');
  const r = migrateToBench(files, texts);
  if (!r) return null;
  if (r.error) return { migrated: [], removed: [], refused: r.error };
  await (await import('./versions.js')).versionBefore(P, name, 'before-migrate');
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  for (const f of r.removes) await P.deleteFile(name, f);
  // (the document's name kept, out of the project's files: a tool given it reads the bench, mcp-util.js systemFileArg)
  const rec = migratedRecord(P, name);
  await fsp.mkdir(path.dirname(rec), { recursive: true });
  await P.writeAtomic(rec, JSON.stringify({ from: r.removes, to: r.writes.map((w) => w.path) }));
  return { migrated: r.writes.map((w) => w.path), removed: r.removes, refused: null };
}

// where a migration's record is kept: never a project file (as .silinx/merges/last.json, server/merge-projects.js)
const migratedRecord = (P, name) => path.join(P.projectDir(name), '.silinx', 'bench-migrated.json');
/** The System documents the project `name`'s migration removed (their paths), [] when none. */
export async function migratedFrom(P, name) {
  try { return JSON.parse(await fsp.readFile(migratedRecord(P, name), 'utf8')).from ?? []; } catch { return []; }
}
