// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The processor boards' parts' tips on the bench's drawing (#8517): each part's name and its pin, as the old Try it view
// (the System Emulator's boards, web/js/emulator-explorer.js and the others) gave them: the Explorer 16/32's "LED D3
// (RA0)", "Button S3 (RD6)", R6's, the TC1047A's and its LCD's; a LaunchPad's "D1 (P1.0)" and "S1 (P1.3, 0 while
// pressed)", the Nucleo's "B1 USER (PC13, 0 while pressed)", the micro:bit's "Button A (P5)"; the board's own LED
// (an Arduino's "LED L (D13)", a Pico's "LED (GP25)", the Nucleo's "LD2 (PA5)"). Translated where the old view's were
// (web/js/i18n-bench.js).
import { sv } from './dom.js';
import { t } from './i18n.js';
import { mcuBoard } from '/core/bench-doc.js';
import { explorerOfBoard } from '/core/explorer-boards.js';
import { MICROBIT_BUTTONS } from './emulator-microbit-art.js';

// (a LaunchPad's pin as its silkscreen writes it: P1_0 → P1.0)
const dotted = (pin) => pin.replace('_', '.');

const EXPLORER = {
  LCD1: 'LCD 16x2 (the PMP: PMD0-7 RE0-RE7, RS RB15, E RD4)',
  R6: 'Potentiometer R6 (AN5): 0 to 3.3 V',
  TC1047A: 'Temperature sensor TC1047A (AN4), °C',
};

/** The tip of the board `id`'s part `part` (its data-part: a LED's, a button's…), or null. */
export function partTip(id, part) {
  const x = explorerOfBoard(id)?.parts;
  if (x) {
    // (D10, on S5's pin: its 20 kΩ pull-up's 1 is drawn lit, #5880; through 2 kΩ, 36 kΩ across the LED, it has about 10 µA)
    const both = x.leds[part] && Object.keys(x.buttons).find((b) => x.buttons[b] === x.leds[part]);
    if (both) return `LED ${part} (${x.leds[part]}, ${both}'s pin too: while the pin is an input, ${both}'s pull-up shows it lit; the real one is almost dark)`;
    if (x.leds[part]) return `LED ${part} (${x.leds[part]})`;
    if (x.buttons[part]) return `Button ${part} (${x.buttons[part]})`;
    return EXPLORER[part] ?? null;
  }
  if (id === 'microbit-v2') { const b = MICROBIT_BUTTONS.find(([name]) => name === part); return b ? `Button ${b[0]} (${b[1]})` : null; }
  if (id === 'uno-r4-wifi' && part === 'matrix') return 'LED matrix, 12 x 8';
  const b = mcuBoard(id);
  if (b?.leds?.[part]) return `${part} (${dotted(b.leds[part][0])})`;
  if (b?.buttons?.[part]) return `${part === 'B1' ? 'B1 USER' : part} (${dotted(b.buttons[part])}, 0 while pressed)`;
  return null;
}

// (the boards whose LED is on a pin of their own: an Arduino's L on D13, a Pico's on GP25; a W's is its wireless chip's,
// not drawn live, #8515)
const OWN_LED = { 'arduino-uno': 'LED L (D13)', 'arduino-nano': 'LED L (D13)', 'arduino-mega': 'LED L (D13)', 'arduino-leonardo': 'LED L (D13)', 'arduino-pro-mini': 'LED (D13)', 'arduino-pro-mini-3v3': 'LED (D13)', 'pro-micro': 'RX LED (D17)', 'pro-micro-3v3': 'RX LED (D17)', 'nano-33-ble': 'LED L (D13)', 'nano-esp32': 'LED L (D13)', 'uno-r4-minima': 'LED L (D13)', 'uno-r4-wifi': 'LED L (D13)', pico: 'LED (GP25)', pico2: 'LED (GP25)' };

/** The tip of the board `id`'s own LED (the one its program lights: an Arduino's L, a Pico's, the Nucleo's LD2), or null. */
export function ledTip(id) {
  if (OWN_LED[id]) return OWN_LED[id];
  const b = mcuBoard(id);
  if (id === 'bluepill' || id === 'esp32-devkit-v1') return `LED (${b.led})`;
  if (id === 'xiao-esp32s3' || id === 'esp32c3-supermini' || id === 'blackpill' || b?.port === 'esp8266') return `LED (${b.led}, on at 0)`;
  if (id.startsWith('nucleo-')) return `LD2 (${b.led})`;
  return null;
}

/** `el` (a drawn part) with its tip, when it has one: in the interface's language (the drawing drawn again when it
 *  changes, as the bench's other tips, web/js/circuit-draw-bench.js). */
export function tipped(el, tip) {
  if (tip) el.append(sv('title', { 'data-no-i18n': 'true' }, t(tip)));
  return el;
}
