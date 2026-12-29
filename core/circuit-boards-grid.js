// What the boards' parts of a circuit are made with (core/circuit-boards.js, the FPGA boards'; core/circuit-boards-mcu.js, the
// processor boards'): a pin, the power pins joined inside a board, a pin's connector and its number, the boards' drawings'
// sizes and a board's body on the grid. A module of its own, that both read as they load. Isomorphic module.

export const pin = (n, name, dir, dx, dy, more = {}) => ({ n, name, dir, dx, dy, ...more });
// the power pins: a supply's terminals (supply: true), the pins of one name (every GND, every 3V3) joined inside the board
export const power = (pins) => {
  const of = (name) => pins.filter((p) => p.supply && p.name === name).map((p) => p.n);
  return [...new Set(pins.filter((p) => p.supply).map((p) => p.name))].map(of).flatMap((ns) => ns.slice(1).map((n) => [ns[0], n]));
};

// each pin's connector (#5496: `conn`, its name on the board; `no`, its number there), as the board's documents number them: the
// connectors' runs of pins in their order ([name, how many]); a board whose headers no source names (an Uno's, a Pico's): none,
// and a connector whose numbering none gives (the ESP32 DevKitC's, the OrangeCrab's J1, a LaunchPad's J3): its name alone
export const onHeaders = (pins, runs) => {
  const at = runs.flatMap(([conn, count]) => Array.from({ length: count }, (_, i) => ({ conn, no: i + 1 })));
  return pins.map((p, i) => ({ ...p, ...at[i] }));
};
// (a list's name JA1, JP1_5, P1A7 says both; the Urbana's JAB_0..2 its connector alone)
export function connOf(name) {
  const m = /^(.+)_(\d+)$/.exec(name) ?? /^(J[A-D]|P1[AB])(\d+)$/.exec(name);
  return !m ? {} : m[1] === 'JAB' ? { conn: 'JAB' } : { conn: m[1], no: Number(m[2]) };
}

const EXPLORER_ART = { w: 708, h: 510, pitch: 11.4, pin1: [501.1, 458.3] };   // (the same board with each of its modules, #5506)
/** The boards' drawings (#5366): { w, h } in pixels, its pitch in pixels, pin1 the part's pin at dx 0, dy 0 on it; `lcd`: its
 *  character LCD written on it in Try it (#8372, #8496). */
export const BOARD_ART = {
  // (2.7 x 2.1 inch; SCL 0.74 inch from its left edge, as Arduino's full pinout of it, drawn to scale, #10296)
  'arduino-uno': { w: 486, h: 378, pitch: 18, pin1: [133.2, 18] },
  // (#10124: the same grid, its headers where Arduino's full pinout of the ABX00080, drawn to scale, has them: SCL 0.74 inch
  // from its left edge)
  'uno-r4-minima': { w: 486, h: 378, pitch: 18, pin1: [133.2, 18] },
  'uno-r4-wifi': { w: 486, h: 378, pitch: 18, pin1: [133.2, 18] },     // (likewise, the ABX00087's)
  'arduino-leonardo': { w: 486, h: 378, pitch: 18, pin1: [126, 18] },     // (2.7 x 2.1 inch, #10121)
  'arduino-mega': { w: 720, h: 378, pitch: 18, pin1: [126, 18] },     // (4 x 2.1 inch, #10121; its headers from D7 on where they are)
  'arduino-nano': { w: 415.2, h: 175.2, pitch: 24, pin1: [39.6, 159.6] },   // (1.73 x 0.73 inch)
  'nano-33-ble': { w: 408, h: 168, pitch: 24, pin1: [36, 156] },   // (43.18 x 17.78 mm: its data sheet's section 5.1, #10124)
  'arduino-pro-mini': { w: 312, h: 168, pitch: 24, pin1: [36, 156] },   // (1.3 x 0.7 inch, #10121)
  'arduino-pro-mini-3v3': { w: 312, h: 168, pitch: 24, pin1: [36, 156] },   // (the same board, #10430)
  'pro-micro': { w: 312, h: 168, pitch: 24, pin1: [36, 156] },     // (1.3 x 0.7 inch, #10121: SparkFun's, its USB socket on the left)
  'pro-micro-3v3': { w: 312, h: 168, pitch: 24, pin1: [36, 156] },   // (the same board, #10430)
  // (its PCB 27.9 mm wide, its headers 1 inch apart, #5495; its module's antenna past the PCB's end on the left, its USB
  // socket's on the right, as Espressif's photo and pin layout of it)
  'esp32-devkitc': { w: 525, h: 264, pitch: 24, pin1: [67, 252] },
  // (51.3 x 28.1 mm, its rows of 15 pins 1 inch apart, its USB socket past its end: measured on a photograph of one, by its pins' 0.1 inch, #10123)
  'esp32-devkit-v1': { w: 495, h: 266, pitch: 24, pin1: [56, 253] },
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
  'explorer-1632': EXPLORER_ART, 'explorer-1632-dspic33': EXPLORER_ART, 'explorer-1632-pic32': EXPLORER_ART,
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
  // headers 0.1 inch a 10.5 pixels; the Papilio One's wing A's top hole, its rows 0.1 inch a 28.6; the S3 Starter and the
  // Elbert V2 no pins (their headers not in their descriptions): their top left corner)
  's3a-starter': { w: 820, h: 890, pitch: 10.5, pin1: [783, 743], lcd: true },
  'papilio-one': { w: 800, h: 782, pitch: 28.6, pin1: [714.8, 283] },
  's3e-starter': { w: 860, h: 736, pitch: 10.5, pin1: [0, 0], lcd: true },   // (its top left corner, as before its headers had pins, #8997)
  's3-starter': { w: 900, h: 565, pitch: 10, pin1: [0, 0] },
  'elbert-v2': { w: 900, h: 634, pitch: 18.74, pin1: [0, 0] },   // (122 x 86 mm, #10721)
  // (#6612: the Mimas V2's headers 0.1 inch a 19.5 pixels, the Cmod S6's DIP pins a 36; the Mimas V2 with no pins)
  'mimas-v2': { w: 900, h: 548, pitch: 19.05, pin1: [0, 0] },
  'cmod-s6': { w: 936, h: 252, pitch: 36, pin1: [18, 18] },   // (a pitch left of its pin 24: its left end, as before its DIP had pins, #10748)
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
  'machxo3-sk': { w: 762, h: 762, pitch: 25.4, pin1: [634, 622] },
  // (#9212: the CrossLink-NX Evaluation Board, about 150 x 108 mm a 7 pixels; its pin 1 JP5's 1, the top of its left edge's
  // Raspberry Pi header, its Pmods 56 pitches right of it on its right edge)
  'crosslink-nx-evn': { w: 1041, h: 800, pitch: 17.78, pin1: [18, 300] },   // (149 x 99 mm, its potentiometer's shaft under it, #10762)
  // (#9212: the Certus-NX Versa, its card about 168 x 99 mm a 7 pixels; its pin 1 J8's 1, the left of its top edge's Pmods)
  'certus-nx-versa': { w: 1200, h: 788, pitch: 17.78, pin1: [246, 91] },
  ulx3s: { w: 940, h: 508, pitch: 25.4, pin1: [13, 62.8] },
  icebreaker: { w: 891, h: 452, pitch: 31, pin1: [89, 55] },   // (73 x 37 mm with its snap-off part, by its maker's PCB, #10724)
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
  // mm: a pitch 14 pixels); the DE10-Nano's JP1's 1, the left of its top edge's header's inner row (106.9 x 68.6 mm, its
  // mechanical drawing's, #10731: a pitch 22); the DE2-115's JP5's 1, the top of its 2 x 20 header upright by its HSMC connector
  // (210.8 x 156 mm: a pitch 12)
  'de1-soc': { w: 915, h: 717, pitch: 14, pin1: [768, 224] },
  'de10-nano': { w: 926, h: 594, pitch: 22, pin1: [201, 35] },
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
export const r2 = (v) => Math.round(v * 100) / 100 || 0;   // (no -0: a board whose pin 1 is its corner, #6610)
export const artSize = (id) => { const a = BOARD_ART[id], [x, y] = a.pin1; return { x0: r2(-x / a.pitch), y0: r2(-y / a.pitch), x1: r2((a.w - x) / a.pitch), y1: r2((a.h - y) / a.pitch) }; };
