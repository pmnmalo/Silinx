// Silinx - Board Emulator: the Digilent Arty S7 drawn as the real board (#6750). Our own drawing, after the board's
// photos and its reference manual (its callouts): each part where it is, as it is turned, in proportion (109.2 x 88 mm,
// 860 x 692 at 0.1 inch a 20), with its silkscreen names (its LEDs', switches' and buttons' white on black, as on the
// board; the parts' FPGA pins beside them). SW3 (bank 34, at 1.35 V: not in its description), the red RESET (CK_RST),
// PROG and the shield headers are drawn, not wired.
import { ledNumbers } from '/core/emulate.js';
import { holes4, boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces, gridXY, pmodPads } from './emulator-pcb.js';
import { pmodBlocks, pmodArt, putPmods } from './emulator-pmods.js';
import { BOARD_ART, ARTY_S7_PMODS } from '/core/circuit-boards.js';

// (its size and its Pmods' pins where the circuit's Arty S7 has them, #6750: core/circuit-boards.js)
const A = BOARD_ART['arty-s7'], { w: W, h: H } = A;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
const has = (board, res) => board.resources.some((r) => r.name === res);
const INK = '#141414';
// its colours (the board's own)
const SOCKET = '#1b1b1b', COIL = '#3a3a3a', PALE = '#bbb', PCB = '#fbfbf9';
// a name of the silkscreen: white on a black box, as the board's
const tag = (x, y, t, size = 8) => `<rect x="${x - t.length * size * 0.36 - 4}" y="${y - size - 1}" width="${t.length * size * 0.72 + 8}" height="${size + 5}" fill="${INK}"/>`
  + text(x, y + 1, t, { size, fill: '#fff' });
const dark = (x, y, t, more = {}) => text(x, y, t, { size: 9, fill: INK, ...more });
// a Pmod (2 x 6 right-angle socket) on the top edge, its pins on the board under it on the circuit's grid (pmodPads:
// pins 1–6 left to right in the outer row), its name right of it, GND and VCC under its pins 5 and 6
const pmodTop = (id, name) => {
  const at = ARTY_S7_PMODS[id], [x1, y1] = gridXY(A, at.dx, at.dy);
  return `<rect x="${x1 - 15}" y="0" width="130" height="64" rx="2" fill="${INK}"/>` + pmodPads(A, at)
    + dark(x1 + 122, 14, name, { anchor: 'start' }) + tag(x1 + 80, y1 + 43, 'GND', 6) + tag(x1 + 101, y1 + 43, 'VCC', 6);
};
// a header of black sockets: n in a row (rows 2, 3: more rows under it), 0.1 inch apart from its first pin's (x, y)
const sockets = (x, y, n, rows = 1) => `<rect x="${x - 10}" y="${y - 10}" width="${n * 20}" height="${rows * 20}" rx="1" fill="${SOCKET}"/>`
  + Array.from({ length: n * rows }, (_, i) => `<rect x="${x + (i % n) * 20 - 3}" y="${y + Math.floor(i / n) * 20 - 3}" width="6" height="6" fill="#4a4a4a"/>`).join('');
// a tact button of the board's own (PROG, RESET: drawn, not wired), its cap red
const tact = (x, y) => `<rect x="${x - 13}" y="${y - 13}" width="26" height="26" rx="2" fill="#d5d7da" stroke="#8a8e94"/><circle cx="${x}" cy="${y}" r="7" fill="#c8302a"/>`;
// a blue jumper (across two pins: lying, or upright)
const jumper = (x, y, lying = false) => (lying ? `<rect x="${x - 18}" y="${y - 9}" width="36" height="18" rx="2" fill="#2a6fd1"/>` : `<rect x="${x - 9}" y="${y - 18}" width="18" height="36" rx="2" fill="#2a6fd1"/>`);
// an LED of the board (SMD, its lens pale)
const smd = (x, y) => `<rect x="${x - 5}" y="${y - 3}" width="10" height="6" fill="#e8e3c8" stroke="#a09a7a"/>`;

// where the parts are (their centres)
const POWER = [150, 530];
const LD_X = (i) => 69 + i * 56, LD_Y = 611;             // LD5 (left) .. LD2
const RGB = [['led1_rgb', 'LD1', 181], ['led0_rgb', 'LD0', 237]], RGB_Y = 650;
const SW_X = (i) => 296 + i * 72.4, SW_Y = 632;           // SW3 (left, not wired) .. SW0
const BTN_X = (i) => 582 + i * 71.5, BTN_Y = 640;         // BTN3 (left) .. BTN0

// an RGB LED's package (white), its name under it, its three LEDs the emulator's
const rgbAt = (x, name) => `<rect x="${x - 11}" y="${RGB_Y - 11}" width="22" height="22" rx="2" fill="#f6f6f2" stroke="#9a9a96"/>${tag(x, RGB_Y + 26, name)}`;
// a slide switch's housing, its orange cap at its top (its lever the emulator's; SW3's drawn, down)
const slide = (x, still) => `<rect x="${x - 24}" y="${SW_Y - 50}" width="48" height="100" rx="3" fill="#1e1e1e" stroke="#000"/><rect x="${x - 20}" y="${SW_Y - 46}" width="40" height="8" fill="#c26a1c"/>`
  + (still ? `<rect x="${x - 14}" y="${SW_Y + 2}" width="28" height="34" rx="1" fill="#4a4a4a" stroke="#000"/>` : '');

/** Digilent Arty S7: white PCB, its names white on black or dark. The top edge: the red PROG button and the DONE LED
 *  (left corner), the Pmods JA..JD, the red RESET button and the programming mode jumper JP1 (right corner); the left
 *  edge: the shared USB JTAG / UART micro-USB (J10) and its RX / TX LEDs, the 5V SELECT jumper JP13, the power jack
 *  J12 and the POWER LED; the FTDI and the SPI flash under the Pmods, the I2C jumpers J4, the shield headers J3 / J2
 *  (top), J8 / J6 and the analog header (bottom); the Spartan-7 in the middle, turned 45°, the DDR3L right of it, JP2
 *  (CK_RST) and the SPI header J7 on the right; along the bottom edge LD5..LD2 and the RGB LEDs LD1, LD0 (left),
 *  SW3..SW0 (middle), BTN3..BTN0 (right). The board has no power switch (JP13 chooses USB or the jack): the
 *  emulator's is by the jack, LD9 (POWER) its LED. */
export function artyS7Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  // (the modules on its Pmods, under it, #5641)
  const mods = pmodBlocks(board, W, H);
  const { pcb, put, wrap } = boardFrame({ h, W, H: H + mods.room, art: artyS7Art(board) + pmodArt(mods), board, title, clockNote });
  // (#2522: given back when the modules are hidden; under the board, the board staying where it is)
  if (mods.room) { pcb.dataset.moduleRoom = mods.room; pcb.classList.add('emu-room-below'); }
  putPlaces(artyS7Places(board), { h, put, silk: 'emu-silk as7-silk', portCls: 'as7-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  // the RGB LEDs LD1 and LD0 (red, green, blue: numbered after LD2..LD5)
  const n = ledNumbers(board);
  for (const [res, name, x] of RGB) {
    if (!has(board, res)) continue;
    ['red', 'green', 'blue'].forEach((c, i) => {
      const l = mkLed(n[res] + i, 'emu-led as7-rgb');
      l.dataset.colour = c;
      put(l, x - 6 + i * 6, RGB_Y - 3).dataset.part = `${name.toLowerCase()}_${c}`;
    });
  }
  putPmods(mods, { board, h, put, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, silk: 'as7-silk', swCls: 'emu-sw bs2-sw az-sw', btnCls: 'emu-btn nx2-btn' });
  return wrap;
}

/** Its drawing (the circuit editor's Arty S7 too, #6750: web/js/circuit-draw-board.js), its Pmods' pins where the
 *  circuit's part has them. */
export function artyS7Art(board) {
  const part = (board.device?.part || 'XC7S50').toUpperCase(), sw = pinsOf(board, 'sw');
  return `
    <defs><linearGradient id="as7pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PCB}"/><stop offset="1" stop-color="#ededea"/></linearGradient></defs>
    <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="8" fill="url(#as7pcb) #fbfbf9" stroke="#b9bab4" stroke-width="3"/>
    ${holes4(W, H)}
    ${tact(44, 37)}${tag(44, 15, 'PROG', 6)}${smd(44, 75)}${tag(44, 64, 'DONE', 6)}
    ${pmodTop('ja', 'JA')}${pmodTop('jb', 'JB')}${pmodTop('jc', 'JC')}${pmodTop('jd', 'JD')}
    ${[0, 1, 2, 3, 4].map((i) => `<circle cx="428" cy="${16 + i * 24.5}" r="5" fill="#c9a94a"/><circle cx="428" cy="${16 + i * 24.5}" r="2" fill="#555"/>`).join('')}
    ${tact(814, 37)}${tag(814, 15, 'RESET', 6)}
    <rect x="796" y="82" width="36" height="12" fill="${SOCKET}"/>${jumper(805, 88, true)}${tag(814, 116, 'QSPI', 6)}${dark(838, 76, 'JP1', { size: 7, anchor: 'start' })}
    <rect x="0" y="154" width="34" height="28" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="162" width="22" height="12" rx="2" fill="#55595f"/>${dark(10, 146, 'J10', { size: 7, anchor: 'start' })}
    ${smd(26, 229)}${smd(26, 251)}${tag(48, 232, 'RX', 6)}${tag(48, 254, 'TX', 6)}
    ${ic(73, 144, 72, 72, [], 8)}${ic(212, 141, 50, 78, [], 8)}${dark(109, 230, 'IC9', { size: 7, weight: 'normal' })}${dark(237, 233, 'IC6', { size: 7, weight: 'normal' })}
    <rect x="334" y="150" width="36" height="46" fill="${SOCKET}"/>${jumper(352, 162, true)}${jumper(352, 184, true)}${tag(381, 163, 'SDA', 6)}${tag(381, 189, 'SCL', 6)}${tag(352, 220, 'I2C', 6)}${dark(328, 177, 'J4', { size: 7, anchor: 'end' })}
    ${sockets(440, 162, 10)}${sockets(480, 182, 8)}${sockets(660, 162, 8, 2)}${dark(424, 166, 'J3', { size: 8, anchor: 'end' })}${dark(466, 200, 'J2', { size: 8, anchor: 'end' })}
    ${['SCL', 'SDA', 'AREF', 'GND', '13', '12', '11', '10', '9', '8'].map((t, i) => dark(442 + i * 20, 148, t, { size: 6, rotate: true, anchor: 'start', weight: 'normal' })).join('')}
    ${['7', '6', '5', '4', '3', '2', '1', '0'].map((t, i) => dark(660 + i * 20, 146, t, { size: 6, weight: 'normal' })).join('')}
    ${ic(115, 330, 40, 40, [], 8)}${dark(135, 384, 'ADP5052', { size: 6, weight: 'normal' })}
    <rect x="220" y="300" width="34" height="34" rx="3" fill="${COIL}"/>${dark(237, 321, '2R2', { size: 8, fill: PALE })}
    <rect x="243" y="383" width="34" height="34" rx="3" fill="${COIL}"/>${dark(260, 404, '3R3', { size: 8, fill: PALE })}
    <rect x="186" y="468" width="40" height="40" rx="3" fill="${COIL}"/>${dark(206, 492, '3R3', { size: 8, fill: PALE })}
    <rect x="16" y="436" width="62" height="20" fill="${SOCKET}"/>${jumper(36, 446, true)}${tag(46, 472, '5V SELECT', 6)}${dark(84, 450, 'JP13', { size: 7, anchor: 'start' })}
    <rect x="286" y="412" width="30" height="14" fill="${SOCKET}"/>${dark(301, 440, 'JP3', { size: 7 })}
    <rect x="0" y="486" width="110" height="78" rx="4" fill="#141414"/><circle cx="66" cy="525" r="16" fill="#2e2e2e"/><circle cx="66" cy="525" r="5" fill="#777"/>${dark(118, 498, 'J12', { size: 7, anchor: 'start' })}
    ${smd(22, 575)}${tag(26, 594, 'POWER', 6)}
    <path d="M ${504 - 72} 360 L 504 ${360 - 72} L ${504 + 72} 360 L 504 ${360 + 72} Z" fill="#141414" stroke="#2c2c2c"/>
    ${text(504, 357, 'SPARTAN-7', { size: 9, fill: '#d6d6d6' })}${text(504, 371, part, { size: 8, fill: '#a9a9a9', weight: 'normal' })}${dark(560, 438, 'IC1', { size: 7, weight: 'normal' })}
    ${ic(684, 301, 70, 107, ['DDR3L'], 8)}${dark(719, 420, 'IC8', { size: 7, weight: 'normal' })}
    <rect x="795" y="243" width="36" height="12" fill="${SOCKET}"/>${jumper(804, 249, true)}${tag(813, 272, 'CK_RST', 6)}${dark(813, 236, 'JP2', { size: 7 })}
    ${sockets(769, 350, 2, 3)}${dark(779, 333, 'J7', { size: 7 })}
    ${text(292, 470, 'ARTY', { size: 30, weight: 'normal', fill: INK, anchor: 'start' })}<rect x="385" y="443" width="56" height="33" fill="${INK}"/>${text(413, 470, 'S7', { size: 30, fill: PCB })}
    ${sockets(525, 561, 8)}${sockets(585, 541, 5)}${sockets(700, 541, 6, 2)}${dark(509, 565, 'J8', { size: 7, anchor: 'end' })}${dark(570, 545, 'J6', { size: 7, anchor: 'end' })}
    ${['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((t, i) => dark(700 + i * 20, 526, t, { size: 6, weight: 'normal' })).join('')}
    ${[0, 1, 2, 3].map((i) => smd(LD_X(i), LD_Y)).join('')}
    ${RGB.map(([, name, x]) => rgbAt(x, name)).join('')}
    ${[0, 1, 2, 3].map((i) => slide(SW_X(i), !i) + text(SW_X(i) + 32, SW_Y + 46, `SW${3 - i}${i ? ` (${sw[3 - i] ?? ''})` : ''}`, { size: 7, fill: INK, rotate: true, anchor: 'start' })).join('')}
    ${[0, 1, 2, 3].map((i) => `<rect x="${BTN_X(i) - 19}" y="${BTN_Y - 19}" width="38" height="38" rx="2" fill="#d5d7da" stroke="#8a8e94"/>`).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch,
 *  LD5..LD2, SW2..SW0, BTN3..BTN0, each named with its FPGA pin (its RGB LEDs the layout's); the names dark (`ink`) on
 *  the white board. */
export function artyS7Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // no power switch on the board (JP13 chooses USB or the jack): the emulator's by the jack, upright, LD9 its LED
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'as7-power'] });
  // LD5..LD2 (led[3]..led[0]): their names over them, their ports under them
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = LD_X(i);
    at('silk', x, LD_Y - 21, { text: `LD${k + 2}(${pinsOf(board, 'led')[k] ?? ''})`, ink: 'dark' });
    at('led', x, LD_Y - 5, { k, cls: 'emu-led b2-led', w: 14, h: 10 });
    at('port', x, LD_Y + 7, { res: 'led', k });
  }
  // SW2..SW0 (SW3 drawn: on bank 34), upright, ON up; their names beside them (the drawing's), their ports over them
  for (let i = 1; i < 4; i++) {
    const k = 3 - i, x = SW_X(i);
    at('sw', x, SW_Y - 36, { k, cls: 'emu-sw bs2-sw as7-sw', w: 34, h: 80 });
    at('port', x, SW_Y - 66, { res: 'sw', k });
  }
  // BTN3..BTN0, their ports over them, their names under them
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = BTN_X(i);
    at('port', x, BTN_Y - 34, { res: 'btn', k });
    at('btn', x, BTN_Y - 16, { k, cls: 'emu-btn nx2-btn', w: 32, h: 32, look: 'grey' });
    at('silk', x, BTN_Y + 23, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})`, ink: 'dark' });
  }
  return out;
}
// its parts' look: the names dark on the white board, the upright power switch (LD9 its LED), the RGB LEDs' three small
// LEDs, the tall slide switches; the buttons are the Nexys2's (emulator-nexys2.js)
artyS7Layout.css = `${POWER_V_CSS}
.as7-power .emu-power-led { left: -125px; top: 59px; width: 10px; height: 6px; border-radius: 0; }
.as7-silk { color: #141414; font-size: 8px; }
.emu-port.as7-port { color: #8a5a00; }
.emu-port.as7-port.nc { color: #6a78a8; }
.emu-sw.as7-sw { width: 34px; height: 80px; }
.emu-sw.as7-sw::after { height: 32px; }
.emu-sw.as7-sw.on::after { bottom: 42px; }
.emu-led.as7-rgb { width: 5px; height: 5px; border-width: 0; }
`;
