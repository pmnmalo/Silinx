// The three places a project is kept in, behind one set of operations, for the table of tests every one of them runs
// (test/stores-table.test.js, #9761): the local server's disk (server/projects.js), the browser's localStorage and the
// folder the user picks (web/js/project-store.js projectOps on browserStore and folderStore). Each `make()` is a new, empty
// place: { ops, disk(), put(path, bytes), failing(k, fn) }.
//   ops        create, open (migrated as the interface opens it), project, save, read, bytes, write, rename, remove, sources,
//              renameProject, removeProject, list, trust: the server's as its routes call them
//   disk()     everything kept, { path: bytes as latin1 } ('<project>/silinx.json', '.trash/…'); no empty folder
//   put()      a file written by another program (null: removed)
//   meanwhile() (the server's) fn() run just before the place's next folder is made, whole unless it waits for its turn:
//              another writer in the middle (called before the operation: outside its lock)
//   failing()  fn() run with the k-th change of the place failing, once (k 0: none) -> { result, error, steps }
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { AsyncResource } from 'node:async_hooks';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { textOfBytes } from '../core/file-bytes.js';

const PREFIX = 'silinx.standalone.project:';
const bytesOf = (data) => Buffer.from(data);
/** The error a failed step of the place gives. */
export const FULL = 'no space left (injected)';
const full = () => Object.assign(new Error(FULL), { code: 'ENOSPC' });

// ---- the k-th change fails
const counter = () => {
  const c = { at: 0, steps: 0, on: false };
  c.step = () => { if (c.on && ++c.steps === c.at) throw full(); };
  c.failing = async (k, fn) => {
    Object.assign(c, { at: k, steps: 0, on: true });
    try { return { result: await fn(), error: null, steps: c.steps }; } catch (error) { return { result: null, error, steps: c.steps }; } finally { c.on = false; }
  };
  return c;
};

// ---- the server's disk
const REAL = { open: fsp.open, rename: fsp.rename, rm: fsp.rm, mkdir: fsp.mkdir };
let disk = null;   // { root, step, other }: the workspace whose changes are counted; other: run once before its next folder is made
const inside = (f) => disk && String(f).startsWith(disk.root + path.sep);
const temporary = (f) => /\.tmp$/.test(String(f));
fsp.open = async (f, flags, ...a) => { if (inside(f) && flags === 'wx' && temporary(f)) disk.step(); return REAL.open(f, flags, ...a); };
fsp.rename = async (a, b) => { if (inside(a)) disk.step(); return REAL.rename(a, b); };
fsp.rm = async (f, o) => { if (inside(f) && !temporary(f) && fs.existsSync(f)) disk.step(); return REAL.rm(f, o); };
fsp.mkdir = async (f, o) => { if (inside(f) && !fs.existsSync(f)) { const other = disk.other; disk.other = null; await other?.(); disk.step(); } return REAL.mkdir(f, o); };
/** node:fs/promises as it was. */
export const restore = () => { disk = null; Object.assign(fsp, REAL); };

function tree(root, rel = '', out = {}) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) tree(root, r, out); else out[r] = fs.readFileSync(path.join(root, r), 'latin1');
  }
  return out;
}

let made = 0;
/** P: server/projects.js; migrateOnOpen: server/bench-migrate.js's; tmp: a scratch folder. */
export const serverPlace = (P, migrateOnOpen, tmp) => () => {
  const root = path.join(tmp, `ws${++made}`), c = counter();
  fs.mkdirSync(root);
  process.env.SILINX_WORKSPACE = root;
  disk = { root, step: c.step };
  const project = async (n) => Object.assign(await P.readProject(n), { fileTree: await P.fileTree(n) });   // (the object its revision is kept by)
  return {
    failing: c.failing, meanwhile: (fn) => { const other = AsyncResource.bind(fn); disk.other = () => Promise.race([other(), new Promise((r) => { setTimeout(r, 1000); })]); },
    disk: async () => tree(root),
    put: async (f, data) => { if (data === null) return fs.rmSync(path.join(root, f)); fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), bytesOf(data)); },
    ops: {
      create: (o) => P.createProject(o), project, open: async (n) => { const m = await migrateOnOpen(P, n), pj = await project(n); return m?.moved ? Object.assign(pj, { moved: m.moved }) : pj; },
      etag: P.etagOf, get: P.readProject, save: P.writeProject, trust: P.trustProject, sources: P.readSources,
      read: P.readFile, bytes: P.readFileBytes, write: P.writeFile, rename: P.renameFile,
      remove: (n, f, o) => P.deleteFile(n, f, { mustExist: true, ...o }),
      renameProject: P.renameProject, removeProject: P.deleteProject, list: P.listProjects,
    },
  };
};

// ---- the browser edition's two
const pageOps = (store) => {
  const ops = projectOps(() => store, {});
  const as = (n) => ops.project(n, { asIs: true });
  return {
    create: ops.create, project: as, open: ops.project, get: as, etag: ops.etagOf, save: ops.saveProject, trust: ops.trustProject, sources: ops.sources,
    read: ops.readFile, bytes: ops.readFileBytes, write: ops.writeFile, rename: ops.renameFile, remove: ops.deleteFile,
    renameProject: ops.renameProject, removeProject: ops.deleteProject, list: ops.list,
  };
};

export function browserPlace() {
  const st = memStorage(), c = counter(), { setItem, removeItem } = st, loose = {};
  st.setItem = (k, v) => { c.step(); setItem(k, v); };
  st.removeItem = (k) => { c.step(); removeItem(k); };
  return {
    failing: c.failing, ops: pageOps(browserStore(st)), folders: false,
    disk: async () => {
      const out = {};
      for (const [k, t] of st.m) {
        if (!k.startsWith(PREFIX)) continue;
        const n = k.slice(PREFIX.length);
        let p = null;
        try { p = JSON.parse(t); } catch { out[`${n}/silinx.json`] = t; continue; }
        out[`${n}/silinx.json`] = bytesOf(`${JSON.stringify(p.json, null, 2)}\n`).toString('latin1');
        for (const [f, x] of Object.entries(p.files)) out[`${n}/${f}`] = bytesOf(x).toString('latin1');
      }
      return out;
    },
    // (what an earlier session kept there: its one entry; a description that is no JSON, a damaged entry. A file put before
    // its project's silinx.json waits for it: this storage has no folder that is no project, folders: false)
    put: async (f, data) => {
      const [n, ...rest] = f.split('/'), rel = rest.join('/'), key = PREFIX + n, text = data === null ? null : textOfBytes(new Uint8Array(bytesOf(data)));
      if (!st.m.has(key) && rel !== 'silinx.json') { (loose[n] ??= {})[rel] = text; return; }
      const p = st.m.has(key) ? JSON.parse(st.m.get(key)) : { json: {}, files: loose[n] ?? {} };
      if (data === null) delete p.files[rel];
      else if (rel !== 'silinx.json') p.files[rel] = text;
      else { try { p.json = JSON.parse(text); } catch { st.m.set(key, text); return; } }
      st.m.set(key, JSON.stringify(p));
    },
  };
}

export function folderPlace() {
  const root = fakeDirectory(`Picked-${++made}`), c = counter(), check = root._ctx.check;
  root._ctx.check = () => { c.step(); check(); };
  const at = async (parts, create) => { let d = root; for (const p of parts) d = await d.getDirectoryHandle(p, { create }); return d; };
  const walk = async (d, base, out) => {
    for await (const [k, h] of d.entries()) {
      const r = base ? `${base}/${k}` : k;
      if (h.kind === 'directory') await walk(h, r, out); else out[r] = Buffer.from(await (await h.getFile()).arrayBuffer()).toString('latin1');
    }
    return out;
  };
  return {
    failing: c.failing, ops: pageOps(folderStore(root)), disk: () => walk(root, '', {}),
    put: async (f, data) => {
      const parts = f.split('/'), last = parts.pop();
      if (data === null) return (await at(parts)).removeEntry(last);
      const w = await (await (await at(parts, true)).getFileHandle(last, { create: true })).createWritable();
      await w.write(new Uint8Array(bytesOf(data))); await w.close();
    },
  };
}
