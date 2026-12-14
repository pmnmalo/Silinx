// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench's Try it's switches and buttons for a finger (#8520, the old Try it view's, #5121): on a phone a board's own
// switches and buttons on the bench's drawing are too small to touch, so each FPGA's box of its Try it panel has a strip
// repeating them, large, in the board's order: each with the board's name of it (SW0, BTN1) and the design's bit it
// drives ("—" for none). A switch's tap toggles it, a button is held while the finger is down: the same input a tap on
// the drawing sets (web/js/circuit-try-input.js: the run's face's board()), and both show the same state, the run's (its
// boards()' ins). Shown on a phone only (web/css/phone.css); a board with no switch nor button has none. Loaded by the
// bench's Try it (web/js/circuit-try-bench.js).
import { h } from './dom.js';

/**
 * Each FPGA box in `boxes` (the run's panel's, `.sysemu-fpga[data-node]`) given its strip once its board is drawn, and
 * every strip's state brought up to the run's: `root` the editor's element (its drawing), `model()` the bench's circuit,
 * `face` the run's (board(), boards()), `wiring(node)` the board's inputs the design uses ({ res, idx, pin }), `render()`
 * the drawing again. Called on every frame of the run.
 */
export function touchStrips({ boxes, root, model, face, wiring, render }) {
  for (const box of boxes.querySelectorAll('.sysemu-fpga[data-node]')) {
    const part = model().parts.find((p) => (p.label || p.id) === box.dataset.node);
    if (!part) continue;
    let strip = box.querySelector(':scope > .emu-touch');
    if (!strip) {
      strip = stripOf(root, part.id, face, wiring(box.dataset.node) ?? [], render);
      if (!strip) continue;
      box.querySelector(':scope > h4')?.after(strip) ?? box.prepend(strip);
    }
    const ins = face.boards()[part.id]?.ins ?? {};
    for (const b of strip.children) {
      const on = !!ins[b.dataset.key];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }
}

// the strip of the board part `id`, its switches and buttons as its drawing has them; null while it is not drawn, or when it
// has none
function stripOf(root, id, face, uses, render) {
  const parts = [...root.querySelectorAll(`[data-id="${CSS.escape(id)}"] .circ-board-art :is([data-input=bd-sw], [data-input=bd-btn])`)];
  if (!parts.length) return null;
  const strip = h('div', { class: 'emu-touch', role: 'group', 'aria-label': 'Switches and buttons' });
  for (const el of parts) {
    const sw = el.dataset.input === 'bd-sw', res = el.dataset.res, k = Number(el.dataset.lever), key = `${res}${k}`;
    const bit = uses.find((x) => x.res === res && x.idx === k)?.pin ?? null;
    const set = (on) => { face.board(id, res, k, on); render(); };
    const b = h('button', { type: 'button', class: `emu-touch-${sw ? 'sw' : 'btn'}${bit ? '' : ' nc'}`, 'aria-pressed': 'false', 'data-key': key, 'data-part': el.dataset.part },
      h('span', { class: 'res', 'data-no-i18n': true }, (el.dataset.part || key).toUpperCase()), h('span', { class: 'bit', 'data-no-i18n': true }, bit || '—'));
    if (sw) b.addEventListener('click', () => set(!face.boards()[id]?.ins?.[key]));
    else {
      // (held while the finger is down, as a press on the drawing: let go when it lifts, wherever it is then)
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* (a test's event) */ } set(true); });
      for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => set(false));
    }
    strip.append(b);
  }
  strip.addEventListener('contextmenu', (e) => e.preventDefault());   // (a long press: no menu, as on the board, #1985)
  return strip;
}
