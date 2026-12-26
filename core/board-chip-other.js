// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The other FPGA boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the Spartan-3's Starter Board,
// the Spartan-3A's Starter Kit and the Elbert V2, the MachXO2's STEP MXO2 and the MachXO3's Starter Kit, the CrossLink-NX's evaluation board, the GateMate's
// evaluation board. Each board's chip over its drawing's and the connection points of the I/O its drawing's parts do not
// place, written as core/board-chip-s3.js's header says (the MachXO's and the GateMate's onboard LEDs, keys and switches by
// their own points, their drawings' parts the breadboard's). In each board's drawing's coordinates (core/circuit-boards.js
// BOARD_ART). Isomorphic module.
import { pinsOf, row, segments } from './board-chip-points.js';

// (the Elbert V2's headers, #10721: P1's, P2's, P4's and P6's IO k on its pin k + 1, pin 1 at (x, 544), the upper right one,
// 2 under it, 7 and 8 the fourth column to its left; P5's the other way round, pin 1 the lower left one, 2 over it)
const elbert = (res, x) => Object.fromEntries(pinsOf(res, 8).map((k, i) => [k, { x: x - (i >> 1) * 18.74, y: 544 + (i % 2) * 18.74 }]));
const elbertP5 = (res, ios) => Object.fromEntries(pinsOf(res, ios.length).map((k, j) => [k, { x: 109 + (ios[j] >> 1) * 18.74, y: 598.74 - (ios[j] % 2) * 18.74 }]));
// (the GateMate's banks NA and SA on their connectors J19 and J9, a pin by its name, IO_NA_A0 J19's pin 13, IO_SA_A0 J9's 33,
// as its drawing's)
const A_PINS = [13, 15, 17, 21, 23, 25, 29, 31, 33];
const j19 = (d) => { const n = A_PINS[d]; return { x: 417.2 + Math.floor((n - 1) / 2) * 8.89, y: n % 2 ? 188.3 : 179.2 }; };
const j9 = (ab, d) => { const n = A_PINS[8 - d] + (ab === 'B' ? 1 : 0); return { x: 612.5 - Math.floor((n - 1) / 2) * 8.89, y: n % 2 ? 580.3 : 589.4 }; };
// (the Spartan-3A Starter Kit's LCD header, its pin p's pad on the LCD's top edge, from a channel between the JTAG and the
// CPLD chips: its lane down at x, then along y)
const lcd = (p, x, y) => ({ x: 122.5 + 9 * (p - 1), y: 696, exit: 'bottom', via: [{ v: x }, { v: y }] });

export const OTHER_CHIPS = {
  's3-starter': {
    chip: { x: 606, y: 141, w: 147, h: 135 },
    points: {
      // (the display's segment lines down its left edge, from lanes left of it; its anodes on its digits' tops)
      ...segments(494, 350, 12, { exit: 'bottom', via: (i) => [{ v: 488 - 2.5 * i }] }),
      an: { y: -2, exit: 'bottom' },
      led: { dx: -7, y: 9 }, btn: { dx: 13, y: 0 },
      // (the switches under the display, down the channel right of it, then along a lane between it and them)
      sw: { dx: 0, y: 0, exit: 'bottom', via: (k) => [{ v: 833 - 2 * k }, { v: 449 + 1.1 * (7 - k) }] },
      // (its oscillator socket's right edge; the VGA connector's and the RS-232 connector's right edges, the latter from
      // lanes over the board's PROG button; the PS/2 connector's top, right of the channel)
      'clk 0': { x: 466, y: 368, exit: 'bottom' }, 'clk_aux 0': { x: 466, y: 386, exit: 'bottom' },
      ...row(['vga_red 0', 'vga_green 0', 'vga_blue 0', 'vga_hsync 0', 'vga_vsync 0'], 88, 130, 0, 12, { exit: 'left' }),
      ...row(['rs232_rxd 0', 'rs232_txd 0', 'rs232_rxd_a 0', 'rs232_txd_a 0'], 88, 330, 0, 12, { exit: 'left', via: (i) => [{ v: 291 + 3 * i }, { v: 101 + 3 * i }] }),
      'ps2_clk 0': { x: 836, y: 433, exit: 'right', via: [{ v: 274 }] }, 'ps2_data 0': { x: 840, y: 433, exit: 'right', via: [{ v: 270 }] },
    },
  },
  's3a-starter': {
    chip: { x: 425, y: 400, w: 100, h: 100 },
    points: {
      led: { dx: -6, y: 5 }, sw: { dx: 15, y: 4 },
      // (the buttons round the knob: NORTH's top, WEST's and EAST's tops from lanes over the knob, SOUTH's right side by
      // EAST's; the knob's A, push and B on its top, from lanes under NORTH)
      btn_north: { y: 0, exit: 'right', via: [{ v: 690 }] },
      btn_west: { y: 0, exit: 'right', via: [{ v: 752 }] },
      btn_east: { y: 0, exit: 'right', via: [{ v: 732 }] },
      btn_south: { dx: 11, y: 11, exit: 'right', via: [{ v: 728 }, { v: 745 }] },
      'rot_a 0': { x: 656, y: 763, exit: 'right', via: [{ v: 744 }] },
      'rot_center 0': { x: 664, y: 763, exit: 'right', via: [{ v: 740 }] },
      'rot_b 0': { x: 672, y: 763, exit: 'right', via: [{ v: 736 }] },
      // (its 50 MHz oscillator's bottom, the AUX CLK socket's top, the SMA's)
      'clk 0': { x: 497, y: 326, exit: 'top' }, 'clk_aux 0': { x: 464, y: 582, exit: 'bottom' }, 'clk_sma 0': { x: 507, y: 711, exit: 'bottom' },
      // (the LCD's RS, R/W, E and DB0–DB7 on its header's pads)
      'lcd_rs 0': lcd(4, 171, 668), 'lcd_rw 0': lcd(5, 173.4, 671), 'lcd_e 0': lcd(6, 175.8, 674),
      ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`lcd_db ${k}`, lcd(7 + k, 178.2 + 2.4 * k, 682 - 2 * k)])),
      // (the connectors on the top edge: the VGA's, the PS/2's, the RS-232 DCE's and DTE's, the audio jack's bottoms)
      ...row([...pinsOf('vga_red', 4), ...pinsOf('vga_green', 4), ...pinsOf('vga_blue', 4), 'vga_hsync 0', 'vga_vsync 0'], 162, 62, 7.4, 0, { exit: 'top' }),
      ...row(['ps2_clk 0', 'ps2_data 0', 'ps2_clk2 0', 'ps2_data2 0'], 316, 58, 10, 0, { exit: 'top' }),
      'rs232_dce_rxd 0': { x: 440, y: 62, exit: 'top' }, 'rs232_dce_txd 0': { x: 460, y: 62, exit: 'top' },
      'rs232_dte_rxd 0': { x: 603, y: 62, exit: 'top' }, 'rs232_dte_txd 0': { x: 623, y: 62, exit: 'top' },
      'aud 0': { x: 724, y: 68, exit: 'top' }, 'aud 1': { x: 740, y: 68, exit: 'top' },
      // (the FX2 connector's pads, in order after its first four, its clocks after its I/O)
      ...Object.fromEntries([...pinsOf('fx2_io', 40), ...pinsOf('fx2_clk', 3)].map((k, j) => [k, { x: j % 2 ? 796.5 : 781.5, y: 294.7 + j * 6.8, exit: 'right' }])),
    },
  },
  'elbert-v2': {
    chip: { x: 411, y: 200, w: 177, h: 177 },
    points: {
      // (the display's segment lines down its right edge; its enables on its digits' tops, from lanes over it)
      ...segments(356, 380, 11, { exit: 'left' }),
      an: { y: -2, exit: 'left', via: [{ v: 352, d: -3 }] },
      led: { dx: -8, y: 6 },
      // (the DIP switch's left side, from lanes under the buttons and down between the LEDs and it, the deepest leftmost)
      dip: { dx: -14, y: 7, exit: 'right', via: [{ v: 376, d: 2 }, { v: 812, d: -2 }] },
      // (the buttons: SW1's, SW6's, SW3's and SW5's left sides, SW2's and SW4's tops)
      'btn 0': { x: 722, y: 183, exit: 'right' }, 'btn 5': { x: 722, y: 293, exit: 'right' },
      'btn 2': { x: 774, y: 239, exit: 'right' }, 'btn 4': { x: 774, y: 344, exit: 'right' },
      'btn 1': { x: 834, y: 170, exit: 'right', via: [{ v: 154 }] }, 'btn 3': { x: 834, y: 280, exit: 'right', via: [{ v: 267 }] },
      // (its 12 MHz oscillator's right edge; the VGA connector's and the stereo jack's bottoms; the headers' pads)
      'clk 0': { x: 168, y: 321, exit: 'left' },
      ...row([...pinsOf('vga_red', 3), ...pinsOf('vga_green', 3), ...pinsOf('vga_blue', 2), 'vga_hsync 0', 'vga_vsync 0'], 400, 119, 11, 0, { exit: 'top' }),
      'audio 0': { x: 633, y: 81, exit: 'top' }, 'audio 1': { x: 655, y: 81, exit: 'top' },
      ...elbert('io_p4', 343), ...elbert('io_p2', 496), ...elbert('io_p6', 648), ...elbert('io_p1', 801), ...elbertP5('io_p5', [0, 2, 3, 4, 5, 6]), ...elbertP5('io_p5_in', [1, 7]),   // (its input-only pads apart, #8216)
    },
  },
  'step-mxo2': {
    chip: { x: 460, y: 120, w: 120, h: 120, rot: 45 },   // (turned 45 degrees, as its drawing has it, #8553)
    points: {
      // (its clock by the chip; the RGB LEDs' right edges; K1's and K2's left sides; LD1's and LD2's tops, from lanes over
      // the keys)
      'clk 0': { x: 440, y: 180, exit: 'left' },
      ...row(pinsOf('rgb1_n', 3), 332, 104, 0, 8, { exit: 'left' }), ...row(pinsOf('rgb2_n', 3), 332, 240, 0, 8, { exit: 'left' }),
      'btn_n 0': { x: 754, y: 112, exit: 'right' }, 'btn_n 1': { x: 754, y: 248, exit: 'right' },
      'led_n 0': { x: 884, y: 123, exit: 'right', via: [{ v: 78 }] }, 'led_n 1': { x: 884, y: 223, exit: 'right', via: [{ v: 214 }] },
    },
  },
  'machxo3-sk': {
    chip: { x: 377, y: 311, w: 143, h: 146 },
    points: {
      // (its 12 MHz oscillator X1's right edge; the LEDs', the DIP switch's and SW1's left sides)
      'clk 0': { x: 128, y: 371, exit: 'left' },
      ...row(pinsOf('led_n', 8), 719, 82, 0, 15.1, { exit: 'right' }),
      ...row(pinsOf('sw_n', 4), 712, 571, 0, -26.4, { exit: 'right' }),
      'btn_n 0': { x: 692, y: 640, exit: 'right' },
    },
  },
  // (#9212: the CrossLink-NX Evaluation Board's 12 MHz oscillator X1's left edge; its LEDs' tops, D3 (led_n 0) the right;
  // SW1's positions' bottoms; PB0's, PB1's and GSRN's bottoms; its breadboard's parts on JP5's and the Pmods' pins)
  'crosslink-nx-evn': {
    chip: { x: 533, y: 184, w: 126, h: 126 },
    points: {
      'clk 0': { x: 928, y: 143, exit: 'left' },
      ...row(pinsOf('led_n', 14), 696, 431, -24.7, 0, { exit: 'top' }),
      ...row(pinsOf('sw_n', 8), 72, 399, 17.45, 0, { exit: 'bottom' }),
      'btn_n 0': { x: 566, y: 472, exit: 'bottom' }, 'btn_n 1': { x: 656, y: 472, exit: 'bottom' }, 'btn_n 2': { x: 479, y: 472, exit: 'bottom' },
    },
  },
  // (#9212: the Certus-NX Versa's 25 MHz oscillator X2's left edge; its LEDs' bottoms, D18 (led_n 0) the left; its digit's
  // segments along its bottom; SW10's positions' right sides, the ON's; the buttons' bottoms; its UART at the FT2232H's right)
  'certus-nx-versa': {
    chip: { x: 412, y: 529, w: 100, h: 100 },
    points: {
      'clk 0': { x: 293, y: 496, exit: 'right' },
      ...row(pinsOf('led_n', 8), 703, 119, 12.65, 0, { exit: 'bottom' }),
      ...row(pinsOf('hex0', 8), 132, 106, 5.5, 0, { exit: 'bottom' }),
      ...row(pinsOf('sw', 4), 773, 24, 0, 18, { exit: 'right' }),
      'btn 0': { x: 962, y: 75, exit: 'bottom' }, 'btn 1': { x: 1026, y: 75, exit: 'bottom' }, 'btn 2': { x: 899, y: 75, exit: 'bottom' }, 'btn 3': { x: 836, y: 75, exit: 'bottom' },
      'rx 0': { x: 197, y: 578, exit: 'right' }, 'tx 0': { x: 197, y: 602, exit: 'right' },
    },
  },
  'gatemate-evb': {
    chip: { x: 578, y: 333, w: 105, h: 105 },
    points: {
      // (its 10 MHz oscillator X1's top; the LEDs' left sides, SW3's; the breadboard's LEDs on their bank NA's pins of J19,
      // its switches, buttons and UART on their bank SA's of J9)
      'clk 0': { x: 984, y: 654, exit: 'bottom' },
      ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`led_n ${k}`, { x: 998, y: 306 - 11.7 * k, exit: 'right' }])),
      'btn_n 0': { x: 1015, y: 363, exit: 'right' },
      ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`led ${k}`, { ...j19(k), exit: 'top' }])),
      ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`sw ${k}`, { ...j9('A', k), exit: 'bottom' }])),
      ...Object.fromEntries(Array.from({ length: 4 }, (_, k) => [`btn ${k}`, { ...j9('B', k), exit: 'bottom' }])),
      'rx 0': { ...j9('B', 4), exit: 'bottom' }, 'tx 0': { ...j9('B', 5), exit: 'bottom' },
    },
  },
};
