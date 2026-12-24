// A stopped processor's debugger in a System's views (#6609, #6627: Simulate's, web/js/bench-sim-view.js, and the System
// Emulator's, web/js/bench-emu-view.js): its steps' buttons (shown only while one is stopped), each processor's
// registers, its call stack (its routines, the innermost first), its instructions around the one it stopped before (a Zynq's
// compiled PS program's, #4690: a step of one, breakpoints by address for the run) and its memory's rows, or a MicroPython program's
// variables (#6619), from a run's report (core/bench-run.js systemReport: its `registers`, its `debug`).
import { h } from './ui.js';
import { nsText } from '/core/bench-expect.js';

/** The steps' buttons (`btn(label, title, onclick, cls)` makes one; `step(mode)` takes one): { buttons, show(on, code) }, `code`:
 *  whether the stopped processor is stepped by instruction too (its report's debug.code, #4690). */
export function stepButtons(btn, step) {
  const buttons = [
    btn('Step Into', 'To the next line, into a call', () => step('into'), 'sys-step'),
    btn('Step Over', 'To the next line, a call run through', () => step('over'), 'sys-step-over'),
    btn('Step Out', 'Until the routine returns', () => step('out'), 'sys-step-out'),
    btn('Run to Cursor', 'Run to the line of the editor\'s cursor', () => step('cursor'), 'sys-run-cursor'),
    btn('Step Instruction', 'To the processor\'s next instruction', () => step('instruction'), 'sys-step-ins'),
  ];
  const show = (on, code = false) => buttons.forEach((b, k) => { b.hidden = !on || (k === 4 && !code); });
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

// the instructions around the one the processor stopped before (`d.code`: core/zynq-ps-code.js's rows): each its breakpoint's
// place (`onBreak(addr, on)` sets or clears one by address: whether it did; none: they are only shown), its address, its
// bytes and its text, under its routine's name, its line where one starts
function codeSection(d, onBreak) {
  const n = x => x.toString(16).toUpperCase().padStart(4, '0');
  const dot = r => {
    if (r.stop === 'line' || !onBreak) return h('span', { class: `sys-ins-bp${r.stop ? ' on' : ''}` });
    const el = h('button', { type: 'button', class: 'sys-ins-bp' });
    const set = on => { el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); el.title = on ? 'Breakpoint (a click clears it)' : 'Set a breakpoint at this instruction, for this run'; };
    let on = r.stop === 'address';
    el.addEventListener('click', async () => { if (await onBreak(r.addr, !on)) { on = !on; set(on); } });
    set(on);
    return el;
  };
  return h('section', { class: 'sys-reg sys-code', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Instructions of ${d.node}`),
    h('div', { class: 'sys-ins-list' }, ...d.code.flatMap(r => [
      r.label ? h('div', { class: 'sys-ins-label', 'data-no-i18n': true }, `${r.label}:`) : null,
      h('div', { class: `sys-ins${r.pc ? ' at' : ''}`, 'data-addr': r.addr, ...(r.pc ? { 'aria-current': 'true' } : {}) }, dot(r),
        h('span', { 'data-no-i18n': true }, h('b', {}, `0x${n(r.addr)}`), ` ${r.word.padEnd(8)} ${r.text}`, r.line ? h('span', { class: 'sys-ins-line' }, ` ${r.file}:${r.line}`) : '')),
    ]).filter(Boolean)));
}

/** The panel's instructions scrolled to the one about to run (`el`: where debugSections' are, once shown). */
export function showCode(el) {
  const list = el.querySelector('.sys-ins-list'), at = list?.querySelector('.sys-ins.at');
  if (at) list.scrollTop += at.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3;
}

/** The stopped processor's call stack, its instructions, and its memory's rows, or its variables (`d`: the report's debug): its
 *  sections; `onBreak`: codeSection's. */
export function debugSections(d, { onBreak = null } = {}) {
  if (!d?.stack) return [];
  const hex2 = b => (b == null ? '--' : b.toString(16).toUpperCase().padStart(2, '0'));
  return [
    h('section', { class: 'sys-reg sys-stack', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Call stack of ${d.node}`),
      ...d.stack.map(f => h('div', { class: 'sys-frame', 'data-no-i18n': true }, h('b', {}, f.routine ?? `0x${f.pc.toString(16)}`), f.file ? ` ${f.file}:${f.line}` : ''))),
    ...(d.code?.length ? [codeSection(d, onBreak)] : []),
    // (a MicroPython program's: its globals, as Python prints them, #6619; a processor's: its memory)
    d.vars ? h('section', { class: 'sys-reg sys-vars', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Variables of ${d.node}`),
      ...d.vars.map(v => h('div', { class: 'sys-var', 'data-no-i18n': true, 'data-var': v.name }, h('b', {}, v.name), ` = ${v.value}`)))
      : h('section', { class: 'sys-reg sys-mem', 'data-node': d.node }, h('div', { class: 'sys-reg-cap' }, `Memory of ${d.node}`),
        ...(d.memory ?? []).map(r => h('div', { class: 'sys-mem-row', 'data-no-i18n': true, 'data-addr': r.addr },
          h('b', {}, `0x${r.addr.toString(16).toUpperCase().padStart(4, '0')}`), ` ${r.bytes.map(hex2).join(' ')}`, r.labels.length ? h('span', { class: 'sys-mem-labels' }, ` ${r.labels.map(l => `${l.name}+${l.at}`).join(' ')}`) : ''))),
  ];
}
