// Silinx - Petri net editor (documents <name>.pn.json; SVG, no framework).
//
//   import { mountPetriEditor } from './petri-editor.js';
//   const ed = mountPetriEditor(container, { model, onChange(model), linkInfo() -> { file } | null, onOpenFile(path),
//     onProblems(diags), onCheck(diags), onMessage(text, isError), readOnly, banner });
//   ed.getModel(); ed.setModel(m); ed.setLink(file); ed.undo(); ed.redo(); ed.canUndo(); ed.canRedo(); ed.fit(); ed.refreshLink(); ed.print();
//   ed.select({ kind, id }); ed.destroy();
//   edited live (#3183, web/js/collab-drawing.js): ed.setShared({ push(model), undo(), redo(), canUndo(), canRedo() } | null)
//   (each change pushed, Undo / Redo the shared history's), ed.applyModel(m, { renamed, mine }) (in place), ed.busy()
//
// Places are circles holding their tokens (dots, or a number), transitions bars; an arc goes from a
// place to a transition (it takes tokens: its weight) or from a transition to a place (it puts them);
// an inhibitor arc (a small circle at its head) lets the transition fire only while the place holds
// fewer tokens than its weight. Tools: select / move, place, transition, arc, inhibitor arc. The side
// panel edits the selection and the net (its inputs, outputs, clock, reset); the bottom panel
// simulates it: click an enabled transition to fire it (the token game), or a clock step (every
// enabled transition whose guard is true fires, as the generated hardware does), run, reset; and analyses it.
// The HDL generated from the net is its linked file. Model, simulation, HDL and PNML: core/petri.js.
// No hint and no status line (docs/UI-GUIDELINES.md, #2735): the net's counts at the toolbar's right, the zoom beside
// its tools; its problems (`onProblems`, after every change; `onCheck`, its Check's: the token game's too, #2803) and its messages (`onMessage`: an arc that cannot be,
// a PNML not read, a transition not enabled) go to the console (drawings.js, editor-problems.js; #2718).

import { h, linkModel, linkSnapshot } from './ui.js';
import { mountSideFold } from './side-fold.js';
import { sv } from './dom.js';
import { normalizePetri, newPetri, fire } from '/core/petri.js';
import { graphItemsInBox, moveGraphItems, deleteGraphItems } from '/core/graph-group.js';
import { mountDrawingSelect } from './drawing-select.js';
import { copyDrawing, pasteDrawing, drawingClipEmpty } from '/core/drawclip.js';
import { writeClip, readClip, hasClip } from './clipboard.js';
import { mountPetriSim } from './petri-sim.js';
import { mountPetriSide } from './petri-side.js';
import { mountPetriDraw } from './petri-draw.js';
import { clone } from '/core/util.js';
import { printDiagram, svgSnapshot } from './print.js';
import { mountPetriToolbar } from './petri-toolbar.js';
import { pressTool } from './editor-tools.js';
import { petriReadOnlyChrome, lockPetriSide } from './petri-readonly.js';
import { foldPanel, mountTryDock, tryPanel, trySides } from './try-panel.js';
import { onLayoutToggled } from './layout-fit.js';
import { mountPetriPointer } from './petri-pointer.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const GRID = 20;
let instances = 0;
/** A coordinate snapped to the half grid (petri-pointer.js's moves too). */
export const snap = v => Math.round(v / (GRID / 2)) * (GRID / 2);
export { sv };   // (web/js/dom.js's)

export function mountPetriEditor(container, opts = {}) {
  const uid = `pn${++instances}`;
  let M = normalizePetri(opts.model || newPetri('petri_net'));
  let sel = null;                       // { kind: 'place' | 'transition' | 'arc', id }
  let tool = 'select';                  // select | place | transition | arc | inhibitor
  let arcFrom = null;                   // the first end of an arc being drawn
  let view = { tx: 40, ty: 40, k: 1 };
  let drag = null;
  let fitted = false;                   // the view fitted once, or set by the user
  let destroyed = false;
  const readOnly = !!opts.readOnly;     // (a net to read, a shared project followed, #3181: petri-readonly.js)
  let panel = null;                     // 'sim' | 'analysis' | null
  let sim = null;                       // { marking, fired: [], inputs: {}, log: [], timer }
  const hist = [JSON.stringify(M)];
  let hi = 0, shared = null;

  container.replaceChildren();
  const root = h('div', { class: 'asm-editor petri-editor', tabindex: '0' });
  container.append(root);
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  const sep = () => h('span', { class: 'asm-sep' });

  // ---------------------------------------------------------------- toolbar (petri-toolbar.js)
  const { tools, delBtn, tabBtns, linkHost, zoomLbl, info, toolbar } = mountPetriToolbar({
    opts, root, btn, sep, M: () => M, setM: (m) => { M = m; }, setSel: (v) => pick.set(v), setTool, deleteSelection,
    check: (...a) => check(...a), togglePanel: (...a) => togglePanel(...a), zoomBtn: (...a) => zoomBtn(...a), fit, commit, status: (...a) => status(...a)
  });

  // ---------------------------------------------------------------- canvas, panels
  const defs = sv('defs', {},
    sv('marker', { id: `${uid}-arr`, viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '8', markerHeight: '8', orient: 'auto-start-reverse' }, sv('path', { d: 'M0,0 L10,5 L0,10 z', class: 'pn-arrowhead' })));
  const world = sv('g', { class: 'pn-world' });
  // (a selection of several items, #7707: the drawing editors' web/js/drawing-select.js, core/graph-group.js's edits)
  const pick = mountDrawingSelect({ sel: () => sel, setSel: (v) => { sel = v; }, world, min: 4,
    inBox: (b) => graphItemsInBox('petri', M, b), moveBy: (base, ids, by) => moveGraphItems('petri', base, ids, by) });
  const svg = sv('svg', { class: 'asm-canvas pn-canvas' }, defs, world);
  const canvasWrap = h('div', { class: 'asm-canvas-wrap' }, svg);
  // (Try it's panel, shared with the Analysis: web/js/try-panel.js, #8138)
  const { panel: bottom, bar: panelBar, title: panelTitle, tools: panelTools, body: panelBody, closeBtn } = tryPanel({ btn, close: () => togglePanel(null), cls: 'pn-panel' });
  panelTools.classList.add('pn-panel-tools'); panelBody.classList.add('pn-panel-body');
  const mainCol = h('div', { class: 'asm-main' }, canvasWrap, bottom);
  // (resized and moved, below or on the left, the net zoomed to fit when it moves: dock-panel.js, #3797, #3802)
  const dock = mountTryDock({ main: mainCol, panel: bottom, bar: panelBar, btn, kind: 'petri', changed: () => { if (!destroyed) applyView(); }, fit: () => { if (!destroyed) fit(); } });
  const selSection = h('section', { class: 'asm-section pn-selection' });
  const netBody = h('div', { class: 'pn-net-body' });
  // (the net's fields: a section always open, as the selection's; the panel folds as a whole, #2735)
  const netSection = h('section', { class: 'asm-section pn-net' }, h('h3', {}, 'Net'), netBody);
  const side = h('aside', { class: 'asm-side' }, h('div', { class: 'asm-cap' }, 'Properties'), selSection, netSection);
  const fold = mountSideFold({ root, side, key: 'silinx.petri.props.folded' });
  // (collapsed while it is tried out; of use then, the net edited while it plays (its marking reset): expanded again by a click, #8138)
  const sides = trySides(() => [foldPanel(side, { root, cls: 'props-folded', setFolded: fold.setFolded }, true)], { root });
  root.append(toolbar, h('div', { class: 'asm-body' }, mainCol, side), info.el);
  if (readOnly) petriReadOnlyChrome({ root, toolbar, banner: opts.banner });
  const status = (msg, err = false) => { if (msg) opts.onMessage?.(msg, err); };   // (in the console)

  // ---------------------------------------------------------------- model edits, history
  const placeOf = id => M.places.find(p => p.id === id);
  const transOf = id => M.transitions.find(t => t.id === id);
  const nodeOf = id => placeOf(id) || transOf(id);
  const newId = pfx => { const used = new Set([...M.places, ...M.transitions, ...M.arcs].map(x => x.id)); let i = 1; while (used.has(`${pfx}${i}`)) i++; return `${pfx}${i}`; };
  const newName = (pfx, list) => { const used = new Set(list.map(x => x.name.toLowerCase())); let i = 1; while (used.has(`${pfx}${i}`)) i++; return `${pfx}${i}`; };
  function commit() {
    if (readOnly) { M = normalizePetri(JSON.parse(hist[hi])); render(); return; }   // (read only: nothing changes)
    M = normalizePetri(M);
    const s = JSON.stringify(M);
    if (s !== hist[hi] && shared) { hist.length = 0; hist.push(s); hi = 0; opts.onChange?.(clone(M)); shared.push(clone(M)); }   // (its merge may change M)
    else if (s !== hist[hi]) { hist.length = hi + 1; hist.push(s); if (hist.length > 200) hist.shift(); hi = hist.length - 1; opts.onChange?.(clone(M)); }
    if (sim) resetSim(false);
    render();
  }
  const exists = id => !!nodeOf(id) || M.arcs.some(a => a.id === id);
  const restore = i => { hi = i; M = normalizePetri(JSON.parse(hist[hi])); pick.keep(exists); opts.onChange?.(clone(M)); if (sim) resetSim(false); render(); };
  const undo = () => { if (shared) shared.undo(); else if (hi > 0) restore(hi - 1); };
  const redo = () => { if (shared) shared.redo(); else if (hi < hist.length - 1) restore(hi + 1); };

  function setTool(t) { tool = t; arcFrom = null; pressTool(tools, t, svg, 'pn-adding'); render(); }
  function addNode(kind, at) {
    const p = { x: snap(at.x), y: snap(at.y) };
    if (kind === 'place') { const id = newId('p'); M.places.push({ id, name: newName('p', M.places), ...p, tokens: 0, capacity: 1, outputs: {} }); pick.set({ kind, id }); }
    else { const id = newId('t'); M.transitions.push({ id, name: newName('t', M.transitions), ...p, guard: '', outputs: {} }); pick.set({ kind, id }); }
    commit();
  }
  function addArc(from, to, inhibitor) {
    const fp = placeOf(from), tt = transOf(to), ft = transOf(from), tp = placeOf(to);
    if (!((fp && tt) || (ft && tp && !inhibitor))) { status(inhibitor ? 'An inhibitor arc goes from a place to a transition' : 'An arc joins a place and a transition', true); return; }
    if (M.arcs.some(a => a.from === from && a.to === to)) { status('These two are joined already: change the weight of that arc', true); return; }
    const id = newId('a');
    M.arcs.push({ id, from, to, weight: 1, ...(inhibitor ? { inhibitor: true } : {}) });
    pick.set({ kind: 'arc', id });
    status('');
    commit();
  }
  function deleteSelection() {
    if (!sel) return;
    // (several, #7707: with their arcs, one Undo)
    if (pick.many()) { M = deleteGraphItems('petri', M, pick.ids()).model; pick.set(null); commit(); return; }
    if (sel.kind === 'arc') M.arcs = M.arcs.filter(a => a.id !== sel.id);
    else {
      M.places = M.places.filter(p => p.id !== sel.id);
      M.transitions = M.transitions.filter(t => t.id !== sel.id);
      M.arcs = M.arcs.filter(a => a.from !== sel.id && a.to !== sel.id);
    }
    pick.set(null);
    commit();
  }

  // Cut / Copy / Paste (#677, core/drawclip.js): the place or transition selected, pasted offset and selected,
  // its name made new when it is used
  let pasteN = 0, pasteText = null;
  // (the places and transitions selected, #7707: the arcs between them with them)
  const copyIds = () => pick.items().filter(x => x.kind !== 'arc').map(x => x.id);
  function copySel(cut = false) {
    if (!copyIds().length) return;
    const clip = copyDrawing('petri', M, copyIds());
    writeClip('petri', clip);
    pasteText = JSON.stringify(clip); pasteN = 0;   // (pasted here: next to the original)
    if (cut) deleteSelection();
  }
  async function paste(clip) {
    clip ??= await readClip('petri');
    if (drawingClipEmpty('petri', clip) || destroyed) return;
    const t = JSON.stringify(clip);
    if (t !== pasteText) { pasteText = t; pasteN = clip.from === M.name ? 0 : -1; }
    const d = 2 * GRID * ++pasteN;
    const { ids } = pasteDrawing('petri', M, clip, { dx: d, dy: d });
    M = normalizePetri(M);
    const its = ids.filter(id => nodeOf(id)).map(id => ({ kind: placeOf(id) ? 'place' : 'transition', id }));   // (every one pasted selected, #7707)
    pick.set(its[0] ?? null, its.slice(1));
    commit();
    root.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- drawing (petri-draw.js)
  const { applyView, render, toWorld } = mountPetriDraw({
    M: () => M, arcFrom: () => arcFrom, delBtn, destroyed: () => destroyed, drag: () => drag,
    envOf: (...a) => envOf(...a), nodeOf, placeOf,
    refreshLink: (...a) => refreshLink(...a), renderPanel: (...a) => renderPanel(...a),
    renderSide: (...a) => { renderSide(...a); lockPetriSide(readOnly, side); }, sel: () => sel, picked: (t) => pick.has(t), sim: () => sim, info, svg, uid,
    view: () => view, world, zoomLbl
  });

  // ---------------------------------------------------------------- side panel (petri-side.js)
  const { check, refreshLink, renderSide } = mountPetriSide({
    opts, M: () => M, btn, commit, linkHost, netBody, nodeOf, placeOf, render, sel: () => sel,
    selSection, status, transOf, setSel: (v) => pick.set(v), count: () => pick.items().length
  });

  // ---------------------------------------------------------------- simulation and analysis panel (petri-sim.js)
  const { analysis, envOf, fireOne, renderPanel, resetSim, togglePanel, tryState, setTryState } = mountPetriSim({
    M: () => M, bottom, btn, destroyed: () => destroyed, panel: () => panel, panelBody, panelTitle, panelTools, render,
    sim: () => sim, status, tabBtns, transOf, setSim: (v) => { sim = v; }, setPanel: (v) => { panel = v; }, sides, dock, closeBtn
  });

  // ---------------------------------------------------------------- mouse and keys (petri-pointer.js)
  const { zoomBtn } = mountPetriPointer({
    M: () => M, setM: (m) => { M = m; }, sel: () => sel, setSel: (v) => { pick.set(v); }, pick, tool: () => tool, arcFrom: () => arcFrom, setArcFrom: (v) => { arcFrom = v; },
    drag: () => drag, setDrag: (v) => { drag = v; }, view: () => view, setFitted: (v) => { fitted = v; }, sim: () => sim, readOnly, root, svg,
    addNode, addArc, nodeOf, render, applyView, toWorld, commit, undo, redo, copySel, paste, deleteSelection, setTool, fireOne, fit: () => fit(),
  });

  // the whole net, its selection left out (#1509)
  function print() {
    const saved = pick.items();
    pick.set(null); render();
    let snap;
    try {
      const b = world.getBBox();
      snap = svgSnapshot(svg, world, { l: b.x - 20, t: b.y - 20, r: b.x + b.width + 20, b: b.y + b.height + 20 }, ['defs pattern', '.pn-arc-hit']);
    } finally { pick.set(saved[0] ?? null, saved.slice(1)); render(); }
    printDiagram({ title: `Petri net ${M.name}`, snapshot: snap, filename: `${M.name}_petri` });
  }
  function fit() {
    const r = svg.getBoundingClientRect();
    const nodes = [...M.places, ...M.transitions];
    if (r.width >= 10 && r.height >= 10) fitted = true;
    if (!nodes.length || !r.width) { view = { tx: 40, ty: 40, k: 1 }; applyView(); return; }
    const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
    const x0 = Math.min(...xs) - 60, x1 = Math.max(...xs) + 100, y0 = Math.min(...ys) - 50, y1 = Math.max(...ys) + 60;
    const k = Math.max(0.3, Math.min(1.6, Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
    view = { k, tx: (r.width - (x1 - x0) * k) / 2 - x0 * k, ty: (r.height - (y1 - y0) * k) / 2 - y0 * k };
    applyView();
  }

  // the view fitted to the net once, when the canvas first has a size (it may open hidden, behind
  // another document), never again by itself: from then on (or from the user's first press or zoom)
  // the view is the user's; a fit coming late, after a panel had changed the canvas, moved the drawing
  // under the pointer between the aim and the click (#233)
  const initialFit = () => { if (!fitted && !destroyed) fit(); };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(initialFit) : null;
  ro?.observe(svg);
  const offLayout = onLayoutToggled(svg, () => fit());   // (the documents' room changed: Full View, #3804)
  setTool('select');
  render();
  requestAnimationFrame(initialFit);
  return {
    getModel: () => clone(M), tryState, setTryState,   // (its Try it shared live, #4244)
    // (its selection, as live sharing's view sends it, #4192: core/collab-select.js)
    sharedSelection: () => (sel ? { items: pick.items().map(x => `${x.kind}:${x.id}`) } : null),   // (every item, #7707)
    setModel(m) { M = normalizePetri(m); hist.length = 0; hist.push(JSON.stringify(M)); hi = 0; pick.set(null); if (sim) resetSim(false); render(); },
    undo, redo, canUndo: () => (shared ? shared.canUndo() : hi > 0), canRedo: () => (shared ? shared.canRedo() : hi < hist.length - 1),
    setShared(s) { shared = s; hist.length = 0; hist.push(JSON.stringify(M)); hi = 0; },
    // the merged net in place: the view, the tool and the selection kept (its object's id renamed by the merge)
    applyModel(m, { renamed = null, mine = false } = {}) {
      M = normalizePetri(m); hist.length = 0; hist.push(JSON.stringify(M)); hi = 0;
      pick.keep(exists, renamed);
      if (arcFrom && !nodeOf(arcFrom)) { arcFrom = null; drag = null; }
      if (sim) resetSim(false);
      render(); if (mine) opts.onChange?.(clone(M));
    },
    // (a change under way the merge must wait for: a place or a transition moved, a field of the side panel being typed)
    busy: () => drag?.kind === 'move' || drag?.kind === 'group' || side.contains(document.activeElement),
    // Edit ▸ Cut / Copy / Paste / Delete (#677): a place or a transition (an arc: Delete only)
    copy: () => copySel(), cut: () => copySel(true), paste: () => paste(), deleteSelection: () => deleteSelection(),
    canCopy: () => copyIds().length > 0, canDelete: () => !readOnly && !!sel, canPaste: () => !readOnly && hasClip('petri'),
    // its HDL file linked (generatedFile, #245): nothing else changes, Undo / Redo keep the link
    setLink(file) { linkModel(M, file); hist.forEach((s, i) => { hist[i] = linkSnapshot(s, file, normalizePetri); }); refreshLink(); },
    fit, refreshLink, print,
    showPanel: (p) => { if (panel !== p) togglePanel(p); }, get panel() { return panel; },   // ('sim': a link's view=try, #2869)
    // (a problem's item, from the console)
    select(ref) { if (!nodeOf(ref.id) && !M.arcs.some(a => a.id === ref.id)) return; pick.set({ kind: ref.kind, id: ref.id }); render(); },
    destroy() { destroyed = true; dock.destroy(); ro?.disconnect(); offLayout(); sim?.timer?.stop(); container.replaceChildren(); },
  };
}
