// Silinx - Board Emulator: the TUL PYNQ-Z2 drawn as the real board (#4692). Our own drawing, after the board's photo in the
// PYNQ documentation (Xilinx/PYNQ, docs/source/images/pynqz2_rpi_interface.jpg) and TUL's reference manual (v1.1): each
// part where it is, as it is turned, in proportion (measured on the photo by the Raspberry Pi header's 0.1 inch pitch, 18
// pixels here), with its silkscreen names (white on black, as on the board; the parts' FPGA pins with them) and no maker's
// logo. Its programmable logic's parts are the emulator's; the processing system's (PROG, SRST, the microSD slot under the
// board), the audio's and the HDMI's are drawn, not wired.
import { ledNumbers } from '/core/emulate.js';
import { holes4, svgText as text, ic, gridXY, pmodPads, rgbPlaces } from './emulator-pcb.js';
import { BOARD_ART, PYNQ_Z2_PMODS } from '/core/circuit-boards.js';

// (its size and its Pmods' pins where the circuit's PYNQ-Z2 has them: core/circuit-boards.js)
const A = BOARD_ART['pynq-z2'], { w: W, h: H } = A, INK = '#2a1016', DARK = '#141414';
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// a name of the silkscreen: white on a black box, as the board's; upright (turned left) with tagV
const tag = (x, y, t, size = 9) => `<rect x="${x - t.length * size * 0.34 - 4}" y="${y - size - 1}" width="${t.length * size * 0.68 + 8}" height="${size + 5}" fill="${DARK}"/>`
  + text(x, y, t, { size, fill: '#fff' });
const tagV = (x, y, t, size = 9) => `<rect x="${x - size - 1}" y="${y - t.length * size * 0.34 - 4}" width="${size + 5}" height="${t.length * size * 0.68 + 8}" fill="${DARK}"/>`
  + text(x, y, t, { size, fill: '#fff', rotate: true });
// a Pmod (2 x 6 right-angle header) on the right edge, its pins on the board beside it, on the circuit's grid (pmodPads),
// its name upright left of them
const pmodSide = (id, name) => {
  const at = PYNQ_Z2_PMODS[id], [px, py] = gridXY(A, at.dx, at.dy), yc = py + 2.5 * A.pitch;
  return `<rect x="${W - 60}" y="${yc - 56}" width="60" height="112" rx="2" fill="${DARK}"/>` + pmodPads(A, at) + tagV(px - 12, yc + 14, name, 11);
};
// a header's sockets or pins, rows of n, 0.1 inch apart, from the first's centre
const header = (x, y, n, rows = 1) => `<rect x="${x - 9}" y="${y - 9}" width="${n * 18}" height="${rows * 18}" rx="1" fill="${DARK}"/>`
  + Array.from({ length: n * rows }, (_, i) => `<rect x="${x - 3 + (i % n) * 18}" y="${y - 3 + Math.floor(i / n) * 18}" width="6" height="6" fill="#555"/>`).join('');
// its pins' names, upright, one a pin
const pinNames = (x, y, names) => names.map((t, i) => (t ? tagV(x + i * 18 + 3, y, t, 8) : '')).join('');
const metal = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#c3c7cd" stroke="#6b7079"/>`;
const coil = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#4a4c50" stroke="${INK}"/>`;
// a tact button (the design's, or the board's own: its cap drawn)
const tactBase = (x, y) => `<rect x="${x - 18}" y="${y - 16}" width="36" height="32" rx="2" fill="#d5d7da" stroke="#8a8e94"/>`;
const tact = (x, y) => tactBase(x, y) + `<rect x="${x - 13}" y="${y - 13}" width="26" height="26" rx="2" fill="#26282b"/><circle cx="${x}" cy="${y}" r="7" fill="#111"/>`;
// an RGB LED's package (white), its name upright right of it, its three LEDs the emulator's
const rgbAt = (x, y, name) => `<rect x="${x - 13}" y="${y - 9}" width="26" height="18" rx="2" fill="#f6f6f2" stroke="#9a9a96"/>${tagV(x + 24, y, name, 8)}`;

// where the parts are (their centres)
const POWER = [43, 456];
const SW_X = (i) => 243 + i * 53, SW_Y = 558;            // SW1 (left), SW0: upright
const RGB = [['led5_rgb', 'LD5', 247], ['led4_rgb', 'LD4', 288]], RGB_Y = 493;
const LED_X = [668, 738, 807, 866], LED_Y = 547;         // LD3 (left) .. LD0
const BTN_X = [668, 738, 810, 879], BTN_Y = 588;         // BTN3 (left) .. BTN0

/** Its drawing (the Circuit editor's PYNQ-Z2 too: web/js/circuit-draw-board.js), its Pmods' pins where the circuit's part
 *  has them. */
export function pynqZ2Art(board) {
  return `
    <defs><linearGradient id="pz2pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8566a"/><stop offset="1" stop-color="#cc4a5e"/></linearGradient></defs>
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="6" fill="url(#pz2pcb) #d2505f" stroke="#983248" stroke-width="3"/>
    ${holes4(W, H)}
    <rect x="87" y="0" width="49" height="108" rx="4" fill="#1a1a1a"/>${tagV(68, 74, 'HP+MIC', 9)}
    <rect x="0" y="115" width="71" height="66" rx="4" fill="#1a1a1a"/>${tag(38, 110, 'LINE IN', 8)}${ic(129, 134, 44, 42)}
    ${metal(0, 200, 146, 122)}<rect x="0" y="222" width="54" height="76" fill="#3c4046"/>${tag(46, 196, 'ETHERNET', 9)}
    ${metal(0, 356, 40, 52)}<rect x="0" y="371" width="20" height="22" rx="2" fill="#55595f"/>${tag(43, 344, 'PROG UART', 9)}
    <rect x="2" y="434" width="84" height="46" rx="2" fill="#d5d7da" stroke="#8a8e94"/>${tag(20, 430, 'OFF', 8)}${tag(74, 430, 'ON', 8)}
    <rect x="0" y="489" width="80" height="70" rx="3" fill="#b9b4ae" stroke="#6b7079"/><rect x="0" y="502" width="42" height="44" fill="#8b8782"/>${tag(66, 575, 'DC IN', 8)}
    ${ic(141, 392, 68, 70)}${ic(100, 568, 38, 38)}${coil(148, 566, 38, 40)}
    ${metal(248, 0, 98, 98)}<rect x="264" y="12" width="26" height="36" fill="#55595f"/><rect x="304" y="12" width="26" height="36" fill="#55595f"/>${tagV(232, 46, 'USB HOST', 9)}
    ${metal(383, 0, 113, 84)}<path d="M394,8 h91 l-9,26 h-73 z" fill="#1a1a1a"/>${tagV(516, 46, 'HDMI OUT', 9)}
    <rect x="354" y="145" width="14" height="8" fill="#f0e6c8"/>${tag(361, 169, 'DONE', 7)}
    ${header(551, 22, 20, 2)}${tag(702, 88, 'RASPBERRY PI (BOARD CONNECTS OUTWARD)', 10)}
    ${header(500, 147, 10)}${header(692, 147, 8)}${pinNames(500, 119, ['SCL', 'SDA', 'A', 'G', 'AR13', 'AR12', 'AR11', 'AR10', 'AR9', 'AR8'])}${pinNames(692, 119, ['AR7', 'AR6', 'AR5', 'AR4', 'AR3', 'AR2', 'AR1', 'AR0'])}
    ${metal(892, 80, 88, 112)}<path d="M972,91 v90 l-26,-9 v-72 z" fill="#1a1a1a"/>${tagV(876, 136, 'HDMI IN', 9)}
    ${text(393, 206, 'Zynq® 7020', { size: 16, weight: 'normal', fill: '#1c0c10' })}${text(747, 212, 'PYNQ-Z2', { size: 34, weight: 'normal', fill: '#1c0c10' })}
    <rect x="322" y="225" width="138" height="138" fill="#141414"/>${Array.from({ length: 9 }, (_, i) => `<rect x="324" y="${230 + i * 15}" width="134" height="8" fill="#2c2e31"/>`).join('')}
    ${text(391, 298, (board.device?.part || 'XC7Z020').toUpperCase(), { size: 12, fill: '#d6d6d6' })}
    ${ic(576, 256, 58, 102, ['DDR3'], 9)}
    ${header(918, 226, 3, 2)}${tag(936, 210, 'SD QSPI JTAG', 7)}${tag(936, 266, 'PLL JTAG', 7)}
    ${header(819, 292, 2, 3)}${tag(828, 278, 'SPI', 9)}${header(905, 404, 4)}
    ${pmodSide('ja', 'PMODA')}${pmodSide('jb', 'PMODB')}
    ${header(568, 497, 8)}${header(736, 497, 6)}${pinNames(568, 523, ['', 'IOREF', 'RST', '3.3V', '5V', 'GND', 'GND', 'VIN'])}${pinNames(736, 521, ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'])}
    ${coil(345, 456, 44, 46)}${coil(346, 519, 40, 42)}${coil(499, 437, 47, 42)}${coil(496, 485, 50, 42)}${ic(410, 480, 58, 58)}
    <rect x="195" y="533" width="18" height="42" rx="2" fill="${DARK}"/>${tagV(189, 554, 'REG|USB', 8)}
    ${RGB.map(([, name, x]) => rgbAt(x, RGB_Y, name)).join('')}
    ${tact(375, 592)}${tag(375, 618, 'PROG', 7)}${tact(444, 592)}${tag(444, 618, 'SRST', 7)}
    <rect x="486" y="548" width="18" height="72" fill="${DARK}"/>${['XVREF', 'GND', 'V N', 'V P'].map((t, i) => tag(528, 561 + i * 18, t, 8)).join('')}
    ${tag(592, 576, 'SD CARD', 9)}${text(592, 594, 'ON BACK', { size: 9, weight: 'normal', fill: INK })}
    ${BTN_X.map((x) => tactBase(x, BTN_Y)).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch (lying,
 *  ON right), SW1 and SW0, LD3..LD0 over BTN3..BTN0, each named with its FPGA pin, then its RGB LEDs. */
export function pynqZ2Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0], POWER[1] - 11, { cls: ['pz2-power'], flat: true });
  for (let i = 0; i < 2; i++) {
    const k = 1 - i, x = SW_X(i);
    at('sw', x, SW_Y - 35, { k, cls: 'emu-sw bs2-sw pz2-sw', w: 34, h: 56 });
    at('silk', x, SW_Y + 24, { text: `SW${k}(${pinsOf(board, 'sw')[k] ?? ''})` });
    at('port', x, SW_Y + 35, { res: 'sw', k });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    at('led', LED_X[i], LED_Y - 5, { k, cls: 'emu-led b2-led', w: 16, h: 10 });
    at('silk', LED_X[i], LED_Y + 7, { text: `LD${k}(${pinsOf(board, 'led')[k] ?? ''})` });
    at('port', LED_X[i], LED_Y + 15, { res: 'led', k });
    at('btn', BTN_X[i], BTN_Y - 13, { k, cls: 'emu-btn nx2-btn', w: 26, h: 26, look: 'grey' });
    at('silk', BTN_X[i] + (i === 3 ? -4 : 0), BTN_Y + 17, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', BTN_X[i] + 32, BTN_Y - 5, { res: 'btn', k });
  }
  // the RGB LEDs LD5 and LD4 (red, green, blue: numbered after LD0..LD3) over SW1 and SW0
  const n = ledNumbers(board);
  for (const [res, name, x] of RGB) out.push(...rgbPlaces(n, res, name.toLowerCase(), x - 8, RGB_Y - 3, 8, 6, 'emu-led pz2-rgb'));
  return out;
}
