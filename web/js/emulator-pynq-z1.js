// Silinx - Board Emulator: the Digilent PYNQ-Z1 drawn as the real board (#4692). Our own drawing, after the board's photo
// in the PYNQ documentation (Xilinx/PYNQ, docs/source/images/pynqz1.jpg): each part where it is, as it is turned, in
// proportion (measured on the photo by the Pmods' 0.1 inch pitch, 18 pixels here), with its silkscreen names (white on
// black, as on the board; the parts' FPGA pins under them) and no maker's logo. Its programmable logic's parts are the
// emulator's; the processing system's (SRST, the microSD slot under the board) and the microphone and the audio output
// are drawn, not wired. The red button over SRST has its name hidden by the cover on the photo: drawn with none.
import { ledNumbers } from '/core/emulate.js';
import { holes4, svgText as text, ic, gridXY, pmodPads, rgbPlaces } from './emulator-pcb.js';
import { BOARD_ART, PYNQ_Z1_PMODS } from '/core/circuit-boards.js';

// (its size and its Pmods' pins where the circuit's PYNQ-Z1 has them: core/circuit-boards.js)
const A = BOARD_ART['pynq-z1'], { w: W, h: H } = A;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// a name of the silkscreen: white on a black box, as the board's
const tag = (x, y, t, size = 9) => `<rect x="${x - t.length * size * 0.36 - 5}" y="${y - size - 2}" width="${t.length * size * 0.72 + 10}" height="${size + 7}" fill="#141414"/>`
  + text(x, y + 1, t, { size, fill: '#fff' });
// a Pmod (2 x 6 right-angle header) on the top edge, its pins on the board under it, on the circuit's grid (pmodPads),
// its name upright left of it
const pmodTop = (id, name) => {
  const at = PYNQ_Z1_PMODS[id], xc = gridXY(A, at.dx, at.dy)[0] + 2.5 * A.pitch;
  return `<rect x="${xc - 55}" y="0" width="110" height="62" rx="2" fill="#141414"/>` + pmodPads(A, at)
    + `<rect x="${xc - 74}" y="6" width="16" height="62" fill="#141414"/>` + text(xc - 62, 37, name, { size: 11, fill: '#fff', rotate: true });
};
// a shield header: a row of n sockets, 0.1 inch apart (rows of them)
const header = (x, y, n, rows = 1) => `<rect x="${x - 9}" y="${y - 9}" width="${n * 18}" height="${rows * 18}" rx="1" fill="#141414"/>`
  + Array.from({ length: n * rows }, (_, i) => `<rect x="${x - 3 + (i % n) * 18}" y="${y - 3 + Math.floor(i / n) * 18}" width="6" height="6" fill="#555"/>`).join('');
// a red tact button of the board's own (drawn, not wired)
const tact = (x, y) => `<rect x="${x - 17}" y="${y - 15}" width="34" height="30" rx="2" fill="#26282b" stroke="#141414"/><circle cx="${x}" cy="${y}" r="9" fill="#e0532a"/>`;
// an RGB LED's package (white) and its name over it, its three LEDs the emulator's
const rgbAt = (x, y, name) => `<rect x="${x - 13}" y="${y - 9}" width="26" height="18" rx="2" fill="#f6f6f2" stroke="#9a9a96"/>${tag(x, y - 15, name, 11)}`;
const metal = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#c3c7cd" stroke="#6b7079"/>`;
const jumper = (x, y, name) => `<rect x="${x - 15}" y="${y - 7}" width="30" height="14" fill="none" stroke="#2a1016"/><circle cx="${x - 7}" cy="${y}" r="4" fill="#d8c67e"/><circle cx="${x + 7}" cy="${y}" r="4" fill="#d8c67e"/>${text(x + 19, y + 4, name, { size: 10, anchor: 'start', fill: '#2a1016', weight: 'normal' })}`;

// where the parts are (their centres)
const POWER = [132, 571];
const SW_X = (i) => 412 + i * 63, SW_Y = 558;            // SW1 (left), SW0: upright
const RGB = [['led5_rgb', 'LD5', 412], ['led4_rgb', 'LD4', 475]], RGB_Y = 479;
const COL_X = (i) => 574 + i * 69;                       // LD3 / BTN3 (left) .. LD0 / BTN0, each LED over its button
const LED_Y = 521, BTN_Y = 560;

/** Its drawing (the Circuit editor's PYNQ-Z1 too: web/js/circuit-draw-board.js), its Pmods' pins where the circuit's part
 *  has them. */
export function pynqZ1Art(board) {
  return `
    <defs><linearGradient id="pz1pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0637a"/><stop offset="1" stop-color="#d4516a"/></linearGradient></defs>
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="8" fill="url(#pz1pcb) #e0637a" stroke="#a33a50" stroke-width="3"/>
    ${holes4(W, H)}
    <rect x="63" y="62" width="20" height="78" rx="2" fill="#141414"/>${text(58, 108, 'QSPI', { size: 9, anchor: 'end', fill: '#2a1016', weight: 'normal' })}${text(58, 126, 'JTAG', { size: 9, anchor: 'end', fill: '#2a1016', weight: 'normal' })}
    ${metal(94, 4, 88, 104)}<rect x="110" y="14" width="22" height="34" fill="#55595f"/><rect x="144" y="14" width="22" height="34" fill="#55595f"/>${tag(145, 133, 'USB HOST', 11)}
    ${metal(228, 0, 106, 70)}<path d="M238,8 h86 l-8,24 h-70 z" fill="#1a1a1a"/>${tag(281, 97, 'HDMI OUT', 11)}
    ${metal(373, 0, 106, 70)}<path d="M383,8 h86 l-8,24 h-70 z" fill="#1a1a1a"/>${tag(425, 97, 'HDMI IN', 11)}
    ${pmodTop('ja', 'PMODA')}${pmodTop('jb', 'PMODB')}
    ${tact(820, 50)}${tact(820, 88)}${tag(820, 117, 'SRST', 8)}
    ${metal(18, 158, 45, 50)}<rect x="18" y="172" width="22" height="22" rx="2" fill="#55595f"/>${tag(60, 224, 'PROG', 10)}${tag(60, 241, 'UART', 10)}
    <rect x="109" y="208" width="10" height="7" fill="#f0e6c8"/><rect x="129" y="208" width="10" height="7" fill="#f0e6c8"/>${text(114, 202, 'TX', { size: 9, fill: '#2a1016' })}${text(134, 202, 'RX', { size: 9, fill: '#2a1016' })}
    ${text(328, 196, 'PYNQ-Z1', { size: 56, weight: 'normal', fill: '#1c0c10' })}
    ${metal(8, 250, 162, 114)}<rect x="8" y="272" width="60" height="70" fill="#3c4046"/>${tag(92, 382, 'ETHERNET', 11)}
    ${ic(198, 286, 46, 46, [], 8)}
    <rect x="286" y="303" width="12" height="8" fill="#f0e6c8"/>${text(292, 298, 'LD12', { size: 8, fill: '#2a1016' })}${text(292, 323, 'DONE', { size: 7, fill: '#2a1016' })}
    <rect x="276" y="374" width="32" height="15" fill="none" stroke="#2a1016"/><circle cx="285" cy="381" r="4" fill="#d8c67e"/><circle cx="299" cy="381" r="4" fill="#d8c67e"/>${text(292, 401, 'CK_RST', { size: 7, fill: '#2a1016' })}
    ${ic(385, 246, 113, 115, ['ZYNQ', (board.device?.part || 'XC7Z020').toUpperCase()], 11)}${ic(523, 257, 79, 96, ['DDR3'], 9)}
    ${header(505, 151, 10)}${header(541, 169, 8)}${header(696, 151, 8, 2)}
    ${jumper(793, 224, 'PLL')}${jumper(793, 249, 'JTAG')}
    ${header(816, 290, 2, 3)}<rect x="838" y="288" width="15" height="40" fill="#141414"/>${text(850, 308, 'SPI', { size: 11, fill: '#fff', rotate: true })}
    ${tag(803, 387, 'SD CARD', 11)}${text(818, 408, 'On Back', { size: 9, fill: '#2a1016', weight: 'normal' })}
    ${tag(183, 409, 'MIC', 11)}<circle cx="183" cy="420" r="4" fill="#d8c67e"/>
    <rect x="11" y="397" width="100" height="48" rx="4" fill="#1a1a1a"/><circle cx="24" cy="421" r="9" fill="#333"/>${tag(180, 443, 'AUDIO OUT', 11)}
    <rect x="21" y="460" width="86" height="66" rx="3" fill="#b9b4ae" stroke="#6b7079"/><rect x="21" y="472" width="46" height="42" fill="#8b8782"/>${text(58, 545, '7-15V', { size: 10, fill: '#2a1016' })}
    <rect x="181" y="470" width="12" height="8" fill="#f0e6c8"/>${text(199, 478, 'LD13', { size: 8, anchor: 'start', fill: '#2a1016' })}
    ${ic(292, 482, 56, 60, [], 8)}${[[270, 434], [334, 434], [270, 552], [334, 552]].map(([x, y]) => `<rect x="${x}" y="${y}" width="38" height="36" rx="3" fill="#4a4c50" stroke="#2a1016"/>`).join('')}
    <rect x="199" y="541" width="18" height="50" rx="2" fill="#141414"/>${text(229, 566, 'USB REG', { size: 8, fill: '#2a1016', rotate: true })}
    ${text(98, 596, 'OFF', { size: 8, fill: '#2a1016' })}${text(132, 596, 'POWER', { size: 8, fill: '#2a1016' })}${text(168, 596, 'ON', { size: 8, fill: '#2a1016' })}
    ${header(640, 467, 4)}${header(568, 485, 8)}${header(730, 467, 6, 2)}
    ${RGB.map(([, name, x]) => rgbAt(x, RGB_Y, name)).join('')}
    ${Array.from({ length: 4 }, (_, i) => `<rect x="${COL_X(i) - 19}" y="${BTN_Y - 17}" width="38" height="34" rx="2" fill="#d5d7da" stroke="#8a8e94"/>`).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch (lying,
 *  ON right), SW1 and SW0, LD3..LD0 over BTN3..BTN0, each named with its FPGA pin, then its RGB LEDs. */
export function pynqZ1Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0], POWER[1] - 11, { cls: ['pz1-power'], flat: true });
  for (let i = 0; i < 2; i++) {
    const k = 1 - i, x = SW_X(i);
    at('silk', x, SW_Y - 56, { text: `SW${k}(${pinsOf(board, 'sw')[k] ?? ''})` });
    at('sw', x, SW_Y - 34, { k, cls: 'emu-sw bs2-sw pz1-sw', w: 34, h: 54 });
    at('port', x, SW_Y + 24, { res: 'sw', k });
  }
  // LD3..LD0 over BTN3..BTN0, each named with its pin
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = COL_X(i);
    at('silk', x, LED_Y - 19, { text: `LD${k}(${pinsOf(board, 'led')[k] ?? ''})` });
    at('led', x, LED_Y - 5, { k, cls: 'emu-led b2-led', w: 16, h: 10 });
    at('port', x, LED_Y + 7, { res: 'led', k });
    at('btn', x, BTN_Y - 15, { k, cls: 'emu-btn nx2-btn', w: 30, h: 30, look: 'grey' });
    at('silk', x, BTN_Y + 17, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', x, BTN_Y + 28, { res: 'btn', k });
  }
  // the RGB LEDs LD5 and LD4 (red, green, blue: numbered after LD0..LD3) over SW1 and SW0
  const n = ledNumbers(board);
  for (const [res, name, x] of RGB) out.push(...rgbPlaces(n, res, name.toLowerCase(), x - 8, RGB_Y - 3, 8, 6, 'emu-led pz1-rgb'));
  return out;
}
