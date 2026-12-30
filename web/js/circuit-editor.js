// Silinx - the digital circuit editor (#3897, docs/CIRCUITS.md: documents <name>.circ.json; SVG, no framework).
//
//   import { mountCircuitEditor } from './circuit-editor.js';
//   const ed = mountCircuitEditor(container, { model, onChange(model), onProblems(diags), onCheck(diags),
//     onMessage(text, isError), readOnly, banner, importKicad(), browseKicad(), importCatalogue(id), kicadExport, packages });   (the Parts panel's Import KiCad Part…, #4281,
//     Browse KiCad Libraries…, #4285, its KiCad catalogue's parts, #4305; its ⋮ menu's KiCad exports, { ics(m), pkg() }, #4282;
//     hdl(): the project's { modules, runner }, a KiCad part modelled by one of them checked and run live, #4283, #4284;
//     bench(): a multi-device project's bench, { path, system, texts, own, settled }: its communication cables, the Cable tool, #6328; own: the project's System itself, its nodes renamed, #6683; settled(): once its reloads are done, #7673; read(file): a file of the project, its devices' constraints, the signals at its boards and chips, #8070)
//   ed.getModel(); ed.setModel(m); ed.undo(); ed.redo(); ed.canUndo(); ed.canRedo(); ed.fit(); ed.print(); ed.select(ref);
//   ed.simulating(); ed.toggleSim(); ed.destroy();
//   edited live (#4203, web/js/collab-drawing.js): ed.setShared({ push(model), undo(), redo(), canUndo(), canRedo() } | null)
//   (each change pushed, Undo / Redo the shared history's), ed.applyModel(m, { renamed, mine }) (in place), ed.busy()
//
// Breadboards, ICs, switches, buttons, LEDs and the supply on a 0.1 inch grid, wired point to point; a part from the
// Parts panel (on the left, #4062) placed by a click, moved by a drag, turned (R), deleted (Del); a wire drawn point by point,
// ended on a pin or a hole. Try it runs it live (core/circuit-sim.js): a click flips a logic switch, a press holds a
// button; each pin shows its level, the LEDs light. Its edits: core/circuit-edit.js (the MCP server's edit_circuit's);
// its problems after every change (`onProblems`) and on Check (`onCheck`), its messages (`onMessage`) in the console.
import { h } from './ui.js';
import { viewGestures } from './view-gestures.js';
import { sv } from './dom.js';
import { mountSideFold } from './side-fold.js';
import { showSidePanel } from './narrow.js';
import { normalizeCircuit, newCircuit, circuitCounts } from '/core/circuit.js';
import { partPins, partHoles } from '/core/circuit-parts.js';
import { addPart, movePart, deleteItem, cablesGoneText } from '/core/circuit-edit.js';
import { deleteItems } from '/core/circuit-group.js';
import { mountCircuitTurn } from './circuit-turn.js';
import { mountCircuitSelect } from './circuit-select.js';
import { mountCircuitOptions } from './circuit-options.js';
import { mountCircuitClip } from './circuit-clip.js';
import { mountCircuitKeys } from './circuit-keys.js';
import { mountPartMenu } from './circuit-part-menu.js';
import { mountCircuitTry } from './circuit-try.js';
import { wireDragStart, wireDragTo, bendRemoved, wireEndAt } from './circuit-wire-drag.js';
import { checkCircuit } from '/core/circuit-check.js';
import { clone } from '/core/util.js';
import { drawCircuit, draftSvg, circuitBounds, P } from './circuit-draw.js';
import { tryInput, benchKey } from './circuit-try-input.js';
import { addStyledWire } from '/core/circuit-route.js';
import { mountCircuitToolbar, circuitSimBar, readOnlyTools } from './circuit-toolbar.js';
import { mountCircuitSide } from './circuit-side.js';
import { mountCircuitParts } from './circuit-parts-panel.js';
import { mountCircuitCables } from './circuit-cables-ui.js';
import { circuitViewTools, CABLES_THERE } from './circuit-view-tools.js';
import { mountCircuitSignals } from './circuit-signals.js';
import { printDiagram, svgSnapshot } from './print.js';
import { runPrintView } from './circuit-print-run.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { editorSteps } from './kept-steps.js';
import { onLayoutToggled } from './layout-fit.js';
import { onSymbolStandard } from './symbol-standard.js';
import { onLanguageChange } from './i18n.js';
import { onBoardArt } from './circuit-draw-board.js';
import { deviceLanguages, placedLanguage } from './device-languages.js';

// (the language a device placed takes, #7192: the defaults read once the editor is loaded, for placedLanguage)
deviceLanguages().catch(() => {});

// (the steps of Undo / Redo, their texts, each changed by `f`, a change of a model: the pins moved out of the bench's file by the
// page itself, #10155, the edits not saved kept; the drawing's HDL file linked, #245: nothing else changes, Undo / Redo keep it)
const stepsChanged = (hist, f) => hist.forEach((x, i) => { hist[i] = JSON.stringify(normalizeCircuit(f(JSON.parse(x)))); });

export function mountCircuitEditor(container, opts = {}) {
  let M = normalizeCircuit(opts.model || newCircuit('circuit'));
  let sel = null;                       // { kind: 'part' | 'wire' | 'cable', id }: the selection's first item (#7518: pick, the others)
  let tool = 'select';                  // select | wire | cable | place:<type>
  let view = { tx: 60, ty: 120, k: 1 };
  let drag = null, draft = null, ghost = null, fitted = false, destroyed = false, cables = null, byHand = false, refit = 'not yet';   // (cables: circuit-cables-ui.js's; byHand: the view panned or zoomed by hand; refit: initialFit's)
  let comp = null;   // (the component view, #6590: { mod (circuit-components.js), box }, null: the parts and wires)
  const readOnly = !!opts.readOnly;
  const hist = [JSON.stringify(M)];
  let hi = 0, shared = null, times = [0];   // (times: when the user made each step, opts.onChange's answer, #11787)

  container.replaceChildren();
  const root = h('div', { class: 'asm-editor circuit-editor', tabindex: '0' });
  container.append(root);
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  const sep = () => h('span', { class: 'asm-sep' });
  const status = (msg, err = false) => { if (msg) opts.onMessage?.(msg, err); };

  // the toolbar's options (Keep connections, Show inside) and its ⋮ menu (Wires, Wire crossings): circuit-options.js
  const { keepBox, insideBox, more, keep, inside, hops, sync, style: wireStyle, setStyle: setWireStyle, setOwn: ownWireStyle } = mountCircuitOptions({ M: () => M, readOnly, applyEdit: (...a) => applyEdit(...a), render: () => render(), kicadExport: opts.kicadExport || null });
  const { tools, delBtn, rotBtn, mirBtns, tplBtn, simBtn, compBtn, zoomLbl, info, toolbar } = mountCircuitToolbar({ keepBox, insideBox, more,
    root, btn, sep, setTool, deleteSelection, rotateSelection: (...a) => turn.rotate(...a), mirrorSelection: (...a) => turn.mirror(...a), check: () => opts.onCheck?.(checkCircuit(M, undefined, { ...opts.hdl?.(), path: opts.bench?.()?.path ?? null, signals: signals.shown(), device: signals.device(), clocks: signals.clocks() })),
    toggleSim, toggleComponents: () => toggleComponents(), zoomBtn, fit: () => fit(), templates: () => !readOnly && import('./circuit-templates-ui.js').then((t) => t.insertTemplateDialog({ M: () => M, applyEdit: (...a) => applyEdit(...a), refusal: (type) => opts.partRefusal?.(type, M) ?? null })),
  });
  // the Try it bar (#4067, as the schematic's): above the canvas while trying it, its Reset (from time 0) and Stop (Esc);
  // its time in the status line
  const simBar = circuitSimBar({ btn, reset: () => { if (tryIt.sim()) startSim(); }, ngspice: () => tryIt.ngspice(), stop: () => stopSim(), input: (...a) => tryIt.setInput(...a) });
  const world = sv('g', { class: 'circ-world' });
  const svg = sv('svg', { class: 'asm-canvas circ-canvas' }, world);
  // (a selection of several items, #7518: circuit-select.js)
  const pick = mountCircuitSelect({ sel: () => sel, setSel: (s) => { sel = s; }, world, M: () => M });
  const canvasWrap = h('div', { class: 'asm-canvas-wrap' }, svg);
  const selSection = h('section', { class: 'asm-section circ-selection' });
  const circBody = h('div', {});
  // the parts on the left (#4062: circuit-parts-panel.js), the selection's and the circuit's properties on the right
  // (Import KiCad Part…, #4281: not in a read-only editor)
  const kicad = (f) => (readOnly || !f ? null : async (...a) => { const r = await f(...a); if (r) { problems(); render(); } return r; });
  // (part packages, #6394: their actions, the project's parts read again after each)
  const packages = readOnly || !opts.packages ? null : { run: async (name, ...a) => { const r = await opts.packages.run(name, ...a); if (r && name !== 'libraryParts') { problems(); render(); } return r; } };
  const parts = mountCircuitParts({ root, tool: () => tool, setTool, importKicad: kicad(opts.importKicad), browseKicad: kicad(opts.browseKicad), importCatalogue: kicad(opts.importCatalogue), packages,
    nodeAllowed: (kind) => !opts.bench?.()?.nodeRefusal?.(kind), partAllowed: (type) => !opts.partRefusal?.(type, M), folded: opts.foldedParts });   // (its mode's, #6590; #6906)
  const side = h('aside', { class: 'asm-side' }, h('div', { class: 'asm-cap' }, 'Properties'), selSection,
    h('section', { class: 'asm-section circ-circuit' }, h('h3', {}, 'Circuit'), circBody));
  const fold = mountSideFold({ root, side, key: 'silinx.circuit.props.folded' });
  root.append(toolbar, h('div', { class: 'asm-body' }, parts.side, simBar.host(canvasWrap, { root, parts, side, fold }), side), info.el);
  if (readOnly) readOnlyTools({ root, tools, rotBtn, tplBtn, keepBox, parts, toolbar, banner: opts.banner });

  // (a multi-device project's bench: its cables drawn, the Cable tool, #6328: circuit-cables-ui.js)
  cables = mountCircuitCables({ M: () => M, bench: opts.bench, applyEdit: (...a) => applyEdit(...a), setTool: (...a) => setTool(...a), status }); const signals = mountCircuitSignals({ bench: opts.bench, M: () => M, render: () => render(), said: () => problems() });   // (the signals at its boards and chips, #8070)
  // (the Cable tool and the component view, #6590 (a multi-device project's bench's, its default there; its module loaded
  // on first use): shown while the bench is a System's, known at each drawing, #7632)
  const vt = circuitViewTools({ tools, compBtn, cables: () => cables, readOnly, comp: () => comp, M: () => M });   // (cables edited in the component view alone, wires in the parts view alone, #8552)
  async function toggleComponents(on = !comp, keep = false) {   // (keep, its default view's: the tool chosen while it loads, #6676)
    if (tryIt.sim()) stopSim();
    comp = on ? comp ?? { mod: await import('./circuit-components.js'), box: null } : null; if (!keep || !vt.fits(tool)) setTool('select'); render(); fit();   // (drawn as it is now, its default view's too, #7632)
  }
  const { renderSide } = mountCircuitSide({ M: () => M, setM: (m) => { M = m; }, sel: () => sel, count: () => pick.items().length, commit, status, selSection, circBody, readOnly, trying: () => trying(), cableLabel: (id) => cables?.cables()?.find((c) => c.cable === id)?.label ?? null, cableWiring: (id) => cables?.cables()?.find((c) => c.cable === id)?.wiring ?? null, benchPath: () => opts.bench?.()?.path, hdl: () => opts.hdl?.() ?? {}, benchOwn: () => !!opts.bench?.()?.own, deviceRename: () => opts.bench?.()?.deviceRename ?? null, pinsOf: (id) => signals.pins(id), keep: () => keep() });

  // ---------------------------------------------------------------- edits, history
  function commit() {
    if (readOnly) { M = normalizeCircuit(JSON.parse(hist[hi])); render(); return; }
    M = normalizeCircuit(M);
    const s = JSON.stringify(M);
    if (s !== hist[hi] && shared) { hist.length = 0; hist.push(s); times = [0]; hi = 0; opts.onChange?.(clone(M)); problems(); shared.push(clone(M)); }   // (its merge may change M)
    else if (s !== hist[hi]) { hist.length = times.length = hi + 1; hist.push(s); times.push(0); if (hist.length > 200) { hist.shift(); times.shift(); } hi = hist.length - 1; times[hi] = opts.onChange?.(clone(M), true) || 0; problems(); }
    if (tryIt.sim()) startSim();
    render();
  }
  const problems = () => opts.onProblems?.(checkCircuit(M, undefined, { ...opts.hdl?.(), path: opts.bench?.()?.path ?? null, signals: signals.shown(), device: signals.device(), clocks: signals.clocks() }));   // (its path's, #6809)
  const restore = (i) => { hi = i; M = normalizeCircuit(JSON.parse(hist[hi])); pick.keep((id) => !!itemOf(id)); opts.onChange?.(clone(M)); problems(); if (tryIt.sim()) startSim(); render(); };
  const undo = () => { if (trying()) return; if (shared) shared.undo(); else if (hi > 0) restore(hi - 1); };
  const redo = () => { if (trying()) return; if (shared) shared.redo(); else if (hi < hist.length - 1) restore(hi + 1); };
  const itemOf = (id) => M.parts.find((p) => p.id === id) || M.wires.find((w) => w.id === id) || M.cables?.find((c) => c.id === id);
  // (while trying it, #5365: the circuit is not edited, as the schematic's Try it; its inputs are clicked)
  const trying = () => !!tryIt.sim();
  const applyEdit = (r, select) => { if (trying()) return false; if (r.error) { status(r.error, true); return false; } M = r.model; if (select) pick.set(select); commit(); return true; };

  function setTool(t) {
    const why = t.startsWith('place:') && opts.chipRefusal?.(t.slice(6)); if (why) { status(why, true); t = 'select'; } /* (#11308) */ tool = t = vt.fits(t) ? t : 'select'; draft = null; ghost = null; cables?.reset();   // (the other view's tool: none, #8552; the placing preview, the wire's draft, the cable's first end gone, #9081)
    for (const [k, b] of Object.entries(tools)) b.classList.toggle('active', k === t);
    svg.classList.toggle('circ-adding', t !== 'select');
    render();
  }
  // (several items, #7518: deleted together, one Undo)
  // (a bench's device: its sources asked about, the project's command, #7570: opts.deleteDevices; a cable kept in the parts view, #8552)
  async function deleteSelection() { if (!sel || readOnly || trying()) return; const ids = deletable(); if (!ids.length) { status(CABLES_THERE, true); return; } if (await opts.deleteDevices?.(ids)) { pick.set(null); render(); return; } pick.set(null); const was = M, done = applyEdit(ids.length > 1 ? deleteItems(M, ids) : deleteItem(M, ids[0])), gone = done && cablesGoneText(was, M, ids); if (gone) status(gone); }
  const deletable = () => vt.deletable(pick.ids());
  // (turned and mirrored, #4065, #7518, #8554: web/js/circuit-turn.js)
  const turn = mountCircuitTurn({ M: () => M, sel: () => sel, pick, readOnly, trying: () => trying(), keep, applyEdit });
  const copyable = () => !trying() && (pick.many() ? pick.items().some((x) => x.kind !== 'cable') : sel?.kind === 'part');
  const clip = mountCircuitClip({ M: () => M, sel: () => sel, items: () => pick.items(), select: (...a) => pick.set(...a), readOnly, applyEdit, status, refusal: (type) => opts.partRefusal?.(type, M) ?? opts.chipRefusal?.(type) ?? null, project: () => opts.bench?.().project?.name ?? null, pasteDevices: opts.pasteDevices });

  // ---------------------------------------------------------------- the live simulation (web/js/circuit-try.js)
  const tryIt = mountCircuitTry({ M: () => M, opts, root, status, render: (...a) => render(...a), destroyed: () => destroyed });
  // (its functions as the mount had them: hoisted, used before this line, the toolbar's Try it among them)
  function startSim() { tryIt.startSim(); }
  function stopSim() { tryIt.stopSim(); }
  function setInput(...a) { tryIt.setInput(...a); }
  function tryState() { return tryIt.tryState(); }
  function setTryState(...a) { return tryIt.setTryState(...a); }
  function toggleSim() { if (opts.bench?.()?.path === BENCH_PATH && refit === 'not yet' && !tryIt.sim()) refit = 'armed'; tryIt.toggleSim(); }   // (the bench's, #8459)

  // ---------------------------------------------------------------- drawing
  const toWorld = (cx, cy) => { const r = svg.getBoundingClientRect(); return { x: (cx - r.left - view.tx) / view.k, y: (cy - r.top - view.ty) / view.k }; };
  const toGrid = (w) => [Math.round(w.x / P), Math.round(w.y / P)];
  const applyView = () => { world.setAttribute('transform', `translate(${view.tx},${view.ty}) scale(${view.k})`); zoomLbl.textContent = `${Math.round(view.k * 100)}%`; };
  function render({ project = false } = {}) {   // (project: its files changed, which its Properties read by themselves)
    if (destroyed) return;
    const sim = tryIt.sim();
    applyView(); signals.refresh();
    const cv = comp && !sim ? comp.mod.drawComponents(comp.mod.componentsOf(M, { path: opts.bench?.()?.path, labels: Object.fromEntries((cables?.cables() ?? []).map((c) => [c.cable, c.label])) }), { sel }) : null;
    if (cv) { comp.box = cv.box; world.replaceChildren(cv.g); }
    else world.replaceChildren(drawCircuit({ ...M, wireStyle: wireStyle() }, { sel, many: pick.many() ? new Set(pick.ids()) : null, draft, ghost, inside: inside(), hops: hops(), handles: !readOnly && !sim, levels: sim ? (id, n) => sim.pin(id, n) : null, leds: sim?.leds(), glow: sim?.glow?.(), lcds: sim?.lcds(), oleds: sim?.oleds(), sensors: sim?.sensors(), servos: sim?.servos(), buzzers: sim?.buzzers(), shields: sim?.shields?.(), cables: cables?.cables(), steppers: sim?.steppers(), sds: sim?.sds(), sonars: sim?.sonars(), pirs: sim?.pirs(), dhts: sim?.dhts(), serials: sim?.serials(), analog: sim ? { volts: sim.meters(), mA: sim.lampMeans(), sensed: (id, prop) => sim.sensed(id, prop), pmods: sim.pmods() } : null, scopes: tryIt.scopes(), inputs: sim?.inputs(), encoders: tryIt.detents(), boards: sim?.boards?.(), signals: signals.shown(), devices: signals.devices?.() }));
    sync();   // (the Wires' ✓: an undo, a model set)
    for (const b of [delBtn]) b.disabled = !sel || !!sim || !deletable().length;
    rotBtn.disabled = !turn.turnable() || !!sim;
    for (const b of mirBtns) b.disabled = !turn.mirrorableSel() || !!sim;
    simBtn.classList.toggle('active', !!sim);
    simBar.show(sim, M, !!sim?.analog && !!opts.ngspice);   // (ngspice: an analog circuit, on the local server, #5386)
    root.classList.toggle('circ-simulating', !!sim);
    vt.show(); compBtn.classList.toggle('active', !!cv);
    simBtn.disabled = !!cv; if (cv) for (const b of [rotBtn, ...mirBtns]) b.disabled = true;   // (the parts' tools: the parts view's)
    info.set(cv ? cv.counts : [circuitCounts(M), sim ? { text: `t = ${sim.shownTime ?? sim.time} ns`, cls: 'circ-time', noI18n: true } : null, sim?.load?.() ? { text: sim.load(), cls: 'circ-load' } : null].filter(Boolean));
    renderSide({ force: project });
    if (!readOnly) parts.renderParts();
  }
  // whether a grid point holds a pin or a hole (a wire ends there)
  const holds = ([x, y]) => M.parts.some((p) => partPins(p).some((q) => q.x === x && q.y === y) || partHoles(p).some((q) => q.x === x && q.y === y));
  function endWire() {
    const pts = draft;
    draft = null;
    // (in the circuit's style, #4083: routed when Orthogonal, its warning in the console; its colour its net's, #4932)
    if (pts?.length >= 2) { const r = addStyledWire(M, { from: pts[0], to: pts[pts.length - 1], via: pts.slice(1, -1) }); if (applyEdit(r, null) && r.warning) status(r.warning, true); }
    else render();
  }

  // ---------------------------------------------------------------- mouse and keys
  // (what is under the pointer: a part or a wire, and a switch's, a button's or a DIP lever's input there)
  const hit = (e) => { const g = e.target.closest?.('[data-kind]'), i = e.target.closest?.('[data-input]'); return g ? { kind: g.dataset.kind, id: g.dataset.id, input: i?.dataset.input, lever: Number(i?.dataset.lever ?? 0), res: i?.dataset.res } : null; };
  // (the schematic's gestures, #4291: the wheel's and the pinch's smooth zoom, the trackpad's pan, Space or the middle button)
  viewGestures(svg, {
    cancel: () => { const d = drag; drag = null; pick.cancel(); if (d?.kind === 'move' || d?.kind === 'wire' || d?.kind === 'group') { M = normalizeCircuit(JSON.parse(hist[hi])); render(); } },
    pan: (dx, dy) => { fitted = byHand = true; view.tx += dx; view.ty += dy; applyView(); },
    zoom: (...a) => zoomAt(...a), keyEl: root,
  });
  svg.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;   // (the right button: a part's menu, circuit-part-menu.js, #7570; the drawing not drawn again under it)
    root.focus({ preventScroll: true });
    fitted = true;
    const w = toWorld(e.clientX, e.clientY), g = tool === 'wire' ? wireEndAt(M, w) : toGrid(w), t = hit(e), sim = tryIt.sim();   // (a wire's end on a board's I/O pin, #9079)
    // (an input of the part under the pointer clicked while trying it: circuit-try-input.js; a button held, its press; an oscilloscope's key on the bench, its settings, #8799)
    if (sim && t?.input) { const d = tryInput(t, e, { M, sim, tryIt }); if (d) drag = d; return; } else if (!sim && tool === 'select' && benchKey(t, { M, readOnly, edit: (r) => applyEdit(r, { kind: 'part', id: t.id }), select: () => { pick.set({ kind: t.kind, id: t.id }); render(); } })) return;
    if ((readOnly || sim) && tool !== 'select') setTool('select');
    if (tool.startsWith('place:')) { const type = tool.slice(6); const r = addPart(M, { type, at: g, props: placedLanguage(type) }); setTool('select'); cables.placed(r); return; }   // (a board on a bench: its node, #6328)
    if (tool === 'cable') { e.preventDefault(); cables.click(t, e); return; }   // (a board's interface, then the other's, #6328; no mousedown, which closed its menu, #7795)
    if (tool === 'wire') {
      if (!draft) { draft = [g]; render(); return; }
      const last = draft[draft.length - 1];
      if (last[0] !== g[0] || last[1] !== g[1]) draft.push(g);
      if (draft.length >= 2 && holds(g)) endWire(); else render();
      return;
    }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    // (Shift, Ctrl or Cmd + click, #7518: the item added to the selection, or taken off it)
    if (t && add && !comp) { pick.toggle({ kind: t.kind, id: t.id }); render(); return; }
    if (t && pick.many() && pick.has({ kind: t.kind, id: t.id }) && !readOnly && !sim) {
      // (an item of the selection: the selection dragged together, #7518; clicked and not moved, that item alone selected)
      drag = { ...pick.groupStart(g, M), item: { kind: t.kind, id: t.id } };
    } else if (t) {
      pick.set({ kind: t.kind, id: t.id });
      const p = M.parts.find((x) => x.id === t.id);
      // (the selected wire's end or bend dragged, #4930, #4931, a cable's route, #7818: circuit-wire-drag.js)
      drag = (!readOnly && !sim && !(sel?.kind === 'cable' && vt.locked()) && wireDragStart(e, sel, M, g)) || (p && !readOnly && !sim ? { kind: 'move', id: p.id, dx: g[0] - p.x, dy: g[1] - p.y, at: [p.x, p.y], base: M, moved: false } : null);
    } else if (!comp && !sim) {
      // (the empty canvas: a box selecting the items all within it, #7518, as the schematic's; the view panned by Space, the
      // middle button, two fingers, the trackpad)
      pick.bandStart(w, add);
      drag = { kind: 'band' };
    } else {
      pick.set(null);
      drag = { kind: 'pan', x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    }
    render();
    try { svg.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
  });
  svg.addEventListener('pointermove', (e) => {
    const w = toWorld(e.clientX, e.clientY), g = toGrid(w);
    if (tool.startsWith('place:')) { ghost = { id: '?', type: tool.slice(6), x: g[0], y: g[1] }; render(); return; }
    if (tool === 'wire' && draft) { render(); const last = draft[draft.length - 1], e1 = wireEndAt(M, w); if (last[0] !== e1[0] || last[1] !== e1[1]) world.append(draftSvg(M, [...draft, e1])); return; }
    if (!drag) return;
    if (drag.kind === 'pan') { byHand = true; view.tx = drag.tx + e.clientX - drag.x; view.ty = drag.ty + e.clientY - drag.y; applyView(); }
    else if (drag.kind === 'band') pick.bandTo(toWorld(e.clientX, e.clientY));
    else if (drag.kind === 'group') { const m = pick.groupTo(drag, g, keep()); if (m) { M = m; render(); } }
    else if (drag.kind === 'wire') { const m = wireDragTo(drag, drag.handle?.kind === 'end' ? wireEndAt(M, w) : g); if (m) { M = m; render(); } }
    else if (drag.kind === 'move') {
      // (shown as it will be: a breadboard with the parts on it, the wires' ends with them while Keep connections, #4059)
      const nx = g[0] - drag.dx, ny = g[1] - drag.dy, p = M.parts.find((x) => x.id === drag.id);
      if (p && (p.x !== nx || p.y !== ny)) {
        const r = movePart(drag.base, drag.id, [nx, ny], { keep: keep() });
        // (a place where it would land on other parts' leads refused: it stays at the last one it could, said on release, #5162)
        drag.refused = r.error || null;
        if (!r.error) { M = r.model; drag.moved = nx !== drag.at[0] || ny !== drag.at[1]; render(); }
      }
    }
  });
  for (const type of ['pointerup', 'pointercancel']) svg.addEventListener(type, (e) => {   // (a touch cancelled: a button let go, a move undone, #8463)
    const d = drag;
    drag = null;
    if (d?.kind === 'press' && tryIt.sim()) setInput(d.id, false, d.lever);
    if (d?.kind === 'bd-press') tryIt.boardInput(d.id, d.res, d.lever, false);   // (a board's button let go, on the bench's run, #7785)
    if (d?.kind === 'band') { pick.bandEnd(); render(); }
    if (d?.kind === 'group' && !d.moved) pick.set(d.item);
    if (d?.kind === 'move' || d?.kind === 'wire' || d?.kind === 'group') { if (d.moved && e.type === 'pointerup') commit(); else { M = d.base; render(); } }
    if (d?.refused) status(d.refused, true);
  });
  svg.addEventListener('dblclick', () => { if (tool === 'wire' && draft) endWire(); });
  // (a double click on the selected wire's bend: removed, #4931; its second press, the drag it started dropped)
  svg.addEventListener('mousedown', (e) => { if (e.detail === 2 && drag?.kind === 'wire') { drag = null; const r = bendRemoved(toGrid(toWorld(e.clientX, e.clientY)), sel, M); if (r) applyEdit(r, sel); } });
  function zoomAt(f, cx, cy) {
    fitted = byHand = true;
    const r = svg.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top;
    const k = Math.max(0.2, Math.min(4, view.k * f));
    view.tx = mx - (mx - view.tx) * k / view.k; view.ty = my - (my - view.ty) * k / view.k; view.k = k;
    applyView();
  }
  function zoomBtn(f) { const r = svg.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); }
  // (its keys, circuit-keys.js)
  mountPartMenu({ svg, readOnly, trying, select: (id) => pick.set({ kind: 'part', id }), render: () => render(), deleteSelection, showProperties: () => showSidePanel(root, { fold, button: toolbar.querySelector('.circ-props-btn') }), turn: { rotate: turn.rotate, mirror: turn.mirror, mirrorable: turn.mirrorableId }, part: (id) => M.parts.find((x) => x.id === id), openModule: opts.openModule, openPins: opts.openPins ?? null, openProgram: opts.openProgram ?? null, change: opts.changeDevice ? { can: (id) => opts.changeDevice.can(M.parts.find((p) => p.id === id)), run: opts.changeDevice.run } : null });   // (#7570, #7621)
  mountCircuitKeys({ root, readOnly, sel: () => sel, copyable, sim: tryIt.sim, tool: () => tool, draft: () => draft, clip, undo, redo, deleteSelection, stopSim, endWire, setTool, rotateSelection: turn.rotate, mirrorSelection: turn.mirror, zoomBtn, fit });

  function bounds() {
    return comp?.box ?? circuitBounds(M);   // (the component view's, #6590)
  }
  function fit() {
    const r = svg.getBoundingClientRect(), b = bounds();
    if (r.width >= 10 && r.height >= 10) fitted = true;
    if (!b || !r.width) { view = { tx: 60, ty: 120, k: 1 }; applyView(); return; }
    const k = Math.max(0.2, Math.min(2, Math.min(r.width / (b.r - b.l), r.height / (b.b - b.t))));
    view = { k, tx: (r.width - (b.r - b.l) * k) / 2 - b.l * k, ty: (r.height - (b.b - b.t) * k) / 2 - b.t * k };
    applyView();
  }
  function print(run = null) {   // (`run`: Try it running, its print view, #8372: web/js/circuit-print-run.js)
    const saved = pick.items();
    pick.set(null); render();
    let snap; try { snap = svgSnapshot(svg, world, bounds() || { l: 0, t: 0, r: 100, b: 100 }, ['.circ-wire-hit']); } finally { pick.set(saved[0] ?? null, saved.slice(1)); render(); }
    if (run) return runPrintView({ title: `Circuit ${M.name}`, snapshot: snap, root });
    printDiagram({ title: `Circuit ${M.name}`, snapshot: snap, filename: `${M.name}_circuit` });
  }
  // (fitted when first shown; a bench's Try it's panel opened the first time, the drawing fitted once more to the room it
  // leaves, a view panned or zoomed by hand left as it is, #8459)
  const initialFit = () => { if (destroyed) return; if (!fitted) fit(); else if (refit === 'armed' && tryIt.sim()) { refit = 'done'; if (!byHand) fit(); } };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(initialFit) : null;
  ro?.observe(svg);
  const offLayout = onLayoutToggled(svg, () => fit());
  // (Show inside's gates in Settings ▸ Schematic Symbols' standard: drawn again when it changes, #4220)
  const offSymbols = onSymbolStandard(() => { if (!destroyed) render(); });
  setTool('select');
  problems();
  requestAnimationFrame(initialFit);
  const ready = opts.componentView && cables.available() ? toggleComponents(true, true) : Promise.resolve();   // (a multi-device project's bench: its default view, #6590; `ready` once it is drawn and fitted, #7623)
  // (its drawing's words in the interface's language again: an SD card's state, #5477)
  const offLang = onLanguageChange(() => { if (!root.isConnected) offLang(); else render(); });
  // (a board's drawing loaded when first drawn, #6433: drawn again)
  const offArt = onBoardArt(() => { if (!root.isConnected) offArt(); else render(); });
  return {
    getModel: () => clone(M), wireStyle, setWireStyle, ownWireStyle, tryState, setTryState,   // (a shared project's participant's own wires' style, #4239; its Try it shared live, #4244)
    // (its selection, as live sharing's view sends it, #4192: core/collab-select.js)
    sharedSelection: () => (sel ? { items: pick.items().map((x) => `${x.kind}:${x.id}`) } : null),   // (every item, #7518)
    setModel(m) { M = normalizeCircuit(m); hist.length = 0; hist.push(JSON.stringify(M)); times = [0]; hi = 0; pick.set(null); if (tryIt.sim()) startSim(); render(); },
    undo, redo, canUndo: () => !trying() && (shared ? shared.canUndo() : hi > 0), canRedo: () => !trying() && (shared ? shared.canRedo() : hi < hist.length - 1),
    setShared(s) { shared = s; hist.length = 0; hist.push(JSON.stringify(M)); times = [0]; hi = 0; },
    // the merged circuit in place: the view, the tool and the selection kept (its part's id renamed by the merge, #4203)
    applyModel(m, { renamed = null, mine = false } = {}) {
      M = normalizeCircuit(m); hist.length = 0; hist.push(JSON.stringify(M)); times = [0]; hi = 0;
      pick.keep((id) => !!itemOf(id), renamed);
      problems(); if (tryIt.sim()) startSim();
      render(); if (mine) opts.onChange?.(clone(M));
    },
    // (a change under way the merge must wait for: a part moved, a wire being drawn, a field of the side panel typed)
    busy: () => ['move', 'wire', 'group'].includes(drag?.kind) || !!draft || side.contains(document.activeElement),
    // (Cut, Copy and Paste, #4066: circuit-clip.js)
    copy: () => clip.copy(), cut: () => clip.copy(true), paste: () => clip.paste(),
    canCopy: copyable, canPaste: () => !readOnly && !trying() && clip.has(), canDelete: () => !readOnly && !trying() && !!sel && deletable().length > 0, deleteSelection: () => deleteSelection(),
    // its steps kept while it is closed (editorSteps, #11787); its file written again by the page itself (#10155); its HDL file linked (generatedFile, #245): stepsChanged
    rewrite(f) { if (destroyed) return; stepsChanged(hist, f); M = normalizeCircuit(f(clone(M))); render(); }, setLink(file) { M.generatedFile = file; stepsChanged(hist, (m) => ({ ...m, generatedFile: file })); },
    ...editorSteps(() => ({ hist, times, hi, off: readOnly, shared: !!shared, now: JSON.stringify(M) }), (s) => { hist.splice(0, hist.length, ...s.hist); times = [...s.times]; hi = s.hi; }), fit, ready, print: () => print(), printView: () => (trying() ? print({}) : null), simulating: () => !!tryIt.sim(), toggleSim, sim: tryIt.sim, partsChanged: () => { if (!destroyed) render({ project: true }); },   // (partsChanged: its Parts panel drawn again, the project's modules' parts changed, #6839)
    select(ref) { if (!ref?.id || !itemOf(ref.id)) return; pick.set({ kind: ref.kind || 'part', id: ref.id }); render(); },
    // (a part selected and brought to the middle of the view, the parts' or the components', #7569)
    reveal(ref) {
      if (!ref?.id || !itemOf(ref.id)) return; pick.set({ kind: ref.kind || 'part', id: ref.id }); render();
      const a = world.querySelector(`[data-kind=part][data-id="${CSS.escape(ref.id)}"]`)?.getBoundingClientRect(), b = svg.getBoundingClientRect();
      if (a && b.width) { fitted = true; view.tx += b.left + b.width / 2 - a.left - a.width / 2; view.ty += b.top + b.height / 2 - a.top - a.height / 2; applyView(); }
    },
    // (its Properties panel shown: unfolded, over the canvas on a narrow screen, #7568)
    showProperties: () => showSidePanel(root, { fold, button: toolbar.querySelector('.circ-props-btn') }),
    // (several items, #7518: [{ kind, id }…], the first the one its Properties are of)
    selectItems(list) { const ok = (list ?? []).filter((x) => x?.id && itemOf(x.id)).map((x) => ({ kind: x.kind || 'part', id: x.id })); pick.set(ok[0] ?? null, ok.slice(1)); render(); }, selection: () => pick.items(),
    destroy() { destroyed = true; signals.destroy(); tryIt.stopTicks(); simBar.destroy(); ro?.disconnect(); offLayout(); offSymbols(); offLang(); offArt(); parts.destroy(); container.replaceChildren(); },   // (every subscription its mount made, its Parts panel's too: none kept the closed editor till it fired, #8510)
  };
}
