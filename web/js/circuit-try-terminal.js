// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Terminal's line typed on the bench's Try it (#7785, its decision 1: the bench run on its own drawing, its Terminals with
// it): a click on a Terminal's screen opens a line over it, Enter sends it (its newline added by the run) and keeps it
// open for the next, Escape or a click elsewhere closes it; as the System Emulator's terminal panel's line
// (web/js/system-emu-view.js). Loaded by the circuit editor's Try it (web/js/circuit-try-input.js).
import { h } from './ui.js';

let open = null;   // (the one line open: { el, close })

/** The line typed over the screen `screen` (an element: its place on the page) in `root` (the editor's), each line sent
 *  by `send(line)`. Closes any other open line first. */
export function typeLine(root, screen, send) {
  open?.close();
  const r = screen.getBoundingClientRect();
  const el = h('input', { type: 'text', class: 'asm-input circ-term-line', placeholder: 'Type a line, Enter sends it', spellcheck: 'false' });
  Object.assign(el.style, { position: 'fixed', left: `${r.left}px`, top: `${r.bottom - 24}px`, width: `${Math.max(120, r.width)}px` });
  const close = () => { if (open?.el !== el) return; open = null; el.remove(); };
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();   // (the editor's keys not taken: Delete, the arrows)
    if (e.key === 'Enter') { send(el.value); el.value = ''; } else if (e.key === 'Escape') close();
  });
  el.addEventListener('blur', close);
  open = { el, close };
  root.append(el);
  el.focus();
}

/** The open line closed (Try it stopped). */
export function closeLine() { open?.close(); }
