// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 2 Plus (#5506): Silinx's own drawing of Microchip's red board of 2002 ("PICDEM 2 PLUS DEMO BOARD (c)2002"),
// top view, for the circuit's bench: its parts' places, sizes, colours and silkscreen names measured on a photograph of
// it, checked against its user's guide's parts layout (DS51275B, figure A-1). Its coordinates here are the photograph's
// pixels, 23.1 of them the 0.1 inch of its sockets' pitch, the board about 6.5 x 4.5 inches; drawn at half that. From its
// left edge, over it, its connectors (the 9 V jack J2, the RS-232 J1, the debugger's J5); the battery's clip J8; the
// oscillator Y2; the 18 and 28-pin sockets empty, the PIC16F877A in the 40-pin one (U1); the LEDs RB3 to RB0 beside
// their jumper J6; the LCD; the potentiometer RA0 (R16); the ports' headers RA to RE; the buttons RESET (S1), RA4 (S2)
// and RB0 (S3); the buzzer P1; the prototype area. R20 (CONTRAST), Y1, C4 and C5 are not fitted.
// Microchip's logo and name, on the real board by S3, are left out: a trademark; the board's own name is there.
// Its colours are the stylesheet's (web/css/system-editor.css, --p2p-*).
import { svgText } from './emulator-pcb.js';
import { esc } from './dom.js';

const C = Object.fromEntries(['pcb', 'edge', 'trace', 'metal', 'metal-edge', 'black', 'chip', 'gold', 'silk', 'lcd', 'lcd-frame', 'lcd-pcb', 'body', 'cap', 'led', 'power', 'pot'].map((k) => [k.replace(/-(\w)/g, (_, c) => c.toUpperCase()), `var(--p2p-${k})`]));
// the drawing's top left on the photograph, its scale
const X0 = 28, Y0 = 196, K = 0.5, PITCH = 23.1;

/** The drawing's size, its pitch (0.1 inch) and its pin 1's place (the RA header's 0), in pixels. */
export const PICDEM_ART = { w: 783, h: 520, pitch: PITCH * K, pin1: [(1037.7 - X0) * K, (768 - Y0) * K] };
/** The ports' headers' holes: { RA0: [dx, dy], … } in pitches from RA0. (RA, RB, RC and RD one pitch apart, on the
 *  circuit's grid; the board's 0.12 to 0.13 inch.) The prototype area's nearest +5V and GND holes. */
export const PICDEM_HOLES = {
  ...Object.fromEntries([['RA', 6], ['RB', 8], ['RC', 8], ['RD', 8]].flatMap(([port, n], c) => Array.from({ length: n }, (_, k) => [`${port}${k}`, [c, k]]))),
  RE0: [3, -4], RE1: [3, -3], RE2: [3, -2],
  '5V': [6, -8], GND: [6, -2],
};
const LEDS = [['RB3', 'D5', 640], ['RB2', 'D4', 698], ['RB1', 'D3', 755], ['RB0', 'D2', 811]];
const BUTTONS = [['RESET', 'S1', 628], ['RA4', 'S2', 790], ['RB0', 'S3', 952]];
const place = (kind, part, cx, y, w, h) => ({ kind, part, x: (cx - X0) * K, y: (y - Y0) * K, w: w * K, h: h * K });
/** The board's parts that show or take something, each by its schematic's name (silinx-pic24's PICDEM_2_PLUS), its
 *  centre's x and its top's y: its LEDs, its buttons, its LCD's glass, its potentiometer, its buzzer. */
export const PICDEM_PLACES = [
  ...LEDS.map(([, part, x]) => place('led', part, x, 247, 34, 34)),
  ...BUTTONS.map(([, part, x]) => place('btn', part, x, 1117, 62, 62)),
  place('lcd', 'LCD1', 1243.5, 318, 573, 167),
  place('pot', 'R16', 1031, 611, 84, 84),
  place('buzzer', 'P1', 385, 1000, 220, 220),
];

/** The arrow on the potentiometer R16's knob, as a path in the drawing's pixels: `share` its turn, 0 to 1, 270 degrees in
 *  all, half way up. (Its real travel, and which end is 5 V, are in none of the board's documents.) */
export function picdemPotArrow(share) {
  const { x, y, h } = PICDEM_PLACES.find((q) => q.kind === 'pot'), a = ((share - 0.5) * 270 * Math.PI) / 180;
  const at = (dx, dy) => `${(x + dx * Math.cos(a) - dy * Math.sin(a)).toFixed(2)},${(y + h / 2 + dx * Math.sin(a) + dy * Math.cos(a)).toFixed(2)}`;
  return `M${at(0, 14)}L${at(0, -16)}M${at(-7, -7)}L${at(0, -16)}L${at(7, -7)}`;
}

/** The board's drawing: its SVG's body, PICDEM_ART's size. */
export function picdemArt() {
  const rect = (x, y, w, h, fill, rx = 0, edge = null) => `<rect x="${+x}" y="${+y}" width="${+w}" height="${+h}" rx="${+rx}" fill="${fill ? C[fill] : 'none'}"${edge ? ` stroke="${C[edge]}" stroke-width="3"` : ''}/>`;
  const disc = (x, y, r, fill, edge = null) => `<circle cx="${+x}" cy="${+y}" r="${+r}" fill="${fill ? C[fill] : 'none'}"${edge ? ` stroke="${C[edge]}" stroke-width="3"` : ''}/>`;
  const line = (d, colour, width) => `<path d="${esc(d)}" fill="none" stroke="${C[colour]}" stroke-width="${+width}"/>`;
  const silk = (x, y, t, size = 15, anchor = 'middle', rotate = false) => svgText(x, y, t, { size, fill: C.silk, anchor, rotate });
  const part = (name, body) => `<g data-part="${esc(name)}">${body}</g>`;
  const each = (n, f) => Array.from({ length: n }, (_, k) => f(k)).join('');
  const hole = (x, y) => disc(x, y, 7, 'metal') + disc(x, y, 4, 'black');
  // a part with two leads, across (its centre) or down: a resistor (its bands), a ceramic capacitor, a diode; its name
  const lead = (x, y, len, down) => (down ? line(`M${x},${y - len / 2}v${len}`, 'metal', 4) : line(`M${x - len / 2},${y}h${len}`, 'metal', 4));
  const box = (x, y, len, thick, down, fill, edge) => (down ? rect(x - thick / 2, y - len / 2, thick, len, fill, 6, edge) : rect(x - len / 2, y - thick / 2, len, thick, fill, 6, edge));
  const resistor = (name, x, y, down, nx, ny) => part(name, lead(x, y, 92, down) + box(x, y, 52, 20, down, 'body', 'silk')
    + [-14, 0, 14].map((d) => box(x + (down ? 0 : d), y + (down ? d : 0), 5, 18, down, 'chip')).join('')) + silk(nx, ny, name, 14, 'middle', down);
  const cap = (name, x, y, down, nx, ny, turned = down) => part(name, lead(x, y, 84, down) + box(x, y, 32, 22, down, 'cap')) + silk(nx, ny, name, 14, 'middle', turned);
  const electrolytic = (name, x, y, nx, ny) => part(name, disc(x, y, 45, 'black', 'silk') + disc(x, y, 30, 'metal')) + silk(nx, ny, name, 14);
  // a DIP seen from above: its legs or its socket's holes, n a side, a pitch apart from y
  const dip = (x0, x1, y, n, fill) => each(n, (k) => [x0, x1].map((x) => (fill === 'socket' ? disc(x, y + k * PITCH, 9, 'gold') + disc(x, y + k * PITCH, 4, 'black') : rect(x - 9, y + k * PITCH - 6, 18, 12, 'metal', 2))).join(''));
  const chip = (name, x0, x1, y, n, lines) => {
    const mid = (x0 + x1) / 2, cy = y + ((n - 1) * PITCH) / 2;
    return part(name, dip(x0, x1, y, n, 'legs') + rect(x0 + 8, y - 12, x1 - x0 - 16, (n - 1) * PITCH + 24, 'chip', 3) + disc(mid, y - 12, 6, 'black')
      + lines.map((t, i) => svgText(mid + (i - (lines.length - 1) / 2) * 19 + 5, cy, t, { size: n > 10 ? 22 : 13, fill: C.metal, rotate: true })).join(''));
  };
  const socket = (name, x0, x1, y, n) => part(name, rect(x0 - 11, y - 13, x1 - x0 + 22, (n - 1) * PITCH + 26, 'black', 2) + rect(x0 + 18, y + 10, x1 - x0 - 36, (n - 1) * PITCH - 20, 'pcb') + dip(x0, x1, y, n, 'socket'))
    + silk((x0 + x1) / 2, y + (n - 1) * PITCH + 40, `${2 * n} PIN`, 19);
  const jumper = (name, x, y, down, nx, ny) => part(name, box(x, y, 50, 24, down, 'black', 'silk') + disc(x - (down ? 0 : 9), y - (down ? 9 : 0), 4, 'gold') + disc(x + (down ? 0 : 9), y + (down ? 9 : 0), 4, 'gold')) + silk(nx, ny, name, 19);
  // a TO-220 lying down, its tab's screw on the left, its n leads on the right
  const to220 = (name, x, y, w, n, lines) => part(name, rect(x, y, 62, 94, 'metal', 2, 'silk') + disc(x + 30, y + 48, 27, 'black') + rect(x + 62, y, w - 62, 94, 'chip')
    + each(n, (k) => rect(x + w, y + 47 + (k - (n - 1) / 2) * (n > 3 ? 18 : 25) - 5, 58, 10, 'metal', 2)) + lines.map((t, i) => svgText(x + 90 + i * 19, y + 47, t, { size: 13, fill: C.metal, rotate: true })).join(''));
  // the ports' headers, where the circuit's pins are
  const at = (name) => { const [dx, dy] = PICDEM_HOLES[name]; return [PICDEM_ART.pin1[0] / K + X0 + dx * PITCH, 768 + dy * PITCH]; };
  const header = (port, n) => {
    const [x, y] = at(`${port}0`);
    return part(port, rect(x - 10.5, y - 13, 21, (n - 1) * PITCH + 26, 'black', 0, 'silk') + each(n, (k) => disc(x, y + k * PITCH, 5, 'metal') + disc(x, y + k * PITCH, 3, 'black')));
  };
  const [ra] = at('RA0'), [rd] = at('RD0');

  return `<g transform="scale(${K}) translate(${-X0} ${-Y0})">`
    + rect(90, 200, 1500, 1032, 'pcb', 4, 'edge')
    // (a few of its traces)
    + ['M130,405v30l25,18h90l30,-25h100', 'M425,335v45l35,25', 'M600,257h210', 'M370,770h120l30,-60', 'M370,820h420', 'M370,845h420', 'M275,955h210l15,-15h290', 'M735,900h60', 'M890,405h30', 'M850,557h230l25,20'].map((d) => line(d, 'trace', 4)).join('')
    // the power: the jack J2, the battery's clip J8, the bridge CR1, the regulator U8
    + part('J2', rect(78, 320, 140, 84, 'black', 4) + rect(200, 330, 18, 60, 'metal', 6)) + silk(158, 283, '+9V IN', 21) + silk(158, 310, '(–)–●–+', 16) + silk(146, 428, 'J2', 19)
    + part('J8', rect(243, 208, 245, 127, 'metalEdge', 62, 'silk') + disc(303, 270, 33, 'metal') + disc(303, 270, 14, 'black') + disc(363, 271, 14, 'black') + disc(420, 270, 36, 'metal') + disc(420, 270, 18, 'metalEdge'))
    + silk(238, 231, 'J8', 15) + silk(372, 371, '9V BATTERY', 20) + silk(500, 278, '+', 34)
    + part('CR1', disc(308, 430, 44, 'chip', 'silk')) + silk(295, 387, 'CR1') + part('CR2', lead(411, 404, 94) + box(411, 404, 48, 18, false, 'led', 'silk')) + silk(413, 388, 'CR2')
    + to220('U8', 100, 472, 145, 3, ['LM340T5', '7805']) + silk(123, 467, 'U8', 14)
    + cap('C16', 244, 412, true, 226, 414) + electrolytic('C18', 375, 517, 376, 466) + electrolytic('C17', 300, 610, 366, 612)
    // the power LED, the four LEDs' names (the LEDs themselves are the bench's, drawn with their state), their jumper
    + silk(537, 249, 'PWR', 18) + part('D1', disc(538, 274, 17, 'power')) + silk(538, 310, 'D1', 13)
    + jumper('J6', 588, 237, true, 588, 283) + LEDS.map(([name, , x]) => silk(x, 239, name, 18)).join('')
    + LEDS.map(([, , x], k) => resistor(`R${24 - k}`, x, 357, true, x - 18, 357)).join('') + resistor('R6', 857, 357, true, 844, 388) + resistor('R5', 887, 357, true, 874, 390)
    + resistor('R15', 502, 357, false, 502, 339) + resistor('R4', 525, 403, false, 525, 385)
    // the clock: the oscillator Y2, its RC's jumper J7; the crystal's footprints Y1, C4 and C5
    + part('Y2', rect(537, 436, 186, 114, 'metalEdge', 6, 'silk') + rect(550, 448, 160, 88, 'metal', 6) + svgText(630, 487, '4.000', { size: 20, fill: C.chip }) + svgText(630, 510, 'MHz', { size: 20, fill: C.chip })) + silk(715, 430, 'Y2', 19)
    + jumper('J7', 480, 457, true, 451, 442) + cap('C3', 515, 470, true, 524, 527) + silk(424, 470, 'C4', 14) + silk(424, 591, 'C5', 14)
    + part('Y1', rect(458, 502, 45, 101, null, 22, 'silk') + [530, 553, 577].map((y) => hole(480, y)).join('') + [462, 530, 577, 645].map((y) => hole(440, y)).join(''))
    // the LCD: its white frame, its module, its glass (its rows the bench's); the contrast's footprint R20
    + part('LCD1', rect(920, 212, 650, 330, 'silk') + rect(945, 238, 597, 274, 'pcb', 0, 'black') + rect(953, 243, 583, 72, 'lcdPcb') + rect(1078, 234, 246, 22, 'metal') + each(15, (k) => rect(1084 + k * 16, 236, 9, 18, 'gold', 3))
      + rect(1172, 272, 140, 42, 'black') + rect(955, 316, 577, 171, 'lcdFrame') + rect(972, 332, 545, 142, 'lcd') + rect(953, 487, 583, 22, 'lcdPcb'))
    + part('R20', disc(858, 462, 38, null, 'silk') + rect(822, 486, 73, 24, 'pcb', 0, 'silk') + [835, 858, 881].map((x) => hole(x, 499)).join('')) + silk(801, 442, 'R20', 17) + silk(858, 533, 'CONTRAST', 18)
    // the sockets: the 18 and the 28-pin empty, the device in the 40-pin one
    + socket('U6', 525, 595, 596, 9) + socket('U2', 665, 734, 596, 14) + silk(525, 574, 'U6', 14) + silk(685, 574, 'U2', 14)
    + rect(790, 575, 167, 480, 'black', 2) + chip('U1', 803, 943, 596, 20, ['PIC16F877A']) + silk(824, 568, 'U1', 14) + silk(874, 1079, '40 PIN', 19)
    // the RS-232: its connector J1, its level shifter U3; the serial EEPROM U4; Timer1's crystal Y3; the I2C's pull-ups
    + part('J1', rect(32, 670, 62, 145, 'metal', 14, 'metalEdge') + rect(84, 602, 121, 284, 'black', 3) + [608, 838].map((y) => rect(42, y, 48, 44, 'metal', 4, 'metalEdge') + rect(130, y + 4, 46, 34, 'metal', 4)).join(''))
    + silk(187, 599, 'J1', 19) + silk(226, 826, 'RS-232', 21, 'middle', true)
    + chip('U3', 296, 367, 729, 8, ['MAX232A']) + silk(295, 711, 'U3', 14) + chip('U4', 410, 482, 727, 4, ['24LC256']) + silk(407, 711, 'U4', 14)
    + resistor('R14', 220, 646, true, 243, 612) + cap('C11', 333, 690, false, 365, 676) + cap('C10', 443, 688, false, 443, 670) + cap('C12', 252, 692, true, 279, 698)
    + cap('C13', 252, 783, true, 236, 778) + cap('C15', 275, 828, true, 257, 850) + cap('C14', 333, 922, false, 333, 944)
    + resistor('R9', 430, 875, true, 435, 940) + resistor('R8', 458, 875, true, 464, 940)
    + part('Y3', line('M585,877h28M585,890h28', 'metal', 4) + rect(505, 869, 84, 26, 'metal', 5, 'metalEdge')) + silk(516, 865, 'Y3', 14)
    + cap('C19', 627, 725, true, 627, 679, false) + cap('C6', 630, 838, true, 612, 844) + cap('C8', 765, 815, true, 765, 769, false) + cap('C2', 970, 812, true, 970, 767, false) + cap('C7', 573, 925, false, 522, 930)
    // the debugger's jack J5, the buzzer P1, its transistor Q1 and its jumper J9; the thermal sensor U5
    + part('J5', rect(75, 925, 201, 124, 'black', 2, 'silk') + rect(110, 950, 95, 74, 'chip') + each(6, (k) => rect(118, 962 + k * 10, 88, 5, 'metal'))) + silk(259, 917, 'J5', 19) + silk(166, 1071, 'ICD', 18)
    + part('P1', disc(385, 1110, 110, 'black', 'silk') + disc(385, 1110, 104, 'chip') + disc(383, 1113, 22, 'metalEdge')) + silk(304, 1020, 'P1', 14)
    + jumper('J9', 395, 968, false, 397, 947) + part('Q1', disc(246, 1192, 22, 'black', 'silk')) + silk(240, 1170, 'Q1', 14)
    + resistor('R10', 225, 1113, true, 208, 1112) + resistor('R11', 253, 1113, true, 276, 1070)
    + to220('U5', 500, 950, 138, 5, ['TC74']) + silk(507, 945, 'U5', 14) + cap('C20', 726, 997, true, 752, 996)
    // the buttons' names and their resistors and capacitors (the buttons are the bench's)
    + BUTTONS.map(([name, s, x]) => silk(x, 1104, name, 19) + silk(x, 1196, s, 18)).join('')
    + cap('C1', 514, 1127, true, 517, 1080) + resistor('R1', 540, 1120, true, 533, 1180) + resistor('R17', 568, 1120, true, 564, 1184) + resistor('R3', 701, 1120, true, 689, 1080) + resistor('R18', 732, 1120, true, 752, 1078)
    + cap('C9', 893, 1128, true, 874, 1130) + resistor('R7', 1011, 1120, true, 1000, 1080) + resistor('R19', 1040, 1120, true, 1030, 1078)
    // the potentiometer RA0 (R16; its arrow, as it is turned, the bench's: picdemPotArrow), the ports' headers and their names
    + resistor('R2', 968, 619, true, 989, 583) + silk(1031, 588, 'RA0', 19) + part('R16', disc(1031, 646, 50, null, 'silk') + disc(1031, 653, 42, 'pot')) + silk(1031, 706, 'R16', 13)
    + header('RA', 6) + header('RB', 8) + header('RC', 8) + header('RD', 8) + header('RE', 3)
    + each(6, (k) => silk(ra - 23, 774 + k * PITCH, String(k), 17)) + each(8, (k) => silk(rd + 22, 774 + k * PITCH, String(k), 17)) + each(3, (k) => silk(rd + 22, 774 + (k - 4) * PITCH, String(k), 17))
    + ['RA', 'RB', 'RC', 'RD'].map((p, k) => silk(ra + 6 + k * PITCH, 996, `${p} PORT`, 17, 'middle', true)).join('') + silk(rd + 6, 610, 'RE PORT', 17, 'middle', true)
    // the prototype area, 17 by 23 holes, its rows of +5V and GND, and the supply's hooks
    + part('PROTO', each(17 * 23, (i) => hole(at('5V')[0] + (i % 17) * PITCH, at('5V')[1] + Math.floor(i / 17) * PITCH)))
    + [[1166, 1152, 1158], [1557, 1571, 1577]].map(([x0, x1, tx], side) => [[583, 697, '+5V'], [720, 812, 'GND'], [835, side ? 1012 : 949, '+5V'], ...(side ? [] : [[973, 1088, 'GND']])]
      .map(([y0, y1, t]) => line(`M${x0},${y0}H${x1}V${y1}H${x0}`, 'silk', 4) + rect(tx - 14, (y0 + y1) / 2 - 24, 20, 48, 'pcb') + silk(tx, (y0 + y1) / 2, t, 17, 'middle', true)).join('')).join('')
    + disc(1545, 1015, 13, 'led') + disc(1545, 1082, 13, 'black') + silk(1577, 1056, 'GND', 15, 'middle', true)
    + silk(1365, 1162, 'PICDEM 2 PLUS', 28) + silk(1365, 1197, 'DEMO BOARD', 28) + silk(1520, 1195, '©2002', 22)
    + '</g>';
}
