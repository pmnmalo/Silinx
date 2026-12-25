// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The register map editor (#5288, docs/SPECIFICATION.md): a System's register map (<name>.regs.json, core/regmap.js), its
// registers in a table, a row each (its address, name, width, access, reset, strobe), its bus in its Properties panel
// (SPI, I²C at its address, AXI4-Lite at its base address, its interrupt's port, #4692: the document's settings, never its toolbar's, #8604). Its HDL file is made from it (core/view-hdl.js, as a drawing's); its Header button writes the
// program's header (core/regmap-c.js; a Python device's module, core/regmap-py.js). No hint line: its counts in its status line; its problems (`onProblems`, after
// every change: core/regmap.js checkRegmap) and its messages go to the console (#2718). Its Try it (#8654,
// web/js/regmap-try.js): its bus transactions stepped in a panel below the table, each said in the console (`onMessage`).
//
//   const ed = mountRegmapEditor(container, { model, onChange(model), onProblems(diags), onCheck(diags), onHeader(),
//     onMessage(text, kind), readOnly, banner });
//   ed.getModel(); ed.setModel(m); ed.undo(); ed.redo(); ed.canUndo(); ed.canRedo(); ed.check(); ed.select(name);
//   ed.tryIt(); ed.trying(); ed.tryStep(tx); ed.destroy();
import { h } from './ui.js';
import { statusLine } from './status-line.js';
import { toolWide } from './editor-icons.js';
import { mountSideFold } from './side-fold.js';
import { panelToggle, PROPS_KEY } from './narrow.js';
import { normalizeRegmap, newRegmap, checkRegmap, hexByte, AXI_BASE } from '/core/regmap.js';
import { mountRegmapTry } from './regmap-try.js';

const ACCESS = [['rw', 'rw'], ['ro', 'ro'], ['wo', 'wo']];
const bytesOf = r => Math.max(1, Math.ceil(Number(r.width) / 8));

export function mountRegmapEditor(container, opts = {}) {
  let M = normalizeRegmap(opts.model || newRegmap('regs'));
  // (the addresses a register takes: an AXI4-Lite map's a word, #4688)
  const sizeOf = r => (M.bus === 'axi' ? 4 : bytesOf(r));
  let sel = M.registers[0]?.name ?? null;
  const readOnly = !!opts.readOnly;
  const hist = [JSON.stringify(M)];
  let hi = 0, destroyed = false;

  container.replaceChildren();
  const root = h('div', { class: 'asm-editor regmap-editor', tabindex: '0' });
  container.append(root);
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);

  // ---------------------------------------------------------------- toolbar
  const bus = h('select', { class: 'asm-input regs-bus', title: 'The bus the microcontroller reads and writes the registers on' },
    h('option', { value: 'spi' }, 'SPI'), h('option', { value: 'i2c' }, 'I²C'), h('option', { value: 'axi' }, 'AXI4-Lite (Zynq PS)'));
  // (to AXI4-Lite: its registers on consecutive words, in their order, #4688)
  const words = regs => [...regs].sort((a, b) => (a.addr ?? 0) - (b.addr ?? 0)).map((r, i) => ({ ...r, addr: 4 * i }));
  bus.addEventListener('change', () => edit({ ...M, bus: bus.value, address: bus.value === 'i2c' ? M.address ?? 0x42 : undefined, base: bus.value === 'axi' ? M.base ?? AXI_BASE : undefined,
    registers: bus.value === 'axi' && M.bus !== 'axi' ? words(M.registers) : M.registers }));
  // (an AXI4-Lite map's base address, its 4 KB window on the Zynq PS's M_AXI_GP0, #4688)
  const base = h('input', { type: 'text', class: 'asm-input mono regs-base', title: 'The base address of its 4 KB window on the PS\'s M_AXI_GP0 (0x40000000 to 0x7FFFF000)' });
  base.addEventListener('change', () => { const v = Number(base.value.trim()); edit({ ...M, base: Number.isInteger(v) ? v : base.value.trim() }); });
  const baseLabel = h('span', { class: 'regs-base-label' }, 'Base address');
  // (its interrupt, #4692: a tick, and the name of the module's port it is)
  const irqOn = h('input', { type: 'checkbox', class: 'regs-irq-on', disabled: readOnly, title: 'An interrupt of the PL\'s module to the PS: a high level on IRQ_F2P[0]' });
  irqOn.addEventListener('change', () => edit({ ...M, irq: irqOn.checked ? 'irq' : undefined }));
  const irq = h('input', { type: 'text', class: 'asm-input mono regs-irq', title: 'The module\'s output that asks for the interrupt (1 bit, high until the program answers it)' });
  irq.addEventListener('change', () => edit({ ...M, irq: irq.value.trim() || undefined }));
  const address = h('input', { type: 'text', class: 'asm-input mono regs-address', title: 'The I²C address of the FPGA (7 bits: 0x08 to 0x77)' });
  address.addEventListener('change', () => { const v = Number(address.value.trim()); edit({ ...M, address: Number.isInteger(v) ? v : address.value.trim() }); });
  const addrLabel = h('span', { class: 'regs-address-label' }, 'Address');
  // (its Properties: the map's bus, its fields as every editor's side panel's)
  const field = (label, input, cls = '') => h('label', { class: `asm-field ${cls}` }, label, input);
  const addrField = field(addrLabel, address, 'regs-address-field'), baseField = field(baseLabel, base, 'regs-base-field');
  const irqOnField = field(h('span', {}, 'Interrupt'), irqOn, 'regs-irq-on-field'), irqField = field(h('span', {}, 'Its port'), irq, 'regs-irq-field');
  const side = h('aside', { class: 'asm-side regs-side' }, h('div', { class: 'asm-cap' }, 'Properties'),
    h('section', { class: 'asm-section regs-bus-section' }, h('h3', {}, 'Bus'), field(h('span', {}, 'Protocol'), bus), addrField, baseField, irqOnField, irqField));
  const toolbar = h('div', { class: 'asm-toolbar' },
    ...(readOnly ? [] : [btn('+ Register', 'Add a register after the last one', () => addRegister(), 'asm-wide regs-add'),
      btn('Remove', 'Remove the selected register', () => removeRegister(), 'regs-remove'), h('span', { class: 'asm-sep' })]),
    toolWide('sim', 'Try it', 'Try the register map out: its bus transactions stepped, its registers and the module\'s outputs shown', () => tryer.toggle(), 'regs-try'),
    toolWide('check', 'Check', 'Check the register map: its names, addresses, widths and resets', () => opts.onCheck?.(check()), 'regs-check'),
    btn('Header', 'Write the program\'s header of the map (its addresses, a read and a write for each register): a microcontroller\'s in its folder, a module (.py) where it runs Python; a Zynq PS\'s in its ps/', () => opts.onHeader?.(), 'asm-wide regs-header'),
    h('span', { class: 'asm-spacer' }),
    // (its Properties over the table on a narrow screen, as every editor's side panel)
    h('div', { class: 'asm-group' }, panelToggle(root, h('button', { type: 'button', class: 'asm-btn asm-wide regs-props-btn', title: 'Show / hide the properties panel' }, '☰ Properties'), { key: PROPS_KEY })),
    ...(opts.banner ? [opts.banner] : []));
  // ---------------------------------------------------------------- the table
  const table = h('table', { class: 'regs-table' });
  const body = h('div', { class: 'regs-body' }, table);
  const { el: statusEl, set: setStatus } = statusLine('regs-status');
  const main = h('div', { class: 'asm-main' }, body);
  root.append(toolbar, h('div', { class: 'asm-body' }, main, side), statusEl);
  const fold = mountSideFold({ root, side, key: 'silinx.regmap.props.folded' });
  // (its Try it's panel below the table, #8654)
  const tryer = mountRegmapTry({ root, main, side, fold, model: () => M, log: (text, kind) => opts.onMessage?.(text, kind) });

  // a register's field changed (a number: its text read, kept as typed when it is not one, for the check to say)
  const num = s => { const v = Number(String(s).trim()); return String(s).trim() !== '' && Number.isInteger(v) ? v : String(s).trim(); };
  const setReg = (name, fields) => edit({ ...M, registers: M.registers.map(r => (r.name === name ? { ...r, ...fields } : r)) }, fields.name != null && sel === name ? fields.name : sel);
  const cell = (r, key, value, onChange, cls = '') => {
    const i = h('input', { type: 'text', class: `asm-input mono regs-${key} ${cls}`, value: String(value ?? ''), readOnly });
    i.addEventListener('change', () => onChange(i.value));
    i.addEventListener('focus', () => select(r.name, false));
    return h('td', {}, i);
  };
  function render() {
    bus.value = M.bus;
    bus.disabled = readOnly;
    addrField.hidden = address.hidden = M.bus !== 'i2c';
    address.value = M.bus === 'i2c' ? (Number.isInteger(M.address) ? hexByte(M.address) : String(M.address ?? '')) : '';
    address.disabled = readOnly;
    baseField.hidden = base.hidden = M.bus !== 'axi';
    base.value = M.bus === 'axi' ? (Number.isInteger(M.base) ? `0x${M.base.toString(16).toUpperCase().padStart(8, '0')}` : String(M.base ?? '')) : '';
    base.disabled = readOnly;
    irqOnField.hidden = M.bus !== 'axi';
    irqField.hidden = !M.irq;
    irqOn.checked = !!M.irq;
    irq.value = M.irq ?? '';
    irq.disabled = readOnly;
    table.replaceChildren(h('tr', {}, ...['Address', 'Name', 'Width', 'Access', 'Reset value', 'Strobe'].map(c => h('th', {}, c))),
      ...M.registers.map(r => {
        const access = h('select', { class: 'asm-input regs-access', disabled: readOnly }, ...ACCESS.map(([v, l]) => h('option', { value: v, selected: r.access === v }, l)));
        access.addEventListener('change', () => setReg(r.name, { access: access.value }));
        access.addEventListener('focus', () => select(r.name, false));
        const strobe = h('input', { type: 'checkbox', class: 'regs-strobe', checked: !!r.strobe, disabled: readOnly || r.access === 'ro', title: 'A pulse <name>_wr, one clock cycle, when its last byte is written' });
        strobe.addEventListener('change', () => setReg(r.name, { strobe: strobe.checked }));
        return h('tr', { class: `regs-row${r.name === sel ? ' sel' : ''}`, 'data-name': r.name, onclick: () => select(r.name, false) },
          cell(r, 'addr', Number.isInteger(r.addr) ? hexByte(r.addr) : r.addr, v => setReg(r.name, { addr: num(v) })),
          cell(r, 'name', r.name, v => setReg(r.name, { name: v.trim() })),
          cell(r, 'width', r.width, v => setReg(r.name, { width: num(v) })),
          h('td', {}, access),
          r.access === 'ro' ? h('td', {}) : cell(r, 'reset', r.reset, v => setReg(r.name, { reset: num(v) })),
          h('td', {}, strobe));
      }));
    const bytes = M.registers.reduce((a, r) => a + sizeOf(r), 0);
    const n = M.registers.length;
    setStatus([{ text: `${n} register${n === 1 ? '' : 's'} · ${bytes} byte${bytes === 1 ? '' : 's'}`, cls: 'asm-info' }]);
  }
  function select(name, again = true) {
    sel = name;
    for (const tr of table.querySelectorAll('.regs-row')) tr.classList.toggle('sel', tr.dataset.name === name);
    if (again) table.querySelector(`.regs-row[data-name="${CSS.escape(name)}"] .regs-name`)?.focus();
  }
  const check = () => checkRegmap(M);
  function edit(next, keep = sel) {
    if (readOnly) return;
    tryer.stop();   // (an edit ends trying it: its registers are no longer those it tried)
    M = normalizeRegmap(next);
    sel = M.registers.some(r => r.name === keep) ? keep : M.registers[0]?.name ?? null;
    hist.splice(hi + 1);
    hist.push(JSON.stringify(M));
    hi = hist.length - 1;
    render();
    opts.onChange?.(M);
    opts.onProblems?.(check());
  }
  function addRegister() {
    const used = new Set(M.registers.map(r => r.name.toLowerCase()));
    let i = 1;
    while (used.has(`reg${i}`)) i++;
    const addr = M.registers.reduce((a, r) => Math.max(a, (Number.isInteger(r.addr) ? r.addr : 0) + sizeOf(r)), 0);
    edit({ ...M, registers: [...M.registers, { name: `reg${i}`, addr, width: 8, access: 'rw' }] }, `reg${i}`);
    select(`reg${i}`);
  }
  function removeRegister() {
    if (sel == null) return;
    edit({ ...M, registers: M.registers.filter(r => r.name !== sel) }, null);
  }
  const restore = k => { hi = k; M = normalizeRegmap(JSON.parse(hist[hi])); if (!M.registers.some(r => r.name === sel)) sel = M.registers[0]?.name ?? null; render(); opts.onChange?.(M); opts.onProblems?.(check()); };

  render();
  opts.onProblems?.(check());
  return {
    getModel: () => normalizeRegmap(M),
    setModel(m) { M = normalizeRegmap(m); hist.splice(0, hist.length, JSON.stringify(M)); hi = 0; render(); opts.onProblems?.(check()); },
    undo: () => { if (hi > 0) restore(hi - 1); },
    redo: () => { if (hi < hist.length - 1) restore(hi + 1); },
    canUndo: () => !readOnly && hi > 0,
    canRedo: () => !readOnly && hi < hist.length - 1,
    check, select, readOnly: () => readOnly,
    tryIt: () => { if (!tryer.active()) tryer.toggle(); return tryer.active(); }, trying: () => tryer.active(), tryStep: tx => tryer.step(tx),
    destroy() { destroyed = true; tryer.destroy(); container.replaceChildren(); },
    get destroyed() { return destroyed; },
  };
}
