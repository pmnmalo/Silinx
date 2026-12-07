// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Petri net editor's pointer and keys (out of mountPetriEditor in petri-editor.js, its mouse and keys, #405's way, for
// #7707): a press on a place or a transition (select, move it, snapped; Shift, Ctrl or Cmd adding or taking off one; a
// selection of several moved together), with an add tool (a place, a transition; an arc's two ends), in Try it (a
// transition fired), on the background (a box selecting every item all within it, #7707: web/js/drawing-select.js's, the
// editor's `pick`); the schematic's gestures (#4291: the wheel's and the pinch's smooth zoom, the trackpad's pan, Space or
// the middle button), a second finger's (#674); the zoom; the editor's keys.
import { viewGestures } from './view-gestures.js';
import { pasteFromKey } from './clipboard.js';
import { snap } from './petri-editor.js';

/** { zoomBtn(f) } of mountPetriEditor (M(), sel(), tool(), arcFrom(), drag(), view(), sim(): its
 *  current values; setSel, setArcFrom, setDrag, setFitted: theirs). */
export function mountPetriPointer(ctx) {
  const { M, setM, sel, setSel, pick, tool, arcFrom, setArcFrom, drag, setDrag, view, setFitted, sim, readOnly, root, svg,
    addNode, addArc, nodeOf, render, applyView, toWorld, commit, undo, redo, copySel, paste, deleteSelection, setTool, fireOne, fit } = ctx;
  const hit = e => { const g = e.target.closest?.('[data-kind]'); return g ? { kind: g.dataset.kind, id: g.dataset.id } : null; };
  // the schematic's gestures (#4291: the wheel's and the pinch's smooth zoom, the trackpad's pan, Space or the middle
  // button); a second finger (#674): what the first one started undone, the selection as it was
  viewGestures(svg, {
    cancel: () => {
      const d = drag();
      setDrag(null);
      if (!d) return;
      const n = d.kind === 'move' && nodeOf(d.id);
      if (n) Object.assign(n, { x: d.x, y: d.y });
      if (d.kind === 'group') setM(d.base);
      if (d.kind === 'band') pick.cancel();
      if ('sel0' in d) setSel(d.sel0);
      render();
    },
    pan: (dx, dy) => { setFitted(true); view().tx += dx; view().ty += dy; applyView(); },
    zoom: zoomAt, keyEl: root,
  });
  svg.addEventListener('pointerdown', e => {
    root.focus({ preventScroll: true });
    setFitted(true);
    const w = toWorld(e.clientX, e.clientY), t = hit(e), sel0 = sel();
    if (sim() && t?.kind === 'transition' && tool() === 'select') { fireOne(t.id); return; }
    if (tool() === 'place' || tool() === 'transition') { if (!t) addNode(tool(), w); return; }
    if (tool() === 'arc' || tool() === 'inhibitor') {
      if (t && t.kind !== 'arc') {
        if (!arcFrom()) { setArcFrom(t.id); setDrag({ kind: 'arcdraw', ...w }); render(); }
        else { const f = arcFrom(); setArcFrom(null); setDrag(null); if (f !== t.id) addArc(f, t.id, tool() === 'inhibitor'); else render(); }
      } else { setArcFrom(null); setDrag(null); render(); }
      return;
    }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (t && add) { pick.toggle({ kind: t.kind, id: t.id }); render(); return; }   // (one added or taken off, #7707)
    if (t && pick.many() && pick.has(t) && !readOnly) {
      // (a selection of several dragged together by one of its items; released unmoved, that item alone)
      setDrag({ ...pick.groupStart([0, 0], structuredClone(M())), sel0, w0: w, item: { kind: t.kind, id: t.id } });
    } else if (t) {
      pick.set({ kind: t.kind, id: t.id });
      const n = nodeOf(t.id);
      if (n && !readOnly) setDrag({ kind: 'move', sel0, id: n.id, x: n.x, y: n.y, dx: w.x - n.x, dy: w.y - n.y, moved: false });
      render();
    } else {
      // (the background: a box, #7707; the view panned by Space, the middle button, two fingers, the trackpad)
      pick.bandStart(w, add);
      setDrag({ kind: 'band', sel0 });
      render();
    }
    try { svg.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
  });
  svg.addEventListener('pointermove', e => {
    const d = drag();
    if (!d) return;
    const w = toWorld(e.clientX, e.clientY);
    if (d.kind === 'band') pick.bandTo(w);
    else if (d.kind === 'group') { const m = pick.groupTo(d, [snap(w.x - d.w0.x), snap(w.y - d.w0.y)]); if (m) { setM(m); render(); } }
    else if (d.kind === 'move') { const n = nodeOf(d.id); if (n) { n.x = snap(w.x - d.dx); n.y = snap(w.y - d.dy); d.moved = true; render(); } }
    else if (d.kind === 'arcdraw') { d.x = w.x; d.y = w.y; render(); }
  });
  svg.addEventListener('pointerup', () => {
    const d = drag();
    if (d?.kind === 'move' && d.moved) { setDrag(null); commit(); return; }
    if (d?.kind === 'group') { setDrag(null); if (d.moved) commit(); else { pick.set(d.item); render(); } return; }
    if (d?.kind === 'band') { setDrag(null); pick.bandEnd(); render(); return; }
    if (d?.kind !== 'arcdraw') setDrag(null);
  });
  function zoomAt(f, cx, cy) {
    setFitted(true);
    const v = view(), r = svg.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top;
    const k = Math.max(0.25, Math.min(4, v.k * f));
    v.tx = mx - (mx - v.tx) * k / v.k; v.ty = my - (my - v.ty) * k / v.k; v.k = k;
    applyView();
  }
  // (the toolbar's and the keys': about the middle of the canvas)
  function zoomBtn(f) { const r = svg.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); }
  root.addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (readOnly && (mod ? /^[zyxv]$/.test(k) : /^(Delete|Backspace)$/.test(e.key))) return;   // (read only: Copy, the zoom and the view kept)
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); e.stopPropagation(); redo(); }
    else if (mod && k === 'c') { e.preventDefault(); copySel(); }
    else if (mod && k === 'x') { e.preventDefault(); copySel(true); }
    else if (mod && k === 'v') pasteFromKey('petri', paste);
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); }
    else if (e.key === 'Escape') { setTool('select'); }
    else if (!mod && (k === '+' || k === '=')) zoomBtn(1.25);
    else if (!mod && k === '-') zoomBtn(0.8);
    else if (!mod && k === 'f') fit();
  });
  return { zoomBtn };
}
