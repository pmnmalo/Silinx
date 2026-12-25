// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Spartan-3E boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the Basys2, the Nexys2, the
// Spartan-3E Starter Kit and the Papilio One. Each board's chip over its drawing's own (x, y its top left, w, h; ref its
// silkscreen's name where the drawing writes one) and the connection points of the I/O its drawing's parts do not place:
// { 'res k': { x, y, exit, via } }; a part the Board Emulator places (an LED, a switch, a button, a digit's anode) by its
// resource: { dx, y, exit, via } off its place (web/js/circuit-draw-board-chip.js). exit the chip's side a wire leaves by
// (else the side toward the point), via the lanes it runs along ([{ v, d }]: a coordinate, x and y in turn, the first
// across its exit's way; d each next wire's step, by its index). In each board's drawing's coordinates (core/circuit-boards.js
// BOARD_ART). Isomorphic module.
import { pinsOf, row, segments } from './board-chip-points.js';

export const S3_CHIPS = {
  basys2: {
    chip: { x: 398, y: 220, w: 58, h: 58 }, ref: 'IC3',
    points: {
      // (the display's segment lines CA…CG and DP on its left edge, reached from above its names; its anodes on its digits'
      // tops, from a lane over the display; the buttons from the channel left of the display, under its anodes' names)
      ...segments(589, 381, 8, { exit: 'right', via: (i) => [{ v: 344 - 3 * i }, { v: 588 - 3 * i }] }),
      an: { y: -2, exit: 'right', via: [{ v: 350, d: 4 }] },
      btn: { y: 2, exit: 'bottom', via: [{ v: 560, d: -3.5 }, { v: 458, d: 3 }] },
      led: { dx: -12, y: 5 }, sw: { dx: 17, y: 4 },
      'mclk 0': { x: 448, y: 129, exit: 'top' }, 'uclk 0': { x: 611.5, y: 302 },
      // (the VGA connector J2's pins on its left edge, the PS/2 connector J1's on its right one)
      ...row([...pinsOf('vga_red', 3), ...pinsOf('vga_green', 3), ...pinsOf('vga_blue', 2), 'vga_hsync 0', 'vga_vsync 0'], 726, 160, 0, 13),
      'ps2_clk 0': { x: 54, y: 135 }, 'ps2_data 0': { x: 54, y: 147 },
    },
  },
  nexys2: {
    chip: { x: 354.5, y: 315, w: 116, h: 115 },
    points: {
      // (the display's segment lines down its left edge, each from its lane left of it; its anodes on its digits' tops, out
      // of the chip's right side; the buttons by a lane right of the display, then under it, to each one's top right)
      ...segments(497.5, 595, 8, { exit: 'bottom', via: (i) => [{ v: 494 - 3 * i }] }),
      an: { y: -2, exit: 'right', via: [{ v: 560, d: 3 }] },
      btn: { dx: 13, y: 0, exit: 'right', via: [{ v: 550, d: 2 }, { v: 718, d: -3 }, { v: 668, d: -1.5 }] },
      led: { dx: -12, y: 5 }, sw: { dx: 17, y: 4 },
      // (its 50 MHz oscillator's left edge, the socket IC12's right one)
      'clk 0': { x: 573, y: 372 }, 'clk1 0': { x: 254.5, y: 372 },
      // (the VGA and RS-232 connectors' pins on their right edges, the PS/2 connector's on its right one, over its names)
      ...row([...pinsOf('vga_red', 3), ...pinsOf('vga_green', 3), ...pinsOf('vga_blue', 2), 'vga_hsync 0', 'vga_vsync 0'], 129.5, 145, 0, 10),
      'rs232_rx 0': { x: 129.5, y: 410 }, 'rs232_tx 0': { x: 129.5, y: 420 },
      'ps2_clk 0': { x: 116.5, y: 640 }, 'ps2_data 0': { x: 116.5, y: 647 },
    },
  },
  's3e-starter': {
    chip: { x: 387, y: 294, w: 88, h: 88 },
    points: {
      // (its clocks: the 50 MHz oscillator's left edge, the AUX CLK socket's, the SMA connector's left)
      'clk 0': { x: 580, y: 340 }, 'clk_aux 0': { x: 622, y: 342 }, 'clk_sma 0': { x: 690, y: 423 },
      // (the connectors along the top edge: their pins on their bodies' bottom edges)
      ...row(['vga_red 0', 'vga_green 0', 'vga_blue 0', 'vga_hsync 0', 'vga_vsync 0'], 272, 62, 16, 0, { exit: 'top' }),
      'ps2_clk 0': { x: 425, y: 62, exit: 'top' }, 'ps2_data 0': { x: 445, y: 62, exit: 'top' },
      'rs232_dce_rxd 0': { x: 543, y: 62, exit: 'top' }, 'rs232_dce_txd 0': { x: 563, y: 62, exit: 'top' },
      'rs232_dte_rxd 0': { x: 707, y: 62, exit: 'top' }, 'rs232_dte_txd 0': { x: 727, y: 62, exit: 'top' },
      // (the LCD's pins RS, R/W, E and DB4…DB7 over its pads, on its top edge; the StrataFlash's chip enable on its top)
      ...row(['lcd_rs 0', 'lcd_rw 0', 'lcd_e 0'], 365.5, 556, 9, 0, { exit: 'bottom' }),
      ...row(pinsOf('lcd_d', 4), 428.5, 556, 9, 0, { exit: 'bottom' }),
      'sf_ce0 0': { x: 430, y: 471, exit: 'bottom' },
      // (the knob's A, B and push on its right edge, from a lane between it and BTN_EAST)
      ...row(['rot_a 0', 'rot_b 0', 'rot_center 0'], 210, 633, 0, 12, { exit: 'bottom', via: (i) => [{ v: 226 + 3 * i }] }),
      // (the direction buttons: BTN_NORTH's, BTN_WEST's and BTN_EAST's tops, BTN_SOUTH's left side from a lane left of the knob)
      btn_north: { y: 0, exit: 'bottom' }, btn_west: { y: 0, exit: 'bottom' }, btn_east: { y: 0, exit: 'bottom' },
      btn_south: { dx: -11, y: 11, exit: 'bottom', via: [{ v: 140 }] },
      led: { dx: -6, y: 0 }, sw: { dx: -16, y: 2 },
      // (the FX2 connector J3's contacts, by UG230's table 15-1: FX2_IO<21..34> on 26 to 39, FX2_IO<39> on 44, its clocks on
      // 46, 47 and 48)
      ...Object.fromEntries([...Array.from({ length: 14 }, (_, k) => 26 + k), 44, 46, 47, 48].map((n, k) => [k < 15 ? `fx2_io ${k}` : `fx2_clk ${k - 15}`,
        { x: n % 2 ? 819.5 : 834.5, y: Math.round((144.5 + (n - 1) * 6.8) * 2) / 2 }])),
    },
  },
  'papilio-one': {
    chip: { x: 310, y: 405, w: 180, h: 198 },
    points: {
      // (its 32 MHz oscillator's right edge; the USB serial chip's RX and TX on its left edge, from a lane left of it)
      'clk 0': { x: 271, y: 324 },
      'uart_rx 0': { x: 517, y: 120, exit: 'top', via: [{ v: 500 }] }, 'uart_tx 0': { x: 517, y: 134, exit: 'top', via: [{ v: 504 }] },
    },
  },
};
