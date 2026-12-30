// A follower's backend (#3181): the interface of api.js, read from the shared project's Yjs document as it arrives
// (core/collab-doc.js), so that the whole Project Navigator shows the owner's project as it shows one of its own.
// It reaches nothing of the server: a follower has no token, and needs none. Every change (a file written, renamed,
// deleted, a process run) is refused, read only; the processes run in the owner's Silinx. An editor (#3182) writes a
// text file's text: merged into the shared document as its edit (core/collab-doc.js editFile), which the owner writes;
// and (#4418) creates, deletes and renames files and saves the project's description (its sources, its top, its
// settings: core/collab-files.js), which the owner takes through the import gate too.
// Every file the room shows passes the import gate first (#3361: core/collab-doc.js gatedDocFile), as any file from
// outside: one it refuses is not shown, and `warn` says so once. The owner's runs (#4002): its Design Summary's data and
// the reports of its build it has open, as they came (core/collab-runs.js), read as the server's.
import { docProject, watchDoc, editFile, gatedDocFile, docFile, putFile } from '/core/collab-doc.js';
import { createFile, deleteFile, renameFile, setDescription, textEditable } from '/core/collab-files.js';
import { mergeDescription } from '/core/project-desc-merge.js';
import { collab, readOnlyError, editsHere } from './collab-state.js';
import { followedReports, followedRuns, reportPath } from '/core/collab-runs.js';
import { docVersions, putRequest, watchDone } from '/core/collab-versions.js';
import { prefKey } from './prefs.js';

const notFound = what => Object.assign(new Error(what), { status: 404 });
// the owner's client (the room's: its parts of the versions taken from it only, #5742); null: not known yet
const ownerClient = () => collab.session?.owner?.()?.client ?? null;
const ASK_MS = 120e3;
// a request of the versions (#5742, core/collab-versions.js): written into the document as this editor's edit, the
// owner's answer awaited (its result; its failure an error with its line)
function ask(doc, req) {
  let by = '';
  try { by = localStorage.getItem(prefKey('silinx.collab.name')) || ''; } catch { /* none */ }
  const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`${collab.owner}'s Silinx did not answer`)); }, ASK_MS);
    const off = watchDone(doc, d => {
      if (d.nonce !== nonce) return;
      clearTimeout(timer); off();
      if (d.ok && d.result) resolve(d.result); else reject(new Error(d.line.replace(/^[^:]*: (Save|Restore) Version: /, '')));
    }, { owner: ownerClient });
    try { putRequest(doc, { ...req, nonce, by: by || '?' }); } catch (e) { clearTimeout(timer); off(); reject(e); }
  });
}
const ownersOnly = () => Object.assign(new Error(`a version's files are opened and compared in ${collab.owner}'s Silinx, which keeps the versions`), { status: 403 });
// a file, or a folder's files
const inFolder = (tree, p) => (tree.includes(p) ? [p] : tree.filter(f => f.startsWith(`${p}/`)));

/** The backend of a followed room's document (`api`: the one it stands for; its other functions refuse). warn(text):
 *  a file the gate refuses, once for each reason; activity(ch): the owner's activity (#4002: its runs and reports). */
export function followApi(api, doc, { warn = () => {}, activity = () => null } = {}) {
  const out = {};
  const said = new Set();
  let version = 0;
  const verdicts = new Map();   // path -> { version, shown } (#3361: a bound editor's file checked at each change only)
  doc.on('update', () => { version++; });
  const gated = path => {
    const g = gatedDocFile(doc, path);
    if (g.reason && !said.has(`${path}\0${g.reason}`)) { said.add(`${path}\0${g.reason}`); warn(`${path}: not shown: ${g.reason}`); }
    return g;
  };
  const storage = api.storage?.bind(api);   // (the one it stands for: Object.assign replaces api's own, collab-follow.js)
  for (const [k, v] of Object.entries(api)) if (typeof v === 'function') out[k] = async () => { throw readOnlyError(); };
  let read = null;   // (the description as this page read or wrote it last)
  const current = () => {
    const { project, fileTree } = docProject(doc);
    if (!project) throw notFound('the shared project has not arrived yet');
    return { project, fileTree };
  };
  // (a report of the owner's build, as it came: null when it was too large to follow)
  const report = path => {
    const files = followedReports(activity('reports'))?.files || {};
    if (!(path in files)) throw notFound(`file '${path}' not found (${collab.owner} has not opened it)`);
    if (files[path] === null) throw notFound(`file '${path}' is too large to follow`);
    return files[path];
  };
  const check = name => {
    const { project, fileTree } = current();
    if (name !== project.name) throw notFound(`no project '${name}' is followed here`);
    return { project, fileTree };
  };
  return Object.assign(out, {
    following: true,
    // (what this page writes goes into the shared document: no write of its own on a disk to know or to wait for, #11412)
    ownTag: () => null,
    ownSent: async () => {},
    commitChange: undefined,   // (#11544: made step by step, web/js/page-store.js)
    /** Whether a file's text passes the gate now (its live editor stays bound only while it does; said by the reads,
     *  not here). A file this participant edits stays bound: its own typing is checked by the owner's gate (#3355). */
    shown: path => {
      if (editsHere(path)) return true;
      const v = verdicts.get(path);
      if (v?.version === version) return v.shown;
      const shown = typeof gatedDocFile(doc, path).text === 'string';
      verdicts.set(path, { version, shown });
      return shown;
    },
    projects: async () => {
      const { project } = current();
      return [{ name: project.name, device: project.device, top: project.top, board: project.board, modified: null }];
    },
    workspace: async () => ({ folder: null }),
    // (the browser edition's storage, as it is: only read, at start-up and by the Start page; none reopened, #3320)
    ...(storage ? { storage, initStorage: async () => storage() } : {}),
    templates: async () => [],
    // (the device database, the boards: data of Silinx's own, not the server's, #4002: the owner's Design Summary)
    devices: async () => (await import('/core/devices.js')).getDeviceDb(),
    toolchain: async () => ({ ise: { mode: 'silinx', available: false, reason: `following ${collab.owner}'s project: its processes run in their Silinx` }, programmers: {} }),
    project: async name => { const { project, fileTree } = check(name); read = structuredClone(project); return { ...structuredClone(project), fileTree }; },
    // (ifAny: null for a file that is not there, as the server's, #11496)
    readFile: async (name, path, { ifAny = false } = {}) => {
      check(name);
      if (ifAny) return out.readFile(name, path).catch(e => { if (e.status === 404) return null; throw e; });
      if (reportPath(path)) return report(path);
      const g = gated(path);
      if (g.reason) throw notFound(`file '${path}' not shown: ${g.reason}`);
      if (g.text === null) throw notFound(`file '${path}' not found`);
      return g.text;
    },
    sources: async name => {
      const { project } = check(name);
      return (project.files || []).map(f => {
        const g = gated(f.path);
        return g.text == null ? { ...f, text: '', missing: true } : { ...f, text: g.text };
      });
    },
    reports: async () => followedRuns(activity('runs'))?.summary || { available: false },
    ...(api.buildFile ? { buildFile: async (name, path) => { check(name); return report(path); } } : {}),
    writeFile: async (name, path, text) => {
      check(name);
      if (editsHere(path) && docFile(doc, path) !== null) editFile(doc, path, String(text));
      else if (!collab.editor) throw readOnlyError();
      // (#4418: an editor's new file; a drawing it created, whose structure the owner has not made yet, as its text)
      else if (docFile(doc, path) === null) createFile(doc, path, String(text));
      else if (textEditable(doc, path)) putFile(doc, path, String(text));
      else throw readOnlyError();
      return { ok: true };
    },
    // (#4418: an editor's description, files renamed and deleted; a folder's files each)
    saveProject: async (name, pj) => {
      check(name);
      if (!collab.editor) throw readOnlyError();
      // (what this page changed of the description it read: what arrived since stays)
      setDescription(doc, read ? mergeDescription(read, pj, current().project) : pj);
      const { project, fileTree } = current();
      read = structuredClone(project);
      return { ...structuredClone(project), fileTree };
    },
    renameFile: async (name, from, to) => {
      const { fileTree } = check(name);
      if (!collab.editor) throw readOnlyError();
      const moved = inFolder(fileTree, from);
      if (!moved.length) throw notFound(`file '${from}' not found`);
      doc.transact(() => { for (const p of moved) renameFile(doc, p, to + p.slice(from.length)); });
      return { ok: true };
    },
    deleteFile: async (name, path) => {
      const { fileTree } = check(name);
      if (!collab.editor) throw readOnlyError();
      const gone = inFolder(fileTree, path);
      if (!gone.length) throw notFound(`file '${path}' not found`);
      doc.transact(() => { for (const p of gone) deleteFile(doc, p); });
      return { ok: true };   // (into the owner's .trash, where it has one)
    },
    // the owner's versions (#5742): listed as its page publishes them; an editor's Save Version… and restore done there
    listVersions: async name => { check(name); return { versions: docVersions(doc, { owner: ownerClient() }) }; },
    saveVersion: async (name, { label = '' } = {}) => { check(name); if (!collab.editor) throw readOnlyError(); return ask(doc, { kind: 'save', label }); },
    restoreVersion: async (name, id, { path = null } = {}) => { check(name); if (!collab.editor) throw readOnlyError(); return ask(doc, { kind: 'restore', id: String(id), path }); },
    readVersion: async () => { throw ownersOnly(); },
    versionDiff: async () => { throw ownersOnly(); },
    // what the owner changes, as the local server's events of a change on disk (web/js/project-watch.js)
    events: (name, onEvent, signal) => new Promise(resolve => {
      const off = watchDoc(doc, ({ changes, project }) => {
        const pj = docProject(doc).project;
        if (!pj || pj.name !== name) return;
        const list = project && !changes.some(c => c.path === 'silinx.json') ? [...changes, { path: 'silinx.json', kind: 'changed' }] : changes;
        if (list.length) onEvent({ project: name, changes: list, by: collab.owner });
      });
      if (!signal?.aborted) onEvent({ project: name, watching: true });
      const stop = () => { off(); resolve(); };
      if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    }),
  });
}
