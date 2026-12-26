// Silinx - Board Emulator: the Terasic DE10-Nano drawn as the real board (#6758). Our own drawing, after its mechanical
// drawing (its board 3.18 mm past its mounting holes, 106.9 x 68.6 mm, #10731: 926 x 594 at 0.1 inch a 22; its headers, holes
// and connectors where it puts them, JP7 and the Arduino header on the grid's nearest rows), its top view (its page's
// Layout) and its pin tables: each part where it is, as it is turned, in proportion, with its
// silkscreen names. No power switch on the board: the emulator's by the power jack. Its hard processor system's parts
// (Ethernet, USB OTG, its HPS_KEY and HPS_LED, its reset buttons), its HDMI and its ADC header drawn, not wired.
import { svgText as text, ic, gridXY } from './emulator-pcb.js';
import { rings } from './emulator-terasic.js';
import { BOARD_ART, DE10_NANO_ARDUINO } from '/core/circuit-boards.js';

// (its size and its headers' pins where the circuit's DE10-Nano has them, #6758: core/circuit-boards.js)
const A = BOARD_ART['de10-nano'], { w: W, h: H } = A, P = A.pitch;
const METAL = '#c3c7cd', RIM = '#6b7079', BLACK = '#161616', GOLD = '#c9a94a';
const silk = (x, y, t, more = {}) => text(x, y, t, { size: 7, ...more });
const holes = [[27.5, 27.5], [897.5, 27.5], [27.5, 566.5], [897.5, 566.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26" fill="#c7a24a"/><circle cx="${x}" cy="${y}" r="14" fill="#20232a"/>`).join('');
const pad = (x, y, dark = false) => `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${dark ? '#0c0c0c' : GOLD}"/>`;
// a 2 x 20 GPIO header along an edge (dy0 its inner row, dy1 its outer one), its pins on the circuit's grid, pin 1 marked
const gpio = (dy0, dy1, pin1dx) => {
  const [x0, y0] = gridXY(A, 0, Math.min(dy0, dy1));
  let s = `<rect x="${x0 - 11}" y="${y0 - 10}" width="${20 * P}" height="${2 * P - 4}" rx="1" fill="${BLACK}"/>`;
  for (let i = 0; i < 20; i++) for (const dy of [dy0, dy1]) s += pad(...gridXY(A, i, dy));
  const [mx, my] = gridXY(A, pin1dx, dy0);
  return s + `<rect x="${mx - 6}" y="${my - 6}" width="12" height="12" fill="none" stroke="#e8edf7"/>`;
};
// an Arduino header's row of female sockets (n from the grid's dx, dy), its pins' names over it, or under it (`down` from it)
const sockets = (dx, dy, names, down = -13) => {
  const [x0, y0] = gridXY(A, dx, dy);
  return `<rect x="${x0 - 10}" y="${y0 - 10}" width="${names.length * P - 2}" height="20" rx="1" fill="#2b2b2b"/>`
    + names.map((t, i) => pad(x0 + i * P, y0, true) + silk(x0 + i * P, y0 + down, t, { size: 5 })).join('');
};
const ARDUINO_NAMES = { j2: ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '11', '10', '9', '8'], j3: ['7', '6', '5', '4', '3', '2', '1', '0'],
  j4: ['', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'], j5: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] };
// a small tact button's base (its four legs), the emulator's cap over it (the processor system's drawn, their caps too)
const tactBase = (x, y, cap = false) => `<rect x="${x - 17}" y="${y - 17}" width="34" height="34" rx="2" fill="#d5d7da" stroke="#8a8e94"/>`
  + [[-13, -13], [13, -13], [-13, 13], [13, 13]].map(([i, j]) => `<circle cx="${x + i}" cy="${y + j}" r="3" fill="#6a6e74"/>`).join('')
  + (cap ? `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="3" fill="#f0f0ee"/>` : '');
const smd = (x, y) => `<rect x="${x - 4}" y="${y - 7}" width="8" height="14" fill="#e9ecef" stroke="#8a8e94"/>`;

// where the parts are (their centres)
const POWER = [150, 106];                                 // the emulator's, by the power jack
const SW_X = [376, 415, 454, 493], SW_Y = 440;            // SW3 (left) .. SW0
const LED_X = (i) => 750 + i * 14.2, LED_Y = 511;         // LED7 (left) .. LED0
const KEY_X = [683, 721], KEY_Y = 557;                    // KEY1, KEY0
const HPS_X = [528, 564, 600], HPS_Y = 454;               // HPS_RST (KEY4), WARM_RST (KEY3), HPS_KEY (KEY2): the processor system's

/** Its drawing (the circuit editor's DE10-Nano too, #6758: web/js/circuit-draw-board.js), its headers' pins where the
 *  circuit's part has them. */
export function de10NanoArt(board) {
  const { at } = DE10_NANO_ARDUINO;
  const [jx, jy] = gridXY(A, 0, -1), [kx, ky] = gridXY(A, 0, 25);
  return `
    <defs><linearGradient id="dnpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3f7a"/><stop offset="1" stop-color="#17346a"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="4" fill="url(#dnpcb) #1d3f7a" stroke="#0f2448" stroke-width="3"/>
    ${holes}
    ${gpio(0, -1, 0)}${silk(jx - 16, jy + 25, '1', { size: 6 })}${silk(jx - 16, jy + 2, '2', { size: 6 })}${silk(jx - 16, jy + 47, 'JP1  GPIO 0', { anchor: 'end' })}
    ${gpio(24, 25, 19)}${silk(kx + 19 * P + 16, ky - 19, '1', { size: 6, anchor: 'start' })}${silk(kx + 19 * P + 16, ky + 4, '2', { size: 6, anchor: 'start' })}${silk(kx - 16, ky - 34, 'JP7  GPIO 1', { anchor: 'end' })}
    ${sockets(...at.j2, ARDUINO_NAMES.j2)}${sockets(...at.j3, ARDUINO_NAMES.j3)}${sockets(...at.j4, ARDUINO_NAMES.j4, 18)}${sockets(...at.j5, ARDUINO_NAMES.j5, 18)}
    ${rings(Array.from({ length: 10 }, (_, i) => [75 + (i >> 1) * P, i % 2 ? 37 : 15]), 6)}${silk(62, 58, 'J14', { size: 6, anchor: 'start' })}
    <rect x="681" y="1" width="186" height="55" rx="2" fill="${BLACK}" stroke="#333"/><rect x="691" y="9" width="166" height="40" fill="#2a2a2a"/>
    ${Array.from({ length: 14 }, (_, i) => pad(825.8 - (i >> 1) * 17.3, i % 2 ? 37.4 : 20.1)).join('')}${silk(774, 68, 'LTC CON', { size: 6 })}
    <rect x="0" y="64" width="117" height="80" rx="3" fill="${BLACK}"/><circle cx="40" cy="104" r="20" fill="#2e2e2e"/><circle cx="40" cy="104" r="6" fill="#777"/>${silk(60, 158, '5V DC', { size: 6 })}
    <rect x="0" y="184" width="76" height="134" rx="2" fill="${METAL}" stroke="${RIM}"/><path d="M8,202 h40 l10,10 v78 l-10,10 h-40 z" fill="#2a2a2a"/>${silk(108, 184, 'HDMI TX', { size: 6 })}
    <rect x="0" y="367" width="75" height="75" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="0" y="386" width="44" height="37" fill="#55595f"/>${silk(38, 455, 'USB BLASTER', { size: 6 })}
    <rect x="886" y="60" width="40" height="76" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="896" y="80" width="30" height="36" fill="#55595f"/>${silk(866, 100, 'USB OTG', { size: 6, rotate: true })}
    <rect x="848" y="184" width="78" height="78" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="880" y="204" width="46" height="38" fill="#55595f"/>${silk(880, 176, 'UART TO USB', { size: 6 })}
    <rect x="723" y="351" width="203" height="141" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="850" y="362" width="76" height="28" fill="#aab0b8"/><rect x="850" y="452" width="76" height="28" fill="#aab0b8"/>${silk(714, 392, 'ETHERNET', { size: 6, rotate: true })}
    ${ic(153, 191, 88, 85, [], 7)}${ic(252, 378, 95, 104, [], 7)}${ic(94, 451, 73, 76, [], 6)}${ic(442, 355, 39, 39, [], 6)}${ic(526, 388, 40, 35, [], 6)}${ic(616, 357, 70, 66, [], 6)}${ic(841, 282, 47, 46, [], 6)}${ic(786, 82, 46, 49, [], 6)}
    <rect x="278" y="140" width="78" height="49" rx="2" fill="${BLACK}" stroke="#333"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${284.5 + i * 11}" y="152" width="8" height="25" fill="#2b2b2b"/><rect x="${284.5 + i * 11}" y="159" width="8" height="11" fill="#e8e8e8"/>`).join('')}${silk(262, 124, 'MSEL', { size: 6 })}${silk(268, 165, 'SW10', { size: 6, rotate: true })}
    ${ic(376, 131, 198, 196, ['CYCLONE V SE', (board.device?.part || '5CSEBA6').toUpperCase() + 'U23I7'], 12)}
    ${ic(636, 118, 125, 79, ['DDR3'], 7)}${ic(636, 242, 125, 82, ['DDR3'], 7)}
    ${rings(Array.from({ length: 6 }, (_, i) => [600.5 + (i % 2) * P, 264 + (i >> 1) * P]), 6)}
    ${text(138, 338, 'DE10-Nano', { size: 18, fill: '#e8edf7', family: 'Arial Black, Arial' })}
    ${SW_X.map((x, i) => `<rect x="${x - 18}" y="403" width="36" height="74" rx="2" fill="#c9ccd0" stroke="#7b8088"/><rect x="${x - 13}" y="407" width="26" height="66" fill="#1c1c1c"/>${silk(x, 484, `SW${3 - i}`, { size: 6 })}`).join('')}
    ${HPS_X.map((x) => tactBase(x, HPS_Y, true)).join('')}${['HPS_RST', 'WARM_RST', 'HPS_KEY'].map((t, i) => silk(HPS_X[i], HPS_Y + 26, t, { size: 5 })).join('')}
    ${KEY_X.map((x, i) => tactBase(x, KEY_Y) + silk(x, KEY_Y - 21, `KEY${1 - i}`, { size: 6 })).join('')}
    ${Array.from({ length: 8 }, (_, i) => smd(LED_X(i), LED_Y) + silk(LED_X(i), LED_Y - 11, `${7 - i}`, { size: 5 })).join('')}${silk(874, 514, 'LED', { size: 5 })}
    <rect x="640" y="507" width="14" height="8" fill="#e9ecef" stroke="#8a8e94"/>${silk(647, LED_Y + 14, 'HPS_LED', { size: 5 })}
    <rect x="751" y="545" width="111" height="45" rx="1" fill="${BLACK}"/>${Array.from({ length: 10 }, (_, i) => pad(850.5 - (i >> 1) * P, i % 2 ? 579 : 557)).join('')}${silk(806, 540, 'ADC CON', { size: 5 })}`;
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
    at('btn', x, KEY_Y - 11, { k: 1 - i, cls: 'emu-btn dn-btn', w: 22, h: 22, look: 'white' });
    at('port', x, KEY_Y + 18, { res: 'btn', k: 1 - i });
  });
  // LED7..LED0 (green), their ports upright under them
  for (let i = 0; i < 8; i++) {
    at('led', LED_X(i), LED_Y - 6, { k: 7 - i, cls: 'emu-led dn-led', w: 7, h: 12, colour: 'green' });
    at('port', LED_X(i), LED_Y + 9, { res: 'led', k: 7 - i, wrap: 'dn-vport' });
  }
  return out;
}
