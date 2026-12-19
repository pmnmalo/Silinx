// The boards as a circuit's parts (#5215, the Systems' phase 2, docs/SPECIFICATION.md): the Arduino Uno and Nano and the FPGA
// boards (and the ESP32 DevKitC, #5495; the Explorer 16/32, #5484) with their real pins, drawn where their headers are on the 0.1 inch grid, so that a circuit can show what lies
// between the boards of a System (a level shifter, LEDs, buttons). Their pins are the System's: a microcontroller's its
// board's (core/bench-doc.js MCU_BOARDS: D0…D13, A0…), an FPGA board's its Pmod connectors' (core/boards.js: JA1…,
// each with its package pin). A board powers the breadboard: its 5V (3V3) and GND pins drive a 1 and a 0, as the supply's
// terminals; its other pins drive nothing in the circuit alone (a System's node drives them: its program, its design).
// Each is drawn as the emulators draw it (#5366: the Board Emulator's Basys2 and Nexys2, the System Emulator's Arduinos,
// web/js/emulator-*.js): its drawing's size in pixels, its pitch (0.1 inch) and where its pin 1 (the part's place) is on
// it are ART's, its body on the grid the drawing's. Isomorphic module.
import { mcuBoard } from './bench-doc.js';
import { BOARDS, UPDUINO_J2, UPDUINO_J3, ICESTICK_J1, ICESTICK_J3, ICESTICK_PMOD } from './boards.js';
import { ORANGECRAB_J1, ORANGECRAB_J2, I5_HEADER_PADS } from './boards-ulx3s.js';
import { TANG20K_J5, TANG20K_J6, TANG4K_P6, TANG4K_P7, tang4kStandard, TANG1K_P4, TANG1K_P5, PRIMER20K_PMODS, PRIMER20K_PMOD_COLS, PRIMER25K_PMODS, PRIMER25K_J3, PRIMER25K_PMOD_AT } from './boards-tangnano9k.js';
import { PIM_PINS } from '../packages/silinx-pic24/src/explorer1632-pins.js';

const pin = (n, name, dir, dx, dy, more = {}) => ({ n, name, dir, dx, dy, ...more });
// the power pins: a supply's terminals (supply: true), the pins of one name (every GND, every 3V3) joined inside the board
const power = (pins) => {
  const of = (name) => pins.filter((p) => p.supply && p.name === name).map((p) => p.n);
  return [...new Set(pins.filter((p) => p.supply).map((p) => p.name))].map(of).flatMap((ns) => ns.slice(1).map((n) => [ns[0], n]));
};

/** The boards' drawings (#5366): { w, h } in pixels, its pitch in pixels, pin1 the part's pin at dx 0, dy 0 on it; `lcd`: its
 *  character LCD written on it in Try it (#8372, #8496). */
export const BOARD_ART = {
  'arduino-uno': { w: 486, h: 378, pitch: 18, pin1: [151.2, 18] },     // (2.7 x 2.1 inch; SCL 0.84 inch from its left edge)
  'arduino-nano': { w: 415.2, h: 175.2, pitch: 24, pin1: [39.6, 159.6] },   // (1.73 x 0.73 inch)
  'esp32-devkitc': { w: 514, h: 264, pitch: 24, pin1: [41, 252] },       // (54.4 x 27.9 mm; its headers 1 inch apart, #5495)
  // (#6645, Espressif's dimension drawings: the ESP32-C3-DevKitM-1, 38.9 x 25.4 mm, its module's antenna past its end (the
  // drawing 4.4 mm longer); the ESP32-S3-DevKitC-1, 62.7 x 25.4 mm with its USB sockets; their rows 0.9 inch apart, 1.27 mm
  // from the edges, their pin 1 J1's, the left of the bottom row)
  'esp32-c3-devkitm': { w: 410, h: 240, pitch: 24, pin1: [58, 228] },
  'esp32-s3-devkitc': { w: 593, h: 240, pitch: 24, pin1: [13, 228] },
  // (51 x 21 mm, #5898: its 20 pins a side 0.1 inch apart, 1.37 mm from its ends, its rows 0.7 inch apart)
  pico: { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  'pico-w': { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  pico2: { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  'pico2-w': { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  // (6.0 x 4.4 inch, web/js/emulator-explorer.js: its pin 1 J46's 1, the bottom of its right row)
  'explorer-1632': { w: 708, h: 510, pitch: 11.4, pin1: [501.1, 458.3] },
  // (51.6 x 42 mm at 8 pixels a millimetre, #6646, web/js/emulator-microbit-art.js: plugged into an edge connector's
  // breakout, its pins a row 0.1 inch apart under the board)
  'microbit-v2': { w: 412.8, h: 384, pitch: 20.32, pin1: [3.2, 368] },
  // (#6647: the Blue Pill, 53 x 22.8 mm, its rows of 20 pins 0.6 inch apart, centred; the Nucleo-64, 70 x 82.5 mm with its
  // ST-Link's part at the top, its morpho connectors CN7 and CN10 (2 x 19 each) by its long edges, its pin 1 CN7's 1)
  bluepill: { w: 500, h: 215, pitch: 24, pin1: [22, 179.5] },
  'nucleo-f401re': { w: 496, h: 585, pitch: 18, pin1: [18, 234] },
  // (the MSP430 LaunchPads, #6648, by TI's photographs (SLAU772, SLAU739) at the BoosterPack's 1.8 inch between J1 and J2:
  // the MSP-EXP430G2ET 2.29 x 2.98 inch, the MSP-EXP430FR2433 2.39 x 3.17 inch, J1's pin 1 (3V3) about 1.57 inch from the
  // top edge)
  'msp-exp430g2et': { w: 412, h: 536, pitch: 18, pin1: [43, 283] },
  'msp-exp430fr2433': { w: 430, h: 571, pitch: 18, pin1: [47.5, 284] },
  basys2: { w: 840, h: 556, pitch: 19.4, pin1: [113, 48] },
  nexys2: { w: 860, h: 720, pitch: 15.5, pin1: [299.5, 49.5] },
  // (122 x 83 mm, #6433: 48 pitches across; its pin 1 JE's 1, the outer row of the bottom edge's first Pmod)
  'zybo-z7': { w: 900, h: 614, pitch: 18.75, pin1: [132, 542] },
  // (#6602: their Pmods' pins 0.1 inch apart; the Basys3's pin 1 JA's 1, the top of its left edge's outer column; the
  // Nexys A7's JA's 1, on its right edge; the Arty Z7's JA's 1, the left of its top edge's outer row)
  basys3: { w: 900, h: 600, pitch: 18, pin1: [64, 94] },
  'nexys-a7': { w: 900, h: 820, pitch: 18, pin1: [838, 371] },
  'arty-z7': { w: 900, h: 675, pitch: 18, pin1: [522, 92] },
  // (#6635: 4.3 x 3.4 inch, a 0.1 inch 21 pixels; its pin 1 JA's 1, the left of its top edge's outer row)
  'arty-a7': { w: 903, h: 714, pitch: 21, pin1: [117, 92] },
  // (#6607: the Nexys3's pin 1 JA's 1, the left of its top edge's outer row, its Pmods 0.1 inch a 17 pixels; the Atlys's
  // its one Pmod's 1 (its silkscreen's JB), the left of its bottom edge's outer row; its drawing the VHDCI module's too)
  nexys3: { w: 900, h: 930, pitch: 17, pin1: [208, 72] },
  atlys: { w: 1100, h: 780, pitch: 18, pin1: [322, 696] },
  // (#6610, the Spartan-3 boards: the S3A Starter's pin 1 J18's 1, the top of its right edge's accessory header, its
  // headers 0.1 inch a 10.5 pixels; the Papilio One's wing A's top hole, its rows 0.1 inch a 19.4; the S3E Starter, the
  // S3 Starter and the Elbert V2 no pins (their headers not in their descriptions): their top left corner)
  's3a-starter': { w: 820, h: 890, pitch: 10.5, pin1: [783, 743], lcd: true },
  'papilio-one': { w: 800, h: 782, pitch: 19.4, pin1: [757.8, 283] },
  's3e-starter': { w: 860, h: 736, pitch: 10.5, pin1: [0, 0], lcd: true },
  's3-starter': { w: 900, h: 565, pitch: 10, pin1: [0, 0] },
  'elbert-v2': { w: 900, h: 650, pitch: 22, pin1: [0, 0] },
  // (#6612: the Mimas V2's headers 0.1 inch a 19.5 pixels, the Cmod S6's DIP pins a 36; no pins either)
  'mimas-v2': { w: 900, h: 600, pitch: 19.5, pin1: [0, 0] },
  'cmod-s6': { w: 936, h: 252, pitch: 36, pin1: [0, 0] },
  // (#6636: the Cmod A7, 2.8 x 0.7 inch, 360 pixels to the inch, its micro USB on the left; its pin 1 the DIP's 1, the right
  // of its top row, its rows 0.6 inch apart)
  'cmod-a7': { w: 1016, h: 252, pitch: 36, pin1: [888, 18] },
  // (#6617: the boards alone, their breadboard kits not drawn; the Tang Nano 9K's pin 1 J7's 1, its headers 0.1 inch a
  // 37.9 pixels; the STEP-MXO2's P1's 1 (its GND), a 50.8; the MachXO3LF Starter Kit's J6's 1, a 25.4; the ULX3S's J1's
  // GP0, a 25.4; the iCEBreaker's P1A1, a 31)
  tangnano9k: { w: 1100, h: 380, pitch: 37.9, pin1: [44, 18] },
  // (#6641: the Tang Nano 20K, 54.04 x 22.55 mm a 14.92 pixels (its 0.1 inch the 9K's 37.9); its pin 1 J5's 1, at its USB-C's
  // end of the top edge; J6 8 pitches under J5 (7.6 on the board: its rows 19.3 mm apart))
  tangnano20k: { w: 806, h: 340, pitch: 37.9, pin1: [43, 18] },
  // (#6961: the Tang Nano 4K, 60 x 22.86 mm a 14.92 pixels; its pin 1 P7's 1, at its HDMI's end of the top edge (the USB-C on
  // the left); P6 8 pitches under P7)
  tangnano4k: { w: 895, h: 341, pitch: 37.9, pin1: [874, 17] },
  tangnano1k: { w: 871, h: 318, pitch: 37.9, pin1: [853, 26] },   // (#6984: 58.4 x 21.3 mm, its headers 0.7 inch apart)
  // (#8365) the iCEstick alone, its USB plug on the left: J1's pin 1 (3.3 V), the right end of its top edge's header
  icestick: { w: 1000, h: 236, pitch: 23.7, pin1: [965, 15] },
  'step-mxo2': { w: 1040, h: 360, pitch: 50.8, pin1: [38, 28] },
  'machxo3-sk': { w: 762, h: 762, pitch: 25.4, pin1: [600, 657] },
  ulx3s: { w: 940, h: 508, pitch: 25.4, pin1: [13, 62.8] },
  icebreaker: { w: 1010, h: 493, pitch: 31, pin1: [98, 50] },
  // (#6748: the GateMate Evaluation Board, 160 x 100 mm a 7 pixels; its pin 1 J17A's 1, the inner row of its top edge's
  // first Pmod, its Pmods 0.1 inch a 17.78 pixels)
  'gatemate-evb': { w: 1120, h: 700, pitch: 17.78, pin1: [641.2, 89.6] },
  // (#6750: the Arty S7's pin 1 JA's 1, the left of its top edge's outer row, as the Arty Z7's (109 x 88 mm, 4.3 x 3.46
  // inch: a pitch 20 pixels); the EDGE Spartan 6's J5's 1 (its 5V), the top of its right edge's 2 x 10 header (about
  // 131 x 100 mm: a pitch 18)
  'arty-s7': { w: 860, h: 692, pitch: 20, pin1: [108, 77] },
  'edge-spartan6': { w: 928, h: 710, pitch: 18, pin1: [872, 372] },
  // (#6755, the Terasic boards, their 2 x 20 GPIO headers 0.1 inch apart: the DE10-Lite 97.5 x 80 mm a 9 pixels, its pin 1
  // JP1's 1, the left of its top edge's inner row; the DE0-CV 121 x 94 mm a 7.5, its GPIO 0's (JP1) 1, the top of its left
  // column, GPIO 1 (JP2) 0.8 inch right of it; the DE0-Nano 75.2 x 49 mm a 12, its JP1's 1, the left of its top edge's
  // inner row)
  'de10-lite': { w: 878, h: 720, pitch: 22.86, pin1: [190, 64] },
  'de0-cv': { w: 908, h: 705, pitch: 19.05, pin1: [718, 210] },
  'de0-nano': { w: 902, h: 588, pitch: 30.48, pin1: [196, 56] },
  // (#6758, Terasic's: the DE1-SoC's pin 1 JP1's 1, the top of its left 2 x 20 header upright on its right side (166 x 130
  // mm: a pitch 14 pixels); the DE10-Nano's JP1's 1, the left of its top edge's header's inner row (103.6 x 65.4 mm, its
  // mechanical drawing's: a pitch 22); the DE2-115's JP5's 1, the top of its 2 x 20 header upright by its HSMC connector
  // (210.8 x 156 mm: a pitch 12)
  'de1-soc': { w: 915, h: 717, pitch: 14, pin1: [768, 224] },
  'de10-nano': { w: 898, h: 567, pitch: 22, pin1: [185, 33] },
  'de2-115': { w: 996, h: 737, pitch: 12, pin1: [866, 234], lcd: true },
  // (#6638: the UPduino v3, 62 x 22.2 mm at 15 pixels a millimetre, its pin 1 J3's pin 24, the left end of its bottom row)
  upduino: { w: 930, h: 334, pitch: 38.1, pin1: [28.5, 300] },
  // (#6893: the OrangeCrab r0.2, 50.8 x 22.86 mm at 18 pixels a millimetre, its pin 1 J2's pin 1, the left end of its bottom row)
  orangecrab: { w: 1000, h: 414, pitch: 45.72, pin1: [178.3, 389.62] },
  // (#6899: the Colorlight i5's extension board, 101 x 76 mm at 13 pixels a millimetre, its pin 1 P2's pin 1, the right end
  // of its outer row, 97.58 mm from its left edge and 4.5 mm from its top)
  'colorlight-i5': { w: 1313, h: 988, pitch: 33.02, pin1: [1268.54, 58.5] },
  // (#6902: the Tang Primer 20K's Dock, the Board Emulator's drawing, its Pmods' pins 26 pixels apart; its pin 1 Pmod 0's
  // pin 1, the left of its top edge's outer row. The 25K's Dock, 64 mm wide, a 0.1 inch 39.7 pixels; its pin 1 J3's pin 1,
  // the left end of its top edge's inner row)
  tangprimer20k: { w: 1000, h: 746, pitch: 26, pin1: [160, 114] },
  tangprimer25k: { w: 1000, h: 627, pitch: 39.7, pin1: [118, 64] },
  // (#6883: RealDigital's Boolean Board, its drawing 5 x 3.5 inches, its Pmod+ headers' pins 20.6 pixels apart; its pin 1
  // JA1, the outer column of its left header, 9 rows down. The Urbana, its pins 21 apart; its pin 1 JA1, its left header's
  // outer column, its bottom row)
  boolean: { w: 1000, h: 700, pitch: 20.6, pin1: [26, 553.4] },
  urbana: { w: 1100, h: 1120, pitch: 21, pin1: [68, 864] },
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
// Espressif's ESP32-C3-DevKitM-1 and ESP32-S3-DevKitC-1 (#6645), seen from above as the DevKitC, their module's antenna on
// the left and their USB sockets on the right: J1 along the bottom edge, J3 along the top edge (each its pin 1 at the
// antenna's end), the rows `apart` pitches apart; RST, and the C3's GPIO18 and GPIO19 (its USB's), not simulated
const ESP32C3_J1 = ['GND', '3V3', '3V3', 'GPIO2', 'GPIO3', 'GND', 'RST', 'GND', 'GPIO0', 'GPIO1', 'GPIO10', 'GND', '5V', '5V', 'GND'];
const ESP32C3_J3 = ['GND', 'GPIO21', 'GPIO20', 'GND', 'GPIO9', 'GPIO8', 'GND', 'GPIO7', 'GPIO6', 'GPIO5', 'GPIO4', 'GND', 'GPIO18', 'GPIO19', 'GND'];
const ESP32S3_J1 = ['3V3', '3V3', 'RST', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO15', 'GPIO16', 'GPIO17', 'GPIO18', 'GPIO8', 'GPIO3', 'GPIO46', 'GPIO9', 'GPIO10', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14', '5V', 'GND'];
const ESP32S3_J3 = ['GND', 'GPIO43', 'GPIO44', 'GPIO1', 'GPIO2', 'GPIO42', 'GPIO41', 'GPIO40', 'GPIO39', 'GPIO38', 'GPIO37', 'GPIO36', 'GPIO35', 'GPIO0', 'GPIO45', 'GPIO48', 'GPIO47', 'GPIO21', 'GPIO20', 'GPIO19', 'GND', 'GND'];
/** The ESP32-C3's and ESP32-S3's DevKits' headers (#6645): { board: { j1, j3, apart } }, the drawings' too. */
export const ESP32_DEVKIT_HEADERS = { 'esp32-c3-devkitm': { j1: ESP32C3_J1, j3: ESP32C3_J3, apart: 9 }, 'esp32-s3-devkitc': { j1: ESP32S3_J1, j3: ESP32S3_J3, apart: 9 } };
function esp32Devkit(id) {
  const b = mcuBoard(id), V = { volts: b.vio }, { j1, j3, apart } = ESP32_DEVKIT_HEADERS[id];
  const pins = [...j1.map((s, i) => [s, i, 0]), ...j3.map((s, i) => [s, i, -apart])].map(([s, dx, dy], i) => pin(i + 1, s, ...mcuPin(b, s), dx, dy, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize(id), pins, bridges: power(pins) };
}
// a Raspberry Pi Pico (or Pico W, #5898; or Pico 2, #6644: the same pinout), seen from above, its micro-USB socket on the left: its pins 1–20 (GP0, GP1, GND,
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
// the STM32 boards (#6647). A Blue Pill seen from above, its micro-USB socket on the left: its two rows as its silkscreen
// names them (B12…, then 5V, G, 3.3 along its bottom edge; G, G, 3.3, R, B11… C13, VB along its top), here by their
// port pins (PB12); 3.3 and 5V power the breadboard, R (its NRST) and VB (VBAT) not connected
const BLUEPILL_BOTTOM = ['PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', '5V', 'GND', '3V3'];
const BLUEPILL_TOP = ['GND', 'GND', '3V3', 'NRST', 'PB11', 'PB10', 'PB1', 'PB0', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', 'PC15', 'PC14', 'PC13', 'VBAT'];
// a Nucleo-64's morpho connectors (UM1724, its morpho connectors' table), each 2 x 19 seen from above, pin 1 at the top:
// CN7 by its left edge (its odd pins the outer column), CN10 by its right (its odd pins the inner column); a pin a
// port pin, a supply (3V3, 5V, GND) or one not connected here (VDD, E5V, BOOT0, IOREF, RESET, VIN, VBAT, AVDD, U5V…)
const CN7 = ['PC10', 'PC11', 'PC12', 'PD2', 'VDD', 'E5V', 'BOOT0', 'GND', 'NC', 'NC', 'NC', 'IOREF', 'PA13', 'RESET', 'PA14', '3V3', 'PA15', '5V', 'GND', 'GND',
  'PB7', 'GND', 'PC13', 'VIN', 'PC14', 'NC', 'PC15', 'PA0', 'PH0', 'PA1', 'PH1', 'PA4', 'VBAT', 'PB0', 'PC2', 'PC1', 'PC3', 'PC0'];
const CN10 = ['PC9', 'PC8', 'PB8', 'PC6', 'PB9', 'PC5', 'AVDD', 'U5V', 'GND', 'NC', 'PA5', 'PA12', 'PA6', 'PA11', 'PA7', 'PB12', 'PB6', 'NC', 'PC7', 'GND',
  'PA9', 'PB2', 'PA8', 'PB1', 'PB10', 'PB15', 'PB4', 'PB14', 'PB5', 'PB13', 'PB3', 'AGND', 'PA10', 'PC4', 'PA2', 'NC', 'PA3', 'NC'];
// an STM32 board's pin: its port pin's at 3.3 V; a supply's (3V3, 5V, GND, AGND a GND); else not connected
function stm32Pin(b, n, name, dx, dy) {
  if (name === '3V3' || name === '5V') return pin(n, name, 'vcc', dx, dy, { supply: true, volts: name === '5V' ? 5 : 3.3 });
  if (name === 'GND' || name === 'AGND') return pin(n, 'GND', 'gnd', dx, dy, { supply: true });
  return b.pins.includes(name) ? pin(n, name, 'board', dx, dy, { volts: b.vio }) : pin(n, name, 'nc', dx, dy);
}
function bluepill() {
  const b = mcuBoard('bluepill');
  const pins = [...BLUEPILL_BOTTOM.map((s, i) => stm32Pin(b, i + 1, s, i, 0)), ...BLUEPILL_TOP.map((s, i) => stm32Pin(b, 21 + i, s, i, -6))];
  return { type: 'bluepill', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'BP', size: artSize('bluepill'), pins, bridges: power(pins) };
}
function nucleo() {
  const b = mcuBoard('nucleo-f401re');
  const pins = [...CN7.map((s, i) => stm32Pin(b, i + 1, s, i % 2, i >> 1)), ...CN10.map((s, i) => stm32Pin(b, 39 + i, s, 24 + (i % 2), i >> 1))];
  return { type: 'nucleo-f401re', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'NU', size: artSize('nucleo-f401re'), pins, bridges: power(pins) };
}
// the MSP430 LaunchPads (#6648), seen from above, their eZ-FET at the top: their BoosterPack headers J1 (by the left edge,
// pins 1-10 top to bottom) and J2 (1.8 inch to its right, pin 20 at the top down to 11), and J3 beside J1's top (5V,
// GND); a pin a port pin at 3.3 V, a supply (3V3, 5V, GND) or one not simulated (TEST, RST)
const G2ET_HEADERS = { j1: ['3V3', 'P1_0', 'P1_1', 'P1_2', 'P1_3', 'P1_4', 'P1_5', 'P2_0', 'P2_1', 'P2_2'], j2: ['GND', 'P2_6', 'P2_7', 'TEST', 'RST', 'P1_7', 'P1_6', 'P2_5', 'P2_4', 'P2_3'] };
const FR2433_HEADERS = { j1: ['3V3', 'P1_0', 'P1_5', 'P1_4', 'P1_6', 'P1_7', 'P2_4', 'P2_7', 'P1_3', 'P1_2'], j2: ['GND', 'P1_1', 'P2_2', 'P3_2', 'RST', 'P2_6', 'P2_5', 'P3_1', 'P2_1', 'P2_0'] };
function launchpad(id, h) {
  const b = mcuBoard(id);
  const one = (n, name, dx, dy) => (name === '3V3' || name === '5V' ? pin(n, name, 'vcc', dx, dy, { supply: true, volts: name === '5V' ? 5 : 3.3 })
    : name === 'GND' ? pin(n, name, 'gnd', dx, dy, { supply: true }) : b.pins.includes(name) ? pin(n, name, 'board', dx, dy, { volts: b.vio }) : pin(n, name, 'nc', dx, dy));
  const pins = [...h.j1.map((s, i) => one(i + 1, s, 0, i)), ...h.j2.map((s, i) => one(20 - i, s, 18, i)), one(21, '5V', 1, 0), one(22, 'GND', 1, 1)];
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: id === 'msp-exp430g2et' ? 'LP' : 'LF', size: artSize(id), pins, bridges: power(pins) };
}
// a BBC micro:bit v2 (#6646), seen from the front: its edge connector's pins in their order, left to right, as an edge
// connector's breakout has them, 0.1 inch apart: P0, P1 and P2 its rings, 3V and GND its supply's (3V powers the
// breadboard); buttons A and B are P5 and P11, the display's columns P3, P4, P6, P7 and P10
const MICROBIT_EDGE = ['P3', 'P0', 'P4', 'P5', 'P6', 'P7', 'P1', 'P8', 'P9', 'P10', 'P11', 'P12', 'P2', 'P13', 'P14', 'P15', 'P16', '3V', 'P19', 'P20', 'GND'];
function microbit() {
  const b = mcuBoard('microbit-v2'), V = { volts: b.vio };
  const pins = MICROBIT_EDGE.map((s, i) => (s === '3V' ? pin(i + 1, s, 'vcc', i, 0, { supply: true, volts: 3.3 }) : pin(i + 1, s, ...mcuPin(b, s), i, 0, mcuMore(b, s, V))));
  return { type: 'microbit-v2', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'MB', size: artSize('microbit-v2'), pins, bridges: power(pins) };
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
export const EXPLORER_NC = new Set(['P26', 'P27', 'P73', 'P74']);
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
// (#6635: the Arty A7's JA..JD along its top edge, 0.9 inch apart)
export const ARTY_A7_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true }, jb: { dx: 9, dy: 0, dir: 'h', top: true }, jc: { dx: 18, dy: 0, dir: 'h', top: true },
  jd: { dx: 27, dy: 0, dir: 'h', top: true } };
export const NEXYS3_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true }, jb: { dx: 10, dy: 0, dir: 'h', top: true }, jc: { dx: 20, dy: 0, dir: 'h', top: true },
  jd: { dx: 30, dy: 0, dir: 'h', top: true } };
export const ATLYS_PMODS = { ja: { dx: 0, dy: 0, dir: 'h' } };
/** The Arty S7's Pmods (#6750): JA..JD along its top edge, 0.9 inch apart, their second row under the first. */
export const ARTY_S7_PMODS = { ja: { dx: 0, dy: 0, dir: 'h', top: true }, jb: { dx: 9, dy: 0, dir: 'h', top: true }, jc: { dx: 18, dy: 0, dir: 'h', top: true },
  jd: { dx: 27, dy: 0, dir: 'h', top: true } };
/** The S3A Starter's accessory headers (#6610): J18 and J20 upright on its right edge, the unfitted J19's pads left of
 *  J20; each one row, its pins 1–4 its J18_IO<1..4>…, 5 GND, 6 VCCO (3.3 V), top to bottom. */
export const S3A_HEADERS = { j18_io: { dx: 0, dy: 0, dir: 'v' }, j20_io: { dx: 0, dy: -8, dir: 'v' }, j19_io: { dx: -1, dy: -8, dir: 'v' } };
/** The Cmod A7's Pmod JA (#6636), upright on its right end, past its pin 1: pins 1–6 top to bottom in its outer column
 *  (drawn there; not on the grid, the board's own place). */
export const CMOD_A7_PMODS = { ja: { dx: 2.8, dy: 0.45, dir: 'v' } };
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
  // (#6635: the Arty A7's four along its top edge)
  { id: 'arty-a7', title: 'Digilent Arty A7', pmods: ['ja', 'jb', 'jc', 'jd'], rows: 2, at: ARTY_A7_PMODS },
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

// the headers of the boards whose description has none (#6617; the GateMate Evaluation Board's Pmods, #6748): the Board Emulator's drawings wire their breadboard kits
// to them (web/js/emulator-tangnano9k.js, emulator-step-mxo2.js, emulator-machxo3-sk.js, emulator-ulx3s.js,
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
// (a pin's volts: its bank's, when the list gives it, #6961; else 3.3)
function kitBoard(id, title, list) {
  const pins = list.map(([name, dx, dy, loc, volts], i) => {
    const sup = SUPPLY[loc];
    if (DRAWN.has(loc)) return null;
    return sup ? pin(i + 1, loc === '3.3V' ? '3V3' : loc, sup[0], dx, dy, { supply: true, ...(sup[1] ? { volts: sup[1] } : {}) })
      : pin(i + 1, name, 'board', dx, dy, { loc, volts: volts ?? 3.3 });
  }).filter(Boolean);
  return { type: `fpga-${id}`, title, kind: 'board', board: id, vio: 3.3, prefix: 'F', size: artSize(id), pins, bridges: power(pins) };
}
// the UPduino v3 (#6638), a DIP-48 0.7 inch wide that straddles a breadboard's channel (as the Pico), seen from above, its
// micro-USB on the right: J2's pins 1–24 (its pin 1, GND, at the USB end) along its top edge, then J3's 24…1 back along its
// bottom edge (the DIP's pins 1–48 as its pinout numbers them); its FPGA pins and supplies its pins, its pins of no FPGA pin
// (VIO, RST, DONE, the flash's SS, SCK, SI, SO, the oscillator's 12M) drawn, not pins
function upduino() {
  const rows = [...UPDUINO_J2.map((p, j) => [`J2_${j + 1}`, 23 - j, -7, p]), ...UPDUINO_J3.map((p, j) => [`J3_${j + 1}`, 23 - j, 0, p]).reverse()];
  const pins = rows.map(([name, dx, dy, loc], i) => {
    const sup = SUPPLY[loc];
    if (sup) return pin(i + 1, loc, sup[0], dx, dy, { supply: true, ...(sup[1] ? { volts: sup[1] } : {}) });
    return /^\d+$/.test(loc) ? pin(i + 1, name, 'board', dx, dy, { loc, volts: 3.3 }) : null;
  }).filter(Boolean);
  return { type: 'fpga-upduino', title: 'tinyVision.ai UPduino v3', kind: 'board', board: 'upduino', vio: 3.3, prefix: 'F', dip: 48, size: artSize('upduino'), pins, bridges: power(pins) };
}
// the OrangeCrab (#6893), a Feather board 0.9 inch wide that straddles a breadboard's channel, seen from above, its
// micro-USB on the left: J2's 16 pins (its pin 1, RST, at the USB end) along its bottom edge, J1's 12 along its top edge,
// 0.8 inch over them and 0.4 inch to the right (the DIP's pins 1–28: J2's, then J1's); its pins named as its silkscreen,
// each its FPGA pin, its VUSB (the USB's 5 V), 3V3 and GND the breadboard's power; VBAT, EN, RST and AREF drawn, not pins
function orangecrab() {
  const rows = [...ORANGECRAB_J2.map(([s, p], j) => [s, j, 0, p]), ...ORANGECRAB_J1.map(([s, p], j) => [s, 4 + j, -8, p])];
  const pins = rows.map(([name, dx, dy, loc], i) => {
    if (loc) return pin(i + 1, name, 'board', dx, dy, { loc, volts: 3.3 });
    if (name === 'GND') return pin(i + 1, name, 'gnd', dx, dy, { supply: true });
    return name === '3V3' || name === 'VUSB' ? pin(i + 1, name, 'vcc', dx, dy, { supply: true, volts: name === 'VUSB' ? 5 : 3.3 }) : null;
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
// (the ULX3S's J1: GP n on its outer column, GN n on its inner one, on row n + 2 (n < 7) or n + 4: the rows between its
// supplies', drawn, not pins (their places not in its documents), as its J2)
const ULX3S_ROW = (n) => n + (n < 7 ? 0 : 2);
// (the MachXO3LF Starter Kit's strips: pin n at its right end's column less (n - 1) / 2, the odd pins on its upper row; J8
// two rows under J6)
const MACHXO3_PIN = (n) => [-Math.floor((n - 1) / 2), (n - 1) % 2];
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
// a header's pins as kitBoard's list: pin n (1…) at xy(n), its FPGA pin or supply; '' none (drawn)
const header = (J, locs, xy) => locs.map((loc, i) => loc && [`${J}_${i + 1}`, ...xy(i + 1), loc]).filter(Boolean);
const odd = (n) => n % 2, col = (n) => Math.floor((n - 1) / 2);
// (#6902) the Tang Primer Docks, seen from above: a Pmod's pins 1–6 in one row from column c0 (1–4 its FPGA pins, 5 GND,
// 6 3V3), 7–12 in the row under it; the 20K's four Pmods along its top edge (PMOD0_1…PMOD3_12, Pmod 0's pin 1 the part's);
// the 25K's 40-pin header J3 along its top edge (its odd pins the inner row, pin 1 the part's; 11 and 12 drawn, not pins)
// and its Pmods J4, J5, J6 along its bottom edge, 9 rows down. Which end of a Pmod its pin 1 is: not verified on a board
const dockPmod = (J, locs, c0, r0) => [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, c0 + i, r0 + row, i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3']));
const tangPrimer20k = () => kitBoard('tangprimer20k', 'Sipeed Tang Primer 20K', PRIMER20K_PMODS.flatMap((locs, g) => dockPmod(`PMOD${g}`, locs, PRIMER20K_PMOD_COLS[g], 0)));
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
const KIT_BOARDS = [
  kitBoard('icebreaker', '1BitSquared iCEBreaker', [[ICEBREAKER_PMOD1A, '1A', 0], [ICEBREAKER_PMOD1B, '1B', 10]].flatMap(([locs, P, dx]) =>
    [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`P${P}${row * 6 + i + 1}`, ...pmodPlace({ dx, dy: 0, dir: 'h' }, row, i), i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3'])))),
  kitBoard('ulx3s', 'Radiona ULX3S', Array.from({ length: 14 }, (_, n) => [[`GP${n}`, 0, ULX3S_ROW(n), ULX3S_GP[n]], [`GN${n}`, 1, ULX3S_ROW(n), ULX3S_GN[n]]]).flat()),
  kitBoard('step-mxo2', 'STEP-MXO2 V1.1', [...STEP_P1.map(([t, b], j) => [`P1_${j + 1}`, j, 0, b ?? t]), ...STEP_P2.map(([t, b], j) => [`P2_${j + 1}`, 19 - j, 6, b ?? t])]),
  kitBoard('machxo3-sk', 'Lattice MachXO3LF Starter Kit', [['J6', MACHXO3_J6, 0], ['J8', MACHXO3_J8, 2]].flatMap(([J, balls, dy]) =>
    balls.map((b, i) => b && [`${J}_${i + 1}`, MACHXO3_PIN(i + 1)[0], MACHXO3_PIN(i + 1)[1] + dy, b]).filter(Boolean))),
  kitBoard('tangnano9k', 'Sipeed Tang Nano 9K', [[TANG_J7, 'J7', 0], [TANG_J6, 'J6', 9]].flatMap(([row, J, dy]) => row.map((p, j) => [`${J}_${j + 1}`, j, dy, p]))),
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
  kitBoard('gatemate-evb', 'Cologne Chip GateMate FPGA Evaluation Board', [[GATEMATE_J17A, 'J17A', 0], [GATEMATE_J17B, 'J17B', PMOD_W]].flatMap(([locs, J, dx]) =>
    [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, ...pmodPlace({ dx, dy: 0, dir: 'h' }, row, i), i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3'])))),
  // (#6755: the DE10-Lite's JP1 along its top edge, its odd pins on the inner row, and its Arduino header; the DE0-CV's JP1
  // and JP2 upright on its right, their odd pins on the left column; the DE0-Nano's JP1 along its top edge and JP2 along its
  // bottom edge, their odd pins on the inner rows, and JP3 upright on its right edge)
  kitBoard('de10-lite', 'Terasic DE10-Lite', [...header('JP1', terasicGpio40(resPins('de10-lite', 'gpio')), (n) => [col(n), odd(n) ? 0 : -1]), ...de10Arduino()]),
  kitBoard('de0-cv', 'Terasic DE0-CV', [['JP1', 'gpio_0', 0], ['JP2', 'gpio_1', 8]].flatMap(([J, res, dx]) =>
    header(J, terasicGpio40(resPins('de0-cv', res)), (n) => [dx + (odd(n) ? 0 : 1), col(n)]))),
  kitBoard('de0-nano', 'Terasic DE0-Nano', [...header('JP1', terasicGpio40(de0NanoGpio(0)), (n) => [col(n), odd(n) ? 0 : -1]),
    ...header('JP2', terasicGpio40(de0NanoGpio(1)), (n) => [col(n), odd(n) ? 16 : 17]),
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
  ['icebreaker-vga', 'icebreaker', { x0: 0, x1: 15, y0: -1, y1: 0 }, 'PmodVGA'],   // (the PmodVGA over both Pmods, 1A and 1B)
  ['ulx3s-vga', 'ulx3s', { x0: 0, x1: 1, y0: 0, y1: 9 }, 'VGA'],   // (J1's rows of GP0..GP7, GN0..GN7)
  ['step-mxo2-vga', 'step-mxo2', { x0: 4, x1: 13, y0: 6, y1: 6 }, 'VGA'],   // (P2_7..P2_16)
  ['machxo3-sk-vga', 'machxo3-sk', { x0: -6, x1: -1, y0: 2, y1: 3 }, 'VGA'],   // (J8_3..J8_14)
  ['tangnano9k-vga', 'tangnano9k', { x0: 0, x1: 9, y0: 0, y1: 0 }, 'VGA'],   // (J7_1..J7_10)
  ['gatemate-evb-vga', 'gatemate-evb', { x0: 0, x1: 14, y0: -1, y1: 0 }, 'VGA'],   // (its VGA board over both Pmods, J17A and J17B, #6760)
  ['orangecrab-vga', 'orangecrab', { x0: 4, x1: 13, y0: 0, y1: 0 }, 'VGA'],   // (J2's A0..A5, SCK, MOSI, MISO and 0, #6893)
  // (#6902: Pmod 2's pins 7..10 and Pmod 3; J6's pins 7..10 and J3's 1..6)
  ['tangprimer20k-vga', 'tangprimer20k', [{ x0: 14, x1: 17, y0: 1, y1: 1 }, { x0: 23, x1: 28, y0: 0, y1: 1 }], 'VGA'],
  ['tangprimer25k-vga', 'tangprimer25k', [{ x0: 16, x1: 19, y0: 10, y1: 10 }, { x0: 0, x1: 2, y0: -1, y1: 0 }], 'VGA'],
  ['tangnano4k-vga', 'tangnano4k', { x0: -9, x1: 0, y0: 0, y1: 0 }, 'VGA'],   // (P7_1..P7_10, #6961)
  ['tangnano1k-vga', 'tangnano1k', [{ x0: -8, x1: 0, y0: 7, y1: 7 }, { x0: -12, x1: -12, y0: 7, y1: 7 }], 'VGA'],   // (P4_1..P4_9 and P4_13, #6984)
];
/** A VGA board's covered pins' rectangle on its part's grid (or a list of them, #6902), and its module's name, by its board's id (#6753). */
export const VGA_OVER = Object.fromEntries(VGA_BOARDS.map(([id, , over, module]) => [id, { over, module }]));
function vgaBoard([id, base, over]) {
  const b = KIT_BOARDS.find((d) => d.board === base), under = (q) => [over].flat().some((o) => q.dx >= o.x0 && q.dx <= o.x1 && q.dy >= o.y0 && q.dy <= o.y1);
  const pins = b.pins.filter((q) => !under(q)).map((q, i) => ({ ...q, n: i + 1 }));
  return { ...b, type: `fpga-${id}`, title: BOARDS.find((x) => x.id === id).name, board: id, art: base, pins, bridges: power(pins) };
}



// (#6758) Terasic's 2 x 20 GPIO headers (each 36 of the FPGA's pins, GPIO_n[0..35] in the board's description): its pin 1
// GPIO[0] … pin 10 GPIO[9], 11 5V, 12 GND, 13 GPIO[10] … 28 GPIO[25], 29 3V3, 30 GND, 31 GPIO[26] … 40 GPIO[35] (the
// manuals' pin arrangement figures); the DE10-Nano's Arduino header too (its ARDUINO_IO0..15, its RESET; its AREF, IOREF,
// VIN and analog pins, the ADC's, drawn, not pins)
const gpioOf = (id, res) => BOARDS.find((x) => x.id === id).resources.find((r) => r.name === res).pins;
// a header's pins as a kit board's: `J`_n, at(n) its place on the grid from the part's pin 1 (terasicGpio40's, #6755)
const header40 = (id, res, J, at) => terasicGpio40(gpioOf(id, res)).map((loc, i) => [`${J}_${i + 1}`, ...at(i + 1), loc]);
// (the DE1-SoC's JP1 and JP2 and the DE2-115's JP5 upright, their odd pins in their left column, top to bottom; the
// DE10-Nano's JP1 along its top edge, its odd pins in its inner row, left to right, its JP7 along its bottom edge turned
// round, its pin 1 at its right end)
const upright = (dx) => (n) => [dx + (n - 1) % 2, (n - 1) >> 1];
/** The DE10-Nano's Arduino header (the Uno's, its D7..D0 0.04 inch further right, as the Uno part's): its rows' pins left
 *  to right (null: drawn, not a pin), J2 and J3 two rows under JP1, J4 and J5 one row over JP7. */
export const DE10_NANO_ARDUINO = { j2: ['IO15', 'IO14', null, 'GND', 'IO13', 'IO12', 'IO11', 'IO10', 'IO9', 'IO8'], j3: ['IO7', 'IO6', 'IO5', 'IO4', 'IO3', 'IO2', 'IO1', 'IO0'],
  j4: [null, null, 'RESET', '3V3', '5V', 'GND', 'GND', null], at: { j2: [0, 2], j3: [11, 2], j4: [4, 21], j5: [13, 21] } };
function de10NanoArduino() {
  const io = gpioOf('de10-nano', 'arduino_io'), reset = gpioOf('de10-nano', 'arduino_reset_n')[0], { at } = DE10_NANO_ARDUINO;
  return ['j2', 'j3', 'j4'].flatMap((j) => DE10_NANO_ARDUINO[j].map((p, i) => p && [p, at[j][0] + i, at[j][1], /^IO/.test(p) ? io[+p.slice(2)] : p === 'RESET' ? reset : p])).filter(Boolean);
}
const TERASIC_BOARDS = [
  kitBoard('de1-soc', 'Terasic DE1-SoC', [...header40('de1-soc', 'gpio_0', 'JP1', upright(0)), ...header40('de1-soc', 'gpio_1', 'JP2', upright(8))]),
  kitBoard('de10-nano', 'Terasic DE10-Nano', [...header40('de10-nano', 'gpio_0', 'JP1', (n) => [(n - 1) >> 1, (n - 1) % 2 ? -1 : 0]),
    ...header40('de10-nano', 'gpio_1', 'JP7', (n) => [19 - ((n - 1) >> 1), 22 + (n - 1) % 2]), ...de10NanoArduino()]),
  kitBoard('de2-115', 'Terasic DE2-115', header40('de2-115', 'gpio', 'JP5', upright(0))),
];


// ------------------------------------------------------------------ an FPGA board's own I/O as its pins
// (#8931) each of an FPGA board's LEDs, switches, buttons, its display's segment lines and anodes, its clocks, its VGA's,
// PS/2's and serial port's pins (a resource's pin of its description, core/boards.js, that no connector's pin is) a pin a
// wire reaches, as a connector's: its package pin's (`loc`), the way the design's port on it goes. Its place on the board
// is its Show inside point (core/board-chip-wiring.js chipPoints, by its drawing, web/js/emulator-*.js: BOARD_IO's); the
// pin is the grid point nearest it no other pin of the board takes (a display's lines are closer than the grid's step),
// and `at` that place, the pin's lead drawn to it (web/js/circuit-draw-board.js). Such a pin is `onboard`: on the board,
// not on a breadboard's hole under it (core/circuit-net.js).

// board-io-points: begin (written by node scripts/board-io-points.mjs, not by hand)
export const BOARD_IO = {
  'arty-a7': 'clk:EKBm led:7JJe5YJe3nJe20Je led0_rgb:7RKk7hKk7xKk led1_rgb:5gKk5wKk6AKk led2_rgb:3vKk49Kk4PKk led3_rgb:28Kk2OKk2eKk sw:HAJUF7JUD5JUB2JU btn:QEJgN-JgLkJgJUJg ck_rst:QC1U uart_rx:4W5y uart_tx:4W6O ck_io:Fr5_GV5_H95_Hp5_IT5_J75_Jn5_KR5_EX5LFB5LFr5LGV5LH95LHp5L ck_io_inner:Lt5LMX5LNB5LNr5LOV5LP95LPp5LQT5LLt5_MX5_NB5_Nr5_OV5_P95_Pp5_QT5_ ck_a:N5HBNlHBOPHBP3HBPjHBQNHBN5HrNlHrOPHrP3HrPjHrQNHr ck_spi:Q1BFQhBFQ1BvQhBv ck_i2c:Jn5LKR5L',
  'arty-s7': 'clk:D8AK led:76J65MJ63cJ61sJ6 led0_rgb:7AJ-7QJ-7gJ- led1_rgb:5QJ-5gJ-5wJ- sw:GeImEOImC7Im btn:OvJWMgJWKRJWICJW uart_rx:4Y5O uart_tx:4Y5q',
  'arty-z7': 'clk:Ba8m led:OOI8M3I8JjI8HOI8 led4_rgb:EQFIEgFIEwFI led5_rgb:CsFID6FIDMFI sw:FQHwDiHw btn:PIJSMzJSKdJSIIJS ck_io:EA5QEk5QFI5QFs5QGQ5QG-5QHY5QI65QIg5QJE5QJo5QKM5QKw5QLU5Q',
  atlys: 'clk:986U led:N6K2LsK2KcK2JMK2I6K2GsK2FcK2EMK2 sw:NELuL-LuKkLuJULuIELuG-LuFkLuEULu btn:NUEiLgGaNUISPIGaNUGa btn_reset:PoEq uart_rx:14F0 uart_tx:14FK ac97_bitclk:AW5e ac97_sdi:As5e ac97_sdo:BC5e ac97_sync:BY5e ac97_reset:Bu5e seg:Rq8ORq8eRq8uRq98Rq9ORq9eRq9u dp:RqA8 an:X4AWVeAWUCAWSmAW vga_red:Rq6aSQ6aT06a vga_green:Tc6aUC6aUo6a vga_blue:VO6aV-6a vga_hsync:Wa6a vga_vsync:XA6a vhdci_io1:P45yP46MP46mP47AP47aP47-P48OP48o vhdci_io2:P49CP49cP4A0P4AQP4AqP4BEP4BeP4C2P4CSP4Cs',
  basys2: 'mclk:E042 uclk:JO9S led:EwCqDDCqBWCq9pCq86Cq6QCq4jCq30Cq sw:FqDoE7DoCQDoAjDo90Do7KDo5dDo3wDo btn:NUEuLUEuJTEuHSEu seg:IQBwIQCAIQCQIQCgIQCwIQDAIQDQ dp:IQDg an:PSBuNaBuLGBuJOBu vga_red:Mi50Mi5QMi5q vga_green:Mi6EMi6eMi72 vga_blue:Mi7SMi7s vga_hsync:Mi8G vga_vsync:Mi8g ps2_clk:1i4E ps2_data:1i4c',
  basys3: 'clk:Ge3O led:PzDgOKDgMiDgL3DgJRDgHoDgG9DgEXDgCuDgBGDg9dDg7-Dg6MDg4jDg35Dg1SDg sw:R1FCPOFCNmFCM7FCKVFCIsFCHDFCFbFCDyFCCKFCAhFC92FC7QFC5nFC49FC2WFC btn:Ks9OKK6sHo9OKsBOMK8s seg:Ba9SBa9kBaA0BaAIBaAaBaAsBaB8 dp:BaBQ an:AW9Q8m9Q709Q5G9Q vga_red:BK24C424Cq24 vga_green:Da24EK24F424 vga_blue:Fq24Ga24 vga_hsync:HK24 vga_vsync:I424 uart_rx:760q uart_tx:7U0q ps2_clk:Ko1u ps2_data:LQ1u',
  boolean: 'clk:DS9O led:QEHcOpHcNOHcLyHcKXHcJ6HcHhHcGGHcEqHcDPHcB-HcAZHc98Hc7iHc6HHc4sHc sw:Q-IyPZIyO8IyMiIyLHIyJsIyIRIyH0IyFaIyE9IyCkIyBJIy9uIy8SIy71Iy5cIy btn:MYDWP8D2MYFSPgFS rgb0:QqCyR4CyRKCy rgb1:QqF0R4F0RKF0 seg:B8E0B8EGB8EWB8EmB8F0B8FGB8FW dp:B8Fm an:AIE28gE270E25OE2 seg_d1:IeE0IeEGIeEWIeEmIeF0IeFGIeFW dp_d1:IeFm an_d1:HoE2GAE2EYE2CuE2 uart_rx:HI0q uart_tx:Hk0q',
  'cmod-a7': 'clk:A45G led:La5WKO5W led0_rgb:LI46LI4MLI4c btn:RA3OOE3O uart_rx:7w3S uart_tx:7w3u ja:Uw14Uw2CUw3KUw4STo14To2CTo3KTo4S',
  'cmod-s6': 'clk:AS4g led:KW4wKW40KW36KW2C btn:NW2qQC2q',
  'colorlight-i5': 'clk:MmBv',
  'de0-cv': 'clk:BU58 clock2_50:BU5I clock3_50:BU5S clock4_50:BU5c btn:L4KQJGKQHSKQFeKQ reset_n:N-Ki sw:DNK0C9K0AyK09kK08XK07KK066K04vK03hK02UK0 led:CZJ6BLJ6A8J68wJ67jJ66WJ65IJ645J62tJ61gJ6 hex0:BaEuBoEuC0EuCEEuCSEuCgEuCuEu hex1:9iEu9wEuA8EuAMEuAaEuAoEuB0Eu hex2:7qEu82Eu8GEu8UEu8iEu8wEu98Eu hex3:5yEu6AEu6OEu6cEu6qEu72Eu7GEu hex4:44Eu4IEu4WEu4kEu4yEu5AEu5OEu hex5:2CEu2QEu2eEu2sEu34Eu3IEu3WEu vga_red:By3iCI3iCe3iC-3i vga_green:DK3iDg3iE03iEM3i vga_blue:Ei3iF23iFO3iFk3i vga_hsync:G43i vga_vsync:GQ3i',
  'de0-nano': 'clk:KCCm btn:Ma3CKE3C led:HZ3qGH3qE_3qDj3qCR3qBA3q9u3q8c3q sw:8cE684E67YE670E6',
  'de1-soc': 'clk:B088 clock2_50:B08O clock3_50:B08e clock4_50:B08u led:D0J8BpJ8AbJ89OJ88AJ86yJ85lJ84XJ83KJ826J8 sw:DiK8CVK8BHK8A4K88sK87eK86RK85DK840K82oK8 btn:M2KQJoKQHYKQFIKQ hex0:9RGk9bGk9kGk9uGkA2GkABGkALGk hex1:81Gk8BGk8KGk8UGk8eGk8nGk8xGk hex2:6ZGk6jGk6sGk70Gk7AGk7JGk7TGk hex3:59Gk5JGk5SGk5cGk5mGk5vGk63Gk hex4:3bGk3lGk3uGk42Gk4CGk4LGk4VGk hex5:2BGk2LGk2UGk2eGk2oGk2xGk35Gk vga_red:Ao2gAw2gB22gB92gBH2gBP2gBX2gBf2g vga_green:Bm2gBu2gC02gC82gCG2gCN2gCV2gCd2g vga_blue:Cl2gCt2gC-2gD62gDE2gDM2gDU2gDb2g vga_hsync:Dj2g vga_vsync:Dr2g vga_blank_n:Dz2g vga_sync_n:E52g vga_clk:EC2g',
  'de10-lite': 'clk:Ke7a max10_clk2_50:Ke7q adc_clk_10:Ke84 btn:OuD-OuG6 sw:QMJsP4JsNoJsMWJsLEJsJyJsIgJsHOJsG6JsEqJs led:PWIQOEIQMyIQLgIQKOIQJ6IQHqIQGYIQFGIQD-IQ hex0:BrHyC2HyCFHyCSHyCeHyCrHyD2HyDFHy hex1:9bHy9oHy9_HyACHyAOHyAbHyAoHyA_Hy hex2:7LHy7YHy7lHy7yHy88Hy8LHy8YHy8lHy hex3:55Hy5IHy5VHy5iHy5uHy65Hy6IHy6VHy hex4:2rHy32Hy3FHy3SHy3eHy3rHy42Hy4FHy hex5:0bHy0oHy0_Hy1CHy1OHy1bHy1oHy1_Hy vga_red:NW3SNW3kNW40NW4I vga_green:NW4aNW4sNW58NW5Q vga_blue:NW5iNW5-NW6GNW6Y vga_hsync:NW6q vga_vsync:NW76',
  'de10-nano': 'clk:Ak6G fpga_clk2_50:Ak6a fpga_clk3_50:Ak6u led:PoFKPMFKOwFKOTFKO1FKNbFKN8FKMiFK sw:F0CMDqCMCeCMBQCM btn:LyGQKmGQ',
  'de2-115': 'clk:OG9O clock2_50:OG9e clock3_50:OG9u sma_clkin:OGAe sma_clkout:OGAu led:JPK4ILK4HIK4GFK4FBK4E8K4D4K4C1K4A-K49wK48tK47pK46mK45jK44fK43cK42YK41VK4 ledg:RsK4QoK4PkK4OgK4NcK4MYK4LUK4KQK47kI8 sw:K1L2IzL2HwL2GtL2FpL2EmL2DiL2CfL2BcL2AYL29VL28RL27OL26LL25HL24EL23AL227L2 btn:RqL6PtL6NxL6L-L6 hex0:CRHGCZHGChHGCpHGCxHGD3HGDBHG hex1:BGHGBOHGBWHGBeHGBmHGBuHGC0HG hex2:A6HGAEHGAMHGAUHGAcHGAkHGAsHG hex3:8xHG93HG9BHG9JHG9RHG9ZHG9hHG hex4:5uHG60HG68HG6GHG6OHG6WHG6eHG hex5:4kHG4sHG4-HG56HG5EHG5MHG5UHG hex6:2OHG2WHG2eHG2mHG2uHG30HG38HG hex7:1EHG1MHG1UHG1cHG1kHG1sHG1-HG vga_red:FY2qFe2qFl2qFr2qFy2qG22qG82qGF2q vga_green:GL2qGS2qGY2qGe2qGl2qGr2qGy2qH22q vga_blue:H82qHF2qHL2qHS2qHY2qHe2qHl2qHr2q vga_hsync:Hy2q vga_vsync:I22q vga_blank_n:I82q vga_sync_n:IF2q vga_clk:IL2q lcd_d:5GB05iB068B06aB070B07SB07uB08KB0 lcd_e:4qB0 lcd_rw:4OB0 lcd_rs:3yB0 lcd_on:34B0 lcd_blon:8mB0 uart_rx:Qu2M uart_tx:RM2M uart_cts:Rq2M uart_rts:SI2M ps2_clk:Ti30 ps2_data:Ti3G ps2_clk2:Ti3W ps2_data2:Ti3m',
  'edge-spartan6': 'clk:Hk9m led:OkHqNIHqLsHqKQHqI-HqHZHqG7HqEhHq sw:OcIyNAIyLkIyKIIyIsIyHRIyF_IyEZIyD7IyBhIyAFIy8pIy7OIy5yIy4WIy34Iy btn:L-FuPQD2L-DoMkA-JGDo seg:9EDG9EDW9EDm9EE09EEG9EEW9EEm dp:9EF0 an:8CDE6YDE4tDE3CDE uart_tx:8e8C uart_rx:8e7e vga_red:Ce3uD03uDO3uDm3u vga_green:E83uEW3uEu3uFG3u vga_blue:Fe3uG03uGO3uGm3u vga_hsync:H83u vga_vsync:HW3u ps2_clk:Q442 ps2_data:Qg42 lcd_e:9wLi lcd_rs:8oLi buzzer:M464 audio:Q05yQ06O adc_cs:5kBM adc_din:6ABM adc_dout:6cBM adc_sck:72BM dac_cs:84BM dac_mosi:8SBM dac_sck:8qBM wifi_rxd:Lk3W wifi_txd:MU3W bt_rxd:AQ3m bt_txd:AQ4E',
  'elbert-v2': 'clk:5q9- led:NuDOMwDOLyDOK-DOK0DOJ2DOI4DOH6DO dip:QYAqQYBUQYC8QYCoQYDSQYE6QYEmQYFQ btn:MO3uQY3UOK5wQY76OK9KMO7W seg:A6BuA6CEA6CaA6CwA6DGA6DcA6Dy dp:A6EI an:8wBk6aBk4CBk vga_red:D424DQ24Dm24 vga_green:E624ES24Eo24 vga_blue:F824FU24 vga_hsync:Fq24 vga_vsync:GA24 audio:Ji1-KO1- io_p1:M7G1MpG1NVG1OBG1M7GjMpGjNVGjOBGj io_p2:CRG1D7G1DpG1EVG1CRGjD7GjDpGjEVGj io_p4:7fG18LG191G19jG17fGj8LGj91Gj9jGj io_p5:3LHx4jHx5PHx3LId41Id4jId io_p5_in:41Hx5PId io_p6:HLG1I1G1IjG1JPG1HLGjI1GjIjGjJPGj',
  'gatemate-evb': 'clk:UmKS led_n:VC9aVC9DVC8rVC8UVC86VC7lVC7OVC70 btn_n:VkBM led:Ej5vE_5vFH5vFq5vG65vGO5vGx5vHD5v sw:EjI9E-I9FGI9FqI9G5I9GNI9GxI9HDI9 btn:EjIRE-IRFGIRFqIR rx:G5IR tx:GNIR',
  icebreaker: 'clk:3e3e led:QK7wPQ7wRE7wQK6wQK8w btn:TK54Ts7UTKAq ledr_n:3aBe ledg_n:3aAu btn_n:1YBQ rx:8G7C tx:8G7e',
  icestick: 'clk:7424 led:PI2GQI3-PI58OS3iPS3- rx:AW3c tx:Ae42 irda_tx:Ta38 irda_rx:TU3g irda_sd:TO4C',
  'machxo3-sk': 'clk:ASE6 led_n:M25OM26EM274M27wM28mM29cM2ASM2BI sw_n:LcH8LcHmLcIOLcJ0 btn_n:LwJm',
  'mimas-v2': 'clk:Iq9g led:E4DGF0DGFyDGGuDGHqDGImDGJiDGKeDG sw:R4F6QOF6PiF6P0F6OKF6NeF6MyF6MGF6 btn:KwB0QABON4D4N48yKw7QQA72 seg:30Ag3wAg4qAg5kAg6eAg7YAg8SAg dp:9MAg an:8sDm6SDm42Dm audio:J63GJs3G vga_red:Ae2KB42KBW2K vga_green:By2KCO2KCq2K vga_blue:DG2KDi2K vga_hsync:E82K vga_vsync:Ea2K uart_tx:1a90 io_p6:3YG33YGX49G349GX4mG34mGX5NG35NGX io_p7:8QG38QGX91G391GX9eG39eGXAFG3AFGX io_p8:DIG3DIGXDvG3DvGXEWG3EWGXF7G3F7GX io_p9:IAG3IAGXInG3InGXJOG3JOGXJ_G3J_GX',
  'nexys-a7': 'clk:AK6W led:PSK-NwK-MNK-KrK-JIK-HmK-GEK-EhK-D9K-BcK-A4K-8YK-6_K-5TK-3wK-2OK- sw:QMM4OqM4NHM4LlM4KCM4IgM4H8M4FbM4E3M4CWM4A-M49SM47vM46NM44qM43IM4 btn:MAFeLeD6J6FeMAHeNeF6 cpu_resetn:JA9u seg:4oHi4oHy4oIC4oIS4oIi4oIy4oJC dp:4oJS an:IyHkHAHkFOHkDcHkBGHk9UHk7iHk5wHk vga_red:H82OHm2OIO2O vga_green:J02OJe2OKG2O vga_blue:Ku2OLW2O vga_hsync:M82O vga_vsync:Mm2O uart_rx:145q uart_tx:1468 ps2_clk:8S20 ps2_data:9420',
  nexys2: 'clk:K08C clk1:9m90 led:BoIAAOIA8-IA7aIA6AIA4mIA3MIA1yIA sw:CiJaBIJa9uJa8UJa74Ja5gJa4GJa2sJa btn:LcK4JcK4HcK4FcK4 seg:E8H8E8HOE8HeE8HuE8I8E8IOE8Ie dp:E8Iu an:LCHEJCHEHCHEFCHE vga_red:2K482K4S2K4m vga_green:2K542K5O2K5i vga_blue:2K602K6K vga_hsync:2K6e vga_vsync:2K6y ps2_clk:1yDK ps2_data:1yDY rs232_rx:2K8u rs232_tx:2K9C',
  nexys3: 'clk:BGBu led:HkO2FuO2E2O2CCO2AMO28WO26gO24qO2 sw:IePiGoPiEyPiD6PiBGPi9QPi7aPi5kPi btn:MEPOMsMeKWOmMERWPCOm seg:HyJGHyJWHyJmHyK0HyKGHyKWHyKm dp:HyL0 an:OiJIMqJIKyJIJ4JI vga_red:3KFm3KGE3KGi vga_green:3KHA3KHe3KI6 vga_blue:3KIa3KJ2 vga_hsync:3KJW vga_vsync:3KJ- uart_rx:R4Ow uart_tx:R4PI ps2_kbd_clk:3GNm ps2_kbd_data:3GO8 ps2_mouse_clk:3GOW ps2_mouse_data:3GOu exp_io_p:QK9WQK9yQKAOQKAqQKBGQKBiQKC8QKCaQKD0QKDSQKDuQKEKQKEmQKFCQKFeQKG4QKGWQKGyQKHOQKHq exp_io_n:QK9kQKAAQKAcQKB2QKBUQKBwQKCMQKCoQKDEQKDgQKE6QKEYQKE-QKFQQKFsQKGIQKGkQKHAQKHcQKI2',
  orangecrab: 'clk:Jx6N rgb_n:2l3f2_3f3F3f btn_n:Sg9b rst_n:5bCB',
  'papilio-one': 'clk:8UA8 uart_rx:GA3m uart_tx:GA4C',
  's3-starter': 'clk:EaBW clk_aux:EaC4 led:CjDaBhDaAfDa9dDa8bDa7YDa6WDa5UDa sw:OcEMN2EMLVEMJyEMIOEMGrEMFHEMDkEM btn:C4FG9fFG7FFG4qFG seg:FSAyFSBKFSBiFSC4FSCSFSCqFSDC dp:FSDa an:OGAiLkAiJCAiGgAi vga_red:2m44 vga_green:2m4S vga_blue:2m4q vga_hsync:2m5C vga_vsync:2m5a ps2_clk:Q8DY ps2_data:QGDY rs232_rxd:2mAK rs232_txd:2mAi rs232_rxd_a:2mB4 rs232_txd_a:2mBS',
  's3a-starter': 'clk:FYAC clk_aux:EWIC clk_sma:FsME led:HKO8GqO8GKO8FqO8FKO8EqO8EKO8DqO8 sw:IAO-H0O-FsO-EiO- btn_east:MaNy btn_north:KmLi btn_south:L6QQ btn_west:IyNy rot_a:KWNs rot_b:L0Ns rot_center:KmNs lcd_e:5FLm lcd_rs:4hLm lcd_rw:4zLm lcd_db:5XLm5pLm65Lm6NLm6fLm6xLm7DLm7VLm vga_red:541y5J1y5Y1y5m1y vga_green:5_1y6E1y6T1y6i1y vga_blue:6w1y791y7O1y7d1y vga_hsync:7s1y vga_vsync:841y rs232_dce_rxd:Dm1y rs232_dce_txd:EO1y rs232_dte_rxd:Is1y rs232_dte_txd:JU1y ps2_clk:9u1q ps2_data:AC1q ps2_clk2:AW1q ps2_data2:Aq1q aud:Me28N828 fx2_io:OR9DOv9ROR9fOv9sORA4OvAHORAVOvAjORAwOvB8ORBLOvBZORBnOvB-ORCCOvCPORCdOvCrORD2OvDGORDTOvDhORDvOvE6OREKOvEXORElOvEzORFAOvFOORFbOvFpORG1OvGEORGSOvGfORGtOvH5ORHIOvHW fx2_clk:ORHjOvHxORI9',
  's3e-starter': 'clk:I8Ae clk_aux:JSAi clk_sma:LaDE led:OiJGODJGNkJGNFJGMmJGMIJGLpJGLKJG sw:OqKUNaKUMKKUL4KU btn_east:7yJq btn_north:5iI2 btn_south:5MM8 btn_west:3OJq rot_a:6aJo rot_b:6aKA rot_center:6aKY rs232_dce_rxd:G-1y rs232_dce_txd:Hc1y rs232_dte_rxd:M61y rs232_dte_txd:Mk1y vga_red:8W1y vga_green:901y vga_blue:9W1y vga_hsync:A01y vga_vsync:AW1y ps2_clk:DI1y ps2_data:Dw1y lcd_e:B_HO lcd_rs:BRHO lcd_rw:BjHO lcd_d:DPHODhHODzHOEFHO sf_ce0:DSEk',
  'step-mxo2': 'clk:Dm5e led_n:Re3sRe6- rgb1_n:AO3GAO3WAO3m rgb2_n:AO7WAO7mAO80 btn_n:Na3WNa7m',
  tangnano1k: '',
  tangnano20k: 'clk:Cy5m rx:AE4i tx:AE58 btn:228k221w',
  tangnano4k: 'clk:Gg2S',
  tangnano9k: 'clk:Gu6A led_n:9E4q9E5a9E6L9E759E7s9E8c btn_n:1y1i1y9k rx:7I7- tx:7I8Q',
  tangprimer20k: 'clk:MgGs led_n:TSC4TSD0TSDyTSEuTSFqTSGm rst_n:1Y5q btn_n:1Y8R1YB21YDf1YGG dip_n:T67oT68YT69IT6A2 rx:SI50 tx:SI5W',
  tangprimer25k: 'clk:MW6y led_dock:764a765I btn_dock:Sg3oSg60 rx:Ma8m tx:Ma9C',
  ulx3s: 'clk:4m3O led:8R607d606p605_605B604O603a602m60 btn:388K708KKkBSKIEkGeEkOOEI btn_pwr_n:Oq3m sw:Ja42KQ42LG42M642 rx:5K1K tx:5y1K',
  upduino: 'rx:IR4O tx:IR4q',
  urbana: 'clk:EEEi led:TMToRfToPyToOEToMXToKqToJ7ToHQToFiToD_ToCIToAbTo8uTo7ATo5TTo3mTo sw:UIV8SbV8QuV8PAV8NTV8LmV8K3V8IMV8GeV8ExV8DEV8BXV89qV886V86PV84iV8 btn:PMRALORACCRE7eRo rgb0:I2RUIIRUIYRU rgb1:E-RUFERUFURU seg:9CNc9CNw9COE9COY9COs9CPA9CPU dp:9CPo an:GINgEINgCKNgAKNg seg_d1:PWNcPWNwPWOEPWOYPWOsPWPAPWPU dp_d1:PWPo an_d1:IQNgKONgMONgOONg uart_rx:L00q uart_tx:LS0q',
  'zybo-z7': 'clk:Ay9O led:9OCS7vCS6PCS4wCS led6_rgb:HiCAHyCAICCA sw:AMDc8tDc7NDc5uDc btn:NOE0L9E0IvE0GgE0',
};
// board-io-points: end
// (a place's code: x and y in half pixels of the board's drawing, each two characters of this alphabet, 64 values each)
const IO_CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/** The I/O points of the board drawing `id` (BOARD_IO's, read): { 'res k': [x, y] } in its drawing's coordinates; null for
 *  a board whose drawing places none. */
export function boardIoPoints(id) {
  if (!Object.hasOwn(BOARD_IO, String(id))) return null;
  const out = {}, num = (s, i) => (IO_CODE.indexOf(s[i]) * 64 + IO_CODE.indexOf(s[i + 1])) / 2;
  for (const e of BOARD_IO[id].split(' ').filter(Boolean)) {
    const [res, codes] = e.split(':');
    for (let k = 0; k * 4 < codes.length; k++) out[`${res} ${k}`] = [num(codes, k * 4), num(codes, k * 4 + 2)];
  }
  return out;
}

/** BOARD_IO's code of the points `row` ({ 'res k': [x, y] }, each resource's from 0 on, in order). */
export function ioCode(row) {
  const two = (v) => { const h = Math.round(v * 2); return IO_CODE[h >> 6] + IO_CODE[h & 63]; }, by = new Map();
  for (const [key, [x, y]] of Object.entries(row)) { const [res] = key.split(' '); by.set(res, (by.get(res) ?? '') + two(x) + two(y)); }
  return [...by].map(([res, c]) => `${res}:${c}`).join(' ');
}

const upper = (s) => String(s ?? '').toUpperCase();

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

/** The I/O pins of the board part `d` (its definition, its connectors' pins in `d.pins`; `art` its drawing's BOARD_ART
 *  entry): [{ n, name (LED0, SW3, MCLK: its resource's, as Show inside names it), dir: 'board', dx, dy, loc, volts,
 *  onboard: true, at: [dx, dy] (its place on the board, in grid steps from pin 1) }], numbered after its other pins; none
 *  for a board whose drawing places no I/O. */
export function ioPins(d, art) {
  const points = boardIoPoints(d?.art ?? d?.board), board = BOARDS.find((b) => b.id === d?.board);
  if (!points || !board || !art) return [];
  const taken = new Set((d.pins ?? []).map((q) => `${q.dx},${q.dy}`)), seen = new Set((d.pins ?? []).filter((q) => q.loc).map((q) => upper(q.loc)));
  const names = new Set((d.pins ?? []).map((q) => upper(q.name)));
  let n = Math.max(0, ...(d.pins ?? []).map((q) => q.n));
  const out = [];
  for (const r of board.resources ?? []) {
    (r.pins ?? []).forEach((loc, k) => {
      const p = points[`${r.name} ${k}`], name = `${r.name.toUpperCase()}${r.pins.length > 1 ? k : ''}`;
      if (!loc || !p || seen.has(upper(loc)) || names.has(name)) return;
      seen.add(upper(loc));
      names.add(name);
      const x = (p[0] - art.pin1[0]) / art.pitch, y = (p[1] - art.pin1[1]) / art.pitch, [dx, dy] = nearestFree(x, y, taken);
      taken.add(`${dx},${dy}`);
      out.push({ n: ++n, name, dir: 'board', dx, dy, loc, volts: d.vio ?? 3.3, onboard: true, at: [r2(x), r2(y)] });
    });
  }
  return out;
}

/** The board part `d` with its I/O pins (ioPins'); a board with none as it is. */
function withIoPins(d, art) {
  const io = ioPins(d, art);
  return io.length ? { ...d, pins: [...d.pins, ...io] } : d;
}

/** The boards as parts: the Arduinos, the ESP32, the Picos (#5898), the Explorer 16/32 (#5484), then the FPGA boards (the Cmod A7's DIP, #6636);
 *  an FPGA board's own I/O pins after its connectors' (#8931, ioPins). */
export const BOARD_PARTS = [uno(), nano(), esp32(), esp32Devkit('esp32-c3-devkitm'), esp32Devkit('esp32-s3-devkitc'), pico('pico'), pico('pico-w'), pico('pico2'), pico('pico2-w'), microbit(), bluepill(), nucleo(), launchpad('msp-exp430g2et', G2ET_HEADERS), launchpad('msp-exp430fr2433', FR2433_HEADERS), explorer(), ...FPGA_BOARDS.map(fpgaBoard), cmodA7(), papilio(), ...KIT_BOARDS, ...TERASIC_BOARDS, fpgaBoard(ARTY_S7), edge(), realDigital('boolean'), realDigital('urbana'), icestick(), ...VGA_BOARDS.map(vgaBoard), icestickVga()].map((d) => withIoPins(d, BOARD_ART[d.art ?? d.board]));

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
