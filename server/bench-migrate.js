// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A multi-device project of before migrated onto its bench when it opens (#6477, the bench-only design #6431's phase 2,
// core/bench-migrate.js): its version kept first ('before-migrate'), its bench written, its System document removed. A
// project not trusted (imported, cloned: the user's to open as it is) or one its migration refuses (a board with no bench
// part) stays on its System document. A single device project's bench of before, shield/shield.circ.json, is renamed
// bench.circ.json the same way (#6788). A Circuit project or an FPGA single device project with no bench gets its bench
// (#6834, core/project-bench.js: its version kept first, as a System's). A single device's project of before, its files
// at its root, moved into its device's folder (#7013, core/device-folder.js singleDeviceLayout: its version kept first),
// said by the project's opening (its `moved` line). The project's opening (GET /projects/:p) and the MCP's tools run it; its
// steps are core/project-open.js's, the browser's store's too (#7201).
import { readOwn, writeOwn } from './own-files.js';
import { openingSays } from './said.js';
import fsp from 'node:fs/promises';
import path from 'node:path';

const running = new Map();

/** The project `name` (P: server/projects.js) migrated onto its bench if it is a multi-device project of before: { migrated:
 *  [its bench's path], removed: [its document's], refused (why not, or null), moved (a single device's files moved into
 *  its folder: the line that says it, #7013) }, or null (nothing to do). Once at a time. */
export function migrateOnOpen(P, name) {
  if (!running.has(name)) running.set(name, openingSays(name, () => open(P, name)).finally(() => running.delete(name)));
  return running.get(name);
}

// (a change that a stop left halfway finished first, #11406, #11407: said with the opening's other lines)
async function open(P, name) {
  // (the workspace's renames before all, so that the project has its folder; then what a git command that a stop left before the
  // import gate brought, its files through it as git left them)
  await P.settleRenames().catch(() => {});
  const gate = await (await import('./gate-mark.js')).settleGate(name).catch(() => []);
  const lines = [...gate, ...await (await import('./change-note.js')).settleOnOpen(name)];
  // (the settings or a record that cannot be read, kept beside: #11552)
  const [{ damagedLines }, { recordFiles }, { configPath }] = await Promise.all([import('./damaged-files.js'), import('./config-records.js'), import('./toolchain.js')]);
  const records = recordFiles();
  lines.push(...damagedLines(records.length ? [configPath(), ...records] : []));
  if (!lines.length) return migrate(P, name);
  const m = await migrate(P, name).catch(() => null);
  return { migrated: [], removed: [], refused: null, ...m, moved: [...lines, ...(m?.moved ? [m.moved] : [])].join('\n') };
}

async function migrate(P, name) {
  const pj = await P.readProject(name);
  if (pj.trusted === false) return null;
  const { openMigration } = await import('../core/project-open.js');
  // (its description as stored when it is of an older format, as writeProject's first save keeps it, #5907: else the one read)
  // (none kept because the project kept changing while it was read, #9931: nothing migrated, till its next opening)
  const versionBefore = async () => {
    const v = await (await import('./versions.js')).versionBefore(P, name, 'before-migrate', { json: await olderStored(P, name) });
    if (v?.unsettled) throw Object.assign(new Error(v.error), { unsettled: true });
    return v;
  };
  return openMigration({
    name, project: pj, files: await P.fileTree(name),
    read: (f) => P.readFile(name, f), version: () => storedVersion(P, name), keepVersion: versionBefore,
    // (the project as it is now, after a step of the opening: #8302's constraints step in the same opening)
    refresh: async () => ({ project: await P.readProject(name), files: await P.fileTree(name) }),
    writeProject: (j, o) => P.writeProject(name, j, o), writeFile: (f, t) => P.writeFile(name, f, t),
    // (a folder moved onto its empty place, the device's folder's src/ a new project made, never in its file tree: that
    // place removed first, else the move failed and the project was moved again, a version kept, each time it opened, #7298)
    renameFile: async (from, to) => { await removeIfEmpty(P.projectDir(name), to); return P.renameFile(name, from, to, { kept: true }); },
    deleteFile: (f) => P.deleteFile(name, f),
    // (the document's name kept, out of the project's files: a tool given it reads the bench, mcp-util.js systemFileArg)
    migrated: (m) => writeOwn(P.projectDir(name), MIGRATED, JSON.stringify(m)),
  });
}

// the folder `rel` of the project's folder `dir` removed when no file is in it (empty folders only, none followed through a
// symbolic link); anything else left as it is
async function removeIfEmpty(dir, rel) {
  const full = path.join(dir, rel);
  if (!full.startsWith(dir + path.sep)) return;
  const empty = async (d) => {
    const st = await fsp.lstat(d).catch(() => null);
    if (!st?.isDirectory()) return false;
    for (const e of await fsp.readdir(d)) if (!await empty(path.join(d, e))) return false;
    return true;
  };
  if (await empty(full)) await fsp.rm(full, { recursive: true });
}

// the version of the project `name`'s silinx.json as stored (#7426: its layout's migration by it), 1 when none is said
async function storedVersion(P, name) {
  const { parseDescription } = await import('../core/project-json.js');
  const { versionField } = await import('../core/doc-envelope.js');
  try { return versionField(parseDescription(await fsp.readFile(path.join(P.projectDir(name), 'silinx.json'), 'utf8'), { migrate: false })) ?? 1; } catch { return 1; }
}

// the project `name`'s silinx.json as stored when it is in an older format (its first write keeps a version of it, #5907),
// else null
async function olderStored(P, name) {
  const { parseDescription, olderProject } = await import('../core/project-json.js');
  try { const pj = parseDescription(await fsp.readFile(path.join(P.projectDir(name), 'silinx.json'), 'utf8'), { migrate: false }); return olderProject(pj) ? pj : null; } catch { return null; }
}

// where a migration's record is kept: never a project file (as .silinx/merges/last.json, server/merge-projects.js), read
// and written as the project's other own files (server/own-files.js, #6948): no symbolic link followed, written atomically
const MIGRATED = '.silinx/bench-migrated.json';
/** The System documents the project `name`'s migration removed (their paths), [] when none. */
export async function migratedFrom(P, name) {
  try { return JSON.parse(await readOwn(P.projectDir(name), MIGRATED, 'utf8')).from ?? []; } catch { return []; }
}
