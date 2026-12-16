// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The Part editor (#6394, phase 4): a part package (parts/<id>.silinx-part.json, core/part-check.js) edited as a
// document. Its canvas: the footprint seen from above, its pins (a click selects one: its name and direction in the
// Properties panel); its Properties panel: the selected pin, the part (name, number, footprint, family, where it comes
// from) and its behaviour (drawn only, or a truth table: its rows, its delay), each edit a pure one of
// core/part-edit.js. No hint line: its counts in its status line; its problems (core/part-edit.js draftProblems, after
// every change) and Check's go to the console (#2718). ⋮ ▸ Edit as JSON… opens the package's text. Its bit tools (#6394
// phase 4b: an LED, a display, a switch, a button, a text, a potentiometer) place a bit with a click on the canvas,
// dragged then to its place, its fields in the panel (web/js/part-editor-bits.js); its Tests section its steps and
// what each got (the part run as an import runs it). Its behaviour may be a state machine or a module of HDL (#6394 phase
// 4c: web/js/part-editor-logic.js), checked as an import checks it (compiled, run within its budget: core/part-package.js
// partProblem, once the draft passes the reader); its drawing imported (⋮ ▸ Import Drawing…: an SVG, rebuilt by the
// reader); Try it runs the part alone: a click on an input pin changes its level, its outputs shown.
//
//   const ed = mountPartEditor(container, { model, onChange(model), onProblems(diags), onCheck(diags), onJson(), onMessage(text), readOnly, banner });
//   ed.getModel(); ed.setModel(m); ed.undo(); ed.redo(); ed.canUndo(); ed.canRedo(); ed.check(); ed.selectPin(n); ed.destroy();
import { h } from './ui.js';
import { sv } from './dom.js';
import { statusLine } from './status-line.js';
import { simInputControls } from './sim-panel.js';
import { toolWide, toolIcon } from './editor-icons.js';
import { pressTool } from './editor-tools.js';
import { bitMark, bitSection, testsSection } from './part-editor-bits.js';
import { addBit, moveBit } from '/core/part-edit-bits.js';
import { fsmFields, hdlFields } from './part-editor-logic.js';
import { setDrawing } from '/core/part-edit-logic.js';
import { cleanSvg } from '/core/skin-svg.js';
import { mountSideFold } from './side-fold.js';
import { panelToggle, PROPS_KEY } from './narrow.js';
import { foldPanel, mountTryDock, tryBtn, tryPanel, trySides } from './try-panel.js';
import { t } from './i18n.js';
import { toolbarMenu } from './toolbar-menu.js';
import { pinPlaces, FOOTPRINTS, newDraft, setIdentity, setFootprint, setPin, setBehaviourKind, setRow, setDelay, draftProblems, draftCounts } from '/core/part-edit.js';

const P = 28;   // (a grid step on the canvas, px)
const DIRS = [['in', 'Input'], ['out', 'Output'], ['inout', 'Input and output'], ['vcc', 'Supply (VCC)'], ['gnd', 'Ground (GND)'], ['passive', 'Passive'], ['nc', 'Not connected']];
const IDENTITY = [['name', 'Name'], ['number', 'Part number'], ['description', 'Description'], ['category', 'Category'], ['source', 'Source'], ['author', 'Author'], ['licence', 'Licence']];

export function mountPartEditor(container, opts = {}) {
  let M = JSON.parse(JSON.stringify(opts.model || newDraft()));
  let sel = M.pins?.[0]?.n ?? 1, selBit = null, tool = 'select', drag = null;
  let results = null, resultsOf = null;   // (the tests' outcome, and the draft it is of)
  const readOnly = !!opts.readOnly;
  const hist = [JSON.stringify(M)];
  let hi = 0, destroyed = false;

  container.innerHTML = '';
  const root = h('div', { class: 'asm-editor part-editor', tabindex: '0' });
  container.append(root);
  // ---------------------------------------------------------------- toolbar
  // (its drawing, #6394 phase 4c: an SVG file picked, its text the draft's, rebuilt by the reader when it is checked and shown)
  const pick = h('input', { type: 'file', accept: '.svg,image/svg+xml', hidden: true, 'data-field': 'part-drawing-file' });
  pick.addEventListener('change', async () => {
    const f = pick.files?.[0];
    pick.value = '';
    if (!f) return;
    if (f.size > 16384) { opts.onMessage?.(`the drawing '${f.name.slice(0, 60)}' is over 16 KB`); return; }
    edit(setDrawing(M, await f.text()));
  });
  const item = (label, title, onclick, cls) => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  const more = toolbarMenu([item('Edit as JSON…', 'The part\'s package as its .silinx-part.json holds it, to read or change as text', () => opts.onJson?.(), 'part-json'),
    item('Import Drawing…', 'Its body seen from above: an SVG of shapes only (no text, image, script or link), at most 16 KB', () => pick.click(), 'part-drawing-import'),
    item('Remove Drawing', 'Its body drawn plain again', () => edit(setDrawing(M, null)), 'part-drawing-remove')], { title: 'More', btnClass: 'asm-btn' });
  // (the select arrow first, the default; each bit's add tool, #3971)
  const BIT_TOOLS = [['led', 'LED'], ['seg7', 'Display'], ['switch', 'Slide switch'], ['button', 'Button'], ['text', 'Text'], ['pot', 'Potentiometer'], ['serial', 'Serial display']];
  const tools = { select: toolIcon('select', 'select', 'Select a pin or a bit, drag a bit to move it', () => setTool('select'), 'part-tool'),
    ...Object.fromEntries(BIT_TOOLS.map(([k, l]) => [k, h('button', { type: 'button', class: 'asm-btn asm-wide part-tool', 'data-tool': k, title: `Add ${l === 'LED' ? 'an LED' : `a ${l.toLowerCase()}`}: click its place on the part`, onclick: () => setTool(k) }, l)])) };
  const toolbar = h('div', { class: 'asm-toolbar' },
    ...(readOnly ? [] : [...Object.values(tools), h('span', { class: 'asm-sep' })]),
    toolWide('sim', 'Try it', 'Try the part alone: click an input pin to change its level, its outputs show theirs', () => toggleTry(), 'part-try'),
    toolWide('check', 'Check', 'Check the part: its pins, its footprint, its behaviour, as an import checks it', () => opts.onCheck?.(check()), 'part-check'),
    h('span', { class: 'asm-spacer' }),
    // (its Properties over the canvas on a narrow screen, as every editor's side panel, #8598)
    h('div', { class: 'asm-group' }, panelToggle(root, h('button', { type: 'button', class: 'asm-btn asm-wide part-props-btn', title: 'Show / hide the properties panel' }, '☰ Properties'), { key: PROPS_KEY })),
    ...(readOnly ? [] : [more.el, pick]), ...(opts.banner ? [opts.banner] : []));
  // ---------------------------------------------------------------- canvas and side panel
  const svg = sv('svg', { class: 'asm-canvas part-canvas' });
  // (Try it's panel below the part, #8138: web/js/try-panel.js; its body the inputs, a click on one's button toggling it
  // as on its pin, #8214, and the outputs' levels)
  const tryIns = h('span', { class: 'mono part-try-ins' }), tryOuts = h('span', { class: 'mono part-try-outs', 'data-no-i18n': '' });
  const tp = tryPanel({ close: () => { if (trying) toggleTry(); }, cls: 'part-try-panel', tools: [
    tryBtn('Reset', 'Every input back to 0', () => { if (!trying) return; for (const k of Object.keys(trying.levels)) trying.levels[k] = '0'; stepTry(); }, 'asm-small part-try-reset')],
  body: [h('div', { class: 'try-row' }, h('b', {}, 'Inputs:'), tryIns), h('div', { class: 'try-row' }, h('b', {}, 'Outputs:'), tryOuts)] });
  const canvas = h('div', { class: 'asm-main' }, h('div', { class: 'asm-canvas-wrap' }, svg), tp.panel);
  const tryDock = mountTryDock({ main: canvas, panel: tp.panel, bar: tp.bar, kind: 'part', size: 0.22 });
  const props = h('div', { class: 'part-props' });
  const side = h('aside', { class: 'asm-side' }, h('div', { class: 'asm-cap' }, 'Properties'), props);
  const fold = mountSideFold({ root, side, key: 'silinx.part.props.folded' });
  // (collapsed while it is tried out, and disabled: an edit ends trying it, #8138)
  const sides = trySides(() => [foldPanel(side, { root, cls: 'props-folded', setFolded: fold.setFolded }, false)], { root });
  let wasTrying = false;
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
    // (its drawing over its body: only what the reader rebuilt, as an image, #6394)
    let art = null;
    try { art = M.drawing ? cleanSvg(M.drawing, { what: 'a part\'s drawing' }).svg : null; } catch { /* refused: the check says why */ }
    if (art) {
      const box = places.dip ? { x: (x0 - 0.45) * P, y: (y0 + 0.35) * P, width: (x1 - x0 + 0.9) * P, height: (y1 - y0 - 0.7) * P } : { x: (x0 - 0.5) * P, y: (y0 - 0.5) * P, width: (x1 - x0 + 1) * P, height: (y1 - y0 + 1) * P };
      g.append(sv('image', { href: `data:image/svg+xml,${encodeURIComponent(art)}`, ...box, preserveAspectRatio: 'xMidYMid meet', class: 'part-drawing' }));
    }
    // (its number on a DIP's body; above a header's, its pins on its body)
    g.append(sv('text', { x: ((x0 + x1) / 2) * P, y: places.dip ? ((y0 + y1) / 2) * P + 5 : (y0 - 0.75) * P, 'text-anchor': 'middle', class: `part-number${places.dip ? '' : ' above'}`, 'data-no-i18n': 'true' }, M.number ?? ''));
    for (const q of all) {
      const p = M.pins?.find((x) => x.n === q.n);
      // (a DIP's lower row, pin 1's, its numbers and names below it; its upper row's above; a header's below)
      const below = places.dip ? q.dy === y1 : true;
      // (while trying it: its level, an input's set, an output's got)
      const lv = trying && p ? (p.dir === 'in' ? trying.levels[p.name] : p.dir === 'out' ? trying.outs?.[p.name] : null) : null;
      const pin = sv('g', { class: `part-pin${q.n === sel && !selBit && !trying ? ' sel' : ''}${p ? ` dir-${p.dir}` : ' nc'}${lv ? ` lv-${lv.toLowerCase()}` : ''}`, 'data-pin': String(q.n) },
        sv('circle', { cx: q.dx * P, cy: q.dy * P, r: P * 0.28 }),
        sv('text', { x: q.dx * P, y: q.dy * P + (below ? P * 0.95 : -P * 0.6), 'text-anchor': 'middle', class: 'part-pin-n', 'data-no-i18n': 'true' }, String(q.n)),
        sv('text', { x: q.dx * P, y: q.dy * P + (below ? P * 1.45 : -P * 1.1), 'text-anchor': 'middle', class: 'part-pin-name', 'data-no-i18n': 'true' }, p?.name ?? ''));
      pin.addEventListener('click', () => selectPin(q.n));   // (a listener: sv sets attributes, and the page runs no inline handler)
      g.append(pin);
    }
    // (its bits, at their places)
    for (const b of M.bits ?? []) if (Array.isArray(b.at)) g.append(bitMark(b, P, b.name === selBit));
    svg.append(g);
    // (at its own size, centred: not enlarged to the window; its bits' places within)
    const bx = (M.bits ?? []).filter((b) => Array.isArray(b.at)).map((b) => b.at[0]), by = (M.bits ?? []).filter((b) => Array.isArray(b.at)).map((b) => b.at[1]);
    const [lx, ly] = [Math.min(x0, ...bx), Math.min(y0, ...by)];
    g.setAttribute('transform', `translate(${(1.5 - lx) * P},${(1.8 - ly) * P})`);
    const [w, hh] = [(Math.max(x1, ...bx) - lx + 3) * P, (Math.max(y1, ...by) - ly + 3.6) * P];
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
    const kind = select([['drawn', 'Drawn only'], ['table', 'Truth table'], ['fsm', 'State machine'], ['hdl', 'Module of HDL']], b.kind, (v) => edit(setBehaviourKind(M, v)), 'part-kind');
    const behaviour = [field('Behaviour', kind)];
    // (a state machine's, a module's fields, #6394 phase 4c)
    if (b.kind === 'fsm') behaviour.push(...fsmFields({ M: () => M, edit, ui: { field, text, select, readOnly }, onBad: (why) => opts.onMessage?.(why) }));
    if (b.kind === 'hdl') behaviour.push(...hdlFields({ M: () => M, edit, ui: { field, text, select, readOnly } }));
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
    const ui = { field, text, select, readOnly };
    const bit = selBit && (M.bits ?? []).find((x) => x.name === selBit);
    props.replaceChildren(
      bit ? bitSection(bit, { M: () => M, edit: (next, keep) => { selBit = keep; edit(next); }, ui })
        : h('section', { class: 'asm-section part-pin-section' }, h('h3', {}, `Pin ${sel}`), field('Name', pinName), field('Direction', pinDir)),
      h('section', { class: 'asm-section part-identity' }, h('h3', {}, 'Identity'), ...ident, field('Footprint', fp), field('Family', family)),
      h('section', { class: 'asm-section part-behaviour' }, h('h3', {}, 'Behaviour'), ...behaviour.filter(Boolean)),
      testsSection({ M: () => M, edit, ui, results: resultsOf === JSON.stringify(M) ? results : null, onBad: (why) => opts.onMessage?.(why) }));
    runTests();
    // (its id, its file's name: shown, not edited)
    props.querySelector('.part-identity h3').title = `${M.id}.silinx-part.json`;
  }

  function render() {
    if (destroyed) return;
    drawCanvas();
    drawProps();
    const c = draftCounts(M);
    setStatus([{ text: `${c.pins} pin(s) · ${c.inputs} input(s) · ${c.outputs} output(s)${M.behaviour?.kind === 'table' ? ` · ${c.rows} row(s)` : ''}`, cls: 'asm-info' },
      ...(trying ? [{ text: 'Trying it', cls: 'asm-info part-trying-note' }] : [])]);
    root.classList.toggle('part-trying', !!trying);
    if (!!trying !== wasTrying) { wasTrying = !!trying; if (trying) { tryDock.bottom(); sides.start(); } else sides.end(); }
    tp.panel.hidden = !trying;
    if (trying) {
      const lv = (o) => Object.entries(o ?? {}).map(([k, v]) => `${k}=${v}`).join('  ') || t('none');
      const el = Object.keys(trying.levels).length ? tryControls() : null;
      if (!el) tryIns.textContent = t('none'); else if (tryIns.firstChild !== el) tryIns.replaceChildren(el);
      tryOuts.textContent = lv(trying.outs);
    }
    deepCheck();
  }
  // ---- Try it (#6394 phase 4c): the part run alone, its inputs' levels set by clicks (0 at first), its outputs shown
  let trying = null;
  async function toggleTry() {
    if (trying) { trying = null; render(); return; }
    const why = check().find((d) => d.severity === 'error');
    if (why) { opts.onMessage?.(`it cannot be tried: ${why.message}`); return; }
    const [C, K] = await Promise.all([import('/core/part-check.js'), import('/core/part-package.js')]);
    let step;
    try { step = K.partStepper(C.checkPart(M)); } catch (e) { opts.onMessage?.(`it cannot be tried: ${e.message}`); return; }
    trying = { step, levels: Object.fromEntries((M.pins ?? []).filter((p) => p.dir === 'in').map((p) => [p.name, '0'])) };
    stepTry();
  }
  const flipInput = (name) => { trying.levels[name] = trying.levels[name] === '1' ? '0' : '1'; stepTry(); };
  const tryControls = simInputControls({ values: () => ({}), changed: () => {}, inputs: () => Object.keys(trying?.levels ?? {}).map((name) => ({
    name, width: 1, text: () => trying.levels[name], on: () => trying.levels[name] === '1', toggle: () => flipInput(name) })) });
  function stepTry() {
    try { trying.outs = trying.step(trying.levels); } catch (e) { opts.onMessage?.(`it stopped: ${e.message}`); trying = null; }
    render();
  }
  // ---- the deeper check of a state machine or a module (#6394 phase 4c): compiled, its ports, run within its budget
  let deep = { key: null, why: null };
  function deepCheck() {
    const key = JSON.stringify(M), k = M.behaviour?.kind;
    if ((k !== 'fsm' && k !== 'hdl') || deep.key === key || draftProblems(M).some((d) => d.severity === 'error')) return;
    deep = { key, why: null };
    Promise.all([import('/core/part-check.js'), import('/core/part-package.js')]).then(([C, K]) => {
      if (deep.key !== key || destroyed) return;
      deep.why = K.partProblem(C.checkPart(JSON.parse(key)));
      if (deep.why) opts.onProblems?.(check());
    });
  }
  function selectPin(n) {
    // (while trying it: an input's level changed)
    if (trying) { const p = M.pins?.find((x) => x.n === n); if (p?.dir === 'in') flipInput(p.name); return; }
    sel = n; selBit = null; props.scrollTop = side.scrollTop = 0; render();
  }
  function setTool(t) { tool = t; pressTool(tools, t, svg, 'part-adding'); }
  // the tests run (a draft that passes the check: as an import runs them; core/part-package.js loaded then), their
  // outcome shown in the Tests section
  function runTests() {
    const key = JSON.stringify(M);
    if (!M.tests?.length || resultsOf === key || check().some((d) => d.severity === 'error')) return;
    resultsOf = key; results = null;
    Promise.all([import('/core/part-check.js'), import('/core/part-package.js')]).then(([C, K]) => {
      if (resultsOf !== key || destroyed) return;
      try { results = K.partTests(C.checkPart(JSON.parse(key))) ?? { failed: [] }; } catch (e) { results = { failed: [`step 1: it cannot run: ${e.message}`] }; }
      drawProps();
    });
  }
  // a pointer's place on the canvas in steps of the grid from pin 1
  const gridAt = (e) => {
    const g = svg.firstChild, pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(g.getScreenCTM().inverse());
    return [q.x / P, q.y / P];
  };
  svg.addEventListener('pointerdown', (e) => {
    if (readOnly || !svg.firstChild || trying) return;
    if (tool !== 'select') { const r = addBit(M, tool, gridAt(e)); selBit = r.name; props.scrollTop = side.scrollTop = 0; setTool('select'); edit(r.draft); return; }
    const b = e.target.closest?.('[data-bit]');
    if (!b) return;
    if (selBit !== b.dataset.bit) props.scrollTop = side.scrollTop = 0;   // (its section at the panel's top, in sight)
    selBit = b.dataset.bit;
    drag = { name: selBit, from: gridAt(e), at: [...(M.bits.find((x) => x.name === selBit).at)], moved: false };
    try { svg.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
    render();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = gridAt(e);
    const at = [drag.at[0] + x - drag.from[0], drag.at[1] + y - drag.from[1]];
    drag.moved = true;
    drag.last = moveBit(M, drag.name, at);
    const g = svg.querySelector(`[data-bit="${CSS.escape(drag.name)}"]`), b = drag.last.bits.find((x2) => x2.name === drag.name);
    g?.setAttribute('transform', `translate(${(b.at[0] - drag.at[0]) * P},${(b.at[1] - drag.at[1]) * P})`);
  });
  svg.addEventListener('pointerup', () => { const d = drag; drag = null; if (d?.moved && d.last) edit(d.last); });
  const check = () => { const d = draftProblems(M); return deep.key === JSON.stringify(M) && deep.why ? [...d, { severity: 'error', message: deep.why }] : d; };
  function edit(next) {
    if (readOnly) return;
    trying = null;   // (an edit ends trying it)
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
    destroy() { destroyed = true; tryDock.destroy(); container.innerHTML = ''; },
    get destroyed() { return destroyed; },
  };
}
