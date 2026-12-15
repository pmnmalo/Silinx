// Silinx - Board Emulator: the Tang Primer 20K drawn as the real board (#6642, #5636). Our own drawing, after the photo of
// its Dock in its maker's wiki (the Dock 1000 x 746, as it is seen from above): the SoM in its SODIMM slot in the middle,
// the four 2 x 6 headers (the Pmods) along the top edge under the FPC connectors (DISPLAY, CAMERA, TP, GPIO), the keys
// S0..S4 down the left edge, the audio jack, the DIP switch and LED0..LED5 on the right edge, the Ethernet jack, the USB
// switch, USB-OTG, HDMI and USB-JTAG along the bottom edge, each with its silkscreen names; over it, the breadboard on the
// Pmods that the board's data puts the examples' LEDs (Pmod 0), switches (Pmod 1), buttons (Pmod 2) and display or VGA
// (Pmods 2 and 3) on.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { PRIMER20K_PMODS, PRIMER20K_PMOD_COLS } from '/core/boards-tangnano9k.js';
import { svgText as text, ic } from './emulator-pcb.js';

const W = 1000, BH = 746, T = 300, H = T + BH;   // the Dock T down, the Pmods' breadboard over it
// the Pmods 0..3 left to right along the top edge, 2 x 6 pins 26 apart: pins 1..6 the top row (1 on the left; 5 GND,
// 6 3V3), 7..12 the bottom row; their FPGA pins those of pins 1..4 and 7..10
// (their places on the 0.1 inch grid, the Circuit editor's part's pins on them, #6902)
const PITCH = 26, PMOD_X = PRIMER20K_PMOD_COLS.map((c) => 225 + c * PITCH), ROW_Y = [114, 140];
/** A pin's place on the board (its Pmod's pad), or null. */
// the board's own parts: the keys S0..S4 down the left edge, the DIP switch's SW1..SW5 and LED0..LED5 on the right edge
const KEY_X = 36, KEY_Y = (i) => 186 + i * 83.5;
const DIP_X = 922, DIP_Y = (i) => 226 + i * 24;   // SW1 (the SoM's enable) .. SW5
const LED_X = 950, LED_Y = (i) => 388 + i * 30;
const POWER = [915, 640];
const groupX = (g, n, d) => (i) => PMOD_X[g] - ((n - 1) * d) / 2 + i * d;
const LD_X = groupX(0, 8, 22), SW_X = groupX(1, 8, 21), BTN_X = groupX(2, 4, 36);

const PCB = '#1c1c1e', SILK = '#eef0ee', GOLD = '#d9c25a', METAL = '#c3c7cd', EDGE = '#6b7079';
const tag = (x, y, t, more = {}) => text(x, y, t, { size: 11, fill: SILK, ...more });
const mount = (x, y) => `<circle cx="${x}" cy="${y}" r="17" fill="${GOLD}"/><circle cx="${x}" cy="${y}" r="9" fill="#111"/>`;
// a Pmod's 2 x 6 header: its black body, its 12 pins
const pmodTop = (g) => `<rect x="${PMOD_X[g] - 3 * PITCH - 4}" y="${ROW_Y[0] - 17}" width="${6 * PITCH + 8}" height="${ROW_Y[1] - ROW_Y[0] + 34}" rx="2" fill="#0c0c0c" stroke="#3a3a3a"/>`
  + Array.from({ length: 12 }, (_, j) => { const x = PMOD_X[g] - 2.5 * PITCH + (j % 6) * PITCH, y = ROW_Y[j < 6 ? 0 : 1];
    return `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="#2a2a2a"/><rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="${GOLD}"/>`; }).join('');
// a USB-C receptacle at the bottom edge
const usb = (x, w) => `<rect x="${x}" y="${BH - 62}" width="${w}" height="62" rx="12" fill="${METAL}" stroke="${EDGE}"/><rect x="${x + 14}" y="${BH - 44}" width="${w - 28}" height="26" rx="10" fill="#55595f"/>`;

/** Its drawing alone: the Dock's PCB, the SoM, the parts and the silkscreen. */
export function tangprimer20kArt() {
  return `
    <defs><linearGradient id="tp20pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PCB}"/><stop offset="1" stop-color="#121214"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="18" fill="url(#tp20pcb) ${PCB}" stroke="#000" stroke-width="3"/>
    ${mount(45, 42)}${mount(955, 42)}${mount(45, 704)}${mount(955, 704)}
    ${[[95, 306], [417, 556], [667, 723], [784, 873]].map(([a, b]) => `<rect x="${a}" y="0" width="${b - a}" height="30" rx="2" fill="#ececec" stroke="#9a9a9a"/><rect x="${a + 6}" y="18" width="${b - a - 12}" height="8" fill="#2b2b2b"/>`).join('')}
    ${tag(PMOD_X[0], 84, 'DISPLAY', { size: 15 })}${tag((PMOD_X[1] + PMOD_X[2]) / 2, 84, 'CAMERA', { size: 15 })}${tag(705, 84, 'TP', { size: 15 })}${tag(PMOD_X[3] + 30, 84, 'GPIO', { size: 15 })}
    ${[0, 1, 2, 3].map(pmodTop).join('')}
    <rect x="118" y="172" width="764" height="36" rx="3" fill="#2b2b2d" stroke="#444"/>
    <rect x="132" y="188" width="736" height="398" rx="6" fill="#101010" stroke="#333" stroke-width="2"/>
    ${Array.from({ length: 60 }, (_, i) => `<rect x="${140 + i * 12}" y="190" width="7" height="12" fill="${GOLD}"/>`).join('')}
    ${ic(205, 305, 105, 95, ['DDR3'], 11)}
    ${ic(355, 290, 165, 165, ['GW2A-LV18', 'PG256C8/I7'], 12)}
    ${tag(618, 300, 'TANG', { size: 24, anchor: 'start' })}${tag(618, 330, 'PRIMER', { size: 16, anchor: 'start' })}
    <rect x="618" y="342" width="56" height="30" rx="3" fill="none" stroke="${SILK}" stroke-width="2"/>${tag(646, 364, '20K', { size: 18 })}
    ${ic(700, 300, 50, 40, ['FLASH'], 7)}${ic(560, 470, 60, 60, [], 7)}
    ${Array.from({ length: 6 }, (_, i) => `<rect x="${715 + i * 14}" y="${400}" width="6" height="14" fill="#555"/>`).join('')}
    ${Array.from({ length: 5 }, (_, i) => `<rect x="${KEY_X - 18}" y="${KEY_Y(i) - 14}" width="36" height="28" rx="2" fill="#e9e9e9" stroke="#9a9a9a"/>${tag(KEY_X + 34, KEY_Y(i) + 5, `S${i}`, { size: 13 })}`).join('')}
    <rect x="905" y="138" width="95" height="66" rx="4" fill="#151515" stroke="#3a3a3a"/><circle cx="975" cy="171" r="16" fill="#2c2c2c"/>
    <rect x="${DIP_X - 34}" y="${DIP_Y(0) - 16}" width="88" height="128" rx="3" fill="#e0663a" stroke="#a8401d"/>
    ${Array.from({ length: 5 }, (_, i) => `<rect x="${DIP_X + 8}" y="${DIP_Y(i) - 7}" width="40" height="14" fill="#f4f4f4" stroke="#999"/>${tag(DIP_X - 18, DIP_Y(i) + 4, `${i + 1}`, { size: 10, fill: '#2a1a12' })}`).join('')}
    ${tag(DIP_X + 4, DIP_Y(4) + 34, 'SW', { size: 11 })}
    <rect x="40" y="612" width="92" height="134" rx="4" fill="${METAL}" stroke="${EDGE}"/>
    <rect x="145" y="556" width="182" height="190" rx="4" fill="${METAL}" stroke="${EDGE}"/><rect x="170" y="600" width="132" height="120" rx="3" fill="#9da2a9"/>
    <rect x="395" y="556" width="96" height="28" rx="2" fill="#151515" stroke="#444"/><rect x="${405}" y="561" width="30" height="18" fill="#d8dbe0"/>
    ${tag(410, 604, 'DEVICE', { size: 10 })}${tag(476, 604, 'HOST', { size: 10 })}
    ${usb(385, 82)}${tag(426, 674, 'USB-OTG', { size: 11 })}
    <circle cx="520" cy="612" r="17" fill="#2f8f6a" stroke="#1d5a42"/>${tag(520, 646, 'PWR', { size: 10 })}
    <rect x="535" y="640" width="166" height="106" rx="4" fill="${METAL}" stroke="${EDGE}"/><rect x="552" y="662" width="132" height="60" rx="4" fill="#55595f"/>
    <circle cx="735" cy="612" r="17" fill="#2f8f6a" stroke="#1d5a42"/>
    <rect x="725" y="526" width="48" height="26" rx="2" fill="#e9e9e9" stroke="#9a9a9a"/>${tag(749, 570, '702-BOOT', { size: 10 })}
    ${usb(770, 92)}${tag(816, 674, 'USB-JTAG', { size: 11 })}`;
}

/** Its own parts' places, on the board: the power switch, the keys S0..S4 (rst_n, btn_n[0..3]), the DIP switch's SW2..SW5
 *  (dip_n[0..3]), LED0..LED5 (led_n[0..5]). */
export function tangprimer20kPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by USB-JTAG, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tp20-power'] });
  at('btn', KEY_X, KEY_Y(0) - 12, { k: 0, res: 'rst_n', part: 'rst_n', cls: 'emu-btn tp20-btn', w: 24, h: 24, look: 'grey' });
  for (let k = 0; k < 4; k++) at('btn', KEY_X, KEY_Y(k + 1) - 12, { k, res: 'btn_n', part: `btn_n${k}`, cls: 'emu-btn tp20-btn', w: 24, h: 24, look: 'grey' });
  at('port', KEY_X + 70, KEY_Y(0) - 6, { res: 'rst_n', k: 0 });
  for (let k = 0; k < 4; k++) at('port', KEY_X + 70, KEY_Y(k + 1) - 6, { res: 'btn_n', k });
  for (let k = 0; k < 4; k++) at('sw', DIP_X + 28, DIP_Y(k + 1) - 8, { k, res: 'dip_n', part: `dip_n${k}`, cls: 'emu-sw tp20-dip', w: 36, h: 14 });
  const n = ledNumbers(board);
  for (let k = 0; k < 6; k++) {
    at('led', LED_X, LED_Y(k) - 6, { k, num: n.led_n + k, part: `led_n${k}`, cls: 'emu-led b2-led tp20-led', w: 14, h: 8 });
    at('silk', LED_X - 34, LED_Y(k) - 6, { text: `LED${k}` });
  }
  return out;
}

/** The breadboard over the board: LD7..LD0, SW7..SW0 and BTN3..BTN0, each wired to its pin; the examples' 4-digit display
 *  (its segments on Pmods 2 and 3, its anodes on Pmod 3), or a VGA connector (its colours and syncs on Pmods 2 and 3). */
