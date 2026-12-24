// Silinx - the STM32 boards drawn (#6647): as they are (docs/UI-GUIDELINES.md, #5636), seen from above. The Blue Pill
// (53 x 22.8 mm) turned on its side, its micro-USB socket on the left: its blue PCB, its two rows of 20 pins with their
// silkscreen names (B12… 5V G 3.3 along the bottom, G G 3.3 R B11… C13 VB along the top), its STM32F103C8T6, its 8 MHz
// crystal, its reset button, its BOOT0 and BOOT1 jumpers, its power LED and its PC13 LED, its SWD header at the right end.
// The Nucleo-F401RE (70 x 82.5 mm), each part where ST's UM1724 shows it (its figures 1 and 3): its white PCB, its ST-Link/V2-1's
// part at the top (its SWD header CN4 and its jumpers CN2 on the left, its STM32F103CBT6, its USB socket and LD1 on the right)
// above the break line, its buttons just under it, its STM32F401RET6, its morpho
// connectors CN7 and CN10 by its edges, its Arduino headers (CN6, CN8 on the left; CN5, CN9 on the right), its user
// button B1 (blue) and reset button B2 (black), its LD2 (green, PA5) and its power LED LD3. Their pins are where the
// circuit's part has them (core/circuit-boards.js: BOARD_ART, the part's pins), and this drawing is the circuit editor's
// (web/js/circuit-draw-board.js; the System Emulator's own drawing of it, stm32Layout, gone with #8372 phase 6).
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

const GOLD = '#d4b25a', METAL = '#c7ccd0', METAL_EDGE = '#868c91';
// the Blue Pill's silkscreen names of its rows (core/circuit-boards.js BLUEPILL_BOTTOM, BLUEPILL_TOP by port pin)
const SILK = { GND: 'G', '3V3': '3.3', NRST: 'R', VBAT: 'VB' };
const silkOf = (name) => SILK[name] ?? name.replace(/^P/, '');

// a pin's place on the drawing, from its part's pins
function placer(id) {
  const a = BOARD_ART[id], part = BOARD_PARTS.find(p => p.type === id);
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  return { a, part, xy, at: (name) => xy(part.pins.find(p => p.name === name && p.dir === 'board') ?? part.pins.find(p => p.name === name)) };
}

// a header's pin seen from above: a male pin's black base and its gold square post; a female's black socket
const malePin = (x, y) => `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" fill="#1c1c1c"/><rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="${GOLD}"/>`;
const socket = (x, y, s = 16) => `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" fill="#151515" stroke="#2a2a2a"/><rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="#050505"/>`;
// the boards' own parts' colours: their buttons' caps, their LEDs'
const CAP = { black: '#1a1a1a', blue: '#2b5fd6', dark: '#151515' };
const LED = { red: '#e04a3a', green: '#4fd06a', orange: '#d8673a' };
const button = (x, y, cap) => `<rect x="${x - 16}" y="${y - 16}" width="32" height="32" rx="2" fill="${METAL}" stroke="${METAL_EDGE}"/><circle cx="${x}" cy="${y}" r="10" fill="${CAP[cap]}"/>`;
const smd = (x, y, colour) => `<rect x="${x - 6}" y="${y - 4}" width="12" height="8" rx="1" fill="${LED[colour]}" opacity="0.55"/>`;

/** The Blue Pill's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place (PC13), on its power LED's }. */
function bluePillArt() {
  const { a, part, xy, at } = placer('bluepill'), W = a.w, H = a.h;
  const C = { pcb: '#1d55a8', edge: '#123a75', silk: '#f2f5fa', hole: '#0b2348' };
  const pads = part.pins.map(q => {
    const { x, y } = xy(q), top = q.dy < 0;
    return `<circle cx="${x}" cy="${y}" r="9" fill="${GOLD}"/><circle cx="${x}" cy="${y}" r="4.5" fill="${C.hole}"/>`
      + svgText(x + 3, top ? y + 15 : y - 13, silkOf(q.name), { size: 7, fill: C.silk, anchor: top ? 'end' : 'start', rotate: true });
  }).join('');
  // (its parts where two independent photos have them, #9775: stm32-base.org's and the Zephyr Project's pinout diagram's)
  const usb = `<rect x="0" y="74" width="50" height="66" rx="3" fill="${METAL}" stroke="${METAL_EDGE}" stroke-width="2"/><rect x="8" y="94" width="14" height="26" rx="2" fill="${METAL_EDGE}"/>`;
  const l = { x: 423, y: 145 }, on = { x: 423, y: 76 };
  const leds = smd(on.x, on.y, 'red') + svgText(on.x, on.y + 14, 'PWR', { size: 6, fill: C.silk })
    + smd(l.x, l.y, 'green') + svgText(l.x, l.y - 8, 'PC13', { size: 6, fill: C.silk });
  // (the BOOT0 and BOOT1 jumpers: two rows of three pins, a yellow jumper each on 0)
  const jumpers = [0, 1].map(r => [0, 1, 2].map(c => malePin(108 + c * 20, 76 + r * 22)).join('')
    + `<rect x="${108 - 9}" y="${76 + r * 22 - 9}" width="38" height="18" rx="2" fill="#e8c21c" opacity="0.92"/>`).join('')
    + svgText(94, 79, '0', { size: 6, fill: C.silk, anchor: 'end' }) + svgText(94, 101, '0', { size: 6, fill: C.silk, anchor: 'end' })
    + svgText(164, 79, 'BOOT0', { size: 6, fill: C.silk, anchor: 'start' }) + svgText(164, 101, 'BOOT1', { size: 6, fill: C.silk, anchor: 'start' });
  const reset = button(142, 135, 'black') + svgText(164, 138, 'RESET', { size: 6, fill: C.silk, anchor: 'start' });
  const chip = ic(220, 74, 68, 68, ['STM32', 'F103C8T6'], 8);
  const crystal = `<rect x="316" y="67" width="40" height="82" rx="18" fill="${METAL}" stroke="${METAL_EDGE}"/>` + svgText(339, 108, '8.000', { size: 8, fill: '#333', weight: 'normal', rotate: true })
    + ic(373, 74, 30, 68, ['32.768'], 6);
  // (the SWD header at the right end: GND, CLK, IO, 3.3)
  const swd = ['GND', 'CLK', 'IO', '3.3'].map((n, i) => malePin(476, 72 + i * 24) + svgText(458, 75 + i * 24, n, { size: 6, fill: C.silk, anchor: 'end' })).join('');
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + pads + usb + leds + reset + crystal + chip + jumpers + swd;
  return { art, W, H, at, l, on };
}

/** A Nucleo-64's drawing (the F401RE's; the F446RE's, #10122, the same board with its chip's name): { art, W, H, at(pin), l its LD2's place, on its LD3's, b1 its B1's }. */
function nucleoArt(id) {
  const { a, part, xy, at } = placer(id), chip = id.slice('nucleo-'.length).toUpperCase(), W = a.w, H = a.h;
  const C = { pcb: '#f5f5f1', edge: '#c8c8c2', silk: '#1e1e1e', mask: '#e9e9e4' };
  const morpho = part.pins.map(q => { const { x, y } = xy(q); return malePin(x, y); }).join('')
    + svgText(27, 222, 'CN7', { size: 8, fill: C.silk }) + svgText(459, 222, 'CN10', { size: 8, fill: C.silk });
  // (the Arduino headers: CN6 power and CN8 A0-A5 on the left, CN5 D15-D8 and CN9 D7-D0 on the right, female)
  const col = (x, y0, n, names, anchor) => Array.from({ length: n }, (_, i) => socket(x, y0 + i * 18)
    + svgText(anchor === 'start' ? x + 12 : x - 12, y0 + i * 18 + 3, names[i], { size: 6, fill: C.silk, anchor, weight: 'normal' })).join('');
  const arduino = col(90, 252, 8, ['NC', 'IOREF', 'RESET', '+3V3', '+5V', 'GND', 'GND', 'VIN'], 'start') + col(90, 414, 6, ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'], 'start')
    + col(396, 234, 10, ['SCL/D15', 'SDA/D14', 'AVDD', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'], 'end') + col(396, 432, 8, ['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'], 'end')
    + svgText(90, 242, 'CN6', { size: 7, fill: C.silk }) + svgText(90, 404, 'CN8', { size: 7, fill: C.silk })
    + svgText(396, 224, 'CN5', { size: 7, fill: C.silk }) + svgText(396, 422, 'CN9', { size: 7, fill: C.silk });
  // (the ST-Link's part above its break line: its USB socket, its STM32F103CBT6, LD1, CN2's jumpers, CN4 SWD)
  const stlink = `<rect x="312" y="0" width="52" height="66" rx="3" fill="${METAL}" stroke="${METAL_EDGE}" stroke-width="2"/>`
    + svgText(338, 78, 'CN1', { size: 7, fill: C.silk }) + ic(220, 90, 56, 56, ['STM32', 'F103CBT6'], 7)
    + smd(434, 50, 'orange') + svgText(434, 40, 'LD1 COM', { size: 6, fill: C.silk, weight: 'normal' })
    + [0, 1, 2, 3].map(i => malePin(162, 30 + i * 18)).join('') + [21, 57].map(y => `<rect x="153" y="${y}" width="18" height="36" rx="2" fill="#1c1c1c" stroke="#555"/>`).join('')
    + svgText(162, 102, 'CN2', { size: 7, fill: C.silk }) + svgText(162, 14, 'ST-LINK', { size: 6, fill: C.silk, weight: 'normal' })
    + [0, 1, 2, 3, 4, 5].map(i => malePin(62, 74 + i * 18)).join('') + svgText(62, 60, 'CN4 SWD', { size: 7, fill: C.silk })
    + svgText(248, 166, 'ST-LINK/V2-1', { size: 9, fill: C.silk });
  const brk = `<path d="M6 178H${W - 6}" stroke="#9a9a94" stroke-width="2" stroke-dasharray="10 6"/>`;
  const l = { x: 318, y: 304 }, on = { x: 162, y: 300 }, b1 = { x: 191, y: 214 };
  const parts = ic(196, 381, 76, 76, ['STM32', `${chip}T6`], 9)
    + smd(l.x, l.y, 'green') + svgText(l.x, l.y - 9, 'LD2', { size: 6, fill: C.silk })
    + smd(on.x, on.y, 'red') + svgText(on.x + 10, on.y + 3, 'LD3 PWR', { size: 6, fill: C.silk, anchor: 'start', weight: 'normal' })
    + button(b1.x, b1.y, 'blue') + svgText(b1.x, b1.y + 28, 'B1 USER', { size: 6, fill: C.silk })
    + button(312, 214, 'dark') + svgText(312, 242, 'B2 RESET', { size: 6, fill: C.silk })
    + `<rect x="123" y="512" width="48" height="26" rx="3" fill="${CAP.dark}" stroke="${METAL_EDGE}"/>` + svgText(147, 508, 'X2', { size: 6, fill: C.silk, weight: 'normal' });
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + `<rect x="54" y="190" width="388" height="384" fill="${C.mask}"/>`
    + stlink + brk + morpho + arduino + parts + svgText(W / 2, 572, `NUCLEO-${chip}`, { size: 11, fill: C.silk });
  return { art, W, H, at, l, on, b1 };
}

/** The boards drawn here. */
export const STM32_ARTS = ['bluepill', 'nucleo-f401re', 'nucleo-f446re'];
/** A board's drawing by its id (bluepill, nucleo-f401re, nucleo-f446re): the circuit editor's and the emulator's. */
export const stm32Art = (id) => (id === 'bluepill' ? bluePillArt() : nucleoArt(id));

