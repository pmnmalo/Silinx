// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's Properties of a bench part that is a System's node (#6433, the bench-only design #6431): its node's
// settings as the part's properties: an FPGA board's variant, a Zynq's PS program and register map, its language; a
// microcontroller board's firmware, its language and, a Pico's, its Python firmware (#7594, the maintainer's: no top module,
// constraints file, modules nor Try it here: its top by Set as Top Module, its constraints by I/O Pin Planning, its modules
// its folder's and the Library's, Try it the bench's; old projects' still read, edit_circuit's set still sets them). Each
// set through core/bench-node.js setNodeProps (the System's checks and words: a refusal in the console); an FPGA's
// and a microcontroller's interfaces edited (#6656, web/js/circuit-device-ifaces.js); a Zynq's PS clocks and a board's USB id
// and serial number (#6675, as the System editor's side panel had them); a Zynq's EMIO lines (#9245); on a bench-only project's bench, its node's id
// (#6683: core/bench-node.js renameNode, its folder moved when saved), its Name (#7594). Its pins: edit_circuit's set.
import { h } from './ui.js';
import { partNodeKind, mcuBoard, nodeMcuBoard } from '/core/bench-doc.js';
import { nodeLangs, LANG_NAMES } from '/core/bench-layout.js';
import { RUNTIME_NAMES } from '/core/rp2040-firmware.js';
import { LANGUAGES, fieldsLanguage, languageFields } from '/core/preferred-language.js';
import { BOARDS } from '/core/boards.js';
import { interfaceFields } from './circuit-device-ifaces.js';
import { PS_ENGINES, PS_MEMORIES, psOfBoard } from '/core/zynq-ps.js';
import { emioAdd, emioLines, emioPinNames, emioRenumber } from '/core/zynq-ps-map.js';
import { NODE_FIELDS } from '/core/bench-node.js';
import { readUsbId, usbIdText } from '/core/usb-id.js';

// an FPGA's language field (#7192): its part's lang and standard as one choice, VHDL-93, VHDL-2008, Verilog or SystemVerilog; a
// change sets both (core/bench-node.js setNodeProps), the same choice nothing. A multi-device project's device's
// (`inherits`) first (default) (#7629, as Variant's): no language of its own, the project's Preferred Language followed;
// chosen, its own taken off
const fpgaLanguageOf = (p) => fieldsLanguage(p, 'vhdl-93');
function fpgaLanguage(p, set, inherits = false) {
  const was = inherits && p.lang == null ? '' : fpgaLanguageOf(p);
  const sel = h('select', { class: 'circ-node-in', 'data-prop': 'lang' }, ...(inherits ? [h('option', { value: '', selected: was === '' }, '(default)')] : []),
    ...LANGUAGES.map(([v, t]) => h('option', { value: v, selected: was === v, 'data-no-i18n': 'true' }, t)));
  sel.addEventListener('change', () => {
    if (sel.value === was) return;
    // (each standard given, '' clearing the other's: SystemVerilog's Verilog standard, #8034)
    set(sel.value ? { vhdlStandard: '', verilogStandard: '', ...languageFields(sel.value) } : { lang: '', vhdlStandard: '', verilogStandard: '' });
  });
  return sel;
}

// the chip in a board's socket (#10068, a PICDEM 4's): those it takes, its own first; none for a board of one chip
function chipChoice(p, set, d) {
  const b = nodeMcuBoard({ board: d.board, mcu: p.mcu });
  if (!b?.mcus) return null;
  const sel = h('select', { class: 'circ-node-in', 'data-prop': 'mcu', title: 'The chip in the board\'s socket: its program is built for it' },
    ...Object.keys(b.mcus).map((m) => h('option', { value: m, selected: m === b.mcu, 'data-no-i18n': 'true' }, m)));
  sel.addEventListener('change', () => { if (sel.value !== b.mcu) set({ mcu: sel.value }); });
  return sel;
}

// each field: its setting, its label, its choices (none: a text), its own field (its input, `own(p, set)`; null: not its board's) if any
const FIELDS = {
  fpga: [['variant', 'Variant', (b) => (BOARDS.find((x) => x.id === b)?.variants ?? []).map((v) => [v.id, v.id])],
    ['ps', 'PS program'], ['psMap', 'PS register map'], ['psFn', 'PL function'], ['lang', 'HDL language', null, (p, set, inherits) => fpgaLanguage(p, set, inherits)]],
  mcu: [['mcu', 'Chip', null, (p, set, inherits, d) => chipChoice(p, set, d)], ['firmware', 'Firmware'], ['lang', 'Base language', (b) => (mcuBoard(b)?.langs ?? nodeLangs('mcu')).map((l) => [l, LANG_NAMES[l]])],
    ['runtime', 'Python firmware', (b) => (mcuBoard(b)?.runtimes ?? []).map((r) => [r, RUNTIME_NAMES[r] ?? r])]],
};

/** The node settings' fields of the part `p` (`d` its definition), each changed by `set(fields)` (a promise of
 *  core/bench-node.js's result), its interfaces' by `editIface(op)` (core/bench-node.js editInterface's); none for a part
 *  that is no board's node, or an instrument (its node has no setting here). Its node's id by `rename(id)` when given (a
 *  bench-only project's bench, #6683: its node's id its part's label); `inherits`: its language may be the project's, a
 *  multi-device project's device's (#7629: its (default)); `pinsOf()`: a promise of its module's pins, { port: loc }, its
 *  constraints file's (+ EMIO Line's, #9245). */
export function nodeFields(p, d, set, field, editIface = null, rename = null, inherits = false, pinsOf = () => ({})) {
  const kind = partNodeKind(p, d), out = [];
  if (rename && FIELDS[kind]) {
    const id = h('input', { type: 'text', class: 'circ-node-in', 'data-prop': 'id', value: p.label || p.id, spellcheck: 'false', 'data-no-i18n': 'true' });
    id.addEventListener('change', () => rename(id.value.trim()));
    out.push(field('Name', id));   // (its node's name, its folder's, #7594: Id before)
  }
  for (const [k, label, choices, own] of FIELDS[kind] ?? []) {
    // (a field of its own: an FPGA's language, #7192, its lang and its VHDL standard set together)
    if (own) { const input = own(p, set, inherits, d); if (input) out.push(field(label, input)); continue; }
    const opts = choices?.(d.board) ?? null;
    if (opts && !opts.length) continue;   // (a board with no variants, no Python firmware to choose)
    if (k === 'runtime' && p.lang === 'c') continue;   // (a Pico's program in C, #9231)
    if ((k === 'ps' || k === 'psMap' || k === 'psFn') && !p[k] && !psOfBoard(d.board, p.variant)) continue;   // (a Zynq board's alone)
    const input = opts
      ? h('select', { class: 'circ-node-in', 'data-prop': k }, h('option', { value: '' }, '(default)'), ...opts.map(([v, t]) => h('option', { value: v, selected: p[k] === v, 'data-no-i18n': 'true' }, t)))
      : h('input', { type: 'text', class: 'circ-node-in', 'data-prop': k, value: p[k] ?? '', spellcheck: 'false', 'data-no-i18n': 'true' });
    // (a change to the value it was drawn with sets nothing, #6917: a field drawn again while another change waits for
    // core/bench-node.js shows the part as it was, and its change would set that back over the one waiting)
    const was = String(p[k] ?? '').trim();
    input.addEventListener('change', () => { if (input.value.trim() !== was) set({ [k]: input.value.trim() }); });
    out.push(field(label, input));
  }
  if (NODE_FIELDS[kind]?.includes('usb')) out.push(...boardFields(p, d, kind, set, field, pinsOf));   // (the node kinds a USB id is a field of)
  if (rename && inherits) out.push(realField(p, field));
  // (its interfaces, an FPGA's or a microcontroller's, #6656: added, changed, removed, as the System editor's side panel did)
  if (editIface) out.push(...interfaceFields(p, d, editIface, field));
  return out.length ? [h('div', { class: 'circ-lib-title' }, `Device ${p.label || p.id}`), ...out] : [];
}

// the device simulated, or its real board on a serial port, in the bench's Simulate runs (#9248: core/bench-real.js), kept in
// the project's Simulation Properties (core/bench-alone.js `real`), as the MCP's set_process_properties keeps it; one the MCP
// set to run in QEMU says so, until another is chosen (#9773)
function realField(p, field) {
  const id = String(p.label || p.id);
  const sel = h('select', { class: 'circ-node-in circ-node-real', title: 'In Simulate Bench: simulated, or its real board on a USB serial port, by its UART cable' },
    h('option', { value: '' }, 'Simulated'), h('option', { value: 'real' }, 'Real board'));
  sel.dataset.node = id;
  const tools = async () => ({ ...(await import('./app.js')), ...(await import('./design-bench.js')), ...(await import('/core/bench-alone.js')) });
  let chosen = false;
  tools().then(({ S, shownSystem, deviceRun }) => {
    const sys = shownSystem()?.system;
    if (chosen || !sys) return;   // (chosen before this was read: the choice stays)
    const now = deviceRun(S.project, sys, id);
    if (now === 'qemu') sel.append(h('option', { value: 'qemu' }, 'In QEMU'));
    sel.value = now;
  }).catch(() => {});
  sel.addEventListener('change', async () => {
    chosen = true;
    const { S, shownSystem, deviceRun, withDeviceRun } = await tools(), { log, logError } = await import('./console.js');
    const sys = shownSystem()?.system, on = sel.value === 'real';
    if (!sys) return;
    const pj = withDeviceRun(S.project, sys, id, on);
    if (pj.error) { sel.value = deviceRun(S.project, sys, id); logError(`${id}: ${pj.error}`); return; }
    S.project = pj;
    // (the panel may have been drawn again meanwhile, its field read before the choice was kept; In QEMU no longer offered:
    // its flash image is the MCP's to give)
    for (const e of [sel, ...document.querySelectorAll('.circ-node-real')].filter(x => x.dataset.node === id)) { e.value = on ? 'real' : ''; e.querySelector('option[value="qemu"]')?.remove(); }
    (await import('./bench-real-ports.js')).forgetPort(pj, id);   // (its port asked for again)
    await (await import('./design.js')).saveProjectJson();
    log(`${id}: ${on ? 'its real board in Simulate Bench, on a serial port chosen when it runs' : 'simulated in Simulate Bench'}`);
  });
  return field('In Simulate Bench', sel);
}

// a Zynq's PS's GPIO lines over EMIO (#9245, core/zynq-ps-map.js): each line's number, its board's pin and its Remove; + EMIO
// Line adds the lowest free one on the first free pin
function emioFields(p, d, set, field, pinsOf) {
  const names = emioPinNames(d.board, p.variant), put = (psEmio) => set({ psEmio });
  const btn = (label, title, cls, act) => { const b = h('button', { type: 'button', class: `asm-small ${cls}`, title }, label); b.addEventListener('click', () => { act(); }); return b; };
  const rows = Object.keys(p.psEmio ?? {}).map((line) => {
    const pin = emioLines({ [line]: p.psEmio[line] }, d.board, p.variant).lines[0]?.name ?? p.psEmio[line];
    const num = h('input', { type: 'number', class: 'circ-node-in circ-emio-line', 'data-line': line, value: line, min: '0', max: '63', title: "the line of the PS's GPIO, 0 to 31 its bank 2, 32 to 63 its bank 3" });
    num.addEventListener('change', () => { if (num.value !== '' && num.value !== line) put(emioRenumber(p.psEmio, line, num.value)); });
    // (a pin its board has not, an older variant's: shown, for the check's words)
    const sel = h('select', { class: 'circ-node-in circ-emio-pin', 'data-line': line, title: 'the pin of its board the line is on' },
      ...(names.includes(pin) ? names : [pin, ...names]).map((x) => h('option', { value: x, selected: x === pin, 'data-no-i18n': 'true' }, x)));
    sel.addEventListener('change', () => put({ [line]: sel.value }));
    return field('EMIO line', h('span', { class: 'circ-emio-row' }, num, ' ', sel, ' ', btn('✕', 'Remove the EMIO line', 'asm-danger circ-emio-remove', () => put({ [line]: null }))));
  });
  // (its module's pins its constraints file's, read at the click)
  const add = async () => put(emioAdd(p.psEmio, d.board, p.variant, { ...p.pins, ...await pinsOf() }) ?? {});
  if (emioAdd(p.psEmio, d.board, p.variant, p.pins)) rows.push(h('div', { class: 'asm-row' }, btn('+ EMIO Line', "Put a line of the PS's GPIO on a pin of its board, through the PL", 'circ-add-emio', add)));
  return rows;
}

// a Zynq's PS clocks (#5896: MHz here, Hz on the part; empty, its board's) and a board's USB id and serial number (#5489: an
// id that is not one given as it is, for the check's words), as the System editor's side panel had them (#6675)
function boardFields(p, d, kind, set, field, pinsOf) {
  const out = [], input = (cls, value, attrs = {}) => h('input', { class: `circ-node-in ${cls}`, value: value ?? '', spellcheck: 'false', type: 'text', ...attrs });
  const ps = NODE_FIELDS[kind]?.includes('psClocks') && psOfBoard(d.board, p.variant);
  if (ps) {
    // (what runs its program in Simulate and Try it, #4690: its C interpreted, or its compiled ELF's instructions)
    const by = h('select', { class: 'circ-node-in', 'data-prop': 'psEngine' }, h('option', { value: '' }, 'Interpreted C'),
      ...PS_ENGINES.map(([v, t]) => h('option', { value: v, selected: p.psEngine === v }, t)));
    by.addEventListener('change', () => set({ psEngine: by.value }));
    out.push(field('PS program simulated as', by));
    // (where its program is linked, loaded and run, #4692: a board whose DDR is described; one of before still shown, to be taken off)
    if (ps.ddr || p.psMem) {
      const mem = h('select', { class: 'circ-node-in', 'data-prop': 'psMem' }, h('option', { value: '' }, 'On-chip memory (192 KB)'),
        ...PS_MEMORIES.map(([v, t]) => h('option', { value: v, selected: p.psMem === v }, t)));
      mem.addEventListener('change', () => set({ psMem: mem.value }));
      out.push(field('PS program\'s memory', mem));
    }
    const mhz = (hz) => String(Math.round(hz / 1e3) / 1e3);
    const clock = (k, def, label, hint) => {
      const el = input(`circ-ps-${k}`, p.psClocks?.[k] ? mhz(p.psClocks[k]) : '', { type: 'number', min: '0', step: 'any', placeholder: mhz(def), title: hint });
      el.addEventListener('change', () => set({ psClocks: { [k]: el.value === '' ? null : Math.round(+el.value * 1e6) } }));
      return field(label, el);
    };
    out.push(clock('cpu', ps.clkHz * ps.armFdiv / ps.cpuDiv, 'CPU clock (MHz)', "its ARM PLL divided by 1 to 63, at most 667 MHz; empty: its board's"),
      clock('fclk0', ps.fclk0Hz, "FCLK0, the PL's clock (MHz)", "the PL's clock from the PS: its IO PLL divided by two divisors; empty: its board's"));
    out.push(...emioFields(p, d, set, field, pinsOf));
  }
  const id = input('circ-usb-id', p.usb?.vendor ? usbIdText({ vendor: p.usb.vendor, product: p.usb.product }) : '', { title: "vendor:product, hexadecimal (empty: the board's)" });
  id.addEventListener('change', () => {
    const v = id.value.trim(), u = readUsbId(v);
    set({ usb: !v ? { vendor: null, product: null } : u ? { vendor: u.vendor, product: u.product } : { vendor: v } });
  });
  out.push(field('USB id', id), field('USB serial', serialField(p, set, input)));
  return out;
}

// the board's serial number, this computer's (#8232: server/board-serials.js, the browser's own storage in its edition; the
// project's own, an older project's, until one is stored here, then taken off the part), its Identify… and Forget
function serialField(p, set, input) {
  const node = String(p.label || p.id), own = String(p.usb?.serial ?? '').trim();
  const serial = input('circ-usb-serial', own, { title: 'its board told apart from another of the same kind, on this computer', placeholder: 'any board of its kind' });
  let was = own;
  const app = () => import('./app.js'), apiOf = async () => (await import('./api.js')).api;
  // (this computer's, when it has one for it)
  (async () => {
    const [{ S }, api] = await Promise.all([app(), apiOf()]);
    const { serials, ask = [] } = await api.boardSerials(S.project.name);
    if (Object.hasOwn(serials, node) && document.activeElement !== serial) { was = serials[node] ?? ''; serial.value = was; }
    // (which board is its own not known since the devices were renamed, #11362)
    else if (ask.includes(node) && document.activeElement !== serial) { was = ''; serial.value = ''; }
  })().catch(() => {});
  const store = async v => {
    const [{ S }, api] = await Promise.all([app(), apiOf()]);
    try { await api.rememberBoard(S.project.name, node, v || null); } catch (e) { (await import('./console.js')).logError(`${node}: ${e.message}`); serial.value = was; return; }
    was = v;
    serial.value = v;
    if (own) set({ usb: { serial: '' } });   // (the project's own taken off: this computer's now, #8232)
  };
  serial.addEventListener('change', () => { const v = serial.value.trim(); if (v !== was) store(v); });   // (#6917)
  const identify = h('button', { class: 'btn circ-usb-identify', type: 'button', title: 'Which connected board is which: each gives a sign, the one chosen stored' }, 'Identify…');
  identify.addEventListener('click', async () => {
    const v = await (await import('./board-identify-ui.js')).identifyBoard(node);
    if (v != null) { was = v; serial.value = v; if (own) set({ usb: { serial: '' } }); }
  });
  const forget = h('button', { class: 'btn circ-usb-forget', type: 'button', title: 'Any board of its kind' }, 'Forget');
  forget.addEventListener('click', () => store(''));
  return h('span', { class: 'circ-usb-serial-row' }, serial, ' ', identify, ' ', forget);
}
