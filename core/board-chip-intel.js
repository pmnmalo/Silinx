// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Terasic boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the MAX 10's DE10-Lite, the
// Cyclone V's DE0-CV, DE1-SoC and DE10-Nano, the Cyclone IV's DE0-Nano and DE2-115. Each board's chip over its drawing's and
// the connection points of the I/O its drawing's parts do not place, written as core/board-chip-s3.js's header says: each
// HEX display's segments, wired one by one (no multiplexing), on its digit's top edge; their VGA connectors' pins, the
// DE2-115's LCD, RS-232, PS/2 and green LEDs. In each board's drawing's coordinates (core/circuit-boards.js BOARD_ART).
// Isomorphic module.
import { channel, pinsOf, row } from './board-chip-points.js';

// (HEXn's `n` segments on its digit's top edge, its middle x, w wide; with `lane`, from the chip's left side along a lane of
// their own over the displays, from y `lane` on, the farthest digit's (HEX`last`'s) first)
const hex = (h, n, x, y, w, lane, last) => row(pinsOf(`hex${h}`, n), x - w * 0.4, y, (w * 0.8) / (n - 1), 0,
  lane ? { exit: 'left', via: (i) => [{ v: lane + 0.3 * ((last - h) * n + i) }] } : {});
// (the DE2-115's LCD header, its pin p's pad on the module's top edge, from lanes over it, the farthest the first)
const lcd = (p) => ({ x: 84 + 14 * (p - 1), y: 352, exit: 'left', via: [{ v: 318 + 1.5 * (p - 2) }] });

export const INTEL_CHIPS = {
  'de10-lite': {
    chip: { x: 358, y: 238, w: 207, h: 207 },
    points: {
      ...[0, 1, 2, 3, 4, 5].reduce((o, h) => ({ ...o, ...hex(h, 8, 401 - 72 * h, 574, 56) }), {}),
      led: { dx: -10, y: 4 }, sw: { dx: 17, y: 4 },
      btn: { dx: -15, y: 15, exit: 'right' },
      // (its clocks by the chip, the VGA connector's pins on its left edge)
      'clk 0': { x: 660, y: 242, exit: 'right' }, 'max10_clk2_50 0': { x: 660, y: 250, exit: 'right' }, 'adc_clk_10 0': { x: 660, y: 258, exit: 'right' },
      ...row([...pinsOf('vga_red', 4), ...pinsOf('vga_green', 4), ...pinsOf('vga_blue', 4), 'vga_hsync 0', 'vga_vsync 0'], 752, 110, 0, 9, { exit: 'right' }),
    },
  },
  'de0-cv': {
    chip: { x: 410, y: 228, w: 174, h: 174 },
    points: {
      ...[0, 1, 2, 3, 4, 5].reduce((o, h) => ({ ...o, ...hex(h, 7, 391 - 60 * h, 476, 52, 455, 5) }), {}),
      // (the LEDs and the switches under the displays, down the channel between them and the SDRAM, then along lanes under
      // the displays and under the LEDs)
      led: { dx: -10, y: 4, via: channel(465, 1.5, 589, 1.4, 10, (k) => 401 - 38.7 * k) },
      sw: { dx: 16, y: 4, via: channel(449, 1.5, 618, 1.2, 10, (k) => 427 - 38.7 * k) },
      // (KEY3..KEY0's tops from lanes over them, the farthest of each side the first; KEY4, FPGA_RESET, over them)
      'btn 3': { x: 500, y: 653, exit: 'right', via: [{ v: 625 }] }, 'btn 2': { x: 558, y: 653, exit: 'right', via: [{ v: 629 }] },
      'btn 0': { x: 674, y: 653, exit: 'right', via: [{ v: 633 }] }, 'btn 1': { x: 616, y: 653, exit: 'right', via: [{ v: 637 }] },
      'reset_n 0': { x: 767, y: 662, exit: 'right', via: [{ v: 621 }] },
      // (its 50 MHz oscillator's right edge, its four clocks; the VGA connector's bottom)
      ...row(['clk 0', 'clock2_50 0', 'clock3_50 0', 'clock4_50 0'], 367, 164, 0, 5, { exit: 'left' }),
      ...row([...pinsOf('vga_red', 4), ...pinsOf('vga_green', 4), ...pinsOf('vga_blue', 4), 'vga_hsync 0', 'vga_vsync 0'], 382, 118, 11, 0, { exit: 'top' }),
    },
  },
  'de0-nano': {
    chip: { x: 559, y: 186, w: 210, h: 210 },
    points: {
      // (the LEDs over the EPCS16, from the chip's top down a channel left of it, then along lanes over the EPCS16)
      led: { dx: -10, y: 4, exit: 'top', via: channel(548, 1.5, 138, 2, 8, (k) => 561.3 - 40.9 * k) },
      btn: { y: 0, exit: 'top' }, sw: { dx: 0, y: 0, exit: 'left' },
      // (its 50 MHz oscillator Y1's top)
      'clk 0': { x: 646, y: 408, exit: 'bottom' },
    },
  },
  'de1-soc': {
    chip: { x: 372, y: 234, w: 175, h: 173 },
    points: {
      ...[[0, 316], [1, 271], [2, 224], [3, 179], [4, 129], [5, 84]].reduce((o, [h, x]) => ({ ...o, ...hex(h, 7, x, 535, 36, 440, 5) }), {}),
      // (the LEDs' bottoms and the switches' tops, down the channel between the SDRAM and the keys, then along lanes between
      // the LEDs and the switches)
      led: { dx: -7, y: 10, via: channel(560, 1.5, 614, 1, 10, (k) => 416.2 - 38.8 * k) },
      sw: { dx: 15, y: 4, via: channel(544, 1.5, 626, 1, 10, (k) => 438.2 - 38.8 * k) },
      btn: { y: 0 },
      // (its clocks by the chip; the VGA connector's bottom)
      ...row(['clk 0', 'clock2_50 0', 'clock3_50 0', 'clock4_50 0'], 352, 260, 0, 8, { exit: 'left' }),
      ...row([...pinsOf('vga_red', 8), ...pinsOf('vga_green', 8), ...pinsOf('vga_blue', 8), 'vga_hsync 0', 'vga_vsync 0', 'vga_blank_n 0', 'vga_sync_n 0', 'vga_clk 0'], 345, 85, 3.9, 0, { exit: 'top' }),
    },
  },
  'de10-nano': {
    chip: { x: 363, y: 126, w: 198, h: 191 },
    points: {
      led: { dx: -6, y: 4 }, sw: { dx: 0, y: 0 }, btn: { y: 0 },
      // (its clocks by the chip)
      ...row(['clk 0', 'fpga_clk2_50 0', 'fpga_clk3_50 0'], 343, 200, 0, 10, { exit: 'left' }),
    },
  },
  'de2-115': {
    chip: { x: 615, y: 283, w: 139, h: 144 },
    points: {
      ...[[0, 409.5], [1, 372], [2, 335], [3, 297.5], [4, 200], [5, 163], [6, 88], [7, 51]].reduce((o, [h, x]) => ({ ...o, ...hex(h, 7, x, 552, 30, 524, 7) }), {}),
      // (the red LEDs and the switches down the channel between the SDRAMs and the SRAM, then along lanes under the
      // displays and under the LEDs; the green ones down the channel between the SRAM and the flash, LEDG8 from a lane over
      // the displays)
      led: { dx: -6, y: 6, via: channel(577, 0.6, 614, 1, 18, (k) => 620.4 - 33.7 * k) },
      sw: { dx: 14, y: 4, via: channel(566, 0.6, 652, 0.9, 18, (k) => 640.4 - 33.7 * k) },
      ledg: { dx: -6, y: 6, via: channel(705, 1.5, 592, 1.5, 8, (k) => 891 - 34 * k) },
      'ledg 8': { x: 247, y: 580, exit: 'left', via: [{ v: 521 }] },
      btn: { y: 0 },
      // (its clocks by the chip, the SMA connectors' by them)
      ...row(['clk 0', 'clock2_50 0', 'clock3_50 0'], 776, 300, 0, 8, { exit: 'right' }),
      'sma_clkin 0': { x: 776, y: 340, exit: 'right' }, 'sma_clkout 0': { x: 776, y: 348, exit: 'right' },
      // (the VGA connector's, the RS-232 connector's bottoms; the PS/2 connector's left edge; the LCD's header)
      ...row([...pinsOf('vga_red', 8), ...pinsOf('vga_green', 8), ...pinsOf('vga_blue', 8), 'vga_hsync 0', 'vga_vsync 0', 'vga_blank_n 0', 'vga_sync_n 0', 'vga_clk 0'], 497, 90, 3.2, 0, { exit: 'top' }),
      ...row(['uart_rx 0', 'uart_tx 0', 'uart_cts 0', 'uart_rts 0'], 860, 75, 15, 0, { exit: 'top' }),
      ...row(['ps2_clk 0', 'ps2_data 0', 'ps2_clk2 0', 'ps2_data2 0'], 950, 96, 0, 8, { exit: 'right' }),
      'lcd_on 0': lcd(2), 'lcd_rs 0': lcd(4), 'lcd_rw 0': lcd(5), 'lcd_e 0': lcd(6), 'lcd_blon 0': lcd(15),
      ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`lcd_d ${k}`, lcd(7 + k)])),
    },
  },
};
