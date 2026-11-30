// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The Part editor (#6394, phase 4): a part package (parts/<id>.silinx-part.json, core/part-check.js) edited as a
// document. Its canvas: the footprint seen from above, its pins (a click selects one: its name and direction in the
// Properties panel); its Properties panel: the selected pin, the part (name, number, footprint, family, where it comes
// from) and its behaviour (drawn only, or a truth table: its rows, its delay), each edit a pure one of
// core/part-edit.js. No hint line: its counts in its status line; its problems (core/part-edit.js draftProblems, after
// every change) and Check's go to the console (#2718). ⋮ ▸ Edit as JSON… opens the package's text.
//
//   const ed = mountPartEditor(container, { model, onChange(model), onProblems(diags), onCheck(diags), onJson(), readOnly, banner });
//   ed.getModel(); ed.setModel(m); ed.undo(); ed.redo(); ed.canUndo(); ed.canRedo(); ed.check(); ed.selectPin(n); ed.destroy();
import { h } from './ui.js';
import { sv } from './dom.js';
import { statusLine } from './status-line.js';
import { toolWide } from './editor-icons.js';
import { mountSideFold } from './side-fold.js';
import { toolbarMenu } from './toolbar-menu.js';
import { pinPlaces, FOOTPRINTS, newDraft, setIdentity, setFootprint, setPin, setBehaviourKind, setRow, setDelay, draftProblems, draftCounts } from '/core/part-edit.js';

const P = 28;   // (a grid step on the canvas, px)
const DIRS = [['in', 'Input'], ['out', 'Output'], ['inout', 'Input and output'], ['vcc', 'Supply (VCC)'], ['gnd', 'Ground (GND)'], ['passive', 'Passive'], ['nc', 'Not connected']];
const IDENTITY = [['name', 'Name'], ['number', 'Part number'], ['description', 'Description'], ['category', 'Category'], ['source', 'Source'], ['author', 'Author'], ['licence', 'Licence']];

export function mountPartEditor(container, opts = {}) {
  let M = JSON.parse(JSON.stringify(opts.model || newDraft()));
  let sel = M.pins?.[0]?.n ?? 1;
  const readOnly = !!opts.readOnly;
  const hist = [JSON.stringify(M)];
  let hi = 0, destroyed = false;

  container.innerHTML = '';
  const root = h('div', { class: 'asm-editor part-editor', tabindex: '0' });
  container.append(root);
  // ---------------------------------------------------------------- toolbar
  const more = toolbarMenu([h('button', { type: 'button', class: 'asm-btn part-json', title: 'The part\'s package as its .silinx-part.json holds it, to read or change as text', onclick: () => opts.onJson?.() }, 'Edit as JSON…')], { title: 'More', btnClass: 'asm-btn' });
  const toolbar = h('div', { class: 'asm-toolbar' },
    toolWide('check', 'Check', 'Check the part: its pins, its footprint, its behaviour, as an import checks it', () => opts.onCheck?.(check()), 'part-check'),
    h('span', { class: 'asm-spacer' }), ...(readOnly ? [] : [more.el]), ...(opts.banner ? [opts.banner] : []));
  // ---------------------------------------------------------------- canvas and side panel
  const svg = sv('svg', { class: 'asm-canvas part-canvas' });
  const canvas = h('div', { class: 'asm-main' }, h('div', { class: 'asm-canvas-wrap' }, svg));
  const props = h('div', { class: 'part-props' });
  const side = h('aside', { class: 'asm-side' }, h('div', { class: 'asm-cap' }, 'Properties'), props);
  mountSideFold({ root, side, key: 'silinx.part.props.folded' });
  const { el: statusEl, set: setStatus } = statusLine('part-status');
  root.append(toolbar, h('div', { class: 'asm-body' }, canvas, side), statusEl);

  // a field of the panel: its label, its input (a change an edit)
  const field = (label, input) => h('label', { class: 'asm-field' }, h('span', {}, label), input);
  const text = (value, onChange, cls) => {
    const i = h('input', { type: 'text', class: `asm-input ${cls}`, value: value ?? '', readOnly, spellcheck: 'false', 'data-no-i18n': '' });
    i.addEventListener('change', () => onChange(i.value));
    return i;
  };
  const select = (options, value, onChange, cls) => {
    const s = h('select', { class: `asm-input ${cls}`, disabled: readOnly }, ...options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };

  function drawCanvas() {
    const places = pinPlaces(M.footprint);
    svg.replaceChildren();
    if (!places) return;
    const at = (k) => places.at(k);
    const all = Array.from({ length: places.count }, (_, k) => ({ n: k + 1, ...at(k + 1) }));
    const xs = all.map((q) => q.dx), ys = all.map((q) => q.dy);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const g = sv('g', { transform: `translate(${(1.5 - x0) * P},${(1.8 - y0) * P})` });
    // (its body: a DIP's between its rows, a header's round its pins)
    g.append(places.dip ? sv('rect', { x: (x0 - 0.45) * P, y: (y0 + 0.35) * P, width: (x1 - x0 + 0.9) * P, height: (y1 - y0 - 0.7) * P, rx: 3, class: 'part-body' })
      : sv('rect', { x: (x0 - 0.5) * P, y: (y0 - 0.5) * P, width: (x1 - x0 + 1) * P, height: (y1 - y0 + 1) * P, rx: 3, class: 'part-body header' }));
    g.append(sv('text', { x: ((x0 + x1) / 2) * P, y: ((y0 + y1) / 2) * P + 5, 'text-anchor': 'middle', class: 'part-number', 'data-no-i18n': 'true' }, M.number ?? ''));
    for (const q of all) {
      const p = M.pins?.find((x) => x.n === q.n);
      // (a DIP's lower row, pin 1's, its numbers and names below it; its upper row's above; a header's below)
      const below = places.dip ? q.dy === y1 : true;
      const pin = sv('g', { class: `part-pin${q.n === sel ? ' sel' : ''}${p ? ` dir-${p.dir}` : ' nc'}`, 'data-pin': String(q.n) },
        sv('circle', { cx: q.dx * P, cy: q.dy * P, r: P * 0.28 }),
        sv('text', { x: q.dx * P, y: q.dy * P + (below ? P * 0.95 : -P * 0.6), 'text-anchor': 'middle', class: 'part-pin-n', 'data-no-i18n': 'true' }, String(q.n)),
        sv('text', { x: q.dx * P, y: q.dy * P + (below ? P * 1.45 : -P * 1.1), 'text-anchor': 'middle', class: 'part-pin-name', 'data-no-i18n': 'true' }, p?.name ?? ''));
      pin.addEventListener('click', () => selectPin(q.n));   // (a listener: sv sets attributes, and the page runs no inline handler)
      g.append(pin);
    }
    svg.append(g);
    // (at its own size, centred: not enlarged to the window)
    const [w, hh] = [(x1 - x0 + 3) * P, (y1 - y0 + 3.6) * P];
    svg.setAttribute('viewBox', `0 0 ${w} ${hh}`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(hh));
  }

  function drawProps() {
    const pin = M.pins?.find((p) => p.n === sel);
    const pinName = text(pin?.name ?? '', (v) => edit(setPin(M, sel, { name: v.trim(), dir: pin?.dir ?? 'in' })), 'part-pin-name-input');
    const pinDir = select([['', '—'], ...DIRS], pin?.dir ?? '', (v) => edit(setPin(M, sel, v ? { name: pin?.name || `P${sel}`, dir: v } : null)), 'part-pin-dir');
    const ident = IDENTITY.map(([k, l]) => field(l, text(M[k], (v) => edit(setIdentity(M, { [k]: v.trim() })), `part-${k}`)));
    const fp = select(FOOTPRINTS.map((f) => [f, f]), M.footprint, (v) => edit(setFootprint(M, v)), 'part-footprint');
    const family = select([['', '—'], ['ttl', '74LS (TTL)'], ['cmos', '4000 (CMOS)']], M.family ?? '', (v) => edit(setIdentity(M, { family: v })), 'part-family');
    const b = M.behaviour ?? { kind: 'drawn' };
    const kind = select([['drawn', 'Drawn only'], ['table', 'Truth table']], b.kind, (v) => edit(setBehaviourKind(M, v)), 'part-kind');
    const behaviour = [field('Behaviour', kind)];
    if (b.kind === 'table') {
      const delay = text(String(b.delay ?? ''), (v) => edit(setDelay(M, Number(v))), 'part-delay');
      behaviour.push(field('Delay (ns)', delay));
      const row = (r, k) => h('tr', { class: 'part-row', 'data-row': String(k) },
        h('td', {}, text(r[0], (v) => edit(setRow(M, k, [v.trim(), r[1]])), 'mono part-row-in')),
        h('td', {}, text(r[1], (v) => edit(setRow(M, k, [r[0], v.trim()])), 'mono part-row-out')),
        h('td', {}, readOnly ? null : h('button', { type: 'button', class: 'asm-btn part-row-remove', title: 'Remove this row', onclick: () => edit(setRow(M, k, null)) }, '✕')));
      behaviour.push(h('table', { class: 'part-table' },
        h('tr', {}, h('th', { 'data-no-i18n': '' }, (b.inputs ?? []).join(' ')), h('th', { 'data-no-i18n': '' }, (b.outputs ?? []).join(' ')), h('th', {})),
        ...(b.rows ?? []).map(row)),
      readOnly ? null : h('button', { type: 'button', class: 'asm-btn asm-wide part-row-add', title: 'Add a row: its inputs (0, 1, - for either), its outputs (0, 1)', onclick: () => edit(setRow(M, (b.rows ?? []).length, ['-'.repeat((b.inputs ?? []).length), '0'.repeat((b.outputs ?? []).length)])) }, '+ Row'));
    }
    props.replaceChildren(
      h('section', { class: 'asm-section part-pin-section' }, h('h3', {}, `Pin ${sel}`), field('Name', pinName), field('Direction', pinDir)),
      h('section', { class: 'asm-section part-identity' }, h('h3', {}, 'Identity'), ...ident, field('Footprint', fp), field('Family', family)),
      h('section', { class: 'asm-section part-behaviour' }, h('h3', {}, 'Behaviour'), ...behaviour.filter(Boolean)));
    // (its id, its file's name: shown, not edited)
    props.querySelector('.part-identity h3').title = `${M.id}.silinx-part.json`;
  }

  function render() {
    if (destroyed) return;
    drawCanvas();
    drawProps();
    const c = draftCounts(M);
    setStatus([{ text: `${c.pins} pin(s) · ${c.inputs} input(s) · ${c.outputs} output(s)${M.behaviour?.kind === 'table' ? ` · ${c.rows} row(s)` : ''}`, cls: 'asm-info' }]);
  }
  function selectPin(n) { sel = n; render(); }
  const check = () => draftProblems(M);
  function edit(next) {
    if (readOnly) return;
    M = next;
    hist.splice(hi + 1);
    hist.push(JSON.stringify(M));
    hi = hist.length - 1;
    render();
    opts.onChange?.(M);
    opts.onProblems?.(check());
  }
  const restore = (k) => { hi = k; M = JSON.parse(hist[hi]); render(); opts.onChange?.(M); opts.onProblems?.(check()); };

  render();
  opts.onProblems?.(check());
  return {
    getModel: () => JSON.parse(JSON.stringify(M)),
    setModel(m) { M = JSON.parse(JSON.stringify(m)); hist.splice(0, hist.length, JSON.stringify(M)); hi = 0; render(); opts.onProblems?.(check()); },
    undo: () => { if (hi > 0) restore(hi - 1); },
    redo: () => { if (hi < hist.length - 1) restore(hi + 1); },
    canUndo: () => !readOnly && hi > 0,
    canRedo: () => !readOnly && hi < hist.length - 1,
    check, selectPin, readOnly: () => readOnly,
    destroy() { destroyed = true; container.innerHTML = ''; },
    get destroyed() { return destroyed; },
  };
}
