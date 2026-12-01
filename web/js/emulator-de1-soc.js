// Silinx - Board Emulator: the Terasic DE1-SoC drawn as the real board (#6758). Our own drawing, after the board's top
// view (its user manual's Figure 2-1) and its pin tables: each part where it is, as it is turned, in proportion (166 x
// 130 mm, 915 x 717 at 0.1 inch a 14), with its silkscreen names. Its six 7-segment displays HEX5..HEX0 (each a port of
// its own, no multiplexing) are drawn, not emulated; its hard processor system's parts (its Ethernet, USB, micro SD,
// HPS_KEY and HPS_LED, its reset buttons) drawn, not wired.
import { boardFrame, svgText as text, ic, putPlaces, gridXY } from './emulator-pcb.js';
import { BOARD_ART } from '/core/circuit-boards.js';

// (its size and its GPIO headers' pins where the circuit's DE1-SoC has them, #6758: core/circuit-boards.js)
const A = BOARD_ART['de1-soc'], { w: W, h: H } = A;
// its colours (the board's own)
const METAL = '#c3c7cd', RIM = '#6b7079', BLACK = '#161616', GOLD = '#c9a94a';
const silk = (x, y, t, more = {}) => text(x, y, t, { size: 7, ...more });
const holes = [[16, 18], [879, 18], [16, 698], [882, 701], [711, 595]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#c7a24a"/><circle cx="${x}" cy="${y}" r="6" fill="#20232a"/>`).join('');
// a pin header's pins (gold), cols x rows 0.1 inch apart from its first pin's (x, y)
const pins = (x, y, cols, rows) => Array.from({ length: cols * rows }, (_, i) => `<rect x="${x + (i % cols) * 14 - 3}" y="${y + Math.floor(i / cols) * 14 - 3}" width="6" height="6" fill="${GOLD}"/>`).join('');
// a shrouded 2 x 20 GPIO header upright, its pins on the circuit's grid (its column dx, dx + 1 from pin 1), pin 1 marked
const gpio = (dx, name) => {
  const [x, y] = gridXY(A, dx, 0);
  return `<rect x="${x - 19}" y="${y - 24}" width="52" height="314" rx="2" fill="${BLACK}" stroke="#333"/><rect x="${x - 10}" y="${y - 14}" width="34" height="294" fill="#262626"/>`
    + `<rect x="${x - 21}" y="${y + 125}" width="4" height="16" fill="#262626"/>${pins(x, y, 2, 20)}<path d="M${x - 9},${y - 6} l5,6 l-5,6 z" fill="#e8edf7"/>${silk(x + 7, y - 30, name)}`;
};
// a 3.5 mm audio jack seen from above, its colour
const jack = (x, w, fill, name) => `<rect x="${x}" y="0" width="${w}" height="85" rx="3" fill="${fill}" stroke="#5a5a5a"/><circle cx="${x + w / 2}" cy="14" r="9" fill="#2a2a2a"/>${silk(x + w / 2, 96, name, { size: 6 })}`;
// a slide switch's housing (the emulator's lever in it)
const housing = (x) => `<rect x="${x - 16}" y="634" width="32" height="74" rx="2" fill="#a5a8ab" stroke="#55585b"/><rect x="${x - 13}" y="638" width="26" height="66" fill="#1c1c1c"/>`;
// a push button's square base (its four legs), the emulator's black cap over it
const tactBase = (x, y, s = 33) => `<rect x="${x - s}" y="${y - s}" width="${2 * s}" height="${2 * s}" rx="3" fill="#2a2c2e" stroke="#0f1011"/>`
  + [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => `<circle cx="${x + i * (s - 6)}" cy="${y + j * (s - 6)}" r="3" fill="#c0a060"/>`).join('');
// a 7-segment digit, dark (the emulator's digit's segments: drawn, not emulated), its top middle at (x, y), 36 x 54
const DIGIT = '<path d="M8,4 L32,4 L28,9 L12,9 Z M33,6 L33,30 L28,26 L28,10 Z M33,34 L33,58 L28,54 L28,38 Z M8,60 L32,60 L28,55 L12,55 Z M7,34 L7,58 L12,54 L12,38 Z M7,6 L7,30 L12,26 L12,10 Z M9,32 L13,28 L27,28 L31,32 L27,36 L13,36 Z"/><circle cx="39" cy="58" r="3.2"/>';
const digit = (x, y) => `<g transform="translate(${x - 18} ${y}) scale(0.818 0.844)" fill="#ff2a1a" opacity="0.14">${DIGIT}</g>`;
const smd = (x, y, w, h) => `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" fill="#e9ecef" stroke="#8a8e94"/>`;

// where the parts are (their centres)
const POWER = [26, 386];                                  // the red ON/OFF push button, by the power jack
const DIG_X = [84, 129, 179, 224, 271, 316], DIG_Y = 560; // HEX5 (left) .. HEX0, in three pairs
const COL_X = (i) => 74 + i * 38.8;                       // LEDR9 / SW9 (left) .. LEDR0 / SW0, each LED over its switch
const LED_Y = 602, SW_Y = 663;
const KEY_X = (i) => 489 + i * 72, KEY_Y = 673;           // KEY3 (left) .. KEY0
const HPS_X = [760, 791, 823];                            // WARM_RST, HPS_RST, HPS_KEY: the processor system's

/** Terasic DE1-SoC: dark blue PCB, white silkscreen. The top edge: the JTAG header, MIC IN, LINE IN, LINE OUT, VIDEO IN,
 *  the VGA connector, the Ethernet socket, two USB host ports and the UART-to-USB mini-USB, the micro SD slot under them;
 *  the left edge: PS2, the USB-Blaster II socket, the power jack, the red ON/OFF button, the ADC header; the FPGA in the
 *  middle, its DDR3 right of it, the SDRAM under it; the 2 x 20 GPIO headers JP1 and JP2 upright on the right, the LTC
 *  header under them; HEX5..HEX0 over LEDR9..LEDR0 over the slide switches SW9..SW0 along the bottom edge, KEY3..KEY0 right
 *  of them, the processor system's buttons in the corner. */
export function de1SocLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: de1SocArt(board), board, title, clockNote });
  putPlaces(de1SocPlaces(board), { h, put, silk: 'emu-silk de1-silk', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing (the circuit editor's DE1-SoC too, #6758: web/js/circuit-draw-board.js), its GPIO headers' pins where the
 *  circuit's part has them. */
export function de1SocArt(board) {
  return `
    <defs><linearGradient id="de1pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3f7a"/><stop offset="1" stop-color="#17346a"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="4" fill="url(#de1pcb) #1d3f7a" stroke="#0f2448" stroke-width="3"/>
    ${holes}
    <rect x="2" y="40" width="28" height="72" fill="${BLACK}"/>${pins(9, 48, 2, 5)}${silk(16, 124, 'JTAG', { size: 6 })}
    ${jack(30, 56, '#e8a6c8', 'MIC IN')}${jack(89, 56, '#4fc6e0', 'LINE IN')}${jack(149, 56, '#cfe58a', 'LINE OUT')}
    <rect x="222" y="0" width="56" height="71" rx="2" fill="${METAL}" stroke="${RIM}"/><circle cx="250" cy="20" r="14" fill="#9aa0a7"/><circle cx="250" cy="20" r="4" fill="#444"/>${silk(250, 84, 'VIDEO IN', { size: 6 })}
    <rect x="313" y="0" width="175" height="30" rx="2" fill="${METAL}" stroke="${RIM}"/><path d="M335,24 h131 l-10,61 h-111 z" fill="${BLACK}"/>${silk(400, 100, 'VGA')}
    <rect x="505" y="0" width="91" height="117" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="520" y="14" width="61" height="58" fill="#8d939b"/>${silk(550, 130, 'ETHERNET', { size: 6 })}
    ${[624, 722].map((x) => `<rect x="${x}" y="0" width="69" height="71" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="${x + 10}" y="12" width="49" height="16" fill="#2a2a2a"/>`).join('')}${silk(708, 84, 'USB HOST', { size: 6 })}
    <rect x="809" y="0" width="49" height="32" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="820" y="6" width="27" height="10" fill="#55595f"/>${silk(833, 44, 'USB TO UART', { size: 6 })}
    <rect x="802" y="92" width="87" height="85" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="812" y="100" width="67" height="52" fill="#aeb3ba"/>${silk(845, 188, 'MICRO SD CARD', { size: 6 })}
    <rect x="0" y="117" width="58" height="81" rx="2" fill="#9ea3aa" stroke="${RIM}"/><circle cx="26" cy="157" r="19" fill="#6c4fa0"/>${silk(66, 160, 'PS2', { size: 6, anchor: 'start' })}
    <rect x="0" y="212" width="55" height="71" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="0" y="226" width="40" height="43" fill="#55595f"/>${silk(62, 251, 'BLASTER', { size: 6, anchor: 'start' })}
    <rect x="0" y="294" width="65" height="53" rx="3" fill="${BLACK}"/><circle cx="22" cy="320" r="12" fill="#333"/>${silk(72, 324, '12V', { size: 6, anchor: 'start' })}
    <rect x="6" y="366" width="40" height="40" rx="2" fill="#d8dadc" stroke="#8a8e94"/>${silk(26, 420, 'POWER ON/OFF', { size: 6, anchor: 'start' })}
    <rect x="0" y="430" width="48" height="104" rx="2" fill="${BLACK}" stroke="#333"/>${pins(17, 454, 2, 5)}${silk(24, 546, 'ADC CON', { size: 6 })}
    ${ic(233, 128, 27, 24, [], 6)}${ic(351, 120, 39, 43, [], 6)}${ic(446, 135, 42, 42, [], 6)}${ic(669, 103, 39, 28, [], 6)}${ic(749, 120, 25, 25, [], 6)}${ic(666, 177, 24, 21, [], 6)}
    ${ic(194, 230, 66, 53, [], 6)}${ic(236, 407, 49, 29, ['EPCQ'], 6)}
    ${ic(372, 234, 175, 173, ['CYCLONE V SoC', (board.device?.part || '5CSEMA5').toUpperCase() + 'F31C6'], 12)}
    ${ic(596, 230, 80, 50, ['DDR3'], 7)}${ic(596, 312, 80, 53, ['DDR3'], 7)}
    ${ic(376, 453, 125, 61, ['SDRAM'], 8)}
    ${text(554, 503, 'DE1-SoC', { size: 18, fill: '#e8edf7', family: 'Arial Black, Arial' })}
    ${gpio(0, 'JP1')}${gpio(8, 'JP2')}
    <rect x="866" y="531" width="44" height="124" rx="2" fill="${BLACK}" stroke="#333"/>${pins(881, 545, 2, 7)}${silk(888, 668, 'LTC', { size: 6 })}
    ${[[61, 152], [156, 247], [247, 341]].map(([a, b]) => `<rect x="${a}" y="521" width="${b - a}" height="78" rx="2" fill="#c9cdd1" stroke="#8a8e94"/><rect x="${a + 4}" y="525" width="${b - a - 8}" height="70" fill="#3b3e42"/>`).join('')}
    ${DIG_X.map((x, i) => silk(x, 515, `HEX${5 - i}`, { size: 6 }) + digit(x, DIG_Y - 27)).join('')}
    ${Array.from({ length: 10 }, (_, i) => smd(COL_X(i), LED_Y - 1, 9, 12) + silk(COL_X(i), 620, `LEDR${9 - i}`, { size: 5 }) + housing(COL_X(i)) + silk(COL_X(i), 715, `SW${9 - i}`, { size: 5 })).join('')}
    <rect x="452" y="634" width="290" height="76" rx="2" fill="none" stroke="#e8edf7" stroke-width="1"/>
    ${Array.from({ length: 4 }, (_, i) => tactBase(KEY_X(i), KEY_Y) + silk(KEY_X(i), 715, `KEY${3 - i}`, { size: 5 })).join('')}
    ${HPS_X.map((x) => tactBase(x, 648, 10) + `<circle cx="${x}" cy="648" r="5" fill="#2a2a2a"/>`).join('')}
    ${['WARM_RST', 'HPS_RST', 'HPS_KEY'].map((t, i) => silk(HPS_X[i], 668, t, { size: 4 })).join('')}
    ${smd(823, 607, 6, 9)}${silk(823, 603, 'HPS_LED', { size: 4 })}
    <rect x="836" y="690" width="16" height="12" rx="2" fill="${BLACK}"/>${silk(844, 685, 'IR', { size: 5 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power button,
 *  LEDR9..LEDR0 over SW9..SW0, KEY3..KEY0, each with its port (its digits the drawing's). */
export function de1SocPlaces() {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the red ON/OFF push button (pressed in: on)
  at('power', POWER[0], POWER[1] - 13, { cls: ['de1-power'], round: true });
  // LEDR9..LEDR0 (red) over SW9..SW0 (ON up), their ports under the LEDs' names and in the switches' feet
  for (let i = 0; i < 10; i++) {
    const k = 9 - i, x = COL_X(i);
    at('led', x, LED_Y, { k, cls: 'emu-led de1-led', w: 7, h: 10, colour: 'red' });
    at('port', x, LED_Y + 20, { res: 'led', k });
    at('sw', x, SW_Y - 23, { k, cls: 'emu-sw bs2-sw de1-sw', w: 22, h: 46 });
    at('port', x, SW_Y + 27, { res: 'sw', k });
  }
  // KEY3..KEY0, their ports over them
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = KEY_X(i);
    at('btn', x, KEY_Y - 20, { k, cls: 'emu-btn de1-btn', w: 40, h: 40, look: 'dark' });
    at('port', x, KEY_Y - 50, { res: 'btn', k });
  }
  return out;
}
// its parts' look: the red push button for power, the small red LEDs, the switches' levers, the round black caps
de1SocLayout.css = `
.de1-power { gap: 3px; }
.de1-power .emu-power-sw { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #b9bcc0; background: radial-gradient(circle at 40% 35%, #ef5a4f, #b3241b 70%); }
.de1-power .emu-power-sw::after { display: none; }
.de1-power.on .emu-power-sw { background: radial-gradient(circle at 45% 45%, #d63a30, #8d1a13 70%); box-shadow: inset 0 0 0 3px #7a150f; }
.emu-led.de1-led { width: 7px; height: 10px; border-radius: 1px; }
.emu-sw.de1-sw { width: 22px; height: 46px; }
.emu-sw.de1-sw::after { left: 3px; right: 3px; height: 18px; bottom: 4px; }
.emu-sw.de1-sw.on::after { bottom: 22px; }
.emu-btn.de1-btn { width: 40px; height: 40px; border: 0; background: radial-gradient(circle, #2c2c2c 0 15px, #111 16px 19px, transparent 20px); }
.emu-btn.de1-btn.on { background: radial-gradient(circle, #d33 0 15px, #600 16px 19px, transparent 20px); }
.de1-silk { font-size: 8px; }
`;
