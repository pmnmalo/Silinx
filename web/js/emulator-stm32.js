// Silinx - the STM32 boards drawn (#6647): as they are (docs/UI-GUIDELINES.md, #5636), seen from above. The Blue Pill
// (53 x 22.8 mm) turned on its side, its micro-USB socket on the left: its blue PCB, its two rows of 20 pins with their
// silkscreen names (B12… 5V G 3.3 along the bottom, G G 3.3 R B11… C13 VB along the top), its STM32F103C8T6, its 8 MHz
// crystal, its reset button, its BOOT0 and BOOT1 jumpers, its power LED and its PC13 LED, its SWD header at the right end.
// The Nucleo-F401RE (70 x 82.5 mm): its white PCB, its ST-Link/V2-1's part at the top (its USB socket, its
// STM32F103CBT6, LD1, the ST-LINK jumpers CN2, its SWD header CN4) above the break line, its STM32F401RET6, its morpho
// connectors CN7 and CN10 by its edges, its Arduino headers (CN6, CN8 on the left; CN5, CN9 on the right), its user
// button B1 (blue) and reset button B2 (black), its LD2 (green, PA5) and its power LED LD3. Their pins are where the
// circuit's part has them (core/circuit-boards.js: BOARD_ART, the part's pins), and this drawing is the circuit editor's
// (web/js/circuit-draw-board.js). The System Emulator draws it too (stm32Layout): each pin's level shown (lit high, dark
// low, hollow floating), the LED lit by its pin, the Nucleo's B1 held while pressed.
import { boardFrame, svgText, ic } from './emulator-pcb.js';
import { ledLook } from './emulator-paint.js';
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
  const usb = `<rect x="0" y="84" width="42" height="48" rx="3" fill="${METAL}" stroke="${METAL_EDGE}" stroke-width="2"/><rect x="6" y="98" width="12" height="20" rx="2" fill="${METAL_EDGE}"/>`;
  const l = { x: 96, y: 136 }, on = { x: 96, y: 80 };
  const leds = smd(on.x, on.y, 'red') + svgText(on.x + 18, on.y + 3, 'PWR', { size: 6, fill: C.silk, anchor: 'start' })
    + smd(l.x, l.y, 'green') + svgText(l.x + 18, l.y + 3, 'PC13', { size: 6, fill: C.silk, anchor: 'start' });
  const reset = button(150, 108, 'black') + svgText(150, 84, 'RESET', { size: 6, fill: C.silk });
  const crystal = `<rect x="182" y="96" width="34" height="22" rx="10" fill="${METAL}" stroke="${METAL_EDGE}"/>` + svgText(199, 111, '8.000', { size: 6, fill: '#333', weight: 'normal' });
  const chip = ic(232, 74, 68, 68, ['STM32', 'F103C8T6'], 8);
  // (the BOOT0 and BOOT1 jumpers: two rows of three pins, a yellow jumper each on 0)
  const jumpers = [0, 1].map(r => [0, 1, 2].map(c => malePin(330 + c * 20, 86 + r * 22)).join('')
    + `<rect x="${330 - 9}" y="${86 + r * 22 - 9}" width="38" height="18" rx="2" fill="#e8c21c" opacity="0.92"/>`).join('')
    + svgText(330, 136, '0', { size: 6, fill: C.silk }) + svgText(370, 136, '1', { size: 6, fill: C.silk })
    + svgText(398, 89, 'BOOT0', { size: 6, fill: C.silk, anchor: 'start' }) + svgText(398, 111, 'BOOT1', { size: 6, fill: C.silk, anchor: 'start' });
  // (the SWD header at the right end: 3.3, IO, CLK, GND)
  const swd = ['3.3', 'IO', 'CLK', 'GND'].map((n, i) => malePin(476, 72 + i * 24) + svgText(458, 75 + i * 24, n, { size: 6, fill: C.silk, anchor: 'end' })).join('');
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + pads + usb + leds + reset + crystal + chip + jumpers + swd;
  return { art, W, H, at, l, on };
}

/** The Nucleo-F401RE's drawing: { art, W, H, at(pin), l its LD2's place, on its LD3's, b1 its B1's }. */
function nucleoArt() {
  const { a, part, xy, at } = placer('nucleo-f401re'), W = a.w, H = a.h;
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
  const stlink = `<rect x="208" y="0" width="80" height="44" rx="3" fill="${METAL}" stroke="${METAL_EDGE}" stroke-width="2"/>`
    + svgText(248, 58, 'CN1', { size: 7, fill: C.silk }) + ic(214, 74, 68, 68, ['STM32', 'F103CBT6'], 8)
    + smd(318, 40, 'orange') + svgText(318, 30, 'LD1 COM', { size: 6, fill: C.silk, weight: 'normal' })
    + [0, 1].map(r => [0, 1].map(c => malePin(122 + c * 20, 86 + r * 20)).join('')).join('') + `<rect x="113" y="77" width="38" height="18" rx="2" fill="#1c1c1c" stroke="#555"/><rect x="113" y="97" width="38" height="18" rx="2" fill="#1c1c1c" stroke="#555"/>`
    + svgText(132, 66, 'CN2', { size: 7, fill: C.silk }) + svgText(132, 132, 'ST-LINK', { size: 6, fill: C.silk, weight: 'normal' })
    + [0, 1, 2, 3, 4, 5].map(i => malePin(372, 80 + i * 18)).join('') + svgText(372, 66, 'CN4 SWD', { size: 7, fill: C.silk })
    + svgText(248, 162, 'ST-LINK/V2-1', { size: 9, fill: C.silk });
  const brk = `<path d="M6 178H${W - 6}" stroke="#9a9a94" stroke-width="2" stroke-dasharray="10 6"/>`;
  const l = { x: 330, y: 300 }, on = { x: 160, y: 200 }, b1 = { x: 172, y: 520 };
  const parts = ic(210, 340, 76, 76, ['STM32', 'F401RET6'], 9)
    + smd(l.x, l.y, 'green') + svgText(l.x, l.y - 9, 'LD2', { size: 6, fill: C.silk })
    + smd(on.x, on.y, 'red') + svgText(on.x + 10, on.y + 3, 'LD3 PWR', { size: 6, fill: C.silk, anchor: 'start', weight: 'normal' })
    + button(b1.x, b1.y, 'blue') + svgText(b1.x, b1.y + 28, 'B1 USER', { size: 6, fill: C.silk })
    + button(324, 520, 'dark') + svgText(324, 548, 'B2 RESET', { size: 6, fill: C.silk })
    + `<rect x="160" y="300" width="24" height="12" rx="5" fill="${METAL}" stroke="${METAL_EDGE}"/>` + svgText(172, 326, 'X2', { size: 6, fill: C.silk, weight: 'normal' });
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + `<rect x="54" y="190" width="388" height="384" fill="${C.mask}"/>`
    + stlink + brk + morpho + arduino + parts + svgText(W / 2, 572, 'NUCLEO-F401RE', { size: 11, fill: C.silk });
  return { art, W, H, at, l, on, b1 };
}

/** The boards drawn here. */
export const STM32_ARTS = ['bluepill', 'nucleo-f401re'];
/** A board's drawing by its id (bluepill, nucleo-f401re): the circuit editor's and the emulator's. */
export const stm32Art = (id) => (id === 'bluepill' ? bluePillArt() : nucleoArt());

/** The board in the System Emulator: { wrap, paint(shown) } (shown: core/system-emu.js boardStates' { pins, led }); `emu`
 *  its emulated board (its button an input, `set(pin, value)` presses it: 1 pressed, 0 released). */
export function stm32Layout({ h, emu, title, set }) {
  const board = emu.board, { art, W, H, at, l, b1 } = stm32Art(board.id);
  const { put, wrap } = boardFrame({ h, W, H, art, board, title, clockNote: `${board.mcu}, its program on silinx-cortexm` });
  const dots = new Map();
  for (const p of board.pins) {
    const { x, y } = at(p);
    const dot = h('div', { class: 'sys-pin', 'data-pin': p, title: p });
    dots.set(p, dot);
    put(dot, x, y - 6);
  }
  const led = h('div', { class: 'emu-led sys-pico-led', title: `${board.id === 'bluepill' ? 'LED' : 'LD2'} (${board.led})` });
  put(led, l.x, l.y - 8);
  const pin = board.buttons?.B1;
  if (pin && b1) {
    const btn = h('div', { class: 'sys-mb-btn', 'data-button': 'B1', title: `B1 USER (${pin}, 0 while pressed)` });
    const off = () => { if (btn.classList.contains('pressed')) { btn.classList.remove('pressed'); set(pin, 0); } };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch { /* (a test's event) */ } btn.classList.add('pressed'); set(pin, 1); });
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    put(btn, b1.x, b1.y - 14);
  }
  let shownKey = '';
  return {
    wrap,
    paint(s) {
      const key = s ? JSON.stringify(s) : '';
      if (key === shownKey) return;
      shownKey = key;
      for (const [p, dot] of dots) { const v = s?.pins?.[p]; dot.classList.toggle('high', v === 1); dot.classList.toggle('low', v === 0); }
      Object.assign(led.style, ledLook(s?.led ?? 0));
    },
  };
}
