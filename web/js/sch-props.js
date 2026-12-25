// The schematic editor's Properties panel (#405: out of mountSchEditor): the sheet's (its language), a symbol's (its
// name, its parameters, a gate's inputs, a flip-flop's pins, a LUT's function, a module's ports and nets), a port's, a
// net label's and a wire's (its net, renamed with the whole net), several objects' commands and the properties they
// have in common (#1471). mountProps(ctx) is called by mountSchEditor where this code was.
import {
  SYMBOLS, symbolDef, symbolParams, symbolPins, parseNetName, FF_INPUTS, ffVariant, gateVariant, MUX_INPUTS, netByName, renameNet, repinSymbol,
} from '/core/schdoc.js';
import { staleSection } from './sch-modsym.js';
import { symbolSummary } from '/core/symdocs.js';
import { lutFunction } from '/core/fpga/techview.js';
import { getLanguage } from './i18n.js';
import { dialog } from './ui.js';
import { h } from './dom.js';
import { moduleNameInput } from './module-name-field.js';
import { reservedError } from '/core/reserved.js';
import { naturalCompare } from '/core/hier-order.js';
import { noDeviceOpen } from './project-device-flag.js';
import { clone, snap, KEYS } from './sch-editor.js';
import { mountMultiProps } from './sch-multi.js';
import { mountCompareTicks } from './sch-compare.js';
import { setMarkerWidth } from '/core/schmarker.js';
import { instName, markerNameTaken, renameError } from '/core/schname.js';
import { arrayOf, arrayWidth, withArrayWidth, sharedPins } from '/core/sch-array.js';
import { graphicProps } from './sch-graphics.js';
import { isFreeStyle } from '/core/wire-style.js';
import { hasComposition } from '/core/symlib.js';
import { SOURCE_LANGUAGES, hdlOf } from '/core/preferred-language.js';

/** A schematic editor's Push into a palette symbol built of others (#4808, web/js/sch-composition.js): its composition
 *  opened by the host (opts.onOpenComposition), during a Try it with the symbol's values; and, in a composition's Try
 *  it, a module's instance pushed into with its values (opts.onOpenModuleLive). { pushInto(s), canPushInto(s) }. */
function opener(opts, live) {
  const canPushInto = s => !!s && ((hasComposition(s.type) && !!opts.onOpenComposition) || (s.type === 'module' && !!live() && !!opts.onOpenModuleLive));
  const pushInto = s => {
    if (!canPushInto(s)) return false;
    if (s.type === 'module') opts.onOpenModuleLive(s.params.module, { instance: s.name });
    else opts.onOpenComposition({ type: s.type, params: JSON.parse(JSON.stringify(s.params || {})), symId: s.id, instance: s.name });
    return true;
  };
  return { pushInto, canPushInto };
}
// the Properties' Push into of a palette symbol built of others, or nothing
const intoButton = (s, { pushInto, canPushInto }) => (s.type !== 'module' && canPushInto(s) ? h('button', { class: 'btn ro-ok se-pushinto', type: 'button', text: 'Push into', title: 'How it is built: its composition, down to the gates', onclick: () => pushInto(s) }) : null);

let fieldIds = 0;   // (the fields' ids, one count for every editor open: a label tied to its own field)
// a field of the panel (its label tied to its control, its name for a screen reader, #9861; a row of controls: each its own aria-label)
// (`note`: the format its value takes; `tip`: what it is, #10766)
function field(label, input, note, tip = null) {
  const one = /^(INPUT|SELECT|TEXTAREA)$/.test(input?.tagName ?? '');
  if (one) input.id ||= `se-field-${++fieldIds}`;
  return h('div', { class: 'se-field', ...(tip ? { title: tip } : {}) }, h('label', { text: label, for: one ? input.id : null }), input, note ? h('div', { class: 'se-note', text: note }) : null);
}

/** { renderProps, openSelected, renamed, joinByName, renameLabel, pushInto, canPushInto } of a schematic editor (doc(), sel(), nl(), live(), modules(): its current ones). */
export function mountProps(ctx) {
  const { opts, container, propBody, readOnly, doc, sel, nl, live, modules, setGenLang, edit, flash, message, rotateSel, mirrorSel, deleteSel, nextId,
    openInfo, infoTarget, joinMarker, segSel } = ctx;

  const multiProps = mountMultiProps({ propBody, doc, edit, field: (...a) => field(...a), keepFocus: (...a) => keepFocus(...a) });   // (#1471)
  const compareTicks = mountCompareTicks({ container, doc, nl, modules, edit, flash });   // (#1555)
  // the single selected module instance (RTL view: "push into"), or null
  function selectedModuleSym() {
    const ids = [...sel()].filter(k => k.startsWith('sym:'));
    if (ids.length !== 1 || sel().size !== 1) return null;
    const s = doc().symbols.find(x => x.id === ids[0].slice(4));
    return s && s.type === 'module' ? s : null;
  }
  function openSelected() {
    const s = selectedModuleSym();
    if (s && opts.onOpenModule) opts.onOpenModule(s.params.module, { instance: s.name, symbol: clone(s) });
    return !!s;
  }
  function renderProps() {
    if (live()) { live().renderProps(propBody); return; }   // (tried out: its own look, only Try it's panel green, #8213)
    renderPropsInner();
    opts.onSelect?.(selectedModuleSym());
    if (readOnly) propBody.querySelectorAll('input, textarea, select, button').forEach(el => { if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type === 'text')) el.readOnly = true; else if (!el.classList.contains('ro-ok')) el.disabled = true; });
  }
  function renderPropsInner() {
    propBody.replaceChildren();
    const items = [...sel()];
    if (items.length === 0) return sheetProps();
    if (items.length > 1 && !segSel.oneWire()) {
      propBody.append(h('div', { class: 'se-ptitle', text: `${items.length} objects selected` }));
      multiProps(items);   // (sch-multi.js)
      propBody.append(h('div', { class: 'se-pbtns' }, h('button', { class: 'btn', type: 'button', text: 'Rotate', onclick: rotateSel }), h('button', { class: 'btn', type: 'button', text: 'Mirror', onclick: mirrorSel }), h('button', { class: 'btn', type: 'button', text: 'Delete', onclick: deleteSel })));
      return;
    }
    const [kind, id] = items[0].split(/:(.*)/s);
    const obj = doc()[KEYS[kind]]?.find(o => o.id === id);
    if (!obj) return;
    if (kind === 'sym') symProps(obj);
    else if (kind === 'port') portProps(obj);
    else if (kind === 'label') labelProps(obj);
    else if (kind === 'wire') wireProps(obj);
    else if (kind === 'graphic') graphicProps(obj, { propBody, field, inp, ta });   // (#2593, sch-graphics.js)
  }
  // text input bound to a setter (commits on change)
  // a property applied with Enter keeps the keyboard in the (redrawn) field
  function keepFocus(el, apply) {
    const fields = () => [...propBody.querySelectorAll('input, textarea, select')];
    const kept = document.activeElement === el, idx = fields().indexOf(el);
    apply();
    if (kept && idx >= 0) setTimeout(() => { const f = fields()[idx]; if (f) { f.focus(); f.select?.(); } }, 0);
  }
  // (set may be async: it then returns false, the value given up, or the function that applies it)
  function inp(value, set, attrs = {}) {
    const el = h('input', { type: 'text', value: value ?? '', ...attrs });
    el.addEventListener('change', async () => {
      const v = el.type === 'number' ? Number(el.value) : el.value;
      if (set.constructor.name !== 'AsyncFunction') { keepFocus(el, () => edit(() => set(v))); return; }
      const apply = await set(v);
      if (!apply) { el.value = value ?? ''; return; }
      keepFocus(el, () => edit(apply));
    });
    return el;
  }
  // a net name another net already has (#689): the two become one net, connected by name (no wire drawn
  // between them, as in ISE), only when the user says so; never merged silently
  // a net connected by name renamed as a whole (#734): what else took the name, said in the status line
  function renamed(r, name) {
    const others = r.labels.length - 1, base = parseNetName(name).base;
    const parts = [others > 0 ? `${others} other net name${others > 1 ? 's' : ''}` : null, ...r.ports.map(p => `the I/O marker '${p.name}' (a port of the module)`)].filter(Boolean);
    if (parts.length) setTimeout(() => flash(`Renamed to '${base}' with the net: ${parts.join(' and ')}`), 0);
  }
  async function joinByName(name, net) {
    if (!name || !nl()) return true;
    const other = netByName(doc(), nl(), name, net);
    if (!other) return true;
    const base = parseNetName(name).base;
    const ok = await dialog({
      title: 'Net name already used', width: 460,
      body: h('div', { class: 'se-join' }, h('div', { text: `Another net is already named '${base}'.` }),
        h('div', { text: 'Connect this net to it by name? They become one net, without a wire drawn between them.' })),
      buttons: [{ label: 'Connect by name', value: true, primary: true }, { label: 'Cancel', value: null }],
    });
    container.focus({ preventScroll: true });
    return !!ok;
  }
  function chk(value, set) { const el = h('input', { type: 'checkbox', checked: !!value }); el.addEventListener('change', () => edit(() => set(el.checked))); return el; }
  function selBox(value, options, set) {
    const el = h('select', {}, ...options.map(o => h('option', { value: Array.isArray(o) ? o[0] : o, text: Array.isArray(o) ? o[1] : o })));
    el.value = value; el.addEventListener('change', () => edit(() => set(el.value))); return el;
  }
  function sheetProps() {
    propBody.append(h('div', { class: 'se-ptitle', text: 'Schematic sheet' }));
    propBody.append(field('Module name', moduleNameInput(doc().name)));   // (renamed by the Design pane's Rename… only, #5718)
    propBody.append(field('Language', languageBox({ opts, doc, edit, setGenLang })));
    propBody.append(field('Description', ta(doc().description || '', v => { if (String(v).trim()) doc().description = v; else delete doc().description; }, 2), 'shown on the sheet and as a comment in the HDL'));
    propBody.append(field('Sheet size', h('div', { class: 'se-row' },
      inp(doc().sheet.w, v => { doc().sheet.w = Math.max(400, +v || 1700); }, { type: 'number', step: 100, 'aria-label': 'Sheet width' }),
      h('span', { text: '×' }), inp(doc().sheet.h, v => { doc().sheet.h = Math.max(300, +v || 1100); }, { type: 'number', step: 100, 'aria-label': 'Sheet height' }))));
    const hd = doc().hdl || {};
    const sec = h('div', { class: 'se-sec' });   // (a plain section: the panel folds as a whole, #4764)
    sec.append(h('div', { class: 'se-sec-title', text: `HDL kept with the schematic${hd.lang ? ` (${hd.lang.toUpperCase()})` : ''}` }));
    const ensure = () => { doc().hdl ||= { lang: doc().lang, context: '', generics: [], decls: '', arch: '' }; return doc().hdl; };
    sec.append(field(hd.lang === 'verilog' ? 'Compiler directives' : 'Context clause', ta(hd.context || '', v => { ensure().context = v; }, 3)));
    sec.append(field(hd.lang === 'verilog' ? 'Parameters' : 'Generics', ta((hd.generics || []).map(g => `${g.name}${g.type ? ` : ${g.type}` : ''}${g.default ? ` := ${g.default}` : ''}`).join('\n'), v => {
      ensure().generics = v.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = /^([A-Za-z_]\w*)\s*(?::\s*([^:=]+?))?\s*(?::?=\s*(.+))?$/.exec(l); return m ? { name: m[1], type: (m[2] || '').trim(), default: (m[3] || '').trim() } : null; }).filter(Boolean);
    }, 2), 'one per line: NAME : type := default'));
    sec.append(field('Declarations', ta(hd.decls || '', v => { ensure().decls = v; }, 6), 'signals, types, constants, functions emitted verbatim'));
    if (doc().lang === 'vhdl') sec.append(field('Architecture name', inp(hd.arch || '', v => { ensure().arch = String(v).trim(); }, { placeholder: 'schematic', 'data-no-i18n': '' })));
    propBody.append(sec);
  }
  // the function of a LUT: its equation and truth table (a plain section, #4764)
  function lutSection(fn) {
    const sec = h('div', { class: 'se-sec se-lutfn' });
    sec.append(h('div', { class: 'se-sec-title', text: 'LUT function (INIT)' }), h('div', { class: 'se-lut-eq', 'data-no-i18n': '', text: fn.equation }));
    const tbl = h('table', { class: 'se-lut-tt' });
    tbl.append(h('tr', {}, ...[...fn.inputs, 'O'].map(x => h('th', { 'data-no-i18n': '', text: x }))));
    for (const r of fn.rows) tbl.append(h('tr', { class: r.out ? 'one' : '' }, ...[...r.in, r.out].map(v => h('td', { text: String(v) }))));
    sec.append(tbl);
    return sec;
  }
  function ta(value, set, rows = 4) {
    const el = h('textarea', { rows, spellcheck: 'false' });
    el.value = value;
    el.addEventListener('change', () => keepFocus(el, () => edit(() => set(el.value))));
    return el;
  }
  function symProps(s) {
    const S = SYMBOLS[s.type];
    const sd = symbolDef(s, modules());
    const title = s.type === 'module' ? `Module ${s.params.module}` : (sd.shape === 'lib' || sd.shape === 'demux' || sd.shape === 'tbuf') ? `${sd.title} (${S.title})` : `${S?.title || s.type}`;
    const sum = s.type === 'module' ? (S?.description || '') : symbolSummary(s.type, s.params, getLanguage());
    propBody.append(h('div', { class: 'se-ptitle', text: title }), h('div', { class: 'se-note se-sum', 'data-no-i18n': '', text: sum }),
      h('div', { class: 'se-pbtns' }, h('button', { class: 'btn ro-ok se-infobtn', type: 'button', text: 'Symbol Info…', title: 'Symbol Info (F1)', onclick: () => openInfo(infoTarget()) }), intoButton(s, opener(opts, live))));
    // (cleared: a fresh automatic name, inst_n, not drawn, #3300)
    propBody.append(field('Instance name', inp(s.name, v => { s.name = newInstName(doc(), s, v, flash); })), ...arrayWidthField(s, { inp, field, doc }), ...sharedPinsField(s, sd, { field, edit }));   // (reg(3:0): an arrayed instance, #3755; its Width, #3950; its Shared pins, #3966)
    for (const p of symbolParams(s)) {
      const v = s.params[p.name];
      let el;
      if (p.kind === 'multi') el = compareTicks(s);   // (a COMP's comparisons, #1555)
      else if (p.kind === 'bool') el = chk(v, x => { s.params[p.name] = x; });
      else if (p.kind === 'select') el = selBox(String(v), p.options, x => { s.params[p.name] = x; });
      else if (s.type === 'slice' && (p.name === 'msb' || p.name === 'lsb')) el = tapIndex(s, p, inp, flash);
      else if (p.kind === 'int') el = inp(v, x => { s.params[p.name] = Math.max(p.min ?? 0, Math.min(p.max ?? 1e6, Math.round(+x || p.default))); }, { type: 'number', min: p.min, max: p.max });
      else el = inp(v, x => { s.params[p.name] = String(x).trim(); });
      el.dataset.param = p.name;
      // (Pins per bit only for a symbol wider than a bit, #2076: off and greyed at Width 1)
      if (p.name === 'bits' && !(+s.params.width > 1)) { el.checked = false; el.disabled = true; }
      // (a device primitive's attribute: its range, #791; a VCC / GND saved with no Width, its net's, #953)
      const legacy = p.name === 'width' && v == null && (s.type === 'vcc' || s.type === 'gnd');
      propBody.append(field(p.label, el, legacy ? 'empty: the width of its net' : el.disabled && p.name === 'bits' ? null : p.note, el.disabled && p.name === 'bits' ? 'for a Width of 2 or more' : null));
    }
    // a multiplexer's select bits (#334): 1 … 4 make it M2_1, M4_1, M8_1, M16_1 (its width, enable and select bus kept)
    if (MUX_INPUTS[s.type]) {
      const el = selBox(String(Math.log2(MUX_INPUTS[s.type])), ['1', '2', '3', '4'], x => retype(doc(), s, `mux${1 << +x}`, modules()));
      el.dataset.param = 'muxSel';
      propBody.append(field('Select bits', el));
    }
    // a gate's inputs (#330): 2, 3 or 4 make it AND2, AND3, AND4 (its inverted ones kept while it has them)
    if (S?.gate && S.inputs > 1) {
      const k = S.invIn || 0;
      const to = n => gateVariant(s.type, k, n) || gateVariant(s.type, Math.min(k, n), n) || gateVariant(s.type, 0, n);
      const ns = ['2', '3', '4', ...(S.inputs > 4 ? [String(S.inputs)] : [])].filter(n => to(+n));
      const el = selBox(String(S.inputs), ns, x => retype(doc(), s, to(+x), modules()));
      el.dataset.param = 'inputs';
      propBody.append(field('Inputs', el));
    }
    // a gate's inverted inputs (#328): I0..I(k-1) inverted make it the variant that has them (AND3 + 2 = AND3B2)
    if (S?.gate && gateVariant(s.type, 1)) {
      const ks = Array.from({ length: S.inputs + 1 }, (_, k) => String(k)).filter(k => gateVariant(s.type, +k));
      const el = selBox(String(S.invIn || 0), ks, x => retype(doc(), s, gateVariant(s.type, +x), modules()));
      el.dataset.param = 'invIn';
      propBody.append(field('Inverted inputs', el));
    }
    // a flip-flop's inputs (#315): each one makes it the Xilinx variant that has it (FD + CE + CLR = FDCE);
    // one the library does not have with the others chosen, unavailable
    if (S?.ff) {
      for (const [q, label] of FF_INPUTS) {
        const t = ffVariant(s.type, { ...S.ff, [q]: !S.ff[q] });
        const el = chk(!!S.ff[q], () => retype(doc(), s, t, modules()));
        el.dataset.ff = q;
        if (!t) el.disabled = true;
        propBody.append(field(label, el, t ? null : noDeviceOpen() ? 'not with the other inputs chosen' : 'not with the other inputs chosen (no such Xilinx flip-flop)'));
      }
    }
    if (s.type === 'module') {
      const names = Object.keys(modules()).sort(naturalCompare);
      const modOpts = names.includes(s.params.module) ? names : [s.params.module, ...names];
      const modSel = selBox(s.params.module, modOpts, x => { s.params.module = x; s.params.generics = {}; delete s.params.ports; });
      modSel.setAttribute('data-no-i18n', '');   // module names (a module may be called sync, up...)
      propBody.append(field('Module', modSel));
      const m = modules()[s.params.module];
      const gens = m?.generics || Object.keys(s.params.generics || {}).map(k => ({ name: k, default: '' }));
      if (gens.length) {
        const box = h('div', { class: 'se-gens' });
        for (const g of gens) box.append(h('div', { class: 'se-row' }, h('span', { class: 'gn', 'data-no-i18n': '', text: g.name }), inp(s.params.generics?.[g.name] ?? '', x => { s.params.generics ||= {}; if (String(x).trim()) s.params.generics[g.name] = String(x).trim(); else delete s.params.generics[g.name]; }, { 'aria-label': g.name, placeholder: g.default || '', 'data-no-i18n': '' })));
        propBody.append(field(m?.lang === 'verilog' || doc().lang === 'verilog' ? 'Parameters' : 'Generics', box, 'empty = module default'));   // (a design project's: no VHDL word, #3891)
      }
      // a LUT of a technology schematic: its function from its INIT, on demand
      const lut = /^LUT([1-6])(_[LD])?$/i.exec(s.params.module || '');
      const init = lut && Object.entries(s.params.generics || {}).find(([k]) => k.toUpperCase() === 'INIT')?.[1];
      const fn = init ? lutFunction(init, +lut[1]) : null;
      if (fn) propBody.append(lutSection(fn));
      // its symbol out of date (#1183): what changed, Update Symbol (sch-modsym.js)
      propBody.append(...staleSection(s, { readOnly, doc, modules, edit, message }));
      if (opts.onOpenModule) propBody.append(h('div', { class: 'se-pbtns' }, h('button', { class: 'btn ro-ok', type: 'button', text: readOnly ? 'Open this instance' : 'Open module source', onclick: () => opts.onOpenModule(s.params.module, { instance: s.name, symbol: clone(s) }) }), !readOnly && opts.onEditSymbol ? h('button', { class: 'btn se-editsym', type: 'button', text: 'Edit Symbol', title: 'Its module\'s symbol in the Symbol Editor', onclick: () => opts.onEditSymbol(s.params.module) }) : null));   // (Edit Symbol, #3791)
    }
    if (s.type === 'hdlblock') {
      propBody.append(field('Title', inp(s.params.title || '', x => { s.params.title = String(x); })));
      const pinsTa = (list, out) => ta((list || []).map(q => `${q.name}${q.width > 1 ? `[${q.width}]` : ''}${q.clock ? ' clock' : ''}${q.reg ? ' reg' : ''}`).join('\n'), v => {
        s.params[out ? 'outputs' : 'inputs'] = v.split(/[\n,]/).map(l => l.trim()).filter(Boolean).map(l => {
          const m = /^([A-Za-z_][\w$]*)\s*(?:\[\s*(\d+)\s*\])?\s*(.*)$/.exec(l);
          if (!m) return null;
          const q = { name: m[1], width: Math.max(1, +(m[2] || 1)) };
          if (/\bclock\b/.test(m[3])) q.clock = true;
          if (/\breg\b/.test(m[3])) q.reg = true;
          return q;
        }).filter(Boolean);
      }, 3);
      propBody.append(field('Input pins', pinsTa(s.params.inputs, false), 'one per line: name[width] (add "clock" for a clock pin)'));
      propBody.append(field('Output pins', pinsTa(s.params.outputs, true), doc().lang === 'verilog' ? 'name[width], add "reg" if assigned in always/initial' : 'name[width]'));
      const code = ta(s.hdl || '', v => { s.hdl = v; }, 12);
      code.classList.add('code');
      propBody.append(field(`${(doc().hdl?.lang || doc().lang).toUpperCase()} statements (emitted verbatim)`, code));
      code.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const p = code.selectionStart; code.setRangeText('  ', p, code.selectionEnd, 'end'); } });
    }
    const nets = symbolPins(s, modules()).map(p => `${p.name} → ${nl()?.pinNet.get(`${s.id}/${p.name}`)?.name ?? '(unconnected)'}`);
    if (nets.length) propBody.append(h('div', { class: 'se-sec' }, h('div', { class: 'se-sec-title', text: `Pins (${nets.length})` }), h('pre', { class: 'se-pins', text: nets.join('\n') })));
  }
  // a name typed in the properties (an I/O marker, a net): the old one kept when it is empty or a reserved
  // word of VHDL or Verilog, in any letter case (#679), said
  function refused(v) {
    const r = reservedError(parseNetName(String(v).trim()).base);
    if (r) flash(`${r}: choose another name.`, 'error');
    return !!r;
  }
  function newName(v, old) {
    const name = String(v).trim();
    return !name || refused(name) ? old : name;
  }
  function portProps(p) {
    propBody.append(h('div', { class: 'se-ptitle', text: 'I/O Marker' }));
    propBody.append(field('Name', inp(p.name, async v => {   // (another marker's name refused, said, #4998; a net's joined if the user says so, #2170)
      const name = newName(v, p.name), taken = name !== p.name && markerNameTaken(doc(), p.id, name), j = taken ? (message(`WARNING: the I/O marker ${p.name} is not renamed: ${taken}`), false) : name === p.name ? false : await joinMarker(name, nl()?.nets.find(n => n.ports.includes(p.id)));
      return j !== false && (() => { p.name = name; if (j) setMarkerWidth(p, j.width); });
    })));
    propBody.append(field('Direction', selBox(p.dir, [['in', 'Input'], ['out', 'Output'], ['inout', 'Bidirectional']], v => { p.dir = v; })));
    propBody.append(field('Width', inp(p.width, v => setMarkerWidth(p, v), { type: 'number', min: 1 })));
    propBody.append(field('HDL type', inp(p.type || '', v => { if (String(v).trim()) p.type = String(v).trim(); else delete p.type; }, { placeholder: doc().lang === 'vhdl' ? (p.width > 1 ? `std_logic_vector(${p.width - 1} downto 0)` : 'std_logic') : (p.width > 1 ? `[${p.width - 1}:0]` : ''), 'data-no-i18n': '' }), 'optional, overrides the type derived from the width'));
    // (no Rotate / Mirror / Delete buttons: the toolbar and Ctrl+R / Ctrl+M / Del do it, #949)
  }
  function labelProps(l) {
    propBody.append(h('div', { class: 'se-ptitle', text: 'Net Name' }));
    propBody.append(field('Name', inp(l.net, async v => {
      if (refused(v)) return false;
      if (!await joinByName(String(v).trim(), nl()?.labelNet.get(l.id))) return false;
      return () => renameLabel(l, v);
    }), 'ISE style bus names are accepted: data(7:0)'));
    netInfo(nl()?.labelNet.get(l.id));
  }
  // (in an edit; Rename…, #1546, too) the whole net connected by name (#734): its other net names and I/O marker of
  // the old name too
  function renameLabel(l, v) {
    const name = String(v).trim(); if (!name) return;
    const n = nl()?.labelNet.get(l.id);
    if (n) renamed(renameNet(doc(), nl(), n, name, l.id), name); else l.net = name;
  }
  function wireProps(w) {
    const n = nl()?.wireNet.get(w.id);
    propBody.append(h('div', { class: 'se-ptitle', text: `Wire${n ? ` · net ${n.name}` : ''}` }));
    // (its own curve, #1144: dropped, the curve derived from its path again; drawn Direct, #4081, a straight line)
    if (Array.isArray(w.curve) && isFreeStyle(doc())) {
      propBody.append(h('div', { class: 'se-pbtns' }, h('button', { class: 'btn', type: 'button', text: 'Reset curve', title: 'Drop this wire\'s own curve: drawn again from its rectilinear path', onclick: () => edit(() => { delete doc().wires.find(x => x.id === w.id)?.curve; }) })));
    }
    if (n) propBody.append(field('Rename net', inp(n.auto ? '' : n.name, async v => {
      if (refused(v)) return false;
      if (!await joinByName(String(v).trim(), n)) return false;
      return () => {
        const name = String(v).trim(); if (!name) return;
        const p0 = w.points[0], p1 = w.points[1];
        const mid = { x: snap((p0.x + p1.x) / 2), y: snap((p0.y + p1.y) / 2) };
        const ex = doc().labels.find(l => nl().labelNet.get(l.id) === n);
        // (#734) the net's names and I/O marker of its old name renamed with it; a net without a name of its own
        // gets one here
        const r = n.auto ? { labels: [], ports: [] } : renameNet(doc(), nl(), n, name, ex?.id);
        if (!ex && !r.ports.length) doc().labels.push({ id: nextId('L', doc().labels), x: p0.x === p1.x ? p0.x : mid.x, y: p0.y === p1.y ? p0.y : mid.y, net: name });
        if (ex || r.ports.length) renamed(ex ? r : { ...r, labels: [null, ...r.labels] }, name);
      };
    }, { placeholder: n.name, 'data-no-i18n': '' })));
    netInfo(n);
  }
  function netInfo(n) {
    if (!n) return;
    const eps = n.endpoints.map(e => (e.kind === 'pin' ? `${doc().symbols.find(s => s.id === e.sym)?.name}.${e.pin} (${e.dir})` : `I/O ${doc().ports.find(p => p.id === e.port)?.name}`));
    propBody.append(h('div', { class: 'se-note', text: `Net '${n.name}', ${n.width} bit${n.width > 1 ? 's' : ''}` }), h('pre', { class: 'se-pins', text: eps.join('\n') || '(no connections)' }));
  }

  return { renderProps, openSelected, renamed, joinByName, renameLabel, ...opener(opts, live) };
}

// a bus tap's MSB / LSB index (#1815): it takes the bits MSB downto LSB, so an MSB below its LSB (or an LSB above its
// MSB) is refused, the reason said, the field back to its value
// a symbol's type changed in Properties (a gate's inputs, a multiplexer's select bits, a flip-flop's inputs): the wires on
// the pins that stay following them, those of the pins that go dropped (#5153, as a COMP's comparisons, #1555)
function retype(doc, s, t, modules) {
  if (t) repinSymbol(doc, s, x => { x.type = t; }, { modules });
}
function tapIndex(s, p, inp, flash) {
  const other = () => Math.max(0, Math.round(+s.params[p.name === 'msb' ? 'lsb' : 'msb'] || 0));
  const el = inp(s.params[p.name], x => {
    const n = Math.max(0, Math.round(+x || 0)), o = other();
    if (p.name === 'msb' ? n < o : n > o) {
      flash(p.name === 'msb' ? `A bus tap takes the bits MSB downto LSB: its MSB (${n}) cannot be below its LSB (${o})`
        : `A bus tap takes the bits MSB downto LSB: its LSB (${n}) cannot be above its MSB (${o})`, 'error');
      el.value = s.params[p.name];
      return;
    }
    s.params[p.name] = n;
  }, { type: 'number', ...(p.name === 'msb' ? { min: other() } : { min: 0, max: other() }) });
  return el;
}

// an instance's name typed: what Rename… refuses refused with its message (#10791), the old one kept; empty: a fresh automatic one
function newInstName(doc, s, v, flash) {
  const name = instName(doc, s.id, v), why = name === s.name ? null : renameError(doc, 'sym', s.id, name);
  if (why) flash(why, 'error');
  return why ? s.name : name;
}

// a module's instance's Width (#3950): its copies, the range of its name, reg(7:0) for 8 (the name its one source); a
// width not a whole number from 1 to 1024, or a name refused, an error in the console. [] for another symbol.
function arrayWidthField(s, { inp, field, doc }) {
  if (s.type !== 'module') return [];
  const el = inp(arrayWidth(s.name), async v => {
    const r = withArrayWidth(s.name, v), why = r.error || (r.name !== s.name && renameError(doc(), 'sym', s.id, r.name));
    // (the console loaded when it says something: it pulls in the app, which the editor's demo pages do not have, #4011)
    if (why) { import('./console.js').then(m => m.logError(why)); return false; }
    return r.name !== s.name && (() => { s.name = r.name; });
  }, { type: 'number', min: 1, max: 1024, step: 1 });
  el.dataset.param = 'arrayWidth';
  return [field('Width', el, null, 'copies of the module: its pins on buses N times as wide')];
}

// an arrayed instance's Shared pins (#3966): a tick box an input (#4053), a ticked one shared by every copy whatever its net (drawn
// a single pin, not sliced in the HDL), params.shared its names in the module's case; none: the key removed. [] for an
// instance not arrayed.
function sharedPinsField(s, def, { field, edit }) {
  const ins = (def?.pins || []).filter(p => p.dir === 'in');   // (only an input is shared by the copies, #4053)
  if (!arrayOf(s) || !ins.length) return [];
  const on = sharedPins(s), box = h('div', { class: 'se-ticks se-shared' });
  for (const p of ins) {
    const el = h('input', { type: 'checkbox', checked: on.has(p.name.toLowerCase()) });
    el.dataset.pin = p.name;
    el.addEventListener('change', () => edit(() => {
      const names = ins.map(q => q.name).filter(n => (n === p.name ? el.checked : sharedPins(s).has(n.toLowerCase())));
      if (names.length) s.params.shared = names; else delete s.params.shared;
    }));
    box.append(h('label', { class: 'se-tick', 'data-no-i18n': '' }, el, ` ${p.name}`));
  }
  return [field('Shared pins', box, null, 'ticked: one pin for every copy, its net as wide as the pin')];
}

// the sheet's language, the four choices of Source Properties (#6801): a project's drawing's through its Source
// Properties (opts.sourceLanguage: { value(doc), set(choice) }: its HDL file made again, its own kept); a sheet alone's
// its HDL only, an edit of it
function languageBox({ opts, doc, edit, setGenLang }) {
  // (a drawing's: every language, SystemVerilog's too, #8034)
  const own = opts.sourceLanguage, el = h('select', {}, ...SOURCE_LANGUAGES.map(([v, text]) => h('option', { value: v, text })));
  el.value = own ? own.value(doc()) : doc().lang === 'verilog' ? (doc().verilogStandard === 'sv' ? 'systemverilog' : 'verilog') : 'vhdl-93';
  if (own) el.addEventListener('change', () => own.set(el.value));
  else el.addEventListener('change', () => edit(() => { const v = el.value ? hdlOf(el.value) : 'vhdl'; doc().lang = v; setGenLang(v); }));
  return el;
}
