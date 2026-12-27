// The boards as a circuit's parts (#5215, the Systems' phase 2, docs/SPECIFICATION.md): the Arduino Uno and Nano and the FPGA
// boards (and the ESP32 DevKitC, #5495; the Explorer 16/32, #5484) with their real pins, drawn where their headers are on the 0.1 inch grid, so that a circuit can show what lies
// between the boards of a System (a level shifter, LEDs, buttons). Their pins are the System's: a microcontroller's its
// board's (core/bench-doc.js MCU_BOARDS: D0…D13, A0…), an FPGA board's its Pmod connectors' (core/boards.js: JA1…,
// each with its package pin). A board powers the breadboard: its 5V (3V3) and GND pins drive a 1 and a 0, as the supply's
// terminals; its other pins drive nothing in the circuit alone (a System's node drives them: its program, its design).
// Each is drawn as the emulators draw it (#5366: the Board Emulator's Basys2 and Nexys2, the System Emulator's Arduinos,
// web/js/emulator-*.js): its drawing's size in pixels, its pitch (0.1 inch) and where its pin 1 (the part's place) is on
// it are BOARD_ART's, its body on the grid the drawing's. The processor boards' parts are core/circuit-boards-mcu.js's, what both
// are made with core/circuit-boards-grid.js's, their names here too. Isomorphic module.
import { BOARDS, ioVolts, UPDUINO_J2, UPDUINO_J3, ICESTICK_J1, ICESTICK_J3, ICESTICK_PMOD } from './boards.js';
import { ORANGECRAB_J1, ORANGECRAB_J2, I5_HEADER_PADS } from './boards-ulx3s.js';
import { TANG20K_J5, TANG20K_J6, TANG4K_P6, TANG4K_P7, tang4kStandard, tang9kStandard, TANG1K_P4, TANG1K_P5, PRIMER20K_PMODS, PRIMER20K_PMOD_COLS, PRIMER25K_PMODS, PRIMER25K_J3, PRIMER25K_PMOD_AT } from './boards-tangnano9k.js';
import { pin, power, connOf, BOARD_ART, r2, artSize } from './circuit-boards-grid.js';
import { MCU_BOARD_PARTS } from './circuit-boards-mcu.js';

export { BOARD_ART } from './circuit-boards-grid.js';
export { NANO33_SILK, DEVKIT_V1_SILK, ESP32_DEVKIT_HEADERS, XIAO_SILK, NANO_ESP32_SILK } from './circuit-boards-mcu.js';
export { EXPLORER_NC } from './explorer-boards.js';

// ------------------------------------------------------------------ the FPGA boards
// a board's Pmod connectors along its top edge, seen from above, each its pins 1–4, GND, VCC (a 12-pin one's second row,
// 7–10, GND, VCC, below the first), one connector after another, 0.9 inch apart; each signal pin with its package pin (loc), from the
// board's description (core/boards.js), its I/O at 3.3 V
/** Where a board's Pmods are when they are not in a row along its top edge (the Zybo Z7's, #6433), on the grid from its
 *  pin 1: { connector: { dx, dy, dir } }, dir 'h' a header along the bottom edge (its outer row at dy, the other over it),
 *  'v' one upright on the right edge (its outer column at dx, the other left of it); pins 1–6 the outer one, pin 1 at the
 *  left or the top, but for `inner` and `up` (pmodPlace). Its JB (the Z7-20's alone, not in its description) and its JF
 *  (the processing system's MIO) are drawn, not pins of the part. */
// (#10440: a Digilent board's Pmod seen from outside, its board under it, has pins 1–6 in its upper row, pin 1 at the
// right: the Zybo Z7's, Arty Z7's, Arty A7's, Arty S7's, Nexys 3's and Atlys's reference manuals, each its Pmod figure. The
// upper row's leads are the ones away from the edge (Pmod Interface Specification 1.2.0, figure 5): pins 1–6 the inner row,
// pin 1 at the left on a top edge, at the right on a bottom one)
export const ZYBO_PMODS = { je: { dx: 0, dy: 0, dir: 'h', inner: true, up: true }, jd: { dx: 9, dy: 0, dir: 'h', inner: true, up: true },
  jc: { dx: 18, dy: 0, dir: 'h', inner: true, up: true }, jb: { dx: 27, dy: 0, dir: 'h', inner: true, up: true },
  ja: { dx: 38, dy: -7, dir: 'v', inner: true }, jf: { dx: -4, dy: -13, dir: 'v', left: true, inner: true, up: true } };
/** The Nexys2's Pmods (#5366): JA..JC along its top edge, 0.9 inch apart; pins 1–6 the row away from the edge, pin 1 at the
 *  left, where its board prints a 1 (Nexys2 Reference Manual, figure 5's photo, #10497). */
const NEXYS2_PMODS = Object.fromEntries(['ja', 'jb', 'jc'].map((id, k) => [id, { dx: k * 9, dy: 0, dir: 'h', top: true, inner: true }]));
/** The Digilent 7-series boards' Pmods (#6602), as ZYBO_PMODS: a 'v' one on the left edge (`left`) has its second
 *  column right of the first, an 'h' one on the top edge (`top`) its second row under the first. */
// (the Basys 3's and the Nexys A7's as Digilent's photos of them show, #9710: pins 1–6 the column away from the edge
// (`inner`), and on the left edge pin 1 at the bottom, 3V3 at the top (`up`))
export const BASYS3_PMODS = { ja: { dx: 0, dy: 0, dir: 'v', left: true, inner: true, up: true }, jxadc: { dx: 0, dy: 11, dir: 'v', left: true, inner: true, up: true },
  jb: { dx: 43, dy: 0, dir: 'v', inner: true }, jc: { dx: 43, dy: 11, dir: 'v', inner: true } };
export const NEXYS_A7_PMODS = { jxadc: { dx: 0, dy: -10, dir: 'v', inner: true }, ja: { dx: 0, dy: 0, dir: 'v', inner: true }, jb: { dx: 0, dy: 10, dir: 'v', inner: true },
  jd: { dx: -43, dy: 0, dir: 'v', left: true, inner: true, up: true }, jc: { dx: -43, dy: 10, dir: 'v', left: true, inner: true, up: true } };
export const ARTY_Z7_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true, inner: true }, jb: { dx: 10, dy: 0, dir: 'h', top: true, inner: true } };
// (#4692: the PYNQ-Z1's PMODA and PMODB along its top edge, 0.9 inch apart: seen from outside, pin 1 is at the right of the
// upper row (Digilent's Pmod port diagram, Cora Z7 Reference Manual, figure 12.1), whose leads are the inner ones: pins 1–6
// the row away from the edge, pin 1 at the left, pins 7–12 the row by the edge)
export const PYNQ_Z1_PMODS = { ja: { dx: 0, dy: 1, dir: 'h' }, jb: { dx: 9, dy: 1, dir: 'h' } };
// (#4692: the PYNQ-Z2's on its right edge, PMODB 0.9 inch under PMODA: pins 1–6 the column away from the
// edge, pin 1 at the top, pins 7–12 right of it (`left`: the side their second column is on), by TUL's Pmod diagram (PYNQ-Z2 Reference Manual v1.1, section 16))
export const PYNQ_Z2_PMODS = { ja: { dx: -1, dy: 0, dir: 'v', left: true }, jb: { dx: -1, dy: 9, dir: 'v', left: true } };
// (#4692: the Cora Z7's on its right edge, JB 0.9 inch under JA: pins 1–6 the column away from the
// edge, pin 1 at the top, pins 7–12 right of it (`left`: the side their second column is on), in the order of Digilent's Pmod diagram, seen
// from outside (Cora Z7 Reference Manual, figure 12.1), and by its photo of the board (page 2 of its print): the upper row's leads reach the
// inner holes, 1 printed by the top one, GND and VCC by the last two)
export const CORA_Z7_PMODS = { ja: { dx: -1, dy: 0, dir: 'v', left: true }, jb: { dx: -1, dy: 9, dir: 'v', left: true } };
// (#6635: the Arty A7's JA..JD along its top edge, 0.9 inch apart)
export const ARTY_A7_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true, inner: true }, jb: { dx: 9, dy: 0, dir: 'h', top: true, inner: true }, jc: { dx: 18, dy: 0, dir: 'h', top: true, inner: true },
  jd: { dx: 27, dy: 0, dir: 'h', top: true, inner: true } };
export const NEXYS3_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true, inner: true }, jb: { dx: 10, dy: 0, dir: 'h', top: true, inner: true }, jc: { dx: 20, dy: 0, dir: 'h', top: true, inner: true },
  jd: { dx: 30, dy: 0, dir: 'h', top: true, inner: true } };
export const ATLYS_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', inner: true, up: true } };
/** The Arty S7's Pmods (#6750): JA..JD along its top edge, 0.9 inch apart. */
export const ARTY_S7_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true, inner: true }, jb: { dx: 9, dy: 0, dir: 'h', top: true, inner: true }, jc: { dx: 18, dy: 0, dir: 'h', top: true, inner: true },
  jd: { dx: 27, dy: 0, dir: 'h', top: true, inner: true } };
/** The S3A Starter's accessory headers (#6610): J18 and J20 upright on its right edge, the unfitted J19's pads left of
 *  J20; each one row, its pins 1–4 its J18_IO<1..4>…, 5 GND, 6 VCCO (3.3 V), top to bottom. */
export const S3A_HEADERS = { j18_io: { dx: 0, dy: 0, dir: 'v' }, j20_io: { dx: 0, dy: -8, dir: 'v' }, j19_io: { dx: -1, dy: -8, dir: 'v' } };
/** The S3E Starter's accessory headers (#8997): J1 over J2 on its right edge, J4 left of J1; each one row, its pins 1–4 its
 *  FPGA's, 5 GND, 6 3.3 V, top to bottom (UG230 figures 15-8 to 15-10). */
export const S3E_HEADERS = { j1_io: { dx: 80, dy: 48, dir: 'v' }, j2_io: { dx: 80, dy: 58, dir: 'v' }, j4_io: { dx: 75, dy: 48, dir: 'v' } };
/** The Cmod A7's Pmod JA (#6636), upright on its right end, past its pin 1: pins 1–6 top to bottom in its outer column
 *  (drawn there; not on the grid, the board's own place). */
export const CMOD_A7_PMODS = { ja: { dx: 2.8, dy: 0.45, dir: 'v' } };
/** Where pin i (0–5) of a Pmod's row (0 its pins 1–6, 1 its pins 7–12) is, on the grid from the part's place: the pins 1–6
 *  the outer row, or the inner one (`inner`); pin 1 at the left or the top, or at the other end (`up`). */
export function pmodPlace(at, row, i) {
  const s = (at.left || at.top ? 1 : -1) * (at.inner ? 1 - row : row), k = at.up ? 5 - i : i;
  return at.dir === 'h' ? [at.dx + k, at.dy + s] : [at.dx + s, at.dy + k];
}
// (where it was before #9710, #10440 and #10497: its pins 1–6 the outer row, pin 1 at the top; a pin that moved has it as its `was`, where a
// wire of a circuit saved before ends: core/circuit-parts.js movedPins)
const wasPlace = (at, row, i) => pmodPlace({ ...at, inner: false, up: false }, row, i);
const FPGA_BOARDS = [
  // (the Basys2's JA2 and JA3 are its UART's pins in its description: a PmodUSBUART's, #2537)
  { id: 'basys2', title: 'Digilent Basys2', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 1, own: { ja: ['B2', 'A3', 'J3', 'B5'] } },
  { id: 'nexys2', title: 'Digilent Nexys2', pmods: ['ja', 'jb', 'jc'], rows: 2, at: NEXYS2_PMODS },   // (its JD's pins are its LEDs' and others': not in its description)
  // (its Pmods along its bottom edge and the XADC's JA on its right edge, #6433: the Zynq examples' board)
  { id: 'zybo-z7', title: 'Digilent Zybo Z7', pmods: ['je', 'jd', 'jc', 'jb', 'ja'], rows: 2, at: ZYBO_PMODS },
  // (#6602: the Basys3's Pmods on its left and right edges, the Nexys A7's too, the Arty Z7's along its top edge)
  { id: 'basys3', title: 'Digilent Basys 3', pmods: ['ja', 'jb', 'jc', 'jxadc'], rows: 2, at: BASYS3_PMODS },
  { id: 'nexys-a7', title: 'Digilent Nexys A7', pmods: ['ja', 'jb', 'jc', 'jd', 'jxadc'], rows: 2, at: NEXYS_A7_PMODS },
  { id: 'arty-z7', title: 'Digilent Arty Z7', pmods: ['ja', 'jb'], rows: 2, at: ARTY_Z7_PMODS },
  { id: 'pynq-z1', title: 'Digilent PYNQ-Z1', pmods: ['ja', 'jb'], rows: 2, at: PYNQ_Z1_PMODS },   // (#4692)
  { id: 'pynq-z2', title: 'TUL PYNQ-Z2', pmods: ['ja', 'jb'], rows: 2, at: PYNQ_Z2_PMODS },   // (#4692)
  { id: 'cora-z7', title: 'Digilent Cora Z7', pmods: ['ja', 'jb'], rows: 2, at: CORA_Z7_PMODS },   // (#4692)
  // (#6635: the Arty A7's four along its top edge)
  { id: 'arty-a7', title: 'Digilent Arty A7', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 2, at: ARTY_A7_PMODS },
  // (#6607: the Nexys3's along its top edge (its JD the XC6SLX16 die's), the Atlys's one along its bottom edge)
  { id: 'nexys3', title: 'Digilent Nexys3', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 2, at: NEXYS3_PMODS },
  { id: 'atlys', title: 'Digilent Atlys', pmods: ['ja'], rows: 2, at: ATLYS_PMODS },
  // (#6610: the S3A Starter's accessory headers, each a Pmod's row, named as its silkscreen (J18_1…); the S3E
  // Starter's alike, #8997; the S3 Starter's and the Elbert V2's headers drawn, not in their descriptions: no pins)
  { id: 's3a-starter', title: 'Xilinx Spartan-3A Starter Kit', pmods: ['j18_io', 'j20_io', 'j19_io'], rows: 1, at: S3A_HEADERS, names: { j18_io: 'J18_', j20_io: 'J20_', j19_io: 'J19_' } },
  { id: 's3e-starter', title: 'Xilinx Spartan-3E Starter Kit', pmods: ['j1_io', 'j2_io', 'j4_io'], rows: 1, at: S3E_HEADERS, names: { j1_io: 'J1_', j2_io: 'J2_', j4_io: 'J4_' } },
  { id: 's3-starter', title: 'Digilent Spartan-3 Starter Board', pmods: [] },
  { id: 'elbert-v2', title: 'Numato Elbert V2', pmods: [] },
  // (#6612: the Mimas V2's headers P6..P9 drawn, their pins not placed by its description)
  { id: 'mimas-v2', title: 'Numato Mimas V2', pmods: [] },
];
export const PMOD_W = 9;   // (a connector's six pins and its gap: the drawings' JA1, JB1… 0.9 inch apart)
function fpgaBoard(f) {
  const b = BOARDS.find((x) => x.id === f.id), pins = [];
  for (const [k, id] of f.pmods.entries()) {
    const res = b.resources.find((r) => r.name === id);
    // (a connector its description lacks: drawn, no pins)
    if (!res && !f.own?.[id]) continue;
    const locs = f.own?.[id] ?? res?.pins ?? [];
    const J = f.names?.[id] ?? id.toUpperCase(), at = f.at?.[id], conn = J.replace(/_$/, '');
    // (pin i of a row: along the top edge's row, or where the board's own place puts it)
    const xy = (row, i) => (!at ? [k * PMOD_W + i, row] : pmodPlace(at, row, i));
    const was = (row, i) => (at?.inner || at?.up ? { was: wasPlace(at, row, i) } : {});
    for (let row = 0; row < f.rows; row++) {
      const first = row * 6 + 1;
      for (let i = 0; i < 4; i++) pins.push(pin(pins.length + 1, `${J}${first + i}`, 'board', ...xy(row, i), { loc: locs[row * 4 + i], volts: 3.3, conn, no: first + i, ...was(row, i) }));
      pins.push(pin(pins.length + 1, 'GND', 'gnd', ...xy(row, 4), { supply: true, conn, no: first + 4, ...was(row, 4) }), pin(pins.length + 2, '3V3', 'vcc', ...xy(row, 5), { supply: true, volts: 3.3, conn, no: first + 5, ...was(row, 5) }));
    }
  }
  return { type: `fpga-${f.id}`, title: f.title, kind: 'board', board: f.id, vio: 3.3, prefix: 'F', size: artSize(f.id),
    pins, bridges: power(pins) };
}

// the Cmod A7 (#6636), a DIP-48 0.6 inch wide (it straddles a breadboard's channel, as the Nano), seen from above, its
// micro-USB on the left and its Pmod JA on its right end: pins 1–24 along its top row right to left (pin 1 by JA, 24 by
// the USB), 25–48 back along its bottom row left to right, each the description's pio pin (Digilent's pio1…pio48) but 15
// and 16 (the XADC's analog inputs AIN15, AIN16: not simulated), 24 its VU (the USB's 5 V) and 25 GND. Its Pmod JA drawn,
// not pins of the part: a socket off the breadboard's grid, in the air above it
/** The DIP's pins that are the description's pio, in its order (pio<i> is pin CMOD_A7_PIO[i]). */
export const CMOD_A7_PIO = [...Array.from({ length: 14 }, (_, i) => i + 1), ...Array.from({ length: 7 }, (_, i) => i + 17), ...Array.from({ length: 23 }, (_, i) => i + 26)];
function cmodA7() {
  const b = BOARDS.find((x) => x.id === 'cmod-a7'), pio = b.resources.find((r) => r.name === 'pio').pins, pins = [];
  for (let n = 1; n <= 48; n++) {
    const dx = n <= 24 ? 1 - n : n - 48, dy = n <= 24 ? 0 : 6, k = CMOD_A7_PIO.indexOf(n);
    if (k >= 0) pins.push(pin(n, `PIO${n}`, 'board', dx, dy, { loc: pio[k], volts: 3.3 }));
    else if (n === 24) pins.push(pin(n, 'VU', 'vcc', dx, dy, { supply: true, volts: 5 }));
    else if (n === 25) pins.push(pin(n, 'GND', 'gnd', dx, dy, { supply: true }));
    else pins.push(pin(n, `AIN${n}`, 'nc', dx, dy));
  }
  return { type: 'fpga-cmod-a7', title: 'Digilent Cmod A7', kind: 'board', board: 'cmod-a7', vio: 3.3, prefix: 'F', dip: 48, size: artSize('cmod-a7'),
    pins, bridges: power(pins) };
}

// the Cmod S6 (#10748), a DIP-48 as the Cmod A7, its micro-USB on the left: pins 1–24 along its top row right to left, 25–48
// back along its bottom row, each the description's pio pin but 24, its VU (a supply's input, 5 to 15 V: it gives none, so
// not a supply here) and 25 GND. Its place is its left end's, as before its DIP had pins (BOARD_ART): pin 24 at dx 1, pin 1 at 24
/** The DIP's pins that are the description's pio, in its order. */
export const CMOD_S6_PIO = [...Array.from({ length: 23 }, (_, i) => i + 1), ...Array.from({ length: 23 }, (_, i) => i + 26)];
function cmodS6() {
  const b = BOARDS.find((x) => x.id === 'cmod-s6'), pio = b.resources.find((r) => r.name === 'pio').pins, pins = [];
  for (let n = 1; n <= 48; n++) {
    const at = n <= 24 ? [25 - n, 0] : [n - 24, 6];
    if (n === 24) pins.push(pin(n, 'VU', 'nc', ...at));
    else if (n === 25) pins.push(pin(n, 'GND', 'gnd', ...at, { supply: true }));
    else pins.push(pin(n, `PIO${n}`, 'board', ...at, { loc: pio[CMOD_S6_PIO.indexOf(n)], volts: 3.3 }));
  }
  return { type: 'fpga-cmod-s6', title: 'Digilent Cmod S6', kind: 'board', board: 'cmod-s6', vio: 3.3, prefix: 'F', dip: 48, size: artSize('cmod-s6'),
    pins, bridges: power(pins) };
}

// the Papilio One (#6610, its pins' places #10720): each wing (A and B, Wing1's, on its right edge; C, Wing2's, on its left)
// has its pins 0..15 in one column (`dx`), B's and C's down, A's up, and its supplies in a column beside it (`side`): GND, 2V5,
// 3V3, 5V by its pins 0..3, and by 8..11 (web/js/emulator-papilio-one.js); its I/O at 3.3 V, its supplies the board's
// (WING_ROWS: its pins in their order, each one's row before #10720 its place here, in the column `was`)
const WING_ROWS = ['GND', '2V5', '3V3', '5V', 0, 1, 2, 3, 4, 5, 6, 7, '5V', '3V3', '2V5', 'GND', 8, 9, 10, 11, 12, 13, 14, 15];
const WING_VOLTS = { '2V5': 2.5, '3V3': 3.3, '5V': 5 };
export const PAPILIO_WINGS = { wing_a: { dx: 0, name: 'A', side: 1, up: true, was: 0 }, wing_b: { dx: -1, name: 'B', side: -1, was: -3 }, wing_c: { dx: -22, name: 'C', side: -1, was: -37 } };
/** Where the pin `r` (0..15, or a supply beside its pin `k`) of the wing `w` is on the grid. */
export const wingPlace = (w, r, k = r) => [w.dx + (typeof r === 'number' ? 0 : w.side), w.up ? 15 - k : k];
function papilio() {
  const b = BOARDS.find((x) => x.id === 'papilio-one'), pins = [];
  for (const [id, w] of Object.entries(PAPILIO_WINGS)) {
    const locs = b.resources.find((r) => r.name === id).pins;
    WING_ROWS.forEach((r, dy) => pins.push(typeof r === 'number'
      ? pin(pins.length + 1, `${w.name}${r}`, 'board', ...wingPlace(w, r), { loc: locs[r], volts: 3.3, conn: w.name, was: [w.was, dy] })
      : pin(pins.length + 1, r, r === 'GND' ? 'gnd' : 'vcc', ...wingPlace(w, r, (dy < 4 ? 0 : 8) + WING_ROWS.indexOf(r)), { supply: true, ...(WING_VOLTS[r] ? { volts: WING_VOLTS[r] } : {}), conn: w.name, was: [w.was, dy] })));
  }
  return { type: 'fpga-papilio-one', title: 'Gadget Factory Papilio One', kind: 'board', board: 'papilio-one', vio: 3.3, prefix: 'F', size: artSize('papilio-one'),
    pins, bridges: power(pins) };
}

// the headers of the boards whose description has none (#6617; the GateMate Evaluation Board's Pmods, #6748): the Board Emulator's drawings wire their breadboard kits
// to them (web/js/emulator-tangnano9k.js, emulator-step-mxo2.js, emulator-machxo3-sk.js, emulator-crosslink-nx-evn.js, emulator-ulx3s.js,
// emulator-icebreaker.js) and their bench parts have their pins; each header's pins in order, an FPGA pin (its ball or
// number) or a supply's name
/** The Tang Nano 9K's J7 (its top edge) and J6 (its bottom edge), 24 pins each, left to right (its maker's wiki). */
export const TANG_J7 = ['63', '86', '85', '84', '83', '82', '81', '80', '79', '77', '76', '75', '74', '73', '72', '71', '70', '5V', '48', '49', '31', '32', 'GND', '3V3'];
export const TANG_J6 = ['38', '37', '36', '39', '25', '26', '27', '28', '29', '30', '33', '34', '40', '35', '41', '42', '51', '53', '54', '55', '56', '57', '68', '69'];

/** The STEP-MXO2's DIP-40 rows: P1 left to right along the top, P2 right to left along the bottom (its pin 1 bottom
 *  right), each pin's silkscreen and ball. */
export const STEP_P1 = [['GND'], ['SI', 'P13'], ['SO', 'N4'], ['CLK', 'M4'], ['SN', 'N12'], ['CS', 'P3'], ['1', 'N3'], ['2', 'P2'], ['3', 'N2'], ['4', 'M1'], ['5', 'K1'],
  ['6', 'J1'], ['7', 'H1'], ['8', 'F1'], ['9', 'E1'], ['10', 'D1'], ['11', 'C2'], ['12', 'B1'], ['13', 'B2'], ['3.3V']];
export const STEP_P2 = [['GND'], ['SDA', 'B8'], ['SCL', 'C8'], ['14', 'A10'], ['15', 'A11'], ['16', 'A12'], ['17', 'B14'], ['18', 'C14'], ['19', 'E14'], ['20', 'F14'],
  ['21', 'G14'], ['22', 'J14'], ['23', 'K14'], ['24', 'L14'], ['25', 'M13'], ['26', 'M14'], ['27', 'N13'], ['28', 'N14'], ['29', 'P12'], ['3.3V']];

/** The MachXO3LF Starter Kit's J6 and J8, pin 1 first: the balls its user guide's tables give (EB95 Tables 6 and 7), ''
 *  where they give none. */
export const MACHXO3_J6 = ['', '', 'T12', 'T14', 'R11', 'R13', 'T11', 'M11', 'P11', 'N10', '', '', 'T10', 'P10', 'R9', 'R10', 'T9', 'N9', 'P9', 'M8', '', '', 'T8', 'L8', 'P8', 'M6', 'R7', 'R8'];
export const MACHXO3_J8 = ['', '', 'H6', 'N3', 'M2', 'M1', 'L2', 'L1', 'L3', 'L5', '', '', 'K4', 'J1', 'K1', 'J2'];

/** The Certus-NX Versa's Pmods PMOD2, PMOD0 and PMOD1 (J8, J5, J6, FPGA-EB-02032: pins 1–4, 7–10), left to right along its
 *  top edge, 0.9 inch apart, each its pin 1's column (#9212). */
const VERSA_PMODS = [['J8', ['H1', 'H2', 'N1', 'K5', 'N2', 'L3', 'M3', 'L5'], 0], ['J5', ['J11', 'J12', 'K11', 'K12', 'C8', 'C7', 'B7', 'A7'], 9], ['J6', ['A6', 'B6', 'B5', 'A5', 'A4', 'B4', 'C4', 'C5'], 18]];

/** The CrossLink-NX Evaluation Board's Raspberry Pi header JP5, pin 1 first (FPGA-EB-02028 Table 8.3: its GPIOs in bank 6),
 *  and its Pmods PMOD0..PMOD2 (J17..J19, Table 8.6: pins 1–4, 7–10), each its pin 1's row on the right edge, 9 from one
 *  to the next (its Figure 1.3, #10762), and its row before (#9212). */
const NEXUS_JP5 = ['3V3', '5V', 'L6', '5V', 'L5', 'GND', 'M3', 'M2', 'GND', 'L1', 'L2', 'R2', 'R1', 'GND', 'P2', 'P1', '3V3', 'K7', 'N4', 'GND', 'K6', 'K5', 'N7', 'P6', 'GND', 'N5',
  'M7', 'M4', 'K8', 'GND', 'L7', 'L8', 'M5', 'GND', 'M6', 'N6', 'P5', 'R3', 'GND', 'R4'];
const NEXUS_PMODS = [['J17', ['D10', 'D9', 'D7', 'D8', 'D6', 'D5', 'D4', 'D3'], -7, -8], ['J18', ['E10', 'E9', 'E7', 'E8', 'E4', 'E3', 'E2', 'F1'], 2, 0], ['J19', ['J2', 'J1', 'K2', 'K1', 'K3', 'K4', 'D17', 'E18'], 11, 8]];

/** The ULX3S's gp[n] and gn[n], n 0..27 (its constraints file, ulx3s_v20.lpf): 0..13 on J1, 14..27 on J2. */
const ULX3S_GP = ['B11', 'A10', 'A9', 'B9', 'A7', 'C8', 'C6', 'A6', 'A4', 'A2', 'C4', 'F4', 'G3', 'H4', 'U18', 'N17', 'N16', 'L16', 'H18', 'F17', 'D18', 'C18', 'B15', 'B17', 'C16', 'D14', 'B13', 'D13'];
const ULX3S_GN = ['C11', 'A11', 'B10', 'C10', 'A8', 'B8', 'C7', 'B6', 'A5', 'B1', 'B4', 'E3', 'F3', 'G5', 'U17', 'P16', 'M17', 'L17', 'H17', 'G18', 'E17', 'D17', 'C15', 'C17', 'D16', 'E14', 'C13', 'E13'];

/** The GateMate Evaluation Board's Pmods J17A and J17B (GPIO bank NB, DS1003 Table 3.9): pins 1–4 and 7–10, their
 *  FPGA pins; its GPIO bank connectors (2 x 23, 1.27 mm apart) off the circuit's grid, drawn, not pins. */
const GATEMATE_J17A = ['IO_NB_A0', 'IO_NB_A1', 'IO_NB_A2', 'IO_NB_A3', 'IO_NB_B0', 'IO_NB_B1', 'IO_NB_B2', 'IO_NB_B3'];
const GATEMATE_J17B = ['IO_NB_A4', 'IO_NB_A5', 'IO_NB_A6', 'IO_NB_A7', 'IO_NB_B4', 'IO_NB_B5', 'IO_NB_B6', 'IO_NB_B7'];

/** The iCEBreaker's PMOD1A and PMOD1B: pins 1–4 and 7–10, their FPGA pins (its PCF's P1A1…, P1B1…). */
const ICEBREAKER_PMOD1A = ['4', '2', '47', '45', '3', '48', '46', '44'];
const ICEBREAKER_PMOD1B = ['43', '38', '34', '31', '42', '36', '32', '28'];

// those boards alone (their breadboard kits the emulator's): their headers' pins from the tables above, each its FPGA pin at 3.3 V or a supply (5V, 3V3, GND joined inside the board)
const SUPPLY = { GND: ['gnd'], '3V3': ['vcc', 3.3], '3.3V': ['vcc', 3.3], '5V': ['vcc', 5] };
// (a board's other supplies, the Tang Nano 4K's 1V8 and 2V5, #6961, and the Tang Nano 1K's BL702's GPIO, BL_IO23…, #6984:
// drawn, not pins)
const DRAWN = new Set(['1V8', '2V5', 'BL_IO23', 'BL_IO26', 'BL_IO27']);
// (a pin's volts: its bank's, when the list gives it, #6961; else 3.3; its connector its name's, or the list's `conn`; `was`, its place before it moved)
function kitBoard(id, title, list) {
  const pins = list.map(([name, dx, dy, loc, volts, conn, was], i) => {
    const sup = SUPPLY[loc], on = { ...(conn ? { conn } : connOf(name)), ...(was ? { was } : {}) };
    if (DRAWN.has(loc)) return null;
    return sup ? pin(i + 1, loc === '3.3V' ? '3V3' : loc, sup[0], dx, dy, { supply: true, ...(sup[1] ? { volts: sup[1] } : {}), ...on })
      : pin(i + 1, name, 'board', dx, dy, { loc, volts: volts ?? 3.3, ...on });
  }).filter(Boolean);
  return { type: `fpga-${id}`, title, kind: 'board', board: id, vio: 3.3, prefix: 'F', size: artSize(id), pins, bridges: power(pins) };
}
// the UPduino v3 (#6638), a DIP-48 0.7 inch wide that straddles a breadboard's channel (as the Pico), seen from above, its
// micro-USB on the right: J2's pins 1–24 (its pin 1, GND, at the USB end) along its top edge, then J3's 24…1 back along its
// bottom edge (the DIP's pins 1–48 as its pinout numbers them); its FPGA pins and supplies its pins, its pins of no FPGA pin
// (VIO, RST, DONE, the flash's SS, SCK, SI, SO, the oscillator's 12M) drawn, not pins; J3's GND its pin 7, 8 before #10722
function upduino() {
  const rows = [...UPDUINO_J2.map((p, j) => [`J2_${j + 1}`, 23 - j, -7, p]), ...UPDUINO_J3.map((p, j) => [`J3_${j + 1}`, 23 - j, 0, p]).reverse()];
  const pins = rows.map(([name, dx, dy, loc], i) => {
    const sup = SUPPLY[loc];
    if (sup) return pin(i + 1, loc, sup[0], dx, dy, { supply: true, ...(sup[1] ? { volts: sup[1] } : {}), ...connOf(name), ...(name === 'J3_7' ? { was: [dx - 1, dy] } : {}) });
    return /^\d+$/.test(loc) ? pin(i + 1, name, 'board', dx, dy, { loc, volts: 3.3, ...connOf(name) }) : null;
  }).filter(Boolean);
  return { type: 'fpga-upduino', title: 'tinyVision.ai UPduino v3', kind: 'board', board: 'upduino', vio: 3.3, prefix: 'F', dip: 48, size: artSize('upduino'), pins, bridges: power(pins) };
}
// the OrangeCrab (#6893), a Feather board 0.9 inch wide that straddles a breadboard's channel, seen from above, its
// micro-USB on the left: J2's 16 pins (its pin 1, RST, at the USB end) along its bottom edge, J1's 12 along its top edge,
// 0.8 inch over them and 0.4 inch to the right (the DIP's pins 1–28: J2's, then J1's); its pins named as its silkscreen,
// each its FPGA pin, its VUSB (the USB's 5 V), 3V3 and GND the breadboard's power; VBAT, EN, RST and AREF drawn, not pins
function orangecrab() {
  const rows = [...ORANGECRAB_J2.map(([s, p], j) => [s, j, 0, p, { conn: 'J2', no: j + 1 }]), ...ORANGECRAB_J1.map(([s, p], j) => [s, 4 + j, -8, p, { conn: 'J1' }])];
  const pins = rows.map(([name, dx, dy, loc, on], i) => {
    if (loc) return pin(i + 1, name, 'board', dx, dy, { loc, volts: 3.3, ...on });
    if (name === 'GND') return pin(i + 1, name, 'gnd', dx, dy, { supply: true, ...on });
    return name === '3V3' || name === 'VUSB' ? pin(i + 1, name, 'vcc', dx, dy, { supply: true, volts: name === 'VUSB' ? 5 : 3.3, ...on }) : null;
  }).filter(Boolean);
  return { type: 'fpga-orangecrab', title: 'GsD OrangeCrab', kind: 'board', board: 'orangecrab', vio: 3.3, prefix: 'F', size: artSize('orangecrab'), pins, bridges: power(pins) };
}
// the Colorlight i5 in its extension board (#6899), seen from above, its HDMI on its top edge: its headers P2..P6 (2 x 15)
// pad by pad (core/boards-ulx3s.js I5_HEADER_PADS), numbered as a ribbon cable's header, pin 1 its square pad on the outer
// row, its odd pins on that row, its even pins on the inner one; P3 and P2 along the top edge (pin 1 at their right end), P5
// and P6 along the bottom one, 25 rows down (pin 1 at their left end), P4 down the left edge, 6 rows down (pin 1 at its top);
// P3 and P5 in columns 0..14, P2 and P6 in 23..37, P4 in 0 (its outer column) and 1 (the part's pin 1 P2's, at column 37);
// each FPGA ball a pin, its 5V, 3V3 and GND the breadboard's power, NC not a pin; P1 (the Ethernet's) drawn, not pins
function colorlightI5() {
  const H = I5_HEADER_PADS, at = (pads, n) => pads[n % 2 ? 0 : 1];
  const row = (J, c0, r0, right) => header(J, Array.from({ length: 30 }, (_, i) => at(H[J], i + 1)[right ? 14 - col(i + 1) : col(i + 1)]),
    (n) => [(right ? c0 + 14 - col(n) : c0 + col(n)) - 37, (odd(n) ? r0 : r0 + (right ? 1 : -1))]);
  return kitBoard('colorlight-i5', 'Colorlight i5', [...row('P2', 23, 0, true), ...row('P3', 0, 0, true),
    ...header('P4', Array.from({ length: 30 }, (_, i) => at(H.P4, i + 1)[col(i + 1)]), (n) => [(odd(n) ? 0 : 1) - 37, 6 + col(n)]),
    ...row('P5', 0, 26, false), ...row('P6', 23, 26, false)]);
}
// (the ULX3S's J1: GP n on its outer column, GN n on its inner one, on row n + 2 (n < 7) or n + 4, its 3V3 and GND rows
// between; its J2 (#10726, its maker's ulx3s.kicad_pcb): the same upwards on the right edge, GP14 and GN14 lowest, its GP on
// its outer column, 36 from J1's, its 5V out over them, the 5V in beside it drawn, not a pin)
const ULX3S_ROW = (n) => n < 14 ? n + (n < 7 ? 0 : 2) : n < 21 ? 29 - n : 27 - n;
const ulx3sHeader = (J, n0, gp, gn, supplies) => [
  ...Array.from({ length: 14 }, (_, i) => n0 + i).flatMap((n) => [[`GP${n}`, gp, ULX3S_ROW(n), ULX3S_GP[n], 3.3, J], [`GN${n}`, gn, ULX3S_ROW(n), ULX3S_GN[n], 3.3, J]]),
  ...supplies.flatMap(([s, y]) => [[s, gp, y, s, null, J], [s, gn, y, s, null, J]])];
// (the MachXO3LF Starter Kit's strips: pin n at its right end's column less (n - 1) / 2, the odd pins on its upper row; J8
// four rows under J6, two before #10763: its pins' `was`)
const MACHXO3_PIN = (n) => [-Math.floor((n - 1) / 2) || 0, (n - 1) % 2];
// the Terasic boards (#6755): their headers' pins from their user manuals' figures, each named by its header and its
// number there (JP1_1…), its FPGA pin (core/boards-intel.js) or a supply
const resPins = (id, res) => BOARDS.find((b) => b.id === id).resources.find((r) => r.name === res).pins;
/** A Terasic 2 x 20 GPIO header's pins 1–40 (its 36 signals `sig` in order): 5V at 11, 3V3 at 29, GND at 12 and 30. */
export const terasicGpio40 = (sig) => { const s = [...sig]; return Array.from({ length: 40 }, (_, i) => ({ 10: '5V', 11: 'GND', 28: '3V3', 29: 'GND' })[i] ?? s.shift()); };
/** The DE10-Lite's Arduino Uno R3 header (its manual's Figure 3-19), as the Uno's (`uno()` above), from JP1's pin 1: its
 *  digital row 0.2 inch under JP1 (SCL, SDA: its Arduino_IO15, IO14; D13…D0), its power and analog row 1.9 inch under it;
 *  its AREF (not connected), NC and analog inputs (the MAX 10's ADC, not its I/O) drawn, not pins. */
export const DE10_ARDUINO = { top: ['SCL', 'SDA', null, 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', null, 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'],
  bottom: [null, null, null, null, null, '3V3', 'RESET', '3V3', '5V', 'GND', 'GND', '5V'], dx: 1, dy: 2, rows: 19 };
function de10Arduino() {
  const io = resPins('de10-lite', 'arduino_io'), loc = (s) => (s === 'SCL' ? io[15] : s === 'SDA' ? io[14] : s === 'RESET' ? resPins('de10-lite', 'arduino_reset_n')[0] : /^D\d+$/.test(s) ? io[+s.slice(1)] : s);
  const A = DE10_ARDUINO;
  return [...A.top.map((s, i) => s && [s, A.dx + i, A.dy, loc(s)]), ...A.bottom.map((s, i) => s && [s, A.dx + i, A.dy + A.rows, loc(s)])].filter(Boolean);
}
/** The DE0-Nano's 2 x 13 header JP3 (its manual's Figure 3-9), pins 1–26: its GPIO_2_IN0..2, GPIO_20..212, its analog
 *  inputs (the ADC's, not the FPGA's: '' drawn, not pins), 3V3 at 1, GND at 26. */
const de0NanoJp3 = () => { const ins = resPins('de0-nano', 'gpio_2_in'), io = resPins('de0-nano', 'gpio_2');
  return ['3V3', ins[0], ins[1], ins[2], ...io, '', '', '', '', '', '', '', '', 'GND']; };
const de0NanoGpio = (k) => { const ins = resPins('de0-nano', `gpio_${k}_in`), io = resPins('de0-nano', `gpio_${k}`); return [ins[0], io[0], ins[1], ...io.slice(1)]; };
// a header's pins as kitBoard's list: pin n (1…) at xy(n), its FPGA pin or supply; '' none (drawn); at was(n) before it moved
const header = (J, locs, xy, was) => locs.map((loc, i) => loc && [`${J}_${i + 1}`, ...xy(i + 1), loc, ...(was ? [undefined, undefined, was(i + 1)] : [])]).filter(Boolean);
const odd = (n) => n % 2, col = (n) => Math.floor((n - 1) / 2);
// (#6902) the Tang Primer Docks, seen from above: a Pmod's pins 1–6 in one row from column c0 (1–4 its FPGA pins, 5 GND,
// 6 3V3), 7–12 in the row under it; the 20K's four Pmods along its top edge (PMOD0_1…PMOD3_12) from Pmod 3 at the left, each
// with its 3V3 at its left end, pins 1–6 the upper row of Pmods 0 and 1, the lower one of 2 and 3 (its schematic, #10727; the
// places before, `was`: Pmod 0 first, columns 0, 7, 14, 23, pin 1 at the left of the upper row);
// the 25K's 40-pin header J3 along its top edge (its odd pins the inner row, pin 1 the part's; 11 and 12 drawn, not pins)
// and its Pmods J4, J5, J6 along its bottom edge, 9 rows down. Which end of a Pmod its pin 1 is: not verified on a board
const dockPmod = (J, locs, c0, r0) => [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, c0 + i, r0 + row, i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3']));
const tangPrimer20k = () => kitBoard('tangprimer20k', 'Sipeed Tang Primer 20K', PRIMER20K_PMODS.flatMap((locs, g) => dockPmod(`PMOD${g}`, locs, [0, 7, 14, 23][g], 0)
  .map(([name, x, y, loc], j) => [name, PRIMER20K_PMOD_COLS[g] + 5 - (j % 6), g > 1 ? 1 - y : y, loc, undefined, undefined, [x, y]])));
const tangPrimer25k = () => kitBoard('tangprimer25k', 'Sipeed Tang Primer 25K', [...header('J3', PRIMER25K_J3, (n) => [col(n), odd(n) ? 0 : -1]),
  ...PRIMER25K_PMODS.flatMap((locs, g) => dockPmod(`J${4 + g}`, locs, PRIMER25K_PMOD_AT.cols[g], PRIMER25K_PMOD_AT.row))]);
// (#8365) the iCEstick, seen from above, its USB plug on the left: J1 along its top edge and J3 along its bottom edge (9
// pitches under it, 8.65 on the board), pin 1 (3.3 V) at their right end, 2 GND, 3..10 their FPGA pins leftwards; the Pmod
// J2 upright between them (2 and 3 pitches from pin 1's column, its rows 2..7 under J1): pins 1..6 its right column bottom
// to top (1..4 its FPGA pins, 5 GND, 6 3V3), 7..12 its left column
const icestickRow = (J, locs, dy) => ['3V3', 'GND', ...locs].map((loc, j) => [`${J}_${j + 1}`, -j || 0, dy, loc]);
const icestickPmod = () => [0, 1].flatMap((c) => [0, 1, 2, 3, 4, 5].map((i) => [`J2_${c * 6 + i + 1}`, -2 - c, 7 - i, i < 4 ? ICESTICK_PMOD[c * 4 + i] : i === 4 ? 'GND' : '3V3']));
const icestick = () => kitBoard('icestick', 'Lattice iCEstick', [...icestickRow('J1', ICESTICK_J1, 0), ...icestickRow('J3', ICESTICK_J3, 9), ...icestickPmod()]);
// (its VGA on a breadboard, wired to J2 and J3: the board's pins all its, drawn as the iCEstick's)
const icestickVga = () => ({ ...icestick(), type: 'fpga-icestick-vga', title: 'Lattice iCEstick + VGA', board: 'icestick-vga', art: 'icestick' });
// Pmods along a board's top edge ([name, its balls, its pin 1's column]), pins 1–6 on the inner row, 7–12 on the row over it
const topPmods = (list) => list.flatMap(([J, locs, dx]) =>
  [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, ...pmodPlace({ dx, dy: 0, dir: 'h' }, row, i), i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3'])));
const KIT_BOARDS = [
  kitBoard('icebreaker', '1BitSquared iCEBreaker', [[ICEBREAKER_PMOD1A, '1A', 0], [ICEBREAKER_PMOD1B, '1B', 9]].flatMap(([locs, P, dx]) =>   // (PMOD1B 9 pitches from PMOD1A, 10 before #10724: its pins' `was`)
    [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`P${P}${row * 6 + i + 1}`, ...pmodPlace({ dx, dy: 0, dir: 'h' }, row, i), i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3', undefined, undefined,
      dx ? pmodPlace({ dx: 10, dy: 0, dir: 'h' }, row, i) : undefined])))),
  kitBoard('ulx3s', 'Radiona ULX3S', [...ulx3sHeader('J1', 0, 0, 1, [['3V3', -2], ['GND', -1], ['3V3', 7], ['GND', 8], ['GND', 16], ['3V3', 17]]),
    ...ulx3sHeader('J2', 14, 36, 35, [['3V3', 17], ['GND', 16], ['3V3', 8], ['GND', 7], ['GND', -1]]), ['5V', 36, -2, '5V', null, 'J2']]),
  kitBoard('step-mxo2', 'STEP-MXO2 V1.1', [...STEP_P1.map(([t, b], j) => [`P1_${j + 1}`, j, 0, b ?? t]), ...STEP_P2.map(([t, b], j) => [`P2_${j + 1}`, 19 - j, 6, b ?? t])]),
  // (J6's and J8's FPGA pins, then their 3V3 and GND, #10771)
  kitBoard('machxo3-sk', 'Lattice MachXO3LF Starter Kit', [...[['J6', MACHXO3_J6, 0], ['J8', MACHXO3_J8, 4]].flatMap(([J, balls, dy]) => balls.map((b, i) => b && [J, i + 1, dy, b]).filter(Boolean)),
    ...[['J6', [1, 2, 11, 12, 21, 22], 0], ['J8', [1, 2, 11, 12], 4]].flatMap(([J, ns, dy]) => ns.map((n) => [J, n, dy, n < 3 ? '3V3' : 'GND']))].map(([J, n, dy, loc]) => {
    const [x, y] = MACHXO3_PIN(n);
    return [`${J}_${n}`, x, y + dy, loc, 3.3, undefined, dy ? [x, y + 2] : undefined];
  })),
  // (#9212: JP5 upright on its left edge, its odd pins in its outer column; its Pmods upright on its right edge, pins 1–6 in
  // their inner column, #10762)
  kitBoard('crosslink-nx-evn', 'Lattice CrossLink-NX Evaluation Board', [...NEXUS_JP5.map((loc, i) => [`JP5_${i + 1}`, i % 2, Math.floor(i / 2), loc]),
    ...NEXUS_PMODS.flatMap(([J, locs, dy, was]) => [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, 53 + row, dy + i,
      i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3', undefined, undefined, [56 - row, was + i]])))]),
  kitBoard('certus-nx-versa', 'Lattice Certus-NX Versa Evaluation Board', topPmods(VERSA_PMODS)),   // (#9212)
  kitBoard('tangnano9k', 'Sipeed Tang Nano 9K', [[TANG_J7, 'J7', 0], [TANG_J6, 'J6', 9]].flatMap(([row, J, dy]) =>
    row.map((p, j) => [`${J}_${j + 1}`, j, dy, p, +tang9kStandard(p).slice(-2) / 10]))),   // (each at its bank's voltage, #9709)
  // (#6641: J5 along its top edge, J6 along its bottom edge, pin 1 of each at the USB-C's end)
  kitBoard('tangnano20k', 'Sipeed Tang Nano 20K', [[TANG20K_J5, 'J5', 0], [TANG20K_J6, 'J6', 8]].flatMap(([row, J, dy]) => row.map((p, j) => [`${J}_${j + 1}`, j, dy, p]))),
  // (#6961: P7 along its top edge, P6 along its bottom edge, pin 1 of each at the HDMI's end (the right), each pin at its bank's
  // volts (1.8, 2.5 or 3.3); its 1V8 and 2V5 drawn, not pins)
  kitBoard('tangnano4k', 'Sipeed Tang Nano 4K', [[TANG4K_P7, 'P7', 0], [TANG4K_P6, 'P6', 8]].flatMap(([row, P, dy]) =>
    row.map((p, j) => [`${P}_${j + 1}`, -j || 0, dy, p, +tang4kStandard(p).slice(-2) / 10]))),
  // (#6984) the Tang Nano 1K: P5 along its top edge, P4 along its bottom edge 7 pitches under it, pin 1 at the right
  kitBoard('tangnano1k', 'Sipeed Tang Nano 1K', [[TANG1K_P5, 'P5', 0], [TANG1K_P4, 'P4', 7]].flatMap(([row, P, dy]) => row.map((p, j) => [`${P}_${j + 1}`, -j || 0, dy, p]))),
  // (#6748: J17A and J17B along its top edge, 0.9 inch apart, pins 1–6 on the inner row, 7–12 on the row over it; their
  // VPMOD at 3.3 V, its jumper JP14's place for a Pmod)
  kitBoard('gatemate-evb', 'Cologne Chip GateMate FPGA Evaluation Board', topPmods([['J17A', GATEMATE_J17A, 0], ['J17B', GATEMATE_J17B, PMOD_W]])),
  // (#6755: the DE10-Lite's JP1 along its top edge, its odd pins on the inner row, and its Arduino header; the DE0-CV's JP1
  // and JP2 upright on its right, their odd pins on the left column; the DE0-Nano's JP1 along its top edge and JP2 along its
  // bottom edge, their odd pins on the inner rows, JP1's pin 1 at the left, JP2's at the right (at the left before #10730), and
  // JP3 upright on its right edge)
  kitBoard('de10-lite', 'Terasic DE10-Lite', [...header('JP1', terasicGpio40(resPins('de10-lite', 'gpio')), (n) => [col(n), odd(n) ? 0 : -1]), ...de10Arduino()]),
  kitBoard('de0-cv', 'Terasic DE0-CV', [['JP1', 'gpio_0', 0], ['JP2', 'gpio_1', 8]].flatMap(([J, res, dx]) =>
    header(J, terasicGpio40(resPins('de0-cv', res)), (n) => [dx + (odd(n) ? 0 : 1), col(n)]))),
  kitBoard('de0-nano', 'Terasic DE0-Nano', [...header('JP1', terasicGpio40(de0NanoGpio(0)), (n) => [col(n), odd(n) ? 0 : -1]),
    ...header('JP2', terasicGpio40(de0NanoGpio(1)), (n) => [19 - col(n), odd(n) ? 16 : 17], (n) => [col(n), odd(n) ? 16 : 17]),
    ...header('JP3', de0NanoJp3(), (n) => [21 + (odd(n) ? 0 : 1), 2 + col(n)])]),
  upduino(),
  orangecrab(),
  colorlightI5(),
  tangPrimer20k(),
  tangPrimer25k(),
];

// (#6750) the Arty S7: its Pmods JA..JD along its top edge (its shield headers drawn, not in its description: no pins);
// the EDGE Spartan 6: its expansion header J5 (2 x 10, upright on its right edge), its odd pins in its left column, its
// even ones in its right, top to bottom: 5V, GND, 3V3, GND, then its GPIO0..15 (its description's gpio, J5 pin 5 + n)
const ARTY_S7 = { id: 'arty-s7', title: 'Digilent Arty S7', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 2, at: ARTY_S7_PMODS };
/** The EDGE Spartan 6's J5, pin 1 first: a supply's name or the GPIO's FPGA pin. */
export const EDGE_J5 = ['5V', 'GND', '3V3', 'GND', ...BOARDS.find((x) => x.id === 'edge-spartan6').resources.find((r) => r.name === 'gpio').pins];
const edge = () => kitBoard('edge-spartan6', 'EDGE Spartan 6', EDGE_J5.map((p, i) => [`J5_${i + 1}`, i % 2, i >> 1, p]));
// (#6883) RealDigital's Boolean Board and Urbana: their Pmod+ headers (2 x 15, upright on their edges), a Pmod at each end and
// 3 rows between them; a Pmod's pins 1–6 the column nearer the edge, 7–12 the other, its 1–4 and 7–10 its FPGA's balls, 5
// and 11 GND, 6 and 12 3V3 at the header's end, its pin 1 the farthest from them (the Board Emulator's drawings,
// emulator-boolean.js and emulator-urbana.js, their 3V3 and GND names; which end its pin 1 is: not verified on a board).
// The Boolean's JA under JB on its left edge, JD under JC on its right, its rows between them drawn, not pins; the Urbana's
// JA under JB on its left edge, JAB's 6 pins between them (JAB_0..2 the outer column, top to bottom). Pin 1 JA1
/** Where a RealDigital board's Pmod+ pins are (#6883): each Pmod's [outer, inner] column and the rows of its pins 1–6, on
 *  the grid from the part's pin 1 (JA1); the Urbana's JAB its columns and rows too. */
export const RD_PMODS = {
  boolean: { ja: [[0, 1], [0, 1, 2, 3, 4, 5]], jb: [[0, 1], [-4, -5, -6, -7, -8, -9]], jc: [[46, 45], [-4, -5, -6, -7, -8, -9]], jd: [[46, 45], [0, 1, 2, 3, 4, 5]] },
  urbana: { ja: [[0, 1], [0, -1, -2, -3, -4, -5]], jb: [[0, 1], [-9, -10, -11, -12, -13, -14]], jab: [[0, 1], [-8, -7, -6]] },
};
const RD_TITLE = { boolean: 'RealDigital Boolean Board', urbana: 'RealDigital Urbana' };
const realDigital = (id) => kitBoard(id, RD_TITLE[id], Object.entries(RD_PMODS[id]).flatMap(([res, [cols, rows]]) => {
  const locs = gpioOf(id, res);
  if (res === 'jab') return locs.map((loc, i) => [`JAB_${i}`, cols[Math.floor(i / 3)], rows[i % 3], loc]);
  return [0, 1].flatMap((c) => rows.map((r, i) => [`${res.toUpperCase()}${c * 6 + i + 1}`, cols[c], r, i < 4 ? locs[c * 4 + i] : i === 4 ? 'GND' : '3V3']));
}));


// the boards with a VGA module or connector on a header (#6753, Pedro's choice: the board drawn as its own with the
// module over the header's pins it covers, those not the part's; its other pins kept): each its board, its base board,
// the pins it covers (a rectangle of the base part's grid, its VGA's pins in it; or several, on headers apart, #6902) and
// the module's name
const VGA_BOARDS = [
  ['icebreaker-vga', 'icebreaker', { x0: 0, x1: 14, y0: -1, y1: 0 }, 'PmodVGA'],   // (the PmodVGA over both Pmods, 1A and 1B)
  ['ulx3s-vga', 'ulx3s', { x0: 0, x1: 1, y0: 0, y1: 9 }, 'VGA'],   // (J1's rows of GP0..GP7, GN0..GN7)
  ['step-mxo2-vga', 'step-mxo2', { x0: 4, x1: 13, y0: 6, y1: 6 }, 'VGA'],   // (P2_7..P2_16)
  ['machxo3-sk-vga', 'machxo3-sk', { x0: -6, x1: -1, y0: 4, y1: 5 }, 'VGA'],   // (J8_3..J8_14)
  ['tangnano9k-vga', 'tangnano9k', { x0: 0, x1: 9, y0: 0, y1: 0 }, 'VGA'],
  ['crosslink-nx-evn-vga', 'crosslink-nx-evn', { x0: 53, x1: 54, y0: -7, y1: 7 }, 'VGA'],   // (its VGA board over PMOD0 and PMOD1, #9212)   // (J7_1..J7_10)
  // (its VGA over PMOD0 and PMOD1's pins 1–6: PMOD1's 7..10 the examples' switches SW4..SW7, #9212)
  ['certus-nx-versa-vga', 'certus-nx-versa', [{ x0: 9, x1: 14, y0: -1, y1: 0 }, { x0: 18, x1: 23, y0: 0, y1: 0 }], 'VGA'],
  ['gatemate-evb-vga', 'gatemate-evb', { x0: 0, x1: 14, y0: -1, y1: 0 }, 'VGA'],   // (its VGA board over both Pmods, J17A and J17B, #6760)
  ['orangecrab-vga', 'orangecrab', { x0: 4, x1: 13, y0: 0, y1: 0 }, 'VGA'],   // (J2's A0..A5, SCK, MOSI, MISO and 0, #6893)
  // (#6902: Pmod 2's pins 7..10 and Pmod 3; J6's pins 7..10 and J3's 1..6)
  ['tangprimer20k-vga', 'tangprimer20k', [{ x0: 10, x1: 13, y0: 0, y1: 0 }, { x0: 0, x1: 5, y0: 0, y1: 1 }], 'VGA'],
  ['tangprimer25k-vga', 'tangprimer25k', [{ x0: 16, x1: 19, y0: 10, y1: 10 }, { x0: 0, x1: 2, y0: -1, y1: 0 }], 'VGA'],
  ['tangnano4k-vga', 'tangnano4k', { x0: -9, x1: 0, y0: 0, y1: 0 }, 'VGA'],   // (P7_1..P7_10, #6961)
  ['tangnano1k-vga', 'tangnano1k', [{ x0: -8, x1: 0, y0: 7, y1: 7 }, { x0: -12, x1: -12, y0: 7, y1: 7 }], 'VGA'],   // (P4_1..P4_9 and P4_13, #6984)
  ['upduino-vga', 'upduino', [{ x0: 0, x1: 5, y0: -7, y1: -7 }, { x0: 12, x1: 15, y0: 0, y1: 0 }], 'VGA'],   // (J2_19..J2_24 and J3_9..J3_12, #10936)
  // (J6_1..J6_10, LED0's and LED1's lines among them, and J5_5 and J5_6, #10936)
  ['tangnano20k-vga', 'tangnano20k', [{ x0: 0, x1: 9, y0: 8, y1: 8 }, { x0: 4, x1: 5, y0: 0, y1: 0 }], 'VGA'],
  ['papilio-one-vga', 'papilio-one', { x0: -2, x1: -1, y0: 0, y1: 9 }, 'VGA'],   // (wing B's B0..B9, the supplies beside them under it, #10936)
];
/** A VGA board's covered pins' rectangle on its part's grid (or a list of them, #6902), and its module's name, by its board's id (#6753). */
export const VGA_OVER = Object.fromEntries(VGA_BOARDS.map(([id, , over, module]) => [id, { over, module }]));
// (#10936: the + VGA boards newer than their board's pins' older places: no saved circuit has a wire on one)
const VGA_NEW = ['papilio-one-vga', 'upduino-vga'];
function vgaBoard([id, base, over]) {
  const b = base === 'papilio-one' ? papilio() : KIT_BOARDS.find((d) => d.board === base), under = (q) => [over].flat().some((o) => q.dx >= o.x0 && q.dx <= o.x1 && q.dy >= o.y0 && q.dy <= o.y1);
  // (a pin's older place, `was`, kept: a circuit saved then has its wires there; but VGA_NEW's)
  const pins = b.pins.filter((q) => !under(q)).map(({ was, ...q }, i) => ({ ...q, ...(was && !VGA_NEW.includes(id) ? { was } : {}), n: i + 1 }));
  return { ...b, type: `fpga-${id}`, title: BOARDS.find((x) => x.id === id).name, board: id, art: base, pins, bridges: power(pins) };
}



// (#6758) Terasic's 2 x 20 GPIO headers (each 36 of the FPGA's pins, GPIO_n[0..35] in the board's description): its pin 1
// GPIO[0] … pin 10 GPIO[9], 11 5V, 12 GND, 13 GPIO[10] … 28 GPIO[25], 29 3V3, 30 GND, 31 GPIO[26] … 40 GPIO[35] (the
// manuals' pin arrangement figures); the DE10-Nano's Arduino header too (its ARDUINO_IO0..15, its RESET; its AREF, IOREF,
// VIN and analog pins, the ADC's, drawn, not pins)
const gpioOf = (id, res) => BOARDS.find((x) => x.id === id).resources.find((r) => r.name === res).pins;
// a header's pins as a kit board's: `J`_n, at(n) its place on the grid from the part's pin 1 (terasicGpio40's, #6755),
// was(n) the one it had before it moved
const header40 = (id, res, J, at, was) => terasicGpio40(gpioOf(id, res)).map((loc, i) => [`${J}_${i + 1}`, ...at(i + 1), loc, ...(was ? [undefined, undefined, was(i + 1)] : [])]);
// (the DE1-SoC's JP1 and JP2 and the DE2-115's JP5 upright, their odd pins in their left column, top to bottom; the
// DE10-Nano's JP1 along its top edge, its odd pins in its inner row, left to right, its JP7 along its bottom edge turned
// round, its pin 1 at its right end, 24 rows under JP1: 23.8 on the board, 22 before #10731)
const upright = (dx) => (n) => [dx + (n - 1) % 2, (n - 1) >> 1];
/** The DE10-Nano's Arduino header (the Uno's, its D7..D0 0.04 inch further right, as the Uno part's): its rows' pins left
 *  to right (null: drawn, not a pin), J2 and J3 two rows under JP1 (2.4 on the board), J4 and J5 three rows over JP7 (2.4), 19 rows apart as on the board. */
export const DE10_NANO_ARDUINO = { j2: ['IO15', 'IO14', null, 'GND', 'IO13', 'IO12', 'IO11', 'IO10', 'IO9', 'IO8'], j3: ['IO7', 'IO6', 'IO5', 'IO4', 'IO3', 'IO2', 'IO1', 'IO0'],
  j4: [null, null, 'RESET', '3V3', '5V', 'GND', 'GND', null], at: { j2: [0, 2], j3: [11, 2], j4: [4, 21], j5: [13, 21] } };
function de10NanoArduino() {
  const io = gpioOf('de10-nano', 'arduino_io'), reset = gpioOf('de10-nano', 'arduino_reset_n')[0], { at } = DE10_NANO_ARDUINO;
  return ['j2', 'j3', 'j4'].flatMap((j) => DE10_NANO_ARDUINO[j].map((p, i) => p && [p, at[j][0] + i, at[j][1], /^IO/.test(p) ? io[+p.slice(2)] : p === 'RESET' ? reset : p, null, j.toUpperCase()])).filter(Boolean);
}
const TERASIC_BOARDS = [
  kitBoard('de1-soc', 'Terasic DE1-SoC', [...header40('de1-soc', 'gpio_0', 'JP1', upright(0)), ...header40('de1-soc', 'gpio_1', 'JP2', upright(8))]),
  kitBoard('de10-nano', 'Terasic DE10-Nano', [...header40('de10-nano', 'gpio_0', 'JP1', (n) => [(n - 1) >> 1, (n - 1) % 2 ? -1 : 0]),
    ...header40('de10-nano', 'gpio_1', 'JP7', (n) => [19 - ((n - 1) >> 1), 24 + (n - 1) % 2], (n) => [19 - ((n - 1) >> 1), 22 + (n - 1) % 2]), ...de10NanoArduino()]),
  kitBoard('de2-115', 'Terasic DE2-115', header40('de2-115', 'gpio', 'JP5', upright(0))),
];


// ------------------------------------------------------------------ an FPGA board's own I/O as its pins
// (#8931) each of an FPGA board's LEDs, switches, buttons, its display's segment lines and anodes, its clocks, its VGA's,
// PS/2's and serial port's pins (a resource's pin of its description, core/boards.js, that no connector's pin is) a pin a
// wire reaches, as a connector's: its package pin's (`loc`), the way the design's port on it goes. Its place on the board
// is its Show inside point (core/board-chip-wiring.js chipPoints, by its drawing, web/js/emulator-*.js: BOARD_IO's), and
// the pin is there, on the part's own pin (#9079: off the grid, to a hundredth of its step; no lead, no second pin); a
// wire's end is on it (core/circuit.js keeps such an end off the grid). `grid` is the grid point it had before #9079 (the
// nearest one no other pin of the board took), where a saved wire to it ends: moved onto it as the circuit is read. Such
// a pin is `onboard`: on the board, not on a breadboard's hole under it (core/circuit-net.js).

const upper = (s) => String(s ?? '').toUpperCase();

/** The name of pin `k` of the resource `r` of a board: its resource's and its number (LED0, MCLK); a Pmod's by its connector's
 *  pins, 1–4 and 7–10, as its silkscreen (JA1, JA7: a Cmod A7's, #9712); its own of its resource's `names` (FX2_IO21, #8997). */
export const ioName = (r, k) => r.names?.[k] ?? `${upper(r.name)}${r.pins.length < 2 ? '' : /^j[a-f]$/.test(r.name) && r.pins.length === 8 ? k + (k < 4 ? 1 : 3) : k}`;

/** The grid point nearest (x, y) not in `taken` (keys 'dx,dy'): the nearest first, then the higher, then the left one. */
export function nearestFree(x, y, taken) {
  const cx = Math.round(x), cy = Math.round(y);
  for (let r = 0; ; r++) {
    const free = [];
    for (let dy = cy - r; dy <= cy + r; dy++) for (let dx = cx - r; dx <= cx + r; dx++) if (!taken.has(`${dx},${dy}`)) free.push([dx, dy, Math.hypot(dx - x, dy - y)]);
    // (a point beyond r of (cx, cy) is more than r + 0.5 from (x, y): one within it is the nearest free)
    const best = free.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0])[0];
    if (best && best[2] <= r + 0.5) return [best[0], best[1]];
  }
}

/** The I/O pins of the board part `d`, each at its own standard's level (#5496; none given: the board's) (its definition, its connectors' pins in `d.pins`; `art` its drawing's BOARD_ART
 *  entry; `points` core/board-io-table.js boardIoPoints): [{ n, name (LED0, SW3, MCLK: its resource's, as Show inside names it), dir: 'board', dx, dy, loc, volts,
 *  onboard: true, grid: [x, y] (its grid point before #9079), moved: [x, y] (its place before its drawing was corrected, #10498), marked: true (when its header's pins moved with it, #10727), older: [x, y] (its first place, moved twice, #10748) }], dx, dy its place on the board (in grid steps from pin 1,
 *  to a hundredth), numbered after its other pins; none for a board whose drawing places no I/O. */
export function ioPins(d, art, boardIoPoints, boardIoWas) {
  const points = boardIoPoints(d?.art ?? d?.board), before = VGA_NEW.includes(d?.board) ? null : boardIoWas?.(d?.art ?? d?.board), board = BOARDS.find((b) => b.id === d?.board);
  if (!points || !board || !art) return [];
  const taken = new Set((d.pins ?? []).map((q) => `${q.dx},${q.dy}`)), seen = new Set((d.pins ?? []).filter((q) => q.loc).map((q) => upper(q.loc)));
  const names = new Set((d.pins ?? []).map((q) => upper(q.name)));
  let n = Math.max(0, ...(d.pins ?? []).map((q) => q.n));
  const out = [];
  for (const r of board.resources ?? []) {
    (r.pins ?? []).forEach((loc, k) => {
      const p = points[`${r.name} ${k}`], w = before?.[`${r.name} ${k}`], name = ioName(r, k);
      if (!loc || !p || seen.has(upper(loc)) || names.has(name)) return;
      seen.add(upper(loc));
      names.add(name);
      const x = (p[0] - art.pin1[0]) / art.pitch, y = (p[1] - art.pin1[1]) / art.pitch, grid = nearestFree(x, y, taken);
      taken.add(`${grid[0]},${grid[1]}`);
      out.push({ n: ++n, name, dir: 'board', dx: r2(x), dy: r2(y), loc, volts: ioVolts(r.pinIostandards?.[loc] || r.iostandard) ?? d.vio ?? 3.3, onboard: true, grid, ...(w ? { moved: w.slice(0, 2).map(r2), ...(w[2] ? { marked: true } : {}), ...(w[3] ? { older: w[3].map(r2) } : {}) } : {}) });
    });
  }
  return out;
}

/** The boards as parts: the Arduinos, the ESP32, the Picos (#5898), the Explorer 16/32 (#5484), then the FPGA boards (the Cmods' DIPs, #6636, #10748);
 *  an FPGA board's own I/O pins after its connectors' (#8931, ioPins), once their table is loaded (loadBoardIo). */
export const BOARD_PARTS = [...MCU_BOARD_PARTS, ...FPGA_BOARDS.map(fpgaBoard), cmodS6(), cmodA7(), papilio(), ...KIT_BOARDS, ...TERASIC_BOARDS, fpgaBoard(ARTY_S7), edge(), realDigital('boolean'), realDigital('urbana'), icestick(), ...VGA_BOARDS.map(vgaBoard), icestickVga()];

/** The FPGA boards' own I/O pins added to BOARD_PARTS, from their points' table (core/board-io-table.js). */
function addIoPins({ boardIoPoints, boardIoWas }) {
  for (const d of BOARD_PARTS) {
    const io = ioPins(d, BOARD_ART[d.art ?? d.board], boardIoPoints, boardIoWas);
    if (io.length) d.pins = [...d.pins, ...io];
  }
}

// (Node, its tests' DOM stubs too: the table read at once, with require, which a top-level await cannot be: in the page's
// single-file bundle one stops its start, #8992; the page and the bench's worker load it before it is read, loadBoardIo)
let ioLoad = globalThis.process?.versions?.node
  ? Promise.resolve(addIoPins(globalThis.process.getBuiltinModule('node:module').createRequire(import.meta.url)('./board-io-table.js')))
  : null;
/** The FPGA boards' own I/O pins added to BOARD_PARTS (#8931, ioPins), their points' table read (core/board-io-table.js,
 *  #8992: not a module of the page's start-up): once; Node at once (above); the page before a project opens
 *  (web/js/project.js) and a circuit's editor mounts (web/js/drawings.js); the bench's worker before its run
 *  (core/bench-host.js). */
export function loadBoardIo() {
  return (ioLoad ??= import('./board-io-table.js').then(addIoPins));
}

// ------------------------------------------------------------------ the System's instruments
// The bench's instruments that are a System's nodes (#6431, #6433): a Terminal (a computer's serial terminal, its UART
// joined to a board's by a cable) and an MQTT broker (a network the boards whose MQTT interface names it join: no cable,
// its `links` its own). Each is a part of kind 'node' (`node` its node kind, core/bench-doc.js). The Terminal's TX and
// RX are its USB-serial cable's end, under its screen, where a cable's wires land (its UART `serial`'s, as the System's
// wiring names them: `as`); the broker has no pins. Drawn by web/js/circuit-draw-node.js, its size here from its place
// (its pin 1; the editor's Fit, its body).
/** A Terminal: a terminal node, its one UART `serial`. */
export const TERMINAL = { type: 'terminal', title: 'Terminal', kind: 'node', node: 'terminal', prefix: 'T',
  pins: [{ n: 1, name: 'TX', dir: 'board', dx: 0, dy: 0, as: 'serial.tx' }, { n: 2, name: 'RX', dir: 'board', dx: 1, dy: 0, as: 'serial.rx' }], size: { x0: -1, y0: -7, x1: 7, y1: 0.5 } };
/** An MQTT broker: a broker node, its interface `mqtt`. */
export const MQTT_BROKER = { type: 'mqtt-broker', title: 'MQTT broker', kind: 'node', node: 'broker', prefix: 'MB', pins: [], size: { x0: 0, y0: 0, x1: 7, y1: 4.5 } };
export const INSTRUMENTS = [TERMINAL, MQTT_BROKER];
