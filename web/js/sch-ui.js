// The schematic editor's small helpers (#405: out of mountSchEditor in sch-editor.js): a message said in the console
// (#8599: never over the canvas, docs/UI-GUIDELINES.md), and a text asked for in a box at a point of the sheet.
import { h } from './dom.js';

/** { flash, promptBox } of mountSchEditor (view(): its current values; onMessage(text, level): the host's console). */
export function mountSchUi(ctx) {
  const {
    container, canvas, svg, view, onMessage
  } = ctx;

  // ---------------- small UI helpers
  // (its level, #8599: 'error' a refusal, its Errors tab; 'warn' an edit that did what it could, its Warnings tab; 'info')
  function flash(msg, level = 'info') { onMessage?.(msg, level); }
  function promptBox(pt, label, value) {
    return new Promise(resolve => {
      const r = svg.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
      const x = Math.min(cr.width - 220, Math.max(4, pt.x * view().s + view().tx + (r.left - cr.left) + 8));
      const y = Math.min(cr.height - 60, Math.max(4, pt.y * view().s + view().ty + (r.top - cr.top) + 8));
      const input = h('input', { type: 'text', value: value || '' });
      const box = h('div', { class: 'se-prompt', style: `left:${x}px;top:${y}px` }, h('label', { text: label }), input);
      let done = false;
      const end = v => { if (done) return; done = true; box.remove(); container.focus({ preventScroll: true }); resolve(v); };
      // (Enter's default prevented: its keypress would press the button of a dialog the name opens, #2170)
      input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(input.value.trim() || null); } else if (e.key === 'Escape') end(null); });
      input.addEventListener('blur', () => setTimeout(() => end(input.value.trim() || null), 0));
      canvas.append(box);
      setTimeout(() => { input.focus(); input.select(); }, 0);
    });
  }

  return { flash, promptBox };
}
