// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System Emulator's terminals (out of mountSystemEmulator in web/js/bench-emu-view.js, #405, #8135): one per
// terminal node of the run, in its side panel: its text, a line typed and Enter sent to the run, or to the real board it
// is joined to (#5449). The bench's Try it's terminals its drawing shows: a row each, its Real Board alone, the drawn
// Terminal showing the board's text and sending its line to it while joined (#8475).
//
//   terms.replaceChildren(...terminalViews({ ready, opts, reals, say, changed }));
import { h } from './ui.js';
import { termCaption } from '/core/bench-run.js';
import { realBoardControl } from './bench-serial-ui.js';

/** The terminals of the run `ready` (its `terminals`, their nodes' in `opts.system()`), each its Real Board control kept
 *  in `reals` (by node); changed(): a drawn terminal's Real Board's text or state changed. */
export function terminalViews({ ready, opts, reals, say, changed = () => {} }) {
  return ready.terminals.map(id => {
    const u = opts.system().nodes.find(n => n.id === id)?.interfaces[0];
    // (the bench's Try it: those its drawing shows, its Terminal parts, their text and line its; their Real Board here,
    // #8372 phase 4, #8475)
    if (opts.drawn?.(id)) {
      const rb = realBoardControl({ id, system: opts.system, out: h('pre', { hidden: true }), say, changed });
      reals.set(id, rb);
      return h('section', { class: 'sys-term sys-term-drawn', 'data-term': id }, h('div', { class: 'sys-term-cap' }, h('span', {}, termCaption(id, u, opts.system())), rb.el));
    }
    const out = h('pre', { class: 'sys-term-out', 'data-term': id });
    const input = h('input', { type: 'text', class: 'asm-input sys-term-in', placeholder: 'Type a line, Enter sends it', spellcheck: 'false' });
    // (joined to a real board, #5449: its port's text, the line typed sent to the board)
    const rb = realBoardControl({ id, system: opts.system, out, say });
    reals.set(id, rb);
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const bytes = [...new TextEncoder().encode(`${input.value}\n`)];
      if (rb.connected()) rb.send(bytes); else ready.send(id, bytes);
      input.value = '';
    });
    return h('section', { class: 'sys-term' }, h('div', { class: 'sys-term-cap' }, h('span', {}, termCaption(id, u, opts.system())), rb.el), out, input);
  });
}

/** The terminals' text of the run's `report`, a real board's (in `reals`, by node) while joined (#8475). */
export function termTexts(report, reals) {
  const t = { ...report?.terminals };
  for (const [id, rb] of reals) if (rb.connected()) t[id] = rb.text();
  return t;
}
