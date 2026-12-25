// A project's versions in the browser edition (#5740, core/versions.js; the server's: server/versions.js): kept in the
// browser's IndexedDB (a database of their own, the development site's apart), by the store in use and the project
// (the browser's own storage, or a workspace folder: its label), its index and its texts each a record; renamed and
// forgotten with the project. Restored on the merge's storage (web/js/merge-local.js: the store's files, the drawings'
// HDL made again). The automatic versions: a save once the project is quiet (changed(name) after each write). Each change
// is one IndexedDB transaction, under the project's Web Lock (#5908).
// The records are a key's, not a name's (#10557): the project's name, or the one localStorage's silinx.versionKeys gives
// it. A rename gives the new name the old one's key, and the old name, as a deleted project's, a new key: a project made
// later under that name never finds the versions of the one before, whatever IndexedDB answers.
//   localVersions({ store, ops, snapshots }) -> { list, save, read, diff, restore, changed, rename, forget }
import { versionStore, restoreVersion, autoVersions, versionChanges, versionView } from '../../core/versions.js';
import { localMergeStorage } from './merge-local.js';
import { DEV_SITE, prefKey } from './prefs.js';
import { underWebLock } from './project-store.js';

const DB = DEV_SITE ? 'silinx-dev-versions' : 'silinx-versions', STORE = 'kv';

// one request on the records, in a transaction of its own
function kv(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); resolve(r?.result); };
      // (a request's error: its own, the transaction's not set yet)
      tx.onerror = (e) => { open.result.close(); reject(e?.target?.error || tx.error || new Error('the versions\' storage refused the change')); };
      tx.onabort = () => { open.result.close(); reject(tx.error || new Error('the versions\' storage refused the change (full?)')); };
    };
  });
}

// the projects' keys: { "<store>\0<name>": key }, a name with none its own key
const VERSIONS_KEY = prefKey('silinx.versionKeys');
const readKeys = () => { try { const m = JSON.parse(localStorage.getItem(VERSIONS_KEY)); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch { return {}; } };
const writeKeys = m => { if (Object.keys(m).length) localStorage.setItem(VERSIONS_KEY, JSON.stringify(m)); else localStorage.removeItem(VERSIONS_KEY); };
const newKey = name => `${name}\u0001${globalThis.crypto.randomUUID()}`;   // (\u0001: in no project's name)

/** core/versions.js's backend in IndexedDB: the records of `prefix()` (the store in use) and a project's key. */
function idbBackend(prefix) {
  const slot = name => `${prefix()}\u0000${name}`;
  const keyOf = name => { const m = readKeys(); return Object.hasOwn(m, slot(name)) ? m[slot(name)] : name; };
  const key = (name, ...rest) => [prefix(), keyOf(name), ...rest].join('\u0000');
  const range = name => IDBKeyRange.bound(key(name, ''), key(name, '\uffff'));
  return {
    readIndex: name => kv('readonly', s => s.get(key(name, 'index'))).then(v => v ?? null),
    writeIndex: (name, ix) => kv('readwrite', s => s.put(structuredClone(ix), key(name, 'index'))),
    getText: (name, h) => kv('readonly', s => s.get(key(name, 't', h))).then(v => v ?? null),
    putText: (name, h, t) => kv('readwrite', s => s.put(t, key(name, 't', h))),
    dropText: (name, h) => kv('readwrite', s => s.delete(key(name, 't', h))),
    // (the name's key changed first: from then on no project has the records, dropped after. An error when they stay:
    // `alone` when no project can have them)
    async forget(name) {
      const old = range(name);
      let alone = true;
      try { writeKeys({ ...readKeys(), [slot(name)]: newKey(name) }); } catch { alone = false; }
      try { await kv('readwrite', s => s.delete(old)); } catch (e) { throw Object.assign(new Error(e?.message || String(e)), { alone }); }
    },
    // each version's own record, written with the index: what a damaged index is rebuilt from (#5908)
    listEntries: name => kv('readonly', s => s.getAll(IDBKeyRange.bound(key(name, 'v', ''), key(name, 'v', '\uffff')))).then(v => v ?? []),
    putEntry: (name, e) => kv('readwrite', s => s.put(structuredClone(e), key(name, 'v', e.id))),
    dropEntry: (name, id) => kv('readwrite', s => s.delete(key(name, 'v', id))),
    // (a damaged index kept beside, never written over)
    async setAside(name) {
      const at = `index-damaged-${new Date().toISOString()}`;
      const raw = await kv('readonly', s => s.get(key(name, 'index')));
      await kv('readwrite', s => { s.put(raw, key(name, at)); return s.delete(key(name, 'index')); });
      return at;
    },
    // a change of the versions in one transaction: its texts, its records, the index, what was dropped; all or none
    commit: (name, { texts, entries, index, dropEntries, dropTexts }) => kv('readwrite', s => {
      for (const [h, t] of texts) s.put(t, key(name, 't', h));
      for (const e of entries) s.put(structuredClone(e), key(name, 'v', e.id));
      const r = s.put(structuredClone(index), key(name, 'index'));
      for (const id of dropEntries) s.delete(key(name, 'v', id));
      for (const h of dropTexts) s.delete(key(name, 't', h));
      return r;
    }),
    /** a project's records given its new name (Rename Project…): its key, no record written */
    rename(from, to) {
      const m = readKeys(), k = keyOf(from);
      writeKeys({ ...m, [slot(to)]: k, [slot(from)]: newKey(from) });
    },
  };
}

/** The versions of the browser edition's projects (store(): the store in use; ops, snapshots: as merge-local.js's). */
export function localVersions({ store, ops, snapshots }) {
  const backend = idbBackend(() => `${store().kind}:${store().label || ''}`);
  // (one change of a project's versions at a time across the browser's tabs too: its Web Lock, where it has them, #5908)
  const lock = globalThis.navigator?.locks ? (name, fn) => underWebLock(navigator.locks, `silinx-versions\u0000${store().kind}:${store().label || ''}\u0000${name}`, fn) : null;
  const versions = versionStore(backend, lock ? { lock } : {});
  const storage = localMergeStorage({ store, ops, snapshots });
  const changed = autoVersions(async name => versions.save(name, await storage.read(name), { reason: 'save' }));
  return {
    list: (name, opts) => versions.list(name, opts),   // (opts.path: a file's versions, #6529)
    warning: name => versions.warning(name),
    // (json: silinx.json as stored before its migration, #5907)
    save: async (name, { json = null, ...opts } = {}) => { const now = await storage.read(name); return versions.save(name, json ? { ...now, json } : now, opts); },
    read: async (name, id) => versionView(await versions.read(name, id)),
    async diff(name, id) { const target = await versions.read(name, id); return { version: target.version, ...versionChanges(target, await storage.read(name)) }; },
    restore: (name, id, opts = {}) => restoreVersion(storage, versions, name, id, opts),
    changed,
    rename: (from, to) => versions.rename(from, to),
    forget: name => versions.forget(name),
  };
}
