// Silinx - Board Emulator: the Xilinx Spartan-3A / 3AN Starter Kit drawn as the real board (#3745). Our own drawing,
// after the board's photos in its user guide (UG334, figures 1-1, 1-2, 2-1, 2-5, 2-12, 2-14, 3-1, 4-1, 9-1, 10-1, 15-1): each part where it is, as
// it is turned, in proportion (the board 820 x 890), with its silkscreen names.
import { holes4, svgText as text, ic, gridXY, pmodPads } from './emulator-pcb.js';
import { BOARD_ART, S3A_HEADERS } from '/core/circuit-boards.js';

// (its size and its headers' pins where the circuit's S3A Starter has them, #6610: core/circuit-boards.js)
const A = BOARD_ART['s3a-starter'], { w: W, h: H } = A;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// a D-sub on the top edge, seen from above: the metal shell's front plate, the body (black, or the DTE's blue), the
// screw locks, its name and designator under it
const dsub = (x, w, name, desig, body = '#151515') => `<rect x="${x}" y="0" width="${w}" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/>`
  + `<path d="M${x + 22},3 L${x + w - 22},3 L${x + w - 28},13 L${x + 28},13 Z" fill="#8d939b"/>`
  + `<rect x="${x + 14}" y="16" width="${w - 28}" height="46" rx="2" fill="${body}"/>`
  + [x + 8, x + w - 8].map((cx) => `<rect x="${cx - 7}" y="14" width="14" height="38" rx="2" fill="#c3c7cd" stroke="#6b7079"/><circle cx="${cx}" cy="44" r="3.5" fill="#6b7079"/>`).join('')
  + text(x + w / 2, 78, name) + (desig ? text(x + w / 2, 89, desig, { size: 7, weight: 'normal' }) : '');
// a 2 x 17 stake-pin header (the differential headers J2, J15: UG334's tables 15-2, 15-3), its name on its left
const header34 = (x, y, name) => `<rect x="${x}" y="${y}" width="220" height="22" rx="1" fill="#141414"/>`
  + Array.from({ length: 34 }, (_, i) => `<rect x="${x + 4 + (i >> 1) * 12.9}" y="${y + (i % 2 ? 13 : 4)}" width="5" height="5" fill="#c9a94a"/>`).join('')
  + text(x - 8, y + 15, name, { anchor: 'end' });
// a 6-pin accessory header, right-angle, its body on the right edge, its name on its left
// (its pins where the circuit's part has them, #6610: core/circuit-boards.js S3A_HEADERS, pins 1–6 top to bottom)
const header6 = (id, name) => {
  const y = gridXY(A, 0, S3A_HEADERS[id].dy)[1] - 8;
  return `<rect x="${W - 26}" y="${y}" width="22" height="68" rx="2" fill="#141414"/>` + pmodPads(A, S3A_HEADERS[id], 1)
    + text(W - 46, y + 38, name, { size: 8, anchor: 'end' });
};
// the unfitted header J19's pads, left of J20, on the circuit's grid
const header = (id) => Array.from({ length: 6 }, (_, i) => gridXY(A, S3A_HEADERS[id].dx, S3A_HEADERS[id].dy + i)).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#d8c67e"/>`).join('');

// a converter's 6-pin stake header (J21 the DAC's, J22 the ADC's), upright, under the Ethernet connector
const stake6 = (x, y, name) => `<rect x="${x}" y="${y}" width="12" height="76" rx="1" fill="#141414"/>`
  + Array.from({ length: 6 }, (_, i) => `<rect x="${x + 3.5}" y="${y + 3.5 + i * 12.9}" width="5" height="5" fill="#c9a94a"/>`).join('') + text(x + 6, y + 86, name, { size: 7 });
// the mode header J26: a row of two pins for each of M0, M1 and M2, its jumpers on M1 and M2 (as delivered, figure 1-2)
const modeHeader = (x, y) => ['M0', 'M1', 'M2'].map((m, i) => text(x - 4, y + 7 + i * 12, m, { size: 6, anchor: 'end', weight: 'normal' })
  + (i ? `<rect x="${x}" y="${y + i * 12}" width="26" height="10" rx="1" fill="#2a6fd1"/>`
    : [4, 17].map((dx) => `<rect x="${x + dx}" y="${y + 2.5}" width="5" height="5" fill="#c9a94a"/>`).join(''))).join('') + text(x + 13, y + 45, 'J26', { size: 7 });
// the three status LEDs under PROG_B, each under its name: INIT red and AWAKE yellow (unlit), DONE green (lit: configured)
const statusLeds = () => [['INIT', 637, '#7a2a22'], ['DONE', 656, '#9bd36a'], ['AWAKE', 677, '#8a7a2a']]
  .map(([t, x, fill]) => `<rect x="${x - 3}" y="253" width="6" height="10" fill="${fill}"/>` + text(x, 249, t, { size: 5, weight: 'normal' })).join('');

// where the parts are (their centres)
const POWER = [44, 114];
const KNOB = [664, 777], N = [664, 705], S = [664, 845], WEST = [606, 777], EAST = [722, 777];
const LED_X = (i) => 448 + i * 16, LED_Y = 772;            // LED7 (left) .. LED0, over the switches
const SW_X = (i) => 455 + i * 37, SW_Y = 795;               // SW3 (left) .. SW0, upright, ON (HIGH, '1') up
const LCD = { x: 60, y: 690, w: 372, h: 176, cellW: 16.6, cellH: 28, cw: 13.5, ch: 26 };

/** Its drawing (the circuit editor's Spartan-3A Starter Kit too, #6610: web/js/circuit-draw-board.js). */
export function s3aArt(board) {
  const lcdX0 = LCD.x + LCD.w / 2 - (15 * LCD.cellW + LCD.cw) / 2, lcdY0 = LCD.y + LCD.h / 2 - 30;
  const lcdChars = Array.from({ length: 32 }, (_, i) => `<rect x="${lcdX0 + (i % 16) * LCD.cellW}" y="${lcdY0 + Math.floor(i / 16) * LCD.cellH}" width="${LCD.cw}" height="${LCD.ch}" fill="#9fbf3a" opacity=".5"/>`).join('');
  const tact = ([x, y]) => `<rect x="${x - 15}" y="${y - 15}" width="30" height="30" rx="2" fill="#c9ccd1" stroke="#7b8088"/>`;
  return `
    <defs><linearGradient id="s3apcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b6136"/><stop offset="1" stop-color="#1f4c2a"/></linearGradient></defs>
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="8" fill="url(#s3apcb) #2b6136" stroke="#102a16" stroke-width="3"/>
    ${holes4(W, H)}
    <rect x="70" y="0" width="46" height="58" rx="3" fill="#1a1a1a" stroke="#000"/><circle cx="93" cy="16" r="9" fill="#333"/><circle cx="93" cy="16" r="3" fill="#888"/>
    ${text(93, 70, '5V DC', { size: 8 })}${text(POWER[0], 88, 'ON', { size: 7, weight: 'normal' })}${text(POWER[0], 158, 'POWER', { size: 8 })}
    ${dsub(140, 140, 'VGA', '')}
    <rect x="304" y="0" width="54" height="58" rx="3" fill="#1a1a1a" stroke="#000"/><circle cx="331" cy="24" r="15" fill="#2b2b2b"/><circle cx="331" cy="24" r="4" fill="#777"/>
    ${text(331, 74, 'PS/2')}${text(331, 85, 'J28', { size: 7, weight: 'normal' })}
    ${dsub(374, 150, 'RS-232 DCE', 'J36')}${dsub(538, 150, 'RS-232 DTE', 'J27', '#2f6f9e')}
    <rect x="712" y="0" width="40" height="68" rx="3" fill="#141414" stroke="#000"/><circle cx="732" cy="14" r="8" fill="#2b2b2b"/><circle cx="732" cy="14" r="3" fill="#777"/>
    ${text(732, 82, 'AUDIO', { size: 8 })}
    <rect x="764" y="150" width="16" height="36" rx="2" fill="#141414"/><rect x="767" y="153" width="10" height="14" fill="#5a5a5a"/>
    ${text(772, 200, 'SUSPEND', { size: 7 })}${text(788, 160, 'RUN', { size: 6, anchor: 'start', weight: 'normal' })}
    <rect x="0" y="294" width="92" height="74" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="308" width="50" height="46" fill="#55595f"/><rect x="58" y="302" width="10" height="8" fill="#e6c34a"/><rect x="58" y="352" width="10" height="8" fill="#5fbf4a"/>
    ${text(46, 384, 'ETHERNET', { size: 8 })}${text(46, 395, 'J32', { size: 7, weight: 'normal' })}
    <rect x="0" y="540" width="70" height="58" rx="3" fill="#c9a94a" stroke="#8a6d1d"/><rect x="0" y="552" width="40" height="34" rx="2" fill="#55595f"/>
    ${text(78, 573, 'USB', { anchor: 'start' })}
    <rect x="${W - 58}" y="255" width="54" height="350" rx="3" fill="#141414"/><rect x="${W - 46}" y="263" width="30" height="334" fill="#0b0b0b"/>
    ${Array.from({ length: 48 }, (_, i) => `<rect x="${i % 2 ? W - 29 : W - 44}" y="${266 + i * 6.8}" width="11" height="3" fill="#c9a94a"/>`).join('')}
    ${text(W - 66, 500, 'FX2', { rotate: true, size: 10 })}${text(W - 78, 500, 'J17', { rotate: true, size: 8, weight: 'normal' })}
    <rect x="722" y="266" width="12" height="178" fill="#c9a94a" opacity=".55"/>${text(716, 355, 'J34', { rotate: true, size: 7, weight: 'normal' })}
    ${header('j19_io')}${text(772, 646, 'J19', { size: 7 })}
    ${header6('j20_io', 'J20')}${header6('j18_io', 'J18')}
    ${header34(371, 194, 'J2')}${header34(366, 665, 'J15')}${stake6(9, 404, 'J22')}${stake6(34, 404, 'J21')}
    ${ic(425, 400, 100, 100, [], 9)}${text(475, 446, 'SPARTAN-3A', { size: 10, fill: '#ddd' })}${text(475, 462, (board.device?.part || 'XC3S700A').toUpperCase(), { size: 8, weight: 'normal', fill: '#bbb' })}
    ${ic(215, 430, 56, 74, ['DDR2', 'SDRAM'], 8)}${ic(237, 150, 42, 28, ['XCF04S'], 7)}${ic(339, 106, 28, 44, ['SPI'], 7)}${ic(397, 114, 50, 46, ['SPI', 'FLASH'], 7)}
    ${ic(692, 562, 38, 38, ['NOR', 'FLASH'], 7)}${ic(110, 300, 50, 50, ['ETH', 'PHY'], 7)}${ic(100, 600, 66, 62, ['JTAG'], 8)}${ic(200, 600, 52, 52, ['CPLD'], 7)}
    ${ic(82, 469, 32, 22, ['DAC'], 7)}${ic(104, 410, 26, 20, ['ADC'], 7)}${ic(138, 456, 32, 30, ['AMP'], 7)}
    ${text(262, 254, 'Platform Flash', { size: 8, weight: 'normal' })}
    <rect x="485" y="308" width="24" height="18" rx="2" fill="#d8dbe0" stroke="#7b8088"/>${text(497, 340, '50 MHz', { size: 7 })}
    <rect x="446" y="582" width="36" height="44" rx="4" fill="#c3c7cd" stroke="#6b7079"/>${text(464, 608, '133', { size: 8, fill: '#333' })}${text(490, 608, 'AUX CLK', { size: 7, anchor: 'start' })}
    ${modeHeader(309, 587)}
    <circle cx="507" cy="722" r="11" fill="#d9b54a" stroke="#8a6d1d" stroke-width="2"/><circle cx="507" cy="722" r="4" fill="#8a6d1d"/>${text(524, 726, 'SMA', { size: 8, anchor: 'start' })}
    <rect x="651" y="201" width="26" height="26" rx="2" fill="#c9ccd1" stroke="#7b8088"/><circle cx="664" cy="214" r="7" fill="#444"/>${text(664, 238, 'PROG_B', { size: 7 })}${statusLeds()}
    ${text(636, 468, 'SPARTAN-3', { size: 18, weight: '900', family: 'Arial Black, Arial' })}
    ${[N, S, WEST, EAST].map(tact).join('')}
    <rect x="${KNOB[0] - 30}" y="${KNOB[1] - 30}" width="60" height="60" rx="3" fill="#b6bac0" stroke="#6b7079"/>
    <rect x="${LCD.x}" y="${LCD.y}" width="${LCD.w}" height="${LCD.h}" rx="3" fill="#3f8a2f" stroke="#245a1a" stroke-width="2"/>
    ${[[LCD.x + 12, LCD.y + 12], [LCD.x + LCD.w - 12, LCD.y + 12], [LCD.x + 12, LCD.y + LCD.h - 12], [LCD.x + LCD.w - 12, LCD.y + LCD.h - 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#d8c67e"/><circle cx="${x}" cy="${y}" r="3" fill="#1b1b1b"/>`).join('')}
    ${Array.from({ length: 16 }, (_, i) => `<rect x="${LCD.x + 60 + i * 9}" y="${LCD.y + 6}" width="5" height="9" fill="#c9a94a"/>`).join('')}
    <rect x="${LCD.x + 22}" y="${LCD.y + 26}" width="${LCD.w - 44}" height="${LCD.h - 52}" rx="3" fill="#111"/>
    <rect x="${LCD.x + 34}" y="${LCD.y + 38}" width="${LCD.w - 68}" height="${LCD.h - 76}" rx="2" fill="#b7d24c"/>${lcdChars}
    ${Array.from({ length: 8 }, (_, i) => text(LED_X(i) + 3, LED_Y - 10, `LED${7 - i}`, { size: 7, anchor: 'start', rotate: true })).join('')}
    ${text(SW_X(3) + 24, SW_Y + 4, 'LOGIC 1', { size: 7, anchor: 'start', weight: 'normal' })}${text(SW_X(3) + 24, SW_Y + 46, 'LOGIC 0', { size: 7, anchor: 'start', weight: 'normal' })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, the four buttons around
 *  the knob, LED7..LED0, SW3..SW0, each named with its FPGA pin (its LCD and its knob the layout's). */
export function s3aPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the power switch, upright under the 5 V jack (ON up), its LED beside it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 's3a-power'] });
  // the direction buttons around the knob, each named with its pin
  const dirs = [['btn_north', 'NORTH', ...N, 1], ['btn_south', 'SOUTH', ...S, 1], ['btn_west', 'WEST', ...WEST, 0], ['btn_east', 'EAST', ...EAST, 0]];
  for (const [res, lbl, x, y, side] of dirs) {
    if (!board.resources.some((r) => r.name === res)) continue;
    at('btn', x, y - 11, { k: 0, res, cls: 'emu-btn s3e-btn', w: 22, h: 22, look: 'grey' });
    // NORTH and SOUTH: the name beside the button (the knob is under and over them); WEST and EAST: under it
    const [lx, ly] = side ? [x + 50, y - 12] : [x, y + 17];
    at('silk', lx, ly, { text: `${lbl}(${pinsOf(board, res)[0] ?? ''})` });
    at('port', lx, ly + 12, { res, k: 0 });
  }
  // LED7..LED0 (tiny upright SMD LEDs) over the switches SW3..SW0
  for (let i = 0; i < 8; i++) at('led', LED_X(i), LED_Y - 5, { k: 7 - i, cls: 'emu-led s3e-led', w: 7, h: 10 });
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = SW_X(i);
    at('sw', x, SW_Y, { k, res: 'sw', cls: 'emu-sw s3e-sw', w: 24, h: 48 });
    at('silk', x, SW_Y + 52, { text: `SW${k}(${pinsOf(board, 'sw')[k] ?? ''})` });
    at('port', x, SW_Y + 63, { res: 'sw', k });
  }
  // (its character LCD's 16 x 2 cells: the bench's drawing writes its text there, #8372)
  at('lcd', LCD.x + LCD.w / 2, LCD.y + LCD.h / 2 - 30, { cellW: LCD.cellW, cellH: LCD.cellH, cw: LCD.cw, ch: LCD.ch });
  // (its rotary encoder's knob, in its body's middle: turned on the bench as a circuit's encoder is, #8496)
  if (board.resources.some((r) => r.name === 'rot_a')) at('knob', KNOB[0], KNOB[1] - 16, { r: 16 });
  return out;
}
