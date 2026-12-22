// A Simulate run's triggers set (#5497: core/bench-trigger.js): the dialog of the simulation view's Triggers… button
// (web/js/bench-sim-view.js), a row a trigger, its kind, the signal it watches of those the run has (`signals`:
// core/bench-trigger.js triggerSignals) and what it waits for; a value a byte or an address as it is written, 0x41, 65 or
// 'A' (none: any).
import { h, dialog } from './ui.js';
import { triggersRefusal, triggerOf, readByte } from '/core/bench-trigger-list.js';

const KINDS = [['edge', 'Edge'], ['uart', 'UART byte'], ['spi', 'SPI transfer'], ['i2c', 'I²C transfer']];
const EDGES = [['rising', 'Rising'], ['falling', 'Falling'], ['any', 'Any edge']];
const DIRS = [['', 'Read or write'], ['read', 'Read'], ['write', 'Write']];
const VALUES = { edge: [], uart: [['byte', 'Byte']], spi: [['mosi', 'MOSI'], ['miso', 'MISO']], i2c: [['addr', 'Address'], ['byte', 'Data byte']] };
// the signals a kind watches: an edge's the cables' wires, then the pins
const watchable = (s, kind) => (kind === 'edge' ? [...s.wires, ...s.pins] : s[kind]);
const hex = v => (v == null ? '' : `0x${v.toString(16).toUpperCase().padStart(2, '0')}`);

/** The triggers `list` changed by the user, of a run with `signals`: the new list, or null (Cancel). */
export async function triggersDialog(list, signals) {
  const rows = h('div', { class: 'sys-trigs' }), none = h('div', { class: 'sys-trig-none' }, 'No trigger: the run stops at its time.');
  const why = h('div', { class: 'dlg-err', hidden: true });
  const select = (cls, title, options, value) => h('select', { class: cls, title }, ...options.map(([v, label, raw]) => h('option', { value: v, selected: v === value, ...(raw ? { 'data-no-i18n': '' } : {}) }, label)));
  const shown = () => { none.hidden = !!rows.children.length; };
  // a trigger's row, made again when its kind changes
  function row(x) {
    // (one watched that this run does not have, a cable of a device not run: kept)
    const names = [...new Set([...watchable(signals, x.kind), ...(x.on ? [x.on] : [])])];
    const kind = select('sys-trig-kind', 'What stops the run', KINDS, x.kind);
    const el = h('div', { class: 'sys-trig' }, kind, select('sys-trig-on', 'The signal it watches', names.map(n => [n, n, true]), x.on),
      ...(x.kind === 'edge' ? [select('sys-trig-edge', 'The edge', EDGES, x.edge ?? 'rising')] : []),
      ...(x.kind === 'i2c' ? [select('sys-trig-dir', 'Read or write', DIRS, x.dir ?? '')] : []),
      ...VALUES[x.kind].map(([k, label]) => h('label', { class: 'sys-trig-value' }, h('span', {}, label), h('input', { type: 'text', 'data-field': k, value: hex(x[k]), placeholder: 'any value', title: 'A value as 0x41, 65 or \'A\'; empty: any', spellcheck: 'false' }))),
      h('button', { type: 'button', class: 'asm-btn sys-trig-del', title: 'Remove the trigger', 'aria-label': 'Remove the trigger', onclick: () => { el.remove(); shown(); } }, '✕'));
    kind.addEventListener('change', () => { const next = row({ kind: kind.value }); el.replaceWith(next); next.querySelector('.sys-trig-kind').focus(); });
    return el;
  }
  // the rows read: the triggers (a value that is none: NaN, refused by core's check)
  const read = () => [...rows.children].map(el => {
    const val = c => el.querySelector(c)?.value, x = { kind: val('.sys-trig-kind'), on: val('.sys-trig-on') };
    if (x.kind === 'edge') x.edge = val('.sys-trig-edge');
    if (val('.sys-trig-dir')) x.dir = val('.sys-trig-dir');
    for (const i of el.querySelectorAll('input')) if (i.value.trim()) x[i.dataset.field] = readByte(i.value);
    return x;
  });
  const check = () => { why.textContent = triggersRefusal(read()) ?? ''; why.hidden = !why.textContent; return why.hidden; };
  rows.append(...list.map(row));
  shown();
  const add = h('button', { type: 'button', class: 'asm-btn sys-trig-add', onclick: () => { rows.append(row({ kind: signals.uart.length ? 'uart' : 'edge' })); shown(); } }, 'Add Trigger');
  const body = h('div', { class: 'sys-trig-dlg' }, none, rows, add, why);
  const ok = await dialog({ title: 'Triggers', body, buttons: [{ label: 'OK', primary: true, value: true, validate: check }, { label: 'Cancel', value: null }] });
  return ok ? read().map(triggerOf) : null;
}
