// Project storage: one directory per project with a silinx.json descriptor.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import '../core/mcu-chips.js';   // (the microcontroller chips' pins, #7662: loaded when first used in the page, at once here)
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { realOf, nativeRealOf, hiddenName, within, readWithin, createWithin } from './paths.js';
import { foldName } from '../core/fold-name.js';
import { listedDamaged, listedProject, onceListed, readBytes, readText, sourcesOf, spelledPath } from '../core/project-read.js';
import { deleteIn, newNameRefusal, renameIn } from '../core/project-move.js';
import { nameRefusal, savedOver, versionNotKept, writeDescription, writeOver, writeRefusal } from '../core/project-write.js';
import { fileOnTheWay, fsFailure } from './fs-error.js';
import { mapLimit, filesOf } from './concurrent.js';
import { moveFlushed, renameOver, replaceFlushed, writeFlushed } from './flushed.js';
export { renameOver };
import { PROJECT_NAME_RE, projectNameError } from '../core/project-name.js';
import { exampleName } from '../core/examples.js';
import { BENCH_PATH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { projectWithBench, benchSettingsKey } from '../core/device-settings.js';
import { ON_BENCH } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { projectJsonText } from '../core/project-defaults.js';
import { say } from './said.js';
import { githubNotMoved, renameProblem, renamedFile } from '../core/project-rename.js';
import { withFileLock } from './project-lock.js';
import { beingMade, making } from './project-making.js';
import { langOfPath } from '../core/file-kinds.js';
import { trashTime, expiredTrash } from '../core/trash.js';
import { fileEntry } from '../core/project-entries.js';
import { formatVersion } from '../core/doc-format.js';
import { noteRewrite } from '../core/text-tag.js';
import { isBytes, sameEncoding, textOfBytes } from '../core/file-bytes.js';
import { noteWritten, noteInPlace, noteRemoved, noteGone, noteMoving } from './own-writes.js';
import { UNRECORDED } from '../core/trust.js';
import * as trustStore from './trust-store.js';
import * as backupStore from './backup-store.js';
import { forgetProjectSerials, moveProjectSerials } from './board-serials.js';
import { noted, notedRenames, noteRename, forgetRename, renameLeft, sayAtOpening } from './change-note.js';
import { projectRenameFinished, projectRenameTakenBack, projectRenameUnsettled } from '../core/change-note.js';
import { acceptGate, forgetAccepted, gateBeforeRename, gatePending, hasAccepted, moveAccepted } from './gate-mark.js';
import { parseDescription, damagedMessage, damagedText, readDescription } from '../core/project-json.js';
import { currentWorkspace, refuseUserWorkspaceInTests } from './workspace-folder.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXAMPLES_DIR = path.join(HERE, '..', 'examples');
// the test designs (#1746): the designs Silinx is tested with, a category of New Project's templates apart from the
// examples (core/test-designs.js)
export const TEST_DESIGNS_DIR = path.join(HERE, '..', 'test-designs');

/** The template folders of a kind (examples or test designs): the names of those that have a silinx.json. */
export function templateNames(dir) {
  let ents = [];
  try { ents = fsSync.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return ents.filter(d => d.isDirectory() && fsSync.existsSync(path.join(dir, d.name, PROJECT_FILE))).map(d => d.name);
}

export const PROJECT_FILE = 'silinx.json';

/** An example's description and files: { project, files: { path: text } } (silinx.json apart; #2826: a link to it
 *  opens the project of that name as it is when it has the same files). */
export function exampleFiles(given) {
  const name = exampleName(given);   // (an example's old name, #5894)
  const dir = path.join(EXAMPLES_DIR, String(name));
  if (!/^[a-z0-9_-]+$/i.test(String(name)) || !fsSync.existsSync(path.join(dir, PROJECT_FILE))) throw new HttpError(404, `unknown example '${name}'`);
  const files = {};
  const walk = sub => {
    for (const d of fsSync.readdirSync(path.join(dir, sub), { withFileTypes: true })) {
      const rel = sub ? `${sub}/${d.name}` : d.name;
      if (d.isDirectory()) walk(rel);
      else if (d.isFile() && rel !== PROJECT_FILE) files[rel] = fsSync.readFileSync(path.join(dir, rel), 'utf8');
    }
  };
  walk('');
  return { project: parseDescription(fsSync.readFileSync(path.join(dir, PROJECT_FILE), 'utf8')), files };
}

export function workspaceDir() { refuseUserWorkspaceInTests(); return currentWorkspace(); }   // (SILINX_WORKSPACE, else the one chosen, else the default, #8876)

const projectFile = async dir => path.join(dir, PROJECT_FILE);

const NAME_RE = PROJECT_NAME_RE;   // (core/project-name.js: the page's, the stores', the MCP's, #3538)

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
// a file system error on `full` (in the project's folder `dir`) as an HttpError with the project's path (#3537), any
// other error as it is
const fsHttpError = async (e, dir, full) => { const f = await fsFailure(e, dir, full); return f ? new HttpError(f.status, f.message) : e; };

// (the name's rule keeps the folder in the workspace; the check after it says so where CodeQL's js/path-injection sees
// it, as safeJoin's: a resolved path that starts with its root's, #3648)
export function projectDir(name) {
  const place = projectPlace(name);
  return making(name)?.dir ?? place;   // (being made by this command: the hidden folder it is made in, #11405)
}
/** The project's place in the workspace, whether it is being made or not. */
export function projectPlace(name) {
  const bad = projectNameError(name);
  if (bad) throw new HttpError(400, bad);
  const ws = path.resolve(workspaceDir()), dir = path.resolve(ws, name);
  if (!dir.startsWith(ws + path.sep)) throw new HttpError(400, `invalid project name '${name}'`);
  return dir;
}

// Resolve a project-relative path, refusing anything that escapes the project folder (by a symbolic link too, #1234).
// at: a call's reading (readingOf), its folder resolved once.
export function safeJoin(dir, rel, at = null) {
  if (!rel || typeof rel !== 'string') throw new HttpError(400, 'missing path');
  const root = path.resolve(dir), full = path.resolve(root, rel);
  if (full === root) return root;
  if (!full.startsWith(root + path.sep) || !within(dir, full, at?.root)) throw new HttpError(400, 'path escapes project');
  return full;
}

// (core/file-kinds.js's one rule, as the browser edition's: a GateMate's .ccf a constraints file too, #4766)
export const langOf = langOfPath;

export async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }

// when a project last changed (ms): its newest file, the build's outputs and hidden folders aside (#1156); its folders
// read and its files statted a few at a time, not one after another (#4775)
async function lastChange(dir) {
  const files = await filesOf(dir, { skip: name => name.startsWith('.') || name === 'build' });
  const times = await mapLimit(files, STATS, async rel => (await fs.stat(path.join(dir, rel)).catch(() => null))?.mtimeMs || 0);
  return Math.round(Math.max(0, ...times));
}
const STATS = 32;   // (the file-system calls waiting at once)

export async function listProjects() {
  const ws = workspaceDir();
  await fs.mkdir(ws, { recursive: true });
  await settleRenames().catch(() => {});   // (one that a stop left halfway, #11407: before the records of folders gone go)
  // (the records of folders deleted outside Silinx, #6931; none while one moves, in this process or another)
  if (!renaming && !notedRenames(trustStore.folderKey(ws)).length) await trustStore.prune(ws);
  // (a folder whose name is no project's is none, whatever it holds: no route opens it, #3522)
  const ents = (await fs.readdir(ws, { withFileTypes: true })).filter(ent => ent.isDirectory() && !ent.name.startsWith('.') && NAME_RE.test(ent.name));
  // (the projects looked at a few at a time, #4775)
  const out = await mapLimit(ents, 4, async ent => {
    const dir = path.join(ws, ent.name);
    let text;
    try { text = await fs.readFile(await projectFile(dir), 'utf8'); } catch { return null; }   // (not a project)
    // a silinx.json that is no description (a merge's conflict marks, an editor's mistake, #4755): the project listed,
    // damaged, with why, its name taken; never hidden as if it were none
    let pj;
    try { pj = readDescription(text); }
    catch (e) { return listedDamaged(ent.name, damagedText(e), await lastChange(dir)); }
    // (a single device's top on its bench part, #7191; a bench that cannot be read is its own project's trouble, never
    // the list's, #11410)
    try { pj = await readWithBench(dir, pj, await benchText(dir)); }
    catch (e) { return listedDamaged(ent.name, `its ${BENCH_PATH} cannot be read: ${e.message}`, await lastChange(dir)); }
    return listedProject(ent.name, pj, await lastChange(dir));
  });
  return out.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

// a project cloned from a repository (#3195, server/git.js): untrusted until the user trusts it (#2830), its mark kept in
// .git, not in silinx.json, which stays the repository's (a clone shows no change). An untrusted project put in a
// repository keeps its mark there too (keepTrustInRepo), so that what git checks out (a pull, a merge) never trusts
// it: the project's own repository's .git/silinx-trust.json, or the workspace's .git/silinx-trust/<project>.json (a
// repository of several projects). A mark that cannot be read is an untrusted one.
export const CLONE_TRUST = path.join('.git', 'silinx-trust.json');
const trustMarks = dir => [path.join(dir, CLONE_TRUST), path.join(path.dirname(dir), '.git', 'silinx-trust', `${path.basename(dir)}.json`)];
// (read without holding the server's thread, #4775)
const cloneTrust = async dir => {
  const mark = await ownMark(dir);
  // (what a git command brought has not passed the import gate, the server stopped before it: untrusted till then)
  return mark ?? (await gatePending(dir) ? { trusted: false } : null);
};
const ownMark = async dir => {
  for (const f of trustMarks(dir)) {
    let text;
    try { text = await fs.readFile(f, 'utf8'); } catch { continue; }
    try { const m = JSON.parse(text); return m && typeof m === 'object' ? m : { trusted: false }; } catch { return { trusted: false }; }
  }
  return null;
};

/** An untrusted project in a repository (root: 'project', its own, or 'workspace', server/git.js repoOf): its mark kept
 *  in the repository's .git, never in what git tracks. A trusted project: nothing (false); fromOutside: one that a pull
 *  brought, untrusted whatever its silinx.json says. */
export async function keepTrustInRepo(name, root, { fromOutside = false } = {}) {
  const pj = await readProject(name);
  if (pj.trusted !== false && !fromOutside) return false;
  const f = trustMarks(projectDir(name))[root === 'workspace' ? 1 : 0];
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, JSON.stringify({ trusted: false, ...(pj.madeBy === 'mcp' ? { madeBy: 'mcp' } : {}) }) + '\n', { flush: true });
  return true;
}

// the revision of a description (#4726): its file's text hashed, an HTTP entity tag. A page writes its description back
// only over the one it read (If-Match), so that a change made meanwhile (the MCP server's, another tab's) is not lost
const descriptionEtag = text => `"${crypto.createHash('sha256').update(text).digest('base64url').slice(0, 27)}"`;
const etags = new WeakMap();   // a description read or written -> its revision
/** A version of the project as it is now (server/versions.js saveVersion): core/drawing-sync.js's, before an HDL file
 *  changed outside Silinx is made again from its drawing (#5872). */
export async function saveVersion(name, opts = {}) {
  return (await import('./versions.js')).saveVersion(await import('./projects.js'), name, opts);
}

/** The revision of a description readProject read or writeProject wrote (undefined for any other object). */
export const etagOf = pj => etags.get(pj);

// The trust records (#4735, server/trust-store.js): the first time, the workspace's projects trusted until then (their
// silinx.json and their repository's mark) recorded, once
let migrating = null;
async function migrateTrust() {
  const list = [];
  for (const n of await fs.readdir(workspaceDir()).catch(() => [])) {
    const dir = path.join(workspaceDir(), n);
    if (n.startsWith('.') || projectNameError(n)) continue;
    let pj;
    try { pj = parseDescription(await fs.readFile(path.join(dir, PROJECT_FILE), 'utf8')); } catch { continue; }
    if (pj?.trusted !== false && !await cloneTrust(dir)) list.push({ dir, id: typeof pj?.id === 'string' ? pj.id : null });
  }
  await trustStore.migrate(list);
}
export async function recordedTrust(dir, id) {
  if (!trustStore.hasRecords()) { migrating ||= migrateTrust().finally(() => { migrating = null; }); await migrating; }
  const ok = trustStore.isRecorded(dir, typeof id === 'string' ? id : null);
  if (ok) await trustStore.claim(dir, id);   // (a record made with no id takes the project's, #6931)
  return ok;
}

export async function readProject(name) {
  const dir = projectDir(name);
  let pj, text;
  try { text = await fs.readFile(await projectFile(dir), 'utf8'); }
  catch { throw new HttpError(404, `project '${name}' not found`); }
  try { pj = readDescription(text); }
  catch (e) { throw new HttpError(422, damagedMessage(name, e)); }
  // (a single device's settings on its bench part, #7191: read into the project as they were in its description; its
  // revision theirs too)
  const bench = await benchText(dir);
  pj = await readWithBench(dir, pj, bench);
  etags.set(pj, descriptionEtag(text + benchSettingsKey(bench)));
  const ct = await cloneTrust(dir);
  if (ct) Object.assign(pj, { trusted: false }, ct.madeBy ? { madeBy: ct.madeBy } : {});
  // (#4735: and a record of its folder outside it, server/trust-store.js; none: untrusted, said as one Silinx did not make)
  if (pj.trusted !== false && !await recordedTrust(dir, pj.id)) Object.assign(pj, { trusted: false, madeBy: UNRECORDED });
  pj.name = name;
  pj.files ||= [];
  return pj;
}

// Per-project mutex: every read-modify-write of silinx.json runs under it, so concurrent requests
// (API, CLI, several browser tabs) cannot lose each other's updates; and across processes (the MCP server's, the CLI's,
// another server's: a lock file, #4726), once this process's turn came.
const locks = new Map();
// two projects' locks (a rename's: its old name's and its new one's) taken in one order, their names', whoever asks:
// A to B and B to A at once wait for each other, never for ever (#4755)
function withProjectLocks(names, fn) {
  const keys = [...new Set(names.map(n => String(n).toLowerCase()))].sort();
  return keys.reduceRight((run, key) => () => withProjectLock(key, run), fn)();
}
// inside a project's lock: its silinx.json still there (a write after Delete Project or Rename Project never makes its
// folder again, #4755)
async function requireProject(name) {
  if (!await exists(await projectFile(projectDir(name)))) throw new HttpError(404, `project '${name}' not found`);
}
// inside a project's lock, before a write of its files (`rel`; build/'s, a run's outputs, apart): a project of a newer
// Silinx version is read-only, nothing of it written (#7190, core/doc-format.js newerProjectRefusal)
async function requireWritable(name, rel = null) {
  if (rel != null && /^build\//.test(rel)) return;   // (not read)
  let pj = null;
  try { pj = parseDescription(await fs.readFile(await projectFile(projectDir(name)), 'utf8'), { migrate: false }); } catch { return; }
  const refused = writeRefusal(name, pj);
  if (refused) throw new HttpError(409, refused);
}
// Re-entered (#4757): a sequence of writes that holds the project's lock (lockProject: a merge, its undo) calls
// writeFile, writeProject… under it, which take it again: they run at once, as the holder's, never wait for it. What
// the holder started and that runs after it released the lock waits as any other
const holding = new AsyncLocalStorage();   // -> { key, held, parent }: the locks the current call holds
const holdsAny = () => { for (let h = holding.getStore(); h; h = h.parent) if (h.held) return true; return false; };
const holds = key => { for (let h = holding.getStore(); h; h = h.parent) if (h.key === key && h.held) return true; return false; };
function withProjectLock(name, fn) {
  name = String(name).toLowerCase();   // case-insensitive file systems: Foo and foo are one folder
  if (holds(name)) return Promise.resolve().then(fn);
  const prev = locks.get(name) || Promise.resolve();
  const run = prev.then(() => withFileLock(workspaceDir(), name, () => {
    const h = { key: name, held: true, parent: holding.getStore() };
    return holding.run(h, async () => fn()).finally(() => { h.held = false; });
  }));
  const tail = run.catch(() => {});
  locks.set(name, tail);
  tail.then(() => { if (locks.get(name) === tail) locks.delete(name); });
  return run;
}

/** fn() run holding the project's lock, whatever it writes through this module under it (a merge and its undo, #4757):
 *  no other request, tab or process writes the project meanwhile. */
export const lockProject = (name, fn) => withProjectLock(name, fn);

/** A file written atomically (a hidden temp file beside it, then renamed over it): a concurrent reader (a watcher,
 *  another process, a shared project's followers, #3183) or a crash never sees it half-written or empty. */
// dir: the project's folder, the temporary file checked to be in it once open (#4744)
// a file written whole and flushed to the disk (#4758): renamed in only once its text is there, so that a crash (a
// power cut) leaves the file before or the file after, never an empty or truncated one
export async function writeAtomic(full, text, dir = null) {
  // (a project being made: its folders flushed together before it is moved into place, server/new-project-dir.js)
  let own;
  await replaceFlushed(full, text, { folder: !beingMade(), write: async tmp => {
    await (dir ? createWithin(dir, tmp, text) : writeFlushed(tmp, text));
    own = noteWritten(full, text);   // (this server's own: not told to the page that asked, #4726)
  } });
  noteInPlace(own);
}

// Atomic write (temp file + rename): a concurrent reader never sees a half-written silinx.json.
// The top and simulation top must be identifiers (#1431): build/<top>.bit and the like are paths of the project.
// what changed a project's files or description (#5740: its automatic versions, server/versions.js): fn(name) after
// each write, deletion, rename and description written (never for build/'s files)
const changeHooks = new Set();
export const onProjectChange = fn => { changeHooks.add(fn); return () => changeHooks.delete(fn); };
const changed = name => { const m = making(name); if (m) m.told = true; else tellChanged(name); };   // (one being made: told once it is there)
export const tellChanged = name => { for (const fn of changeHooks) { try { fn(name); } catch { /* a hook's own */ } } };

// the text of a project's bench (`dir` its folder), null when it has none (#7191: its single device's settings)
const benchText = dir => fs.readFile(safeJoin(dir, BENCH_PATH), 'utf8').catch(() => null);
// the project `pj` read with its bench `bench` (its text, or null); with none, the devices of its bench of format 3 in bench/
// (a project not migrated yet, an untrusted clone's, #7426): what it is its bench's, never its description's (#7925)
const readWithBench = async (dir, pj, bench) => (bench != null ? projectWithBench(pj, bench, null, await benchCircuits(dir, bench))
  : projectWithBench(pj, null, await fs.readFile(safeJoin(dir, FOLDER_BENCH_PATH), 'utf8').catch(() => null)));
// the project's circuits ({ path: text }) when its bench places one (#7716: their devices the bench's, what the project is
// with them, #7925), else null
async function benchCircuits(dir, bench) {
  if (!/"type"\s*:\s*"module:/.test(bench ?? '')) return null;
  const out = {};
  const walk = async (rel) => {
    for (const e of await fs.readdir(rel ? safeJoin(dir, rel) : dir, { withFileTypes: true }).catch(() => [])) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) await walk(r);
      else if (/\.circ\.json$/i.test(e.name) && r !== BENCH_PATH) out[r] = await fs.readFile(safeJoin(dir, r), 'utf8').catch(() => null);
    }
  };
  await walk('');
  return out;
}

const notKept = name => (rel, why) => say(name, versionNotKept(name, rel, why));   // (#10853)

// kept: the project's version kept already (core/project-open.js's format 6, #7925: kept before its bench was written), none
// kept by this write
async function writeProjectUnlocked(name, pj, { kept: versionKept = false } = {}) {
  const dir = projectDir(name);
  const bench = await benchText(dir);
  const clean = JSON.parse(projectJsonText(name, pj));   // (core/project-defaults.js, as the browser edition's, #4766)
  const ct = await cloneTrust(dir);
  if (ct) { delete clean.trusted; delete clean.madeBy; }   // (a clone's: in .git, #3195)
  // (#4735: a project with no trust record: untrusted by the record's absence, nothing of it written)
  const unrecorded = clean.madeBy === UNRECORDED;
  if (unrecorded) { delete clean.trusted; delete clean.madeBy; }
  const file = path.join(dir, PROJECT_FILE);
  // (its first save in this Silinx's version, #5907: the project as it was kept first, a version; its error never stops
  // the save, as a document's, #5906)
  const wasText = await fs.readFile(file, 'utf8').catch(() => null);
  let was = null, asIs = null;
  try { if (wasText !== null) { was = parseDescription(wasText, { migrate: false }); asIs = JSON.parse(wasText.replace(/^\uFEFF/, '')); } } catch { /* damaged: written over, as before */ }
  const asKept = json => (ct ? { ...json, trusted: false, ...(ct.madeBy ? { madeBy: ct.madeBy } : {}) } : unrecorded ? { ...json, trusted: false, madeBy: UNRECORDED } : json);
  let text = null;
  // (core/project-write.js, as the browser edition's; its bench's devices as read, its circuits' among them, #7716)
  const done = await writeDescription({
    fail,
    keepVersion: async json => (await import('./versions.js')).versionBefore(await import('./projects.js'), name, 'before-migrate', { json }),
    notKept: notKept(name),
    writeBench: t => writeAtomic(safeJoin(dir, BENCH_PATH), t, dir),
    writeJson: async json => {
      text = JSON.stringify(json, null, 2) + '\n';
      await writeAtomic(file, text);
    },
  }, name, clean, { was, asStored: asIs, bench, devices: pj?.[ON_BENCH], kept: versionKept });
  if (!done) {   // (nothing written: its text as it was)
    const kept = withBenchDevices(asKept(clean), bench);
    etags.set(kept, descriptionEtag(wasText + benchSettingsKey(bench)));
    return kept;
  }
  // (its bench's devices as it was read, #7892)
  const out = withBenchDevices(asKept(clean), done.bench ?? bench);
  etags.set(out, descriptionEtag(text + benchSettingsKey(done.bench ?? bench)));
  if (done.bench) noteRewrite(out, bench, done.bench);
  changed(name);
  return out;
}

/** The page's description written whole. ifMatch (#4726): only over the revision it read, else a 412 whose `project`
 *  and `etag` are the current ones (the page merges its change into it and writes again). */
export function writeProject(name, pj, { ifMatch = null, kept: versionKept = false } = {}) {
  projectDir(name);
  return withProjectLock(name, async () => {
    let cur = null;
    try { cur = await readProject(name); } catch (e) { if (e.status !== 404 || !await exists(projectDir(name))) throw e; /* a new project, its folder made */ }
    if (ifMatch && cur && etagOf(cur) !== ifMatch) {
      throw Object.assign(new HttpError(412, `the project '${name}' was changed meanwhile (by another tab or process)`), { project: cur, etag: etagOf(cur) });
    }
    return writeProjectUnlocked(name, cur ? savedOver(pj, cur) : pj, { kept: versionKept });
  });
}

/** The user trusts a project from outside (#2830): the vendor tools and programming may run for it. */
export async function trustProject(name) {
  const out = await updateProject(name, pj => { const { trusted, madeBy, ...rest } = pj; return rest; });   // eslint-disable-line no-unused-vars
  // (none in a git worktree's .git, a file)
  for (const f of trustMarks(projectDir(name))) await fs.rm(f, { force: true }).catch(e => { if (e.code !== 'ENOTDIR') throw e; });
  await acceptGate(projectDir(name));
  await trustStore.record(projectDir(name), out.id);   // (#4735: its record, outside it)
  return out;
}

/** Read silinx.json, let `fn(pj)` change it (or return a new object), write it back, all under the project lock. */
export function updateProject(name, fn) {
  projectDir(name);
  return withProjectLock(name, async () => {
    const pj = await readProject(name);
    const next = (await fn(pj)) ?? pj;
    return writeProjectUnlocked(name, next);
  });
}

// (a sub-folder moved or deleted since its parent was listed, as a device's folder renamed: left out, never a 500, #9077)
export async function walk(dir, base = '') {
  const out = [], ents = await fs.readdir(path.join(dir, base), { withFileTypes: true }).catch(e => { if (base && ['ENOENT', 'ENOTDIR'].includes(e.code)) return []; throw e; });
  for (const ent of ents) {
    if (ent.name.startsWith('.') || (base === '' && ent.name === 'build')) continue;
    const rel = base ? `${base}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...await walk(dir, rel));
    // a symbolic link is not a project file (it may lead out of the project: an export would take
    // the file it points to)
    else if (ent.isFile()) out.push(rel);
  }
  return out;
}

export async function fileTree(name) {
  return (await walk(projectDir(name))).filter(f => f !== PROJECT_FILE).sort();
}

// (a project made: server/project-create.js, #9476)
export { createProject, boardConstraints } from './project-create.js';

export async function deleteProject(name) {
  const dir = projectDir(name);
  // (under its lock: a write in progress ends first, and one after it finds no project, #4755)
  await withProjectLock(name, async () => {
    // (a project's folder only: one with its silinx.json, never another folder of the workspace's)
    if (!await exists(dir) || !await exists(await projectFile(dir))) throw new HttpError(404, `project '${name}' not found`);
    const trash = path.join(workspaceDir(), '.trash');
    await fs.mkdir(trash, { recursive: true });
    const key = trustStore.folderKey(dir);
    const at = path.join(trash, `${path.basename(dir)}-${Date.now()}`);
    await moveFlushed(dir, at);
    await fs.rm(trustMarks(dir)[1], { force: true });   // (the workspace repository's mark, #2830)
    await trustStore.forget(key);   // (#4735: its trust record: restored from the .trash, it is untrusted)
    await backupStore.forget(key);   // (#4971: its back-ups' record)
    await forgetAccepted(key);
    await forgetProjectSerials(path.basename(dir));   // (#11631: its devices' boards)
    // (its build's outputs not kept: a run makes them again, #4758)
    await fs.rm(path.join(at, 'build'), { recursive: true, force: true }).catch(() => {});
  });
  await emptyTrash();   // (what was deleted long ago, #4758)
}

/** The workspace's .trash emptied of what was deleted more than TRASH_DAYS days ago (core/trash.js, #4758); a hidden
 *  folder that a stopped server left, an hour old, moved into it: a Rename Project's (.rename-<name>-<time>: the project
 *  whole, to be moved back by hand), a new project's or an import's (.new-<name>-<time>) and a clone's
 *  (.silinx-clone-<name>, its time the folder's), a part of one (#11405). Its failures are not the caller's (a file another program holds: left for the next time). */
export async function emptyTrash(now = Date.now()) {
  const ws = workspaceDir(), trash = path.join(ws, '.trash'), going = new Set(notedRenames(trustStore.folderKey(ws)).map(r => r.via));
  for (const ent of await fs.readdir(ws).catch(() => [])) {
    if (going.has(ent)) continue;   // (a rename's still to be finished, #11407)
    const left = /^\.(?:rename-|new-|silinx-(?=clone-))(.+)$/.exec(ent)?.[1];
    if (!left) continue;
    const clone = left.startsWith('clone-') && !ent.startsWith('.new-') && !ent.startsWith('.rename-');
    const t = (clone ? null : trashTime(left)) ?? await fs.stat(path.join(ws, ent)).then(s => Math.round(s.mtimeMs), () => null);
    if (t === null || now - t < 60 * 60 * 1000) continue;
    await fs.mkdir(trash, { recursive: true }).catch(() => {});
    // (a clone's named by its time in the .trash, as every other: emptied as them; its own number, no time, ended with an x)
    await renameOver(path.join(ws, ent), path.join(trash, clone ? `${left}x-${t}` : left)).catch(() => {});
  }
  for (const ent of await fs.readdir(trash).catch(() => [])) {
    if (expiredTrash(ent, now)) await fs.rm(path.join(trash, ent), { recursive: true, force: true }).catch(() => {});
  }
}

/** A failure made in the middle of a rename, by the tests (#4641, #4760): failAt 'moved' (after the folder moved), 'mark'
 *  (after the trust mark), 'files' (after a <name>.xise), 'json' (after its silinx.json); failUndo: the moves back fail. */
export const RENAME_TESTING = { failAt: null, failUndo: false };

/** Rename Project… (#4641): the project's folder moved to its new name in one rename (a change of case alone through a
 *  hidden name, as a case-insensitive file system has one folder for both), its .git with it (its remote kept); then its
 *  silinx.json's name, a <name>.xise kept in it (Synchronize with ISE) and an untrusted project's mark in the workspace's
 *  repository (#2830). A failure on the way moves all of it back: the old project as it was. -> { name } */
let renaming = 0;   // (this process's renames under way: a folder moved before its trust record, #6931)
/** fn() run with a project's folder moving: its trust record, made or moved apart from it, is not taken for one of a folder
 *  that is gone. */
export async function whileMoving(fn) { renaming++; try { return await fn(); } finally { renaming--; } }
/** `after(from, to)`: what else follows the project's name (server/project-rename.js), run last, its answer in `after`. */
export async function renameProject(from, to, { after = null } = {}) {
  await settleRenames().catch(() => {});
  const dir = projectDir(from);
  if (!await exists(dir) || !await exists(await projectFile(dir))) throw new HttpError(404, `project '${from}' not found`);
  const names = await fs.readdir(workspaceDir()).catch(() => []), problem = renameProblem(from, to, names);
  if (problem) throw new HttpError(problem.status, problem.message);
  const dst = projectDir(to), caseOnly = from.toLowerCase() === to.toLowerCase();
  // (a git command that a stop left before the import gate: untrusted under its new name too; said as it opens next)
  const gate = await gateBeforeRename(from);
  let opens = from;
  const key = trustStore.folderKey(dir);   // (#4735: its trust record, moved last)
  try { return await withProjectLocks([from, to], async () => {
    await requireProject(from);   // (deleted or renamed meanwhile)
    if (!caseOnly && await exists(dst)) throw new HttpError(409, `a project named '${to}' already exists: choose another name`);
    // (noted first, #11407: a server stopped on the way leaves it to be finished, settleRenames)
    const note = { ws: trustStore.folderKey(workspaceDir()), from: names.includes(from) ? from : names.find(n => n.toLowerCase() === from.toLowerCase()) ?? from, to,
      via: caseOnly ? `.rename-${to}-${Date.now()}` : null, ...await folderMarks(dir), key, trusted: trustStore.hasKey(key) };
    await noteRename(note);
    try {
      await moveProject({ ...note, from }, 'start');
      const more = await after?.(from, to);
      await forgetRename(note);
      opens = to;
      await forgetOldClone(from, to);
      return { name: to, ...(more && { after: more }) };
    } catch (e) { if (!e.halfway) await forgetRename(note); throw e; }
  }); } finally { for (const line of gate) sayAtOpening(opens, line); }
}
// a project's folder known again under another name: its number on the disk, and its project's id
async function folderMarks(dir) {
  let id = null;
  try { id = parseDescription(await fs.readFile(path.join(dir, PROJECT_FILE), 'utf8'), { migrate: false })?.id; } catch { /* damaged: none */ }
  return { ino: String((await fs.stat(dir, { bigint: true })).ino), id: typeof id === 'string' ? id : null };
}

/** The projects' renames that a stop left halfway finished, or taken back when one of their steps fails (#11407): each told
 *  when its project opens (server/change-note.js). One whose folder is under its old name was not begun; one whose new name
 *  is another folder's is none: its note goes, and no trust with it. Not inside a project's lock (it takes two). */
export async function settleRenames() {
  const ws = trustStore.folderKey(workspaceDir());
  if (holdsAny()) return;
  for (const { from, to } of notedRenames(ws)) await withProjectLocks([from, to], async () => {
    const r = notedRenames(ws).find(x => x.from === from && x.to === to);   // (one under way when it was looked at: done now)
    if (!r) return;
    const names = await fs.readdir(workspaceDir()).catch(() => []);
    const at = names.includes(from) ? null : names.includes(to) ? 'moved' : r.via && names.includes(r.via) ? 'hidden' : null;
    const now = at && await folderMarks(at === 'moved' ? projectDir(to) : path.join(workspaceDir(), r.via)).catch(() => null);
    if (names.includes(from)) try { await recordFromTaken(r, names); } catch { return; }   // (its note stays, for the next time)
    let done = false;
    if (now && now.ino === r.ino && now.id === r.id) {
      try {
        if (await moveProject(r, at)) sayAtOpening(to, projectRenameFinished(from, to));
        // (as server/project-rename.js: nothing where there is no record of the old name)
        await (await import('./git-github.js')).moveGithubMeta(from, to).catch(e => sayAtOpening(to, githubNotMoved(from, to, e.message)));   // (#10853)
        done = true;
      } catch (e) {
        if (e.halfway) {   // (its note stays; said, #10853, and the other renames settled all the same)
          const there = await fs.readdir(workspaceDir()).catch(() => []), at = [to, from].find(n => there.includes(n)) ?? null;
          return renameLeft(r, at, projectRenameUnsettled(at ?? to, from, to, e.why, e.left, at ?? r.via));
        }
        sayAtOpening(from, projectRenameTakenBack(from, to, e.code || e.message));
      }
    }
    await forgetRename(r);
    if (done) await forgetOldClone(from, to);
  });
}
// (a project renamed, its note gone: the record of a clone the MCP made is the new name's alone, #6982; one that stays is a
// limit on a name that no project has)
const forgetOldClone = async (from, to) => { if (from.toLowerCase() !== to.toLowerCase()) await (await import('./mcp-clones.js')).forgetMcpClone(from); };

// the trust record of the rename `r`, whose folder is under its new name, or its hidden one, and whose old name another folder
// has now: with its own folder, or gone (none was its own, or the folder is hidden); never the other's
async function recordFromTaken(r, names) {
  const record = trustStore.hasKey(r.key), mark = hasAccepted(r.key);   // (the user's trust with a git command's mark: moved after its record, left alone by a stop between the two)
  if (!record && !mark) return;
  const ino = dir => folderMarks(dir).then(m => m.ino, () => null), dst = projectDir(r.to);
  if (await ino(projectDir(r.from)) === r.ino) return;   // (its own folder, not begun or taken back)
  const moved = names.includes(r.to) && await ino(dst) === r.ino;
  if (!moved && !(r.via && names.includes(r.via) && await ino(path.join(workspaceDir(), r.via)) === r.ino)) return;
  const there = trustStore.folderKey(dst);
  const its = moved && r.trusted;
  if (record) await (its && !trustStore.hasKey(there) ? trustStore.moveKey(r.key, there) : trustStore.forget(r.key));
  if (mark) await (its && !hasAccepted(there) ? moveAccepted(r.key, there) : forgetAccepted(r.key));
}

// the project's folder and all that goes by its name moved, under both names' locks; `at`: where its folder is, 'start' under
// its old name, 'hidden' under a change of case's hidden one, 'moved' under its new one (a rename that a stop left, #11407:
// each step done if it was not) -> whether anything was done. A failure moves all of it back, else its error is `halfway`
async function moveProject({ from, to, via, key, trusted }, at) {
  const dir = projectDir(from), dst = projectDir(to), undo = [], tmp = via && path.join(workspaceDir(), via);
  let did = false, unclone = null;
  renaming++;
  // (each undone step named by its place in the workspace, for a failure to undo it, #4760)
  const rel = p => path.relative(workspaceDir(), p).split(path.sep).join('/');
  const back = (a, b) => RENAME_TESTING.failUndo ? Promise.reject(Object.assign(new Error('undo failed (test)'), { code: 'EPERM' })) : moveFlushed(b, a);
  const undone = (a, b) => undo.unshift({ what: `${rel(b)} → ${rel(a)}`, run: () => back(a, b) });
  const move = async (a, b) => { await moveFlushed(a, b); did = true; undone(a, b); };
  const failAt = at => { if (RENAME_TESTING.failAt === at) throw new Error('rename failed (test)'); };
  try {
    if (at === 'moved') {
      undone(dir, dst);
      // (its trust record already moved: back before its folder, whatever fails next, never left for another project put at the new
      // name; one there that is not its own, the project having had none: gone, no trust given by it)
      const there = trustStore.folderKey(dst);
      if (!trustStore.hasKey(key) && trustStore.hasKey(there)) undo.unshift({ what: `${from}'s trust record`, run: () => (trusted ? trustStore.moveKey(there, key) : trustStore.forget(there)) });
      if (!hasAccepted(key) && hasAccepted(there)) undo.unshift({ what: `${from}'s trust record`, run: () => (trusted ? moveAccepted(there, key) : forgetAccepted(there)) });
    }
    else if (at === 'hidden') { undone(dir, tmp); await move(tmp, dst); }
    // (a clone of the MCP's: its new name's record before the folder has it, or the rename is refused)
    unclone = await (await import('./mcp-clones.js')).copyMcpClone(from, to).catch(e => {
      throw Object.assign(new HttpError(500, `the project '${from}' is not renamed: the MCP server's record of the projects it cloned could not be kept (${e.unread ? e.message : e.code || e.message}). Check Silinx's configuration folder, then rename it again.`), { code: e.code });
    });
    if (at === 'start') { if (tmp) { await move(dir, tmp); await move(tmp, dst); } else await move(dir, dst); }
    // (its devices' boards, #11631: with the folder, before all that can fail, so that a rename a stop left with them moved is taken back with them)
    undo.unshift({ what: `${from}'s boards`, run: () => moveProjectSerials(to, from) });
    await moveProjectSerials(from, to);
    failAt('moved');
    const [mark, newMark] = [trustMarks(dir)[1], trustMarks(dst)[1]];
    if (await exists(mark)) await move(mark, newMark); else if (at !== 'start' && await exists(newMark)) undone(mark, newMark);
    failAt('mark');
    for (const f of await fs.readdir(dst)) {
      const n = renamedFile(f, from, to), was = at === 'start' ? null : renamedFile(f, to, from);
      if (n && n !== f && !await exists(path.join(dst, n))) await move(path.join(dst, f), path.join(dst, n));
      else if (was && was !== f) undone(path.join(dst, was), path.join(dst, f));
    }
    failAt('files');
    const file = path.join(dst, PROJECT_FILE), text = await fs.readFile(file, 'utf8'), pj = parseDescription(text, { migrate: false });
    const named = n => writeAtomic(file, JSON.stringify({ ...pj, name: n }, null, 2) + '\n');   // (its name only: migrated on its next save, #5907)
    if (at === 'start' || pj.name !== to) { await named(to); did = true; }
    undo.unshift({ what: `${rel(file)}'s name`, run: () => (at === 'start' ? writeAtomic(file, text) : named(from)) });
    failAt('json');
    if (trustStore.hasKey(key)) {
      await trustStore.move(key, dst);
      did = true;
      const now = trustStore.folderKey(dst);
      // (before its folder: a stop between the two leaves what one within the rename does, finished at the next opening)
      undo.unshift({ what: `${from}'s trust record`, run: () => trustStore.moveKey(now, key) });
    }
    if (hasAccepted(key)) {
      const now = trustStore.folderKey(dst);
      undo.unshift({ what: `${from}'s trust record`, run: () => moveAccepted(now, key) });   // (before its folder too)
      await moveAccepted(key, now);
      did = true;
    }
    await backupStore.move(key, dst);   // (#4971)
    return did;
  } catch (e) {
    // (an undo that failed said, with what it left, never swallowed, #4760: its file system's code, not its paths)
    const left = [];
    for (const u of undo) await u.run().catch(x => left.push(`${u.what} (${x.code || 'failed'})`));
    // (its folder still under its new name: its trust record with it, not at the old name for another project put there)
    const names = left.length && (trustStore.hasKey(key) || hasAccepted(key)) ? await fs.readdir(workspaceDir()).catch(() => []) : [];
    if (names.includes(to) && !names.includes(from)) for (const move of [trustStore.moveKey, moveAccepted]) await move(key, trustStore.folderKey(dst)).catch(x => left.push(`${from}'s trust record (${x.code || 'failed'})`));
    if (left.length) throw Object.assign(new HttpError(500, `could not rename the project '${from}' to '${to}' (${e.status ? e.message : e.code || e.message}), and putting it back failed too: ${left.join(', ')}. Look at the workspace's folders '${from}' and '${to}'.`), { halfway: true, why: e.status ? e.message : e.code || e.message, left: left.join(', ') });
    await unclone?.();   // (all of it back: the new name's record goes too; a folder that stayed there keeps it)
    throw e;
  } finally { renaming--; }
}

// project-relative path normalised to forward slashes, without './' or a trailing '/'
export const relKey = (dir, full) => path.relative(dir, full).split(path.sep).join('/');
// a name as a case-insensitive file system may read it (core/fold-name.js, shared with the browser, #3034)
export { foldName };
// (whatever its case: on a case-insensitive file system SILINX.JSON is the same file)
export const isProjectFile = key => foldName(key) === PROJECT_FILE;
// a path of the project that is its silinx.json, by its name or as the very same file on disk (#2956)
export async function isProjectFileAt(dir, full) {
  if (isProjectFile(relKey(dir, full))) return true;
  try {
    // (as bigint: Windows's 64-bit file ids are past a Number's precision, two files of a folder alike, #3878)
    const [a, b] = await Promise.all([fs.stat(full, { bigint: true }), fs.stat(path.join(dir, PROJECT_FILE), { bigint: true })]);
    return a.dev === b.dev && a.ino === b.ino;
  } catch { return false; }
}

// A hidden file or folder (.git/hooks, .vscode, .env) is no part of a project (#3036): no file route reads, writes, renames
// or deletes one (#3354), by its name or once its symbolic links are followed; a short (8.3) name, or a path the system
// names a hidden one, too (paths.js hiddenName, nativeRealOf). verb: what the route does ('read', 'written'…)
export function refuseHidden(dir, rel0, full, verb, at = null) {
  const hidden = [relKey(dir, full), relKey(at?.root ?? realOf(dir), realOf(full)), relKey(at?.native ?? nativeRealOf(dir), nativeRealOf(full))].flatMap(k => k.split('/')).find(hiddenName);
  if (hidden) throw new HttpError(400, `'${rel0}': not ${verb}: hidden file or folder ('${hidden}')`);
}

// a folder that holds a hidden file or folder (a clone's .git, with its trust mark, #2830) is neither renamed nor deleted
// with it: the first one found, its path in the project; its symbolic links not followed (a rename or a delete moves or
// removes a link, not what it names); a Mac's .DS_Store (Finder's settings of the folder) apart
async function hiddenInside(dir, full) {
  const find = async d => {
    let ents;
    try { ents = await fs.readdir(d, { withFileTypes: true }); } catch { return null; }
    for (const e of ents) {
      if (e.name === '.DS_Store' && !e.isDirectory()) continue;
      if (hiddenName(e.name)) return path.join(d, e.name);
      const f = e.isDirectory() && await find(path.join(d, e.name));
      if (f) return f;
    }
    return null;
  };
  const found = await find(full);
  return found && relKey(dir, found);
}

// A path of the project with its folders and its file spelled as on disk (#3536: SRC/a.vhd is src/a.vhd when the
// project has src, on every system, as a case-insensitive file system reads it) -> its full path. last: false, the
// last name kept as asked (a rename's new name).
// what is at a path of the project (its links followed): 'file', 'folder', or null
const kindIn = dir => rel => fs.stat(path.join(dir, ...rel.split('/'))).then(st => (st.isDirectory() ? 'folder' : 'file'), () => null);
const namesIn = dir => async folder => { try { return await fs.readdir(path.join(dir, ...folder.split('/'))); } catch { return []; } };
// What one call that reads many of a project's files keeps (#9842, readSources): where its folder really is, and the names
// in each folder, listed once. Made for each call and dropped with it: the next one sees the disk as it is then. Every
// file is still checked on its own, before and once opened.
const readingOf = dir => ({ root: realOf(dir), native: nativeRealOf(dir), names: onceListed(namesIn(dir)) });
// the project's folder as core/project-read.js reads one: each path kept inside it by its name and its links, a hidden
// file refused, the file opened checked too
const fail = (status, message, more = {}) => { throw Object.assign(new HttpError(status, message), more); };
const placeOf = (dir, at = null) => ({
  fail,
  names: at?.names ?? namesIn(dir),
  key: rel => relKey(dir, safeJoin(dir, rel, at)),
  text: async (key, rel) => { const b = await bytesIn(dir, key, rel, at); return b && textOfBytes(b); },
  bytes: (key, rel) => bytesIn(dir, key, rel, at),
});
export async function spelledJoin(dir, rel, { last = true, at = null } = {}) {
  const key = await spelledPath(placeOf(dir, at), rel, { last });
  return key ? safeJoin(dir, key, at) : dir;
}

/** A file's text: UTF-8's, or, in another encoding (Latin-1), with its accents (#9321, core/file-bytes.js). */
export const readFile = async (name, rel) => readText(placeOf(projectDir(name)), rel);

/** A file's bytes (a firmware's .elf, #5198), a Uint8Array. */
export const readFileBytes = async (name, rel) => readBytes(placeOf(projectDir(name)), rel);
// (null: not there)
async function bytesIn(dir, key, rel, at) {
  const full = key ? safeJoin(dir, key, at) : dir;
  refuseHidden(dir, rel, full, 'read', at);
  // (the file opened checked too: its path's links may change once checked, #4744)
  try { return new Uint8Array(await readWithin(dir, full, undefined, at?.root)); }
  catch (e) { return e.status === 400 ? fail(400, e.message) : null; }
}

/** `data`: the file's text, or its bytes (a Uint8Array: a binary file, another encoding, put back as it was, #9291). */
export async function writeFile(name, rel0, data, { ifMatch = null } = {}) {
  const text = isBytes(data) ? textOfBytes(data) : data;
  const dir = projectDir(name);
  const full = await spelledJoin(dir, rel0);
  if (typeof text !== 'string') throw new HttpError(400, 'text: the whole text of the file');
  // the path as the project lists it (./src/a.vhd and src//a.vhd are src/a.vhd, #1229); silinx.json is the
  // project's description, written by the project's own routes (as the browser store refuses it)
  const rel = relKey(dir, full);
  if (!rel) throw new HttpError(400, 'missing path');
  if (await isProjectFileAt(dir, full)) throw new HttpError(400, `${PROJECT_FILE} is the project's description`);
  // no hidden file (refuseHidden); build/ is written here too (the browser's open synthesis saves its netlists in build/open/)
  refuseHidden(dir, rel0, full, 'written');
  const inBuild = /^build\//.test(rel), misnamed = nameRefusal(rel, rel0);
  if (misnamed) throw new HttpError(400, misnamed);
  // (onto a folder, or through a file: the project's path in the message, #3537)
  // (under the project's lock, the project still there: a write after Delete Project or Rename Project is refused,
  // never makes its folder again, #4755)
  const { converted } = await withProjectLock(name, async () => {
    await requireProject(name);
    await requireWritable(name, rel);
    // (a new source noted first, #11517: a server stopped before it is listed leaves it to be listed at the next opening)
    const adds = !inBuild && !making(name) && fileEntry(rel) && !await exists(full);
    // (core/project-write.js, as the browser edition's)
    const write = (note = null) => writeOver({
      fail,
      kind: kindIn(dir),
      tagged: () => fs.readFile(full).then(textOfBytes, () => null),
      stored: () => (formatVersion(rel) !== null || rel === BENCH_PATH ? fs.readFile(full, 'utf8').catch(() => null) : null),
      keepVersion: async () => (await import('./versions.js')).versionBefore(await import('./projects.js'), name, 'before-migrate'),
      notKept: notKept(name),
      before: () => readProject(name).catch(() => null),
      keep: async () => {
        if (inBuild) return null;
        const was = await fs.readFile(full).catch(e => { if (['ENOENT', 'ENOTDIR'].includes(e.code)) return null; throw e; });
        return async () => { if (was) return writeAtomic(full, was, dir); const own = noteRemoved(full); await fs.rm(full, { force: true }); noteGone(own); };
      },
      write: async () => {
        const out = sameEncoding(data, inBuild ? null : await fs.readFile(full).catch(() => null));   // (in the encoding the file has, #9321)
        try {
          await note?.({ op: 'add', path: rel });
          await fs.mkdir(path.dirname(full), { recursive: true });
          await writeAtomic(full, out.data, dir);   // (a reader, or a crash, never sees a half-written / empty file)
        } catch (e) { throw await fsHttpError(e, dir, full); }
        return out;
      },
      after: () => readProject(name),
      save: pj => writeProjectUnlocked(name, pj),
      keepParts: async () => (await import('./device-identity.js')).keepDeviceParts(name),
      movable: async moves => (await import('./device-builds.js')).movable(name, moves),
      devicesMoved: async moves => (await import('./device-builds.js')).devicesMoved(dir, await readProject(name), name, moves),
    }, rel, data, text, { ifMatch });
    return adds ? noted(name, write) : write();
  });
  if (!inBuild) changed(name);
  return { converted };   // (its first character that made it UTF-8, or undefined)
}

/** Move/rename a project file (or folder), keeping the project's file list and constraints path. */
// checkName: the new name by the import gate's rules for a name (the interface's Rename and MCP rename_file alike,
// #2973); false only to put a file back at the name it had (a rename undone)
// (kept: the project's version kept already, core/project-open.js, #10610: none kept by this write)
export async function renameFile(name, from, to, { checkName = true, kept = false } = {}) {
  const dir = projectDir(name);
  const src = await spelledJoin(dir, from), dst = await spelledJoin(dir, to, { last: false });
  if (src === dir || dst === dir) throw new HttpError(400, 'cannot rename the project folder itself');
  const fromKey = relKey(dir, src), toKey = relKey(dir, dst);
  if (await isProjectFileAt(dir, src) || await isProjectFileAt(dir, dst)) throw new HttpError(400, `${PROJECT_FILE} cannot be renamed`);
  refuseHidden(dir, from, src, 'renamed');
  const misnamed = checkName ? newNameRefusal(toKey, to) : null;
  if (misnamed) throw new HttpError(400, misnamed);
  refuseHidden(dir, to, dst, 'renamed');   // (through a symbolic link too)
  return withProjectLock(name, async () => {
    await requireProject(name);   // (deleted or renamed meanwhile: its folder never made again, #4755)
    await requireWritable(name, fromKey);
    // (core/project-move.js, as the browser edition's)
    return noted(name, note => renameIn({
      fail,
      kind: kindIn(dir),
      hiddenInside: () => hiddenInside(dir, src),
      names: namesIn(dir),
      move: async a => {
        const [was, now] = a === fromKey ? [src, dst] : [dst, src];   // (or back)
        try {
          if (a === fromKey) await note({ op: 'rename', from: fromKey, to: toKey });   // (#11406)
          await fs.mkdir(path.dirname(now), { recursive: true });
          const done = await noteMoving(was, now);
          await moveFlushed(was, now);
          done();
        } catch (e) { throw await fsHttpError(e, dir, now); }
      },
      project: () => readProject(name),
      save: pj => writeProjectUnlocked(name, pj, { kept }),
    }, fromKey, toKey, { from, to }));
  });
}

/** Delete a project file or folder (recursively) and unregister the files it contained. trash (the user's Delete File /
 *  Delete Folder, the MCP's delete_file, #3364): moved to the workspace's .trash folder, .trash/<project>-<time>/<path>,
 *  as a deleted project is, from where it can be moved back -> { trashed: its path in the workspace, else null }.
 *  mustExist (the route's, the MCP's, #3537): nothing at that path is a 404, else nothing to do. */
export async function deleteFile(name, rel, { trash = false, mustExist = false } = {}) {
  const dir = projectDir(name);
  const full = await spelledJoin(dir, rel);
  if (full === dir) throw new HttpError(400, 'cannot delete the project folder itself (delete the project instead)');
  const key = relKey(dir, full);
  if (await isProjectFileAt(dir, full)) throw new HttpError(400, `${PROJECT_FILE} cannot be deleted`);
  refuseHidden(dir, rel, full, 'deleted');
  const trashed = await withProjectLock(name, async () => {
    await requireProject(name);   // (deleted or renamed meanwhile, #4755)
    await requireWritable(name, key);
    // (core/project-move.js, as the browser edition's)
    const there = () => fs.lstat(full).then(() => true, () => false);
    let aside = null;   // (where it is in the trash, there for good or until its description is saved, #9761)
    return noted(name, note => deleteIn({
      fail, there,
      hiddenInside: () => hiddenInside(dir, full),
      text: () => fs.readFile(full, 'utf8').catch(() => null),
      remove: async () => {
        const own = noteRemoved(full);
        try {
          if (await there()) {
            await note({ op: 'delete', path: key });   // (#11406)
            aside = await toTrash(dir, full, key);
          } else {
            // (inside a file: refused here, `force` passing over it on Windows, whose error is ENOENT, #10652)
            const file = await fileOnTheWay(dir, full);
            if (file) fail(400, `'${file}' is a file, not a folder`);
            await fs.rm(full, { recursive: true, force: true });   // (nothing to do)
          }
        } catch (e) { throw await fsHttpError(e, dir, full); }
        noteGone(own);
        return trash ? aside : null;
      },
      project: () => readProject(name),
      save: (pj, differs) => (differs ? writeProjectUnlocked(name, pj) : null),
      putBack: async () => {
        if (!aside) return;
        await fs.mkdir(path.dirname(full), { recursive: true });
        await moveFlushed(path.join(workspaceDir(), aside), full);
        await fs.rm(asideRoot(aside), { recursive: true, force: true }).catch(() => {});
      },
      // (one that stays there goes with the trash's old ones)
      removed: () => (trash || !aside ? null : fs.rm(asideRoot(aside), { recursive: true, force: true }).catch(() => {})),
    }, name, key, { trash, mustExist, asked: rel }));
  });
  changed(name);
  return { trashed };
}
// the folder of the .trash made for what was moved to `at` (toTrash's path)
const asideRoot = at => path.join(workspaceDir(), ...at.split('/').slice(0, 2));
// a project's file or folder into the workspace's .trash, at .trash/<project>-<time>/<its path> -> that path (the
// workspace's, with '/'); dir: the project's folder (projectDir's)
async function toTrash(dir, full, key) {
  const trash = path.join(workspaceDir(), '.trash'), stamp = `${path.basename(dir)}-${Date.now()}`;
  let base = path.join(trash, stamp);
  for (let i = 2; await exists(base); i++) base = path.join(trash, `${stamp}-${i}`);
  const at = path.join(base, ...key.split('/'));
  await fs.mkdir(path.dirname(at), { recursive: true });
  await moveFlushed(full, at);
  await emptyTrash();   // (what was deleted long ago, #4758)
  return relKey(workspaceDir(), at);
}

export async function readSources(name) {
  const pj = await readProject(name), dir = projectDir(name), place = placeOf(dir, readingOf(dir));
  return sourcesOf(pj.files, f => readText(place, f));
}
