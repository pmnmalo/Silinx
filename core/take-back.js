// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A command of several writes, all of them or none (#9367): one that fails halfway (a full disk, a file that is not
// writable, the server gone) has what it did taken back, the last step first, so that the project is as it was and the
// command can be tried again. Its writes go through the store it is given, `P` (server/projects.js's, or the page's,
// web/js/page-store.js) with each file as it was kept in memory; a file or a folder moved is moved back, never written again, a folder sent
// to the trash is moved back from it (the store's `untrash`), a file the command made goes to the trash, and one
// that is not UTF-8 is put back byte for byte (core/file-bytes.js). A command inside another's is part of it. The moves of
// modules (core/library-moves.js, core/module-moves.js), Rename Module (core/rename-module.js), Implement in…
// (core/implement-in-apply.js), Convert to Schematic (core/hdl-to-sch.js) and the MCP's change of a device
// (server/command-store.js) run so. Isomorphic.
import { bytesBeside } from './file-bytes.js';
import { BENCH_PATH } from './bench-doc.js';

const COMMAND = Symbol('command');   // (on the store of a command: what runs inside it is the command's)
/** What an error says once what was done before it was taken back; or what of it was not (`left`, each with why). */
export const NOTHING = 'Nothing was changed: what was done before the error was taken back.';
const notAll = left => `What was done before the error could not all be taken back: ${left.join(', ')}.`;
/** The error `e` saying so, once: a step of its command, whole itself, may have said it already. */
export const sayTakenBack = (e, left) => { e.message = `${e.message.replace(`\n${NOTHING}`, '')}\n${left.length ? notAll(left) : NOTHING}`; };
/** One operation of a place in several steps, each undone when a later one fails (#9761): `fn(undo)`, which gives
 *  `undo(what, back)` after each step it did. The error says that nothing was changed, or what could not be taken back; one
 *  of an operation inside it is said once, with what that one left. */
export async function takenBack(fn) {
  const steps = [];
  try { return await fn((what, back) => { steps.push({ what, back }); }); } catch (e) {
    if (!steps.length) throw e;
    const inner = e.notBack ?? [], left = [...inner];
    if (inner.length) e.message = e.message.replace(`\n${notAll(inner)}`, '');
    for (const { what, back } of steps.reverse()) { try { await back(); } catch (x) { left.push(`${what} (${x.message})`); } }
    sayTakenBack(e, left);
    if (left.length) e.notBack = left;
    throw e;
  }
}
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x));
const settingsOf = async (P, name) => { const { fileTree, ...pj } = await P.readProject(name); return structuredClone(pj); };
const under = (tree, p) => tree.filter(f => f === p || f.startsWith(`${p}/`));   // (the file p, or the folder's files)
const same = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null && a.length === b.length && a.every((x, i) => x === b[i]));

/** `fn(store)` run on the project `name` of the store `P`: its result; when it throws after a write, its error once what it
 *  did is taken back, its message saying so (or which files could not be, to be put right by hand). */
export async function allOrNothing(P, name, fn) {
  if (P[COMMAND]) return fn(P);
  // { path, was (its text or its bytes, null: no file) } | { from, to, taken (`to` was there before) } | { path, trashed }
  const steps = [];
  let settings = null, bench = null;
  // (a file that is there and cannot be read: an error before anything is written over it)
  const now = async path => {
    if (!(await P.fileTree(name)).includes(path)) return null;
    const text = await P.readFile(name, path);
    return bytesBeside(text, await P.readFileBytes?.(name, path).catch(() => null)) ?? text;
  };
  const begin = async () => { if (!settings) { bench = await now(BENCH_PATH); settings = await settingsOf(P, name); } };
  const keep = async path => { await begin(); steps.push({ path, was: await now(path) }); };
  const store = {
    ...P, [COMMAND]: true,
    commitChange: undefined,   // (one written at once, core/whole-change.js, would not be among its steps)
    /** the file `path` put back too: one that is about to be written otherwise than through this store */
    keep,
    writeFile: async (n, path, ...rest) => { await keep(path); return P.writeFile(n, path, ...rest); },
    deleteFile: async (n, path, opts) => {
      if (opts?.trash && P.untrash) {
        await begin();
        const step = { path, trashed: null };
        steps.push(step);
        const r = await P.deleteFile(n, path, opts);
        step.trashed = r?.trashed ?? null;
        return r;
      }
      for (const f of under(await P.fileTree(name), path)) await keep(f);
      return P.deleteFile(n, path, opts);
    },
    renameFile: async (n, from, to, ...rest) => {
      await begin();
      steps.push({ from, to, taken: under(await P.fileTree(name), to).length > 0 });
      return P.renameFile(n, from, to, ...rest);
    },
    updateProject: async (n, change) => { await begin(); return P.updateProject(n, change); },
  };
  try { return await fn(store); } catch (e) {
    if (!settings) throw e;   // (refused before it wrote)
    const left = [];
    const undo = async (what, step) => { try { return await step(); } catch (x) { left.push(`${what} (${x.message})`); return true; } };
    let did = false;
    for (const s of steps.reverse()) {
      if (s.from) did = await undo(`${s.to} → ${s.from}`, async () => {
        const tree = await P.fileTree(name);
        if (s.taken || !under(tree, s.to).length) return false;   // (the move that failed)
        if (under(tree, s.from).length) throw new Error(`${s.from} is there again`);
        await P.renameFile(name, s.to, s.from, { checkName: false });
        return true;
      }) || did;
      else if ('trashed' in s) did = await undo(s.path, async () => {
        if (!s.trashed) return false;
        await P.untrash(name, s.trashed, s.path);
        return true;
      }) || did;
      else did = await undo(s.path, async () => {
        if (same(await now(s.path), s.was)) return false;
        await (s.was === null ? P.deleteFile(name, s.path, { trash: true }) : P.writeFile(name, s.path, s.was));
        return true;
      }) || did;
    }
    // (its settings last: the files put back have changed its list of files)
    did = await undo('silinx.json', async () => {
      if (canon(await settingsOf(P, name)) === canon(settings)) return false;
      await P.updateProject(name, () => structuredClone(settings));
      return true;
    }) || did;
    // (a single device's settings are its part's, on the bench: its text as it was, not written again another way)
    if (bench !== null) {
      did = await undo(BENCH_PATH, async () => {
        if (same(await now(BENCH_PATH), bench)) return false;
        await P.writeFile(name, BENCH_PATH, bench);
        return true;
      }) || did;
    }
    if (left.length || did) sayTakenBack(e, left);
    if (left.length) e.notBack = left;   // (its note stays, #11544)
    throw e;
  }
}
