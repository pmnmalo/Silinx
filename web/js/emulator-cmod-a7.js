// Silinx - Board Emulator: the Digilent Cmod A7 drawn as the real board (#6636). Our own drawing, after the board's photo
// (Rev. B): a blue 48-pin DIP module, 0.7" wide, its micro USB on the left, its Pmod JA on its right end (the board 1016 x
// 252, 360 px to the inch), each part where it is, with its silkscreen names; its DIP pins and its Pmod's where the
// circuit's Cmod A7 has them (core/circuit-boards.js), so that a breadboard under it holds it. The modules a design's ports
// make on its DIP pins and its Pmod (an example's display, LEDs, switches: core/emulate-headers.js) under it, as the Arty Z7's.
import { ledNumbers } from '/core/emulate.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces, gridXY, pmodPads } from './emulator-pcb.js';
import { pmodBlocks, pmodArt, putPmods } from './emulator-pmods.js';
import { BOARD_ART, CMOD_A7_PMODS } from '/core/circuit-boards.js';

const A = BOARD_ART['cmod-a7'], { w: W, h: H } = A;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// (the DIP's pin n on the grid: 1..24 along the top row right to left, 25..48 back along the bottom row left to right)
const dipXY = (n) => gridXY(A, n <= 24 ? 1 - n : n - 48, n <= 24 ? 0 : 6);
const dip = Array.from({ length: 48 }, (_, i) => {
  const [x, y] = dipXY(i + 1);
  return `<circle cx="${x}" cy="${y}" r="9" fill="#c8ccd2"/><circle cx="${x}" cy="${y}" r="4" fill="#4a4f57"/>`;
}).join('');
// the silkscreen's pin numbers, each right of its pin, on its row (the board's: 24, 20, 10, 1 on top; 25 … 48 below)
const NUMBERS = [24, 20, 10, 1, 25, 29, 33, 39, 43, 48].map((n) => { const [x, y] = dipXY(n); return text(x + 18, y + 3, `${n}`, { size: 9 }); }).join('');

// where the parts are (their centres)
const POWER = [100, 104];
const BTN_AT = [[869, 125], [775, 125]];                           // BTN0 (right), BTN1 (left)
const LED_AT = [[696, 176], [658, 176]];                           // LD1 (right), LD2 (left)
const RGB_AT = [691, 139];                                         // LD0 (red, green, blue)

/** Digilent Cmod A7: a blue 48-pin DIP module. The micro USB on the left end (its power and the USB-JTAG/UART), the
 *  emulator's power switch by it, the FTDI USB controller, the oscillator, the Artix-7, the SRAM, the quad-SPI flash, the
 *  DONE LED, the RGB LED LD0 and below it the green LEDs LD2 and LD1, the push buttons BTN1 and BTN0 under the board's
 *  name, the Pmod JA (a 2 x 6 socket) on its right end; the DIP pins along both long edges (pin 1 top right, 24 top left,
 *  25 bottom left, 48 bottom right). The board has no power switch (the USB powers it). */
export function cmodA7Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  // (the modules on its headers, under it, #5641)
  const mods = pmodBlocks(board, W, H);
  const { pcb, put, wrap } = boardFrame({ h, W, H: H + mods.room, art: cmodA7Art(board) + pmodArt(mods), board, title, clockNote });
  if (mods.room) { pcb.dataset.moduleRoom = mods.room; pcb.classList.add('emu-room-below'); }
  putPlaces(cmodA7Places(board), { h, put, silk: 'emu-silk ca7-silk', portCls: 'ca7-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  // the RGB LED LD0 (red, green, blue; active low): its three LEDs numbered after LD1, LD2 (core/emulate.js ledNumbers)
  const n = ledNumbers(board);
  if ('led0_rgb' in n) {
    ['red', 'green', 'blue'].forEach((c, i) => {
      const l = mkLed(n.led0_rgb + i, 'emu-led ca7-rgb');
      l.dataset.colour = c;
      put(l, RGB_AT[0] - 7 + i * 7, RGB_AT[1] - 3).dataset.part = `ld0_${c}`;
    });
  }
  putPmods(mods, { board, h, put, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, silk: 'ca7-silk', swCls: 'emu-sw bs2-sw', btnCls: 'emu-btn nx2-btn' });
  return wrap;
}

// a push button seen from above: its four legs, its square body, its round cap
const button = ([x, y]) => [[-26, -41], [8, -41], [-26, 27], [8, 27]].map(([dx, dy]) => `<rect x="${x + dx}" y="${y + dy}" width="18" height="14" rx="2" fill="#c8ccd2"/>`).join('')
  + `<rect x="${x - 31}" y="${y - 31}" width="62" height="62" rx="3" fill="#d6d9de" stroke="#7b8088"/><circle cx="${x}" cy="${y}" r="20" fill="#1c1c1c"/>`;
// BTN0 and BTN1, each its name turned on its left
const BUTTONS = BTN_AT.map((at, k) => button(at) + text(at[0] - 44, at[1], `BTN${k}`, { size: 10, rotate: true })).join('');

/** Its drawing (the circuit editor's Cmod A7 too: web/js/circuit-draw-board.js), its DIP's and Pmod's pins where the
 *  circuit's part has them. */
export function cmodA7Art(board) {
  const [jaX, jaY] = gridXY(A, CMOD_A7_PMODS.ja.dx, CMOD_A7_PMODS.ja.dy), pitch = A.pitch;
  return `
    <defs><linearGradient id="ca7pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f3f80"/><stop offset="1" stop-color="#142f68"/></linearGradient></defs>
    <rect x="28" y="2" width="${W - 32}" height="${H - 4}" rx="4" fill="url(#ca7pcb) #1f3f80" stroke="#0a1c40" stroke-width="2"/>
    ${dip}
    ${NUMBERS}
    ${text(44, 26, 'VU', { size: 8, rotate: true })}${text(44, 248, 'GND', { size: 8, rotate: true, anchor: 'start' })}
    <path d="M474 4V32M474 220V248" stroke="#e8eef8" stroke-width="2"/>
    <rect x="4" y="76" width="78" height="100" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="4" y="100" width="34" height="52" rx="3" fill="#55595f"/>
    <rect x="50" y="42" width="12" height="8" rx="1" fill="#e9eef0"/>${text(66, 49, 'PWR', { size: 7, anchor: 'start' })}
    ${ic(118, 57, 135, 135, ['FTDI', 'FT2232HQ'], 11)}
    ${text(215, 212, 'XILINX', { size: 11 })}
    <rect x="274" y="64" width="45" height="45" rx="3" fill="#c9cdd3" stroke="#7b8088"/><rect x="282" y="72" width="29" height="29" rx="2" fill="#d6b25a"/><rect x="287" y="77" width="19" height="19" rx="1" fill="#c9cdd3"/>
    ${ic(280, 146, 42, 44)}
    <rect x="343" y="152" width="28" height="32" rx="2" fill="#c9b48a" stroke="#8c7a55"/>
    ${ic(376, 49, 143, 143, ['ARTIX-7', (board.device?.part || 'XC7A35T').toUpperCase()], 11)}
    ${text(490, 214, 'DIGILENT INC.', { size: 14, weight: 'normal' })}
    ${ic(564, 44, 49, 28)}
    ${ic(554, 86, 86, 112, ['ISSI', 'IS61WV5128'], 7)}
    ${ic(658, 44, 40, 54)}
    <rect x="646" y="133" width="12" height="12" rx="1" fill="#e9eef0"/>${text(669, 150, 'DONE', { size: 6, rotate: true, anchor: 'start' })}
    <rect x="${RGB_AT[0] - 12}" y="${RGB_AT[1] - 10}" width="24" height="20" rx="2" fill="#f6f6f2" stroke="#9a9a96"/>${text(RGB_AT[0], RGB_AT[1] + 25, 'LD0', { size: 9 })}
    ${LED_AT.map(([x, y], k) => `<rect x="${x - 5}" y="${y - 8}" width="10" height="16" rx="1" fill="#e9eef0"/>${text(x, y + 38, `LD${k + 1}`, { size: 9 })}`).join('')}
    ${BUTTONS}
    ${text(818, 60, 'CMOD A7', { size: 32, weight: 'normal' })}
    <rect x="${jaX - pitch - 24}" y="${jaY - 20}" width="${pitch + 46}" height="${5 * pitch + 40}" rx="2" fill="#1a1a1a"/>
    ${['1', '2', '3', '4', 'G', 'V'].map((t, i) => text(jaX - pitch - 32, jaY + i * pitch + 3, t, { size: 8 })).join('')}
    ${text(jaX - pitch / 2, H - 6, 'JA', { size: 8 })}` + pmodPads(A, CMOD_A7_PMODS.ja);
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, BTN1
 *  and BTN0, LD1 and LD2, each named with its FPGA pin, the RGB LED LD0's pins (its LEDs the layout's). */
export function cmodA7Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB, its LED under it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'ca7-power'] });
  // BTN1 and BTN0 (led<0>, led<1> are LD1, LD2: the silkscreen's)
  for (const k of [1, 0]) {
    const [x, y] = BTN_AT[k];
    at('btn', x, y - 17, { k, cls: 'emu-btn nx2-btn ca7-btn', w: 34, h: 34 });
    at('silk', x, y + 46, { text: `(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', x, y + 58, { res: 'btn', k });
  }
  for (let k = 0; k < 2; k++) {
    const [x, y] = LED_AT[k];
    at('led', x, y - 7, { k, cls: 'emu-led b2-led ca7-led', w: 8, h: 14 });
    at('silk', x, y + 10, { text: `(${pinsOf(board, 'led')[k] ?? ''})` });
    at('port', x, y + 19, { res: 'led', k });
  }
  // (the RGB LED LD0's three LEDs the layout's)
  at('silk', RGB_AT[0], RGB_AT[1] - 26, { text: `(${pinsOf(board, 'led0_rgb').join(' ')})` });
  return out;
}
// its parts' look: the buttons are the Nexys2's (emulator-nexys2.js), on the board's caps; the upright SMD LEDs; the RGB
// LED's three small LEDs; the upright power switch, its LED under it
cmodA7Layout.css = `${POWER_V_CSS}
.ca7-power .emu-power-led { left: 3px; top: 40px; }
.ca7-led { width: 8px; height: 14px; }
.emu-led.ca7-rgb { width: 6px; height: 6px; border-width: 0; }
.nx2-btn.ca7-btn { width: 34px; height: 34px; border-radius: 50%; }
.nx2-btn.ca7-btn::after { left: 8px; top: 8px; }
.ca7-silk { font-size: 8px; }
.ca7-port { font-size: 8px; }
`;
