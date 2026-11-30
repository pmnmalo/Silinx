// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's Properties of a bench part that is a System's node (#6433, the bench-only design #6431): its node's
// settings as the part's properties: an FPGA board's top module, variant and constraints file, a Zynq's PS program and
// register map, its language; a microcontroller board's firmware, its language and, a Pico's, its Python firmware. Each
// set through core/bench-node.js setNodeProps (the System's checks and words: a refusal in the console); an FPGA's
// interfaces shown, its signals on its board's pins. Its interfaces, pins, PS clocks and USB id: edit_circuit's set.
import { h } from './ui.js';
import { partNodeKind, mcuBoard } from '/core/system-doc.js';
import { nodeLangs, LANG_NAMES } from '/core/system-layout.js';
import { RUNTIME_NAMES } from '/core/rp2040-firmware.js';
import { BOARDS } from '/core/boards.js';

// each field: its setting, its label, its choices (none: a text)
// the node kinds whose part's interfaces are shown (an FPGA's, its signals on its board's pins)
const SHOWN_IFACES = { fpga: true };
const FIELDS = {
  fpga: [['module', 'Top module'], ['variant', 'Variant', (b) => (BOARDS.find((x) => x.id === b)?.variants ?? []).map((v) => [v.id, v.id])], ['constraints', 'Constraints file'],
    ['ps', 'PS program'], ['psMap', 'PS register map'], ['lang', 'Base language', () => nodeLangs('fpga').map((l) => [l, LANG_NAMES[l]])]],
  mcu: [['firmware', 'Firmware'], ['lang', 'Base language', (b) => (mcuBoard(b)?.langs ?? nodeLangs('mcu')).map((l) => [l, LANG_NAMES[l]])],
    ['runtime', 'Python firmware', (b) => (mcuBoard(b)?.runtimes ?? []).map((r) => [r, RUNTIME_NAMES[r] ?? r])]],
};

/** The node settings' fields of the part `p` (`d` its definition), each changed by `set(fields)` (a promise of
 *  core/bench-node.js's result); none for a part that is no board's node, or an instrument (its node has no setting here). */
export function nodeFields(p, d, set, field) {
  const kind = partNodeKind(p, d), out = [];
  for (const [k, label, choices] of FIELDS[kind] ?? []) {
    const opts = choices?.(d.board) ?? null;
    if (opts && !opts.length) continue;   // (a board with no variants, no Python firmware to choose)
    if ((k === 'ps' || k === 'psMap') && !p[k] && !/zybo|arty-z7|zynq/i.test(d.board)) continue;   // (a Zynq board's alone)
    const input = opts
      ? h('select', { class: 'circ-node-in', 'data-prop': k }, h('option', { value: '' }, '(default)'), ...opts.map(([v, t]) => h('option', { value: v, selected: p[k] === v, 'data-no-i18n': 'true' }, t)))
      : h('input', { type: 'text', class: 'circ-node-in', 'data-prop': k, value: p[k] ?? '', spellcheck: 'false', 'data-no-i18n': 'true' });
    input.addEventListener('change', () => set({ [k]: input.value.trim() }));
    out.push(field(label, input));
  }
  // (an FPGA's interfaces, its signals on its board's pins, #6433: shown; set by edit_circuit's set)
  const SIG = { uart: ['tx', 'rx'], spi: ['sck', 'mosi', 'miso', 'ss'], i2c: ['scl', 'sda'] };
  for (const f of SHOWN_IFACES[kind] ? p.interfaces ?? [] : []) {
    const sigs = f.kind === 'gpio' ? (f.pins ?? []).join(', ') : (SIG[f.kind] ?? []).filter((k) => f[k]).map((k) => `${k} ${f[k]}`).join(', ');
    out.push(field('Interface', h('input', { type: 'text', class: 'circ-node-iface', value: `${f.name}: ${f.kind.toUpperCase()}${sigs ? `, ${sigs}` : ''}`, readOnly: true, 'data-no-i18n': 'true' })));
  }
  return out.length ? [h('div', { class: 'circ-lib-title' }, `Node ${p.label || p.id}`), ...out] : [];
}
