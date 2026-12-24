// Silinx - Board Emulator: the Digilent Cora Z7 drawn as the real board (#4692). Our own drawing, after the board's photo
// in its reference manual: each part where it is, as it is turned, in proportion (measured on the photo by the headers'
// 0.1 inch pitch, 18 pixels here), with its silkscreen names (white, as on the board; the parts' FPGA pins under them) and
// no maker's logo. Its programmable logic's parts are the emulator's: two RGB LEDs and two buttons, all it has; the
// processing system's (RESET, SRST, the microSD slot under the board) are drawn, not wired.
import { ledNumbers } from '/core/emulate.js';
import { holes4, svgText as text, ic, gridXY, pmodPads, rgbPlaces } from './emulator-pcb.js';
import { BOARD_ART, CORA_Z7_PMODS } from '/core/circuit-boards.js';

// (its size and its Pmods' pins where the circuit's Cora Z7 has them: core/circuit-boards.js)
const A = BOARD_ART['cora-z7'], { w: W, h: H } = A, DARK = '#141414';
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// a Pmod (2 x 6 right-angle header) on the right edge, its pins on the board beside it, on the circuit's grid (pmodPads),
// its name over them; the board's own names beside them: 1 by pin 1 (JA's over it), GND by pins 5 and 11, VCC by 6 and 12
const pmodSide = (id, name) => {
  const at = CORA_Z7_PMODS[id], [x1, y1] = gridXY(A, at.dx, at.dy), yc = y1 + 2.5 * A.pitch;
  const names = (id === 'ja' ? text(x1, y1 - 7, '1', { size: 7 }) : text(x1 - 11, y1 + 3, '1', { size: 7 }))
    + ['GND', 'VCC'].map((t, i) => text(x1 - 8, y1 + (4 + i) * A.pitch + 2, t, { size: 7, anchor: 'end' })).join('');
  return `<rect x="${W - 48}" y="${yc - 57}" width="48" height="114" rx="2" fill="${DARK}"/>` + pmodPads(A, at) + names + text(W - 24, yc - 63, name, { size: 10 });
};
// a header's sockets, rows of n, 0.1 inch apart, from the first's centre
const header = (x, y, n, rows = 1) => `<rect x="${x - 9}" y="${y - 9}" width="${n * 18}" height="${rows * 18}" rx="1" fill="${DARK}"/>`
  + Array.from({ length: n * rows }, (_, i) => `<rect x="${x - 3 + (i % n) * 18}" y="${y - 3 + Math.floor(i / n) * 18}" width="6" height="6" fill="#555"/>`).join('');
// a header not loaded: a row of n gold holes
const holesRow = (x, y, n, d) => Array.from({ length: n }, (_, i) => `<circle cx="${x + i * d}" cy="${y}" r="5" fill="#f0e6c8"/><circle cx="${x + i * d}" cy="${y}" r="2.5" fill="#5a1016"/>`).join('');
const pinNames = (x, y, list) => list.map((t, i) => (t ? text(x + i * 18 + 3, y, t, { size: 7, rotate: true }) : '')).join('');
const metal = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#c3c7cd" stroke="#6b7079"/>`;
const jumper = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#2a6fd1"/>`;
const ledPkg = (x, y) => `<rect x="${x - 6}" y="${y - 4}" width="12" height="8" fill="#f0e6c8"/>`;
const tactBase = (x, y) => `<rect x="${x - 17}" y="${y - 15}" width="34" height="30" rx="2" fill="#d5d7da" stroke="#8a8e94"/>`;
// a red tact button of the board's own (drawn, not wired)
const tact = (x, y) => tactBase(x, y) + `<circle cx="${x}" cy="${y}" r="8" fill="#e0532a"/>`;
// an RGB LED's package (white), its name left of it, its three LEDs the emulator's
const rgbAt = (x, y, name) => `<rect x="${x - 13}" y="${y - 9}" width="26" height="18" rx="2" fill="#f6f6f2" stroke="#9a9a96"/>${text(x - 27, y + 4, name, { size: 9 })}`;

// where the parts are (their centres)
const POWER = [176, 88];
const COL_X = [219, 306], RGB_Y = 340, BTN_Y = 378;      // LD1 / BTN1 (left), LD0 / BTN0, each LED over its button
const RGB = [['led1_rgb', 'LD1', COL_X[0]], ['led0_rgb', 'LD0', COL_X[1]]];

/** Its drawing (the Circuit editor's Cora Z7 too: web/js/circuit-draw-board.js), its Pmods' pins where the circuit's part
 *  has them. */
export function coraZ7Art(board) {
  return `
    <defs><linearGradient id="cz7pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b3152a"/><stop offset="1" stop-color="#9c1023"/></linearGradient></defs>
    <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="5" fill="url(#cz7pcb) #b3152a" stroke="#5e0a16" stroke-width="3"/>
    ${holes4(W, H)}
    ${jumper(53, 20, 20, 38)}${text(64, 70, 'JP3', { size: 7 })}<rect x="81" y="0" width="74" height="102" rx="4" fill="#1a1a1a"/><rect x="97" y="6" width="42" height="62" rx="16" fill="#2b2b2b"/>${text(118, 114, '5V ONLY!', { size: 8 })}
    ${metal(199, 0, 55, 36)}<rect x="211" y="0" width="31" height="14" rx="2" fill="#55595f"/>${ic(193, 65, 68, 68)}
    ${ledPkg(26, 57)}${text(26, 50, 'LD7', { size: 7 })}${tact(26, 98)}${text(26, 126, 'RESET', { size: 7 })}
    ${holesRow(66, 127, 5, 18)}${text(52, 130, 'J13', { size: 7 })}
    ${metal(0, 148, 155, 119)}<rect x="0" y="168" width="118" height="79" fill="#3c4046"/>
    ${ic(173, 187, 42, 47)}${ic(171, 279, 32, 34)}
    ${holesRow(66, 285, 5, 18)}${text(52, 288, 'J14', { size: 7 })}
    ${tact(26, 316)}${text(26, 297, 'SRST', { size: 7 })}${ledPkg(26, 345)}${text(26, 360, 'DONE', { size: 7 })}
    ${metal(50, 320, 110, 94)}<rect x="66" y="344" width="26" height="52" fill="#55595f"/><rect x="116" y="344" width="26" height="52" fill="#55595f"/>${text(172, 406, 'J11', { size: 7 })}
    ${holesRow(345, 13, 16, 18)}${text(332, 16, '1', { size: 8 })}${text(633, 16, '16', { size: 8 })}
    ${header(308, 45, 10, 2)}${header(500, 45, 8, 2)}
    ${pinNames(308, 88, ['SCL', 'SDA', 'A', 'G', 'IO13', 'IO12', 'IO11', 'IO10', 'IO9', 'IO8'])}${pinNames(500, 88, ['IO7', 'IO6', 'IO5', 'IO4', 'IO3', 'IO2', 'IO1', 'IO0'])}
    ${text(540, 138, 'CORA Z7', { size: 34, fill: '#fff' })}
    ${ic(378, 152, 122, 122)}<rect x="404" y="182" width="70" height="62" fill="#e9ebee"/>${text(439, 200, 'ZYNQ-7000', { size: 10, weight: 'normal', fill: '#1c1c1c' })}${text(439, 217, (board.device?.part || 'XC7Z010').toUpperCase(), { size: 11, fill: '#1c1c1c' })}${text(439, 234, 'CLG400', { size: 10, weight: 'normal', fill: '#1c1c1c' })}
    ${ic(522, 162, 73, 101, ['DDR3L'], 9)}
    ${header(623, 193, 2, 3)}${text(664, 211, 'SPI', { size: 8, rotate: true })}
    ${pmodSide('ja', 'JA')}${pmodSide('jb', 'JB')}
    ${header(368, 400, 8)}${header(440, 382, 4)}${header(536, 382, 6, 2)}
    ${pinNames(368, 376, ['', 'IOREF', 'RST', '3V3'])}${pinNames(536, 360, ['A6', 'A7', 'A8', 'A9', 'A10', 'A11'])}${pinNames(440, 358, ['V_P', 'V_N', 'XGND', ''])}
    ${jumper(652, 384, 34, 16)}${text(668, 379, 'MODE', { size: 7 })}
    ${text(500, 316, 'SD CARD ON BACK', { size: 8, weight: 'normal' })}
    ${RGB.map(([, name, x]) => rgbAt(x, RGB_Y, name)).join('')}
    ${COL_X.map((x) => tactBase(x, BTN_Y)).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the emulator's power
 *  switch (the board has none), upright by the jack; BTN1 and BTN0, each named with its FPGA pin; its RGB LEDs over them. */
export function coraZ7Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'cz7-power'] });
  COL_X.forEach((x, i) => {
    const k = 1 - i;
    at('btn', x, BTN_Y - 13, { k, cls: 'emu-btn nx2-btn', w: 26, h: 26, look: 'grey' });
    at('silk', x, BTN_Y + 17, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', x + 34, BTN_Y - 5, { res: 'btn', k });
  });
  // the RGB LEDs LD1 and LD0 (red, green, blue: the board's only LEDs, numbered in its resources' order)
  const n = ledNumbers(board);
  for (const [res, name, x] of RGB) out.push(...rgbPlaces(n, res, name.toLowerCase(), x - 8, RGB_Y - 3, 8, 6, 'emu-led cz7-rgb'));
  return out;
}
