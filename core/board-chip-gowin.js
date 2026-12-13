// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Gowin boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the Tang Nano 9K, 20K, 4K and 1K
// (their QN88 and QN48: pads on their bodies' edges) and the Tang Primer 20K and 25K Docks (their PG256 and MG121), their
// -vga variants by their drawing's. Each board's chip over its drawing's own and the connection points of the I/O its
// drawing's parts do not place, written as core/board-chip-s3.js's header says (a part the drawing names by its pin, the
// LEDs and the buttons, by that pin's resource). In each board's drawing's coordinates (core/circuit-boards.js BOARD_ART).
// Isomorphic module.

// (a button's right side, a board's buttons on its left edge, from the chip's left)
const LEFT_BTN = { dx: 13, y: 12, exit: 'left' };

export const GOWIN_CHIPS = {
  tangnano9k: {
    chip: { x: 331, y: 119, w: 156, h: 154 },
    points: {
      // (its 27 MHz oscillator's left edge; the USB bridge's UART on its right edge; the LEDs' and the buttons' right sides)
      'clk 0': { x: 540, y: 197 },
      'rx 0': { x: 233, y: 255 }, 'tx 0': { x: 233, y: 269 },
      led_n: { dx: 8, y: 4, exit: 'left' }, btn_n: LEFT_BTN,
    },
  },
  tangnano20k: {
    chip: { x: 129, y: 76, w: 159, h: 158 },
    points: {
      // (its oscillator's left edge; the USB bridge's UART on its left edge; the LEDs' tops under the chip; the buttons'
      // right sides)
      'clk 0': { x: 414, y: 184 },
      'rx 0': { x: 327, y: 150 }, 'tx 0': { x: 327, y: 164 },
      led_n: { dx: 0, y: -1, exit: 'bottom' }, btn: LEFT_BTN,
    },
  },
  tangnano4k: {
    chip: { x: 500, y: 112, w: 110, h: 106 },
    // (its 27 MHz oscillator's bottom; the buttons' right sides, past the DVP connector)
    points: { 'clk 0': { x: 533, y: 78, exit: 'top' }, btn: LEFT_BTN },
  },
  tangnano1k: {
    chip: { x: 380, y: 64, w: 94, h: 94 },
    points: { btn: LEFT_BTN },
  },
  tangprimer20k: {
    chip: { x: 355, y: 290, w: 165, h: 165 },
    points: {
      // (its oscillator's left edge; the USB's UART on its left edge; the keys' right sides on the left edge, the DIP
      // switch's and the LEDs' left sides on the right edge)
      'clk 0': { x: 725, y: 539 },
      'rx 0': { x: 905, y: 160 }, 'tx 0': { x: 905, y: 176 },
      rst_n: LEFT_BTN, btn_n: LEFT_BTN,
      dip_n: { dx: -19, y: 7, exit: 'right' }, led_n: { dx: -8, y: 4, exit: 'right' },
    },
  },
  tangprimer25k: {
    chip: { x: 375, y: 190, w: 120, h: 110 },
    points: {
      // (its 24 MHz oscillator's left edge; the BL616's UART on its left edge; the dock's LEDs' right sides; its keys' left
      // sides, the lower one's round the flash)
      'clk 0': { x: 720, y: 222 },
      'rx 0': { x: 722, y: 280 }, 'tx 0': { x: 722, y: 294 },
      led_dock: { dx: 13, y: 5, exit: 'left' },
      btn_dock: { dx: -13, y: 12, exit: 'right' },
      'btn_dock 1': { x: 917, y: 192, exit: 'right', via: [{ v: 150 }, { v: 880 }] },
    },
  },
};
