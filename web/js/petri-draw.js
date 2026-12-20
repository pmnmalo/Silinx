// The Petri net editor's drawing (#405: out of mountPetriEditor in petri-editor.js): the net drawn on its SVG (the arcs
// with their weights and inhibitor heads, the places with their tokens, capacities and outputs, the transitions with
// their guards and pulses, the arc being drawn, the simulation's enabled and fired transitions), the view's transform
// and the panels and toolbar it refreshes.
import { PLACE_R, TRANS_H, TRANS_W, enabledTransitions, initialMarking } from '/core/petri.js';
import { arcGeometry, transitionLabelSide } from '/core/petri-geometry.js';
import { formatOutputs } from '/core/fsm.js';
import { sv } from './petri-editor.js';
import { t as tr } from './i18n.js';

/** { applyView, render, toWorld } of mountPetriEditor (M(), arcFrom(), destroyed(), drag(), hi(), sel(), sim(), view(): its current values). */
export function mountPetriDraw(ctx) {
  const {
    M, arcFrom, delBtn, destroyed, drag, envOf, nodeOf, refreshLink, renderPanel,
    renderSide, sel, sim, info, svg, uid, view, world, zoomLbl
  } = ctx;
  // (an item selected: the selection's first or one of several, #7707)
  const picked = ctx.picked ?? ((t) => sel()?.kind === t.kind && sel().id === t.id);

  // ---------------------------------------------------------------- drawing
  const toWorld = (cx, cy) => { const r = svg.getBoundingClientRect(); return { x: (cx - r.left - view().tx) / view().k, y: (cy - r.top - view().ty) / view().k }; };
  const applyView = () => { world.setAttribute('transform', `translate(${view().tx},${view().ty}) scale(${view().k})`); zoomLbl.textContent = `${Math.round(view().k * 100)}%`; };
  function tokensSvg(p, k) {
    const g = sv('g', { class: 'pn-tokens' });
    if (k <= 0) return g;
    if (k <= 5) {
      const pos = [[[0, 0]], [[-6, 0], [6, 0]], [[-6, 5], [6, 5], [0, -6]], [[-6, -6], [6, -6], [-6, 6], [6, 6]], [[-8, -7], [8, -7], [0, 0], [-8, 7], [8, 7]]][k - 1];
      for (const [x, y] of pos) g.append(sv('circle', { cx: p.x + x, cy: p.y + y, r: 3.6, class: 'pn-token' }));
    } else g.append(sv('text', { x: p.x, y: p.y + 5, 'text-anchor': 'middle', class: 'pn-count' }, String(k)));
    return g;
  }
  function render() {
    if (destroyed()) return;
    applyView();
    world.replaceChildren();
    const marking = sim() ? sim().marking : initialMarking(M());
    const enabled = new Set(sim() ? enabledTransitions(M(), marking, null) : []);
    const ready = new Set(sim() ? enabledTransitions(M(), marking, envOf()) : []);
    const fired = new Set(sim() ? sim().fired : []);
    // arcs (under the nodes)
    for (const a of M().arcs) {
      const G = arcGeometry(M(), a);
      if (!G) continue;
      const isSel = picked({ kind: 'arc', id: a.id });
      const g = sv('g', { class: `pn-arc${isSel ? ' sel' : ''}${a.inhibitor ? ' inhibitor' : ''}`, 'data-kind': 'arc', 'data-id': a.id });
      // (two arcs each way between a place and a transition: each bent to its side, #5266)
      g.append(sv('path', { d: G.hit, class: 'pn-arc-hit' }), sv('path', { d: G.d, class: 'pn-arc-line', 'marker-end': a.inhibitor ? null : `url(#${uid}-arr)` }));
      if (a.inhibitor) g.append(sv('circle', { cx: G.end.x, cy: G.end.y, r: 5, class: 'pn-inhib' }));
      if (a.weight > 1) g.append(sv('text', { x: G.lab.x, y: G.lab.y, class: 'pn-weight' }, String(a.weight)));
      world.append(g);
    }
    if (arcFrom() && drag()?.kind === 'arcdraw') {
      const A = nodeOf(arcFrom());
      if (A) world.append(sv('line', { x1: A.x, y1: A.y, x2: drag().x, y2: drag().y, class: 'pn-arc-line pn-ghost' }));
    }
    for (const p of M().places) {
      const isSel = picked({ kind: 'place', id: p.id });
      const g = sv('g', { class: `pn-place${isSel ? ' sel' : ''}${arcFrom() === p.id ? ' from' : ''}`, 'data-kind': 'place', 'data-id': p.id });
      g.append(sv('circle', { cx: p.x, cy: p.y, r: PLACE_R, class: 'pn-circle' }), tokensSvg(p, marking[p.id] || 0),
        sv('text', { x: p.x, y: p.y + PLACE_R + 14, 'text-anchor': 'middle', class: 'pn-name' }, p.name));
      if (p.capacity > 1) g.append(sv('text', { x: p.x + PLACE_R - 2, y: p.y - PLACE_R + 2, class: 'pn-cap' }, `k=${p.capacity}`));
      const outs = formatOutputs(p.outputs);
      if (outs) g.append(sv('text', { x: p.x, y: p.y + PLACE_R + 27, 'text-anchor': 'middle', class: 'pn-outs' }, outs));
      world.append(g);
    }
    for (const t of M().transitions) {
      const isSel = picked({ kind: 'transition', id: t.id });
      const cls = sim() ? (ready.has(t.id) ? ' ready' : enabled.has(t.id) ? ' enabled' : '') + (fired.has(t.id) ? ' fired' : '') : '';
      const g = sv('g', { class: `pn-trans${isSel ? ' sel' : ''}${cls}${arcFrom() === t.id ? ' from' : ''}`, 'data-kind': 'transition', 'data-id': t.id });
      // (while trying it, what a click does: its tip, not a hint line, #8138)
      if (sim()) g.append(sv('title', {}, tr('Click an enabled transition (green: its guard is true) to fire it.')));
      // (its name and label where its arcs leave them clear, its right unless an arc crosses it there, #9171; a name's
      // width about 7.5 units a character, the bold 12px's)
      const side = transitionLabelSide(M(), t, String(t.name ?? '').length * 7.5);
      const [name, guard] = side === 'left' ? [{ x: t.x - TRANS_W / 2 - 5, y: t.y - 6, 'text-anchor': 'end' }, { x: t.x - TRANS_W / 2 - 5, y: t.y + 10, 'text-anchor': 'end' }]
        : side === 'above' ? [{ x: t.x, y: t.y - TRANS_H / 2 - 6, 'text-anchor': 'middle' }, { x: t.x, y: t.y + TRANS_H / 2 + 14, 'text-anchor': 'middle' }]
        : side === 'below' ? [{ x: t.x, y: t.y + TRANS_H / 2 + 14, 'text-anchor': 'middle' }, { x: t.x, y: t.y + TRANS_H / 2 + 28, 'text-anchor': 'middle' }]
        : [{ x: t.x + TRANS_W / 2 + 5, y: t.y - 6 }, { x: t.x + TRANS_W / 2 + 5, y: t.y + 10 }];
      g.append(sv('rect', { x: t.x - TRANS_W / 2, y: t.y - TRANS_H / 2, width: TRANS_W, height: TRANS_H, class: 'pn-bar' }),
        sv('text', { ...name, class: 'pn-name' }, t.name));
      const lbl = [t.guard ? `[${t.guard}]` : '', formatOutputs(t.outputs) ? `/ ${formatOutputs(t.outputs)}` : ''].filter(Boolean).join(' ');
      if (lbl) g.append(sv('text', { ...guard, class: 'pn-guard' }, lbl));
      world.append(g);
    }
    renderSide();
    renderPanel();
    delBtn.disabled = !sel();
    // (the tokens: the simulation's while it runs, else the initial marking's)
    const tokens = Object.values(sim() ? sim().marking : initialMarking(M())).reduce((a, b) => a + b, 0);
    info.set([{ text: `${M().places.length} places · ${M().transitions.length} transitions · ${M().arcs.length} arcs`, cls: 'asm-info' },
      `${tokens} token${tokens === 1 ? '' : 's'}`]);
    refreshLink();
  }

  return { applyView, render, toWorld };
}
