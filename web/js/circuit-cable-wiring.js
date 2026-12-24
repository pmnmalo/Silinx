// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A selected cable's wiring in the circuit editor's Properties (#6657, the System editor's Wiring view's, #5216, as a
// table): a row per wire of the cable (core/bench-check.js analyzeSystem's wires, its link the cable): its signal, the
// pin at each end (an FPGA's package pin after it, what its board says the pin is its tip), the levels, its arrow towards
// the input; a wire whose levels the check warned of (a 5 V output on a 3.3 V input) marked hot, its warning its tip (the
// warning itself the console's, the System's check). The cable's first end (`a`) on the left, as in the Wiring view.
import { h } from './ui.js';
import { t } from './i18n.js';

const volts = (e) => (e.volts != null ? `${e.volts} V` : '');
const lc = (s) => String(s ?? '').toLowerCase();
// an end's pin, an FPGA's package pin after it; its tip what the pin is on its board, its I/O standard, on what condition it takes 5 V (#5498)
function pinCell(e) {
  const tip = [e.place, e.std, e.takes5V && t(`takes 5 V only ${e.takes5V}`)].filter(Boolean).join(' · ');
  return h('td', { class: 'pin', ...(tip ? { title: tip } : {}) }, e.loc ? `${e.pin} · ${e.loc}` : e.pin);
}

/** The block of the cable `cable` ({ a, b }) with its wires `wires` (analyzeSystem's, the cable's only). */
export function cableWiringBlock(cable, wires) {
  const a = String(cable.a).split('.')[0], b = String(cable.b).split('.')[0];
  const title = h('div', { class: 'circ-lib-title' }, 'Wiring');
  if (!wires.length) return h('div', { class: 'circ-info circ-cable-wiring' }, title, h('div', { class: 'circ-note' }, 'No wires: no link joins two resolved interfaces'));
  const head = h('tr', {}, h('th', {}, 'Signal'), h('th', { colspan: 2, 'data-no-i18n': 'true' }, a), h('th', {}), h('th', { colspan: 2, 'data-no-i18n': 'true' }, b));
  const rows = wires.map((w) => {
    // (each end on its node's side: the wire's driver may be either)
    const toRight = lc(w.from.node) === lc(a), [left, right] = toRight ? [w.from, w.to] : [w.to, w.from];
    const hot = (w.warnings ?? []).length > 0;
    return h('tr', { class: `circ-cable-wire${hot ? ' hot' : ''}`, 'data-signal': w.signal, 'data-no-i18n': 'true', ...(hot ? { title: w.warnings.join('\n') } : {}) },
      h('td', { class: 'sig' }, w.signal), pinCell(left), h('td', { class: 'volts' }, volts(left)),
      h('td', { class: 'dir' }, `${hot ? '⚠ ' : ''}${toRight ? '→' : '←'}`), pinCell(right), h('td', { class: 'volts' }, volts(right)));
  });
  return h('div', { class: 'circ-info circ-cable-wiring' }, title, h('table', {}, head, ...rows));
}
