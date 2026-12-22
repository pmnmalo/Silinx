// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project history's commands run whole (#9369: Change Device), web/js/history.js `run`'s `whole`: one that fails is
// undone at once by its own step's Undo, its error saying so (as core/take-back.js's, whose steps go through one store); it
// leaves no step, but when it could not be undone. Mounted by createHistory, its state read and set through what it gives.
import { NOTHING, notAll } from '../../core/take-back.js';

export function wholeCommands({ cur, setCur, applying, finish, undoFiles, settingsOf, undoStack, redoStack, changed }) {
  // a whole command that failed: its step undone, never one to redo, its error (`e.failed`) saying so; one that cannot be
  // undone stays, for Undo to try again
  async function takeBack(e) {
    const redo = [...redoStack], had = undoStack.at(-1);
    let left = null;
    applying(1);
    try {
      await finish(e, { shown: false });
      const step = undoStack.at(-1);
      if (step === had) return;   // (it changed nothing)
      if (await undoFiles(step)) { undoStack.pop(); redoStack.push(...redo); } else left = 'changed meanwhile';
    } catch (x) { left = x.message; } finally { applying(-1); changed(); }
    if (typeof e.failed?.message === 'string') e.failed.message += `\n${left ? notAll([left]) : NOTHING}`;
  }
  // a whole command inside another's (a menu's item, recorded itself): recorded apart, then joined to it; undone alone when
  // it fails
  async function part(fn) {
    const outer = cur(), inner = { ...outer, files: new Map(), moves: [], dirs: { before: [], after: [] }, tree: new Set(outer.tree) };
    setCur(inner);
    try {
      inner.pj = await settingsOf(outer.project);
      const r = await fn();
      for (const [p, was] of inner.files) if (!outer.files.has(p)) outer.files.set(p, was);
      outer.moves.push(...inner.moves);
      for (const side of ['before', 'after']) outer.dirs[side].push(...inner.dirs[side]);
      outer.tree = inner.tree;
      return r;
    } catch (e) {
      setCur(outer);
      inner.failed = e;
      await takeBack(inner);
      throw e;
    } finally { setCur(outer); }
  }
  return { part, takeBack };
}
