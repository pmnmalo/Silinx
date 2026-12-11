// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System Emulator's header pins as inputs (#5885, core/system-emu-pins.js): an Arduino's, a Pico's or an ESP32's pin
// that no link, shield or USB serial port uses is driven from outside, as a wire to a switch or a push button would. Its
// menu (a click on a pin not driven, a right click or a long press on any) chooses: Not driven (floating: its pull-up's,
// its pull-down's or nothing's), Held at 0, Held at 1, Push button to 0 (pressed: 0, let go: floating, a button to GND
// with the pin's pull-up) or Push button to 1. A click on a held pin turns it over; a push button's pin is pressed while
// the mouse or the finger is down. Each change of a pin's way said in the console.
//
//   const p = headerPins({ wrap, board, set(pin, level), say });   // p.mode(pin, m), p.modes()
import { popupMenu } from './ui.js';

/** The ways a header pin is driven, its menu's entries in their order. */
const PIN_MODES = ['float', 'low', 'high', 'press-low', 'press-high'];

/** The header pins of `wrap` (their dots, `.sys-pin[data-pin]`) of the emulated board `board` (emulationBoards': its
 *  inputs the pins that can be driven) made inputs; set(pin, 0 | 1 | null) drives one. */
export function headerPins({ wrap, board, set, say = () => {}, name = 'Try it: bench' }) {
  const free = new Set((board.inputs || []).filter(x => x.kind === 'pin').map(x => x.pin));
  const modes = new Map(), dots = new Map();
  const vio = `${board.board.vio} V`;
  const level = m => (m === 'low' ? 0 : m === 'high' ? 1 : null);
  const label = m => ({ float: 'Not driven', low: 'Held at 0', high: 'Held at 1', 'press-low': 'Push button to 0 (GND)', 'press-high': `Push button to 1 (${vio})` }[m]);
  function mode(pin, m) {
    if (!free.has(pin)) throw new Error(`${pin} of ${board.id} cannot be driven: a link's, a shield's or its USB serial port's`);
    if (!PIN_MODES.includes(m)) throw new Error(`no way '${m}' to drive a pin (${PIN_MODES.join(', ')})`);
    if ((modes.get(pin) ?? 'float') === m) return;
    if (m === 'float') modes.delete(pin); else modes.set(pin, m);
    set(pin, level(m));
    const d = dots.get(pin);
    d?.classList.toggle('sys-pin-in', m !== 'float'); d?.classList.toggle('sys-pin-btn', m.startsWith('press'));
    say(`${name}: ${board.id}'s ${pin} ${m === 'float' ? 'not driven: floating' : m.startsWith('press') ? `a push button to ${m === 'press-low' ? '0' : '1'}` : `held at ${level(m)}`}.`);
  }
  const menu = (pin, e) => popupMenu(PIN_MODES.map(m => ({ label: label(m), checked: (modes.get(pin) ?? 'float') === m, action: () => mode(pin, m) })), e.clientX, e.clientY);
  for (const dot of wrap.querySelectorAll('.sys-pin[data-pin]')) {
    const pin = dot.dataset.pin;
    dots.set(pin, dot);
    if (!free.has(pin)) { dot.title = `${pin}: a link's, a shield's or the USB serial port's`; continue; }
    dot.classList.add('sys-pin-free');
    dot.title = `${pin}: click to drive it (Held at 0 or 1, a push button); right-click for its menu`;
    dot.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); menu(pin, e); });
    dot.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const m = modes.get(pin) ?? 'float';
      if (m === 'float') { menu(pin, e); return; }
      if (m === 'low' || m === 'high') { mode(pin, m === 'low' ? 'high' : 'low'); return; }
      // (a push button: pressed while down, floating again when let go)
      set(pin, m === 'press-low' ? 0 : 1); dot.classList.add('pressed');
      window.addEventListener('pointerup', () => { set(pin, null); dot.classList.remove('pressed'); }, { once: true });
    });
  }
  return {
    mode,
    modes: () => Object.fromEntries(modes),
  };
}
