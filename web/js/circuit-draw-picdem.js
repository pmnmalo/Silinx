// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 2 Plus's own parts on the bench (#5506, web/js/circuit-draw-board.js, loaded with its drawing when first
// drawn): its LEDs D5 to D2, its buttons S1 (RESET), S2 and S3, its LCD's rows, its potentiometer R16's arrow, its thermal
// sensor's reading and its buzzer, where the board has them (web/js/emulator-picdem2plus.js PICDEM_PLACES), as they are at
// rest, and on the bench's run (Try it) as the board shows them: `live` its state (core/bench-emu-picdem.js picdemState's
// { leds, held, analog, lcd, buzzer }, with the buttons as set, `ins`). Pressed and set as the Explorer 16/32's
// (web/js/circuit-draw-explorer.js). Each its tip, its name and pin. In the board's drawing's coordinates.
import { sv } from './dom.js';
import { PICDEM_2_PLUS as B } from '/packages/silinx-pic24/src/pic16/picdem2plus-pins.js';
import { PICDEM_PLACES, picdemPotArrow } from './emulator-picdem2plus.js';
import { nudges, tipArea } from './circuit-draw-explorer.js';
import { tipped } from './circuit-draw-tips.js';
export { picdemArt } from './emulator-picdem2plus.js';

// (their values at rest: R16 half way, 25 °C; core/bench-emu-picdem.js's)
const REST = { R16: 0.5, TC74: 25 };
// (the thermal sensor's reading, under U5)
const TC74 = { part: 'TC74', x: 270, y: 432 };
const TIPS = {
  LCD1: 'LCD 16x2 (D4-D7 RD0-RD3, RS RA3, R/W RA2, E RA1)',
  R16: 'Potentiometer R16 (RA0): 0 to 5 V',
  P1: 'Buzzer P1 (RC2)',
  S1: 'Button S1 (MCLR, the reset)',
  TC74: 'Temperature sensor TC74 (I²C address 0x4D), °C',
  ...Object.fromEntries(Object.entries(B.leds).map(([d, pin]) => [d, `LED ${d} (${pin})`])),
  ...Object.fromEntries(Object.entries(B.buttons).map(([s, pin]) => [s, `Button ${s} (${pin})`])),
};

/** The PICDEM 2 Plus's parts drawn into `art` (its drawing's group), `live` what it shows on the bench's run, or null. */
export function drawPicdemParts(art, live = null) {
  for (const q of PICDEM_PLACES) {
    const { x, y, w, h } = q, tip = TIPS[q.part];
    if (q.kind === 'led') {
      const v = live?.leds?.[q.part] ?? 0;
      art.append(tipped(sv('circle', { cx: x, cy: y + h / 2, r: w / 2, 'data-part': q.part, class: `circ-bd-led circ-p2p-led${v > 0.05 ? ' circ-bd-on' : ''}`, ...(v > 0.05 ? { 'fill-opacity': 0.3 + 0.7 * v } : {}) }), tip));
    } else if (q.kind === 'btn') {
      const on = !!(live?.held?.[q.part] || live?.ins?.[`${q.part}0`]);
      art.append(tipped(sv('g', { 'data-part': q.part, ...(live ? { 'data-input': 'bd-btn', 'data-res': q.part, 'data-lever': '0' } : {}) },
        sv('rect', { x: x - w / 2, y, width: w, height: h, rx: 3, class: `circ-bd-btn circ-bd-btn-dark${on ? ' circ-bd-pressed' : ''}` }),
        sv('circle', { cx: x, cy: y + h / 2, r: w * (on ? 0.25 : 0.3), class: 'circ-bd-cap circ-bd-cap-dark' })), tip));
    } else if (q.kind === 'lcd') {
      art.append(tipArea(q, tip));
      // (its two rows of 16 characters, as the HD44780 shows them)
      (live?.lcd ?? []).slice(0, 2).forEach((s, r) => art.append(sv('text', { x: x - w / 2 + 14, y: y + 34 + r * 30, class: 'circ-exp-lcd', 'data-row': String(r), 'data-no-i18n': 'true' }, s)));
    } else if (q.kind === 'pot') {
      const v = live?.analog?.R16 ?? REST.R16;
      art.append(tipped(sv('path', { d: picdemPotArrow(v), class: 'circ-p2p-arrow', 'data-part': q.part }), tip), tipArea(q, tip));
      if (live) art.append(...nudges(q, x - 16, 267, `${Math.round(v * 100)} %`));   // (under its name, clear of the RE port's holes)
    } else {
      art.append(tipArea(q, tip));
      const s = live?.buzzer;
      if (s?.sounding) art.append(sv('circle', { cx: x, cy: y + h / 2, r: w / 2 - 6, class: 'circ-p2p-sound', 'data-part': q.part }), sv('text', { x, y: y + h / 2 + 24, 'text-anchor': 'middle', class: 'circ-exp-val', 'data-value': q.part, 'data-no-i18n': 'true' }, `${s.hz} Hz`));
    }
  }
  art.append(tipArea({ x: 270, y: 377, w: 69, h: 47 }, TIPS.TC74));
  if (live) art.append(...nudges(TC74, TC74.x, TC74.y, `${Math.round(live.analog?.TC74 ?? REST.TC74)} °C`));
}
