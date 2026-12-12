// The parts of a drawing's Simulate panel shared by the state diagram's (fsm-bottom.js) and the ASM chart's (asm-sim.js,
// #2880): the inputs' controls (a button per bit, a click toggling it; a field per vector), every Try it panel's (#8214),
// and the trace of the last cycles.
import { h } from './dom.js';

const NAME = { 'data-no-i18n': '' }, NAME_MONO = { class: 'mono', 'data-no-i18n': '' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A typed number (0x1F / 1Fh hex, 0b101 / 101b binary, decimal) of `width` bits: its value, or null (not one). */
export function typedNumber(text, width) {
  const s = String(text ?? '').trim().replace(/_/g, '');
  const m = s.match(/^0x([0-9a-f]+)$|^([0-9a-f]+)h$|^0b([01]+)$|^([01]+)b$|^(\d+)$/i);
  if (!m) return null;
  const n = m[1] || m[2] ? parseInt(m[1] || m[2], 16) : m[3] || m[4] ? parseInt(m[3] || m[4], 2) : parseInt(m[5], 10);
  return n <= 2 ** width - 1 ? n : null;
}

/** The controls of an input of values() { name: value } (the state diagram's, the ASM chart's, the Petri net's): its bit
 *  toggled in place, its vector's number typed. */
const plainInput = (i, values) => {
  const max = 2 ** i.width - 1, get = () => Number(values()[i.name] ?? 0);
  return {
    text: () => String(get()), on: () => !!get(),
    toggle: () => { values()[i.name] = get() ? 0 : 1; },
    set: (text) => { const n = typedNumber(text, i.width); if (n == null) return false; values()[i.name] = n; return true; },
    step: (d) => { values()[i.name] = clamp(get() + d, 0, max); },
  };
};

/**
 * The inputs' controls in Try it's panel, one kind in every editor (#240, #8138, #8214), made once per set of inputs and
 * kept (#240: drawn again at every clock edge of Run, a click whose press and release fell on each side of an edge went
 * to an element no longer there):
 *   - a bit: a button "name = 1", green while 1, a click toggling it (as its switch on the drawing);
 *   - a button held (`press`): "name = 1" while it is pressed;
 *   - one the editor sets alone (`fixed`, a clock source): its level shown, disabled;
 *   - a vector (a bus): "name = " and its value's field, the value typed (hex 0x1F, binary 0b101 or decimal, Enter or
 *     leaving it), ↑ / ↓ adding / subtracting 1; a value that is none: the field red, the input as it was.
 * inputs() [{ name, width, title?, text?(), on?(), toggle?(), press?(down), fixed?, set?(text) → false when invalid,
 * step?(d) }]: an input with none of them is values()'s (changed in place); changed() after a change. Returns controls()
 * → the element, showing the values.
 */
export function simInputControls({ inputs, values, changed }) {
  let made = null;   // { key: the inputs (names, widths, kinds), el: their controls, list: the inputs now, set(): the controls show them }
  const kind = (i) => (i.fixed ? 'f' : i.press ? 'p' : i.width === 1 ? 'b' : 'v');
  return () => {
    const list = inputs().map((i) => (i.text ? i : { ...plainInput(i, values), ...i }));
    const key = JSON.stringify(list.map((i) => [i.name, i.width, kind(i)]));
    if (made?.key !== key) {
      const sets = [];
      const now = (k) => made.list[k];   // (the input's handlers of the last call)
      const el = h('div', { class: 'fsm-sim-inputs' }, ...list.map((i, k) => {
        if (i.width === 1 || i.fixed || i.press) {
          const b = h('button', { type: 'button', class: `asm-btn fsm-bit${i.press ? ' fsm-press' : ''}`, 'data-input': i.name, disabled: !!i.fixed,
            title: i.title || (i.press ? 'Press and hold to press the button' : 'Click to toggle the input') });
          if (i.press) {
            const up = () => { if (b.classList.contains('held')) { b.classList.remove('held'); now(k).press(false); changed(); } };
            b.addEventListener('pointerdown', (e) => { if (e.button) return; b.classList.add('held'); b.setPointerCapture?.(e.pointerId); now(k).press(true); changed(); });
            for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, up);
            b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !b.classList.contains('held')) { e.preventDefault(); b.classList.add('held'); now(k).press(true); changed(); } });
            b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') up(); });
          } else if (!i.fixed) b.addEventListener('click', () => { now(k).toggle(); changed(); });
          sets.push(() => {
            const t = `${i.name} = ${now(k).text()}`;
            if (b.textContent !== t) b.replaceChildren(h('span', NAME, t));   // (its name never translated, #4964; its tip translated)
            b.classList.toggle('on', !!now(k).on?.());
          });
          return b;
        }
        const e = h('input', { type: 'text', class: 'asm-input fsm-bus', 'data-input': i.name, spellcheck: 'false', autocomplete: 'off',
          title: i.title || `${i.width} bits: hex 0x1F, binary 0b101 or decimal; ↑ / ↓ add / subtract 1` });
        const apply = () => {
          if (now(k).set(e.value) === false) { e.classList.add('bad'); return; }
          e.classList.remove('bad'); changed(); e.value = now(k).text();   // (as the panel shows it: 0xA → 10)
        };
        e.addEventListener('change', apply);
        e.addEventListener('keydown', (ev) => {
          ev.stopPropagation();   // (the editor's keys, Delete, the arrows, not the drawing's)
          if (ev.key === 'Enter') apply();
          else if (ev.key === 'Escape') { e.classList.remove('bad'); e.value = now(k).text(); e.blur(); }
          else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); e.classList.remove('bad'); now(k).step(ev.key === 'ArrowUp' ? 1 : -1); changed(); e.value = now(k).text(); }
        });
        sets.push(() => { if (document.activeElement !== e) { e.value = now(k).text(); e.classList.remove('bad'); } });
        return h('label', { class: 'fsm-busl' }, h('span', NAME, `${i.name} = `), e);
      }));
      made = { key, el, list, set: () => sets.forEach((f) => f()) };
    }
    made.list = list;
    made.set();
    return made.el;
  };
}

/** The last `n` cycles of a trace ([{ cycle, state, inputs: {}, outputs: {}, next }]), the latest first; none: nothing. */
export function simTraceTable(trace, n = 12) {
  if (!trace.length) return [];
  const pairs = (o) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join(' ');
  return [h('table', { class: 'fsm-table fsm-trace' },
    h('tr', {}, h('th', {}, 'Cycle'), h('th', {}, 'State'), h('th', {}, 'Inputs'), h('th', {}, 'Outputs'), h('th', {}, 'Next state')),
    // (the states' and the signals' names never translated, #4964)
    ...trace.slice(-n).reverse().map((x) => h('tr', {}, h('td', {}, String(x.cycle)), h('td', NAME, x.state), h('td', NAME_MONO, pairs(x.inputs)),
      h('td', NAME_MONO, pairs(x.outputs)), h('td', NAME, x.next))))];
}
