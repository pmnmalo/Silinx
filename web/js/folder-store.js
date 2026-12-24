// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// folderStore: the browser edition's projects in a folder on the disk that the user picked (moved from
// web/js/project-store.js, #405, which says what a store is and exports it still): its files read, written, renamed and
// removed through the File System Access API. No browser global touched at import time.
import { BENCH_PATH, FOLDER_BENCH_PATH } from '../../core/bench-doc.js';
import { changedInRead, readWhole, sameEncoding } from '../../core/file-bytes.js';
import { PROJECT_FILE } from '../../core/fold-name.js';
import { hiddenName } from '../../core/import-gate.js';
import { projectJsonText } from '../../core/project-defaults.js';
import { damagedMessage, damagedText, readDescription } from '../../core/project-json.js';
import { PROJECT_NAME_RE as NAME_RE, projectNameError } from '../../core/project-name.js';
import { renamedFile } from '../../core/project-rename.js';
import { expiredTrash } from '../../core/trash.js';
import { fileText, folderWatch, outsideChanges, textOf } from './folder-watch.js';
import { cleanPath, fail, isDescriptor, split, under } from './store-paths.js';
import * as trustRecords from './trust-records.js';

const notFound = e => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');
// (a file or a folder gone, or written, by another program or tab since it was listed: the project is read again, #9931;
// one that stays unreadable is said by its name)
const changedAt = (rel, e) => {
  if (notFound(e)) return changedInRead(`${rel} went away`);
  return e?.name === 'NotReadableError' ? changedInRead(`${rel} could not be read: ${e.message}`) : e;
};
async function dirAt(root, parts, create = false) {
  let d = root;
  for (const p of parts) d = await d.getDirectoryHandle(p, { create });
  return d;
}
async function writeAt(root, path, data) {
  const { parts, last } = split(path);
  const dir = await dirAt(root, parts, true), there = await dir.getFileHandle(last).then(() => true, () => false);
  const fh = await dir.getFileHandle(last, { create: true });
  let w = null;
  // (written to a temporary file, swapped in at close (atomic); a new file that is not written: not left there, empty, #9761)
  try { w = await fh.createWritable(); await w.write(data); await w.close(); } catch (e) {
    await w?.abort?.().catch(() => {});
    if (!there) await dir.removeEntry(last).catch(() => {});
    throw e;
  }
}
const bytesAt = async h => new Uint8Array(await (await h.getFile()).arrayBuffer());
// a file copied: read back, byte for byte, before its original is removed (#9761)
async function copyFile(h, dst, path) {
  const bytes = await bytesAt(h);
  await writeAt(dst, path, bytes);
  const back = await bytesAt((await entryAt(dst, path)).handle);
  if (back.length !== bytes.length || back.some((b, i) => b !== bytes[i])) throw new Error(`'${path}' was not copied whole`);
}
async function entryAt(root, path) {
  const { parts, last } = split(path);
  let dir;
  try { dir = await dirAt(root, parts); } catch (e) { if (notFound(e)) return null; throw e; }
  try { return { dir, name: last, handle: await dir.getFileHandle(last) }; } catch (e) { if (!notFound(e)) throw e; }
  try { return { dir, name: last, handle: await dir.getDirectoryHandle(last) }; } catch (e) { if (!notFound(e)) throw e; }
  return null;
}
// (missing: what `dst` has not only, a folder half removed made whole again from its copy)
async function copyDir(src, dst, { skip = () => false, missing = false } = {}) {
  for await (const [name, h] of src.entries()) {
    if (skip(name, h)) continue;
    if (h.kind === 'directory') await copyDir(h, await dst.getDirectoryHandle(name, { create: true }), { missing });
    else if (!missing || !await entryAt(dst, name)) await copyFile(h, dst, name);
  }
}
// what is at `path` of `from` (its entry `e`) copied to the same path, or `to`, of `into`
async function copyEntry(e, into, to, opts) {
  if (e.handle.kind !== 'directory') { if (!opts?.missing || !await entryAt(into, to)) await copyFile(e.handle, into, to); return; }
  const { parts, last } = split(to);
  await copyDir(e.handle, await (await dirAt(into, parts, true)).getDirectoryHandle(last, { create: true }), opts);
}
// the .trash's entries deleted more than TRASH_DAYS days ago removed (core/trash.js, as the server's, #4758); one that
// cannot be removed is left for the next time
async function emptyTrash(trash, now = Date.now()) {
  const old = [];
  for await (const [name] of trash.entries()) if (expiredTrash(name, now)) old.push(name);
  for (const name of old) await trash.removeEntry(name, { recursive: true }).catch(() => {});
}
// the project's files (server/projects.js fileTree: no hidden entries, no build/ at the top, no silinx.json). seen: the
// last walk's stamps (path -> { at, size, read, text }), a file of the same date and size not read again (#7578: a project's
// every file was read again at each of its reads, four as it opens); stamps: this walk's, filled
// a kept text used again (#7578, #7585): the file's date and size unchanged since, and that date 2 s or more before it was
// read (a disk's dates may be as coarse as 2 s: a file written just then may change again with no new date, git's racy files)
export const RACY_MS = 2000;
const unchanged = (was, f) => !!was && was.at === f.lastModified && was.size === f.size && was.at <= was.read - RACY_MS;
const stampOf = (f, text) => ({ at: f.lastModified, size: f.size, read: Date.now(), text });
async function walk(dir, base = '', out = {}, { seen = null, stamps = new Map() } = {}) {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('.') || (base === '' && name === 'build')) continue;
    const rel = base ? `${base}/${name}` : name;
    if (h.kind === 'directory') await walk(h, rel, out, { seen, stamps }).catch(e => { throw changedAt(rel, e); });
    else if (!isDescriptor(rel)) {
      try {
        const f = await h.getFile(), was = seen?.get(rel);
        out[rel] = unchanged(was, f) ? was.text : await fileText(f);
        stamps.set(rel, unchanged(was, f) ? was : stampOf(f, out[rel]));
      } catch (e) { throw changedAt(rel, e); }
    }
  }
  return out;
}
// the stamps of the files walk reads, path -> size and date, none read
async function stampsIn(dir, base = '', out = new Map()) {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('.') || (base === '' && name === 'build')) continue;
    const rel = base ? `${base}/${name}` : name;
    try {
      if (h.kind === 'directory') await stampsIn(h, rel, out);
      else if (!isDescriptor(rel)) { const f = await h.getFile(); out.set(rel, `${f.size}:${f.lastModified}`); }
    } catch (e) { throw changedAt(rel, e); }
  }
  return out;
}

/** Projects in the folder `root` (a FileSystemDirectoryHandle): <root>/<name>/silinx.json + files. */
export function folderStore(root) {
  const cache = new Map();   // name -> { json, files, text } (read when first used, again when opened; text: silinx.json's)
  const stamped = new Map();   // name -> its last walk's stamps (walk's), its unchanged files not read again (#7578)
  const jsonStamps = new Map();   // name -> its silinx.json's { at, size, text }, read again only when changed (#7585)
  const forget = (...names) => { for (const n of names) { cache.delete(n); stamped.delete(n); jsonStamps.delete(n); } };
  const locks = new Map();   // one operation at a time per project (autosave, several calls)
  const locked = (name, fn) => {
    const key = name.toLowerCase();
    const run = (locks.get(key) || Promise.resolve()).then(fn);
    const tail = run.catch(() => {});
    locks.set(key, tail);
    tail.then(() => { if (locks.get(key) === tail) locks.delete(key); });
    return run;
  };
  const projectDir = async (name, create = false) => {
    if (projectNameError(name)) fail(projectNameError(name));
    try { return await root.getDirectoryHandle(name, { create }); } catch (e) { if (notFound(e)) fail(`project '${name}' not found`, 404); throw e; }
  };
  // (as stored, its byte order mark skipped as the local server's, #5914; its migration is projectOps', #5907)
  // (name: its stamp kept, the file read again only when its date or size changed, #7585; returns { json, at }; no description: an
  // error that says it, `damaged`: why, as the server's, #9800)
  const readJsonAt = async (dir, name) => {
    const f = await (await dir.getFileHandle(PROJECT_FILE)).getFile(), was = jsonStamps.get(name);
    const text = unchanged(was, f) ? was.text : await f.text();
    jsonStamps.set(name, unchanged(was, f) ? was : stampOf(f, text));
    try { return { json: readDescription(text, { migrate: false }), at: f.lastModified || 0, text }; } catch (e) { throw Object.assign(new Error(damagedMessage(name, e)), { status: 422, damaged: damagedText(e), at: f.lastModified || 0 }); }
  };
  // (its bench's text, a project of before's in bench/, for its devices in Open Project's list, #7925; null with none)
  const benchAt = async (dir) => {
    for (const p of [BENCH_PATH, FOLDER_BENCH_PATH]) { try { return await (await (await entryAt(dir, p)).handle.getFile()).text(); } catch { /* not there */ } }
    return null;
  };
  const readJson = async (dir, name) => (await readJsonAt(dir, name)).json;
  // (#4735: trusted only with this browser's record of it)
  const described = (name, json) => { json.name = name; trustRecords.marked(root.name, name, json); if (!Array.isArray(json.files)) json.files = []; return json; };
  const read = name => readWhole(() => readOnce(name));
  async function readOnce(name) {
    const dir = await projectDir(name);
    let d;
    try { d = await readJsonAt(dir, name); } catch (e) { if (notFound(e)) fail(`project '${name}' not found`, 404); throw e; }
    // (#4735: the folder's projects recorded once the first time)
    await trustRecords.migrateOnce(root.name, () => store.list());
    const stamps = new Map(), was = cache.get(name);
    const p = { json: described(name, d.json), text: d.text, files: await walk(dir, '', {}, { seen: stamped.get(name), stamps }) };
    stamped.set(name, stamps);
    cache.set(name, p);
    watcher.tell(name, outsideChanges(was, p));
    return p;
  }
  const get = name => cache.get(name) || read(name);
  // (what another program changes: told, never written over, #9301, web/js/folder-watch.js)
  const watcher = folderWatch({ look: name => locked(name, () => read(name)), get, fileAt: async (name, path) => entryAt(await projectDir(name), path) });
  // what is in the .trash at `trashed` copied back to `path` of the project, what is not there of it, then let go
  const restore = async (name, trashed, path) => {
    await copyEntry(await entryAt(root, trashed), await projectDir(name), path, { missing: true });
    await store.dropTrash(trashed);
  };
  const store = {
    kind: 'folder', label: root.name, handle: root,
    list: async () => {
      const out = [], { withBenchDevices } = await import('../../core/bench-shape.js');
      for await (const [name, h] of root.entries()) {
        if (h.kind !== 'directory' || name.startsWith('.') || !NAME_RE.test(name)) continue;
        // (modified: its project file's date, #1156; a damaged one listed, with why, as the server's, #9800; one whose file the
        // disk does not give now too, #9997)
        try { const { json, at } = await readJsonAt(h, name); out.push({ ...withBenchDevices(json, await benchAt(h)), name, modified: at }); } catch (e) { if (e.damaged || !notFound(e)) out.push({ name, damaged: e.damaged || damagedText(e), modified: e.at || 0 }); /* else not a project */ }
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
    exists: async name => { try { await root.getDirectoryHandle(name); return true; } catch (e) { if (notFound(e)) return false; throw e; } },
    // fresh: read again from the disk (the folder may have been changed by another program)
    load: (name, { fresh = false } = {}) => locked(name, () => (fresh ? read(name) : get(name))),
    // the project's files on the disk now, path -> size and date (#9931: the same before a version's read and after it)
    stamps: name => locked(name, async () => stampsIn(await projectDir(name))),
    // dirs: empty folders to make (a new empty project: src, sim, constraints, as the server does)
    create: (name, json, files = {}, { dirs = [], bytes = {} } = {}) => locked(name, async () => {
      if (await store.exists(name)) fail(`project '${name}' already exists`, 409);
      const dir = await projectDir(name, true);
      // (one that fails halfway removed, its folder new: no folder left that is no project, its name taken, #9801)
      try {
        for (const d of dirs) await dirAt(dir, d.split('/'), true);
        for (const [path, data] of Object.entries(files)) if (!isDescriptor(cleanPath(path))) await writeAt(dir, path, bytes[path] ?? data);
        await writeAt(dir, PROJECT_FILE, projectJsonText(name, trustRecords.unmarked(json)));
      } catch (e) { await root.removeEntry(name, { recursive: true }).catch(() => {}); throw e; }
      jsonStamps.delete(name);
      return read(name);
    }),
    saveJson: (name, json) => locked(name, async () => {
      const p = await get(name), theirs = await watcher.theirJson(name, json, t => described(name, t));
      const text = projectJsonText(name, trustRecords.unmarked(theirs ?? json));
      await writeAt(await projectDir(name), PROJECT_FILE, text);
      jsonStamps.delete(name);
      Object.assign(p, { json: trustRecords.marked(root.name, name, JSON.parse(text)), text });
    }),
    // (over: the text its writer knew, null: no file; else the one last read or written)
    writeFile: (name, path, text, { over } = {}) => locked(name, async () => {
      const p = await get(name);
      await watcher.check(name, path, text, over);
      // (a text in the encoding the file has, #9321, with its byte order mark)
      const was = await store.readBinary(name, path), { data, converted } = sameEncoding(text, was);
      await writeAt(await projectDir(name), path, data);
      p.files[path] = typeof text === 'string' ? text : textOf(text);   // (its bytes, #9291: read as any file's)
      return { converted };
    }),
    // (trash: copied to <folder>/.trash/<name>-<time>/<path> first, as the server does, #3364 -> that path. held(bytes), for
    // one deleted for good: a file that has no room there, a full disk's, is deleted with its bytes given instead, #9761)
    removePath: (name, path, { trash = false, held = null } = {}) => locked(name, async () => {
      const p = await get(name);
      const e = await entryAt(await projectDir(name), path);
      let trashed = null;
      if (e && trash) {
        try {
          const stamp = `${name}-${Date.now()}`, bin = await root.getDirectoryHandle('.trash', { create: true });
          let base = stamp;
          for (let i = 2; await bin.getDirectoryHandle(base).then(() => true, () => false); i++) base = `${stamp}-${i}`;
          trashed = `.trash/${base}/${cleanPath(path)}`;
          await copyEntry(e, await bin.getDirectoryHandle(base, { create: true }), path);
          await emptyTrash(bin);
        } catch (err) {
          if (trashed) await store.dropTrash(trashed);
          if (!held || e.handle.kind === 'directory') throw err;
          held(new Uint8Array(await (await e.handle.getFile()).arrayBuffer()));
          trashed = null;
        }
      }
      if (e) {
        try { await e.dir.removeEntry(e.name, { recursive: true }); } catch (err) {
          // (a folder half removed: whole again from its copy, or its copy said, #9761)
          if (trashed) {
            cache.delete(name);
            try { await restore(name, trashed, path); } catch (x) { fail(`'${path}' could not be removed entirely (${err.message}), nor made whole again (${x.message}): its complete copy is in '${trashed}'`, 500); }
          }
          throw err;
        }
      }
      for (const k of Object.keys(p.files)) if (under(k, path)) delete p.files[k];
      return trashed;
    }),
    /** What removePath put in the .trash, at `trashed`, back at `path`; dropTrash: let go (one that stays goes with the old ones). */
    untrash: (name, trashed, path) => locked(name, async () => { cache.delete(name); await restore(name, trashed, path); }),
    dropTrash: async trashed => { const [bin, base] = trashed.split('/'); await (await root.getDirectoryHandle(bin)).removeEntry(base, { recursive: true }).catch(() => {}); },
    // a file or a folder (copied, then the original removed: a folder handle cannot be moved). A copy that fails is
    // removed, the original as it was; an original that is not removed: whole again from its copy, the copy removed (#9761);
    // when that fails too, the copy kept, complete, and said (what is left of the original is, #4724)
    renamePath: (name, from, to) => locked(name, async () => {
      const p = await get(name);
      const dir = await projectDir(name);
      const e = await entryAt(dir, from) || fail(`file '${from}' not found`, 404);
      const isDir = e.handle.kind === 'directory';
      if (await entryAt(dir, to)) fail(`'${to}' already exists`, 409);   // (made by another program since the project was read)
      if (isDir) {
        const { parts, last } = split(to);
        const parent = await dirAt(dir, parts, true);
        try { await copyDir(e.handle, await parent.getDirectoryHandle(last, { create: true })); } catch (err) {
          await parent.removeEntry(last, { recursive: true }).catch(() => {});
          throw err;
        }
      } else {
        // (one that is not written whole: removed, #9798)
        try { await copyFile(e.handle, dir, to); } catch (err) { const c = await entryAt(dir, to).catch(() => null); await c?.dir.removeEntry(c.name).catch(() => {}); throw err; }
      }
      try { await e.dir.removeEntry(e.name, { recursive: true }); } catch (err) {
        const c = await entryAt(dir, to);
        cache.delete(name);
        if (await copyEntry(c, dir, from, { missing: true }).then(() => true, () => false)) { await c.dir.removeEntry(c.name, { recursive: true }).catch(() => {}); throw err; }
        fail(`'${from}' was copied to '${to}', but '${from}' could not be removed entirely (${err.message}): the copy is complete, remove what is left of '${from}'`, 500);
      }
      for (const k of Object.keys(p.files).filter(x => under(x, from))) { const v = p.files[k], n = to + k.slice(from.length); delete p.files[k]; p.files[n] = v; await watcher.current(name, n); }
    }),
    current: (name, path) => locked(name, () => watcher.current(name, path)), watch: watcher.watch,
    // as the server: the project folder goes to <folder>/.trash/<name>-<time> (recoverable); a folder with no silinx.json is
    // no project, never deleted as one (#9801)
    deleteProject: name => locked(name, async () => {
      const dir = await projectDir(name);
      try { await dir.getFileHandle(PROJECT_FILE); } catch (e) { if (notFound(e)) fail(`project '${name}' not found`, 404); throw e; }
      const trash = await root.getDirectoryHandle('.trash', { create: true });
      // (its build's outputs not kept, #4758: a run makes them again)
      const kept = `${name}-${Date.now()}`, copy = await trash.getDirectoryHandle(kept, { create: true });
      try { await copyDir(dir, copy, { skip: (n, h) => n === 'build' && h.kind === 'directory' }); } catch (e) { await store.dropTrash(`.trash/${kept}`); throw e; }
      try { await root.removeEntry(name, { recursive: true }); } catch (e) {
        // (half removed: whole again from its copy, or its copy said, #9761)
        forget(name);
        try { await copyDir(copy, await projectDir(name, true), { missing: true }); } catch (x) { fail(`'${name}' could not be deleted entirely (${e.message}), nor made whole again (${x.message}): its complete copy is in '.trash/${kept}'`, 500); }
        await store.dropTrash(`.trash/${kept}`);
        throw e;
      }
      forget(name);
      await emptyTrash(trash);
    }),
    // Rename Project… (#4641): its folder copied under the new name, then the old one removed (no move of a folder in the
    // File System Access API); a failure while copying removes the copy, the old project as it was. A complete copy is
    // never removed (#4724): the old folder's silinx.json goes first (a single file: the old project whole until it is
    // gone), then the rest; what is left of it when that fails is said, the new project kept. A change of case alone
    // (one folder on a case-insensitive disk) through a hidden copy, removed only once the project is whole again
    // under one of its names; kept, and named in the error, when it is the only complete copy.
    renameProject: (from, to) => locked(from, async () => {
      const src = await projectDir(from);
      if (projectNameError(to)) fail(projectNameError(to));
      const caseOnly = from.toLowerCase() === to.toLowerCase();
      // (fresh: a folder of its own, removed when the copy fails; else a restore over what is there, never removed)
      const copy = async (dir, name, json, { fresh = true } = {}) => {
        const dst = await root.getDirectoryHandle(name, { create: true });
        try {
          await copyDir(dir, dst);
          if (json) {
            await writeAt(dst, PROJECT_FILE, projectJsonText(to, json));
            const kept = [];
            for await (const [n, h] of dst.entries()) if (h.kind === 'file' && renamedFile(n, from, to)) kept.push([n, h]);
            for (const [n, h] of kept) {
              const r = renamedFile(n, from, to);
              if (await entryAt(dst, r)) continue;
              await writeAt(dst, r, new Uint8Array(await (await h.getFile()).arrayBuffer()));
              await dst.removeEntry(n);
            }
          }
        } catch (e) { if (fresh) await root.removeEntry(name, { recursive: true }).catch(() => {}); throw e; }
        return dst;
      };
      // the old folder removed: false when its silinx.json is still there (the old project whole), else true, or the
      // error that stopped the rest
      const removeOld = async () => {
        try { await src.removeEntry(PROJECT_FILE); } catch (e) { if (!notFound(e)) return { kept: e }; }
        try { await root.removeEntry(from, { recursive: true }); return {}; } catch (e) { return notFound(e) ? {} : { left: e }; }
      };
      const json = await readJson(src, from);
      forget(from, to);
      if (!caseOnly) {
        if (await store.exists(to)) fail(`a project named '${to}' already exists: choose another name`, 409);
        await copy(src, to, json);
        const r = await removeOld();
        if (r.kept) { await root.removeEntry(to, { recursive: true }).catch(() => {}); throw r.kept; }
        if (r.left) fail(`'${from}' was renamed '${to}', but its old folder could not be removed entirely (${r.left.message}): '${to}' is complete, remove what is left of the folder '${from}'`, 500);
        return;
      }
      const tmp = `.rename-${to}-${Date.now()}`, held = await copy(src, tmp, json);
      const r = await removeOld();
      if (r.kept) { await root.removeEntry(tmp, { recursive: true }).catch(() => {}); throw r.kept; }
      // the project whole again under `to`, else under `from` (over what is left of it); the hidden copy removed only then
      let made = null, cause = r.left;
      for (const name of r.left ? [from, to] : [to, from]) {
        try { made = await copy(held, name, null, { fresh: false }); break; } catch (e) { cause ||= e; }
      }
      if (!made) fail(`Rename Project: '${from}' could not be made again (${cause.message}): its complete copy is the folder '${tmp}'`, 500);
      // (a copy left under the other name, a folder of its own on a case-sensitive disk: removed)
      for (const name of [from, to]) {
        const h = await root.getDirectoryHandle(name).catch(() => null);
        if (h && !await h.isSameEntry(made)) await root.removeEntry(name, { recursive: true }).catch(() => {});
      }
      await root.removeEntry(tmp, { recursive: true }).catch(() => {});
      if (cause) fail(`'${from}' was not renamed: ${cause.message}`, 500);
    }),
    // the build's outputs (build/…), as the full application writes them
    writeBuild: (name, path, data) => locked(name, async () => writeAt(await projectDir(name), path, data)),
    // the first hidden file or folder that the folder `path` holds, a Mac's .DS_Store apart, or null
    hiddenInside: async (name, path) => {
      const find = async (dir, base) => {
        for await (const [n, h] of dir.entries()) {
          const rel = `${base}/${n}`;
          if (n === '.DS_Store' && h.kind === 'file') continue;
          if (hiddenName(n)) return rel;
          const f = h.kind === 'directory' && await find(h, rel);
          if (f) return f;
        }
        return null;
      };
      const e = await entryAt(await projectDir(name), path);
      return e?.handle.kind === 'directory' ? find(e.handle, path) : null;
    },
    // the folder at `path` removed when no file is in it nor in its folders; anything else left as it is
    removeIfEmpty: async (name, path) => {
      const e = await entryAt(await projectDir(name), path);
      const empty = async h => { if (h.kind !== 'directory') return false; for await (const [, x] of h.entries()) if (!await empty(x)) return false; return true; };
      if (e && await empty(e.handle)) await e.dir.removeEntry(e.name, { recursive: true });
    },
    // what is at a path: 'file', 'folder', or null
    kindAt: async (name, path) => { const e = await entryAt(await projectDir(name), path); return e && (e.handle.kind === 'file' ? 'file' : 'folder'); },
    readBinary: async (name, path) => {
      const e = await entryAt(await projectDir(name), path);
      return e && e.handle.kind === 'file' ? new Uint8Array(await (await e.handle.getFile()).arrayBuffer()) : null;
    },
    // a file of the project as text, also in build/ (not among the project's files): null if none
    readText: async (name, path) => {
      const e = await entryAt(await projectDir(name), path);
      return e && e.handle.kind === 'file' ? (await e.handle.getFile()).text() : null;
    },
  };
  return store;
}
