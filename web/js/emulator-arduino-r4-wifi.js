// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Arduino Uno R4 WiFi's own parts (#10124), drawn on the Uno R4's board (web/js/emulator-arduino.js: its outline, its holes
// and its headers the Minima's): each where Arduino's full pinout of the ABX00087, drawn to scale, has it, 180 px an inch:
// its ESP32-S3 module at the left edge, its USB-C socket and its power jack beside it, its RA4M1, its matrix of 96 red LEDs
// (the first at the top left, twelve a row), its LEDs L, TX and RX, its Qwiic connector, the ESP32-S3's header, its ICSP
// header and its pads OFF, GND and VRTC. The matrix's LEDs lit: web/js/circuit-draw-mcu.js.
import { svgText, ic } from './emulator-pcb.js';

/** Its TX and RX LEDs' places (web/js/circuit-draw-mcu.js draws them), its L's and its power LED's. */
export const UNO_R4_WIFI_LEDS = { TX: { x: 187, y: 119.8 }, RX: { x: 187, y: 136.5 } };
export const UNO_R4_WIFI_L = { x: 187, y: 80.2 }, UNO_R4_WIFI_ON = { x: 459, y: 99 };
/** The matrix's LED `k`'s place (0 to 95, row after row from the top left). */
export const matrixLedAt = (k) => ({ x: 242.6 + 15 * (k % 12), y: 190.7 + 15 * Math.floor(k / 12) });

const CHIP = { x: 337.4, y: 90.3, w: 70.2 };

/** Its parts drawn, in the colours `C` of the Arduinos' drawing. */
export function unoR4WifiParts(board, C) {
  const box = (x, y, w, h, fill = C.dark) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}"/>`;
  const grid = (x, y, cols, rows, r = 3.5) => Array.from({ length: cols * rows }, (_, i) => `<circle cx="${x + (i % cols) * 18}" cy="${y + Math.floor(i / cols) * 18}" r="${r}" fill="${C.metal}"/>`).join('');
  // (the RA4M1's LQFP64's leads, 16 a side)
  const leads = Array.from({ length: 16 }, (_, i) => 4 + i * 4.15).map((d) => `<rect x="${CHIP.x + d - 1}" y="${CHIP.y - 9}" width="2" height="${CHIP.w + 18}" fill="${C.metal}"/><rect x="${CHIP.x - 9}" y="${CHIP.y + d - 1}" width="${CHIP.w + 18}" height="2" fill="${C.metal}"/>`).join('');
  return `<rect x="0" y="78.8" width="38.6" height="62.6" rx="6" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + box(0, 290, 81, 57) + box(0, 283, 8.5, 70)
    + box(22.8, 5.9, 42, 42, C.metal) + `<circle cx="43.8" cy="28.8" r="11" fill="${C.dark}"/>`
    // (its ESP32-S3 module, its antenna at the board's edge, its shield)
    + box(1, 172, 145.6, 109) + `<rect x="48" y="176.4" width="95.5" height="99.8" rx="2" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + svgText(95.7, 224, 'ESP32-S3', { size: 13, fill: C.dark }) + svgText(95.7, 238, 'MINI-1', { size: 9, fill: C.dark })
    // (its level translator, its DC-DC converter, its inductor, its regulator, its diode)
    + box(117, 136.5, 28, 14.2) + box(175.2, 212, 28.2, 21) + box(191, 239.5, 33.7, 33.7, C.metalEdge) + box(162, 295, 47.3, 24) + box(181, 152.5, 10.4, 19)
    + leads + ic(CHIP.x, CHIP.y, CHIP.w, CHIP.w, [board.mcu, `${board.clockHz / 1e6} MHz`], 9)
    // (the matrix's eleven resistors)
    + Array.from({ length: 11 }, (_, i) => box(420.5, 189 + 10 * i, 6, 4)).join('')
    + box(441.7, 154.9, 34.7, 52.1) + grid(450, 163, 2, 3) + svgText(459, 218, 'ICSP', { size: 7, fill: C.silk })
    + box(106, 64.9, 52, 34.4) + grid(114, 73.2, 3, 2) + svgText(132, 110, 'ESP', { size: 7, fill: C.silk })
    + `<rect x="452.8" y="255" width="31" height="44.5" rx="2" fill="${C.metal}" stroke="${C.metalEdge}"/>` + svgText(468, 251, 'QWIIC', { size: 7, fill: C.silk })
    + ['OFF', 'GND', 'VRTC'].map((s, i) => { const x = 124.8 + 18 * i; return `<circle cx="${x}" cy="360.6" r="5.5" fill="${C.metal}"/><circle cx="${x}" cy="360.6" r="2.5" fill="${C.dark}"/>` + svgText(x + 3, 351, s, { size: 7, fill: C.silk, anchor: 'start', rotate: true }); }).join('')
    + svgText(262, 118, 'UNO R4', { size: 22, fill: C.silk }) + svgText(262, 136, 'WIFI', { size: 12, fill: C.silk })
    + Object.entries(UNO_R4_WIFI_LEDS).map(([s, p]) => svgText(p.x - 16, p.y + 3, s, { size: 8, fill: C.silk })).join('');
}
