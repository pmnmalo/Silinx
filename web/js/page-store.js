// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The page's project store for core's modules (#4731, #4750): the MCP server's operations (core/rename-module.js,
// core/drawing-sync.js) run on the page through the server's API, with the same checks and messages. And one queue for
// what rewrites drawings or their HDL files (a drawing's HDL made again as its editor saves it, Rename, Convert to
// Schematic): each runs after the ones before it, never in the middle of another (#4750: was a flag, S.syncing, set and
// cleared across awaits, that skipped a drawing's sync while it was set).
import { api } from './api.js';

/** The project store of core's modules (readProject, fileTree, readSources, readFile, writeFile, deleteFile, renameFile,
 *  updateProject, saveVersion) over the page's API. */
export const pageStore = () => ({
  // (a project shared live, or followed: its document is written step by step, not noted, #11544)
  ...(api.commitChange ? { commitChange: (n, change) => api.commitChange(n, change) } : {}),
  // (as it is: a command half done is no project of before to migrate, #9369)
  readProject: n => api.project(n, { asIs: true }), fileTree: async n => (await api.project(n, { asIs: true })).fileTree, readSources: n => api.sources(n),
  readFile: (n, p) => api.readFile(n, p), readFileBytes: (n, p) => api.readFileBytes(n, p), writeFile: (n, p, t) => api.writeFile(n, p, t),
  // (only a command's own deletions come here: a file it replaces, moves or made; one not there any more is nothing to do, as in the
  // server's own store, but with mustExist. What the user asks to delete goes by api.deleteFile, whose 404 is said, #9761)
  deleteFile: (n, p, o) => api.deleteFile(n, p, o).catch(e => { if (e.status !== 404 || o?.mustExist) throw e; return { ok: true }; }),
  renameFile: (n, a, b) => api.renameFile(n, a, b),
  saveVersion: (n, o) => api.saveVersion(n, o),   // (an HDL file changed outside Silinx kept before it is made again, #5872)
  updateProject: async (n, fn) => { const pj = await api.project(n, { asIs: true }); delete pj.fileTree; return api.saveProject(n, fn(pj) || pj); },
});

/** `fn()` run, which deletes files of the open project; a device whose program set as its top is among them has none set then, said
 *  (core/file-delete.js, #11753; a followed project's: its owner's page does it), the open bench read again: fn's result. */
export async function deletingFiles(name, fn) {
  if (api.following) return fn();
  const { result, lines } = await (await import('/core/file-delete.js')).deletingFiles(pageStore(), name, fn);
  if (!lines.length) return result;
  await (await import('./bench-doc-open.js')).reopenSystemDoc((await import('/core/bench-doc.js')).BENCH_PATH);
  const { appLog } = await import('./console.js');
  for (const l of lines) appLog(l, /^ERROR/.test(l) ? 'err' : 'info');
  return result;
}

let queue = Promise.resolve();
/** `fn` run once what was queued before it has run (failed or not): its result. Never called from inside another `fn`
 *  (it would wait for itself). */
export function serialDrawings(fn) {
  const run = queue.then(() => fn());
  queue = run.catch(() => {});
  return run;
}
