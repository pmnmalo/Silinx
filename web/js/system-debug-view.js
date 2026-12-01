// A stopped processor's debugger in a System's views (#6609, #6627: Simulate's, web/js/system-sim-view.js, and the System
// Emulator's, web/js/system-emu-view.js): its steps' buttons (shown only while one is stopped), each processor's
// registers, its call stack (its routines, the innermost first) and its memory's rows, or a MicroPython program's
// variables (#6619), from a run's report (core/system-run.js systemReport: its `registers`, its `debug`).
import { h } from './ui.js';
import { nsText } from '/core/system-expect.js';

/** The steps' buttons (`btn(label, title, onclick, cls)` makes one; `step(mode)` takes one): { buttons, show(on) }. */
export function stepButtons(btn, step) {
  const buttons = [
    btn('Step Into', 'To the next line, into a call', () => step('into'), 'sys-step'),
    btn('Step Over', 'To the next line, a call run through', () => step('over'), 'sys-step-over'),
    btn('Step Out', 'Until the routine returns', () => step('out'), 'sys-step-out'),
    btn('Run to Cursor', 'Run to the line of the editor\'s cursor', () => step('cursor'), 'sys-run-cursor'),
  ];
  const show = on => buttons.forEach(b => { b.hidden = !on; });
  show(false);
  return { buttons, show };
}

/** Each processor's registers as the run stopped, a register's value in hexadecimal (#6558): its sections. */
export function registerSections(rep) {
  const hex = (k, v) => `0x${v.toString(16).toUpperCase().padStart(v > 0xffff ? 6 : /^(W|SP|PC|SR$)/.test(k) ? 4 : 2, '0')}`;
  return Object.entries(rep?.registers || {}).map(([id, r]) => h('section', { class: 'sys-reg', 'data-node': id },
    h('div', { class: 'sys-reg-cap' }, `Registers of ${id} at ${nsText(rep.now / 1e3)}`),
    h('div', { class: 'sys-reg-grid' }, ...Object.entries(r).map(([k, v]) => h('span', { class: 'sys-reg-v', 'data-reg': k, 'data-no-i18n': true }, h('b', {}, k), ` ${hex(k, v)}`)))));
}

/** The stopped processor's call stack and its memory's rows, or its variables (`d`: the report's debug): its sections. */
export function debugSections(d) {
  if (!d?.stack) return [];
  const hex2 = b => (b == null ? '--' : b.toString(16).toUpperCase().padStart(2, '0'));
  return [
    h('section', { class: 'sys-reg sys-stack', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Call stack of ${d.node}`),
      ...d.stack.map(f => h('div', { class: 'sys-frame', 'data-no-i18n': true }, h('b', {}, f.routine ?? `0x${f.pc.toString(16)}`), f.file ? ` ${f.file}:${f.line}` : ''))),
    // (a MicroPython program's: its globals, as Python prints them, #6619; a processor's: its memory)
    d.vars ? h('section', { class: 'sys-reg sys-vars', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Variables of ${d.node}`),
      ...d.vars.map(v => h('div', { class: 'sys-var', 'data-no-i18n': true, 'data-var': v.name }, h('b', {}, v.name), ` = ${v.value}`)))
      : h('section', { class: 'sys-reg sys-mem', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Memory of ${d.node}`),
        ...(d.memory ?? []).map(r => h('div', { class: 'sys-mem-row', 'data-no-i18n': true, 'data-addr': r.addr },
          h('b', {}, `0x${r.addr.toString(16).toUpperCase().padStart(4, '0')}`), ` ${r.bytes.map(hex2).join(' ')}`, r.labels.length ? h('span', { class: 'sys-mem-labels' }, ` ${r.labels.map(l => `${l.name}+${l.at}`).join(' ')}`) : ''))),
  ];
}
