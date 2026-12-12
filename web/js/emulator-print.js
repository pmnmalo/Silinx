// The Board Emulator's print view (#1512): the board as shown (its LEDs, displays, switches and buttons in their
// current state, the VGA monitor's picture), its Watch and the emulation's time; the commands (the toolbar, the
// Watch's list of signals and its rows' CH1 / CH2, #6812, the knob's arrows), the hints and the messages left out.
import { esc } from './dom.js';
import { domSnapshot } from './print-view.js';

// (the time: above the copy; the Silinx interface shows it on the board, web/js/tasks-emu.js)
const DROP = ['select', '.emu-hint', '.emu-rot-btn', '.emu-watch-ch', '.emu-box:has(.emu-log)', 'a[href="#"]', '.stat', '.asm-cap'];

/** { body, app, fit } (one page) of the emulator whose board is in `main`, its side panel `side`, its time in `stat` (the toolbar's). */
export function emuPrintView({ main, side, stat }) {
  return {
    app: true, fit: { page: true },
    css: '.pv-emu-time { margin: 0 0 3mm; font: 10pt system-ui, -apple-system, "Segoe UI", sans-serif; }',
    body: `<p class="pv-emu-time">${esc(stat.textContent)}</p>${domSnapshot(main, { drop: DROP })}${side ? domSnapshot(side, { drop: DROP }) : ''}`,
  };
}

// (Try it's: its terminals' inputs and Real Board… controls, its side panel's fold, its zoom's and steps' buttons too)
const SYS_DROP = [...DROP, '.sys-term-in', '.sys-term-real', '.asm-fold', 'button'];
/** Try it's print view (the System Emulator, web/js/system-emu-view.js `root`, #8135: the Board Emulator's #1512): its
 *  boards as shown, its side panel (each FPGA's model, engine, Watch; its terminals' text) and its time (its status
 *  line's first field), one page. */
export function sysEmuPrintView(root) {
  const main = root.querySelector('.sys-emu-main'), side = root.querySelector(':scope > .asm-body > .asm-side');
  const time = root.querySelector(':scope > .doc-status .ds-f')?.textContent ?? '';
  return {
    app: true, fit: { page: true },
    css: '.pv-emu-time { margin: 0 0 3mm; font: 10pt system-ui, -apple-system, "Segoe UI", sans-serif; }',
    body: `<p class="pv-emu-time">${esc(time)}</p>${domSnapshot(main, { drop: SYS_DROP })}${side ? domSnapshot(side, { drop: SYS_DROP }) : ''}`,
  };
}
