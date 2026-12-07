// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A signal's name field in a drawing's Properties (#7644): a state diagram's, an ASM chart's, a Petri net's input, output,
// register, clock or reset, renamed everywhere when the field is left or on Enter, not as it is typed: through the
// editor's `rename(from, to)` (the project's command, web/js/signal-rename-ui.js, given by drawings.js), else in the
// drawing alone (core/signal-rename.js: a drawing with no project, the editor's own Undo). Refused: its reason said
// (`say`: the console), the field its old name again.
import { h } from './dom.js';
import { renameSignal } from '/core/signal-rename.js';

/** The name field of the signal `name()` (its name now): { el }. ctx: { rename(from, to) → Promise<boolean> | null, M()
 *  (the model), commit() (an edit of the model's), say(text) (a refusal), done() (after a rename: the panel drawn again),
 *  cls, key }. */
export function signalNameField(name, { rename = null, M, commit, say = () => {}, done = () => {}, cls = 'asm-input mono', key = null, ph = 'name' }) {
  const el = h('input', { type: 'text', class: cls, value: name(), spellcheck: 'false', placeholder: ph });
  if (key) el.dataset.key = key;
  let busy = false;
  const apply = async () => {
    const from = name(), to = el.value.trim();
    if (busy || to === from) { el.value = from; return; }
    busy = true;
    try {
      if (rename) { if (!(await rename(from, to))) el.value = from; else done(); return; }
      const r = renameSignal(M(), from, to);
      if (r.error) { say(r.error); el.value = from; return; }
      commit(); done();
    } finally { busy = false; }
  };
  el.addEventListener('change', apply);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
  return { el };
}
