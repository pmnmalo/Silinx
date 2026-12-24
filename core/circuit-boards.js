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
import { BOARDS, ioVolts, UPDUINO_J2, UPDUINO_J3, ICESTICK_J1, ICESTICK_J3, ICESTICK_PMOD } from './boards.js';
import { ORANGECRAB_J1, ORANGECRAB_J2, I5_HEADER_PADS } from './boards-ulx3s.js';
import { TANG20K_J5, TANG20K_J6, TANG4K_P6, TANG4K_P7, tang4kStandard, tang9kStandard, TANG1K_P4, TANG1K_P5, PRIMER20K_PMODS, PRIMER20K_PMOD_COLS, PRIMER25K_PMODS, PRIMER25K_J3, PRIMER25K_PMOD_AT } from './boards-tangnano9k.js';
import { PIM_PINS } from '../packages/silinx-pic24/src/explorer1632-pins.js';

const pin = (n, name, dir, dx, dy, more = {}) => ({ n, name, dir, dx, dy, ...more });
// the power pins: a supply's terminals (supply: true), the pins of one name (every GND, every 3V3) joined inside the board
const power = (pins) => {
  const of = (name) => pins.filter((p) => p.supply && p.name === name).map((p) => p.n);
  return [...new Set(pins.filter((p) => p.supply).map((p) => p.name))].map(of).flatMap((ns) => ns.slice(1).map((n) => [ns[0], n]));
};

// each pin's connector (#5496: `conn`, its name on the board; `no`, its number there), as the board's documents number them: the
// connectors' runs of pins in their order ([name, how many]); a board whose headers no source names (an Uno's, a Pico's): none,
// and a connector whose numbering none gives (the ESP32 DevKitC's, the OrangeCrab's J1, a LaunchPad's J3): its name alone
const onHeaders = (pins, runs) => {
  const at = runs.flatMap(([conn, count]) => Array.from({ length: count }, (_, i) => ({ conn, no: i + 1 })));
  return pins.map((p, i) => ({ ...p, ...at[i] }));
};
// (a list's name JA1, JP1_5, P1A7 says both; the Urbana's JAB_0..2 its connector alone)
function connOf(name) {
  const m = /^(.+)_(\d+)$/.exec(name) ?? /^(J[A-D]|P1[AB])(\d+)$/.exec(name);
  return !m ? {} : m[1] === 'JAB' ? { conn: 'JAB' } : { conn: m[1], no: Number(m[2]) };
}

/** The boards' drawings (#5366): { w, h } in pixels, its pitch in pixels, pin1 the part's pin at dx 0, dy 0 on it; `lcd`: its
 *  character LCD written on it in Try it (#8372, #8496). */
export const BOARD_ART = {
  // (2.7 x 2.1 inch; SCL 0.74 inch from its left edge, as Arduino's full pinout of it, drawn to scale, #10296)
  'arduino-uno': { w: 486, h: 378, pitch: 18, pin1: [133.2, 18] },
  'arduino-leonardo': { w: 486, h: 378, pitch: 18, pin1: [126, 18] },     // (2.7 x 2.1 inch, #10121)
  'arduino-mega': { w: 720, h: 378, pitch: 18, pin1: [126, 18] },     // (4 x 2.1 inch, #10121; its headers from D7 on where they are)
  'arduino-nano': { w: 415.2, h: 175.2, pitch: 24, pin1: [39.6, 159.6] },   // (1.73 x 0.73 inch)
  'nano-33-ble': { w: 408, h: 168, pitch: 24, pin1: [36, 156] },   // (43.18 x 17.78 mm: its data sheet's section 5.1, #10124)
  // (its PCB 27.9 mm wide, its headers 1 inch apart, #5495; its module's antenna past the PCB's end on the left, its USB
  // socket's on the right, as Espressif's photo and pin layout of it)
  'esp32-devkitc': { w: 525, h: 264, pitch: 24, pin1: [67, 252] },
  // (#6645, Espressif's dimension drawings: the ESP32-C3-DevKitM-1, 38.9 x 25.4 mm, its module's antenna past its end (the
  // drawing 4.4 mm longer); the ESP32-S3-DevKitC-1, its module's antenna past its end too, and its USB sockets (its annotated photo); their rows 0.9 inch apart, 1.27 mm
  // from the edges, their pin 1 J1's, the left of the bottom row)
  'esp32-c3-devkitm': { w: 410, h: 240, pitch: 24, pin1: [58, 228] },
  'esp32-s3-devkitc': { w: 664, h: 240, pitch: 24, pin1: [74, 228] },
  // (#10123, Seeed's wiki: the XIAO ESP32C3, 21 x 17.8 mm, its USB-C socket 1.75 mm past its end; its rows of 7 pads 0.6
  // inch apart, centred: measured on Seeed's pinout picture)
  'xiao-esp32c3': { w: 215, h: 168, pitch: 24, pin1: [43.7, 156] },
  'xiao-esp32s3': { w: 215, h: 168, pitch: 24, pin1: [43.7, 156] },   // (the same board's outline)
  // (Nologo Tech's dimension drawing, #10123: 22.52 x 18 mm, its USB-C socket 1.88 mm past its end, its rows of 8 pads 0.6 inch apart)
  'esp32c3-supermini': { w: 232, h: 170, pitch: 24, pin1: [32.5, 157.3] },
  'nano-esp32': { w: 418, h: 168, pitch: 24, pin1: [36, 156] },   // (43.18 x 17.78 mm, its USB-C socket 1.06 mm past its end: its data sheet's sections 5.1 and 13, #10123)
  'd1-mini': { w: 324, h: 240, pitch: 24, pin1: [84, 228] },       // (34.3 x 25.4 mm, its rows 0.9 inch apart: WEMOS's dimension drawing, #10123)
  'nodemcu-v1': { w: 454, h: 240, pitch: 24, pin1: [60, 228] },   // (48.1 x 25.4 mm, its rows of 15 pins 0.9 inch apart: its schematic's layout sheet, #10123)
  // (51 x 21 mm, #5898: its 20 pins a side 0.1 inch apart, 1.37 mm from its ends, its rows 0.7 inch apart)
  pico: { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  'pico-w': { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  pico2: { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  'pico2-w': { w: 482, h: 198, pitch: 24, pin1: [13, 183] },
  // (6.0 x 4.4 inch, web/js/emulator-explorer.js: its pin 1 J46's 1, the bottom of its right row)
  'explorer-1632': { w: 708, h: 510, pitch: 11.4, pin1: [501.1, 458.3] },
  // (about 6.5 x 4.5 inches, #5506, web/js/emulator-picdem2plus.js: its pin 1 the RA header's 0)
  picdem2plus: { w: 783, h: 520, pitch: 11.55, pin1: [504.85, 286] },
  // (the same size, #10068, web/js/emulator-picdem4.js: its pin 1 its prototype area's RB0)
  picdem4: { w: 817, h: 550, pitch: 12.15, pin1: [579.5, 265.5] },
  // (51.6 x 42 mm at 8 pixels a millimetre, #6646, web/js/emulator-microbit-art.js: plugged into an edge connector's
  // breakout, its pins a row 0.1 inch apart under the board)
  'microbit-v2': { w: 412.8, h: 384, pitch: 20.32, pin1: [3.2, 368] },
  // (#6647: the Blue Pill, 53 x 22.8 mm, its rows of 20 pins 0.6 inch apart, centred; the Nucleo-64, 70 x 82.5 mm with its
  // ST-Link's part at the top, its morpho connectors CN7 and CN10 (2 x 19 each) by its long edges, its pin 1 CN7's 1)
  bluepill: { w: 500, h: 215, pitch: 24, pin1: [22, 179.5] },
  blackpill: { w: 499, h: 197, pitch: 24, pin1: [13, 170] },
  'nucleo-f401re': { w: 496, h: 585, pitch: 18, pin1: [18, 234] },
  'nucleo-f446re': { w: 496, h: 585, pitch: 18, pin1: [18, 234] },
  // (the MSP430 LaunchPads, #6648, by TI's photographs (SLAU772, SLAU739) at the BoosterPack's 1.8 inch between J1 and J2:
  // the MSP-EXP430G2ET 2.29 x 2.98 inch, the MSP-EXP430FR2433 2.39 x 3.17 inch, J1's pin 1 (3V3) about 1.57 inch from the
  // top edge)
  'msp-exp430g2et': { w: 412, h: 536, pitch: 18, pin1: [43, 283] },
  'msp-exp430fr2433': { w: 430, h: 571, pitch: 18, pin1: [47.5, 284] },
  basys2: { w: 840, h: 556, pitch: 19.4, pin1: [113, 48] },
  nexys2: { w: 826, h: 744, pitch: 15.5, pin1: [203.5, 49.5] },
  // (122 x 83 mm, #6433: 48 pitches across; its pin 1 JE's 1, the outer row of the bottom edge's first Pmod)
  'zybo-z7': { w: 900, h: 614, pitch: 18.75, pin1: [132, 542] },
  // (#6602: their Pmods' pins 0.1 inch apart; `pin1` the Basys3's JA's 12, the top of its left edge's outer column; the
  // Nexys A7's JA's 7, the top of its right edge's, #9710; the Arty Z7's JA's 1, the left of its top edge's outer row)
  basys3: { w: 900, h: 600, pitch: 18, pin1: [64, 94] },
  'nexys-a7': { w: 900, h: 820, pitch: 18, pin1: [838, 371] },
  'arty-z7': { w: 900, h: 675, pitch: 18, pin1: [522, 92] },
  // (#4692: its pin 1 JA's 1, PMODA on its silkscreen, the left of its top edge's outer row)
  'pynq-z1': { w: 876, h: 604, pitch: 18, pin1: [530, 90] },
  // (#4692: its pin 1 PMODA's 1, the top of its right edge's outer column)
  'pynq-z2': { w: 980, h: 622, pitch: 18, pin1: [904, 281] },
  // (#4692: its pin 1 JA's 1, the top of its right edge's outer column)
  'cora-z7': { w: 720, h: 414, pitch: 18, pin1: [656, 87] },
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
  // (#9212: the CrossLink-NX Evaluation Board, about 150 x 108 mm a 7 pixels; its pin 1 JP5's 1, the top of its left edge's
  // Raspberry Pi header, its Pmods 56 pitches right of it on its right edge)
  'crosslink-nx-evn': { w: 1050, h: 756, pitch: 17.78, pin1: [28, 300] },
  // (#9212: the Certus-NX Versa, its card about 168 x 99 mm a 7 pixels; its pin 1 J8's 1, the left of its top edge's Pmods)
  'certus-nx-versa': { w: 1200, h: 788, pitch: 17.78, pin1: [246, 91] },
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
// a Mega 2560 (#10121), seen as the Uno, its headers the Uno's and more: D14…D21 after D0 and A6…A15 after A5 (A6, A7 on A0's
// header), then its double header along its right end, D22…D53 two by two from the top, the even ones on the left, between
// two 5V at the top and two GND at the bottom; every header where it is on the board but SCL…D8, 0.04 inch to the left (the
// real gap before D7 0.16 inch, here 0.2)
function mega() {
  const b = mcuBoard('arduino-mega'), V = { volts: b.vio }, pins = [];
  const add = (name, dx, dy) => pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name, V)));
  ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'].forEach((s, x) => add(s, x, 0));
  for (let k = 7; k >= 0; k--) add(`D${k}`, 18 - k, 0);
  for (let k = 14; k <= 21; k++) add(`D${k}`, 6 + k, 0);
  ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].forEach((s, x) => add(s, 5 + x, 19));
  for (let k = 0; k <= 15; k++) add(`A${k}`, (k < 8 ? 13 : 14) + k, 19);
  for (let r = 0; r < 18; r++) for (const c of [0, 1]) add(r === 0 ? '5V' : r === 17 ? 'GND' : `D${20 + 2 * r + c}`, 30 + c, r);
  const n = (s) => pins.find((p) => p.name === s).n;
  return { type: 'arduino-mega', title: 'Arduino Mega 2560', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', size: artSize('arduino-mega'),
    pins, bridges: [...power(pins), [n('SCL'), n('D21')], [n('SDA'), n('D20')]],
    pulls: ['SCL', 'SDA'].map((x) => ({ pin: n(x), value: '1' })) };   // (10 kΩ each on the board, core/avr-chips.js's)
}
// a Leonardo (#10121), seen as the Uno, its headers the Uno's in their places on the board (SCL…D8 as the Mega's), and its ICSP header
// at its right end, two columns of three: the ATmega32U4's SPI is on no other (its pin 1, MISO, at the top left, Arduino's pinout's)
function leonardo() {
  const b = mcuBoard('arduino-leonardo'), V = { volts: b.vio }, pins = [];
  const add = (name, dx, dy) => pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name, V)));
  ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'].forEach((s, x) => add(s, x, 0));
  for (let k = 7; k >= 0; k--) add(`D${k}`, 18 - k, 0);
  ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].forEach((s, x) => add(s, 5 + x, 19));
  for (let k = 0; k <= 5; k++) add(`A${k}`, 13 + k, 19);
  ['MISO', '5V', 'SCK', 'MOSI', 'RESET', 'GND'].forEach((s, i) => add(s, 18 + (i % 2), 8 + (i >> 1)));
  const n = (s) => pins.filter((p) => p.name === s).map((p) => p.n);
  return { type: 'arduino-leonardo', title: 'Arduino Leonardo', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', size: artSize('arduino-leonardo'),
    pins, bridges: [...power(pins), n('RESET'), [...n('SCL'), ...n('D3')], [...n('SDA'), ...n('D2')]] };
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
// an Arduino Nano 33 BLE Rev2 (#10124), the Nano's shape and places, its USB on the right: TX, RX, RST, GND, D2…D12 along its
// bottom edge, VIN, GND, RST, 5V, A7…A0, AREF, 3V3, D13 along its top, 0.6 inch above; each pin the chip's; its 5V not connected as it is
// made (VUSB, its solder pads' name), nor VIN, AREF and RST simulated
export const NANO33_SILK = { P35: 'TX', P42: 'RX', P43: 'D2', P44: 'D3', P47: 'D4', P45: 'D5', P46: 'D6', P23: 'D7', P21: 'D8', P27: 'D9', P34: 'D10', P33: 'D11', P40: 'D12', P13: 'D13',
  P4: 'A0', P5: 'A1', P30: 'A2', P29: 'A3', P31: 'A4', P2: 'A5', P28: 'A6', P3: 'A7', VUSB: '5V' };
function nano33() {
  const b = mcuBoard('nano-33-ble'), V = { volts: b.vio };
  const names = ['P35', 'P42', 'RST', 'GND', 'P43', 'P44', 'P47', 'P45', 'P46', 'P23', 'P21', 'P27', 'P34', 'P33', 'P40',
    'P13', '3V3', 'AREF', 'P4', 'P5', 'P30', 'P29', 'P31', 'P2', 'P28', 'P3', 'VUSB', 'RST', 'GND', 'VIN'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 15 ? i : 29 - i, i < 15 ? 0 : -6, mcuMore(b, s, V)));
  return { type: b.id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'A', dip: 30, size: artSize(b.id), pins, bridges: power(pins) };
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
    pins: pins.map((p, i) => ({ ...p, conn: i < ESP32_J2.length ? 'J2' : 'J3' })), bridges: power(pins) };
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
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize(id), pins: onHeaders(pins, [['J1', j1.length], ['J3', j3.length]]), bridges: power(pins) };
}
// a Seeed Studio XIAO (#10123), seen from above, its USB-C socket on the left: D0…D6 along its bottom edge, D7…D10, 3V3, GND
// and 5V back along its top edge, 0.6 inch above (it straddles a breadboard's channel), by Seeed's pinout picture; each pad
// here its GPIO, its name on the board XIAO_SILK's
const XIAO_PADS = { 'xiao-esp32c3': ['GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO21', 'GPIO20', 'GPIO8', 'GPIO9', 'GPIO10', '3V3', 'GND', '5V'],
  'xiao-esp32s3': ['GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO43', 'GPIO44', 'GPIO7', 'GPIO8', 'GPIO9', '3V3', 'GND', '5V'] };
/** The XIAOs' pads' names on the board, in their order (#10123). */
export const XIAO_SILK = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', '3V3', 'GND', '5V'];
function xiao(id) {
  const b = mcuBoard(id), V = { volts: b.vio };
  const pins = XIAO_PADS[id].map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 7 ? i : 13 - i, i < 7 ? 0 : -6, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', dip: 14, size: artSize(id), pins, bridges: power(pins) };
}
// the ESP32-C3 SuperMini (#10123), seen from above, its USB-C socket on the left: its header H1 (GPIO5, at the socket, to GPIO21) along its bottom
// edge, H2 (GPIO0 to 5V, at the socket) back along its top edge, by Nologo Tech's pin map and schematic
const SUPERMINI_PADS = ['GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21', 'GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', '3V3', 'GND', '5V'];
function supermini() {
  const id = 'esp32c3-supermini', b = mcuBoard(id), V = { volts: b.vio };
  const pins = SUPERMINI_PADS.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 8 ? i : 15 - i, i < 8 ? 0 : -6, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', dip: 16, size: artSize(id), pins: onHeaders(pins, [['H1', 8], ['H2', 8]]), bridges: power(pins) };
}
// an Arduino Nano ESP32 (#10123), the Nano's shape and places, its USB-C socket on the right: its header JP2 (D1, D0, RST, GND,
// D2…D12, numbered as its schematic V0.3 has it) along its bottom edge, JP1 (D13, 3V3, B0, A0…A7, VBUS, B1, GND, VIN) back along its top;
// each pin its GPIO, its name on the board NANO_ESP32_SILK's; VIN and RST not simulated
/** The Arduino Nano ESP32's pins' names on the board, by its part's (#10123). */
export const NANO_ESP32_SILK = { GPIO43: 'D1', GPIO44: 'D0', GPIO5: 'D2', GPIO6: 'D3', GPIO7: 'D4', GPIO8: 'D5', GPIO9: 'D6', GPIO10: 'D7', GPIO17: 'D8', GPIO18: 'D9', GPIO21: 'D10', GPIO38: 'D11', GPIO47: 'D12', GPIO48: 'D13',
  GPIO46: 'B0', GPIO1: 'A0', GPIO2: 'A1', GPIO3: 'A2', GPIO4: 'A3', GPIO11: 'A4', GPIO12: 'A5', GPIO13: 'A6', GPIO14: 'A7', '5V': 'VBUS', GPIO0: 'B1' };
function nanoEsp32() {
  const b = mcuBoard('nano-esp32'), V = { volts: b.vio };
  const names = ['GPIO43', 'GPIO44', 'RST', 'GND', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO17', 'GPIO18', 'GPIO21', 'GPIO38', 'GPIO47',
    'GPIO48', '3V3', 'GPIO46', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14', '5V', 'GPIO0', 'GND', 'VIN'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 15 ? i : 29 - i, i < 15 ? 0 : -6, mcuMore(b, s, V)));
  return { type: b.id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', dip: 30, size: artSize(b.id), pins: onHeaders(pins, [['JP2', 15], ['JP1', 15]]), bridges: power(pins) };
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
// (#10122: the Black Pill's, WeAct Studio's board shape and schematic (V3.1): its USB-C socket on the left, its row P2 (B12…
// B9, 5V, G, 3V3) along its bottom edge, its row P1 (5V, G, 3V3, B10… C13, VB) along its top, each from its pin 1 on the left)
const BLACKPILL_P2 = ['PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', '5V', 'GND', '3V3'];
const BLACKPILL_P1 = ['5V', 'GND', '3V3', 'PB10', 'PB2', 'PB1', 'PB0', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', 'NRST', 'PC15', 'PC14', 'PC13', 'VBAT'];
function blackpill() {
  const b = mcuBoard('blackpill');
  const pins = [...BLACKPILL_P2.map((s, i) => stm32Pin(b, i + 1, s, i, 0)), ...BLACKPILL_P1.map((s, i) => stm32Pin(b, 21 + i, s, i, -6))];
  return { type: 'blackpill', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'BK', size: artSize('blackpill'), pins: onHeaders(pins, [['P2', 20], ['P1', 20]]), bridges: power(pins) };
}
function nucleo(id, prefix) {
  const b = mcuBoard(id);
  // (PA2 and PA3, its ST-LINK's serial port, reach CN10 only by solder bridges open as shipped: UM1724 7.10, `unbridged`)
  const cn10 = (s) => (s === 'PA2' || s === 'PA3' ? { unbridged: 'CN10' } : {});
  const pins = [...CN7.map((s, i) => stm32Pin(b, i + 1, s, i % 2, i >> 1)), ...CN10.map((s, i) => ({ ...stm32Pin(b, 39 + i, s, 24 + (i % 2), i >> 1), ...cn10(s) }))];
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix, size: artSize(id), pins: onHeaders(pins, [['CN7', CN7.length], ['CN10', CN10.length]]), bridges: power(pins) };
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
  const pins = [...h.j1.map((s, i) => ({ ...one(i + 1, s, 0, i), conn: 'J1', no: i + 1 })), ...h.j2.map((s, i) => ({ ...one(20 - i, s, 18, i), conn: 'J2', no: 20 - i })),
    ...[one(21, '5V', 1, 0), one(22, 'GND', 1, 1)].map((p) => ({ ...p, conn: 'J3' }))];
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
    shield: false, pins: onHeaders(pins, [['J46', 50], ['J48', 50]]), bridges: [...power(pins), ...same] };
}
// the PICDEM 2 Plus of 2002 (#5506), seen from above: its ports' headers, one hole a pin of the device (RA, RB, RC and RD side
// by side, RE over RD), each named and numbered from 0 as its silkscreen has it (DS51275D, figure A-1: RA PORT to RE PORT),
// and the nearest +5V and GND holes of its prototype area, no connector's, which power the breadboard; their places the drawing's (web/js/emulator-picdem2plus.js PICDEM_HOLES)
function picdem() {
  const b = mcuBoard('picdem2plus'), at = { A: [0, 0], B: [1, 0], C: [2, 0], D: [3, 0], E: [3, -4] };
  const pins = b.pins.map((s, i) => { const [x, y] = at[s[1]]; return pin(i + 1, s, 'board', x, y + Number(s[2]), { volts: b.vio, conn: `${s.slice(0, 2)} PORT`, no: Number(s[2]) }); });
  pins.push(pin(34, '5V', 'vcc', 6, -8, { supply: true, volts: 5 }), pin(35, 'GND', 'gnd', 6, -2, { supply: true }));
  // (no shield: its buttons and display are its own, core/processor-shield.js)
  return { type: 'picdem2plus', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'PD', size: artSize('picdem2plus'), shield: false, pins, bridges: power(pins) };
}
// the PICDEM 4 of 2003 (#10068), seen from above: its prototype area's column J15, a hole for each of the device's pins (RB0
// to RB7, RA0 to RA7, its OSC2 RA6 and its OSC1 RA7) and the +5V and GND, which power the breadboard, numbered 1 to 18 from
// RB0 as its schematic has it (DS51337B, figure A-7); their places the drawing's (web/js/emulator-picdem4.js PICDEM4_HOLES)
function picdem4() {
  const b = mcuBoard('picdem4');
  const j15 = (row) => ({ conn: 'J15', no: row + 1 });
  const pins = b.pins.map((s, i) => { const row = Number(s[2]) + (s[1] === 'A' ? 8 : 0); return pin(i + 1, s, 'board', 0, row, { volts: b.vio, ...j15(row) }); });
  pins.push(pin(17, '5V', 'vcc', 0, 16, { supply: true, volts: 5, ...j15(16) }), pin(18, 'GND', 'gnd', 0, 17, { supply: true, ...j15(17) }));
  return { type: 'picdem4', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'PD', size: artSize('picdem4'), shield: false, pins, bridges: power(pins) };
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
      ? pin(pins.length + 1, `${w.name}${r}`, 'board', w.dx, dy, { loc: locs[r], volts: 3.3, conn: w.name })
      : pin(pins.length + 1, r, r === 'GND' ? 'gnd' : 'vcc', w.dx, dy, { supply: true, ...(WING_VOLTS[r] ? { volts: WING_VOLTS[r] } : {}), conn: w.name })));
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
 *  and its Pmods PMOD0..PMOD2 (J17..J19, Table 8.6: pins 1–4, 7–10), each its pin 1's row on the right edge (#9212). */
const NEXUS_JP5 = ['3V3', '5V', 'L6', '5V', 'L5', 'GND', 'M3', 'M2', 'GND', 'L1', 'L2', 'R2', 'R1', 'GND', 'P2', 'P1', '3V3', 'K7', 'N4', 'GND', 'K6', 'K5', 'N7', 'P6', 'GND', 'N5',
  'M7', 'M4', 'K8', 'GND', 'L7', 'L8', 'M5', 'GND', 'M6', 'N6', 'P5', 'R3', 'GND', 'R4'];
const NEXUS_PMODS = [['J17', ['D10', 'D9', 'D7', 'D8', 'D6', 'D5', 'D4', 'D3'], -8], ['J18', ['E10', 'E9', 'E7', 'E8', 'E4', 'E3', 'E2', 'F1'], 0], ['J19', ['J2', 'J1', 'K2', 'K1', 'K3', 'K4', 'D17', 'E18'], 8]];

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
// (a pin's volts: its bank's, when the list gives it, #6961; else 3.3; its connector its name's, or the list's `conn`)
function kitBoard(id, title, list) {
  const pins = list.map(([name, dx, dy, loc, volts, conn], i) => {
    const sup = SUPPLY[loc], on = conn ? { conn } : connOf(name);
    if (DRAWN.has(loc)) return null;
    return sup ? pin(i + 1, loc === '3.3V' ? '3V3' : loc, sup[0], dx, dy, { supply: true, ...(sup[1] ? { volts: sup[1] } : {}), ...on })
      : pin(i + 1, name, 'board', dx, dy, { loc, volts: volts ?? 3.3, ...on });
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
    if (sup) return pin(i + 1, loc, sup[0], dx, dy, { supply: true, ...(sup[1] ? { volts: sup[1] } : {}), ...connOf(name) });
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
// Pmods along a board's top edge ([name, its balls, its pin 1's column]), pins 1–6 on the inner row, 7–12 on the row over it
const topPmods = (list) => list.flatMap(([J, locs, dx]) =>
  [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, ...pmodPlace({ dx, dy: 0, dir: 'h' }, row, i), i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3'])));
const KIT_BOARDS = [
  kitBoard('icebreaker', '1BitSquared iCEBreaker', [[ICEBREAKER_PMOD1A, '1A', 0], [ICEBREAKER_PMOD1B, '1B', 10]].flatMap(([locs, P, dx]) =>
    [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`P${P}${row * 6 + i + 1}`, ...pmodPlace({ dx, dy: 0, dir: 'h' }, row, i), i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3'])))),
  kitBoard('ulx3s', 'Radiona ULX3S', Array.from({ length: 14 }, (_, n) => [[`GP${n}`, 0, ULX3S_ROW(n), ULX3S_GP[n], 3.3, 'J1'], [`GN${n}`, 1, ULX3S_ROW(n), ULX3S_GN[n], 3.3, 'J1']]).flat()),
  kitBoard('step-mxo2', 'STEP-MXO2 V1.1', [...STEP_P1.map(([t, b], j) => [`P1_${j + 1}`, j, 0, b ?? t]), ...STEP_P2.map(([t, b], j) => [`P2_${j + 1}`, 19 - j, 6, b ?? t])]),
  kitBoard('machxo3-sk', 'Lattice MachXO3LF Starter Kit', [['J6', MACHXO3_J6, 0], ['J8', MACHXO3_J8, 2]].flatMap(([J, balls, dy]) =>
    balls.map((b, i) => b && [`${J}_${i + 1}`, MACHXO3_PIN(i + 1)[0], MACHXO3_PIN(i + 1)[1] + dy, b]).filter(Boolean))),
  // (#9212: JP5 upright on its left edge, its odd pins in its outer column; its Pmods upright on its right edge, pins 1–6 in
  // their outer column)
  kitBoard('crosslink-nx-evn', 'Lattice CrossLink-NX Evaluation Board', [...NEXUS_JP5.map((loc, i) => [`JP5_${i + 1}`, i % 2, Math.floor(i / 2), loc]),
    ...NEXUS_PMODS.flatMap(([J, locs, dy]) => [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => [`${J}_${row * 6 + i + 1}`, ...pmodPlace({ dx: 56, dy, dir: 'v' }, row, i),
      i < 4 ? locs[row * 4 + i] : i === 4 ? 'GND' : '3V3'])))]),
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
  ['tangnano9k-vga', 'tangnano9k', { x0: 0, x1: 9, y0: 0, y1: 0 }, 'VGA'],
  ['crosslink-nx-evn-vga', 'crosslink-nx-evn', { x0: 55, x1: 56, y0: -8, y1: 5 }, 'VGA'],   // (its VGA board over PMOD0 and PMOD1, #9212)   // (J7_1..J7_10)
  // (its VGA over PMOD0 and PMOD1's pins 1–6: PMOD1's 7..10 the examples' switches SW4..SW7, #9212)
  ['certus-nx-versa-vga', 'certus-nx-versa', [{ x0: 9, x1: 14, y0: -1, y1: 0 }, { x0: 18, x1: 23, y0: 0, y1: 0 }], 'VGA'],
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
  return ['j2', 'j3', 'j4'].flatMap((j) => DE10_NANO_ARDUINO[j].map((p, i) => p && [p, at[j][0] + i, at[j][1], /^IO/.test(p) ? io[+p.slice(2)] : p === 'RESET' ? reset : p, null, j.toUpperCase()])).filter(Boolean);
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
// is its Show inside point (core/board-chip-wiring.js chipPoints, by its drawing, web/js/emulator-*.js: BOARD_IO's), and
// the pin is there, on the part's own pin (#9079: off the grid, to a hundredth of its step; no lead, no second pin); a
// wire's end is on it (core/circuit.js keeps such an end off the grid). `grid` is the grid point it had before #9079 (the
// nearest one no other pin of the board took), where a saved wire to it ends: moved onto it as the circuit is read. Such
// a pin is `onboard`: on the board, not on a breadboard's hole under it (core/circuit-net.js).

const upper = (s) => String(s ?? '').toUpperCase();

/** The name of pin `k` of the resource `r` of a board: its resource's and its number (LED0, MCLK); a Pmod's by its connector's
 *  pins, 1–4 and 7–10, as its silkscreen (JA1, JA7: a Cmod A7's, #9712). */
export const ioName = (r, k) => `${upper(r.name)}${r.pins.length < 2 ? '' : /^j[a-f]$/.test(r.name) && r.pins.length === 8 ? k + (k < 4 ? 1 : 3) : k}`;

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
 *  onboard: true, grid: [x, y] (its grid point before #9079), moved: [x, y] (its place before its drawing was corrected, #10498) }], dx, dy its place on the board (in grid steps from pin 1,
 *  to a hundredth), numbered after its other pins; none for a board whose drawing places no I/O. */
export function ioPins(d, art, boardIoPoints, boardIoWas) {
  const points = boardIoPoints(d?.art ?? d?.board), before = boardIoWas?.(d?.art ?? d?.board), board = BOARDS.find((b) => b.id === d?.board);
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
      out.push({ n: ++n, name, dir: 'board', dx: r2(x), dy: r2(y), loc, volts: ioVolts(r.pinIostandards?.[loc] || r.iostandard) ?? d.vio ?? 3.3, onboard: true, grid, ...(w ? { moved: w.map(r2) } : {}) });
    });
  }
  return out;
}

/** The boards as parts: the Arduinos, the ESP32, the Picos (#5898), the Explorer 16/32 (#5484), then the FPGA boards (the Cmod A7's DIP, #6636);
 *  an FPGA board's own I/O pins after its connectors' (#8931, ioPins), once their table is loaded (loadBoardIo). */
// the LOLIN D1 mini V4.0.0 (#10123), its USB on the left: its two rows of 8 holes, 0.9 inch apart, from its 5V, then back
// along the other from its RST; its RST not simulated
const D1_MINI_PADS = ['5V', 'GND', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO5', 'GPIO3', 'GPIO1', 'RST', 'A0', 'GPIO16', 'GPIO14', 'GPIO12', 'GPIO13', 'GPIO15', '3V3'];
// the NodeMCU DevKit v1.0 (#10123), its USB on the left: its row from its 3V3 to its D0, then back from its A0 to its Vin (its pin map)
const NODEMCU_PADS = ['3V3', 'GND', 'GPIO1', 'GPIO3', 'GPIO15', 'GPIO13', 'GPIO12', 'GPIO14', 'GND', '3V3', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO5', 'GPIO16',
  'A0', 'RSV', 'RSV', 'SD3', 'SD2', 'SD1', 'CMD', 'SD0', 'CLK', 'GND', '3V3', 'EN', 'RST', 'GND', '5V'];
// (an ESP8266's board `id`: its pads in two rows of the same number, 0.9 inch apart)
function esp8266(id, pads) {
  const n = pads.length / 2, b = mcuBoard(id), V = { volts: b.vio };
  const pins = pads.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < n ? i : 2 * n - 1 - i, i < n ? 0 : -9, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize(id), pins, bridges: power(pins) };
}
export const BOARD_PARTS = [uno(), nano(), mega(), leonardo(), nano33(), esp32(), esp32Devkit('esp32-c3-devkitm'), esp32Devkit('esp32-s3-devkitc'), xiao('xiao-esp32c3'), xiao('xiao-esp32s3'), supermini(), nanoEsp32(), esp8266('d1-mini', D1_MINI_PADS), esp8266('nodemcu-v1', NODEMCU_PADS), pico('pico'), pico('pico-w'), pico('pico2'), pico('pico2-w'), microbit(), bluepill(), blackpill(), nucleo('nucleo-f401re', 'NU'), nucleo('nucleo-f446re', 'NF'), launchpad('msp-exp430g2et', G2ET_HEADERS), launchpad('msp-exp430fr2433', FR2433_HEADERS), explorer(), picdem(), picdem4(), ...FPGA_BOARDS.map(fpgaBoard), cmodA7(), papilio(), ...KIT_BOARDS, ...TERASIC_BOARDS, fpgaBoard(ARTY_S7), edge(), realDigital('boolean'), realDigital('urbana'), icestick(), ...VGA_BOARDS.map(vgaBoard), icestickVga()];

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
