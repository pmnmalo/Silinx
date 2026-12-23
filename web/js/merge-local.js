// Merge Contribution… in the browser edition (#4206; the server's: server/merge-projects.js): the storage
// core/merge-apply.js merges on, the browser's store (web/js/project-store.js: the browser's own, or a workspace folder),
// the drawings' HDL made again as the server's (core/drawing-sync.js), as git's pull does here (web/js/git-browser.js);
// what the project was before the last merge kept for Undo Merge in the browser's localStorage, one key per project of
// each storage (the edition's own: the development site's, silinx.dev.). A merge whose backup does not fit there is not
// made: its error says so.
import { changedInRead, exactly, exactText, isBytes, readWhole, sameFiles } from '../../core/file-bytes.js';
import { PROJECT_FILE } from '../../core/fold-name.js';
import { markMerged } from '../../core/trust.js';
import { DEV_SITE } from './prefs.js';

const PREFIX = DEV_SITE ? 'silinx.dev.merge:' : 'silinx.merge:';

/** The storage of a merge: store() the store in use, ops its project operations, snapshots(name) the project's
 *  snapshots (web/js/snapshots-local.js), storage() the localStorage. */
export function localMergeStorage({ store, ops, snapshots, storage = () => globalThis.localStorage }) {
  const key = name => `${PREFIX}${store().kind}:${store().label || ''}:${name}`;
  return {
    // (none of its files changed meanwhile, as the server's, #9931: a workspace folder's files may be changed by another program or tab
    // meanwhile; the browser's own storage reads a project whole, one entry)
    read: name => readWhole(async () => {
      const folder = store().kind === 'folder', before = folder ? await store().stamps(name) : null, p = await store().load(name, { fresh: true });
      const { json, text: described } = p, files = {}, bytes = {};
      for (const [k, t] of Object.entries(p.files)) {
        if (/\.xise$/i.test(k) || /^build\//.test(k)) continue;
        // (a workspace folder's file that may be no UTF-8: its bytes, as the server's, #9292, never its text decoded in
        // their place; the browser's own storage has none: its text is the file)
        const asked = folder && !isBytes(t) && /[\0\x80-\uffff]/.test(t), data = isBytes(t) ? t : asked ? await store().readBinary(name, k) : null;
        if (asked && !data) throw changedInRead(`${k} went away`);
        const text = data ? exactText(data) : t;
        if (text !== null) files[k] = text; else bytes[k] = data;
      }
      if (folder) {
        sameFiles(before, await store().stamps(name));
        if (await store().readText(name, PROJECT_FILE) !== described) throw changedInRead(`${PROJECT_FILE} was written`);
      }
      return { json, files, bytes };
    }),
    write: (name, path, text) => ops.writeFile(name, path, store().kind === 'folder' ? exactly(text) : text),
    remove: (name, path) => ops.deleteFile(name, path, { trash: true }),   // (into the folder's .trash, #9290)
    rename: (name, from, to) => ops.renameFile(name, from, to),
    saveJson: (name, json) => ops.saveProject(name, json),
    async regenerate(name, path) {
      const { syncDrawing } = await import('../../core/drawing-sync.js');
      const P = {
        readProject: n => ops.project(n), fileTree: async n => (await ops.project(n)).fileTree, updateProject: async (n, fn) => ops.saveProject(n, (await fn(await ops.project(n))) ?? await ops.project(n)),
        readFile: ops.readFile, writeFile: ops.writeFile, deleteFile: ops.deleteFile, readSources: ops.sources,
      };
      return syncDrawing(P, name, path);
    },
    kept: (name, rev) => snapshots(name).read(rev),
    async markMerged(name) { const p = await store().load(name); await store().saveJson(name, markMerged(p.json)); },
    backup: {
      async get(name) { try { return JSON.parse(storage()?.getItem(key(name)) || 'null'); } catch { return null; } },
      async set(name, data) {
        try { if (data === null) storage()?.removeItem(key(name)); else storage()?.setItem(key(name), JSON.stringify(data)); } catch {
          throw Object.assign(new Error('the browser\'s storage has no room to keep the project as it was (Undo Merge): nothing was merged'), { status: 507 });
        }
      },
    },
  };
}
