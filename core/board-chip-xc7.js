// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The 7-series boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the Artix-7's Basys 3, Nexys A7,
// Arty A7 and Cmod A7, the Spartan-7's Arty S7, Boolean and Urbana, the Zynq-7000's Zybo Z7 and Arty Z7. Each board's chip
// over its drawing's own and the connection points of the I/O its drawing's parts do not place, written as
// core/board-chip-s3.js's header says (a display's second digits, the Boolean's and the Urbana's DISP2, by their own points;
// the Arduino shield's headers by their pads). In each board's drawing's coordinates (core/circuit-boards.js BOARD_ART).
// Isomorphic module.
import { channel, pinsOf, row, segments } from './board-chip-points.js';

const VGA8 = [...pinsOf('vga_red', 3), ...pinsOf('vga_green', 3), ...pinsOf('vga_blue', 2), 'vga_hsync 0', 'vga_vsync 0'];
// (a header's pads, `n` a row, from the first pad's centre (x, y), `p` apart: the k-th of `keys` in turn)
const pads = (keys, x, y, n, p) => Object.fromEntries(keys.map((k, i) => [k, { x: x + (i % n) * p, y: y + Math.floor(i / n) * p }]));
// (an RGB LED's red, green and blue on its package's top edge, its middle x, from the chip's bottom)
const rgb = (res, x, y) => row(pinsOf(res, 3), x - 8, y, 8, 0, { exit: 'bottom' });
// (the five buttons in a cross, BTNC's middle (x, y), 64 apart, 34 wide; `k` their indexes, BTNC's, BTNU's, BTNL's, BTND's,
// BTNR's: BTNL's left side, the others from lanes over BTNU, BTNU's top, BTNR's, BTNC's right side and BTND's from the gap
// between BTNU and BTNR, each lane clear of the others)
const cross = (x, y, [c, u, l, d, r]) => ({
  [`btn ${l}`]: { x: x - 81, y, exit: 'right' },
  [`btn ${u}`]: { x, y: y - 81, exit: 'right', via: [{ v: y - 86 }] },
  [`btn ${c}`]: { x: x + 17, y, exit: 'right', via: [{ v: y - 89 }, { v: x + 32 }] },
  [`btn ${d}`]: { x: x + 17, y: y + 64, exit: 'right', via: [{ v: y - 92 }, { v: x + 36 }] },
  [`btn ${r}`]: { x: x + 64, y: y - 17, exit: 'right', via: [{ v: y - 95 }] },
});
export const XC7_CHIPS = {
  basys3: {
    chip: { x: 400, y: 140, w: 110, h: 110 },
    points: {
      // (the display's segment lines down its right edge; its anodes on its digits' tops, from lanes over it)
      ...segments(370, 302, 9, { exit: 'left' }),
      an: { y: -2, exit: 'left', via: [{ v: 280, d: -3 }] },
      led: { dx: -12, y: 5, via: channel(632, 1.2, 390, 2, 16, (k) => 830 - 52.3 * k) },
      sw: { dx: 22, y: 4, via: channel(612, 0.6, 470, 0.7, 16, (k) => 864 - 52.3 * k) },
      ...cross(650, 300, [0, 1, 2, 3, 4]),
      // (its 100 MHz oscillator's left edge; the VGA connector's, the PROG UART's and the USB HOST's bottom edges)
      'clk 0': { x: 532, y: 108 },
      ...row(VGA8, 362, 66, 24, 0, { exit: 'top' }),
      'uart_rx 0': { x: 227, y: 26, exit: 'top' }, 'uart_tx 0': { x: 239, y: 26, exit: 'top' },
      'ps2_clk 0': { x: 665, y: 60, exit: 'top' }, 'ps2_data 0': { x: 685, y: 60, exit: 'top' },
    },
  },
  'nexys-a7': {
    chip: { x: 398, y: 330, w: 114, h: 114 },
    points: {
      // (the display's segment lines down its left edge, from lanes over it and left of it; its anodes on its digits' tops)
      ...segments(153, 566, 8, { exit: 'left', via: (i) => [{ v: 519 + 3 * i }, { v: 140 - 3 * i }] }),
      an: { y: -2, exit: 'left', via: [{ v: 556, d: -1.2 }] },
      led: { dx: -12, y: 5, via: channel(671, 1, 643, 1, 16, (k) => 814 - 49.2 * k) },
      sw: { dx: 17, y: 4, via: channel(654, 0.45, 680, 1, 16, (k) => 843 - 49.2 * k) },
      ...cross(692, 500, [0, 1, 2, 3, 4]),
      cpu_resetn: { dx: -12, y: 12, exit: 'right' },
      // (its 100 MHz oscillator's right edge; the VGA connector's and the USB HOST's bottom edges, the PROG UART's right one)
      'clk 0': { x: 330, y: 208 },
      ...row(VGA8, 548, 76, 20, 0, { exit: 'top' }),
      'uart_rx 0': { x: 34, y: 186 }, 'uart_tx 0': { x: 34, y: 196 },
      'ps2_clk 0': { x: 270, y: 64, exit: 'top' }, 'ps2_data 0': { x: 290, y: 64, exit: 'top' },
    },
  },
  'arty-a7': {
    chip: { x: 487, y: 321, w: 110, h: 110, rot: 45 },   // (turned 45 degrees, as its drawing has it, #8553)
    points: {
      led: { dx: -12, y: 5 }, sw: { dx: 19, y: 4 }, btn: { y: 0 },
      ck_rst: { dx: -12, y: 12, exit: 'right', via: [{ v: 47 }] },
      // (its clock left of the chip; the FTDI's UART on its right edge; the RGB LEDs LD3..LD0)
      'clk 0': { x: 458, y: 376 },
      'uart_rx 0': { x: 144, y: 190 }, 'uart_tx 0': { x: 144, y: 204 },
      ...rgb('led3_rgb', 76, 663), ...rgb('led2_rgb', 132.5, 663), ...rgb('led1_rgb', 189, 663), ...rgb('led0_rgb', 245.5, 663),
      // (the shield's headers: IO0..IO7 on J2, IO8..IO13 and SDA, SCL on J3, the inner digital ones on J4, the analog ones,
      // the SPI header J6)
      ...pads(pinsOf('ck_io', 8), 506.5, 191.5, 8, 21),
      ...pads(Array.from({ length: 6 }, (_, k) => `ck_io ${8 + k}`), 464.5, 170.5, 6, 21),
      'ck_i2c 0': { x: 632.5, y: 170.5 }, 'ck_i2c 1': { x: 653.5, y: 170.5 },
      ...pads(pinsOf('ck_io_inner', 16), 699.5, 170.5, 8, 21),
      ...pads(pinsOf('ck_a', 12), 738.5, 549.5, 6, 21),
      ...pads(pinsOf('ck_spi', 4), 832.5, 359.5, 2, 21),
    },
  },
  'cmod-a7': {
    chip: { x: 376, y: 49, w: 143, h: 143 },
    points: {
      // (its oscillator's right edge; the FTDI's UART on its right edge; the RGB LED's left side; the Pmod JA's pads)
      'clk 0': { x: 322, y: 168 },
      'uart_rx 0': { x: 253, y: 110 }, 'uart_tx 0': { x: 253, y: 124 },
      ...row(pinsOf('led0_rgb', 3), 681, 131, 0, 8),
      ...pads(pinsOf('ja', 4), 988.8, 34.2, 1, 36), ...pads(['ja 4', 'ja 5', 'ja 6', 'ja 7'], 952.8, 34.2, 1, 36),
      // (the buttons' tops, from lanes over the board's parts; the LEDs' left sides)
      btn: { y: 0, exit: 'right', via: [{ v: 30, d: -3 }] },
      led: { dx: -6, y: 7, exit: 'right' },
    },
  },
  'arty-s7': {
    chip: { x: 453, y: 309, w: 102, h: 102 },
    points: {
      led: { dx: -10, y: 5 }, sw: { dx: 19, y: 4 }, btn: { y: 0 },
      // (its oscillator left of the chip; the FTDI's UART on its right edge; the RGB LEDs LD1 and LD0)
      'clk 0': { x: 420, y: 330 },
      'uart_rx 0': { x: 145, y: 172 }, 'uart_tx 0': { x: 145, y: 186 },
      ...rgb('led1_rgb', 181, 639), ...rgb('led0_rgb', 237, 639),
    },
  },
  'zybo-z7': {
    chip: { x: 380, y: 261, w: 92, h: 92 },
    points: {
      led: { dx: -12, y: 5 }, sw: { dx: 19, y: 4 }, btn: { y: 0 },
      // (its 125 MHz clock left of the chip; the RGB LED LD6)
      'clk 0': { x: 350, y: 300 },
      ...rgb('led6_rgb', 574, 389),
    },
  },
  'arty-z7': {
    chip: { x: 394, y: 252, w: 116, h: 116 },
    points: {
      led: { dx: -12, y: 5 }, sw: { dx: 19, y: 4 },
      // (the buttons' right sides, clear of the LEDs over them)
      btn: { dx: 17, y: 17, exit: 'bottom' },
      // (its 125 MHz clock left of the chip; the RGB LEDs LD5 and LD4; the shield's IO0..IO13 on its header's top row)
      'clk 0': { x: 370, y: 280 },
      ...rgb('led5_rgb', 419, 489), ...rgb('led4_rgb', 469, 489),
      ...pads(pinsOf('ck_io', 14), 453, 173, 26, 18),
    },
  },
  'pynq-z1': {
    chip: { x: 385, y: 246, w: 113, h: 115 },
    points: {
      led: { dx: -12, y: 5 }, sw: { dx: 19, y: 4 },
      // (the buttons' right sides, clear of the LEDs over them)
      btn: { dx: 15, y: 15, exit: 'bottom' },
      // (its 125 MHz clock left of the chip; the RGB LEDs LD5 and LD4; the shield's IO0..IO13: IO0..IO7 on the right
      // header's top row from its right end, IO8..IO13 on the left one's)
      'clk 0': { x: 361, y: 280 },
      ...rgb('led5_rgb', 412, 470), ...rgb('led4_rgb', 475, 470),
      ...pads(pinsOf('ck_io', 8), 822, 151, 8, -18), ...pads(Array.from({ length: 6 }, (_, i) => `ck_io ${i + 8}`), 667, 151, 6, -18),
    },
  },
  'pynq-z2': {
    chip: { x: 322, y: 225, w: 138, h: 138 },
    points: {
      led: { dx: -12, y: 5 }, sw: { dx: 21, y: 4 }, btn: { dx: 15, y: 15, exit: 'bottom' },
      'clk 0': { x: 298, y: 260 },
      ...rgb('led5_rgb', 247, 484), ...rgb('led4_rgb', 288, 484),
      ...pads(pinsOf('ck_io', 8), 818, 147, 8, -18), ...pads(Array.from({ length: 6 }, (_, i) => `ck_io ${i + 8}`), 662, 147, 6, -18),
      // (the Raspberry Pi header, its pin 1 at its right end: the odd pins the top row)
      ...Object.fromEntries([24, 21, 19, 23, 32, 33, 8, 10, 36, 11, 12, 35, 38, 40, 15, 16, 18, 22, 37, 13].map((p, i) => [`rpi_gpio ${i}`, { x: 893 - 18 * (Math.ceil(p / 2) - 1), y: p % 2 ? 22 : 40 }])),
    },
  },
  'cora-z7': {
    chip: { x: 378, y: 152, w: 122, h: 122 },
    points: {
      btn: { dx: 15, y: 15, exit: 'bottom' },
      'clk 0': { x: 354, y: 186 },
      ...rgb('led1_rgb', 219, 331), ...rgb('led0_rgb', 306, 331),
      // (the shield's IO0..IO13: the headers' outer row, from its right end)
      ...pads(pinsOf('ck_io', 8), 626, 45, 8, -18), ...pads(Array.from({ length: 6 }, (_, i) => `ck_io ${i + 8}`), 470, 45, 6, -18),
    },
  },
  boolean: {
    chip: { x: 452, y: 248, w: 104, h: 104 },
    points: {
      // (DISP1's segment lines down its right edge, from lanes between the displays; DISP2's down its right edge, from
      // lanes right of it; the anodes on their digits' tops)
      ...segments(356, 448, 8, { exit: 'bottom', via: (i) => [{ v: 362 + 3 * i }] }),
      ...row([...pinsOf('seg_d1', 7), 'dp_d1 0'], 596, 448, 0, 8, { exit: 'bottom', via: (i) => [{ v: 614 - 2 * i }] }),
      an: { y: -2, exit: 'bottom' },
      ...Object.fromEntries([569, 517, 465, 412].map((x, k) => [`an_d1 ${k}`, { x, y: 449, exit: 'bottom' }])),
      // (the LEDs and the switches down the channel between DISP2 and the buttons, then along lanes under the displays
      // and under the LEDs)
      led: { dx: -7, y: 6, via: channel(690, 1.5, 521, 1.1, 16, (k) => 839 - 45.6 * k) },
      sw: { dx: 17, y: 4, via: channel(660, 1.5, 580, 1, 16, (k) => 863 - 45.6 * k) },
      // (BTN0's and BTN2's left sides, BTN1's top, BTN3's right side, from lanes by the chip's side, over the channel)
      'btn 0': { x: 721, y: 432, exit: 'right', via: [{ v: 340 }, { v: 712 }] },
      'btn 2': { x: 721, y: 494, exit: 'right', via: [{ v: 344 }, { v: 708 }] },
      'btn 1': { x: 804, y: 417, exit: 'right', via: [{ v: 336 }] },
      'btn 3': { x: 821, y: 494, exit: 'right', via: [{ v: 332 }, { v: 835 }] },
      // (its clock left of the chip; the PROG UART's bottom edge; the RGB LEDs' tops)
      'clk 0': { x: 430, y: 300 },
      'uart_rx 0': { x: 553, y: 26, exit: 'top' }, 'uart_tx 0': { x: 567, y: 26, exit: 'top' },
      ...row(pinsOf('rgb0', 3), 858, 414, 8, 0), ...row(pinsOf('rgb1', 3), 858, 480, 8, 0),
    },
  },
  urbana: {
    chip: { x: 480, y: 446, w: 112, h: 112 },
    points: {
      // (DISP1's segment lines down its left edge, from lanes over it and left of it; DISP2's down its right edge; the
      // anodes on their digits' tops, from lanes over the displays)
      ...segments(294, 755, 10, { exit: 'left', via: (i) => [{ v: 704 + 3 * i }, { v: 290 - 3 * i }] }),
      ...row([...pinsOf('seg_d1', 7), 'dp_d1 0'], 816, 755, 0, 10, { exit: 'right', via: (i) => [{ v: 725 - 3 * i }, { v: 818 + 1.5 * i }] }),
      an: { y: -2, exit: 'left', via: [{ v: 735, d: 1.5 }] },
      ...Object.fromEntries([589, 652, 716, 780].map((x, k) => [`an_d1 ${k}`, { x, y: 757, exit: 'right', via: [{ v: 735 + 1.5 * k }] }])),
      // (the LEDs and the switches down the channel right of DISP2, then along lanes under the buttons and under the LEDs)
      led: { dx: -7, y: 6, via: channel(870, 1, 913, 1, 16, (k) => 939 - 54.6 * k) },
      sw: { dx: 23, y: 4, via: channel(853, 0.6, 975, 0.8, 16, (k) => 969 - 54.6 * k) },
      // (the buttons under the displays, round them: BTN3's outer side, the others' tops; BTN1's and BTN0's from lanes left of the channel)
      'btn 3': { x: 244, y: 889, exit: 'left', via: [{ v: 690 }, { v: 230 }] },
      'btn 2': { x: 390, y: 871, exit: 'left', via: [{ v: 694 }, { v: 250 }, { v: 860 }] },
      'btn 1': { x: 684, y: 869, exit: 'right', via: [{ v: 694 }, { v: 837 }, { v: 855 }] },
      'btn 0': { x: 811, y: 869, exit: 'right', via: [{ v: 690 }, { v: 840 }, { v: 858 }] },
      // (its clock left of the chip; the PROG UART's bottom edge; the RGB LEDs' tops)
      'clk 0': { x: 455, y: 470 },
      'uart_rx 0': { x: 672, y: 26, exit: 'top' }, 'uart_tx 0': { x: 686, y: 26, exit: 'top' },
      ...row(pinsOf('rgb1', 3), 479, 879, 8, 0, { exit: 'left' }), ...row(pinsOf('rgb0', 3), 577, 879, 8, 0, { exit: 'right' }),
    },
  },
};
