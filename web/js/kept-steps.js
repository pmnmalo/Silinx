// The bench's own Undo steps kept while its document is closed (#11787): a command that writes the bench closes it and opens it
// again, as its Undo and Redo do, and a user may close it by its tab. The steps of an editor that closes are kept in the page's
// memory by the circuit it showed, and given back when the file opens again on that same circuit: after a command it is another
// one, with no steps; after the command's Undo, the one of before, with the edits made before it.
//
//   steps: { hist, times, hi, texts }: each step's circuit (its text), when the user made it (0: not an edit of the user's), the one
//   shown; the files' own texts, by their step's: an edit undone writes the file as the command before it left it
const MOST = 20, CHARS = 16e6;   // (the last ones closed; their texts' size in all)
let kept = [];                   // { project, path, steps, size }, the last closed last

/** The `steps` of the editor of `path` kept as it closes, when it shows what its file has (`disk`, the file's circuit, as a step's
 *  text): changes left out of it are not. With the steps undone, which Redo makes again (dropUndone). */
export function keepSteps(project, path, { hist, times, hi, texts = null }, disk) {
  if (hist[hi] !== disk) return;
  const steps = { hist: [...hist], times: [...times], hi, texts: new Map([...(texts ?? [])].filter(([s]) => hist.includes(s))) };
  kept = kept.filter((k) => !(k.project === project && k.path === path && k.steps.hist[k.steps.hi] === disk));
  if (hist.length < 2) return;
  kept.push({ project, path, steps, size: [...steps.hist, ...steps.texts.values()].reduce((n, s) => n + s.length, 0) });
  while (kept.length > MOST || kept.reduce((n, k) => n + k.size, 0) > CHARS) kept.shift();
}

/** The steps kept for `path` opened on the circuit `disk` (a step's text), or null. `back`: opened by the project's Undo, which took
 *  back the last edit itself (a device placed, the bench's edit and its command): the steps before that edit. */
export function stepsFor(project, path, disk, { back = false } = {}) {
  const its = kept.filter((k) => k.project === project && k.path === path), k = its.findLast((x) => x.steps.hist[x.steps.hi] === disk);
  if (k) return k.steps;
  const s = back ? its.at(-1)?.steps : null;
  return s && s.hi > 1 && s.hist[s.hi - 1] === disk ? { hist: s.hist.slice(0, s.hi), times: s.times.slice(0, s.hi), hi: s.hi - 1, texts: s.texts } : null;
}

/** An editor's part of it (web/js/circuit-editor.js): its `steps()`, null in a project shared live, whose Undo is the shared one's;
 *  `giveSteps(s)`, when they show the very circuit it has; `stepTimes()`, when the user made the step Undo takes back and the one
 *  Redo makes again (null: none). `state()`: { hist, times, hi, off, shared, now }; `set(s)`. */
export const editorSteps = (state, set) => ({
  steps: () => { const { hist, times, hi, off, shared } = state(); return off || shared ? null : { hist: [...hist], times: [...times], hi }; },
  giveSteps(s) { const { off, shared, now } = state(); if (!off && !shared && s.hist[s.hi] === now) set(s); },
  stepTimes: () => { const { hist, times, hi, shared } = state(); return shared ? null : { undo: hi > 0 ? times[hi] : null, redo: hi < hist.length - 1 ? times[hi + 1] : null }; },
});

/** A command of `project` that ended and wrote the files `paths`: their steps undone before it dropped, as a new edit drops them. Only
 *  then: a command cancelled, or that failed and changed nothing, drops none. */
export function dropUndone(project, paths) {
  for (const k of kept) if (k.project === project && paths.includes(k.path)) k.steps.hist.length = k.steps.times.length = k.steps.hi + 1;
  kept = kept.filter((k) => k.steps.hist.length > 1);
}

/** The steps kept dropped: those of the files `paths` of `project` (changed by another program), or all (the project left). */
export function dropSteps(project = null, paths = null) {
  kept = project === null ? [] : kept.filter((k) => k.project !== project || (paths && !paths.includes(k.path)));
}

if (globalThis.addEventListener) {
  addEventListener('silinx:disk-changes', ({ detail }) => dropSteps(detail.project, detail.changes.map((c) => c.path)));
  addEventListener('silinx:project-left', () => dropSteps());
}
