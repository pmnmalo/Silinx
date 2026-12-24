// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 4 (#10068): Silinx's own drawing of Microchip's dark blue board of 2003 ("PICDEM 4 DEMO BOARD (c)2003"), top
// view, for the circuit's bench. Its parts' places and names are its user's guide's parts layout's (DS51337B, figure A-6),
// turned a quarter; their colours, and which are fitted, a photograph's of the board. Its coordinates here are the layout's:
// 24.3 of them the 0.1 inch of its sockets' pitch, the board about 6.5 x 4.5 inches; drawn at half that. Over its left
// edge the 9 V jack J1, the RS-232 J6 and the debugger's J5. The PIC16 of 18 pins in its socket (U7); the sockets of 8/14
// pins (U5) and of the PIC18 (U8) and the canned oscillator's (Y1) empty. Not fitted, their holes alone: the motor's driver
// U4, the LIN's U6 and its parts, the EEPROM U1, the resonator Y3 with C16, the contrast's R4. The jumpers as this model
// has them (silinx-pic24's PICDEM_4.on), J8, J10, J18 and J19 on the PIC16's side.
// Microchip's logo and name, over the board's own, are left out: a trademark.
// Its colours are the stylesheet's (web/css/system-editor.css, --p4d-*).
import { svgText } from './emulator-pcb.js';
import { esc } from './dom.js';

const C = Object.fromEntries(['pcb', 'edge', 'trace', 'metal', 'metal-edge', 'black', 'chip', 'gold', 'silk', 'lcd', 'lcd-frame', 'lcd-pcb', 'body', 'cap', 'led', 'power', 'pot'].map((k) => [k.replace(/-(\w)/g, (_, c) => c.toUpperCase()), `var(--p4d-${k})`]));
// the drawing's top left on the layout, its scale, the pitch
const X0 = -52, Y0 = -4, K = 0.5, PITCH = 24.3;
const RB0 = [1107, 527];   // (the prototype area's column J15, its first hole)

/** The drawing's size, its pitch (0.1 inch) and its pin 1's place (J15's RB0), in pixels. */
export const PICDEM4_ART = { w: 817, h: 550, pitch: PITCH * K, pin1: [(RB0[0] - X0) * K, (RB0[1] - Y0) * K] };
const J15 = ['RB0', 'RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'RB7', 'RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6', 'RA7', '5V', 'GND'];
/** The column J15's holes: { RB0: [dx, dy], … } in pitches from RB0: the device's pins (RA6 its OSC2, RA7 its OSC1) and
 *  the supply. */
export const PICDEM4_HOLES = Object.fromEntries(J15.map((name, k) => [name, [0, k]]));

const LEDS = [['RB7', 'D14', 960], ['RB6', 'D12', 1035], ['RB5', 'D10', 1108], ['RB4', 'D8', 1184], ['RA3', 'D15', 1263], ['RA2', 'D13', 1340], ['RA1', 'D11', 1419], ['RA0', 'D9', 1495]];
const LED_R = [['R31', 995], ['R29', 1070], ['R27', 1145], ['R25', 1221], ['R32', 1298], ['R30', 1375], ['R28', 1453], ['R26', 1531]];
const BUTTONS = [['RA4', 'S1', 299], ['RESET', 'S2', 473], ['RB0', 'S3', 648]];
const POTS = [['RA0', 'R33', 770, 230], ['RA1', 'R34', 865, 230], ['RA2', 'R15', 770, 362], ['RA3', 'R12', 865, 362]];
const place = (kind, part, cx, y, w, h) => ({ kind, part, x: (cx - X0) * K, y: (y - Y0) * K, w: w * K, h: h * K });
/** The board's parts that show or take something, each by its schematic's name (silinx-pic24's PICDEM_4), its centre's x
 *  and its top's y: its LEDs, its buttons, its potentiometers; and its LCD's glass, blank (its driver U3 not modelled). */
export const PICDEM4_PLACES = [
  ...LEDS.map(([, part, x]) => place('led', part, x, 380, 34, 34)),
  ...BUTTONS.map(([, part, x]) => place('btn', part, x, 988, 64, 64)),
  ...POTS.map(([, part, x, y]) => place('pot', part, x, y - 40, 80, 80)),
  place('lcd', 'LCD1', 1241.5, 102, 513, 184),
];

// (the 14-pin chips, in the socket U5)
const U5_14 = ['PIC16F676', 'PIC16F630', 'PIC16F684'];
/** The board's drawing: its SVG's body, PICDEM4_ART's size; `chip` the device in its socket: U7, or U5, an 8-pin one in its upper pins. */
export function picdem4Art(chip = 'PIC16F628A') {
  const small = /^PIC12/.test(chip), inU5 = small || U5_14.includes(chip);
  const rect = (x, y, w, h, fill, rx = 0, edge = null) => `<rect x="${+x}" y="${+y}" width="${+w}" height="${+h}" rx="${+rx}" fill="${fill ? C[fill] : 'none'}"${edge ? ` stroke="${C[edge]}" stroke-width="3"` : ''}/>`;
  const disc = (x, y, r, fill, edge = null) => `<circle cx="${+x}" cy="${+y}" r="${+r}" fill="${fill ? C[fill] : 'none'}"${edge ? ` stroke="${C[edge]}" stroke-width="3"` : ''}/>`;
  const line = (d, colour, width) => `<path d="${esc(d)}" fill="none" stroke="${C[colour]}" stroke-width="${+width}"/>`;
  const silk = (x, y, t, size = 14, anchor = 'middle', rotate = false) => svgText(x, y, t, { size, fill: C.silk, anchor, rotate });
  const names = (l) => l.map((a) => silk(...a)).join('');
  const part = (name, body) => `<g data-part="${esc(name)}">${body}</g>`;
  const each = (n, f) => Array.from({ length: n }, (_, k) => f(k)).join('');
  const hole = (x, y) => disc(x, y, 7, 'gold') + disc(x, y, 4, 'black');
  // n holes from (x, y), down or across
  const holes = (n, x, y, down = true) => each(n, (k) => hole(x + (down ? 0 : k * PITCH), y + (down ? k * PITCH : 0)));
  // a box of a length and a thickness around its middle, down or across; a part's two leads
  const box = (x, y, len, thick, down, fill, edge, rx = 6) => (down ? rect(x - thick / 2, y - len / 2, thick, len, fill, rx, edge) : rect(x - len / 2, y - thick / 2, len, thick, fill, rx, edge));
  const lead = (x, y, len, down) => (down ? line(`M${x},${y - len / 2}v${len}`, 'metal', 4) : line(`M${x - len / 2},${y}h${len}`, 'metal', 4));
  const resistor = (name, x, y, down = true) => part(name, lead(x, y, 92, down) + box(x, y, 52, 20, down, 'body', 'silk')
    + [-14, 0, 14].map((d) => box(x + (down ? 0 : d), y + (down ? d : 0), 5, 18, down, 'chip', null, 0)).join(''));
  const cap = (name, x, y, down = true) => part(name, lead(x, y, 60, down) + box(x, y, 34, 22, down, 'cap', null, 11));
  const diode = (name, x, y, fill) => part(name, lead(x, y, 84, false) + box(x, y, 44, 18, false, fill, 'silk', 3));
  // (a surface-mounted resistor)
  const smd = (name, x, y, down) => part(name, box(x, y, 20, 10, down, 'metal', null, 1) + box(x, y, 12, 10, down, 'chip', null, 0));
  const electrolytic = (name, x, y) => part(name, disc(x, y, 48, 'black', 'silk') + disc(x, y, 34, 'metal'));
  // a part not fitted: its outline between its two holes
  const empty = (name, x, y, len = 46, thick = 22, gap = 48) => part(name, box(x, y, len, thick, true, null, 'silk', 0) + hole(x, y - gap) + hole(x, y + gap));
  const frame = (x0, y0, x1, y1) => rect(x0, y0, x1 - x0, y1 - y0, null, 0, 'silk');
  // pins of a header, its jumper on two of them (`on` the first's number, null none)
  const header = (name, n, x, y, down, on) => part(name, rect(x - 11, y - 11, down ? 22 : (n - 1) * PITCH + 22, down ? (n - 1) * PITCH + 22 : 22, 'chip', 3, 'silk')
    + each(n, (k) => disc(x + (down ? 0 : k * PITCH), y + (down ? k * PITCH : 0), 4, 'gold'))
    + (on == null ? '' : rect(x - 10 + (down ? 0 : on * PITCH), y - 10 + (down ? on * PITCH : 0), down ? 20 : PITCH + 20, down ? PITCH + 20 : 20, 'black', 3)
      + line(down ? `M${x},${y + on * PITCH}v${PITCH}` : `M${x + on * PITCH},${y}h${PITCH}`, 'metal', 4)));
  // a DIP seen from above, its notch up: n legs a side, a pitch apart from y, 0.3 inch from side to side
  const SIDE = 36.5;
  const socket = (name, x, y, n) => part(name, rect(x - SIDE - 11, y - 14, 2 * SIDE + 22, (n - 1) * PITCH + 28, 'black', 2) + rect(x - 18, y + 10, 36, (n - 1) * PITCH - 20, 'pcb')
    + [-SIDE, SIDE].map((dx) => each(n, (k) => disc(x + dx, y + k * PITCH, 9, 'gold') + disc(x + dx, y + k * PITCH, 4, 'black'))).join(''));
  const dip = (name, x, y, n, lines, size = 18) => part(name, [-SIDE, SIDE].map((dx) => each(n, (k) => rect(x + dx - 9, y + k * PITCH - 6, 18, 12, 'metal', 2))).join('')
    + rect(x - SIDE + 8, y - 13, 2 * SIDE - 16, (n - 1) * PITCH + 26, 'chip', 3) + disc(x, y - 13, 6, 'black')
    + lines.map((t, i) => svgText(x + (i - (lines.length - 1) / 2) * 19 + 5, y + ((n - 1) * PITCH) / 2, t, { size, fill: C.metal, rotate: true })).join(''));
  const pads = (x, y, w, n, step) => each(n, (k) => rect(x, y + k * step, w, step / 2, 'gold'));
  const [jx, jy] = RB0, row = (k) => jy + k * PITCH, col = (k) => jx + k * PITCH;

  return `<g transform="scale(${K}) translate(${-X0} ${-Y0})">`
    + rect(0, 0, 1577, 1091, 'pcb', 3, 'edge')
    // (a few of its traces)
    + ['M260,640v60l40,40v180', 'M330,820l-60,60h-80', 'M590,640v160l-25,25v110', 'M700,930l-40,40v20', 'M930,640v240l20,20h20', 'M920,520l40,-40v-40', 'M1045,960h40l15,-15', 'M1560,960v80'].map((d) => line(d, 'trace', 4)).join('')
    // the power: the jack J1, the battery's clip J2, the bridge CR1, the regulator VR1, the power LED
    + part('J1', rect(-18, 167, 34, 88, 'black', 4) + rect(16, 175, 88, 72, 'chip', 8) + rect(104, 184, 12, 54, 'metal', 3)) + names([[78, 122, '+9V IN', 24], [82, 150, '(–)–●–+', 16], [16, 272, 'J1']])
    + part('J2', rect(136, 5, 255, 131, 'metalEdge', 65, 'silk') + disc(201, 71, 33, 'metal') + disc(201, 71, 15, 'metalEdge') + disc(262, 71, 12, 'black') + disc(323, 71, 36, 'metal') + disc(323, 71, 19, 'metalEdge'))
    + names([[143, 18, 'J2'], [263, 156, '9V BATTERY', 18], [384, 22, '+', 22]])
    + part('CR1', disc(186, 204, 45, 'chip', 'silk')) + silk(136, 262, 'CR1')
    + part('VR1', rect(21, 307, 66, 97, 'metal', 2, 'silk') + disc(52, 356, 25, 'black') + rect(87, 307, 86, 97, 'chip') + each(3, (k) => rect(173, 326 + k * PITCH, 48, 10, 'metal', 2))) + silk(130, 299, 'VR1')
    + diode('CR2', 296, 184, 'led') + diode('D1', 312, 206, 'chip') + diode('D2', 290, 229, 'chip') + cap('C1', 292, 264, false) + electrolytic('C3', 294, 327) + electrolytic('C2', 294, 429)
    + names([[298, 174, 'CR2', 12], [371, 211, 'D1'], [351, 234, 'D2'], [236, 269, 'C1'], [355, 292, 'C3'], [355, 394, 'C2']])
    + resistor('R7', 384, 158, false) + silk(384, 189, 'R7') + part('D3', disc(423, 58, 17, 'power')) + names([[432, 30, 'POWER', 16], [423, 92, 'D3']])
    // the supercapacitor C5, its transistor and its jumpers
    + frame(462, 5, 716, 201) + resistor('R17', 559, 24, false) + resistor('R16', 559, 57, false) + resistor('R11', 559, 90, false) + names([[488, 29, 'R17'], [488, 62, 'R16'], [488, 95, 'R11'], [501, 125, 'HR_GND', 16], [501, 154, 'HR_5V', 16]])
    + header('J3', 2, 554, 119, false, 0) + header('J4', 2, 554, 148, false, 0) + header('J23', 2, 554, 177, false, null) + names([[604, 124, 'J3'], [604, 153, 'J4'], [603, 182, 'J23', 11]])
    + header('J28', 2, 641, 33, true, null) + part('Q1', disc(685, 42, 22, 'black', 'silk')) + part('C5', rect(626, 78, 74, 98, null, 12, 'silk') + rect(640, 86, 46, 84, 'black', 4)) + silk(660, 194, '"SUPERCAP"', 16)
    // the LCD's driver U3, the potentiometers and their jumpers
    + frame(726, 5, 907, 136) + resistor('R19', 745, 75) + cap('C18', 772, 89) + cap('C19', 891, 89) + part('U3', rect(796, 45, 72, 74, 'gold', 2) + rect(801, 50, 62, 64, 'chip', 3)) + names([[842, 131, 'I/O Expander', 12], [752, 26, 'R19', 12], [764, 131, 'C18', 11], [886, 48, 'C19', 12]])
    + smd('R35', 772, 24, true) + smd('R36', 990, 12, false) + part('Q3', rect(805, 9, 20, 12, 'chip', 2) + [[808, 3], [820, 3], [814, 21]].map(([x, y]) => rect(x - 2, y, 5, 6, 'metal')).join('')) + names([[789, 38, 'R35', 10], [798, 19, 'Q3', 10, 'end']])
    + frame(726, 142, 907, 486)
    + [['J24', 759, 160], ['J25', 850, 160], ['J26', 759, 450], ['J27', 850, 450]].map(([n, x, y]) => header(n, 2, x, y, false, 0) + silk(x + 47, y + 5, n, 10)).join('')
    + POTS.map(([pin, name, x, y]) => part(name, rect(x - 39, y + 20, 78, 34, 'silk') + disc(x, y, 40, 'pot', 'silk')) + silk(x, y - 42, name, 12) + silk(x, y + 71, `${pin} POT`, 15)).join('') + silk(817, 480, 'Comparator Pots', 15)
    // the LCD: the holes for another kind over it (LCD's and J29's), its module, its glass, its pins
    + part('LCD2', each(15, (k) => hole(1037 + k * 17.4, 15))) + part('J29', holes(6, 838, 15, false)) + names([[1380, 22, 'LCD DISPLAY', 17], [1525, 24, 'LCD1'], [979, 30, 'J29', 10], [1010, 30, 'R36', 10]])
    + frame(917, 32, 1546, 324) + part('LCD1', rect(921, 38, 622, 282, 'lcdPcb', 2) + [[921, 1], [1543, 0]].map(([x, right]) => `<path d="M${x},141a24,24 0 0 ${right} 0,48z" fill="${C.gold}"/><path d="M${x},152a13,13 0 0 ${right} 0,26z" fill="${C.pcb}"/>`).join('') + rect(970, 42, 543, 28, 'metal', 2) + rect(976, 72, 531, 222, 'lcdFrame', 3) + rect(985, 82, 513, 204, 'lcd', 2) + each(16, (k) => disc(950 + k * PITCH, 308, 8, 'metal')))
    // the LEDs' names, resistors and jumpers (the LEDs themselves are the bench's, drawn with their state)
    + LEDS.map(([name, , x]) => silk(x, 364, name, 18)).join('') + LED_R.map(([name, x]) => resistor(name, x, 404) + silk(x, 344, name, 12)).join('')
    + header('J21', 2, 1160, 476, false, 0) + header('J22', 2, 1315, 476, false, 0) + names([[1130, 481, 'J21'], [1371, 481, 'J22'], [1251, 482, 'LED\'s', 18]])
    // the LIN's part, not fitted but its RX's and TX's jumpers
    + frame(394, 209, 716, 463)
    + [['R21', 430], ['R23', 518], ['R22', 621], ['R24', 653]].map(([n, x]) => empty(n, x, 290)).join('') + [['D4', 459], ['D5', 488], ['D6', 544], ['D7', 593]].map(([n, x]) => empty(n, x, 290) + rect(x - 10, 268, 20, 10, 'silk')).join('') + empty('C20', 682, 280, 38, 14, 38)
    + ['R21', 'D4', 'D5', 'R23', 'D6', 'D7', 'R22', 'R24', 'C20'].map((n, k) => silk([430, 459, 488, 518, 546, 593, 621, 653, 684][k], 230, n, 11)).join('')
    + part('U6', pads(466, 370, 12, 4, 13) + pads(506, 370, 12, 4, 13) + frame(480, 367, 504, 420)) + empty('C21', 430, 393, 36, 14, 34) + part('J17', holes(2, 479, 439, false)) + names([[520, 364, 'U6', 12], [451, 398, 'C21', 11], [457, 444, 'J17', 11], [414, 457, 'LIN', 16]])
    + part('J16', holes(3, 551, 376)) + header('J18', 3, 583, 376, true, 0) + header('J19', 3, 665, 376, true, 0) + part('J20', holes(2, 697, 376))
    + names([[551, 361, 'J16', 11], [583, 361, 'J18', 11], [665, 361, 'J19', 11], [697, 361, 'J20', 11], [624, 381, 'PIC16', 16], [624, 430, 'PIC18', 16], [549, 456, 'PWR', 16], [585, 456, 'TX', 16], [664, 456, 'RX', 16], [698, 428, 'PIC', 14], [698, 445, 'INT.', 14]])
    // the motor's part, not fitted
    + line('M570,475V636H294V518L337,475Z', 'silk', 3) + part('U4', rect(345, 538, 170, 44, null, 0, 'silk') + holes(7, 357, 524, false) + holes(7, 357, 596, false)) + empty('C11', 321, 560, 36, 14, 34)
    + part('J11', holes(3, 401, 494, false)) + part('J12', holes(6, 551, 494)) + part('J13', holes(3, 401, 620, false))
    + names([[367, 500, 'PWR', 15], [501, 497, 'MOTOR', 16], [369, 626, 'GND', 15], [332, 542, 'U4', 12], [318, 614, 'C11', 12], [532, 555, 'LOAD & PWR', 13, 'middle', true], [493, 626, 'J13', 12]])
    // the clocks: the canned oscillator's socket Y1, the resonator's and the RC's, Timer1's crystal Y2
    + part('Y1', rect(583, 492, 194, 122, null, 10, 'silk') + rect(593, 503, 172, 101, 'black', 2) + rect(618, 534, 122, 38, 'pcb') + [517, 590].map((y) => each(7, (k) => disc(606 + k * PITCH, y, 9, k % 6 ? 'chip' : 'gold') + disc(606 + k * PITCH, y, 4, 'black'))).join('')) + names([[590, 487, 'Y1'], [662, 484, 'CANNED OSC', 16]])
    + frame(610, 621, 803, 791) + part('Y3', rect(663, 644, 107, 46, null, 23, 'silk') + holes(3, 692, 667, false)) + resistor('R20', 640, 722) + header('J14', 2, 677, 718, true, 0) + cap('C15', 712, 742) + empty('C16', 746, 742, 38, 14, 34)
    + names([[706, 639, 'XTAL / RES / EXTRC', 16], [640, 664, 'R20', 12], [785, 672, 'Y3'], [672, 783, 'RC', 16], [667, 703, 'J14', 11], [720, 786, 'C15', 11], [772, 747, 'C16', 12]])
    + frame(610, 803, 803, 919) + header('J7', 2, 641, 859, false, 0) + header('J9', 2, 641, 888, false, 0) + part('Y2', line('M694,863h26M694,875h26', 'metal', 4) + rect(718, 856, 72, 26, 'metal', 5, 'metalEdge')) + cap('C13', 726, 836, false) + cap('C12', 726, 902, false)
    + names([[706, 820, 'REAL TIME CLOCK', 15], [622, 847, 'J7', 11], [623, 908, 'J9', 11], [657, 915, 'ON/OFF', 13], [779, 841, 'C13', 12], [779, 912, 'C12', 12]])
    // the sockets: the device in the PIC16's of 18 pins, the others empty
    + socket('U5', 413, 703, 7) + (inU5 ? socket('U7', 522, 680, 9) + dip(small ? 'U5-8' : 'U5-14', 413, 703, small ? 4 : 7, [chip], small ? 15 : 18) : dip('U7', 522, 680, 9, [chip])) + rect(478, 671, 88, 212, null, 2, 'silk') + socket('U8', 854, 682, 9)
    + names([[412, 684, 'U5'], [524, 661, 'U7'], [854, 663, 'U8'], [413, 885, 'PIC 16', 16], [413, 904, '8/14 PIN', 16], [521, 904, 'PIC 16', 16], [521, 923, '18 PIN', 16], [854, 913, 'PIC 18', 16], [854, 932, '18 PIN', 16]])
    + cap('C17', 352, 732) + cap('C22', 588, 813) + cap('C23', 915, 815) + names([[351, 787, 'C17'], [588, 773, 'C22'], [916, 775, 'C23']])
    // the RS-232: its connector J6, its level shifter U2; the debugger's jack J5
    + part('J6', rect(-48, 571, 60, 166, 'metal', 14, 'metalEdge') + rect(-6, 511, 139, 287, 'black', 3) + [518, 746].map((y) => rect(-46, y, 40, 44, 'metal', 4, 'metalEdge') + rect(52, y + 4, 46, 34, 'metal', 4)).join('')) + names([[20, 504, 'J6'], [60, 818, 'RS-232', 18]])
    + dip('U2', 218, 566, 9, ['LT1280ACN']) + silk(222, 547, 'U2') + resistor('R18', 217, 516, false) + cap('C9', 121, 465, false) + cap('C10', 121, 491, false) + cap('C8', 155, 585) + cap('C7', 277, 622) + cap('C14', 219, 795, false)
    + names([[215, 500, 'R18'], [68, 470, 'C9'], [64, 496, 'C10'], [155, 632, 'C8'], [278, 582, 'C7'], [166, 806, 'C14']])
    + part('J5', rect(-24, 825, 197, 127, 'black', 2, 'silk') + rect(4, 848, 96, 78, 'chip') + each(6, (k) => rect(8, 858 + k * 11, 92, 5, 'metal'))) + names([[190, 838, 'J5'], [195, 892, 'ICD', 17]])
    // the buttons' names and their resistors (the buttons are the bench's)
    + BUTTONS.map(([name, s, x]) => silk(x, 973, s) + silk(x, 1076, name, 18)).join('')
    + cap('C4', 170, 1029) + [['R1', 205], ['R8', 236], ['R9', 381], ['R2', 411], ['R3', 556], ['R10', 585]].map(([n, x], k) => resistor(n, x, 1018) + silk(x + (k % 2 ? 5 : -3), 966, n, 13)).join('') + silk(171, 990, 'C4', 13)
    // the pull-ups of the LCD's lines, the contrast's holes, the ports' holes PORTA and PORTB
    + resistor('R5', 852, 563) + resistor('R6', 903, 563) + names([[830, 568, 'R5', 12], [881, 568, 'R6', 12]])
    + part('R4', disc(981, 547, 40, null, 'silk') + rect(941, 575, 77, 24, 'pcb', 0, 'silk') + holes(3, 956, 587, false)) + names([[981, 502, 'R4', 12], [979, 622, 'CONTRAST', 16]])
    + part('PORTA', rect(969, 674, 24, 194, null, 0, 'silk') + holes(8, 981, 686)) + part('PORTB', rect(993, 674, 24, 194, null, 0, 'silk') + holes(8, 1005, 686)) + each(8, (k) => silk(957, 691 + k * PITCH, String(k), 15))
    + names([[979, 668, 'RA1', 12], [1007, 668, 'RB1', 12], [987, 902, 'PORTA', 15, 'middle', true], [1011, 902, 'PORTB', 15, 'middle', true]])
    // the EEPROM's part, not fitted; the LCD's lines' jumpers
    + frame(750, 941, 953, 1085) + part('U1', rect(787, 958, 43, 97, null, 0, 'silk') + holes(4, 772, 970) + holes(4, 845, 970)) + empty('C6', 868, 1006, 40, 14, 36) + empty('R13', 893, 1006, 48, 20, 42) + empty('R14', 924, 1006, 48, 20, 42)
    + names([[809, 955, 'U1', 12], [866, 960, 'C6', 11], [891, 1072, 'R13', 12], [926, 1072, 'R14', 12], [808, 1077, 'EEPROM', 17]])
    + header('J8', 3, 1011, 985, true, 0) + header('J10', 3, 1095, 985, true, 0) + names([[1012, 969, 'J8'], [1096, 969, 'J10'], ...[['RB4', 'PIC16', 'RB1'], ['CLK', '', 'DATA'], ['RB5', 'PIC18', 'RB2']].flatMap(([l, m, r], k) => [[978, 991 + k * PITCH, l, 16], ...(m ? [[1053, 991 + k * PITCH, m, 16]] : []), [1132, 991 + k * PITCH, r, 16]])])
    // the prototype area: J15, one hole for each of the device's pins, and 17 columns, a footprint of 28 pads in its corner
    + frame(1095, 514, 1534, 951) + line('M1119,514V951M1316,951V706H1509V951', 'silk', 3)
    + part('J15', holes(18, jx, jy)) + part('PROTO', each(17 * 18, (i) => { const c = 1 + (i % 17), k = Math.floor(i / 17); return c > 9 && c < 16 && k > 8 && k < 17 ? '' : hole(col(c), row(k)); }))
    + part('SOIC', pads(1351, 747, 42, 14, 12) + pads(1434, 747, 42, 14, 12) + frame(1400, 742, 1427, 911))
    + J15.map((name, k) => silk(1086, row(k) + 6, { RA6: 'OSC2', RA7: 'OSC1', '5V': '+5V' }[name] ?? name, 17, 'end')).join('') + names([[1107, 505, 'J15', 12], [1380, 507, 'PROTOTYPE AREA', 16]])
    + ['+5V', 'GND', '+5V', 'GND'].map((t, k) => line(`M1534,${row(4 * k) - 8}H1546V${row(4 * k + 3) + 8}H1534`, 'silk', 3) + silk(1564, (row(4 * k) + row(4 * k + 3)) / 2, t, 18, 'middle', true)).join('')
    + part('+5V', disc(col(17), row(11), 13, 'led')) + part('GND', disc(col(17), row(15), 13, 'black'))
    + silk(1342, 1078, 'PICDEM 4 DEMO BOARD ©2003', 28)
    + '</g>';
}
