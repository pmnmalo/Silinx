// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ECP5 boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the ULX3S, the OrangeCrab and the
// Colorlight i5 (their -vga variants by their drawing's). Each board's chip over its drawing's own and the connection points
// of the I/O its drawing's parts do not place, written as core/board-chip-s3.js's header says. In each board's drawing's
// coordinates (core/circuit-boards.js BOARD_ART). Isomorphic module.

export const ECP5_CHIPS = {
  ulx3s: {
    chip: { x: 354, y: 174, w: 178, h: 178 },
    points: {
      // (its 25 MHz oscillator Y1's right edge; the FTDI's UART at the micro USB US1's bottom edge)
      'clk 0': { x: 152, y: 108 },
      'rx 0': { x: 170, y: 42, exit: 'top' }, 'tx 0': { x: 190, y: 42, exit: 'top' },
      // (the LEDs' bottoms, from lanes under them; the DIP switch's bottoms)
      led: { dx: 0, y: 19, exit: 'left', via: [{ v: 200, d: 3 }] }, sw: { dx: 0, y: 37, exit: 'top' },
      // (B1's and B2's tops, from lanes over them; UP's top, DOWN's left side and RIGHT's top by lanes right of the chip,
      // LEFT's left side; PWR's right side, round the SDRAM)
      btn: { y: 0, exit: 'left', via: [{ v: 250, d: 4 }] },
      'btn 2': { x: 663, y: 366, exit: 'right', via: [{ v: 352 }] },
      'btn 3': { x: 649, y: 471, exit: 'right', via: [{ v: 420 }, { v: 630 }] },
      'btn 4': { x: 532, y: 471, exit: 'left' },
      'btn 5': { x: 780, y: 457, exit: 'right', via: [{ v: 410 }] },
      btn_pwr_n: { dx: 14, y: 14, exit: 'right', via: [{ v: 190 }, { v: 830 }] },
    },
  },
  orangecrab: {
    chip: { x: 440, y: 79.8, w: 180, h: 180 },
    points: {
      // (its 48 MHz oscillator's left edge, beside the chip; the reset at J2's RST pad; the RGB LED D1's bottoms, from
      // lanes over the USB; btn0's bottom, from a lane under the DDR3L)
      'clk 0': { x: 637.7, y: 203.7 },
      'rst_n 0': { x: 178.3, y: 389.6, exit: 'bottom' },
      rgb_n: { dx: 0, y: 9, exit: 'left', via: [{ v: 130, d: -3 }] },
      btn_n: { dx: 0, y: 50, exit: 'right', via: [{ v: 340 }] },
    },
  },
  'colorlight-i5': {
    chip: { x: 495.3, y: 386.1, w: 195, h: 195 },
    points: {
      // (its 25 MHz oscillator's left edge; the module's LED D2's top, from a lane over the oscillator and the PHYs)
      'clk 0': { x: 728, y: 380.3 },
      led_n: { dx: 0, y: 0, exit: 'right', via: [{ v: 356 }] },
    },
  },
};
