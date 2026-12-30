// Project history: Undo / Redo of the commands that change the project (Remove from Project,
// Rename, Convert to Schematic / ASM / FSM, New Source, Delete, moving files, Design Properties…),
// as editors undo their own edits.
//
// A command runs in run(label, fn): while it runs, the project's writes through the api
// (writeFile, deleteFile, renameFile, saveProject) are recorded: the content of each file touched
// before the command (null: it did not exist) and the project settings. When the command ends,
// the content after it is read; Undo writes the contents of before back, Redo those of after.
// A folder a command renamed (Rename Folder, a device's folder renamed with its board, #7411) goes with its files: an
// Undo removes its new folder, a Redo its old one, each when it holds no file then (not its empty sub-folders left on
// disk). Only the folder renamed: the other folders a command makes stay (a new project's empty src/, sim/… are its own).
// A file or a folder a command renamed is renamed back by the Undo, and again by the Redo (#9289), never made again from
// its text: its bytes stay as they are, and a change of case alone (rtl → RTL) is one on a disk that takes both names
// for one file, where writing one name and removing the other would remove it. The files are then compared with the
// step's texts, by their names as the project spells them, and only those that differ written or removed (to the .trash).
// A file whose text does not give its bytes back (a picture, a source in Latin-1) is kept with its bytes too, and written
// back as them (#9291: core/file-bytes.js).
// The project's settings another writer changed since the command (the MCP server, another tab) stay: the step's own
// changes alone are taken back or made again (#9325), as a page's save merges its own (core/project-desc-merge.js).
// Those it changes while the command runs stay too, in the list of files (#10532): a path is the command's when its writes
// touch it or a description it saves adds or drops it; what the command has the server do (SERVER) is the command's whole.
// A command run whole (`whole`, #9369: Change Device) that fails is undone at once: web/js/history-whole.js.
// The documents' own saves (autosave) are not part of a command; the build folder is not either.
//
// The history belongs to one project and is lost when another project is opened.

import { bytesBeside, exactly, sameBytes } from '../../core/file-bytes.js';
import { foldName, movedPath, namesOfPaths, otherSpelling, spelledAs, within } from '../../core/fold-name.js';
import { mergeDescription } from '../../core/project-desc-merge.js';
import { wholeCommands } from './history-whole.js';

const MAX = 100;
// (settings compared whatever the order of their keys)
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x));

// the api's calls whose writes the server makes for the command (a KiCad import, a pull, a merge, a version restored)
const SERVER = ['kicadImport', 'kicadCataloguePart', 'gitPull', 'gitSwitch', 'gitMerge', 'restoreVersion', 'mergeContribution', 'undoMerge', 'syncXise'];
const listedIn = pj => new Set((pj?.files || []).map(f => f.path));

/** The settings `before` a command (JSON) with the files of the list that another writer added or removed while it ran, as
 *  `after` it (JSON) has them (#10532): the paths neither among its files and folders `touched` nor its own, `own`: { added, dropped }. */
function withOthers(before, after, touched, own) {
  const was = JSON.parse(before), now = JSON.parse(after), a = listedIn(was), b = listedIn(now);
  const its = p => touched.some(t => within(p, t));   // (a folder's file missing on the disk goes with it)
  const added = new Set([...b].filter(p => !a.has(p) && !its(p) && !own.added.has(p)));
  const dropped = new Set([...a].filter(p => !b.has(p) && !its(p) && !own.dropped.has(p)));
  if (!added.size && !dropped.size) return before;
  was.files = [...(was.files || []).filter(f => !dropped.has(f.path)), ...now.files.filter(f => added.has(f.path))];
  const out = [...(was.excluded || []).filter(p => !added.has(p)), ...(now.excluded || []).filter(p => dropped.has(p) && !(was.excluded || []).includes(p))];
  if (was.excluded || out.length) was.excluded = out;
  return JSON.stringify(was);
}

/** The settings' part of the step of the command `e`, `after` its settings now (JSON): { before, after }, or null: none its
 *  own (another writer's files alone, #10532). */
function settingsStep(e, after) {
  if (!e.pj || !after || after === e.pj) return null;
  const before = e.own.server ? e.pj : withOthers(e.pj, after, [...e.files.keys()], e.own);
  return canon(JSON.parse(before)) === canon(JSON.parse(after)) ? null : { before, after };   // (the same in another order of keys: no step, #11854)
}

/** The api's calls that tell the command's own changes of the list of files (#10532), `raw` the api's as they were;
 *  `command(name)`: the command being recorded in the project, or null. */
function listCalls(api, raw, command) {
  const calls = {
    async saveProject(name, pj) {
      const e = command(name);
      if (e) {
        const had = e.own.list ?? listedIn(JSON.parse(e.pj || '{}')), list = listedIn(pj);
        for (const p of list) if (!had.has(p)) e.own.added.add(p);
        for (const p of had) if (!list.has(p)) e.own.dropped.add(p);
        e.own.list = list;
      }
      return raw.saveProject(name, pj);
    },
    // (what the page reads while a command runs: another writer's files in it are not the command's when it saves them)
    async project(name, ...rest) {
      const e = command(name), pj = await raw.project(name, ...rest);
      if (e) e.own.list = listedIn(pj);
      return pj;
    },
  };
  // (through `raw`, as the others: a followed project's own once attach() took them, never this page's server's)
  for (const k of SERVER) {
    if (typeof api[k] === 'function') calls[k] = (name, ...rest) => { const e = command(name); if (e) e.own.server = true; return raw[k](name, ...rest); };
  }
  return calls;
}

/** The api's call that makes a command's writes in one request (#11544: core/whole-change.js), its files and its moves
 *  recorded as those of its writes one by one. */
const changeCall = (raw, note, command) => async (name, change) => {
  const e = command(name);
  // (the folders it moves, one after another: the files in them, before and after)
  const folders = change.folders ?? [], follow = (tree, each) => { for (const [a, b] of folders) for (const f of [...tree]) if (within(f, a)) { tree.delete(f); tree.add(movedPath(f, a, b)); each?.(f, movedPath(f, a, b)); } };
  const inside = [];
  if (e) follow(new Set(e.tree), (...l) => inside.push(...l));
  await note(name, [...folders.flat(), ...inside, ...change.moves.flat(), ...change.writes.map(w => w.path), ...change.removes.map(r => r.path)]);
  const r = await raw.commitChange(name, change);
  if (!e) return r;
  for (const [a, b] of folders) { e.moves.push({ from: a, to: b, folder: true }); e.dirs.after.push(b); e.dirs.before.push(a); }
  follow(e.tree);
  for (const [a, b] of change.moves) { e.moves.push({ from: a, to: b, folder: false }); e.tree.delete(a); e.tree.add(b); }
  for (const w of change.writes) e.tree.add(w.path);
  for (const x of change.removes) e.tree.delete(x.path);
  for (const f of change.left ?? []) e.own.dropped.add(f.path);   // (out of the list by the command, not by another writer, #11619)
  return r;
};

/** A step's renames made again (side 'after', in their order) or undone ('before', the last first), through `ops`
 *  (renameFile), on the project's files `tree` (a Set of paths, kept up to date) (#9289). A folder goes whole when it
 *  holds the step's files only (`known`: path → whether it is the step's), each a file that side has where it goes (`lands`: one the
 *  command deleted, or made, in the folder stays, and is removed after, #11784), and its other name is free, or when only its
 *  case changes; else file by file, the others left where they are. What cannot be renamed is left to the texts. */
async function applyMoves(moves, side, { ops, name, tree, known, lands }) {
  const go = async (a, b) => {
    try { await ops.renameFile(name, a, b); } catch { return false; }
    for (const p of [...tree]) if (within(p, a)) { tree.delete(p); tree.add(movedPath(p, a, b)); }
    return true;
  };
  for (const m of side === 'before' ? [...moves].reverse() : moves) {
    const [src, dst] = side === 'before' ? [m.to, m.from] : [m.from, m.to];
    const inside = [...tree].filter(p => within(p, src));
    if (!inside.length || src === dst) continue;
    const free = ![...tree].some(p => within(p, dst));
    const sameName = foldName(src) === foldName(dst);
    if (free && (sameName || inside.every(p => known(p) && lands(movedPath(p, src, dst)))) && await go(src, dst)) continue;
    if (!m.folder) continue;
    for (const p of inside) if (known(p) && lands(movedPath(p, src, dst)) && !tree.has(movedPath(p, src, dst))) await go(p, movedPath(p, src, dst));
  }
}

/** The console's warning of a file that an Undo or a Redo of `label` should have removed, still there (#10854). */
export const notRemovedLine = (label, path, why) => `WARNING: ${label}: ${path} could not be removed (${why}): it stays in the project's folder.`;

/** The commands undone (`redoStack`) that a new edit of the file `path` passes: with that file in front, Redo makes them again no more
 *  (#11787), until one is made again from another document. */
const passing = redoStack => ({
  pass: path => { for (const e of redoStack) (e.passed ??= new Set()).add(path); },
  passed: path => !!redoStack.at(-1)?.passed?.has(path),
});

/**
 * api: the backend (patched here: its writes are recorded while a command runs).
 * hooks: { project() → the open project's name, files() → the project's file paths,
 *   settings() → the open project's settings as JSON (else read from the backend),
 *   flush() → saves the open documents, before(changed) → may refuse an undo/redo (paths changed since),
 *   restored(entry, paths) → reload the project and its open documents, changed() → menus to update,
 *   shared() → the project is edited by others too (shared live with editors, #5739), merge(step, side, now) → the
 *   step merged into the project as it is now (core/history-merge.js mergeStep), conflict(entry, side, conflicts) →
 *   say an Undo / Redo refused, regenerate(paths) → the drawings' HDL made again, written(paths) → the open documents of
 *   the files a command wrote shown them (#7541), converted(path, char) → say that a file in Latin-1 is UTF-8 now (#9321),
 *   notRemoved(label, path, why) → say that a file an Undo / Redo should have removed is still there (#10854),
 *   stepped(project, paths) → a command ended, a new step, the files it changed (#11787),
 *   place() → how many projects were left so far, refused(label) → say a command not done, its project left (#9938) }
 *
 * In a project others edit too (#5739), an Undo / Redo reverts (or makes again) the step's own changes only, merged
 * three ways into the project as it is now, through the api as it is then (a shared project's: into the shared
 * document, so that everyone sees it): the others' later changes stay; where they overlap the step's, nothing is
 * written and conflict() says it.
 */
export function createHistory(api, hooks) {
  const raw = { writeFile: api.writeFile, deleteFile: api.deleteFile, renameFile: api.renameFile, commitChange: api.commitChange, saveProject: api.saveProject, readFile: api.readFile, readFileBytes: api.readFileBytes, project: api.project,
    ...Object.fromEntries(SERVER.map(k => [k, api[k]])) };
  let cur = null;          // the command being recorded
  let pending = null;      // its end (an Undo clicked meanwhile waits for it)
  let finishing = null;    // the command ended, its step being made (still shown as the one to undo)
  let quiet = 0;           // writes that are not recorded (the documents' saves, Undo / Redo themselves)
  let applying = 0;        // an Undo / Redo writing the files and reopening their documents
  let project = null;
  const undoStack = [], redoStack = [];
  let chain = Promise.resolve();   // one command / undo / redo at a time

  const ignored = p => /^build\//.test(p);
  // a file's contents: { text, bytes (null: its text is enough) }, or null (no such file)
  const read = async (name, p) => {
    const [text, bytes] = await Promise.all([raw.readFile, raw.readFileBytes].map(async f => { try { return await f?.(name, p); } catch { return null; } }));
    return typeof text === 'string' ? { text, bytes: bytesBeside(text, bytes) } : null;
  };
  const same = (a, b) => a === b || (!!a && !!b && a.text === b.text && sameBytes(a.bytes, b.bytes));
  // a step's file on one side, as read() gives it
  const sideOf = (f, side) => (f[side] === null ? null : { text: f[side], bytes: f.bytes?.[side] ?? null });
  // the file spelled so: none when the project (its files, `tree`) has it in another case only (#9289)
  const readIn = async (tree, name, p) => (tree && otherSpelling(p, tree) ? null : read(name, p));
  const treeOf = pj => (Array.isArray(pj?.fileTree) ? new Set(pj.fileTree) : null);
  // (the command being recorded's files as it goes: the page's list is read again only once it ends)
  const recorded = name => !!cur && !quiet && name === cur.project;
  const under = (e, p) => [...e.tree].filter(f => within(f, p));
  // (a path as the project spells its folders and its file, as the stores write it: SRC/a.vhd is src/a.vhd)
  const spelled = (e, p, opts) => spelledAs(p, namesOfPaths(e.tree), opts);

  async function note(name, paths) {
    if (!recorded(name)) return;
    for (const p of paths) if (!ignored(p) && !cur.files.has(p)) cur.files.set(p, await readIn(cur.tree, name, p));
  }
  const AS_IS = { asIs: true };   // (a command half done is never migrated, #9369)
  const settingsOf = async name => { const pj = await raw.project(name, AS_IS); delete pj.fileTree; return JSON.stringify(pj); };
  const wrapped = {
    async writeFile(name, p, text, ...rest) {
      const e = recorded(name) ? cur : null, at = e ? await spelled(e, p) : p;
      await note(name, [at]);
      const r = await raw.writeFile(name, p, text, ...rest);
      if (e && !ignored(at)) e.tree.add(at);
      if (r?.converted) hooks.converted?.(at, r.converted);
      return r;
    },
    async deleteFile(name, p, opts) {
      const e = recorded(name) ? cur : null, at = e ? await spelled(e, p) : p;
      await note(name, e ? [at, ...under(e, at)] : [at]);
      const r = await raw.deleteFile(name, p, opts);
      if (e) for (const f of [...e.tree]) if (within(f, at)) e.tree.delete(f);
      return r;
    },
    async renameFile(name, from, to, ...rest) {
      const e = recorded(name) ? cur : null;
      if (!e) return raw.renameFile(name, from, to, ...rest);
      const a = await spelled(e, from), b = await spelled(e, to, { last: false });
      const inside = under(e, a);
      await note(name, [a, b, ...inside, ...inside.map(f => movedPath(f, a, b))]);
      const r = await raw.renameFile(name, from, to, ...rest);
      const folder = inside.length > 0 && !inside.includes(a);
      e.moves.push({ from: a, to: b, folder });
      // (a folder: its new path made by the rename, its old one removed by it, #7411)
      if (folder) { e.dirs.after.push(b); e.dirs.before.push(a); }
      for (const f of inside) { e.tree.delete(f); e.tree.add(movedPath(f, a, b)); }
      return r;
    },
  };
  if (api.commitChange) wrapped.commitChange = changeCall(raw, note, name => (recorded(name) ? cur : null));
  Object.assign(wrapped, listCalls(api, raw, name => (recorded(name) ? cur : null)));
  Object.assign(api, wrapped);

  // the queued commands waiting (#9184): how many, and the end of the line (the last one's turn)
  let waiting = 0, lineTail = Promise.resolve(), steps = 0;   // (steps: the Undos and Redos asked, not ended)
  const serial = fn => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r; };
  const asked = fn => { steps++; return serial(fn).finally(() => { steps--; }); };
  const reset = () => { undoStack.length = 0; redoStack.length = 0; hooks.changed?.(); };

  /** Run a command; what it changes in the project becomes one Undo step. Nested commands join it; `queue`: one the
   *  user started (a menu, the toolbar) while another records waits for its end, a step of its own (#8390); one started
   *  while others wait lines up behind them, in the order chosen, even while the step before is being made (#9184). `whole`:
   *  when `fn` throws, what it did is undone, alone when it is part of another command (#9369). */
  async function run(label, fn, { queue = false, whole = false } = {}) {
    if (queue && (cur || waiting)) {
      const of = hooks.project(), place = hooks.place?.();
      waiting++;
      const before = lineTail;
      let mine;
      lineTail = new Promise(r => { mine = r; });
      try { await before; while (cur) await cur.end; } finally { waiting--; mine(); }
      // (the one before opened another project, Import Project: this one was chosen in the project left, #9938)
      if (of && hooks.place?.() !== place && hooks.project() !== of) return hooks.refused?.(label);
    }
    if (cur) return whole && hooks.project() === cur.project ? part(fn) : fn();
    const name = hooks.project();
    if (!name) return fn();
    if (name !== project) { project = name; reset(); }
    // (the project settings as the command starts: renaming or deleting a file changes them too)
    const entry = cur = { label: String(label || 'Change').replace(/…$/, ''), project: name, files: new Map(), pj: null, at: Date.now(), dirs: { before: [], after: [] }, moves: [], tree: new Set(hooks.files()),
      own: { list: null, added: new Set(), dropped: new Set(), server: false } };
    let done;
    const end = pending = entry.end = new Promise(r => { done = r; });
    try {
      // (taken at once, so that the command starts as it is chosen: a toggle acts immediately)
      entry.pj = hooks.settings ? hooks.settings() : await settingsOf(name);
      return await fn();
    } catch (e) {
      if (whole) entry.failed = e;
      throw e;
    } finally {
      cur = null;
      finishing = entry;
      // (a command started while this one finishes keeps its own end: an Undo clicked during it waits for it, #5263)
      try { await (entry.failed ? takeBack(entry) : finish(entry)); } finally { if (finishing === entry) finishing = null; if (pending === end) pending = null; done(); }
    }
  }
  // (a command run whole, #9369: taken back when it fails, alone when it is part of another)
  const { part, takeBack } = wholeCommands({ cur: () => cur, setCur: e => { cur = e; }, applying: by => { applying += by; },
    finish: (...a) => finish(...a), undoFiles: e => apply(e, 'before'), settingsOf, undoStack, redoStack, changed: () => hooks.changed?.() });
  const treeNow = async name => { try { return treeOf(await raw.project(name, AS_IS)); } catch { return null; } };
  async function finish(e, { shown = true } = {}) {
    // what the command left: the files it touched, the settings
    const files = [], tree = e.files.size ? await treeNow(e.project) : null;
    for (const [p, before] of e.files) {
      const after = await readIn(tree, e.project, p);
      if (!same(after, before)) files.push({ path: p, before: before?.text ?? null, after: after?.text ?? null, ...(before?.bytes || after?.bytes ? { bytes: { before: before?.bytes ?? null, after: after?.bytes ?? null } } : {}) });
    }
    let pjAfter = null;
    if (e.pj) { try { pjAfter = await settingsOf(e.project); } catch { /* the project was deleted */ } }
    const settings = settingsStep(e, pjAfter);
    if (!files.length && !settings) return;
    // (none when they left every file where it was: a rename the command put back itself)
    const moves = files.some(f => f.before === null || f.after === null) ? e.moves : [];
    // (the folders renamed: removed when the other side is written, #7411)
    const folders = e.dirs.after.length ? e.dirs : null;
    undoStack.push({ label: e.label, project: e.project, files, settings, folders, moves, at: e.at, made: e.at });   // (made: kept over its Undo and Redo, whose own time `at` is then, #11787)
    if (undoStack.length > MAX) undoStack.shift();
    redoStack.length = 0;
    hooks.stepped?.(e.project, files.map(f => f.path)); hooks.changed?.();
    // (the open documents of the files it wrote: shown what it wrote, #7541)
    if (shown) await hooks.written?.(files.map(f => f.path));
  }

  // write one side (before / after) of a step
  async function apply(e, side) {
    if (hooks.shared?.() && hooks.merge) return applyMerged(e, side);
    const other = side === 'before' ? 'after' : 'before';
    // changed since (by an editor, another command): ask before overwriting
    const changed = [], tree = await treeNow(e.project);
    for (const f of e.files) if (!same(await readIn(tree, e.project, f.path), sideOf(f, other))) changed.push(f.path);
    if (changed.length && !await hooks.before?.(changed)) return false;
    // (the settings as the step left them: put back whole; changed since by another writer: merged, #9325)
    const [mine, base] = e.settings ? [JSON.parse(e.settings[side]), JSON.parse(e.settings[other])] : [];
    const theirs = e.settings && canon(JSON.parse(await settingsOf(e.project))) !== canon(base);
    quiet++;
    try {
      // the renames first, then the files that still differ (deleting the ones that did not exist on that side), then
      // the settings
      await moveFiles(e, side, raw, tree);
      const write = new Map(e.files.filter(f => f[side] !== null).map(f => [f.path, sideOf(f, side)]));
      await removeFiles(e, e.files.filter(f => f[side] === null && f[other] !== null).map(f => f.path), raw, tree, write);
      for (const [p, c] of write) await put(raw, e, tree, p, c);
      await removeFolders(e.project, e.folders?.[other]);
      if (e.settings) await raw.saveProject(e.project, theirs ? mergeDescription(base, mine, JSON.parse(await settingsOf(e.project))) : mine);
    } finally { quiet--; }
    await hooks.restored?.(e, e.files.map(f => f.path));
    return true;
  }

  // a file written as that side had it, when it differs: its bytes, or its text, as UTF-8 even over one that is not (#9321)
  const put = async (ops, e, tree, p, c) => {
    const now = await readIn(tree, e.project, p);
    if (!same(now, c)) await ops.writeFile(e.project, p, c.bytes ?? (now?.bytes ? exactly(c.text) : c.text));
  };
  // the step's renames made on that side (applyMoves); `tree`: the project's files now (null: not known, none made)
  const moveFiles = async (e, side, ops, tree) => {
    if (!tree || !e.moves?.length) return;
    const other = side === 'before' ? 'after' : 'before';
    const own = new Set(e.files.filter(f => f[other] !== null).map(f => f.path));
    const there = new Set(e.files.filter(f => f[side] !== null).map(f => f.path));
    await applyMoves(e.moves, side, { ops, name: e.project, tree, known: p => own.has(p), lands: p => there.has(p) });
  };
  // files removed, to the .trash; never by a name that another file answers to: one of the project's, or one the step
  // then writes (`write`), spelled in another case (#9289)
  async function removeFiles(e, paths, ops, tree, write) {
    const left = [];
    for (const p of paths) {
      if (tree && otherSpelling(p, tree)) continue;
      const twin = otherSpelling(p, [...write.keys()]);
      if (twin && !tree?.has(twin)) continue;
      try { await ops.deleteFile(e.project, p, { trash: true }); tree?.delete(p); } catch (x) { left.push([p, x.message]); }
    }
    // (one gone already is as wanted; one still there is said, #10854)
    const now = left.length ? await treeNow(e.project) : null;
    for (const [p, why] of left) if (!now || now.has(p)) hooks.notRemoved?.(e.label, p, why);
  }

  // the folders renamed that the side written has not (the deepest first), each one if it holds no file now (#7411), its
  // name in another case neither: on a case-insensitive disk that is the folder itself (#9289)
  async function removeFolders(name, dirs) {
    if (!dirs?.length) return;
    let tree;
    try { tree = (await raw.project(name, AS_IS))?.fileTree; } catch { return; }
    if (!Array.isArray(tree)) return;
    for (const d of [...new Set(dirs)].sort((a, b) => b.split('/').length - a.split('/').length)) {
      const n = foldName(d);
      if (!tree.some(f => within(foldName(f), n))) { try { await raw.deleteFile(name, d, { trash: true }); } catch { /* gone, or an empty folder stays: nothing of the project's */ } }
    }
  }

  // a step's side merged into the project as it is now (#5739): the others' changes since kept
  async function applyMerged(e, side) {
    const now = { json: JSON.parse(await settingsOf(e.project)), files: {} }, tree = await treeNow(e.project);
    const byPath = new Map(e.files.map(f => [f.path, f])), lossy = new Set(e.files.filter(f => f.bytes).map(f => f.path));
    for (const f of e.files) {
      const c = await readIn(tree, e.project, f.path);
      now.files[f.path] = c?.text ?? null;
      if (c?.bytes) lossy.add(f.path);
    }
    const m = await hooks.merge(e, side, now);
    // (a file whose text is not its bytes put back whole only, never merged as text, #9291)
    const write = new Map(Object.entries(m.write).map(([p, t]) => [p, byPath.has(p) && t === byPath.get(p)[side] ? sideOf(byPath.get(p), side) : { text: t, bytes: null }]));
    const conflicts = [...m.conflicts, ...[...write].filter(([p, c]) => lossy.has(p) && c.text !== byPath.get(p)[side]).map(([path]) => ({ path }))];
    if (conflicts.length) { await hooks.conflict?.(e, side, conflicts); return false; }
    quiet++;
    try {
      await moveFiles(e, side, api, tree);
      await removeFiles(e, m.remove, api, tree, write);
      for (const [p, c] of write) await put(api, e, tree, p, c);
      if (m.json) await api.saveProject(e.project, m.json);
    } finally { quiet--; }
    await hooks.restored?.(e, e.files.map(f => f.path));
    if (m.regenerate.length) await hooks.regenerate?.(m.regenerate);
    return true;
  }

  // one Undo (from: the undo stack, to: the redo stack, side 'before') or Redo: the step moves from
  // one stack to the other before its files are written (a command run while they are written then
  // finds the stacks as they will be), and back if the user keeps the files changed since
  async function step(from, to, side) {
    // an Undo of a command still running waits for it; if it changed nothing, nothing is undone
    const waited = side === 'before' ? running() : null;
    if (pending) await pending;
    if (waited && from.at(-1)?.at !== waited.at) return null;
    if (!live() || !from.length) return null;
    await hooks.flush?.();
    const e = from.pop();
    const moved = { ...e, at: Date.now(), passed: null };
    to.push(moved);
    hooks.changed?.();
    let ok = false;
    applying++;
    try { ok = await apply(e, side); } finally {
      applying--;
      if (!ok) { const i = to.indexOf(moved); if (i >= 0) to.splice(i, 1); from.push(e); hooks.changed?.(); }
    }
    return ok ? e : null;
  }
  const live = () => hooks.project() === project;
  const running = () => { const c = cur || finishing; return c && c.project === hooks.project() ? c : null; };
  return {
    run,
    /** the documents' saves: not part of a command */
    unrecorded: async fn => { quiet++; try { return await fn(); } finally { quiet--; } },
    recording: () => !!cur,
    /** What still changes the project, by its name (#9938: leaving it waits, web/js/project-gate.js commandsEnded): the
     *  command running, unless `passes(label)`, those behind it, an Undo or a Redo; null: none. ended(): its end. */
    changing: passes => (cur ? (passes?.(cur.label) ? null : cur.label) : finishing?.label ?? (waiting || steps ? 'Undo / Redo' : null)),
    ended: () => cur?.end ?? pending ?? (waiting ? lineTail : chain),
    /** a command, an Undo or a Redo is writing (its changes to the open documents are not the user's edits) */
    busy: () => !!cur || applying > 0,
    /** a command that has begun to write, an Undo or a Redo writing: a page closed now leaves it half done (#11446); not one
     *  whose question is not answered yet */
    halfDone: () => applying > 0 || (!!cur && (cur.files.size > 0 || cur.moves.length > 0)),
    /** nothing running nor finishing: an Undo now undoes the last step (one clicked while a command finishes waits for
     *  it, and undoes nothing if it changed nothing: a dialog cancelled, #4817) */
    settled: () => !cur && !finishing && !pending && applying === 0,
    // (a command still finishing counts: its Undo waits for it)
    canUndo: () => !!running() || (live() && undoStack.length > 0),
    canRedo: () => !running() && live() && redoStack.length > 0,
    undoLabel: () => running()?.label || (live() ? undoStack.at(-1)?.label ?? null : null),
    redoLabel: () => (live() ? redoStack.at(-1)?.label ?? null : null),
    lastAt: () => running()?.at || (live() ? undoStack.at(-1)?.at ?? 0 : 0),
    redoAt: () => (live() ? redoStack.at(-1)?.at ?? 0 : 0),
    /** when the command Undo takes back, or Redo makes again, was made (#11787); restoring: an Undo or a Redo writing, reopening its documents */
    lastMade: () => running()?.at || (live() ? undoStack.at(-1)?.made ?? 0 : 0), redoMade: () => (live() ? redoStack.at(-1)?.made ?? 0 : 0), restoring: () => applying > 0, ...passing(redoStack),
    /** The backend api stands for now (a followed project's, whose functions replaced these: #5760) recorded too: its
     *  functions taken as the ones written through, these put back over them; detach() gives back the ones before. The
     *  steps of before are another backend's: forgotten, either way. */
    attach() {
      const before = { ...raw };
      for (const k of Object.keys(raw)) if (typeof api[k] === 'function' && api[k] !== wrapped[k]) raw[k] = api[k];
      Object.assign(api, wrapped, api.commitChange ? {} : { commitChange: undefined });   // (a followed project's has none, #11544)
      reset();
      return () => { Object.assign(raw, before); reset(); };
    },
    undo: () => asked(() => step(undoStack, redoStack, 'before')),
    redo: () => asked(() => step(redoStack, undoStack, 'after')),
    reset,
  };
}
