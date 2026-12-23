// The schematic editor's symbols palette (#405: out of mountSchEditor in sch-editor.js): the categories and the
// search, the symbols listed with their drawings, a symbol picked to place (its Symbol Info shown), the collapsed
// categories remembered.
import { SYMBOLS, SYMBOL_CATEGORIES, defaultParams, symbolDef } from '/core/schdoc.js';
import { bodySvg, r1 } from './sch-svg.js';
import { devicePrimitives } from '/core/primitives.js';
import { naturalCompare } from '/core/hier-order.js';
import { h, sv } from './dom.js';
import { fitQualifier, iecQualifier } from '/core/symbol-standard.js';
import { getSymbolStandard } from './symbol-standard.js';
import { attachSymbolTip, hideSymbolTip, TIP_W, TIP_H } from './symbol-tip.js';
import { popupMenu } from './ui.js';
import { noDeviceOpen } from './project-device-flag.js';
import { trustedHtml } from '../../core/trusted-types.js';

/** A symbol's drawing, small (the Symbols panel's, the circuit editor's Parts panel's, #4062): an <svg> W × H of class
 *  cls, the symbol (sym, its def: core/schdoc.js symbolDef) scaled down to fit, centred. In IEC 60617-12 (std, Settings ▸
 *  Schematic Symbols' by default) a gate's, an inverter's or a buffer's qualifier in its box (&, ≥1, =1, 1), or the
 *  qualifier given (an MSI block's: CTR, MUX…) in its body, as large as the box lets it at that size (#4524: its texts
 *  are not the preview's, they would be too small). */
// (a qualifier's smallest size in a thumbnail, its card's larger: #4531)
const MIN_Q = 4;
export function symbolPreview(sym, def, { W = 54, H = 34, cls = 'se-pv', std = getSymbolStandard(), qualifier = null, zoom = 1 } = {}) {
  // (zoom: how much larger than its size on the sheet it may be drawn, a tip's card's)
  const pad = 4, sc = Math.min(zoom, (W - 2 * pad) / def.w, (H - 2 * pad) / def.h);
  const ox = (W - def.w * sc) / 2, oy = (H - def.h * sc) / 2;
  const s = sv('svg', { class: cls, viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  s.innerHTML = trustedHtml(`<g transform="translate(${r1(ox)},${r1(oy)}) scale(${r1(sc * 100) / 100})">${bodySvg(sym, def, std)}</g>`);
  // (an MSI block's too, always, as its tip's card draws it, #4531: one too long for its box on two lines at its '/'
  // (BCD/7SEG), else smaller)
  const text = (x, y, size, label) => s.append(sv('text', { class: 'pv-q', x: r1(x), y: r1(y), 'font-size': size, 'text-anchor': 'middle', 'data-no-i18n': 'true' }, label));
  if (std === 'iec') for (const { label, x, y, w, h: bh } of qualifierBoxes(def, qualifier)) {
    const box = { x: ox + x * sc, y: oy + y * sc, w: w * sc, h: bh * sc }, f = fitQualifier(label, box, { max: 14 * Math.max(1, sc) });
    const cut = label.indexOf('/') + 1;
    if (f.fits || !qualifier) text(f.x, f.y, f.size, label);
    else if (cut > 0 && cut < label.length) {
      const lines = [label.slice(0, cut), label.slice(cut)];
      const g = fitQualifier(lines[0].length >= lines[1].length ? lines[0] : lines[1], { ...box, h: box.h / 2 }, { min: MIN_Q, max: 14 * Math.max(1, sc) });
      lines.forEach((l, k) => text(g.x, box.y + box.h / 2 + g.size * (k ? 1.05 : -0.05), g.size, l));
    } else { const g = fitQualifier(label, box, { min: MIN_Q, max: 14 * Math.max(1, sc) }); text(g.x, g.y, g.size, label); }
  }
  return s;
}
// the IEC qualifiers of a symbol's drawing: [{ label, x, y, w, h (its box, the symbol's coordinates) }]: a gate's, an
// inverter's or a buffer's, a row each (bodySvg's boxes); else the qualifier given in its body
function qualifierBoxes(def, qualifier) {
  if (def.shape === 'gate' || def.shape === 'inv' || def.shape === 'buf') {
    const n = def.rows || 1, pitch = def.gh || def.body.h / n, fn = def.shape === 'gate' ? def.gate : def.shape;
    const w = def.shape === 'gate' ? 40 : def.body.w;
    return [...Array(n).keys()].map((r) => ({ label: iecQualifier(fn), x: 20, y: r * pitch, w, h: pitch })).filter((q) => q.label);
  }
  return qualifier ? [{ label: qualifier, ...def.body }] : [];
}

/** { catSel, renderPalette, search, symInfo } of mountSchEditor (device(), doc(), infoItem(), modules(), placing(): its current values). */
export function mountSchPalette(ctx) {
  const {
    device, doc, infoItem, itemTarget, left, modules, openInfo, placing, readOnly, showSymInfo, startPlace, setInfoItem
  } = ctx;

  // ---------------- left: symbols palette
  const search = h('input', { type: 'search', class: 'se-search', placeholder: 'Search symbols…' });
  const catSel = h('select', { class: 'se-cat', 'aria-label': 'Categories' });
  const symList = h('div', { class: 'se-symlist' });
  const symInfo = h('div', { class: 'se-syminfo' });
  left.append(h('div', { class: 'se-cap', text: 'Symbols' }), h('div', { class: 'se-lefttools' }, h('label', { text: 'Categories' }), catSel, search), symList, symInfo);
  const collapsed = new Set();
  function paletteItems() {
    const items = [];
    for (const [type, S] of Object.entries(SYMBOLS)) {
      if (type === 'module' || S.hidden) continue;
      // (a project with no device: no device primitive, #3891; its HDL blocks the bench's, #7892)
      if (noDeviceOpen() && S.prim) continue;
      // (a device primitive: of the project's family only, #791)
      if (S.families && !S.families.includes(device()?.family)) continue;
      // parameterised symbols listed under their Xilinx-style names (D2_4E, DEMUX1_4...), then the generic one
      for (const pr of S.presets || []) items.push({ type, cat: S.category, title: pr.title, desc: pr.description || S.description, params: { ...pr.params }, preset: pr.title });
      // (the decoders and encoders by their presets only: the generic DECODER / ENCODER are the same symbols, #301)
      if (!S.presetsOnly) items.push({ type, cat: S.category, title: S.paletteTitle || S.title, desc: S.paletteDescription || S.description, params: {} });
    }
    // (the device primitives in their family's order, #791)
    const order = devicePrimitives(device()?.family).map(p => p.type);
    const prims = items.filter(it => SYMBOLS[it.type].prim).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    items.forEach((it, k) => { if (SYMBOLS[it.type].prim) items[k] = prims.shift(); });
    // (not a test bench, #332: a Simulation-only source, or a module without ports, which a schematic cannot connect)
    for (const m of Object.values(modules()).filter(x => !x.block && !x.testbench && x.ports?.length).sort((a, b) => naturalCompare(a.name, b.name))) {
      if (m.name === doc().name) continue;
      items.push({ type: 'module', cat: 'Project modules', title: m.name, desc: `${m.ports?.length || 0} ports${m.lang ? ` · ${m.lang.toUpperCase()}` : ''}${m.file ? ` · ${m.file}` : ''}`, params: { module: m.name, generics: {} } });
    }
    return items;
  }
  function previewSvg(it, opts) {
    const sym = { id: 'pv', type: it.type, x: 0, y: 0, rot: 0, mirror: false, name: '', params: { ...defaultParams(it.type), ...it.params } };
    return symbolPreview(sym, symbolDef(sym, modules()), opts);
  }
  function renderPalette() {
    const q = search.value.trim().toLowerCase();
    const cat = catSel.value;
    const items = paletteItems().filter(it => (cat === '<all>' || it.cat === cat) && (!q || `${it.title} ${it.type} ${it.desc}`.toLowerCase().includes(q)));
    hideSymbolTip();
    symList.replaceChildren();
    const cats = [...SYMBOL_CATEGORIES];
    for (const c of cats) {
      const its = items.filter(i => i.cat === c);
      if (!its.length && !((c === 'Project modules' || c === 'Device Primitives') && cat === c)) continue;
      const open = !collapsed.has(c) || q;
      const head = h('div', { class: `se-cathead${open ? ' open' : ''}`, text: `${c} (${its.length})`, onclick: () => { if (collapsed.has(c)) collapsed.delete(c); else collapsed.add(c); renderPalette(); } });
      symList.append(head);
      if (!open) continue;
      if (!its.length) symList.append(h('div', { class: 'se-empty', text: c === 'Device Primitives' ? 'No device primitives for this device\'s family' : 'No other modules in the project' }));
      for (const it of its) {
        const row = h('div', {
          class: `se-symrow${placing() && placing().type === it.type && (placing().preset || null) === (it.preset || null) && (it.type !== 'module' || placing().params.module === it.params.module) ? ' active' : ''}`,
          draggable: 'true', title: it.desc,
        }, previewSvg(it), h('span', { class: 'nm', 'data-no-i18n': true, text: it.title }));
        // (its tip a card: its drawing larger, what it does, how it is drawn, #4524)
        attachSymbolTip(row, '.sch-editor', () => ({ fn: SYMBOLS[it.type].gate || null }), () => previewSvg(it, { W: TIP_W, H: TIP_H, zoom: 2 }));
        row.addEventListener('click', () => { setInfoItem(it); startPlace(it); showSymInfo(it); });
        // (on a tablet, a long press: no menu, its browser's nor ours; with a mouse, the right click's, #1990)
        row.addEventListener('pointerdown', e => { row.pointerType = e.pointerType; });
        row.addEventListener('contextmenu', e => {
          e.preventDefault();
          if (row.pointerType === 'touch' || row.pointerType === 'pen') return;
          setInfoItem(it); showSymInfo(it);
          popupMenu([{ label: 'Symbol Info…', shortcut: 'F1', action: () => openInfo(itemTarget(it)) }, ...(readOnly ? [] : [{ label: 'Place Symbol', action: () => startPlace(it) }])], e.clientX, e.clientY);
        });
        row.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-silinx-symbol', JSON.stringify(it)); e.dataTransfer.effectAllowed = 'copy'; });
        Object.assign(row.style, { webkitTouchCallout: 'none', webkitUserSelect: 'none', userSelect: 'none' });
        symList.append(row);
      }
    }
  }
  // the small info box under the palette: first sentence of the datasheet + More… (Symbol Info)

  return { catSel, renderPalette, search, symInfo };
}
