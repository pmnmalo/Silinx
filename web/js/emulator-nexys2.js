// Silinx - Board Emulator: the Digilent Nexys2 drawn as the real board (#2480; out of emulator.js, #405). Our own
// drawing, after the board's layout (Digilent's schematic), its photos and its reference manual: each part where it is, as it is turned, in proportion
// (826 x 744 with its connectors), with its silkscreen names (the parts' FPGA pins in brackets, as on the board).
// Its drawing (nexys2Art) and its parts' places (nexys2Places) are the circuit editor's Nexys2 too (#5366): its Pmods'
// pins where the circuit's part has them (core/circuit-boards.js BOARD_ART, PMOD_W).
import { mountingHoles, svgText as text, ic } from './emulator-pcb.js';
import { BOARD_ART, PMOD_W } from '/core/circuit-boards.js';

const { w: W, h: H, pitch: PITCH, pin1: [JA1_X, PIN_Y] } = BOARD_ART.nexys2;
const PMOD_X = (k) => JA1_X - 13.5 + k * PMOD_W * PITCH;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// a Pmod (2 x 6 right-angle header) on the top edge, its power jumper on its right, its name under that
const pmod12Top = (x, name) => `<rect x="${x}" y="0" width="104" height="42" rx="2" fill="#141414"/>`
  + Array.from({ length: 12 }, (_, i) => `<rect x="${x + 10 + (i % 6) * PITCH}" y="${PIN_Y - 3.5 + Math.floor(i / 6) * PITCH}" width="7" height="7" fill="#c9a94a"/>`).join('')
  + `<rect x="${x + 107}" y="10" width="15" height="46" rx="2" fill="#141414"/><rect x="${x + 109}" y="27" width="11" height="28" rx="2" fill="#2a6fd1"/>` + text(x + 112, 80, name, { size: 11 });
// a D-sub on the left edge, its shell out of the board: the black body, the metal shell, the screw locks
const dsubLeft = (y, hgt, screws, name, sub) => `<rect x="0" y="${y + 46}" width="45" height="${hgt - 92}" rx="4" fill="#b9bec6" stroke="#6b7079"/>`
  + `<rect x="43.5" y="${y}" width="86" height="${hgt}" rx="2" fill="#151515"/>`
  + screws.map((cy) => `<rect x="43.5" y="${cy - 9}" width="76" height="18" rx="2" fill="#c3c7cd" stroke="#6b7079"/><circle cx="100" cy="${cy}" r="3.5" fill="#6b7079"/>`).join('')
  + text(136, y + hgt / 2 - 4, name, { anchor: 'start' }) + sub.map((t, i) => text(136, y + hgt / 2 + 7 + i * 9, t, { size: 7, anchor: 'start', weight: 'normal' })).join('');

// where the parts are (their centres), measured on the board's layout in Digilent's schematic (rev. C.0, its last page) by
// the Pmods' 0.9 inch (#10498)
const PCB = [43.5, 738];                                 // the PCB's left edge and its width: the D-subs and J1 stand out of it
const POWER = [168, 40];
const SW_X = (i) => 152.5 + i * 43.3, SW_Y = 695;        // SW7 (left) .. SW0, upright, ON (HIGH) up, on the bottom edge
const LED_Y = 625;                                       // LD7 .. LD0, each over its switch
const BTN_X = (i) => 517.5 + i * 52.6, BTN_Y = 704;      // BTN3 (left) .. BTN0, on the bottom edge
const DIG_X = (i) => 519.5 + i * 52.6, DIG_Y = 623;      // AN3 (left) .. AN0, over the buttons

/** Its drawing (an SVG's body, 826 x 744): the PCB, its connectors, chips and silkscreen. Its RAM (IC13) is on the back. */
export function nexys2Art(board) {
  const pin = (res, k = 0) => pinsOf(board, res)[k] ?? '';
  const small = { size: 7, weight: 'normal' }, tiny = { size: 6, weight: 'normal' };
  return `
    <defs><linearGradient id="nx2pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26493a"/><stop offset="1" stop-color="#1d3b2e"/></linearGradient></defs>
    <rect x="${PCB[0]}" y="4" width="${PCB[1]}" height="${H - 8}" rx="8" fill="url(#nx2pcb) #26493a" stroke="#0f2219" stroke-width="3"/>
    ${mountingHoles([[64, 24.5], [761, 24.5], [64, 719.5], [761, 719.5]], 5, 9)}
    <rect x="91" y="0" width="54" height="90" rx="3" fill="#1a1a1a" stroke="#000"/><circle cx="118" cy="18" r="10" fill="#333"/><circle cx="118" cy="18" r="3" fill="#888"/>
    ${text(118, 84, '5V', { size: 8 })}${text(POWER[0], 87, 'POWER', { size: 7 })}${text(POWER[0], 95, 'SWITCH', { size: 7 })}
    ${text(66, 51, 'BAT', small)}<rect x="58" y="57" width="16" height="31" fill="#141414"/>
    <rect x="260" y="99" width="31" height="47" fill="#141414"/><rect x="262" y="101" width="27" height="13" rx="2" fill="#2a6fd1"/>${text(295, 110, 'WALL', { ...tiny, anchor: 'start' })}${text(295, 125, 'BAT', { ...tiny, anchor: 'start' })}${text(295, 140, 'USB', { ...tiny, anchor: 'start' })}
    ${text(277, 155, 'POWER SELECT', tiny)}
    ${pmod12Top(PMOD_X(0), 'JA')}${pmod12Top(PMOD_X(1), 'JB')}${pmod12Top(PMOD_X(2), 'JC')}${pmod12Top(PMOD_X(3), 'JD')}
    <rect x="735" y="73" width="36" height="36" rx="2" fill="#c9ccd1" stroke="#7b8088"/><circle cx="753" cy="91" r="9" fill="#1a1a1a"/>${text(753, 122, 'RESET', { size: 7 })}
    <rect x="614" y="99" width="92" height="16" fill="#141414"/><rect x="616" y="98" width="32" height="18" rx="2" fill="#2a6fd1"/>${text(609, 105, 'JTAG', { ...tiny, anchor: 'end' })}${text(609, 113, 'CABLE', { ...tiny, anchor: 'end' })}
    <rect x="615" y="142" width="46" height="16" fill="#141414"/>${text(609, 153, 'MODE', { ...tiny, anchor: 'end' })}${text(638, 167, 'JTAG ROM', tiny)}
    ${dsubLeft(96.5, 188.5, [115, 267.5], 'VGA', [])}${dsubLeft(289.5, 203.5, [314.5, 467], 'RS-232', [`RX (${pin('rs232_rx')})`, `TX (${pin('rs232_tx')})`])}
    <rect x="41.5" y="511.5" width="60" height="65" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="41.5" y="530" width="30" height="28" rx="2" fill="#55595f"/>${text(106, 541, 'USB', { anchor: 'start' })}
    <rect x="87.5" y="583.5" width="31" height="15.5" rx="2" fill="#2a6fd1"/>
    <rect x="41.5" y="602.5" width="75" height="77" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="41.5" y="616" width="44" height="50" fill="#9da2a9"/><rect x="92" y="609" width="16" height="64" fill="#d9dce1"/>
    ${text(80, 692, 'PS2')}${text(122, 587, `PS2C (${pin('ps2_clk')})`, { ...tiny, anchor: 'start' })}${text(122, 594, `PS2D (${pin('ps2_data')})`, { ...tiny, anchor: 'start' })}
    <rect x="95.5" y="696" width="15" height="39" rx="2" fill="#141414"/><rect x="97" y="712" width="12" height="22" rx="2" fill="#2a6fd1"/>
    <rect x="725" y="154.5" width="101" height="448" rx="3" fill="#141414"/><rect x="735" y="184" width="48" height="388" fill="#0b0b0b"/>
    ${Array.from({ length: 50 }, (_, i) => `<rect x="738" y="${187 + i * PITCH / 2}" width="42" height="3" fill="#b9bec6"/>`).join('')}
    ${text(719, 346, 'J1', { size: 9, anchor: 'end' })}${text(719, 358, 'FX2', { size: 9, anchor: 'end' })}
    <rect x="744" y="618" width="31" height="16" fill="#141414"/>${text(739, 629, 'JP4', { ...small, anchor: 'end' })}
    <rect x="744" y="661" width="31" height="16" rx="2" fill="#2a6fd1"/>${text(739, 672, 'JP8', { ...small, anchor: 'end' })}
    ${ic(360, 128.5, 104.5, 87, ['FLASH', 'TE28F128J3'], 8)}${ic(171.5, 515, 53, 53, ['USB2', 'CTRL'], 7)}${ic(625.5, 176.5, 27.5, 41, ['XCF', '04S'], 7)}
    <rect x="354.5" y="315" width="116" height="115" rx="3" fill="#121212" stroke="#333"/>${text(412.5, 364, 'SPARTAN-3E', { size: 10, fill: '#ddd' })}${text(412.5, 380, (board.device?.part || 'XC3S500E').toUpperCase(), { ...small, size: 8, fill: '#bbb' })}
    <rect x="193" y="342" width="61.5" height="61.5" rx="2" fill="#1a1a1a"/>${Array.from({ length: 8 }, (_, i) => `<circle cx="${200.8 + (i % 4) * PITCH}" cy="${i < 4 ? 349.5 : 396}" r="3" fill="#c9a94a"/>`).join('')}${text(224, 413, `(${pin('clk1')}) IC12`, small)}
    <rect x="573" y="350" width="44" height="45" rx="2" fill="#d8dbe0" stroke="#7b8088"/>${text(595, 344, '50MHz', small)}${text(595, 405, `IC11 (${pin('clk')})`, small)}
    <rect x="132.5" y="455" width="72" height="28" rx="14" fill="#d8dbe0" stroke="#7b8088"/>${text(168, 450, 'X1', small)}
    <rect x="339.5" y="485" width="155" height="25" rx="4" fill="none" stroke="#fff" stroke-width="2"/>${text(417, 505, 'NEXYS 2', { size: 21, weight: '900', family: 'Arial Black, Arial' })}
    ${text(483, 680, 'HIGH', { size: 7, rotate: true })}${text(483, 718, 'LOW', { size: 7, rotate: true })}
    <rect x="497.5" y="${DIG_Y - 33}" width="202" height="66" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>${text(699, DIG_Y - 39, 'DISP1', { ...small, anchor: 'end' })}`;
}

/** Its parts' places, in the order the layout puts them (as emulator-basys2.js basys2Places). */
export function nexys2Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the power switch, upright on the top edge beside the 5 V jack (ON up), the POWER LED beside it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'nx2-power'] });
  // LD7..LD0 over SW7..SW0 (left part of the bottom edge), their FPGA pins in brackets
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = SW_X(i);
    at('silk', x, LED_Y - 22, { text: `LD${k}` });
    at('led', x, LED_Y - 8, { k, cls: 'emu-led b2-led', w: 16, h: 10 });
    at('silk', x, LED_Y + 3, { text: `(${pinsOf(board, 'led')[k] ?? ''})` });
    at('port', x, LED_Y + 14, { res: 'led', k });
    at('sw', x, SW_Y - 28, { k, cls: 'emu-sw nx2-sw', w: 30, h: 54 });
    at('silk', x, SW_Y + 30, { text: `SW${k} (${pinsOf(board, 'sw')[k] ?? ''})` });
    at('port', x, SW_Y + 41, { res: 'sw', k });
  }
  // the 4-digit display (AN3..AN0) and, under it, BTN3..BTN0
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    at('digit', x, DIG_Y - 27, { k });
    at('port', x, DIG_Y + 37, { res: 'an', k });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = BTN_X(i);
    at('silk', x, BTN_Y - 25, { text: `BTN${k}` });
    at('btn', x, BTN_Y - 18, { k, cls: 'emu-btn nx2-btn', w: 34, h: 34, look: 'grey' });
    at('silk', x, BTN_Y + 20, { text: `(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', x, BTN_Y + 31, { res: 'btn', k });
  }
  return out;
}

