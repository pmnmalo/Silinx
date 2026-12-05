// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of before migrated when it opens, in one place for the server (server/bench-migrate.js: the project's opening,
// GET /projects/:p, and the MCP's tools) and the browser's store (web/js/project-store.js), #7201: the steps the project
// model's phases (#7189) add go here only. In order: a Circuit project or an FPGA single device project with no bench gets
// its bench (#6834, core/project-bench.js); a single device's project of before, its files at its root, moved into its
// device's folder (#7013, core/device-folder.js singleDeviceLayout); a multi-device project of before migrated onto its
// bench (#6477, core/bench-migrate.js), or a single device project's bench of before, shield/shield.circ.json, renamed
// bench/bench.circ.json (#6788). Each step keeps the project's version first ('before-migrate'). A project not trusted
// (imported, cloned: the user's to open as it is) is left as it is, and so are one a newer Silinx saved (read-only, #7190)
// and one the migration refuses (a board with no bench part). The files are the caller's: `io` reads and writes them.
import { isSystemProject } from './project-kind.js';
import { isSystemFile, OLD_BENCH_PATH, BENCH_PATH } from './system-doc.js';
import { missingBench } from './project-bench.js';
import { singleDeviceLayout, deviceFolderLine } from './device-folder.js';
import { migrateToBench } from './bench-migrate.js';
import { VIEW_RE } from './view-hdl.js';
import { newerProject } from './doc-format.js';

// the files a System document's migration reads (its document, circuits, stimuli, constraints)
const SYSTEM_READ = /\.(sys\.json|circ\.json|stim\.json|ucf|xdc|pcf|lpf|cst|qsf|ccf)$/i;

/**
 * The project `io.project` (its silinx.json; `io.files` its paths) migrated when it opens: { migrated: [its bench's path],
 * removed: [its System document's], refused (why not, or null), moved (a single device's files moved into its folder: the
 * line that says it, #7013) }, or null (nothing to do). `io`: { name, project, files, deviceFolders (whether a single
 * device's files move into its folder), read(path) → its text, older() → whether its silinx.json is in an older format
 * (its own version kept by its first write then), keepVersion() (a version of it as it is, 'before-migrate'),
 * writeProject(pj), writeFile(path, text), renameFile(from, to), deleteFile(path), migrated?({ from, to }) (the System
 * documents removed, recorded) }.
 */
export async function openMigration(io) {
  const pj = io.project, files = io.files;
  // (not trusted, or a project of a newer Silinx version, read-only: #7190)
  if (pj?.trusted === false || newerProject(pj)) return null;
  const bench = missingBench(pj, files);
  // (its bench made, #6834, and a single device's files moved into its folder, #7013: one version of it as it was kept
  // first)
  const plan = bench || !isSystemProject(pj) ? await folderPlan(io, bench) : null;
  if (bench || plan) {
    // (an older description rewritten by the move: its own version, as it was, before anything moved; else ours)
    if (!(plan && await io.older())) await io.keepVersion();
    if (bench) await io.writeFile(bench.path, bench.text);
    if (plan) {
      for (const m of plan.moves) await io.renameFile(m.from, m.to);
      for (const w of plan.writes) await io.writeFile(w.path, w.text);
      // (its description last, #7191: a single device's settings then put on its bench's part as written)
      await io.writeProject(plan.project);
    }
    return { migrated: bench ? [bench.path] : [], removed: [], refused: null, ...(plan ? { moved: deviceFolderLine(io.name, plan) } : {}) };
  }
  if (!isSystemProject(pj)) return null;
  if (!files.some(isSystemFile) && !files.includes(OLD_BENCH_PATH)) return null;   // (a single device project's bench of before too, #6788)
  const r = migrateToBench(files, await texts(io, files.filter((f) => SYSTEM_READ.test(f))));
  if (!r) return null;
  if (r.error) return { migrated: [], removed: [], refused: r.error };
  await io.keepVersion();
  for (const w of r.writes) await io.writeFile(w.path, w.text);
  for (const f of r.removes) await io.deleteFile(f);
  if (io.migrated) await io.migrated({ from: r.removes, to: r.writes.map((w) => w.path) });
  return { migrated: r.writes.map((w) => w.path), removed: r.removes, refused: null };
}

// the plan that moves a single device's project of before into its device's folder (#7013, its bench `bench`'s when it
// has none yet), or null (nothing to move, or the device folders off)
async function folderPlan(io, bench) {
  if (!io.deviceFolders) return null;
  const t = await texts(io, io.files.filter((f) => f === BENCH_PATH || VIEW_RE.test(f)));
  if (bench) t[bench.path] = bench.text;
  return singleDeviceLayout(io.project, bench ? [...io.files, bench.path] : io.files, t);
}

// the texts of the files `paths` (an unread one empty)
async function texts(io, paths) {
  return Object.fromEntries(await Promise.all(paths.map(async (f) => [f, await io.read(f).catch(() => '')])));
}
