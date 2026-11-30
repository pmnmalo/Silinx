// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The Part editor's bits and tests (#6394, phase 4b; web/js/part-editor.js mounts them): a bit drawn on the canvas as
// a small mark of its kind at its place (an LED's dot in its colour, a display's digit, a switch's lever, a button's
// cap, a text's screen, a potentiometer's knob, a serial display's screen), its section of the Properties panel (its name, its pins chosen among
// the part's, its colour, its texts, its resistance, a serial display's baud rate and size), and the Tests section (a step a row: its inputs set, its outputs
// expected, "A=1 B=0", and what it got when the part was run: core/part-bits.js runPartTests).
import { h } from './ui.js';
import { sv } from './dom.js';
import { setBit, removeBit, parseLevels, formatLevels, setTestStep } from '/core/part-edit-bits.js';
import { BAUDS } from '/core/uart.js';

const COLORS = [['red', 'Red'], ['green', 'Green'], ['yellow', 'Yellow'], ['blue', 'Blue'], ['white', 'White']];
const SEGS = 'abcdefg';

/** A bit's mark on the canvas (P: a grid step in px, pin 1 at 0, 0), its group data-bit its name. */
export function bitMark(b, P, selected) {
  const x = b.at[0] * P, y = b.at[1] * P;
  const g = sv('g', { class: `part-bit kind-${b.kind}${selected ? ' sel' : ''}`, 'data-bit': b.name });
  const r = P * 0.32;
  if (b.kind === 'led') g.append(sv('circle', { cx: x, cy: y, r, class: `part-bit-led circ-led-${b.color}` }));
  else if (b.kind === 'seg7') g.append(sv('rect', { x: x - r, y: y - r * 1.4, width: 2 * r, height: 2.8 * r, rx: 2, class: 'part-bit-box' }), sv('text', { x, y: y + 5, 'text-anchor': 'middle', class: 'part-bit-label', 'data-no-i18n': 'true' }, '8'));
  else if (b.kind === 'switch') g.append(sv('rect', { x: x - r * 1.3, y: y - r * 0.6, width: 2.6 * r, height: 1.2 * r, rx: 2, class: 'part-bit-box' }), sv('rect', { x: x - r * 1.2, y: y - r * 0.5, width: r, height: r, rx: 1, class: 'part-bit-knob' }));
  else if (b.kind === 'button') g.append(sv('circle', { cx: x, cy: y, r, class: 'part-bit-knob' }));
  else if (b.kind === 'text') g.append(sv('rect', { x: x - r * 1.6, y: y - r * 0.7, width: 3.2 * r, height: 1.4 * r, rx: 2, class: 'part-bit-box' }), sv('text', { x, y: y + 4, 'text-anchor': 'middle', class: 'part-bit-label', 'data-no-i18n': 'true' }, 'Aa'));
  else if (b.kind === 'serial') g.append(sv('rect', { x: x - r * 2.4, y: y - r * 0.9, width: 4.8 * r, height: 1.8 * r, rx: 2, class: 'part-bit-box' }), sv('text', { x, y: y + 4, 'text-anchor': 'middle', class: 'part-bit-label', 'data-no-i18n': 'true' }, '>_'));
  else g.append(sv('circle', { cx: x, cy: y, r, class: 'part-bit-box' }), sv('path', { d: `M${x},${y}L${x + r * 0.7},${y - r * 0.7}`, class: 'part-bit-line' }));
  g.append(sv('text', { x, y: y - r * 1.7, 'text-anchor': 'middle', class: 'part-pin-n', 'data-no-i18n': 'true' }, b.name));
  return g;
}

/** The selected bit's section of the Properties panel: its fields by its kind, each change an edit (`ui`: { field,
 *  text, select, readOnly }; `M()` the draft; `edit(draft, keep)`, keep the bit's name to select after). */
export function bitSection(b, { M, edit, ui }) {
  const { field, text, select, readOnly } = ui;
  const pins = [['', '—'], ...(M().pins ?? []).map((p) => [p.name, `${p.n} ${p.name}`])];
  const pinSel = (value, onChange, cls) => select(pins, value ?? '', onChange, cls);
  const set = (f) => edit(setBit(M(), b.name, f), f.name ?? b.name);
  const fields = [field('Name', text(b.name, (v) => set({ name: v.trim() }), 'part-bit-name'))];
  if (b.kind === 'led') {
    fields.push(field('Anode', pinSel(b.anode, (v) => set({ anode: v }), 'part-bit-anode')), field('Cathode', pinSel(b.cathode, (v) => set({ cathode: v }), 'part-bit-cathode')),
      field('Colour', select(COLORS, b.color, (v) => set({ color: v }), 'part-bit-color')));
  } else if (b.kind === 'seg7') {
    for (let k = 0; k < 7; k++) fields.push(field(`Segment ${SEGS[k]}`, pinSel(b.segments?.[k], (v) => { const s = [...(b.segments ?? [])]; s[k] = v; set({ segments: s }); }, `part-bit-seg-${SEGS[k]}`)));
    fields.push(field('Common', pinSel(b.common, (v) => set({ common: v }), 'part-bit-common')),
      field('Common to', select([['cathode', 'Cathode'], ['anode', 'Anode']], b.type, (v) => set({ type: v }), 'part-bit-type')));
  } else if (b.kind === 'switch' || b.kind === 'button') fields.push(field('Pin', pinSel(b.pin, (v) => set({ pin: v }), 'part-bit-pin')));
  else if (b.kind === 'text') {
    fields.push(field('Pins', text((b.pins ?? []).join(' '), (v) => set({ pins: v.split(/[\s,]+/).filter(Boolean) }), 'part-bit-pins')));
    const area = h('textarea', { class: 'asm-input mono part-bit-texts', rows: '4', readOnly, spellcheck: 'false', 'data-no-i18n': '', title: 'A line each: its pins\' levels, = and its text (01=OPEN)' });
    area.value = Object.entries(b.texts ?? {}).map(([k, v]) => `${k}=${v}`).join('\n');
    area.addEventListener('change', () => set({ texts: Object.fromEntries(area.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf('='); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })) }));
    fields.push(field('Texts', area));
  } else if (b.kind === 'serial') {
    // (a serial display, #6504: its pin, its baud rate, its lines and columns)
    fields.push(field('Pin', pinSel(b.pin, (v) => set({ pin: v }), 'part-bit-pin')),
      field('Baud rate', select(BAUDS.map((v) => [String(v), String(v)]), String(b.baud), (v) => set({ baud: Number(v) }), 'part-bit-baud')),
      field('Lines', select([['1', '1'], ['2', '2']], String(b.rows), (v) => set({ rows: Number(v) }), 'part-bit-rows')),
      field('Columns', text(String(b.cols ?? ''), (v) => set({ cols: Number(v) }), 'part-bit-cols')));
  } else {
    fields.push(field('End 1', pinSel(b.ends?.[0], (v) => set({ ends: [v, b.ends?.[1] ?? ''] }), 'part-bit-end1')), field('Wiper', pinSel(b.wiper, (v) => set({ wiper: v }), 'part-bit-wiper')),
      field('End 2', pinSel(b.ends?.[1], (v) => set({ ends: [b.ends?.[0] ?? '', v] }), 'part-bit-end2')),
      field('Resistance (Ω)', text(String(b.ohms ?? ''), (v) => set({ ohms: Number(v) }), 'part-bit-ohms')));
  }
  return h('section', { class: 'asm-section part-bit-section' }, h('h3', { 'data-no-i18n': '' }, `Bit ${b.name}`)   /* (the same word in Portuguese) */, ...fields,
    readOnly ? null : h('button', { type: 'button', class: 'asm-btn asm-wide part-bit-remove', title: 'Remove this bit from the part', onclick: () => edit(removeBit(M(), b.name), null) }, 'Remove Bit'));
}

/** The Tests section: its steps, each its inputs set and its outputs expected ("A=1 B=0") and what it got (`results`:
 *  a step's failure by its number, or null while they run; `bad`: the text of a field that is not levels). */
export function testsSection({ M, edit, ui, results, onBad }) {
  const { text, readOnly } = ui;
  const steps = M().tests ?? [];
  const levels = (s, onChange) => text(formatLevels(s), (v) => { try { onChange(parseLevels(v)); } catch (e) { onBad(e.message); } }, 'mono');
  const outcome = (k) => {
    if (!results) return h('td', { class: 'part-test-run' }, '…');
    const f = results.failed.find((x) => x.startsWith(`step ${k + 1}:`));
    return f ? h('td', { class: 'part-test-run fail', title: f, 'data-no-i18n': '' }, '✗') : h('td', { class: 'part-test-run pass' }, '✓');
  };
  const rows = steps.map((t, k) => h('tr', { class: 'part-test', 'data-step': String(k) },
    h('td', { class: 'part-test-n', 'data-no-i18n': '' }, String(k + 1)),
    h('td', {}, levels(t.set, (v) => edit(setTestStep(M(), k, { set: v, expect: t.expect })))),
    h('td', {}, levels(t.expect, (v) => edit(setTestStep(M(), k, { set: t.set, expect: v })))),
    outcome(k),
    h('td', {}, readOnly ? null : h('button', { type: 'button', class: 'asm-btn part-test-remove', title: 'Remove this step', onclick: () => edit(setTestStep(M(), k, null)) }, '✕'))));
  return h('section', { class: 'asm-section part-tests' }, h('h3', {}, 'Tests'),
    steps.length ? h('table', { class: 'part-table part-test-table' }, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Set'), h('th', {}, 'Expect'), h('th', {}), h('th', {})), ...rows) : null,
    readOnly ? null : h('button', { type: 'button', class: 'asm-btn asm-wide part-test-add', title: 'Add a step: the inputs it sets, then the outputs it expects (A=1 B=0)', onclick: () => edit(setTestStep(M(), steps.length, { set: {}, expect: {} })) }, '+ Step'));
}
