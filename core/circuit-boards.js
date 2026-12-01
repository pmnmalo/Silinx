// The boards as a circuit's parts (#5215, the Systems' phase 2, docs/SYSTEMS.md): the Arduino Uno and Nano and the FPGA
// boards (and the ESP32 DevKitC, #5495; the Explorer 16/32, #5484) with their real pins, drawn where their headers are on the 0.1 inch grid, so that a circuit can show what lies
// between the boards of a System (a level shifter, LEDs, buttons). Their pins are the System's: a microcontroller's its
// board's (core/system-doc.js MCU_BOARDS: D0…D13, A0…), an FPGA board's its Pmod connectors' (core/boards.js: JA1…,
// each with its package pin). A board powers the breadboard: its 5V (3V3) and GND pins drive a 1 and a 0, as the supply's
// terminals; its other pins drive nothing in the circuit alone (a System's node drives them: its program, its design).
// Each is drawn as the emulators draw it (#5366: the Board Emulator's Basys2 and Nexys2, the System Emulator's Arduinos,
// web/js/emulator-*.js): its drawing's size in pixels, its pitch (0.1 inch) and where its pin 1 (the part's place) is on
// it are ART's, its body on the grid the drawing's. Isomorphic module.
import { mcuBoard } from './system-doc.js';
import { BOARDS } from './boards.js';
import { PIM_PINS } from '../packages/silinx-pic24/src/explorer1632-pins.js';

const pin = (n, name, dir, dx, dy, more = {}) => ({ n, name, dir, dx, dy, ...more });
// the power pins: a supply's terminals (supply: true), the pins of one name (every GND, every 3V3) joined inside the board
const power = (pins) => {
  const of = (name) => pins.filter((p) => p.supply && p.name === name).map((p) => p.n);
  return [...new Set(pins.filter((p) => p.supply).map((p) => p.name))].map(of).flatMap((ns) => ns.slice(1).map((n) => [ns[0], n]));
};

/** The boards' drawings (#5366): { w, h } in pixels, its pitch in pixels, pin1 the part's pin at dx 0, dy 0 on it. */
export const BOARD_ART = {
  'arduino-uno': { w: 486, h: 378, pitch: 18, pin1: [151.2, 18] },     // (2.7 x 2.1 inch; SCL 0.84 inch from its left edge)
  'arduino-nano': { w: 415.2, h: 175.2, pitch: 24, pin1: [39.6, 159.6] },   // (1.73 x 0.73 inch)
  'esp32-devkitc': { w: 514, h: 264, pitch: 24, pin1: [41, 252] },       // (54.4 x 27.9 mm; its headers 1 inch apart, #5495)
  // (51 x 21 mm, #5898: its 20 pins a side 0.1 inch apart, 1.37 mm from its ends, its rows 0.7 inch apart)
  pico: { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  'pico-w': { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  // (6.0 x 4.4 inch, web/js/emulator-explorer.js: its pin 1 J46's 1, the bottom of its right row)
  'explorer-1632': { w: 708, h: 510, pitch: 11.4, pin1: [501.1, 458.3] },
  basys2: { w: 840, h: 556, pitch: 19.4, pin1: [113, 48] },
  nexys2: { w: 860, h: 720, pitch: 15.5, pin1: [299.5, 49.5] },
  // (122 x 83 mm, #6433: 48 pitches across; its pin 1 JE's 1, the outer row of the bottom edge's first Pmod)
  'zybo-z7': { w: 900, h: 614, pitch: 18.75, pin1: [132, 542] },
  // (#6602: their Pmods' pins 0.1 inch apart; the Basys3's pin 1 JA's 1, the top of its left edge's outer column; the
  // Nexys A7's JA's 1, on its right edge; the Arty Z7's JA's 1, the left of its top edge's outer row)
  basys3: { w: 900, h: 600, pitch: 18, pin1: [64, 94] },
  'nexys-a7': { w: 900, h: 820, pitch: 18, pin1: [838, 371] },
  'arty-z7': { w: 900, h: 675, pitch: 18, pin1: [522, 92] },
  // (#6607: the Nexys3's pin 1 JA's 1, the left of its top edge's outer row, its Pmods 0.1 inch a 17 pixels; the Atlys's
  // its one Pmod's 1 (its silkscreen's JB), the left of its bottom edge's outer row; its drawing the VHDCI module's too)
  nexys3: { w: 900, h: 930, pitch: 17, pin1: [208, 72] },
  atlys: { w: 1100, h: 780, pitch: 18, pin1: [322, 696] },
  // (#6610, the Spartan-3 boards: the S3A Starter's pin 1 J18's 1, the top of its right edge's accessory header, its
  // headers 0.1 inch a 10.5 pixels; the Papilio One's wing A's top hole, its rows 0.1 inch a 19.4; the S3E Starter, the
  // S3 Starter and the Elbert V2 no pins (their headers not in their descriptions): their top left corner)
  's3a-starter': { w: 820, h: 890, pitch: 10.5, pin1: [783, 743] },
  'papilio-one': { w: 800, h: 782, pitch: 19.4, pin1: [757.8, 283] },
  's3e-starter': { w: 860, h: 736, pitch: 10.5, pin1: [0, 0] },
  's3-starter': { w: 900, h: 565, pitch: 10, pin1: [0, 0] },
  'elbert-v2': { w: 900, h: 650, pitch: 22, pin1: [0, 0] },
  // (#6612: the Mimas V2's headers 0.1 inch a 19.5 pixels, the Cmod S6's DIP pins a 36; no pins either)
  'mimas-v2': { w: 900, h: 600, pitch: 19.5, pin1: [0, 0] },
  'cmod-s6': { w: 936, h: 252, pitch: 36, pin1: [0, 0] },
};
// a board's body on the grid: its drawing's, from its pin 1
const r2 = (v) => Math.round(v * 100) / 100 || 0;   // (no -0: a board whose pin 1 is its corner, #6610)
const artSize = (id) => { const a = BOARD_ART[id], [x, y] = a.pin1; return { x0: r2(-x / a.pitch), y0: r2(-y / a.pitch), x1: r2((a.w - x) / a.pitch), y1: r2((a.h - y) / a.pitch) }; };

// ------------------------------------------------------------------ the Arduinos
// an Uno, seen from above, its USB socket on the left: its digital header along its top edge (SCL, SDA, AREF, GND, D13…D8,
// then D7…D0 after the header's gap), its power and analog headers along its bottom edge, 1.9 inch below, A5 under D0
// (the real gap 0.16 inch, here 0.2: D7…D0 and the bottom headers 0.04 inch to the right of where they are)
function uno() {
  const b = mcuBoard('arduino-uno'), V = { volts: b.vio };
  const top = ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', null, 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'];
  const bottom = [null, null, null, null, null, 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN', null, 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  const pins = [];
  const add = (name, dx, dy) => pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name, V)));
  top.forEach((s, x) => s && add(s, x, 0));
  bottom.forEach((s, x) => s && add(s, x, 19));
  const n = (s) => pins.find((p) => p.name === s).n;
  return { type: 'arduino-uno', title: 'Arduino Uno', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', size: artSize('arduino-uno'),
    pins, bridges: [...power(pins), [n('SCL'), n('A5')], [n('SDA'), n('A4')]] };
}
// a Nano, a DIP-30 0.6 inch wide (it straddles a breadboard's channel in rows c and g), seen from above, its USB socket on
// the right (by D12 and D13): pins 1–15 (D1, D0, RST, GND, D2…D12) along its bottom row, 16–30 (D13, 3V3, AREF, A0…A7, 5V, RST, GND, VIN)
// back along its top row
function nano() {
  const b = mcuBoard('arduino-nano'), V = { volts: b.vio };
  const names = ['D1', 'D0', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12',
    'D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 15 ? i : 29 - i, i < 15 ? 0 : -6, mcuMore(b, s, V)));
  return { type: 'arduino-nano', title: 'Arduino Nano', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', dip: 30, size: artSize('arduino-nano'),
    pins, bridges: power(pins) };
}
// an ESP32 DevKitC (V4, #5495), seen from above, its module's antenna on the left and its micro-USB socket on the right:
// J2 (3V3, EN, GPIO36…, 5V) along its bottom edge, J3 (GND, GPIO23…, CLK) along its top edge, 1 inch above, each from its
// antenna's end (too wide for one breadboard: one header on each); the flash's pins (SD0…SD3, CMD, CLK) and EN not
// simulated
const ESP32_J2 = ['3V3', 'EN', 'GPIO36', 'GPIO39', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GND', 'GPIO13', 'SD2', 'SD3', 'CMD', '5V'];
const ESP32_J3 = ['GND', 'GPIO23', 'GPIO22', 'GPIO1', 'GPIO3', 'GPIO21', 'GND', 'GPIO19', 'GPIO18', 'GPIO5', 'GPIO17', 'GPIO16', 'GPIO4', 'GPIO0', 'GPIO2', 'GPIO15', 'SD1', 'SD0', 'CLK'];
function esp32() {
  const b = mcuBoard('esp32-devkitc'), V = { volts: b.vio };
  const pins = [...ESP32_J2.map((s, i) => [s, i, 0]), ...ESP32_J3.map((s, i) => [s, i, -10])].map(([s, dx, dy], i) => pin(i + 1, s, ...mcuPin(b, s), dx, dy, mcuMore(b, s, V)));
  return { type: 'esp32-devkitc', title: 'ESP32 DevKitC', kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize('esp32-devkitc'),
    pins, bridges: power(pins) };
}
// a Raspberry Pi Pico (or Pico W, #5898), seen from above, its micro-USB socket on the left: its pins 1–20 (GP0, GP1, GND,
// GP2…GP15) along its bottom edge, 21–40 (GP16…GP22, RUN, GP26…GP28, ADC_VREF, 3V3, 3V3_EN, GND, VSYS, VBUS) back along its
// top edge, 0.7 inch above (it straddles a breadboard's channel); VBUS its USB's 5 V, RUN, ADC_VREF, 3V3_EN and VSYS not
// simulated
const PICO_PINS = ['GP0', 'GP1', 'GND', 'GP2', 'GP3', 'GP4', 'GP5', 'GND', 'GP6', 'GP7', 'GP8', 'GP9', 'GND', 'GP10', 'GP11', 'GP12', 'GP13', 'GND', 'GP14', 'GP15',
  'GP16', 'GP17', 'GND', 'GP18', 'GP19', 'GP20', 'GP21', 'GND', 'GP22', 'RUN', 'GP26', 'GP27', 'GND', 'GP28', 'ADC_VREF', '3V3', '3V3_EN', 'GND', 'VSYS', 'VBUS'];
function pico(id) {
  const b = mcuBoard(id), V = { volts: b.vio };
  const pins = PICO_PINS.map((s, i) => (s === 'VBUS' ? pin(i + 1, s, 'vcc', 39 - i, -7, { supply: true, volts: 5 })
    : pin(i + 1, s, ...mcuPin(b, s), i < 20 ? i : 39 - i, i < 20 ? 0 : -7, mcuMore(b, s, V))));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'RP', dip: 40, size: artSize(id), pins, bridges: power(pins) };
}
// the Explorer 16/32 (#5484), seen from above: its I/O pin access headers J46 and J48 (2x25, female, the board's
// schematic, revision 6.3, sheet 2, I/O Pin Access Headers), each hole a PIM's pin (P25 the PIM's pin 25, its silkscreen's
// name) and so a device's (silinx-pic24's PIM_PINS: P25 is RB10), its pins 1 and 2 at the bottom, its odd pins the right
// row, J48 0.8 inch to the right of J46 (on the board about 0.75); its +3.3V, +5V and GND pins power the breadboard. Not
// connected: what the PIM leaves (MCLR P13, VDDCORE P85, ENVREG P86, X2OSC), the holes whose net reaches the PIM through a
// resistor not fitted (P26 and P27, PGC and PGD; P73 and P74, SOSCI and SOSCO; sheet 1), +9V and VDD_PIM
const J46 = [['P77', 'P76'], ['P79', 'P78'], ['P81', 'P80'], ['P83', 'P82'], ['P85', 'P84'], ['P87', 'P86'], ['P89', 'P88'], ['P91', 'P90'],
  ['P93', 'P92'], ['P95', 'P94'], ['P97', 'P96'], ['P99', 'P98'], ['P1', 'P100'], ['P3', '3V3'], ['P5', 'P4'], ['P7', 'P6'], ['P9', 'P8'],
  ['P11', 'P10'], ['P13', 'P12'], ['GND', 'P14'], ['P17', '3V3'], ['P19', 'P18'], ['P21', 'P20'], ['P23', 'P22'], ['P25', 'P24']];
const J48 = [['P26', 'P27'], ['P28', 'P29'], ['VDD_PIM', 'GND'], ['P32', 'P33'], ['P34', 'P35'], ['GND', '9V'], ['P38', 'P39'], ['P40', 'P41'],
  ['P42', 'P43'], ['P44', 'GND'], ['9V', 'P47'], ['P48', 'P49'], ['P50', 'P51'], ['P52', 'P53'], ['P54', 'P55'], ['P56', 'P57'], ['P58', 'P59'],
  ['P60', 'P61'], ['3V3', 'X2OSC'], ['5V', 'GND'], ['P66', 'P67'], ['P68', 'P69'], ['P70', 'P71'], ['P72', 'P73'], ['P74', 'GND']];
const EXPLORER_NC = new Set(['P26', 'P27', 'P73', 'P74']);
function explorer() {
  const b = mcuBoard('explorer-1632'), pins = [];
  const add = (name, dx, dy) => {
    const m = /^P(\d+)$/.exec(name), dev = m && !EXPLORER_NC.has(name) ? PIM_PINS[m[1]] : null;
    if (name === '3V3' || name === '5V' || name === 'GND') pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name)));
    else pins.push(pin(pins.length + 1, name, dev ? 'board' : 'nc', dx, dy, dev ? { volts: b.vio, as: dev } : {}));
  };
  // (each header's pins in its order: 1 its right row's bottom, 2 its left row's)
  for (const [hdr, x] of [[J46, 0], [J48, 8]]) hdr.forEach(([odd, even], r) => { add(odd, x, 0 - r); add(even, x - 1, 0 - r); });
  // (two holes of one device pin, RB10: the PIM's 25 and 34, joined on the PIM)
  const by = new Map();
  for (const p of pins.filter((x) => x.as)) by.set(p.as, [...(by.get(p.as) ?? []), p.n]);
  const same = [...by.values()].filter((ns) => ns.length > 1);
  // (no shield: its buttons and display are its own, core/processor-shield.js)
  return { type: 'explorer-1632', title: 'Explorer 16/32', kind: 'board', board: b.id, vio: b.vio, prefix: 'X', size: artSize('explorer-1632'),
    shield: false, pins, bridges: [...power(pins), ...same] };
}
// a microcontroller's pin: its direction (a board's pin; a supply's terminal; one not simulated) and what it is
function mcuPin(b, name) {
  if (name === '5V' || name === '3V3') return ['vcc'];
  if (name === 'GND') return ['gnd'];
  return [b.pins.includes(name) || name === 'SCL' || name === 'SDA' ? 'board' : 'nc'];
}
function mcuMore(b, name, V) {
  if (name === '5V' || name === '3V3' || name === 'GND') return { supply: true, ...(name === 'GND' ? {} : { volts: name === '5V' ? 5 : 3.3 }) };
  if (name === 'SCL' || name === 'SDA') return { ...V, as: b.i2cs.Wire[name.toLowerCase()] };
  if (!b.pins.includes(name)) return {};
  return { ...V, ...(b.inputOnly?.includes(name) ? { inputOnly: true } : {}) };
}

// ------------------------------------------------------------------ the FPGA boards
// a board's Pmod connectors along its top edge, seen from above, each its pins 1–4, GND, VCC (a 12-pin one's second row,
// 7–10, GND, VCC, below the first), one connector after another, 0.9 inch apart; each signal pin with its package pin (loc), from the
// board's description (core/boards.js), its I/O at 3.3 V
/** Where a board's Pmods are when they are not in a row along its top edge (the Zybo Z7's, #6433), on the grid from its
 *  pin 1: { connector: { dx, dy, dir } }, dir 'h' a header along the bottom edge (pins 1–6 left to right in its outer row,
 *  at dy, 7–12 in the row over it), 'v' one upright on the right edge (pins 1–6 top to bottom in its outer column, at dx,
 *  7–12 in the column left of it). Its JB (the Z7-20's alone, not in its description) and its JF (the processing
 *  system's MIO) are drawn, not pins of the part. */
export const ZYBO_PMODS = { je: { dx: 0, dy: 0, dir: 'h' }, jd: { dx: 9, dy: 0, dir: 'h' }, jc: { dx: 18, dy: 0, dir: 'h' }, jb: { dx: 27, dy: 0, dir: 'h' },
  ja: { dx: 38, dy: -7, dir: 'v' }, jf: { dx: -4, dy: -13, dir: 'v', left: true } };
/** The Digilent 7-series boards' Pmods (#6602), as ZYBO_PMODS: a 'v' one on the left edge (`left`) has its second
 *  column right of the first, an 'h' one on the top edge (`top`) its second row under the first. */
export const BASYS3_PMODS = { ja: { dx: 0, dy: 0, dir: 'v', left: true }, jxadc: { dx: 0, dy: 11, dir: 'v', left: true },
  jb: { dx: 43, dy: 0, dir: 'v' }, jc: { dx: 43, dy: 11, dir: 'v' } };
export const NEXYS_A7_PMODS = { jxadc: { dx: 0, dy: -10, dir: 'v' }, ja: { dx: 0, dy: 0, dir: 'v' }, jb: { dx: 0, dy: 10, dir: 'v' },
  jd: { dx: -43, dy: 0, dir: 'v', left: true }, jc: { dx: -43, dy: 10, dir: 'v', left: true } };
export const ARTY_Z7_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true }, jb: { dx: 10, dy: 0, dir: 'h', top: true } };
export const NEXYS3_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true }, jb: { dx: 10, dy: 0, dir: 'h', top: true }, jc: { dx: 20, dy: 0, dir: 'h', top: true },
  jd: { dx: 30, dy: 0, dir: 'h', top: true } };
export const ATLYS_PMODS = { ja: { dx: 0, dy: 0, dir: 'h' } };
/** The S3A Starter's accessory headers (#6610): J18 and J20 upright on its right edge, the unfitted J19's pads left of
 *  J20; each one row, its pins 1–4 its J18_IO<1..4>…, 5 GND, 6 VCCO (3.3 V), top to bottom. */
export const S3A_HEADERS = { j18_io: { dx: 0, dy: 0, dir: 'v' }, j20_io: { dx: 0, dy: -8, dir: 'v' }, j19_io: { dx: -1, dy: -8, dir: 'v' } };
/** Where pin i (0–5) of a Pmod's row (0 its outer one, 1 its inner one) is, on the grid from the part's pin 1. */
export function pmodPlace(at, row, i) {
  const s = at.left || at.top ? 1 : -1;
  return at.dir === 'h' ? [at.dx + i, at.dy + s * row] : [at.dx + s * row, at.dy + i];
}
const FPGA_BOARDS = [
  // (the Basys2's JA2 and JA3 are its UART's pins in its description: a PmodUSBUART's, #2537)
  { id: 'basys2', title: 'Digilent Basys2', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 1, own: { ja: ['B2', 'A3', 'J3', 'B5'] } },
  { id: 'nexys2', title: 'Digilent Nexys2', pmods: ['ja', 'jb', 'jc'], rows: 2 },   // (its JD's pins are its LEDs' and others': not in its description)
  // (its Pmods along its bottom edge and the XADC's JA on its right edge, #6433: the Zynq examples' board)
  { id: 'zybo-z7', title: 'Digilent Zybo Z7', pmods: ['je', 'jd', 'jc', 'jb', 'ja'], rows: 2, at: ZYBO_PMODS },
  // (#6602: the Basys3's Pmods on its left and right edges, the Nexys A7's too, the Arty Z7's along its top edge)
  { id: 'basys3', title: 'Digilent Basys 3', pmods: ['ja', 'jb', 'jc', 'jxadc'], rows: 2, at: BASYS3_PMODS },
  { id: 'nexys-a7', title: 'Digilent Nexys A7', pmods: ['ja', 'jb', 'jc', 'jd', 'jxadc'], rows: 2, at: NEXYS_A7_PMODS },
  { id: 'arty-z7', title: 'Digilent Arty Z7', pmods: ['ja', 'jb'], rows: 2, at: ARTY_Z7_PMODS },
  // (#6607: the Nexys3's along its top edge (its JD the XC6SLX16 die's), the Atlys's one along its bottom edge)
  { id: 'nexys3', title: 'Digilent Nexys3', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 2, at: NEXYS3_PMODS },
  { id: 'atlys', title: 'Digilent Atlys', pmods: ['ja'], rows: 2, at: ATLYS_PMODS },
  // (#6610: the S3A Starter's accessory headers, each a Pmod's row, named as its silkscreen (J18_1…); the S3E Starter's,
  // the S3 Starter's and the Elbert V2's headers drawn, not in their descriptions: no pins)
  { id: 's3a-starter', title: 'Xilinx Spartan-3A Starter Kit', pmods: ['j18_io', 'j20_io', 'j19_io'], rows: 1, at: S3A_HEADERS, names: { j18_io: 'J18_', j20_io: 'J20_', j19_io: 'J19_' } },
  { id: 's3e-starter', title: 'Xilinx Spartan-3E Starter Kit', pmods: [] },
  { id: 's3-starter', title: 'Digilent Spartan-3 Starter Board', pmods: [] },
  { id: 'elbert-v2', title: 'Numato Elbert V2', pmods: [] },
  // (#6612: the Mimas V2's headers P6..P9 and the Cmod S6's DIP pins drawn, their pins not placed by their descriptions)
  { id: 'mimas-v2', title: 'Numato Mimas V2', pmods: [] },
  { id: 'cmod-s6', title: 'Digilent Cmod S6', pmods: [] },
];
export const PMOD_W = 9;   // (a connector's six pins and its gap: the drawings' JA1, JB1… 0.9 inch apart)
function fpgaBoard(f) {
  const b = BOARDS.find((x) => x.id === f.id), pins = [];
  for (const [k, id] of f.pmods.entries()) {
    const res = b.resources.find((r) => r.name === id);
    // (a connector its description lacks: drawn, no pins)
    if (!res && !f.own?.[id]) continue;
    const locs = f.own?.[id] ?? res?.pins ?? [];
    const J = f.names?.[id] ?? id.toUpperCase(), at = f.at?.[id];
    // (pin i of a row: along the top edge's row, or where the board's own place puts it)
    const xy = (row, i) => (!at ? [k * PMOD_W + i, row] : pmodPlace(at, row, i));
    for (let row = 0; row < f.rows; row++) {
      const first = row * 6 + 1;
      for (let i = 0; i < 4; i++) pins.push(pin(pins.length + 1, `${J}${first + i}`, 'board', ...xy(row, i), { loc: locs[row * 4 + i], volts: 3.3 }));
      pins.push(pin(pins.length + 1, 'GND', 'gnd', ...xy(row, 4), { supply: true }), pin(pins.length + 2, '3V3', 'vcc', ...xy(row, 5), { supply: true, volts: 3.3 }));
    }
  }
  return { type: `fpga-${f.id}`, title: f.title, kind: 'board', board: f.id, vio: 3.3, prefix: 'F', size: artSize(f.id),
    pins, bridges: power(pins) };
}

// the Papilio One (#6610): its three wings' signal columns (A and B, Wing1's, on its right edge; C, Wing2's, on its left),
// top to bottom GND, 2V5, 3V3, 5V, its pins 0..7, 5V, 3V3, 2V5, GND, its pins 8..15 (web/js/emulator-papilio-one.js);
// its I/O at 3.3 V, its supplies the board's
const WING_ROWS = ['GND', '2V5', '3V3', '5V', 0, 1, 2, 3, 4, 5, 6, 7, '5V', '3V3', '2V5', 'GND', 8, 9, 10, 11, 12, 13, 14, 15];
const WING_VOLTS = { '2V5': 2.5, '3V3': 3.3, '5V': 5 };
export const PAPILIO_WINGS = { wing_a: { dx: 0, name: 'A' }, wing_b: { dx: -3, name: 'B' }, wing_c: { dx: -37, name: 'C' } };
function papilio() {
  const b = BOARDS.find((x) => x.id === 'papilio-one'), pins = [];
  for (const [id, w] of Object.entries(PAPILIO_WINGS)) {
    const locs = b.resources.find((r) => r.name === id).pins;
    WING_ROWS.forEach((r, dy) => pins.push(typeof r === 'number'
      ? pin(pins.length + 1, `${w.name}${r}`, 'board', w.dx, dy, { loc: locs[r], volts: 3.3 })
      : pin(pins.length + 1, r, r === 'GND' ? 'gnd' : 'vcc', w.dx, dy, { supply: true, ...(WING_VOLTS[r] ? { volts: WING_VOLTS[r] } : {}) })));
  }
  return { type: 'fpga-papilio-one', title: 'Gadget Factory Papilio One', kind: 'board', board: 'papilio-one', vio: 3.3, prefix: 'F', size: artSize('papilio-one'),
    pins, bridges: power(pins) };
}

/** The boards as parts: the Arduinos, the ESP32, the Picos (#5898), the Explorer 16/32 (#5484), then the FPGA boards. */
export const BOARD_PARTS = [uno(), nano(), esp32(), pico('pico'), pico('pico-w'), explorer(), ...FPGA_BOARDS.map(fpgaBoard), papilio()];

// ------------------------------------------------------------------ the System's instruments
// The bench's instruments that are a System's nodes (#6431, #6433): a Terminal (a computer's serial terminal, its UART
// joined to a board's by a cable) and an MQTT broker (a network the boards whose MQTT interface names it join: no cable,
// its `links` its own). Each is a part of kind 'node' (`node` its node kind, core/bench-system.js). The Terminal's TX and
// RX are its USB-serial cable's end, under its screen, where a cable's wires land (its UART `serial`'s, as the System's
// wiring names them: `as`); the broker has no pins. Drawn by web/js/circuit-draw-node.js, its size here from its place
// (its pin 1; the editor's Fit, its body).
/** A Terminal: a terminal node, its one UART `serial`. */
export const TERMINAL = { type: 'terminal', title: 'Terminal', kind: 'node', node: 'terminal', prefix: 'T',
  pins: [{ n: 1, name: 'TX', dir: 'board', dx: 0, dy: 0, as: 'serial.tx' }, { n: 2, name: 'RX', dir: 'board', dx: 1, dy: 0, as: 'serial.rx' }], size: { x0: -1, y0: -7, x1: 7, y1: 0.5 } };
/** An MQTT broker: a broker node, its interface `mqtt`. */
export const MQTT_BROKER = { type: 'mqtt-broker', title: 'MQTT broker', kind: 'node', node: 'broker', prefix: 'MB', pins: [], size: { x0: 0, y0: 0, x1: 7, y1: 4.5 } };
export const INSTRUMENTS = [TERMINAL, MQTT_BROKER];
