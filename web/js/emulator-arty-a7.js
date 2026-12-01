// Silinx - Board Emulator: the Digilent Arty A7 drawn as the real board (#6635). Our own drawing, after the board's
// photos and its reference manual (Rev. D / E): each part where it is, as it is turned, in proportion (the board 4.3 x
// 3.4 inch, 903 x 714), with its silkscreen names (black on the white board; the parts' FPGA pins under them). The
// -35 and the -100 are the same board, the FPGA's marking its variant's.
import { ledNumbers } from '/core/emulate.js';
import { holes4, boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces, gridXY, pmodPads } from './emulator-pcb.js';
import { pmodBlocks, pmodArt, putPmods } from './emulator-pmods.js';
import { BOARD_ART, ARTY_A7_PMODS } from '/core/circuit-boards.js';

// (its size and its Pmods' pins where the circuit's Arty A7 has them: core/circuit-boards.js)
const A = BOARD_ART['arty-a7'], { w: W, h: H } = A;
// its ink (the silkscreen, the connectors) and its parts' grey
const INK = '#141414', GREY = '#8a8e94';
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
const has = (board, res) => board.resources.some((r) => r.name === res);
const silk = (x, y, t, size = 9, more = {}) => text(x, y, t, { size, fill: INK, ...more });
// a Pmod (2 x 6 right-angle header) on the top edge, its pins on the board under it, on the circuit's grid (pmodPads:
// pins 1–6 left to right in the outer row); its name right of it
const pmodTop = (id, name) => {
  const at = ARTY_A7_PMODS[id], xc = gridXY(A, at.dx, at.dy)[0] + 2.5 * A.pitch;
  return `<rect x="${xc - 60}" y="12" width="120" height="70" rx="2" fill="${INK}"/>` + pmodPads(A, at)
    + silk(xc + 74, 16, name, 10, { anchor: 'start' }) + silk(xc + 20, 128, 'GND VCC', 6);
};
// a header: n sockets by rows, at the board's 0.1 inch (its pitch)
const header = (x, y, n, rows = 1, p = A.pitch) => `<rect x="${x}" y="${y}" width="${n * p}" height="${rows * p}" rx="1" fill="${INK}"/>`
  + Array.from({ length: n * rows }, (_, i) => `<rect x="${x + p / 2 - 3 + (i % n) * p}" y="${y + p / 2 - 3 + Math.floor(i / n) * p}" width="6" height="6" fill="#555"/>`).join('');
// a small part (an inductor, a regulator): grey, its name by it
const chip = (x, y, w, h, name, fill = GREY) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}"/>${silk(x + w / 2, y + h + 10, name, 6)}`;
// a red tact button of the board's own (PROG: drawn, not wired)
const tact = (x, y) => `<rect x="${x - 16}" y="${y - 16}" width="32" height="32" rx="2" fill="#d5d7da" stroke="${GREY}"/><circle cx="${x}" cy="${y}" r="8" fill="#c8302a"/>`;
// a blue jumper, its name under it
const jumper = (x, y, name) => `<rect x="${x - 12}" y="${y - 10}" width="24" height="20" rx="2" fill="#2a6fd1"/>${silk(x, y + 22, name, 7)}`;

// where the parts are (their centres), as on the board's photo
const POWER = [160, 535];
const SW_X = (i) => 334 + i * 65.3, SW_Y = 650;          // SW3 (left) .. SW0: upright
const BTN_X = (i) => 623 + i * 72, BTN_Y = 646;          // BTN3 (left) .. BTN0
const LED_X = (i) => 76 + i * 56.5, LED_Y = 628;         // LD7 (left) .. LD4, the RGB LEDs LD3 .. LD0 under them
const RGB_Y = 676, PROG = [46, 47], RESET = [850, 47];

/** Digilent Arty A7: white PCB, its names black. The top edge: the red PROG button (left corner, the DONE LED LD8 under it),
 *  the Pmods JA, JB, JC and JD, the red RESET button (right corner, the MODE jumper JP1 under it); the left edge: the PROG /
 *  UART micro-USB, Ethernet, the 5V SELECT jumper and the 7-15 V power jack, the POWER LED; the shield's digital headers
 *  under the Pmods, its analog and digital headers over the buttons, its SPI header J6 and the CK RST jumper JP2 on the
 *  right; the Artix-7 in the middle, turned a quarter, the DDR3L right of it; along the bottom edge LD7..LD4 over the RGB
 *  LEDs LD3..LD0, SW3..SW0 and BTN3..BTN0. */
export function artyA7Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  // (the modules on its Pmods, under it, #5641)
  const mods = pmodBlocks(board, W, H);
  const { pcb, put, wrap } = boardFrame({ h, W, H: H + mods.room, art: artyA7Art(board) + pmodArt(mods), board, title, clockNote });
  // (#2522: given back when the modules are hidden; under the board, the board staying where it is)
  if (mods.room) { pcb.dataset.moduleRoom = mods.room; pcb.classList.add('emu-room-below'); }
  putPlaces(artyA7Places(board), { h, put, silk: 'emu-silk aa7-silk', portCls: 'aa7-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  // the RGB LEDs LD3..LD0 (red, green, blue: numbered after LD4..LD7) under LD7..LD4
  const n = ledNumbers(board);
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, res = `led${k}_rgb`;
    if (!has(board, res)) continue;
    ['red', 'green', 'blue'].forEach((c, j) => {
      const l = mkLed(n[res] + j, 'emu-led aa7-rgb');
      l.dataset.colour = c;
      put(l, LED_X(i) - 8 + j * 8, RGB_Y - 3).dataset.part = `ld${k}_${c}`;
    });
  }
  putPmods(mods, { board, h, put, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, silk: 'aa7-silk', swCls: 'emu-sw bs2-sw aa7-sw', btnCls: 'emu-btn nx2-btn' });
  return wrap;
}

/** Its drawing (the circuit editor's Arty A7 too: web/js/circuit-draw-board.js), its Pmods' pins where the circuit's part
 *  has them. */
export function artyA7Art(board) {
  const part = (board.device?.part || 'xc7a35t').toUpperCase();
  return `
    <defs><linearGradient id="aa7pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfbf8"/><stop offset="1" stop-color="#eeeeea"/></linearGradient></defs>
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="8" fill="url(#aa7pcb) #fbfbf8" stroke="#b9bab4" stroke-width="3"/>
    ${holes4(W, H)}
    ${tact(...PROG)}${silk(PROG[0], 23, 'PROG', 7)}${silk(PROG[0], 76, 'DONE', 7)}<rect x="12" y="94" width="10" height="7" fill="#3cb043"/>${silk(17, 112, 'LD8', 7)}
    ${pmodTop('ja', 'JA')}${pmodTop('jb', 'JB')}${pmodTop('jc', 'JC')}${pmodTop('jd', 'JD')}
    <rect x="${RESET[0] - 16}" y="${RESET[1] - 16}" width="32" height="32" rx="2" fill="#d5d7da" stroke="${GREY}"/>${silk(RESET[0], 23, 'RESET', 7)}${jumper(862, 121, 'MODE')}
    <rect x="0" y="168" width="40" height="46" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="180" width="24" height="22" rx="2" fill="#55595f"/>${silk(20, 160, 'J10', 7)}
    <rect x="18" y="248" width="10" height="7" fill="#d18a1a"/><rect x="18" y="270" width="10" height="7" fill="#d18a1a"/>${silk(34, 254, 'LD9', 7, { anchor: 'start' })}${silk(34, 276, 'LD10', 7, { anchor: 'start' })}
    ${ic(64, 158, 80, 78, ['FTDI'], 7)}${silk(80, 250, 'IC8', 6)}${ic(204, 160, 64, 78, [], 7)}${silk(236, 250, 'IC3', 6)}
    <rect x="0" y="290" width="204" height="142" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="308" width="166" height="106" fill="#9aa0a7"/>${silk(214, 300, 'J9', 7, { anchor: 'start' })}
    ${ic(245, 313, 62, 58, [], 6)}${silk(276, 306, 'IC6', 6)}
    ${jumper(60, 462, '5V SELECT')}
    <rect x="0" y="505" width="116" height="78" rx="4" fill="${INK}"/><circle cx="44" cy="544" r="16" fill="#2e2e2e"/>${silk(126, 520, 'J12', 7, { anchor: 'start' })}${silk(126, 534, '7-15V', 7, { anchor: 'start' })}
    ${chip(150, 534, 30, 30, 'L5', '#3a3a3a')}${chip(186, 534, 30, 30, '', '#3a3a3a')}${ic(320, 483, 46, 50, [], 6)}
    ${silk(23, 600, 'POWER', 7)}
    ${header(454, 160, 10, 1)}${header(496, 181, 8, 1)}${silk(446, 172, 'J3', 7, { anchor: 'end' })}${silk(488, 196, 'J2', 7, { anchor: 'end' })}${header(689, 160, 8, 2)}${silk(866, 176, 'J4', 7, { anchor: 'start' })}
    ${header(548, 560, 8, 1)}${header(632, 539, 4, 1)}${silk(540, 574, 'J7', 7, { anchor: 'end' })}${silk(674, 530, 'J5', 7)}${header(728, 539, 6, 2)}
    ${header(822, 349, 2, 3)}${silk(843, 340, 'J6', 7)}${silk(870, 382, 'SPI', 6, { anchor: 'start' })}${jumper(862, 264, 'CK RST')}
    <g transform="rotate(45 542 376)">${ic(487, 321, 110, 110, ['ARTIX-7', part], 10)}</g>
    ${ic(711, 314, 86, 128, ['DDR3L'], 8)}${silk(754, 306, 'IC7', 6)}
    <path d="M 676 278 l 11 -20 l 11 20 z" fill="none" stroke="${INK}" stroke-width="3"/>${silk(772, 278, 'DIGILENT', 22, { weight: 'bold' })}
    ${silk(382, 280, 'ARTY', 34, { weight: 'bold' })}<rect x="455" y="251" width="63" height="34" fill="${INK}"/>${silk(486, 280, 'A7', 28, { weight: 'bold', fill: '#fbfbf8' })}
    ${Array.from({ length: 4 }, (_, i) => `<rect x="${SW_X(i) - 25}" y="${SW_Y - 49}" width="50" height="98" rx="2" fill="#1c1c1c"/>`).join('')}
    ${Array.from({ length: 4 }, (_, i) => `<rect x="${BTN_X(i) - 22}" y="${BTN_Y - 22}" width="44" height="44" rx="2" fill="#d5d7da" stroke="${GREY}"/>`).join('')}
    ${Array.from({ length: 4 }, (_, i) => `<rect x="${LED_X(i) - 13}" y="${RGB_Y - 13}" width="26" height="26" rx="3" fill="#f6f6f2" stroke="#9a9a96"/>${silk(LED_X(i), RGB_Y + 24, `LD${3 - i}`, 8)}`).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, the
 *  RESET button, LD7..LD4, SW3..SW0, BTN3..BTN0, each named with its FPGA pin (its RGB LEDs the layout's). */
export function artyA7Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // no power switch on the board (J12 or USB, its 5V SELECT jumper): the emulator's by the jack, upright, LD11 its LED
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'aa7-power'] });
  // the RESET button (ck_rst, active low), red, in the top right corner
  if (has(board, 'ck_rst')) {
    at('btn', RESET[0], RESET[1] - 12, { k: 0, res: 'ck_rst', cls: 'emu-btn aa7-reset', w: 24, h: 24, look: 'red' });
    at('port', RESET[0] - 52, RESET[1] + 2, { res: 'ck_rst', k: 0 });
  }
  // LD7..LD4 (led[3..0]), each named with its pin
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = LED_X(i);
    at('silk', x, LED_Y - 32, { text: `LD${k + 4}(${pinsOf(board, 'led')[k] ?? ''})` });
    at('led', x, LED_Y - 5, { k, cls: 'emu-led b2-led', w: 16, h: 10 });
    at('port', x, LED_Y - 20, { res: 'led', k });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = SW_X(i);
    at('silk', x, SW_Y - 66, { text: `SW${k}(${pinsOf(board, 'sw')[k] ?? ''})` });
    at('sw', x, SW_Y - 31, { k, cls: 'emu-sw bs2-sw aa7-sw', w: 34, h: 62 });
    at('port', x, SW_Y + 38, { res: 'sw', k });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = BTN_X(i);
    at('silk', x, BTN_Y - 40, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('btn', x, BTN_Y - 17, { k, cls: 'emu-btn nx2-btn', w: 34, h: 34, look: 'grey' });
    at('port', x, BTN_Y + 26, { res: 'btn', k });
  }
  return out;
}
// its parts' look: the names dark on the white board, the upright power switch (LD11 its LED), the RGB LEDs' three small
// LEDs; the switches are the Basys2's (emulator-basys2.js), the buttons the Nexys2's (emulator-nexys2.js)
artyA7Layout.css = `${POWER_V_CSS}
.aa7-power .emu-power-led { left: 34px; top: 4px; width: 10px; height: 7px; border-radius: 0; }
.aa7-silk { color: ${INK}; font-size: 8px; }
.emu-port.aa7-port { color: #8a5a00; }
.emu-port.aa7-port.nc { color: #6a78a8; }
.aa7-sw { width: 34px; height: 62px; }
.aa7-sw::after { height: 24px; }
.aa7-sw.on::after { bottom: 31px; }
.emu-led.aa7-rgb { width: 6px; height: 6px; border-width: 0; }
.aa7-reset { width: 24px; height: 24px; border-radius: 50%; background: radial-gradient(#ff6a5a, #b31d12); border: 2px solid #8a8a8a; }
.aa7-reset.on { background: radial-gradient(#ffb0a8, #ff3b30); }
`;
