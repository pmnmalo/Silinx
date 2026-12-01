// Silinx - Board Emulator: the EDGE Spartan 6 (Invent Logics, allaboutfpga.com) drawn as the real board (#6750). Our
// own drawing, after the board's top view (its maker's photo) and its pin list: each part where it is, as it is turned,
// in proportion (about 131 x 100 mm, 928 x 710 at 0.1 inch an 18), with its silkscreen names (the FPGA pins as the board
// prints them). Its LEDs D10..D17 are the 7-segment display's segment pins (drawn, not wired: one function a pin), its
// RESET (PROG) button, its LCD, TFT, ADC and JTAG headers, its Wi-Fi and Bluetooth modules drawn, not wired.
import { boardFrame, svgText as text, ic, putPlaces, gridXY } from './emulator-pcb.js';
import { BOARD_ART, EDGE_J5 } from '/core/circuit-boards.js';

// (its size and its J5's pins where the circuit's EDGE Spartan 6 has them, #6750: core/circuit-boards.js)
const A = BOARD_ART['edge-spartan6'], { w: W, h: H } = A;
// its colours (the board's own)
const RIM = '#6b7079', METAL = '#c3c7cd', DIM = '#444', DARK = '#222', BLACK = '#1a1a1a', GREY = '#7b8088', WHITE = '#e8e8e8';
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
const silk = (x, y, t, more = {}) => text(x, y, t, { size: 7, ...more });
const holes = [[154, 96], [888, 131], [40, 661], [874, 657]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="#cfd3d6"/><circle cx="${x}" cy="${y}" r="7" fill="#9aa0a6"/>`).join('');
// a black pin header: n pins in a column (cols 2: a second column right of it), 0.1 inch apart from its first pin's (x, y)
const header = (x, y, n, cols = 1) => `<rect x="${x - 9}" y="${y - 9}" width="${cols * 18}" height="${n * 18}" rx="1" fill="${BLACK}" stroke="#2b2b2b"/>`
  + Array.from({ length: n * cols }, (_, i) => `<rect x="${x + (i % cols) * 18 - 3}" y="${y + Math.floor(i / cols) * 18 - 3}" width="6" height="6" fill="#c9a94a"/>`).join('');
// a row of n female sockets along the bottom edge
const sockets = (x, y, n) => `<rect x="${x - 9}" y="${y - 9}" width="${n * 18}" height="18" rx="1" fill="${BLACK}"/>`
  + Array.from({ length: n }, (_, i) => `<rect x="${x + i * 18 - 3}" y="${y - 3}" width="6" height="6" fill="#3a3a3a"/>`).join('');
// a black jumper across the first two pins of a 3-pin header (upright, or lying)
const jumper3 = (x, y, lying = false) => (lying ? header(x, y, 1, 3) + `<rect x="${x - 9}" y="${y - 10}" width="36" height="20" rx="2" fill="${BLACK}" stroke="${DIM}"/>`
  : header(x, y, 3) + `<rect x="${x - 10}" y="${y - 9}" width="20" height="36" rx="2" fill="${BLACK}" stroke="${DIM}"/>`);
// a tact button's base (dark, its four legs), the emulator's blue cap over it (RESET's drawn)
const tactBase = (x, y, cap = false) => `<rect x="${x - 24}" y="${y - 24}" width="48" height="48" rx="3" fill="#3a3c3e" stroke="#1d1e1f"/>`
  + [[-18, -18], [18, -18], [-18, 18], [18, 18]].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="3" fill="#bfc3c7"/>`).join('')
  + (cap ? `<circle cx="${x}" cy="${y}" r="12" fill="#2f6fd6"/>` : '');
const smdLed = (x, y) => `<rect x="${x - 5}" y="${y - 8}" width="10" height="16" fill="#e9ecef" stroke="#8a8e94"/><rect x="${x - 3}" y="${y - 4}" width="6" height="8" fill="#fafafa"/>`;

// where the parts are (their centres)
const POWER = [52, 144];                                  // SW3, the power slide switch (horizontal), D18 its LED
const DIG_X = (i) => 102 + i * 53.4, DIG_Y = 457;         // digit3 (left) .. digit0
const COL_X = (i) => 108 + i * 45.93;                     // the 16 LEDs over the 16 switches, left to right
const LED_Y = 570, SW_Y = 637;
// the LEDs D10..D17 (the segments' pins: drawn), left to right, as the board names them
const SEG_LEDS = [['D14', 'P139'], ['D13', 'P140'], ['D17', 'P134'], ['D12', 'P141'], ['D16', 'P137'], ['D11', 'P142'], ['D10', 'P143'], ['D15', 'P138']];
// the switches' names, left (sw15) to right (sw0)
const SW_NAMES = ['SW22', 'SW21', 'SW19', 'SW17', 'SW15', 'SW13', 'SW12', 'SW11', 'SW10', 'SW9', 'SW8', 'SW7', 'SW6', 'SW5', 'SW4', 'SW2'];
// the push buttons by their index in btn (PB0 bottom, PB1 right, PB2 centre, PB3 top, PB4 left), their names
const BTN_AT = [['SW23', 727, 508], ['SW20', 813, 441], ['SW18', 727, 441], ['SW16', 727, 375], ['SW14', 640, 441]];
// where each one's port is (clear of the names round it)
const BTN_PORT = [[668, 500], [813, 403], [727, 403], [727, 337], [640, 403]];

// a column of the bottom edge, left to right: its LED (D14..D15 the segments', drawn; D9..D2 led7..led0), its pin and
// name, its slide switch's names (its pin, its SWn) and housing
function column(i, led, sw) {
  const x = COL_X(i), [d, p] = i < 8 ? SEG_LEDS[i] : [`D${17 - i}`, led[15 - i] ?? ''];
  return smdLed(x, LED_Y) + silk(x, 557, p, { size: 6 }) + silk(x - 9, LED_Y + 3, d, { anchor: 'end', size: 6 }) + silk(x + 9, LED_Y + 7, 'K', { anchor: 'start', size: 5 })
    + silk(x - 17, 591, sw[15 - i] ?? '', { anchor: 'start', size: 6 }) + silk(x + 19, 591, SW_NAMES[i], { anchor: 'end', size: 6 })
    + `<rect x="${x - 19}" y="595" width="38" height="85" rx="2" fill="#a5a8ab" stroke="#55585b"/><rect x="${x - 15}" y="600" width="30" height="75" fill="#1c1c1c"/>`;
}

/** EDGE Spartan 6: green PCB, white silkscreen. The top edge: the 5 V jack J1, the USB PROG/UART (type B), the
 *  Bluetooth module, the VGA connector, the Wi-Fi module, the USB-A PS/2 socket; the left edge: the power switch SW3
 *  (POWER ON D18), the JTAG header J3, the ADC channels' header J7; the FTDI, the board's name, the regulator, the
 *  buzzer, the audio jack and the RESET button (right edge); the 4-digit display (left), the Spartan-6 (middle), the
 *  SPI flash and the five buttons (right), the expansion header J5 on the right edge; along the bottom 16 LEDs over 16
 *  slide switches, the LCD header J2 and the TFT header J14 on the bottom edge. */
export function edgeSpartan6Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: edgeSpartan6Art(board), board, title, clockNote });
  putPlaces(edgeSpartan6Places(board), { h, put, silk: 'emu-silk edge-silk', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing (the circuit editor's EDGE Spartan 6 too, #6750: web/js/circuit-draw-board.js), its J5's pins where the
 *  circuit's part has them. */
export function edgeSpartan6Art(board) {
  const led = pinsOf(board, 'led'), sw = pinsOf(board, 'sw'), btn = pinsOf(board, 'btn');
  const [j5x, j5y] = gridXY(A, 0, 0);
  // (J5's names: the left column's (odd pins) left of it, the right column's right of it, as the board prints them)
  const j5names = EDGE_J5.map((p, i) => silk(i % 2 ? j5x + 30 : j5x - 12, j5y + (i >> 1) * 18 + 3, p, { anchor: i % 2 ? 'start' : 'end', size: 7 })).join('');
  return `
    <defs><linearGradient id="edgepcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e9a48"/><stop offset="1" stop-color="#17893f"/></linearGradient></defs>
    <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="4" fill="url(#edgepcb) #1e9a48" stroke="#0f5e2a" stroke-width="3"/>
    ${holes}
    <rect x="11" y="0" width="73" height="113" rx="3" fill="${BLACK}"/><circle cx="47" cy="62" r="20" fill="#2a2a2a"/><circle cx="47" cy="62" r="6" fill="#888"/>${silk(93, 98, 'J1', { anchor: 'start' })}${silk(93, 111, '5V', { anchor: 'start' })}
    <rect x="90" y="0" width="88" height="67" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="104" y="8" width="60" height="44" rx="2" fill="#8d939b"/>${silk(134, 80, 'USB PROG/UART')}
    ${header(212, 14, 4)}${['TX', 'RX', 'GND', 'KEY'].map((t, i) => silk(199, 17 + i * 18, t, { anchor: 'end', size: 6 })).join('')}${silk(230, 40, 'J15', { size: 6, rotate: true })}
    <rect x="239" y="0" width="94" height="154" rx="2" fill="#1d5fb4" stroke="#123c72"/>${ic(257, 67, 55, 58, [], 7)}
    ${Array.from({ length: 9 }, (_, i) => `<circle cx="243" cy="${20 + i * 15}" r="2.5" fill="#d8c67e"/><circle cx="329" cy="${20 + i * 15}" r="2.5" fill="#d8c67e"/>`).join('')}
    ${silk(286, 168, 'BLUETOOTH 4.0')}${silk(340, 108, 'U15', { anchor: 'start' })}
    ${jumper3(212, 87)}${silk(212, 152, 'PWR')}${silk(197, 92, 'J13', { anchor: 'end', size: 6 })}
    ${smdLed(148, 130)}${silk(148, 118, 'POWER ON')}${silk(148, 150, 'D18', { size: 6 })}
    <rect x="8" y="125" width="88" height="38" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="14" y="133" width="76" height="22" fill="${BLACK}"/>${silk(113, 148, 'SW3')}
    ${header(16, 188, 6)}${['3V3', 'GND', 'TCK', 'TDO', 'TDI', 'TMS'].map((t, i) => silk(30, 191 + i * 18, t, { anchor: 'start', size: 6 })).join('')}${silk(16, 176, 'EXT', { size: 6 })}${silk(40, 176, 'J3', { size: 6 })}${silk(22, 296, 'JTAG', { size: 6 })}
    ${ic(55, 189, 73, 73, ['FT2232HL'], 7)}${silk(80, 182, 'USB', { size: 6 })}${silk(118, 182, 'U14', { size: 6 })}
    <rect x="192" y="216" width="35" height="73" rx="14" fill="#c9cdd1" stroke="${GREY}"/>${silk(232, 214, 'Y1', { size: 6 })}
    ${ic(228, 225, 32, 47, [], 6)}${silk(244, 218, 'U8', { size: 6 })}
    ${header(276, 226, 3)}${['GND', 'RX', 'TX'].map((t, i) => silk(290, 229 + i * 18, t, { anchor: 'start', size: 6 })).join('')}${silk(280, 210, 'USB UART', { size: 6 })}${silk(276, 284, 'J16', { size: 6 })}
    ${text(411, 218, 'EDGE', { size: 34, weight: '900', family: 'Arial Black, Arial', fill: WHITE })}
    ${['Spartan6', 'FPGA', 'Development', 'Board'].map((t, i) => text(411, 248 + i * 23, t, { size: 14, fill: WHITE })).join('')}
    <rect x="380" y="0" width="210" height="28" rx="2" fill="#b9bec6" stroke="${RIM}"/><path d="M398,22 h174 l-12,88 h-150 z" fill="${BLACK}"/><rect x="430" y="28" width="110" height="60" rx="3" fill="#2b2b2b"/>
    ${[402, 568].map((x) => `<rect x="${x - 9}" y="24" width="18" height="70" rx="2" fill="${METAL}" stroke="${RIM}"/><circle cx="${x}" cy="82" r="5" fill="${RIM}"/>`).join('')}
    ${Array.from({ length: 10 }, (_, i) => `<rect x="${396 + i * 18}" y="118" width="9" height="6" fill="${DARK}"/>`).join('')}${silk(586, 131, 'VGA')}${silk(372, 108, 'P1', { anchor: 'end' })}
    ${header(616, 14, 4)}${['TX', 'RX', 'GND', 'GPO'].map((t, i) => silk(630, 17 + i * 18, t, { anchor: 'start', size: 6 })).join('')}${silk(603, 40, 'J10', { size: 6, rotate: true })}
    ${jumper3(616, 87)}${silk(616, 152, 'PWR')}
    <rect x="644" y="0" width="127" height="131" rx="2" fill="#1c1c1c"/><rect x="663" y="8" width="88" height="104" rx="2" fill="${METAL}" stroke="${RIM}"/>${silk(707, 56, 'ESP-12F', { fill: DARK })}${silk(707, 70, 'WiFi', { fill: DARK, size: 8 })}
    ${silk(692, 143, 'WIFI')}${silk(692, 154, 'LS1', { size: 6 })}${silk(783, 70, 'U16', { anchor: 'start', size: 6 })}
    <rect x="809" y="0" width="93" height="99" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="822" y="10" width="66" height="22" rx="1" fill="${GREY}"/>${silk(856, 112, 'USB PS2')}${silk(800, 112, 'J8', { anchor: 'end' })}
    ${[815, 834, 853, 872].map((x) => `<rect x="${x - 6}" y="122" width="12" height="7" fill="${DARK}"/>`).join('')}
    <circle cx="747" cy="194" r="41" fill="${BLACK}"/><circle cx="747" cy="194" r="5" fill="${DIM}"/>${silk(706, 196, '+', { size: 10 })}${silk(774, 239, 'P85 BUZZER', { size: 6, anchor: 'start' })}
    <rect x="832" y="154" width="96" height="88" rx="2" fill="${BLACK}"/><circle cx="918" cy="198" r="8" fill="#555"/>${silk(875, 262, 'AUDIO JACK', { size: 6 })}${silk(824, 200, 'J12', { anchor: 'end', size: 6 })}
    <rect x="485" y="168" width="60" height="74" rx="2" fill="#d6d6cf"/><rect x="545" y="178" width="34" height="54" rx="2" fill="${BLACK}"/>${silk(596, 210, 'U2', { anchor: 'start', size: 6 })}
    ${ic(482, 257, 40, 58, [], 6)}${silk(474, 268, 'U4', { anchor: 'end', size: 6 })}
    <rect x="540" y="268" width="55" height="44" rx="4" fill="#c9cdd1" stroke="${GREY}"/>${silk(567, 294, '50.000', { fill: DARK, size: 7 })}${silk(567, 326, 'CLOCK', { size: 6 })}${silk(600, 304, 'P84', { anchor: 'start', size: 6 })}
    ${smdLed(613, 271)}${silk(622, 256, 'DONE LED', { size: 6 })}
    ${jumper3(677, 276, true)}${silk(677, 300, 'D', { size: 6 })}${silk(713, 300, 'E', { size: 6 })}${silk(713, 268, 'J6', { size: 6 })}
    ${tactBase(874, 300, true)}${silk(874, 340, 'RESET', { size: 7 })}${silk(904, 300, 'SW1', { size: 6, rotate: true })}
    <circle cx="99" cy="347" r="11" fill="#d1a35a" stroke="#7a5b17"/><path d="M92,345 q3,-5 6,0 t6,0" stroke="#7a2e10" fill="none" stroke-width="1.5"/>${silk(99, 330, 'LDR', { size: 6 })}
    <path d="M128,342 h18 v14 a9,9 0 0 1 -18,0 z" fill="${BLACK}"/>${silk(166, 330, 'TEMP SENSOR', { size: 6 })}${smdLed(63, 342)}
    ${ic(175, 340, 67, 23, [], 6)}${silk(208, 332, 'ADC', { size: 6 })}${ic(252, 340, 38, 23, [], 6)}${silk(270, 332, 'DAC', { size: 6 })}
    ${header(23, 372, 10, 2)}${Array.from({ length: 10 }, (_, i) => silk(13, 375 + i * 18, 'GND', { anchor: 'end', size: 5 })).join('')}
    ${['5V', '3V3', 'CH0', 'CH1', 'CH2', 'CH3', 'CH4', 'CH5', '-', 'DAC-OUT'].map((t, i) => silk(52, 375 + i * 18, t, { anchor: 'start', size: 5 })).join('')}
    ${silk(32, 343, 'ADC', { size: 6 })}${silk(32, 352, 'CHANNELS', { size: 6 })}${silk(32, 361, 'J7', { size: 6 })}
    <rect x="75" y="404" width="220" height="106" rx="2" fill="#232323" stroke="${WHITE}" stroke-width="1.5"/>${silk(185, 397, 'SEVEN SEGMENT')}${silk(300, 508, 'U12', { anchor: 'start', size: 6 })}
    <rect x="405" y="335" width="183" height="190" fill="none" stroke="#e8f0e8" stroke-width="1.2"/>
    ${ic(420, 350, 152, 162, [], 9)}${text(496, 432, 'SPARTAN-6', { size: 15, weight: 'normal', fill: '#d6d6d6' })}${text(496, 450, (board.device?.part || 'XC6SLX9').toUpperCase(), { size: 10, weight: 'normal', fill: '#bbb' })}${text(496, 466, 'TQG144', { size: 9, weight: 'normal', fill: '#999' })}
    ${silk(430, 535, 'U1', { size: 6 })}
    ${ic(620, 358, 56, 36, [], 6)}${silk(648, 348, 'SPI FLASH', { size: 7 })}${silk(684, 392, 'U10', { anchor: 'start', size: 6 })}
    ${BTN_AT.map(([, x, y]) => tactBase(x, y)).join('')}
    ${silk(760, 381, btn[3] ?? '', { anchor: 'start' })}${silk(760, 398, 'SW16', { anchor: 'start' })}
    ${silk(640, 477, btn[4] ?? '')}${silk(640, 487, 'SW14')}${silk(727, 477, btn[2] ?? '')}${silk(760, 450, 'SW18', { anchor: 'start' })}
    ${silk(813, 477, btn[1] ?? '')}${silk(813, 487, 'SW20')}${silk(760, 504, btn[0] ?? '', { anchor: 'start' })}${silk(760, 514, 'SW23', { anchor: 'start' })}
    ${header(j5x, j5y, 10, 2)}${j5names}${silk(j5x + 9, j5y - 15, 'J5')}
    ${header(867, 560, 3)}<rect x="857" y="551" width="20" height="36" rx="2" fill="${BLACK}" stroke="${DIM}"/>${silk(885, 562, 'D', { anchor: 'start', size: 6 })}${silk(885, 598, 'E', { anchor: 'start', size: 6 })}${silk(852, 574, 'J4', { anchor: 'end', size: 6 })}${silk(867, 621, 'LED 0_7', { size: 6 })}
    ${header(43, 558, 3)}<rect x="33" y="549" width="20" height="36" rx="2" fill="${BLACK}" stroke="${DIM}"/>${silk(60, 576, 'J9', { anchor: 'start', size: 6 })}${silk(48, 621, 'LED 15_8', { size: 6 })}
    ${Array.from({ length: 16 }, (_, i) => column(i, led, sw)).join('')}
    ${silk(826, 609, 'ON', { anchor: 'start' })}${silk(826, 664, 'OFF', { anchor: 'start' })}${silk(860, 641, 'SLIDE SWITCH', { size: 6 })}
    ${sockets(227, 694, 16)}${silk(206, 698, 'J2', { anchor: 'end', size: 6 })}${silk(540, 698, '2x16 LCD', { size: 6 })}
    ${sockets(686, 694, 8)}${silk(842, 698, 'TFT', { size: 6 })}${silk(686, 680, 'J14', { size: 6 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, the
 *  4 digits, the 8 LEDs D9..D2 (led7..led0) and the 16 slide switches, the five buttons, each with its port. */
export function edgeSpartan6Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // SW3, the board's power switch (lying, ON right), D18 (POWER ON) its LED
  at('power', POWER[0], POWER[1] - 11, { cls: ['edge-power'], flat: true });
  // the 4 digits: digit3 (left) .. digit0, their ports under the display
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    at('digit', x, DIG_Y - 32, { k, wrap: 'edge-dig' });
    at('port', x, DIG_Y + 57, { res: 'an', k });
  }
  // the right 8 LEDs (D9..D2: led7..led0), their ports over their pins' names; all 16 switches (sw15 left), ON up, their
  // ports in their housings' feet
  for (let i = 0; i < 16; i++) {
    const k = 15 - i, x = COL_X(i);
    if (k < 8) {
      at('port', x, LED_Y - 34, { res: 'led', k });
      at('led', x, LED_Y - 7, { k, cls: 'emu-led b2-led edge-led', w: 8, h: 14 });
    }
    at('sw', x, SW_Y - 31, { k, cls: 'emu-sw bs2-sw edge-sw', w: 28, h: 56 });
    at('port', x, SW_Y + 27, { res: 'sw', k });
  }
  // the five push buttons (blue caps), each its port clear of its names
  for (let k = 0; k < 5; k++) {
    const [, x, y] = BTN_AT[k], [px, py] = BTN_PORT[k];
    at('btn', x, y - 24, { k, cls: 'emu-btn edge-btn', w: 48, h: 48, look: 'blue' });
    at('port', px, py - 5, { res: 'btn', k });
  }
  return out;
}
// its parts' look: SW3 lying (its D18 by it), the big red digits, the white SMD LEDs, the switches' levers, the blue
// caps on the tact buttons' bases
edgeSpartan6Layout.css = `
.edge-power { position: relative; }
.edge-power .emu-power-sw { width: 62px; height: 20px; }
.edge-power .emu-power-sw::after { width: 26px; }
.edge-power.on .emu-power-sw::after { left: 32px; }
.edge-power .emu-power-led { position: absolute; left: 122px; top: 3px; width: 8px; height: 14px; border-radius: 0; }
.edge-dig svg { width: 44px; height: 64px; }
.emu-led.edge-led { width: 8px; height: 14px; border-radius: 1px; }
.emu-sw.edge-sw { width: 28px; height: 56px; }
.emu-sw.edge-sw::after { left: 4px; right: 4px; height: 22px; }
.emu-sw.edge-sw.on::after { bottom: 27px; }
.emu-btn.edge-btn { width: 48px; height: 48px; border-radius: 3px; border: 0; background: radial-gradient(circle, #2f6fd6 0 12px, transparent 13px); }
.emu-btn.edge-btn.on { background: radial-gradient(circle, #e0352b 0 12px, transparent 13px); }
.edge-silk { font-size: 8px; }
`;
