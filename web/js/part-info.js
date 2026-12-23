// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit editor's Part Info dialog (#8289): a circuit part's datasheet, as Symbol Info is a symbol's (web/js/symbol-info.js),
// from core/part-datasheet.js (the MCP's part_info's): what the part is, its package and pins, its function and a gate IC's
// truth table, its supply and electrical notes, a board's chip with Show inside's wiring, what a device's
// simulation models and leaves out (#5499), its datasheets. Opened from a
// part's menu on the canvas (web/js/circuit-part-menu.js) and a part's row of the Parts panel (web/js/circuit-parts-panel.js);
// loaded only then (the start-up's bundle). Its labels translated by the interface's dictionary (i18n-circuit.js); its
// data (pins' names, the table's values) marked data-no-i18n.
//
//   import { openPartInfo } from './part-info.js';
//   openPartInfo({ container, type, onClose }) -> { close(), el } (null: no such part)
import { partDatasheet } from '/core/part-datasheet.js';
import { partDef } from '/core/circuit-parts.js';
import { isNodePart } from '/core/bench-doc.js';
import { FIDELITY_HEADS } from '/core/bench-fidelity.js';
import { h } from './dom.js';
import { dialog } from './ui.js';

const raw = (text) => h('span', { 'data-no-i18n': '' }, String(text ?? ''));
// a table: its header translated, its cells data (but `say`'s columns: a pin's direction and function, translated)
function table(cls, head, rows, say = []) {
  return h('table', { class: `pi-table ${cls}` }, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))),
    h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c, i) => h('td', {}, say.includes(i) ? String(c ?? '') : raw(c)))))));
}
const section = (title, ...kids) => h('section', { class: 'pi-section' }, h('h3', {}, title), ...kids);

// the engines that simulate a device ([{ name, notes }], core/bench-kinds.js partFidelity): each note under its kind
const simulation = (engines) => section('Simulation', ...engines.flatMap((f) => [...(f.name ? [h('h4', {}, f.name)] : []),
  h('ul', { class: 'pi-fidelity' }, ...f.notes.map((n) => h('li', { class: `pi-${n.kind}` }, h('b', {}, FIDELITY_HEADS[n.kind]), ': ', h('span', {}, n.text))))]));

/** The part `type`'s datasheet, its body's element (the dialog's), or null. */
function partInfoBody(type) {
  const s = partDatasheet(type);
  if (!s) return null;
  const box = h('div', { class: 'pi-body', 'data-part': s.type });
  box.append(h('div', { class: 'pi-head' }, h('b', { class: 'pi-title' }, s.title), ' ', raw(`(${s.type})`), ' — ', h('span', { class: 'pi-kind' }, s.kind)));
  if (s.about) box.append(h('p', { class: 'pi-about' }, s.about));
  if (s.note) box.append(h('p', { class: 'pi-about' }, s.note));
  const facts = [s.chip && ['Chip', s.chip], s.family && ['Family', s.family], s.package && ['Package', s.package]].filter(Boolean);
  if (facts.length) box.append(h('dl', { class: 'pi-facts' }, ...facts.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, raw(v))])));
  if (s.pins.length) {
    box.append(section('Pins', table('pi-pins', ['Pin', 'Name', 'Direction', 'Function'],
      s.pins.map((p) => [p.n, p.name, p.role, p.function ?? (p.loc ? `package pin ${p.loc}` : '')]), [2, 3])));
  }
  if (s.logic) box.append(section('Function', ...s.logic.map((l) => h('div', { class: 'pi-logic' }, /=/.test(l) ? raw(l) : l))));
  if (s.table) {
    const t = s.table;
    box.append(section('Truth table', ...(t.enable ? [h('div', { class: 'pi-note' }, 'While', ' ', raw(t.enable.join(', ')))] : []),
      table('pi-truth', [...t.cols.map(raw), raw(t.out)], t.rows.map((r) => [...r.in, r.out]))));
  }
  if (s.functionTable) {
    // (a sequential IC's, its datasheet's: its words translated, its levels and pins' names not)
    const f = s.functionTable, word = (v) => /^(count up|count down|shift right|shift left|toggle)$/.test(v);
    box.append(section('Function table', ...(f.section ? [h('div', { class: 'pi-note' }, f.section)] : []),
      h('table', { class: 'pi-table pi-function' }, h('thead', {}, h('tr', {}, ...[...f.cols, ...f.outs].map((c, k) => h('th', { class: k === f.cols.length ? 'pi-out' : '' }, raw(c))))),
        h('tbody', {}, ...f.rows.map((r) => h('tr', {}, ...r.map((v, k) => h('td', { class: k === f.cols.length ? 'pi-out' : '' }, word(v) ? v : raw(v))))))),
      ...f.notes.map((n) => h('div', { class: 'pi-note' }, n))));
  }
  if (s.electrical.length) box.append(section('Supply and electrical', h('ul', { class: 'pi-electrical' }, ...s.electrical.map((l) => h('li', {}, l)))));
  if (s.board) {
    const b = s.board;
    box.append(section('Its chip', h('div', { class: 'pi-chip' }, raw(`${b.device} ${b.package}${b.family ? ` (${b.family})` : ''}`)),
      h('div', { class: 'pi-note' }, 'Its pins wired to the board (Show inside)'),
      table('pi-wiring', ['Pin', 'Board I/O', 'Direction'], b.wiring.map((w) => [w.pin, w.to, w.dir]))));
  }
  // (what the simulation of a device models and leaves out, #5499: its engines' modules read only here, then its section in
  // its place)
  const d = partDef(type);
  if (isNodePart(d)) {
    const place = h('div', { class: 'pi-simulation-place' });
    box.append(place);
    import('/core/bench-kinds.js').then((k) => { const f = k.partFidelity(d); if (f.length) place.replaceWith(simulation(f)); else place.remove(); }, () => place.remove());
  }
  if (s.links.length) {
    box.append(section('Datasheets', h('ul', { class: 'pi-links' }, ...s.links.map((l) => h('li', {}, l.url
      ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', 'data-no-i18n': '' }, l.text) : raw(l.text))))));
  }
  return box;
}

export function openPartInfo({ container, type, onClose }) {
  const body = partInfoBody(type);
  if (!body) return null;
  let closeDlg = null, closed = false;
  const close = () => { if (closed) return; closed = true; closeDlg?.(null); onClose?.(); };
  // (keys typed in it stay in it: the editor's shortcuts listen on the window)
  body.addEventListener('keydown', (e) => e.stopPropagation());
  dialog({ title: 'Part Info', body, buttons: [{ label: 'Close', value: null }], host: container, className: 'pi-dlg', width: 'min(860px, 96%)',
    onOpen: (o) => { closeDlg = o.close; } }).then(close);
  return { el: body, close };
}
