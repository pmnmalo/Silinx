// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The processor boards' own LEDs and buttons on the bench (#8366, web/js/circuit-draw-board.js), where their drawings
// have them: the micro:bit's display (its 25 LEDs), its buttons A and B and its touch logo (#8536: held while pressed), the MSP430 LaunchPads' LEDs (the G2ET's D1,
// D2 and RGB D3; the FR2433's LED1 and LED2) and buttons (S1; S1 and S2), the Nucleos' B1, the Black Pill's KEY, the Arduino Uno R4
// Minima's TX and RX LEDs,
// and the WiFi's with its matrix of 96 (#10124). Drawn at rest, and on
// the bench's run (Try it) as the board shows them: `live` its state (core/bench-emu.js boardStates': a micro:bit's
// display `brightness`, 0 to 9; a LaunchPad's `lights`, by name; an Uno R4 WiFi's `matrix`, 0 to 1), with its buttons as set (`ins`). A button is pressed
// while held (data-input bd-btn, its name its resource), as the Explorer 16/32's (web/js/circuit-draw-explorer.js). In the
// board's drawing's coordinates. Each its tip, its name and pin (#8517).
import { sv } from './dom.js';
import { mcuBoard } from '/core/bench-doc.js';
import { microbitLedAt, MICROBIT_BUTTONS, MICROBIT_LOGO } from './emulator-microbit-art.js';
import { UNO_R4_LEDS } from './emulator-arduino.js';
import { UNO_R4_WIFI_LEDS, matrixLedAt } from './emulator-arduino-r4-wifi.js';
import { msp430Art } from './emulator-msp430.js';
import { stm32Art } from './emulator-stm32.js';
import { partTip, tipped } from './circuit-draw-tips.js';

/** The colours a processor board's own LED (`led`) and its power LED (`power`) are lit in, as its maker's documents have them (#10541: each one's
 *  document in docs/SPECIFICATION.md); red for a board or a LED not here. The LaunchPads' are their table's (core/boards-mcu.js `leds`). */
export const LED_COLOURS = {
  'arduino-uno': { led: 'yellow', power: 'green' },
  'arduino-nano': { led: 'yellow', power: 'green' },
  'arduino-mega': { led: 'yellow', power: 'green' },
  'arduino-leonardo': { led: 'yellow', power: 'green' },
  'arduino-pro-mini': { led: 'green', power: 'red' },
  'arduino-pro-mini-3v3': { led: 'green', power: 'red' },
  'pro-micro': { led: 'yellow', power: 'red' },
  'pro-micro-3v3': { led: 'yellow', power: 'red' },
  'uno-r4-minima': { led: 'yellow', power: 'green' },
  'uno-r4-wifi': { led: 'yellow', power: 'green' },
  'esp32-devkit-v1': { led: 'blue', power: 'red' },
  'xiao-esp32s3': { led: 'orange' },
  'esp32c3-supermini': { led: 'blue' },
  'nano-esp32': { led: 'yellow', power: 'green' },
  'd1-mini': { led: 'blue' },
  'nano-33-ble': { led: 'yellow' },
  'nucleo-f401re': { led: 'green', power: 'red' },
  'nucleo-f446re': { led: 'green', power: 'red' },
  blackpill: { led: 'blue', power: 'red' },
};

// (a LaunchPad's RGB D3: its three colours side by side, as the System Emulator draws them)
const RGB_DX = { red: -6, green: 0, blue: 6 };

/** A processor board's own parts on the bench, by its id: [{ kind: 'led' | 'btn' | 'touch', part (its name), k (a display's LED's
 *  index), x, y (its middle), w, h, colour, cap (a button's cap's colour) }]; none for a board with no more than its LED. */
export function mcuPlaces(id) {
  if (id === 'microbit-v2') {
    const leds = Array.from({ length: 25 }, (_, i) => ({ kind: 'led', part: 'display', k: i, ...microbitLedAt(i % 5, Math.floor(i / 5)), w: 8, h: 14, colour: 'red' }));
    return [...leds, ...MICROBIT_BUTTONS.map(([part, , x, y]) => ({ kind: 'btn', part, x, y, w: 28, h: 28, cap: 'dark' })),
      { kind: 'touch', part: 'LOGO', x: MICROBIT_LOGO.x, y: MICROBIT_LOGO.y, w: MICROBIT_LOGO.w, h: MICROBIT_LOGO.h }];
  }
  if (id === 'msp-exp430g2et' || id === 'msp-exp430fr2433') {
    const { W, leds, buttons } = msp430Art(id);
    return [...Object.entries(leds).map(([part, { x, y }]) => {
      const colour = mcuBoard(id).leds[part][1], rgb = part.startsWith('D3 ');
      return { kind: 'led', part, x: x + (rgb ? RGB_DX[colour] : 0), y, w: rgb ? 5 : 12, h: rgb ? 12 : 8, colour };
    }), ...Object.entries(buttons).map(([part, { x, y }]) => ({ kind: 'btn', part, x: x < W / 2 ? 11 : W - 11, y, w: 22, h: 24, cap: 'dark' }))];
  }
  if (id.startsWith('nucleo-')) { const { b1 } = stm32Art(id); return [{ kind: 'btn', part: 'B1', x: b1.x, y: b1.y, w: 32, h: 32, cap: 'blue' }]; }
  // (the Black Pill's KEY, #10122: where web/js/emulator-blackpill.js draws it)
  if (id === 'blackpill') return [{ kind: 'btn', part: 'KEY', x: 387, y: 117, w: 40, h: 30, cap: 'dark' }];
  if (id === 'uno-r4-minima') return Object.entries(UNO_R4_LEDS).map(([part, { x, y }]) => ({ kind: 'led', part, x, y, w: 12, h: 7, colour: 'yellow' }));
  if (id === 'uno-r4-wifi') {
    return [...Object.entries(UNO_R4_WIFI_LEDS).map(([part, { x, y }]) => ({ kind: 'led', part, x, y, w: 12, h: 7, colour: 'yellow' })),
      ...Array.from({ length: 96 }, (_, k) => ({ kind: 'led', part: 'matrix', k, ...matrixLedAt(k), w: 8, h: 8, colour: 'red' }))];
  }
  return [];
}

// a LED's brightness on the run, 0 to 1
const level = (q, live) => (q.part === 'display' ? (live?.brightness?.[q.k] ?? 0) / 9 : q.part === 'matrix' ? live?.matrix?.[q.k] ?? 0 : live?.lights?.[q.part] ?? 0);

/** The board `id`'s own parts drawn into `art` (its drawing's group), `live` what it shows on the bench's run, or null. */
export function drawMcuParts(art, id, live = null) {
  for (const q of mcuPlaces(id)) {
    const { x, y, w, h } = q, tip = partTip(id, q.part);
    if (q.kind === 'led') {
      const v = level(q, live);
      art.append(tipped(sv('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 1, 'data-part': q.part, ...(q.k != null ? { 'data-k': String(q.k) } : {}),
        class: `circ-bd-led${q.colour ? ` circ-bd-${q.colour}` : ''}${v > 0.05 ? ' circ-bd-on' : ''}`, ...(v > 0.05 ? { 'fill-opacity': 0.3 + 0.7 * v } : {}) }), tip));
    } else if (q.kind === 'touch') {
      // (the touch logo: touched while held, as a button is pressed, #8536; its input LOGO, core/microbit-sense.js)
      const on = !!(live?.ins?.[`${q.part}0`] || live?.senses?.[q.part]);
      art.append(tipped(sv('g', { 'data-part': q.part, ...(live ? { 'data-input': 'bd-btn', 'data-res': q.part, 'data-lever': '0' } : {}) },
        sv('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: h / 2, class: `circ-mb-logo${on ? ' circ-mb-touched' : ''}` })), 'Touch logo (held while pressed)'));
    } else {
      const on = !!live?.ins?.[`${q.part}0`];
      art.append(tipped(sv('g', { 'data-part': q.part, ...(live ? { 'data-input': 'bd-btn', 'data-res': q.part, 'data-lever': '0' } : {}) },
        sv('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 3, class: `circ-bd-btn circ-bd-btn-grey${on ? ' circ-bd-pressed' : ''}` }),
        sv('circle', { cx: x, cy: y, r: Math.min(w, h) * (on ? 0.25 : 0.32), class: `circ-bd-cap circ-bd-cap-${q.cap}` })), tip));
    }
  }
}
