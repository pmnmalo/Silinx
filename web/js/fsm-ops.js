// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The state diagram editor's Delete, Cut, Copy and Paste (out of mountFsmEditor in fsm-editor.js, #405's way, for #7707):
// the state selected (with its transitions) or the transition deleted; Cut / Copy / Paste (#677, core/drawclip.js): the
// state selected with its self-loops, pasted offset and selected, its name made new when it is used.
import { copyDrawing, pasteDrawing, drawingClipEmpty } from '/core/drawclip.js';
import { writeClip, readClip } from './clipboard.js';
import { GRID } from './fsm-editor.js';

/** { deleteSelection(), copySel(cut), paste(clip) } of mountFsmEditor (M(), sel(), destroyed(): its current values;
 *  setSel: its selection's). */
export function mountFsmOps({ M, sel, setSel, locked, commit, renderSide, destroyed, root }) {
  function deleteSelection() {
    const s = sel(), m = M();
    if (!s || locked()) return;
    if (s.type === 'state') {
      m.states = m.states.filter((x) => x.id !== s.id);
      m.transitions = m.transitions.filter((t) => t.from !== s.id && t.to !== s.id);
      if (m.initial === s.id) m.initial = m.states[0]?.id ?? '';
    } else m.transitions = m.transitions.filter((t) => t.id !== s.id);
    setSel(null);
    commit();
    renderSide();
  }

  let pasteN = 0, pasteText = null;
  function copySel(cut = false) {
    if (sel()?.type !== 'state' || (cut && locked())) return;
    const clip = copyDrawing('fsm', M(), [sel().id]);
    writeClip('fsm', clip);
    pasteText = JSON.stringify(clip); pasteN = 0;   // (pasted here: next to the original)
    if (cut) deleteSelection();
  }
  async function paste(clip) {
    clip ??= await readClip('fsm');
    if (drawingClipEmpty('fsm', clip) || destroyed() || locked()) return;
    const t = JSON.stringify(clip);
    if (t !== pasteText) { pasteText = t; pasteN = clip.from === M().name ? 0 : -1; }
    const d = 2 * GRID * ++pasteN;
    const { ids } = pasteDrawing('fsm', M(), clip, { dx: d, dy: d });
    if (ids.length) setSel({ type: 'state', id: ids[0] });
    commit();
    renderSide();
    root.focus({ preventScroll: true });
  }
  return { deleteSelection, copySel, paste };
}
