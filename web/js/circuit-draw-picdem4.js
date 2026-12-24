// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 4's own parts on the bench (#10068, web/js/circuit-draw-board.js, loaded with its drawing when first drawn):
// its eight LEDs, its buttons S1, S2 (RESET) and S3, its four potentiometers' arrows, where the board has them
// (web/js/emulator-picdem4.js PICDEM4_PLACES), as they are at rest, and on the bench's run (Try it) as the board shows
// them: `live` its state (core/bench-emu-picdem4.js picdem4State's { leds, held, analog }, with the buttons as set, `ins`).
// Its LCD's glass stays blank: its tip says so. In the board's drawing's coordinates.
import { sv } from './dom.js';
import { PICDEM_4 as B } from '/packages/silinx-pic24/src/pic16/picdem4-pins.js';
import { PICDEM4_PLACES } from './emulator-picdem4.js';
import { nudges, tipArea } from './circuit-draw-explorer.js';
import { buttonPart, knobArrow, ledPart } from './circuit-draw-picdem-parts.js';
import { tipped } from './circuit-draw-tips.js';
export { picdem4Art as picdemArt } from './emulator-picdem4.js';

const REST = 0.5;   // (a potentiometer half way; core/bench-emu-picdem4.js's)
const TIPS = {
  LCD1: 'LCD 16x2: not simulated yet (a second PIC, U3, drives it)',
  S2: 'Button S2 (MCLR, the reset)',
  ...Object.fromEntries(Object.entries(B.leds).map(([d, pin]) => [d, `LED ${d} (${pin})`])),
  ...Object.fromEntries(Object.entries(B.buttons).filter(([s]) => s !== 'S2').map(([s, pin]) => [s, `Button ${s} (${pin})`])),
  ...Object.fromEntries(Object.entries(B.analog).map(([r, pin]) => [r, `Potentiometer ${r} (${pin}): 0 to 5 V`])),
};

/** The PICDEM 4's parts drawn into `art` (its drawing's group), `live` what it shows on the bench's run, or null. */
export function drawPicdemParts(art, live = null) {
  for (const q of PICDEM4_PLACES) {
    const tip = TIPS[q.part];
    if (q.kind === 'led') art.append(ledPart(q, live?.leds?.[q.part] ?? 0, tip));
    else if (q.kind === 'btn') art.append(buttonPart(q, live, tip, 'grey'));
    else if (q.kind === 'lcd') art.append(tipArea(q, tip));
    else {
      const v = live?.analog?.[q.part] ?? REST;
      art.append(tipped(sv('path', { d: knobArrow(q, v), class: 'circ-p2p-arrow', 'data-part': q.part }), tip), tipArea(q, tip));
      // (four close together, their names over and under them: the − and + on the white base, over the pin's name, the
      // value small, beside the potentiometer's)
      if (live) art.append(...nudges(q, q.x, q.y + 41, `${Math.round(v * 100)} %`, { gap: 14, up: 46, side: 7, cls: 'circ-p4d-val' }));
    }
  }
}
