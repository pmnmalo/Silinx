// A server's projects' versions (#5740, core/versions.js): kept in the project's hidden folder, .silinx/versions/
// (index.json, texts/<sha-256>: each text once, v/<id>.json: each version's own record, #5908), which the file routes,
// the file tree, the export and the shares never see, as the snapshots' (#4182); it goes with the project when it is renamed, and with it to the .trash. Used by the
// version routes and the MCP's version tools, with the same messages; the automatic versions: a save once a project is
// quiet (every write of the server's: the page's, the MCP's, git's), and one before each risky command (versionBefore).
import fsp from 'node:fs/promises';
import { versionStore, restoreVersion, autoVersions, versionChanges, isHash } from '../core/versions.js';
import { mergeStorage } from './merge-projects.js';
import { onProjectChange } from './projects.js';
import { ownPath, readOwn, removeOwn, writeOwn } from './own-files.js';

const DIR = '.silinx/versions';

/** core/versions.js's backend on a server's projects (P: server/projects.js); its files reached with no symbolic link on
 *  their way, one at their place replaced when written (server/own-files.js, #6931). */
export function folderBackend(P) {
  const root = name => P.projectDir(name);
  const text = h => { if (!isHash(h)) throw new Error('not a text\'s hash'); return `${DIR}/texts/${h}`; };
  const entryFile = id => { if (!/^\d{1,9}$/.test(String(id))) throw new Error('not a version\'s number'); return `${DIR}/v/${id}.json`; };
  return {
    // (none: null; not JSON: its text, a damaged index to set aside and rebuild, #5908)
    async readIndex(name) {
      let t;
      try { t = await readOwn(root(name), `${DIR}/index.json`, 'utf8'); } catch { return null; }
      try { return JSON.parse(t); } catch { return t; }
    },
    async writeIndex(name, ix) {
      await writeOwn(root(name), `${DIR}/index.json`, `${JSON.stringify(ix)}\n`);   // (whole or not at all)
    },
    async getText(name, h) { try { return await readOwn(root(name), text(h), 'utf8'); } catch { return null; } },
    // (a file that is not text, #9292)
    async getBytes(name, h) { try { return new Uint8Array(await readOwn(root(name), text(h))); } catch { return null; } },
    async putText(name, h, t) {
      const f = await ownPath(root(name), text(h));
      if (await fsp.stat(f).then(() => true, () => false)) return;
      await writeOwn(root(name), text(h), t);
    },
    dropText: async (name, h) => removeOwn(root(name), text(h)),
    // each version's own object, v/<id>.json, written before the index: what a damaged index is rebuilt from (#5908)
    async listEntries(name) {
      const dir = await ownPath(root(name), `${DIR}/v`).catch(() => null);
      const names = dir ? await fsp.readdir(dir).catch(() => []) : [];
      const out = [];
      for (const f of names.filter(n => /^\d{1,9}\.json$/.test(n))) { try { out.push(JSON.parse(await readOwn(root(name), `${DIR}/v/${f}`, 'utf8'))); } catch { /* unreadable: left out */ } }
      return out;
    },
    async putEntry(name, entry) {
      await writeOwn(root(name), entryFile(entry.id), `${JSON.stringify(entry)}\n`);
    },
    dropEntry: async (name, id) => removeOwn(root(name), entryFile(id)),
    // (a damaged index kept beside, never written over: index.json.damaged-<time>)
    async setAside(name) {
      const to = `index.json.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      try { await fsp.rename(await ownPath(root(name), `${DIR}/index.json`), await ownPath(root(name), `${DIR}/${to}`)); } catch { return null; }
      return `${DIR}/${to}`;
    },
    forget: name => removeOwn(root(name), DIR, { recursive: true, force: true }),
  };
}

const stores = new WeakMap();
/** The versions of a server's projects (one store a process; its changes one after the other under the project's lock,
 *  across processes too: the web server's, the MCP server's, the CLI's, #5908). */
export function serverVersions(P) {
  if (!stores.has(P)) stores.set(P, versionStore(folderBackend(P), { lock: P.lockProject }));
  return stores.get(P);
}

// a version of the project as it is now: { version, saved, warning? (a damaged index's repair) }
async function save(P, name, { json = null, ...opts } = {}) {
  const now = await mergeStorage(P).read(name);
  return serverVersions(P).save(name, json ? { ...now, json } : now, opts);   // (silinx.json as stored before its migration, #5907)
}

// a damaged index's repair that a version saved on its own made (before a risky command, as the project opened, as it was
// quiet) and no one said: kept for the next list or save to say, once (#7298)
const UNSAID = `${DIR}/unsaid-warning.txt`;
const keepUnsaid = async (P, name, r) => { if (r?.warning) await writeOwn(P.projectDir(name), UNSAID, r.warning).catch(() => {}); return r; };
async function takeUnsaid(P, name) {
  let t;
  try { t = await readOwn(P.projectDir(name), UNSAID, 'utf8'); } catch { return null; }
  await removeOwn(P.projectDir(name), UNSAID).catch(() => {});
  return t || null;
}

/** A version of the project as it is now: { version, saved, warning? (a damaged index's repair, this one's or one a
 *  version saved on its own made before, #7298) }. */
export async function saveVersion(P, name, opts = {}) {
  const r = await save(P, name, opts), before = await takeUnsaid(P, name);
  return r.warning || before ? { ...r, warning: r.warning ?? before } : r;
}

/** What a list of the project's versions says first (#5908: the History's console, the MCP's): a damaged index's repair
 *  to come, else one a version saved on its own made and no one said yet (said once, #7298), or null. */
export async function versionsWarning(P, name) {
  return (await serverVersions(P).warning(name)) ?? takeUnsaid(P, name);
}

/** A version before a risky command (reason: core/versions.js REASONS' before-…): the project as it is, kept; its error
 *  never stops the command (the version is null, the warning said by the caller); a damaged index's repair kept for the
 *  next list (#7298). */
export async function versionBefore(P, name, reason, { author = '', json = null } = {}) {
  try { return (await keepUnsaid(P, name, await save(P, name, { reason, author, json }))).version; } catch (e) { return { error: e.message, ...(e.unsettled ? { unsettled: true } : {}) }; }
}

/** A version restored (the whole project, or `path`), as core/versions.js restoreVersion. */
export function restoreServerVersion(P, name, id, opts = {}) {
  return restoreVersion(mergeStorage(P), serverVersions(P), name, id, opts);
}

/** What differs between a version and the project now (#5741, core/versions.js versionChanges): { version (its row),
 *  files: [{ path, state }], json }. */
export async function diffServerVersion(P, name, id) {
  const target = await serverVersions(P).read(name, id);
  return { version: target.version, ...versionChanges(target, await mergeStorage(P).read(name)) };
}

/** The automatic versions of a process's projects: a save once a project has been quiet `quiet` ms (at most one every
 *  saveGap: core/versions.js). Returns stop(). */
export function startAutoVersions(P, { quiet } = {}) {
  const changed = autoVersions(async name => keepUnsaid(P, name, await save(P, name, { reason: 'save' })), { quiet });
  const off = onProjectChange(changed);
  return () => { off(); changed.cancel(); };
}
