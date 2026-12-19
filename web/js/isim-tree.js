// SSim's instance tree (#405: out of mountISim): the design's instances and their processes, the one selected (its
// signals in the Objects panel), dragged into the wave window or added from its menu (recursive: a divider before each
// instance), its source. With `benches` (the project's test benches, #1161): each one a row, the one simulated here
// opened as its instances' tree (openBench: again when shown), another one simulated (onBench, a document of its own) when clicked; the rows of
// the others shown in the Tasks layout only (web/css/tasks.css); `benchTop`: the project's row above them (#9129, the
// Simulation tab's top row, its [Add] New Test Bench…), `benchLabels`: each test bench's row's name, the module it tests
// after it (#9131: `tb : module`; the simulated one's row no `(module)` after it, #9130). mountTree(ctx) is called by
// mountISim where this code was.
import { esc, h } from './dom.js';
import { ICON, pathOf } from './isim.js';
import { icon } from './icons.js';

/** { renderTree, addInstance } of an SSim window. */
export function mountTree(ctx) {
  const { st, design, treeEl, benches, benchTop, benchLabels, onBench, badges, benchMenu, treeMenu, goToSource, current, onOpenSource, openSource, showMenu, renderObjects, instSignals, newRow, rebuildFlat, updateVScroll, invalidate } = ctx;

  // a module's types after its name, as Design's badges (#1316); a badge's click its `open` (the instance), not the row's
  const badgesHtml = mod => {
    const b = badges?.(mod) || [];
    return b.length ? `<span class="badges">${b.map((x, i) => `<span class="badge${x.base ? ' base' : ''}" data-badge="${esc(i)}">${esc(x.text)}</span>`).join('')}</span>` : '';
  };
  const badgeClicks = (row, mod, inst) => {
    const b = badges?.(mod) || [];
    for (const el of row.querySelectorAll('.badge')) {
      const x = b[+el.dataset.badge];
      if (!x?.open) continue;
      el.title = x.title || '';
      el.addEventListener('mousedown', e => { e.stopPropagation(); if (e.button) return; st.curInst = inst; renderTree(); renderObjects(); x.open(inst); });
    }
  };
  // the tree's empty space: its own menu, when given (#1385)
  (treeEl.parentElement || treeEl).addEventListener('contextmenu', (e) => {
    if (e.target.closest('.row')) return;
    const m = treeMenu?.();
    if (!m) return;
    e.preventDefault(); showMenu(e.clientX, e.clientY, m);
  });
  // (the project's row folded by its twisty, #9129)
  let topOpen = true;
  function renderTree() {
    treeEl.replaceChildren();
    const labels = benchLabels?.() || new Map();
    const mk = (inst, isTop) => {
      const li = h('li');
      const procs = (inst.procs || []).filter(p => p.kind !== 'glue');
      const hasKids = inst.children.length || procs.length;
      const row = h('div', { class: 'row' + (inst === st.curInst ? ' sel' : ''),
        html: `<span class="twisty">${hasKids ? (inst._isimOpen === false ? '▸' : '▾') : ''}</span><span class="ico">${isTop ? ICON.top : ICON.inst}</span><span class="lbl">${esc(isTop ? labels.get(inst.module) ?? inst.name : inst.name)}</span>${isTop ? badgesHtml(inst.module) : `<span class="isim-mod">(${esc(inst.module ?? '')})</span>`}` });
      row.title = pathOf(inst);
      if (isTop) badgeClicks(row, inst.module, inst);   // (the simulated module's row only, not its instances': #1365)
      row.draggable = true;
      row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-isim', JSON.stringify({ inst: inst.path })); e.dataTransfer.effectAllowed = 'copy'; });
      row.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('twisty') && hasKids) { inst._isimOpen = inst._isimOpen === false; renderTree(); return; }
        // (the test bench simulated here clicked: its instances shown, #1267)
        if (isTop && benches) inst._isimOpen = true;
        st.curInst = inst; renderTree(); renderObjects();
      });
      row.addEventListener('dblclick', () => openSource(inst));
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault(); st.curInst = inst; renderTree(); renderObjects();
        showMenu(e.clientX, e.clientY, [
          { label: 'Add to Wave Window', action: () => addInstance(inst, false) },
          { label: 'Add to Wave Window (Recursive)', action: () => addInstance(inst, true) },
          { sep: true },
          // (the Tasks interface: Go To Source, the module's source in Design, its drawing if it has one: #1385)
          goToSource?.() ? { label: 'Go To Source', action: () => goToSource()(inst.module) } : { label: 'Go To Source Code', disabled: !onOpenSource, action: () => openSource(inst) },
          // (the simulated test bench's own commands, the Tasks interface's: #1385)
          ...(isTop && benchMenu?.(inst.module)?.length ? [{ sep: true }, ...benchMenu(inst.module)] : []),
        ]);
      });
      li.appendChild(row);
      if (hasKids && inst._isimOpen !== false) {
        const ul = h('ul');
        for (const c of inst.children) ul.appendChild(mk(c, false));
        for (const p of procs) {
          const pl = h('li');
          const pr = h('div', { class: 'row', html: `<span class="twisty"></span><span class="ico">${ICON.proc}</span><span class="lbl">${esc(p.name)}</span>` });
          pr.title = `${p.kind}${p.loc?.line ? ` (line ${p.loc.line})` : ''}`;
          pr.addEventListener('dblclick', () => openSource(p));
          pr.addEventListener('mousedown', () => { st.curInst = inst; renderTree(); renderObjects(); });
          pl.appendChild(pr); ul.appendChild(pl);
        }
        li.appendChild(ul);
      }
      return li;
    };
    // (the other test benches: a row each, collapsed, simulated (its instances shown) when clicked, #1267)
    const bench = name => {
      const li = h('li', { class: 'task-bench' });
      const row = h('div', { class: 'row', title: `Simulate ${name}`, html: `<span class="twisty">▸</span><span class="ico">${ICON.top}</span><span class="lbl">${esc(labels.get(name) ?? name)}</span>${badgesHtml(name)}` });
      row.addEventListener('mousedown', (e) => { if (!e.button) onBench?.(name); });
      row.addEventListener('contextmenu', (e) => { const m = benchMenu?.(name); if (!m?.length) return; e.preventDefault(); showMenu(e.clientX, e.clientY, m); });
      li.appendChild(row);
      return li;
    };
    // (under the project's row, when it has one: #9129)
    const top = benches ? benchTop?.() : null, host = top ? topRow(top) : treeEl;
    const names = benches?.() || [];
    if (!names.includes(current) && design.top) host.appendChild(mk(design.top, true));
    for (const n of names) host.appendChild(n === current && design.top ? mk(design.top, true) : bench(n));
  }
  // the project's row ({ name, ico, title, add, menu }), its [Add] New Test Bench… (as the Design pane's [Add], #9129);
  // returns the list under it
  function topRow({ name, ico, title, add, menu }) {
    const ul = h('ul', { hidden: !topOpen });
    const tw = h('span', { class: 'twisty' }, topOpen ? '▾' : '▸');
    const tag = h('button', { type: 'button', class: 'row-tag', tabindex: '-1', title: 'New Test Bench…', 'data-tag': 'add' }, 'Add');
    tag.addEventListener('mousedown', e => e.stopPropagation());
    tag.addEventListener('click', e => { e.stopPropagation(); add(); });
    const lbl = h('span', { class: 'lbl', 'data-no-i18n': '' }, name);
    const row = h('div', { class: 'row', ...(title ? { title } : {}) }, tw, icon(ico), lbl, h('span', { class: 'row-tags' }, tag));
    tw.addEventListener('mousedown', e => { e.stopPropagation(); topOpen = !topOpen; ul.hidden = !topOpen; tw.textContent = topOpen ? '▾' : '▸'; });
    row.addEventListener('contextmenu', e => { const m = menu?.(); if (!m?.length) return; e.preventDefault(); showMenu(e.clientX, e.clientY, m); });
    treeEl.appendChild(h('li', { class: 'isim-project' }, row, ul));
    return ul;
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
    if (!benches || !design.top || design.top._isimOpen !== false) return;
    design.top._isimOpen = true;
    renderTree();
  }

  return { renderTree, addInstance, openBench };
}
