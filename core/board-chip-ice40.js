// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The iCE40 boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the iCEBreaker and the UPduino,
// each one's iCE40UP5K in its SG48 (a QFN: its pads on its body's edges). Each board's chip over its drawing's own and the
// connection points of the I/O its drawing's parts do not place, written as core/board-chip-s3.js's header says (a part
// the drawing names by its pin, the iCEBreaker's LEDG_N, the UPduino's RGB LED's, by that pin's resource). In each board's
// drawing's coordinates (core/circuit-boards.js BOARD_ART). Isomorphic module.

export const ICE40_CHIPS = {
  icebreaker: {
    chip: { x: 368, y: 165, w: 112, h: 112 },
    points: {
      // (its 12 MHz crystal's right edge; the FT2232H's UART on its right edge)
      'clk 0': { x: 116, y: 116 },
      'rx 0': { x: 264, y: 230 }, 'tx 0': { x: 264, y: 244 },
      // (the break-off's LEDs' left sides, past the PMOD2 connector, the middle one's and the right one's by the gaps of
      // their cross, and its buttons' left sides; UBUTTON's right side, LEDG_N's and LEDR_N's right sides beside it)
      led: { dx: -6, y: 6, exit: 'right' }, btn: { dx: -17, y: 15, exit: 'right' },
      'led 0': { x: 842, y: 253, exit: 'right', via: [{ v: 237 }, { v: 834 }] },
      'led 2': { x: 871, y: 253, exit: 'right', via: [{ v: 233 }, { v: 862 }] },
      // (Button 2's top, from a lane over the LEDs: its side faces their row)
      'btn 1': { x: 955, y: 239, exit: 'right', via: [{ v: 205 }] },
      btn_n: { dx: 17, y: 15, exit: 'left' },
      ledg_n: { dx: 8, y: 6, exit: 'left' }, ledr_n: { dx: 8, y: 6, exit: 'left' },
    },
  },
  upduino: {
    chip: { x: 214.7, y: 108.8, w: 105, h: 105 },
    points: {
      // (the FT232H's UART on its left edge; the RGB LED's bottoms, from lanes left of the chip)
      'rx 0': { x: 589.5, y: 140 }, 'tx 0': { x: 589.5, y: 154 },
      rgb_n: { dx: 0, y: 9, exit: 'left', via: [{ v: 166, d: -3 }] },
    },
  },
};
