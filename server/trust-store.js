// The projects the user trusts (#4735, SEC-01 of the audit of 2026-11-20), recorded outside them: in the configuration
// folder (~/.silinx/trusted-projects.json, SILINX_CONFIG_DIR's), one record per project, its folder (where it really is)
// and its id (silinx.json's, #4205, when it has one). A project is trusted only with a record of its folder, and of its id
// when the record names one: a folder that reached the workspace other than through Silinx (unzipped by hand, cloned by
// command-line git, a synced folder, one restored from the workspace's .trash) has none, so it is untrusted until the
// user trusts it (Trust Project), whatever its silinx.json says. Silinx records the projects the user makes (New
// Project, an example) and the ones they trust; never the MCP server's, an import's or a clone's (core/trust.js). A
// project renamed takes its record along; one deleted loses it, and so does one whose folder is gone from the workspace
// (deleted outside Silinx: pruned when the projects are listed, #6931). A record made with no id (a new project's, the
// migration's of a project with none) takes the project's id the first time it is matched with one (claim, #6931): from
// then on a folder put at its place with another id, or with none, is untrusted. The first time Silinx runs with this file missing, the
// projects already in the workspace that were trusted then (silinx.json and their repository's mark) are recorded once
// (the migration), so that an update untrusts none of the user's own. A test run whose configuration folder is the
// user's own keeps its records in memory (server/config-records.js, which reads and writes them all).
import fs from 'node:fs';
import path from 'node:path';
import { configRecords } from './config-records.js';
import { nativeRealOf } from './paths.js';

export const TRUST_FILE = 'trusted-projects.json';
/** A project folder's key: where it really is (its links followed, its case as the disk has it). */
export const folderKey = dir => nativeRealOf(path.resolve(dir));

// the records ({ version, projects: [{ dir, id }] }), or null when there are none yet (the migration's to make)
const { read, change: changed } = configRecords(TRUST_FILE, (text, error) => {
  if (error) throw error;
  if (text === null) return null;
  try {
    const j = JSON.parse(text);
    return { version: 1, projects: (Array.isArray(j?.projects) ? j.projects : []).filter(r => r && typeof r.dir === 'string').map(r => ({ dir: r.dir, id: typeof r.id === 'string' ? r.id : null })) };
  } catch { return { version: 1, projects: [] }; }   // (a file that cannot be read: nothing trusted)
});
// (the first change makes the records, empty ones too: the migration once)
const change = fn => changed(async was => { const s = was ?? { version: 1, projects: [] }; await fn(s, was === null); return s; });

/** Whether the store has its records (false: the migration is still to make). */
export const hasRecords = () => read() !== null;

/** Whether a project's folder (absolute) and id are recorded as trusted. */
export function isRecorded(dir, id = null) {
  const s = read();
  if (!s) return false;
  const key = folderKey(dir);
  return s.projects.some(r => r.dir === key && (r.id === null || r.id === (id ?? null)));
}

/** Whether there is a record of the folder of this key (folderKey). */
export const hasKey = key => !!read()?.projects.some(r => r.dir === key);

/** A record of the project's folder made with no id given the project's (`id`), when it has one now (#6931): matched
 *  with that id only from then on. */
export function claim(dir, id) {
  const s = read(), key = folderKey(dir);
  if (typeof id !== 'string' || !s?.projects.some(r => r.dir === key && r.id === null)) return Promise.resolve();
  return change(t => { for (const r of t.projects) if (r.dir === key && r.id === null) r.id = id; });
}

/** The records of the folders of the workspace `ws` (absolute) that are gone (deleted outside Silinx, #6931) removed: a
 *  folder put at one's place later is untrusted. Other folders' records are kept (another workspace's, one not there
 *  now). -> how many were removed. */
export async function prune(ws) {
  const s = read();
  if (!s || !fs.existsSync(ws)) return 0;
  const root = folderKey(ws) + path.sep;
  const gone = s.projects.filter(r => r.dir.startsWith(root) && !fs.existsSync(r.dir));
  if (!gone.length) return 0;
  await change(t => { t.projects = t.projects.filter(r => !(r.dir.startsWith(root) && !fs.existsSync(r.dir))); });
  return gone.length;
}

/** A project trusted: its folder recorded with its id (any earlier record of the folder replaced). */
export const record = (dir, id = null) => change(s => { const key = folderKey(dir); s.projects = s.projects.filter(r => r.dir !== key); s.projects.push({ dir: key, id: id ?? null }); });

/** A project's record removed (deleted), by its folder's key (folderKey, taken while the folder was there). */
export const forget = key => (!hasRecords() ? Promise.resolve() : change(s => { s.projects = s.projects.filter(r => r.dir !== key); }));

/** A project's record moved with its folder (renamed): from its old folder's key to its new folder. */
export const move = (fromKey, toDir) => moveKey(fromKey, folderKey(toDir));
/** The same, to a folder by its key: one that is not back at its place yet. */
export const moveKey = (fromKey, toKey) => (!hasRecords() ? Promise.resolve() : change(s => { const r = s.projects.find(x => x.dir === fromKey); if (r) r.dir = toKey; }));

/** The migration (once, when there are no records): the folders given (the workspace's projects trusted until now)
 *  recorded. -> how many. */
export const migrate = list => change((s, none) => { if (!none) return; for (const { dir, id } of list) s.projects.push({ dir: folderKey(dir), id: id ?? null }); }).then(() => list.length);
