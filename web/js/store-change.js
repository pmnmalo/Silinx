// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A command's writes as one change in the browser edition (#11544, core/whole-change.js; the local server's:
// server/change-note.js): noted before its first step, the note removed after its last, and one that a stop of the browser
// left halfway settled when its project opens, or before the next one. Used by web/js/project-store.js projectOps, whose
// operations call it under the project's lock. The core module is loaded when there is a change, never at the start-up.
const whole = () => import('../../core/whole-change.js');

/** `ops()`: the project's operations, those that take no lock; `notes`: where a change is noted (web/js/notes-local.js), null:
 *  nowhere; `treeOf(name)`: the project's files. -> { commit(name, change): { tags }, settle(name): the line that says it, or null,
 *  opened(name): [the lines] to say as the project opens }. */
export function changeOps(ops, notes, treeOf) {
  const said = new Map();   // (what a change settled before another says, until its project opens)
  // the operations as a store of core's commands
  const store = {
    readProject: name => ops().project(name, { asIs: true }), fileTree: treeOf,
    readFile: (name, f) => ops().readFile(name, f), readFileBytes: (name, f) => ops().readFileBytes(name, f),
    writeFile: (name, f, t) => ops().writeFile(name, f, t), renameFile: (name, a, b) => ops().renameFile(name, a, b), deleteFile: (name, f, o) => ops().deleteFile(name, f, o),
    updateProject: async (name, fn) => { const { fileTree, ...pj } = await store.readProject(name); return ops().saveProject(name, await fn(pj) ?? pj); },   // eslint-disable-line no-unused-vars
  };
  const settle = async name => {
    const noted = notes?.read(name);
    if (!noted) return null;
    const { readChange, settleWhole } = await whole(), change = readChange(noted);
    const r = change && await settleWhole(store, name, change);
    if (!r?.keep) notes.clear(name);
    return r?.line ?? null;
  };
  return {
    settle,
    commit: async (name, c) => {
      const { applyChange, readChange } = await whole(), change = readChange(c);
      if (!change) throw new Error('change: not a change of the project\'s files');
      const line = await settle(name);
      if (line) said.set(name, line);
      notes?.write(name, change);
      try { const out = await applyChange(store, name, change); notes?.clear(name); return out; } catch (e) {
        if (!e?.notBack?.length) notes?.clear(name);
        throw e;
      }
    },
    opened: async name => {
      const lines = [said.get(name), await settle(name).catch(() => null)].filter(Boolean);
      said.delete(name);
      return lines;
    },
  };
}
