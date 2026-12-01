// Silinx - Board Emulator: the Terasic DE10-Nano drawn as the real board (#6758). Our own drawing, after its mechanical
// drawing (103.6 x 65.4 mm, 898 x 567 at 0.1 inch a 22: its headers, holes and connectors where it puts them), its top
// view (its user manual's Figure 2-1) and its pin tables: each part where it is, as it is turned, in proportion, with its
// silkscreen names. No power switch on the board: the emulator's by the power jack. Its hard processor system's parts
// (Ethernet, USB OTG, its HPS_KEY and HPS_LED, its reset buttons), its HDMI and its ADC header drawn, not wired.
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces, gridXY } from './emulator-pcb.js';
import { BOARD_ART, DE10_NANO_ARDUINO } from '/core/circuit-boards.js';

// (its size and its headers' pins where the circuit's DE10-Nano has them, #6758: core/circuit-boards.js)
const A = BOARD_ART['de10-nano'], { w: W, h: H } = A, P = A.pitch;
const METAL = '#c3c7cd', RIM = '#6b7079', BLACK = '#161616', GOLD = '#c9a94a';
const silk = (x, y, t, more = {}) => text(x, y, t, { size: 7, ...more });
const holes = [[27.5, 27.5], [870, 27.5], [27.5, 539], [870, 539]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="16" fill="#c7a24a"/><circle cx="${x}" cy="${y}" r="10" fill="#20232a"/>`).join('');
const pad = (x, y, dark = false) => `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${dark ? '#0c0c0c' : GOLD}"/>`;
// a 2 x 20 GPIO header along an edge (dy0 its inner row, dy1 its outer one), its pins on the circuit's grid, pin 1 marked
const gpio = (dy0, dy1, pin1dx) => {
  const [x0, y0] = gridXY(A, 0, Math.min(dy0, dy1));
  let s = `<rect x="${x0 - 11}" y="${y0 - 11}" width="${20 * P}" height="${2 * P}" rx="1" fill="${BLACK}"/>`;
  for (let i = 0; i < 20; i++) for (const dy of [dy0, dy1]) s += pad(...gridXY(A, i, dy));
  const [mx, my] = gridXY(A, pin1dx, dy0);
  return s + `<rect x="${mx - 6}" y="${my - 6}" width="12" height="12" fill="none" stroke="#e8edf7"/>`;
};
// an Arduino header's row of female sockets (n from the grid's dx, dy), its pins' names over it
const sockets = (dx, dy, names) => {
  const [x0, y0] = gridXY(A, dx, dy);
  return `<rect x="${x0 - 10}" y="${y0 - 10}" width="${names.length * P - 2}" height="20" rx="1" fill="#2b2b2b"/>`
    + names.map((t, i) => pad(x0 + i * P, y0, true) + silk(x0 + i * P, y0 - 13, t, { size: 5 })).join('');
};
const ARDUINO_NAMES = { j2: ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '11', '10', '9', '8'], j3: ['7', '6', '5', '4', '3', '2', '1', '0'],
  j4: ['', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'], j5: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] };
// a small tact button's base (its four legs), the emulator's cap over it (the processor system's drawn, their caps too)
const tactBase = (x, y, cap = false) => `<rect x="${x - 17}" y="${y - 17}" width="34" height="34" rx="2" fill="#d5d7da" stroke="#8a8e94"/>`
  + [[-13, -13], [13, -13], [-13, 13], [13, 13]].map(([i, j]) => `<circle cx="${x + i}" cy="${y + j}" r="3" fill="#6a6e74"/>`).join('')
  + (cap ? `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="3" fill="#2a2a2a"/>` : '');
const smd = (x, y) => `<rect x="${x - 4}" y="${y - 7}" width="8" height="14" fill="#e9ecef" stroke="#8a8e94"/>`;

// where the parts are (their centres)
const POWER = [148, 120];                                 // the emulator's, by the power jack
const SW_X = [365, 404, 442, 480], SW_Y = 425;            // SW3 (left) .. SW0
const LED_X = (i) => 732 + i * 14.15, LED_Y = 492;        // LED7 (left) .. LED0
const KEY_X = [664, 702], KEY_Y = 536;                    // KEY1, KEY0
const HPS_X = [515, 552, 586], HPS_Y = 437;               // WARM_RST, HPS_RST, HPS_KEY: the processor system's

/** Terasic DE10-Nano: dark blue PCB, white silkscreen. The GPIO header JP1 (GPIO 0) along the top edge, the LTC header
 *  right of it; JP7 (GPIO 1) along the bottom edge, its pin 1 at its right end; the Arduino header inside them; the left
 *  edge: the power jack, HDMI, the USB-Blaster II mini-USB; the right edge: USB OTG, the UART mini-USB, Ethernet; the
 *  FPGA in the middle, the HDMI transmitter left of it, its DDR3 right of it; the slide switches SW3..SW0 and the
 *  processor system's buttons under it; KEY1, KEY0, LED7..LED0 and the ADC header in the bottom right corner. */
export function de10NanoLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: de10NanoArt(board), board, title, clockNote });
  putPlaces(de10NanoPlaces(board), { h, put, silk: 'emu-silk dn-silk', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing (the circuit editor's DE10-Nano too, #6758: web/js/circuit-draw-board.js), its headers' pins where the
 *  circuit's part has them. */
export function de10NanoArt(board) {
  const { at } = DE10_NANO_ARDUINO;
  const [jx, jy] = gridXY(A, 0, -1), [kx, ky] = gridXY(A, 0, 23);
  return `
    <defs><linearGradient id="dnpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3f7a"/><stop offset="1" stop-color="#17346a"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="4" fill="url(#dnpcb) #1d3f7a" stroke="#0f2448" stroke-width="3"/>
    ${holes}
    ${gpio(0, -1, 0)}${silk(jx - 16, jy + 25, '1', { size: 6 })}${silk(jx - 16, jy + 2, '2', { size: 6 })}${silk(jx - 16, jy + 47, 'JP1  GPIO 0', { anchor: 'end' })}
    ${gpio(22, 23, 19)}${silk(kx + 19 * P + 16, ky - 19, '1', { size: 6, anchor: 'start' })}${silk(kx + 19 * P + 16, ky + 4, '2', { size: 6, anchor: 'start' })}${silk(kx - 16, ky - 34, 'JP7  GPIO 1', { anchor: 'end' })}
    ${sockets(...at.j2, ARDUINO_NAMES.j2)}${sockets(...at.j3, ARDUINO_NAMES.j3)}${sockets(...at.j4, ARDUINO_NAMES.j4)}${sockets(...at.j5, ARDUINO_NAMES.j5)}
    <rect x="658" y="6" width="185" height="56" rx="2" fill="${BLACK}" stroke="#333"/><rect x="668" y="14" width="165" height="40" fill="#2a2a2a"/>
    ${Array.from({ length: 14 }, (_, i) => pad(680 + (i >> 1) * 23, i % 2 ? 44 : 24)).join('')}${silk(750, 76, 'LTC CON', { size: 6 })}
    <rect x="0" y="66" width="116" height="77" rx="3" fill="${BLACK}"/><circle cx="40" cy="104" r="20" fill="#2e2e2e"/><circle cx="40" cy="104" r="6" fill="#777"/>${silk(60, 156, '5V DC', { size: 6 })}
    <rect x="0" y="181" width="76" height="128" rx="2" fill="${METAL}" stroke="${RIM}"/><path d="M8,197 h40 l10,10 v76 l-10,10 h-40 z" fill="#2a2a2a"/>${silk(66, 322, 'HDMI TX', { size: 6 })}
    <rect x="0" y="356" width="50" height="64" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="0" y="372" width="34" height="32" fill="#55595f"/>${silk(26, 434, 'USB BLASTER', { size: 6 })}
    <rect x="857" y="66" width="41" height="64" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="866" y="82" width="32" height="32" fill="#55595f"/>${silk(836, 140, 'USB OTG', { size: 6 })}
    <rect x="835" y="181" width="63" height="59" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="850" y="194" width="48" height="33" fill="#55595f"/>${silk(800, 252, 'UART TO USB', { size: 6 })}
    <rect x="707" y="326" width="191" height="149" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="725" y="344" width="173" height="113" fill="#aab0b8"/>${silk(690, 400, 'ETHERNET', { size: 6, rotate: true })}
    ${ic(133, 172, 111, 107, [], 7)}${ic(252, 368, 89, 89, [], 7)}${ic(420, 330, 48, 47, [], 6)}
    <rect x="253" y="232" width="97" height="47" rx="2" fill="#2a6fd1"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${261 + i * 14.5}" y="246" width="9" height="18" fill="#e8e8e8"/>`).join('')}${silk(301, 228, 'MSEL', { size: 6 })}
    ${ic(363, 126, 198, 191, ['CYCLONE V SE', (board.device?.part || '5CSEBA6').toUpperCase() + 'U23I7'], 12)}
    ${ic(614, 113, 124, 81, ['DDR3'], 7)}${ic(614, 232, 124, 81, ['DDR3'], 7)}
    ${text(555, 330, 'DE10-Nano', { size: 16, fill: '#e8edf7', family: 'Arial Black, Arial' })}
    ${SW_X.map((x, i) => `<rect x="${x - 18}" y="388" width="36" height="74" rx="2" fill="#c9ccd0" stroke="#7b8088"/><rect x="${x - 13}" y="392" width="26" height="66" fill="#1c1c1c"/>${silk(x, 471, `SW${3 - i}`, { size: 6 })}`).join('')}
    ${HPS_X.map((x) => tactBase(x, HPS_Y, true)).join('')}${['WARM_RST', 'HPS_RST', 'HPS_KEY'].map((t, i) => silk(HPS_X[i], HPS_Y + 28, t, { size: 5 })).join('')}
    ${KEY_X.map((x, i) => tactBase(x, KEY_Y) + silk(x, KEY_Y - 22, `KEY${1 - i}`, { size: 6 })).join('')}
    ${Array.from({ length: 8 }, (_, i) => smd(LED_X(i), LED_Y) + silk(LED_X(i), LED_Y - 11, `${7 - i}`, { size: 5 })).join('')}${silk(781, 478, 'LED', { size: 5 })}
    ${smd(632, LED_Y)}${silk(632, LED_Y + 18, 'HPS_LED', { size: 5 })}
    <rect x="728" y="522" width="112" height="41" rx="1" fill="${BLACK}"/>${Array.from({ length: 10 }, (_, i) => pad(740 + (i >> 1) * 22, i % 2 ? 553 : 532)).join('')}${silk(784, 518, 'ADC CON', { size: 5 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the emulator's power
 *  switch, SW3..SW0, KEY1 and KEY0, LED7..LED0, each with its port. */
export function de10NanoPlaces() {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // no power switch on the board: the emulator's by the jack, upright
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'dn-power'] });
  // SW3..SW0 (ON up), their ports in their housings' feet
  SW_X.forEach((x, i) => {
    at('sw', x, SW_Y - 30, { k: 3 - i, cls: 'emu-sw bs2-sw dn-sw', w: 20, h: 40 });
    at('port', x, SW_Y + 16, { res: 'sw', k: 3 - i });
  });
  // KEY1, KEY0, their ports under them
  KEY_X.forEach((x, i) => {
    at('btn', x, KEY_Y - 11, { k: 1 - i, cls: 'emu-btn dn-btn', w: 22, h: 22, look: 'dark' });
    at('port', x, KEY_Y + 18, { res: 'btn', k: 1 - i });
  });
  // LED7..LED0 (green), their ports upright under them
  for (let i = 0; i < 8; i++) {
    at('led', LED_X(i), LED_Y - 6, { k: 7 - i, cls: 'emu-led dn-led', w: 7, h: 12, colour: 'green' });
    at('port', LED_X(i), LED_Y + 9, { res: 'led', k: 7 - i, wrap: 'dn-vport' });
  }
  return out;
}
// its parts' look: the upright power switch, the small SMD LEDs, the switches' levers, the small black caps; the LEDs'
// ports upright (their LEDs a 1.6 mm apart)
de10NanoLayout.css = `${POWER_V_CSS}
.dn-power .emu-power-led { left: 22px; top: 4px; }
.emu-led.dn-led { width: 7px; height: 12px; border-radius: 1px; }
.emu-sw.dn-sw { width: 20px; height: 40px; }
.emu-sw.dn-sw::after { left: 3px; right: 3px; height: 16px; bottom: 3px; }
.emu-sw.dn-sw.on::after { bottom: 19px; }
.emu-btn.dn-btn { width: 22px; height: 22px; border-radius: 3px; border: 0; background: #2a2a2a; }
.emu-btn.dn-btn.on { background: #c8302a; }
.dn-vport .emu-port { writing-mode: vertical-rl; font-size: 8px; }
.dn-silk { font-size: 8px; }
`;
