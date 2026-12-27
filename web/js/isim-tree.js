// SSim's instance tree (#405: out of mountISim): the design's instances and their processes, the one selected (its
// signals in the Objects panel), dragged into the wave window or added from its menu (recursive: a divider before each
// instance), its source. In the application it is the Simulation tab's own tree, with the simulated module's row opened as its
// instances (`simTree`, #11282: web/js/sim-device-tree-ui.js); a window with no project (a bench's waves, a capture) shows
// the design's instances alone, their rows drawn by the same function (web/js/tree-badges.js treeRow). mountTree(ctx) is
// called by mountISim where this code was.
import { h } from './dom.js';
import { ICON, pathOf } from './isim.js';
import { treeRow } from './tree-badges.js';
import { instLabel } from './tasks-sim-rows.js';

const topIcon = () => h('span', { class: 'ico', html: ICON.top }), instIcon = () => h('span', { class: 'ico', html: ICON.inst }), procIcon = () => h('span', { class: 'ico', html: ICON.proc });

/** { renderTree, addInstance, openBench } of an SSim window. */
export function mountTree(ctx) {
  const { st, design, treeEl, simTree, benchMenu, treeMenu, goToSource, onOpenSource, openSource, showMenu, renderObjects, instSignals, newRow, rebuildFlat, updateVScroll, invalidate } = ctx;

  // the tree's empty space: its own menu, when given (#1385)
  (treeEl.parentElement || treeEl).addEventListener('contextmenu', (e) => {
    if (e.target.closest('.row')) return;
    const m = treeMenu?.();
    if (!m) return;
    e.preventDefault(); showMenu(e.clientX, e.clientY, m);
  });
  const dragged = (row, inst) => {
    row.draggable = true;
    row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-isim', JSON.stringify({ inst: inst.path })); e.dataTransfer.effectAllowed = 'copy'; });
  };
  const instMenu = (inst, isTop) => [
    { label: 'Add to Wave Window', action: () => addInstance(inst, false) },
    { label: 'Add to Wave Window (Recursive)', action: () => addInstance(inst, true) },
    { sep: true },
    // (the Tasks interface: Go To Source, the module's source in Design, its drawing if it has one: #1385)
    goToSource?.() ? { label: 'Go To Source', action: () => goToSource()(inst.module) } : { label: 'Go To Source Code', disabled: !onOpenSource, action: () => openSource(inst) },
    // (the simulated test bench's own commands, the Tasks interface's: #1385)
    ...(isTop && benchMenu?.(inst.module)?.length ? [{ sep: true }, ...benchMenu(inst.module)] : []),
  ];
  const select = inst => { st.curInst = inst; renderObjects(); };
  const menuOf = (e, inst) => showMenu(e.clientX, e.clientY, instMenu(inst, inst === design.top));
  function renderTree() {
    if (simTree) { simTree(treeEl, { top: design.top, current: st.curInst, openSource, select, menu: menuOf, drag: dragged }); return; }
    treeEl.replaceChildren(h('ul', { class: 'tree' }, design.top ? item(design.top) : null));
  }
  // an instance's row, its instances' and its processes' under it
  function item(inst) {
    const procs = (inst.procs || []).filter(p => p.kind !== 'glue'), kids = !!(inst.children.length || procs.length), open = inst._isimOpen !== false;
    const tw = h('span', { class: 'twisty' }, kids ? (open ? '▾' : '▸') : ''), pick = () => { select(inst); renderTree(); };
    const top = inst === design.top;
    const row = treeRow({ twisty: tw, ico: top ? topIcon() : instIcon(), label: top ? inst.name : instLabel(inst.name, inst.module), raw: true, pick, cls: inst === st.curInst ? 'sel' : '', attrs: { title: pathOf(inst) } });
    dragged(row, inst);
    row.addEventListener('mousedown', e => { if (kids && e.target === tw) { inst._isimOpen = !open; renderTree(); } else pick(); });
    row.addEventListener('dblclick', () => openSource(inst));
    row.addEventListener('contextmenu', e => { e.preventDefault(); pick(); menuOf(e, inst); });
    const proc = p => {
      const r = treeRow({ twisty: h('span', { class: 'twisty' }), ico: procIcon(), label: p.name, raw: true, pick, attrs: { title: `${p.kind}${p.loc?.line ? ` (line ${p.loc.line})` : ''}` } });
      r.addEventListener('mousedown', pick);
      r.addEventListener('dblclick', () => openSource(p));
      return h('li', {}, r);
    };
    return h('li', {}, row, kids && open ? h('ul', {}, ...inst.children.map(item), ...procs.map(proc)) : null);
  }
  function addInstance(inst, recursive, at) {
    const sigs = [];
    const walk = (i) => {
      if (recursive) sigs.push({ divider: pathOf(i) });
      for (const o of instSignals(i)) sigs.push(o.sig);
      if (recursive) for (const c of i.children) walk(c);
    };
    walk(inst);
    const rows = [];
    for (const s of sigs) rows.push(s.divider ? { id: st.rowSeq++, kind: 'div', name: s.divider } : newRow(s));
    st.rows.splice(at ?? st.rows.length, 0, ...rows);
    rebuildFlat(); updateVScroll(); invalidate(); renderObjects();
  }

  /** The test bench simulated here shown expanded (its document brought to the front: clicked in another one's tree, #1267). */
  function openBench() {
    if (!simTree) return;
    simTree.open();
    renderTree();
  }

  return { renderTree, addInstance, openBench };
}
