// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The Part editor's state machine and module of HDL (#6394, phase 4c; web/js/part-editor.js mounts them): a state
// machine's fields in the Behaviour section (its delay, clock, reset, encoding and initial state; its states, each its
// outputs "Y=1"; its transitions, each from, to, its condition on the input pins and its outputs), and a module's (its
// language, its module's name, its source). Each change a pure edit of core/part-edit-logic.js.
import { h } from './ui.js';
import { setBehaviour, setState, setTransition } from '/core/part-edit-logic.js';
import { parseLevels, formatLevels } from '/core/part-edit-bits.js';

const ENCODINGS = [['binary', 'Binary'], ['gray', 'Gray'], ['onehot', 'One-hot'], ['enum', 'Enumeration']];

/** A state machine's fields (`ui`: { field, text, select, readOnly }; `M()` the draft; `edit(draft)`; `onBad(why)`: a
 *  text that is not outputs' levels). */
export function fsmFields({ M, edit, ui, onBad }) {
  const { field, text, select, readOnly } = ui;
  const b = M().behaviour, set = (f) => edit(setBehaviour(M(), f));
  const inPins = (M().pins ?? []).filter((p) => p.dir === 'in').map((p) => [p.name, p.name]);
  const names = (b.states ?? []).map((s) => [s.name, s.name]);
  const levels = (o, onChange, cls) => text(formatLevels(o), (v) => { try { onChange(parseLevels(v)); } catch (e) { onBad(e.message); } }, `mono ${cls}`);
  const btn = (label, title, onclick, cls) => (readOnly ? null : h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label));
  const states = h('table', { class: 'part-table part-states' }, h('tr', {}, h('th', {}, 'State'), h('th', {}, 'Outputs'), h('th', {})),
    ...(b.states ?? []).map((s, k) => h('tr', { class: 'part-state', 'data-state': String(k) },
      h('td', {}, text(s.name, (v) => edit(setState(M(), k, { name: v.trim(), outputs: s.outputs })), 'mono part-state-name')),
      h('td', {}, levels(s.outputs, (o) => edit(setState(M(), k, { name: s.name, outputs: o })), 'part-state-out')),
      h('td', {}, btn('✕', 'Remove this state and its transitions', () => edit(setState(M(), k, null)), 'part-state-remove')))));
  const transitions = h('table', { class: 'part-table part-transitions' }, h('tr', {}, h('th', {}, 'From'), h('th', {}, 'To'), h('th', {}, 'Condition'), h('th', {}, 'Outputs'), h('th', {})),
    ...(b.transitions ?? []).map((t, k) => {
      const put = (f) => edit(setTransition(M(), k, { ...t, ...f }));
      return h('tr', { class: 'part-transition', 'data-transition': String(k) },
        h('td', {}, select(names, t.from, (v) => put({ from: v }), 'part-tr-from')), h('td', {}, select(names, t.to, (v) => put({ to: v }), 'part-tr-to')),
        h('td', {}, text(t.cond ?? '', (v) => put({ cond: v.trim() }), 'mono part-tr-cond')), h('td', {}, levels(t.outputs, (o) => put({ outputs: o }), 'part-tr-out')),
        h('td', {}, btn('✕', 'Remove this transition', () => edit(setTransition(M(), k, null)), 'part-tr-remove')));
    }));
  let n = (b.states ?? []).length;
  while ((b.states ?? []).some((s) => s.name === `S${n}`)) n++;
  return [
    field('Delay (ns)', text(String(b.delay ?? ''), (v) => set({ delay: Number(v) }), 'part-delay')),
    field('Clock', select([['', '—'], ...inPins], b.clock ?? '', (v) => set({ clock: v }), 'part-fsm-clock')),
    field('Reset', select([['', '—'], ...inPins], b.reset?.pin ?? '', (v) => set({ reset: { ...b.reset, pin: v } }), 'part-fsm-reset')),
    field('Reset active', select([['high', 'High'], ['low', 'Low']], b.reset?.active ?? 'high', (v) => set({ reset: { ...b.reset, active: v } }), 'part-fsm-active')),
    field('Reset is', select([['true', 'Synchronous'], ['false', 'Asynchronous']], String(b.reset?.sync ?? true), (v) => set({ reset: { ...b.reset, sync: v === 'true' } }), 'part-fsm-sync')),
    field('Encoding', select(ENCODINGS, b.encoding ?? 'binary', (v) => set({ encoding: v === 'binary' ? undefined : v }), 'part-fsm-encoding')),
    field('Initial state', select(names, b.initial, (v) => set({ initial: v }), 'part-fsm-initial')),
    states, btn('+ State', 'Add a state, its outputs as the first one\'s', () => edit(setState(M(), n, { name: `S${n}`, outputs: b.states?.[0]?.outputs ?? {} })), 'asm-wide part-state-add'),
    transitions, btn('+ Transition', 'Add a transition from the first state to the second', () => edit(setTransition(M(), (b.transitions ?? []).length, { from: names[0]?.[0] ?? '', to: names[1]?.[0] ?? names[0]?.[0] ?? '' })), 'asm-wide part-tr-add'),
  ].filter(Boolean);
}

/** A module of HDL's fields: its language, its module's name, its source (a change of the text an edit once it is
 *  left). */
export function hdlFields({ M, edit, ui }) {
  const { field, text, select, readOnly } = ui;
  const b = M().behaviour, set = (f) => edit(setBehaviour(M(), f));
  const area = h('textarea', { class: 'asm-input mono part-hdl-source', rows: '16', readOnly, spellcheck: 'false', 'data-no-i18n': '', title: 'The module\'s text: its ports the pins\' names in lower case, one bit each' });
  area.value = b.source ?? '';
  area.addEventListener('change', () => set({ source: area.value }));
  return [
    field('Delay (ns)', text(String(b.delay ?? ''), (v) => set({ delay: Number(v) }), 'part-delay')),
    field('Language', select([['verilog', 'Verilog'], ['vhdl', 'VHDL']], b.language, (v) => set({ language: v }), 'part-hdl-language')),
    field('Module', text(b.module ?? '', (v) => set({ module: v.trim() }), 'mono part-hdl-module')),
    field('Source', area),
  ];
}
