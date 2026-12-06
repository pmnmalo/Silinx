// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's Properties of a bench part that is a System's node (#6433, the bench-only design #6431): its node's
// settings as the part's properties: an FPGA board's top module, variant and constraints file, a Zynq's PS program and
// register map, its language; a microcontroller board's firmware, its language and, a Pico's, its Python firmware. Each
// set through core/bench-node.js setNodeProps (the System's checks and words: a refusal in the console); an FPGA's
// and a microcontroller's interfaces edited (#6656, web/js/circuit-node-ifaces.js); a Zynq's PS clocks and a board's USB id
// and serial number (#6675, as the System editor's side panel had them); on a bench-only project's bench, its node's id
// (#6683: core/bench-node.js renameNode, its folder moved when saved). Its pins: edit_circuit's set.
import { h } from './ui.js';
import { t } from './i18n.js';
import { partNodeKind, mcuBoard } from '/core/system-doc.js';
import { nodeLangs, LANG_NAMES } from '/core/system-layout.js';
import { RUNTIME_NAMES } from '/core/rp2040-firmware.js';
import { LANGUAGES } from '/core/preferred-language.js';
import { BOARDS } from '/core/boards.js';
import { interfaceFields } from './circuit-node-ifaces.js';
import { psOfBoard } from '/core/zynq-ps.js';
import { NODE_FIELDS } from '/core/bench-node.js';
import { readUsbId, usbIdText } from '/core/usb-id.js';
import { nodeTryRow } from './node-try-button.js';

// an FPGA's language field (#7192): its part's lang and VHDL standard as one choice, VHDL-93, VHDL-2008 or Verilog; a
// change sets both (core/bench-node.js setNodeProps), the same choice nothing
const fpgaLanguageOf = (p) => (p.lang === 'verilog' ? 'verilog' : p.vhdlStandard === '2008' ? 'vhdl-2008' : 'vhdl-93');
function fpgaLanguage(p, set) {
  const was = fpgaLanguageOf(p);
  const sel = h('select', { class: 'circ-node-in', 'data-prop': 'lang' }, ...LANGUAGES.map(([v, t]) => h('option', { value: v, selected: was === v, 'data-no-i18n': 'true' }, t)));
  sel.addEventListener('change', () => { if (sel.value !== was) set({ lang: sel.value === 'verilog' ? 'verilog' : 'vhdl', vhdlStandard: sel.value === 'vhdl-2008' ? '2008' : '' }); });
  return sel;
}

// the Library modules a device uses (#7197: a module several devices use, each listing it; the Library's alone, lib/, #7428),
// their names comma-separated
function modulesField(p, set) {
  const was = (p.modules ?? []).join(', ');
  const input = h('input', { type: 'text', class: 'circ-node-in', 'data-prop': 'modules', value: was, spellcheck: 'false', 'data-no-i18n': 'true', placeholder: 'counter, decoder', title: t('The Library modules (lib/) it uses, their names comma-separated') });   // (its names never translated, its tip so)
  input.addEventListener('change', () => { if (input.value.trim() !== was) set({ modules: input.value.split(',').map((x) => x.trim()).filter(Boolean) }); });
  return input;
}

// each field: its setting, its label, its choices (none: a text), its own field (its input, `own(p, set)`) if any
const FIELDS = {
  fpga: [['module', 'Top module'], ['variant', 'Variant', (b) => (BOARDS.find((x) => x.id === b)?.variants ?? []).map((v) => [v.id, v.id])], ['constraints', 'Constraints file'],
    ['ps', 'PS program'], ['psMap', 'PS register map'], ['lang', 'HDL language', null, (p, set) => fpgaLanguage(p, set)],
    ['modules', 'Modules', null, (p, set) => modulesField(p, set)]],
  mcu: [['firmware', 'Firmware'], ['lang', 'Base language', (b) => (mcuBoard(b)?.langs ?? nodeLangs('mcu')).map((l) => [l, LANG_NAMES[l]])],
    ['runtime', 'Python firmware', (b) => (mcuBoard(b)?.runtimes ?? []).map((r) => [r, RUNTIME_NAMES[r] ?? r])],
    ['modules', 'Modules', null, (p, set) => modulesField(p, set)]],   // (#7193: a drawn module's code in its language)
};

/** The node settings' fields of the part `p` (`d` its definition), each changed by `set(fields)` (a promise of
 *  core/bench-node.js's result), its interfaces' by `editIface(op)` (core/bench-node.js editInterface's); none for a part
 *  that is no board's node, or an instrument (its node has no setting here). Its node's id by `rename(id)` when given (a
 *  bench-only project's bench, #6683: its node's id its part's label). */
export function nodeFields(p, d, set, field, editIface = null, rename = null) {
  const kind = partNodeKind(p, d), out = [];
  if (rename && FIELDS[kind]) {
    const id = h('input', { type: 'text', class: 'circ-node-in', 'data-prop': 'id', value: p.label || p.id, spellcheck: 'false', 'data-no-i18n': 'true' });
    id.addEventListener('change', () => rename(id.value.trim()));
    out.push(field('Id', id));
  }
  for (const [k, label, choices, own] of FIELDS[kind] ?? []) {
    // (a field of its own: an FPGA's language, #7192, its lang and its VHDL standard set together)
    if (own) { out.push(field(label, own(p, set))); continue; }
    const opts = choices?.(d.board) ?? null;
    if (opts && !opts.length) continue;   // (a board with no variants, no Python firmware to choose)
    if ((k === 'ps' || k === 'psMap') && !p[k] && !/zybo|arty-z7|zynq/i.test(d.board)) continue;   // (a Zynq board's alone)
    const input = opts
      ? h('select', { class: 'circ-node-in', 'data-prop': k }, h('option', { value: '' }, '(default)'), ...opts.map(([v, t]) => h('option', { value: v, selected: p[k] === v, 'data-no-i18n': 'true' }, t)))
      : h('input', { type: 'text', class: 'circ-node-in', 'data-prop': k, value: p[k] ?? '', spellcheck: 'false', 'data-no-i18n': 'true' });
    // (a change to the value it was drawn with sets nothing, #6917: a field drawn again while another change waits for
    // core/bench-node.js shows the part as it was, and its change would set that back over the one waiting)
    const was = String(p[k] ?? '').trim();
    input.addEventListener('change', () => { if (input.value.trim() !== was) set({ [k]: input.value.trim() }); });
    out.push(field(label, input));
  }
  if (FIELDS[kind]) out.push(nodeTryRow(p, d, kind, field));   // (its Try it, #6651: web/js/node-try-button.js)
  if (NODE_FIELDS[kind]?.includes('usb')) out.push(...boardFields(p, d, kind, set, field));   // (the node kinds a USB id is a field of)
  // (its interfaces, an FPGA's or a microcontroller's, #6656: added, changed, removed, as the System editor's side panel did)
  if (editIface) out.push(...interfaceFields(p, d, editIface, field));
  return out.length ? [h('div', { class: 'circ-lib-title' }, `Node ${p.label || p.id}`), ...out] : [];
}

// a Zynq's PS clocks (#5896: MHz here, Hz on the part; empty, its board's) and a board's USB id and serial number (#5489: an
// id that is not one given as it is, for the check's words), as the System editor's side panel had them (#6675)
function boardFields(p, d, kind, set, field) {
  const out = [], input = (cls, value, attrs = {}) => h('input', { class: `circ-node-in ${cls}`, value: value ?? '', spellcheck: 'false', type: 'text', ...attrs });
  const ps = NODE_FIELDS[kind]?.includes('psClocks') && psOfBoard(d.board, p.variant);
  if (ps) {
    const mhz = (hz) => String(Math.round(hz / 1e3) / 1e3);
    const clock = (k, def, label, hint) => {
      const el = input(`circ-ps-${k}`, p.psClocks?.[k] ? mhz(p.psClocks[k]) : '', { type: 'number', min: '0', step: 'any', placeholder: mhz(def), title: hint });
      el.addEventListener('change', () => set({ psClocks: { [k]: el.value === '' ? null : Math.round(+el.value * 1e6) } }));
      return field(label, el);
    };
    out.push(clock('cpu', ps.clkHz * ps.armFdiv / ps.cpuDiv, 'CPU clock (MHz)', "its ARM PLL divided by 1 to 63, at most 667 MHz; empty: its board's"),
      clock('fclk0', ps.fclk0Hz, "FCLK0, the PL's clock (MHz)", "the PL's clock from the PS: its IO PLL divided by two divisors; empty: its board's"));
  }
  const id = input('circ-usb-id', p.usb?.vendor ? usbIdText({ vendor: p.usb.vendor, product: p.usb.product }) : '', { title: "vendor:product, hexadecimal (empty: the board's)" });
  id.addEventListener('change', () => {
    const v = id.value.trim(), u = readUsbId(v);
    set({ usb: !v ? { vendor: null, product: null } : u ? { vendor: u.vendor, product: u.product } : { vendor: v } });
  });
  const serial = input('circ-usb-serial', p.usb?.serial, { title: 'its board told apart from another of the same kind' });
  serial.addEventListener('change', () => { if (serial.value.trim() !== String(p.usb?.serial ?? '').trim()) set({ usb: { serial: serial.value.trim() } }); });   // (#6917)
  out.push(field('USB id', id), field('USB serial', serial));
  return out;
}
