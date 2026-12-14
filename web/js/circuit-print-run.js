// Silinx - a circuit's print while Try it runs (#8372, the maintainer's "Imprime o bench", in the place of the old Try it
// view's, web/js/emulator-print.js): one page, its time (the status line's), the drawing as it runs (its boards' LEDs,
// displays and switches as shown) and what Try it's panel shows below the bar (its inputs' and outputs' levels, its
// FPGAs' boxes, its terminals' text); its commands (the bar, buttons, fields, menus, folds, hints) left out.
import { esc } from './dom.js';
import { domSnapshot } from './print-view.js';

const DROP = ['button', 'select', 'input', 'textarea', '.try-bar', '.asm-fold', '.emu-hint', '.emu-rot-btn', '.emu-watch-ch', '.sys-term-in', '.sys-term-real', '.ctx-menu', 'a[href="#"]'];

/** The print view (print-doc.js's `{ title, body, css, app, fit }`) of a circuit run: `snapshot` the drawing's (print.js
 *  `svgSnapshot`, nothing selected), `root` its editor's element (Try it's panel, its status line's time). */
export function runPrintView({ title, snapshot, root }) {
  const time = root.querySelector('.circ-time')?.textContent ?? '', body = root.querySelector('.try-panel .try-body');
  const svg = snapshot.svg;   // (the drawing serialized: markup)
  return {
    title, app: true, fit: { page: true },
    css: '.pv-run-time { margin: 0 0 3mm; font: 10pt system-ui, -apple-system, "Segoe UI", sans-serif; } .pv-run-drawing { margin: 0 0 3mm; }',
    body: `${time ? `<p class="pv-run-time">${esc(time)}</p>` : ''}<div class="pv-run-drawing">${svg}</div>${body ? domSnapshot(body, { drop: DROP }) : ''}`,
  };
}
