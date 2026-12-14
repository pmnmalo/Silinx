// Silinx - Board Emulator: the Terasic DE2-115 drawn as the real board (#6758). Our own drawing, after the board's top
// view (its user manual's Figure 2-1) and its pin tables: each part where it is, as it is turned, in proportion (210.8 x
// 156 mm, 996 x 737 at 0.1 inch a 12), with its silkscreen names. Its eight 7-segment displays HEX7..HEX0 (each a port
// of its own, no multiplexing) and its 16 x 2 character LCD (its 8-bit bus) the emulator's (#6762); its HSMC connector,
// EX_IO header, RUN/PROG switch, SMA connectors and its other connectors drawn, not wired.
import { ledNumbers } from '/core/emulate.js';
import { boardFrame, svgText as text, ic, putPlaces, gridXY } from './emulator-pcb.js';
import { BOARD_ART } from '/core/circuit-boards.js';

// (its size and its GPIO header's pins where the circuit's DE2-115 has them, #6758: core/circuit-boards.js)
const A = BOARD_ART['de2-115'], { w: W, h: H } = A;
const METAL = '#c3c7cd', RIM = '#6b7079', BLACK = '#161616', GOLD = '#c9a94a';
const silk = (x, y, t, more = {}) => text(x, y, t, { size: 7, ...more });
const holes = [[14, 14], [983, 16], [13, 724], [983, 722], [970, 185], [970, 518], [861, 586]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#c7a24a"/><circle cx="${x}" cy="${y}" r="5" fill="#20232a"/>`).join('');
const pins = (x, y, cols, rows) => Array.from({ length: cols * rows }, (_, i) => `<rect x="${x + (i % cols) * 12 - 3}" y="${y + Math.floor(i / cols) * 12 - 3}" width="6" height="6" fill="${GOLD}"/>`).join('');
const jack = (x, w, fill, name) => `<rect x="${x}" y="0" width="${w}" height="62" rx="3" fill="${fill}" stroke="#5a5a5a"/><circle cx="${x + w / 2}" cy="12" r="8" fill="#2a2a2a"/>${silk(x + w / 2, 72, name, { size: 5 })}`;
// a USB socket (type B, or A), its name under it
const usb = (x, w, a, name) => `<rect x="${x}" y="0" width="${w}" height="70" rx="2" fill="${METAL}" stroke="${RIM}"/>`
  + (a ? `<rect x="${x + 8}" y="12" width="${w - 16}" height="14" fill="#2a2a2a"/>` : `<rect x="${x + 10}" y="14" width="${w - 20}" height="34" fill="#55595f"/>`) + silk(x + w / 2, 82, name, { size: 5 });
const smd = (x, y) => `<rect x="${x - 4}" y="${y - 6}" width="8" height="12" fill="#e9ecef" stroke="#8a8e94"/>`;
// a push button's base, the emulator's blue cap over it
const tactBase = (x, y) => `<rect x="${x - 29}" y="${y - 29}" width="58" height="58" rx="3" fill="#2b2d30" stroke="#0f1011"/>`
  + [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => `<circle cx="${x + i * 23}" cy="${y + j * 23}" r="3" fill="#c0a060"/>`).join('');

// where the parts are (their centres)
const POWER = [22, 149];                                  // the red ON/OFF push button, by the 12 V jack
const LCD = { x: 232.5, y: 392, cellW: 20, cellH: 44, cw: 16, ch: 40 };   // the LCD's characters: their middle, top
const DIG_X = [51, 88, 163, 200, 297.5, 335, 372, 409.5], DIG_Y = 580;   // HEX7 (left) .. HEX0: two pairs and a four
const LEDG8 = [253, 580];                                 // LEDG8, between HEX4 and HEX3
const COL_X = (i) => 53.5 + i * 33.7;                     // LEDR17 / SW17 (left) .. LEDR0 / SW0
const LEDG_X = (i) => 659 + i * 34;                       // LEDG7 (left) .. LEDG0
const LED_Y = 642, SW_Y = 695;
const KEY_X = (i) => 703 + i * 62.3, KEY_Y = 695;         // KEY3 (left) .. KEY0

/** Terasic DE2-115: dark blue PCB, white silkscreen. The top edge: the USB-Blaster port, USB device and host, MIC IN,
 *  LINE IN, LINE OUT, VIDEO IN, the VGA connector, two Ethernet sockets, RS-232; PS/2 on the right edge; the left edge:
 *  the 12 V jack, the red ON/OFF button, the EX_IO header, the RUN/PROG switch; the 16 x 2 LCD module, HEX7..HEX0 under
 *  it; the FPGA right of the board's name, its SDRAM, SRAM and flash; the GPIO header JP5 upright by the HSMC connector,
 *  the SMA connectors under them; LEDR17..LEDR0 over SW17..SW0 along the bottom edge, LEDG7..LEDG0 over KEY3..KEY0. */
export function de2115Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkLcd, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: de2115Art(board), board, title, clockNote });
  // the 16 x 2 LCD's glass: the emulator's LCD (lcd_e, lcd_rs, lcd_rw, lcd_d's 8 bits, #6762)
  const lcd = mkLcd({ cellW: LCD.cellW, cellH: LCD.cellH, w: LCD.cw, h: LCD.ch });
  lcd.classList.add('d2-lcd');
  put(lcd, LCD.x, LCD.y).dataset.part = 'lcd';
  putPlaces(de2115Places(board), { h, put, silk: 'emu-silk d2-silk', portCls: 'd2-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing (the circuit editor's DE2-115 too, #6758: web/js/circuit-draw-board.js), its GPIO header's pins where the
 *  circuit's part has them. */
export function de2115Art(board) {
  const [gx, gy] = gridXY(A, 0, 0);
  return `
    <defs><linearGradient id="d2pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3f7a"/><stop offset="1" stop-color="#17346a"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="4" fill="url(#d2pcb) #1d3f7a" stroke="#0f2448" stroke-width="3"/>
    ${holes}
    ${usb(26, 51, false, 'BLASTER')}${usb(102, 55, false, 'DEVICE')}${usb(179, 63, true, 'HOST')}
    ${jack(249, 44, '#e8a6c8', 'MIC')}${jack(297, 44, '#4fc6e0', 'LINE IN')}${jack(348, 44, '#cfe58a', 'LINE OUT')}
    <rect x="410" y="0" width="40" height="70" rx="2" fill="${METAL}" stroke="${RIM}"/><circle cx="430" cy="22" r="11" fill="#9aa0a7"/><circle cx="430" cy="22" r="3" fill="#444"/>${silk(430, 82, 'VIDEO IN', { size: 5 })}
    <rect x="469" y="0" width="146" height="28" rx="2" fill="${METAL}" stroke="${RIM}"/><path d="M486,22 h112 l-9,68 h-94 z" fill="${BLACK}"/>${silk(542, 102, 'VGA', { size: 6 })}
    ${[630, 718].map((x, i) => `<rect x="${x}" y="0" width="${80 + 4 * i}" height="100" rx="2" fill="${METAL}" stroke="${RIM}"/><rect x="${x + 12}" y="12" width="${56 + 4 * i}" height="52" fill="#8d939b"/>${silk(x + 40, 112, `ETHERNET ${i}`, { size: 5 })}`).join('')}
    <rect x="813" y="0" width="154" height="24" rx="2" fill="${METAL}" stroke="${RIM}"/><path d="M830,20 h120 l-9,55 h-102 z" fill="${BLACK}"/>${silk(890, 88, 'RS-232', { size: 6 })}
    <rect x="950" y="84" width="46" height="52" rx="2" fill="#9ea3aa" stroke="${RIM}"/><circle cx="975" cy="110" r="15" fill="#6c4fa0"/>${silk(940, 116, 'PS2', { size: 6, anchor: 'end' })}
    <rect x="0" y="86" width="66" height="44" rx="3" fill="${BLACK}"/><circle cx="20" cy="108" r="10" fill="#333"/>${silk(72, 112, 'DC 12V', { size: 5, anchor: 'start' })}
    <rect x="4" y="130" width="38" height="38" rx="2" fill="#d8dadc" stroke="#8a8e94"/>${silk(48, 152, 'POWER', { size: 5, anchor: 'start' })}
    <rect x="0" y="189" width="40" height="125" rx="2" fill="${BLACK}" stroke="#333"/>${pins(14, 214, 2, 7)}${silk(20, 326, 'EX_IO', { size: 5 })}
    ${ic(190, 102, 81, 76, [], 7)}${ic(381, 91, 37, 53, [], 6)}${ic(542, 102, 51, 49, [], 6)}${ic(630, 136, 70, 45, [], 6)}${ic(721, 136, 70, 45, [], 6)}${ic(96, 236, 48, 48, [], 6)}
    <rect x="37" y="344" width="388" height="178" rx="4" fill="#1f4e8c" stroke="#c9a94a" stroke-width="2"/>${Array.from({ length: 16 }, (_, i) => `<rect x="${80 + i * 14}" y="348" width="8" height="8" fill="${GOLD}"/>`).join('')}
    <rect x="58" y="372" width="349" height="124" rx="4" fill="${BLACK}"/><rect x="70" y="386" width="325" height="96" rx="2" fill="#a8c98a"/>${silk(231, 532, 'LCD 16X2', { size: 6 })}
    ${[[33, 106], [143, 220], [278, 429]].map(([a, b]) => `<rect x="${a}" y="548" width="${b - a}" height="64" rx="2" fill="#c9cdd1" stroke="#8a8e94"/><rect x="${a + 3}" y="551" width="${b - a - 6}" height="58" fill="#3b3e42"/>`).join('')}
    ${DIG_X.map((x, i) => silk(x, 544, `HEX${7 - i}`, { size: 5 })).join('')}${smd(...LEDG8)}${silk(LEDG8[0], 566, 'LEDG8', { size: 5 })}
    ${ic(615, 283, 139, 144, ['CYCLONE IV E', (board.device?.part || 'EP4CE115').toUpperCase() + 'F29C7'], 11)}
    ${text(498, 350, 'DE2-115', { size: 30, fill: '#e8edf7', family: 'Arial Narrow, Arial' })}
    ${ic(439, 374, 110, 70, ['SDRAM'], 7)}${ic(439, 448, 110, 70, ['SDRAM'], 7)}${ic(579, 518, 95, 60, ['SRAM'], 7)}${ic(710, 518, 96, 68, ['FLASH'], 7)}
    <rect x="${gx - 20}" y="${gy - 29}" width="52" height="286" rx="2" fill="${BLACK}" stroke="#333"/><rect x="${gx - 11}" y="${gy - 19}" width="34" height="266" fill="#262626"/>
    <rect x="${gx - 22}" y="${gy + 106}" width="4" height="16" fill="#262626"/>${pins(gx, gy, 2, 20)}<path d="M${gx - 9},${gy - 6} l5,6 l-5,6 z" fill="#e8edf7"/>${silk(gx + 6, gy - 34, 'JP5 (GPIO)', { size: 6 })}
    <rect x="948" y="193" width="44" height="302" rx="2" fill="${BLACK}" stroke="#333"/>${[200, 300, 400].map((y) => `<rect x="958" y="${y}" width="24" height="88" fill="#3a3a3a"/>`).join('')}${silk(942, 344, 'HSMC', { size: 6, rotate: true })}
    ${[563, 635].map((y, i) => `<circle cx="970" cy="${y}" r="13" fill="${GOLD}"/><circle cx="970" cy="${y}" r="5" fill="#6a5a2a"/>${silk(946, y + 3, i ? 'SMA IN' : 'SMA OUT', { size: 5, anchor: 'end' })}`).join('')}
    <rect x="978" y="672" width="14" height="16" rx="2" fill="${BLACK}"/>${silk(985, 700, 'IR', { size: 5 })}
    <rect x="4" y="639" width="22" height="49" rx="2" fill="#a5a8ab" stroke="#55585b"/><rect x="8" y="643" width="14" height="20" fill="#1c1c1c"/>${silk(15, 634, 'RUN', { size: 5 })}${silk(15, 698, 'PROG', { size: 5 })}
    ${Array.from({ length: 18 }, (_, i) => smd(COL_X(i), LED_Y) + silk(COL_X(i), 633, `LEDR${17 - i}`, { size: 4 })
      + `<rect x="${COL_X(i) - 14}" y="662" width="28" height="66" rx="2" fill="#a5a8ab" stroke="#55585b"/><rect x="${COL_X(i) - 11}" y="665" width="22" height="60" fill="#1c1c1c"/>`
      + silk(COL_X(i), 735, `SW${17 - i}`, { size: 4 })).join('')}
    ${Array.from({ length: 8 }, (_, i) => smd(LEDG_X(i), LED_Y) + silk(LEDG_X(i), 633, `LEDG${7 - i}`, { size: 4 })).join('')}
    ${Array.from({ length: 4 }, (_, i) => tactBase(KEY_X(i), KEY_Y) + silk(KEY_X(i), 735, `KEY${3 - i}`, { size: 5 })).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power button,
 *  HEX7..HEX0, LEDG8, LEDR17..LEDR0 over SW17..SW0, LEDG7..LEDG0 over KEY3..KEY0, each with its port. */
export function de2115Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more }), n = ledNumbers(board);
  // HEX7..HEX0, the emulator's digits (#6762)
  DIG_X.forEach((x, i) => at('digit', x, DIG_Y - 27, { k: 7 - i, part: `hex${7 - i}` }));
  // the red ON/OFF push button (pressed in: on)
  at('power', POWER[0], POWER[1] - 13, { cls: ['de1-power'], round: true });
  // the green LEDs (ledg, numbered after the red ones)
  const ledg = (k, x, y, port) => {
    at('led', x, y - 6, { k, num: (n.ledg ?? 18) + k, part: `ledg${k}`, cls: 'emu-led d2-led', w: 7, h: 12, colour: 'green' });
    at('port', ...port, { res: 'ledg', k });
  };
  ledg(8, LEDG8[0], LEDG8[1], [LEDG8[0], LEDG8[1] + 8]);
  // LEDR17..LEDR0 (red) over SW17..SW0 (ON up), their ports under the LEDs and in the switches' feet
  for (let i = 0; i < 18; i++) {
    const k = 17 - i, x = COL_X(i);
    at('led', x, LED_Y - 6, { k, cls: 'emu-led d2-led', w: 7, h: 12, colour: 'red' });
    at('port', x, LED_Y + 7, { res: 'led', k });
    at('sw', x, SW_Y - 26, { k, cls: 'emu-sw bs2-sw d2-sw', w: 18, h: 40 });
    at('port', x, SW_Y + 16, { res: 'sw', k });
  }
  // LEDG7..LEDG0 over KEY3..KEY0 (blue caps), the keys' ports in their bases' feet
  for (let i = 0; i < 8; i++) ledg(7 - i, LEDG_X(i), LED_Y, [LEDG_X(i), LED_Y + 7]);
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = KEY_X(i);
    at('btn', x, KEY_Y - 20, { k, cls: 'emu-btn d2-btn', w: 40, h: 40, look: 'blue' });
    at('port', x, KEY_Y + 19, { res: 'btn', k });
  }
  // (its character LCD's 16 x 2 cells: the bench's drawing writes its text there, #8372)
  at('lcd', LCD.x, LCD.y, { cellW: LCD.cellW, cellH: LCD.cellH, cw: LCD.cw, ch: LCD.ch });
  return out;
}
// its parts' look: the small SMD LEDs, the switches' levers, the blue caps on their dark bases; the ports small (its
// LEDs 0.13 inch apart); the power button the DE1-SoC's (emulator-de1-soc.js)
de2115Layout.lcd = true;   // the layout shows the character LCD (#6762)
de2115Layout.css = `
.d2-lcd { width: ${15 * LCD.cellW + LCD.cw}px; height: ${LCD.cellH + LCD.ch}px; }
.d2-lcd .emu-lcd-cell { font-size: 30px; line-height: ${LCD.ch}px; }
.emu-led.d2-led { width: 7px; height: 12px; border-radius: 1px; }
.emu-sw.d2-sw { width: 18px; height: 40px; }
.emu-sw.d2-sw::after { left: 2px; right: 2px; height: 16px; bottom: 3px; }
.emu-sw.d2-sw.on::after { bottom: 19px; }
.emu-btn.d2-btn { width: 40px; height: 40px; border: 0; background: radial-gradient(circle, #2f6fd6 0 15px, transparent 16px); }
.emu-btn.d2-btn.on { background: radial-gradient(circle, #e0352b 0 15px, transparent 16px); }
.emu-port.d2-port { font-size: 7px; }
.d2-silk { font-size: 8px; }
`;
