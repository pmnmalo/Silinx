// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The iCE40 boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the iCEBreaker and the UPduino,
// each one's iCE40UP5K in its SG48 (a QFN: its pads on its body's edges); the iCEstick's iCE40HX1K in its TQ144 (#8365). Each board's chip over its drawing's own and the
// connection points of the I/O its drawing's parts do not place, written as core/board-chip-s3.js's header says (a part
// the drawing names by its pin, the iCEBreaker's LEDG_N, the UPduino's RGB LED's, by that pin's resource). In each board's
// drawing's coordinates (core/circuit-boards.js BOARD_ART). Isomorphic module.

export const ICE40_CHIPS = {
  icebreaker: {
    chip: { x: 320.5, y: 160.5, w: 85, h: 85, rot: 45 },   // (turned 45 degrees, as its drawing has it, #8553)
    points: {
      // (its 12 MHz crystal's right edge; the FT2232H's UART on its right edge)
      'clk 0': { x: 101, y: 106 },
      'rx 0': { x: 226, y: 209 }, 'tx 0': { x: 226, y: 223 },
      // (the snap-off part's LEDs' left sides, past the PMOD2 connector, the middle one's and the right one's by the gaps of
      // their cross, and its buttons' left sides; UBUTTON's right side, LEDG_N's and LEDR_N's right sides beside it)
      led: { dx: -6, y: 6, exit: 'right' }, btn: { dx: -17, y: 15, exit: 'right' },
      'led 4': { x: 743, y: 246, exit: 'right', via: [{ v: 230 }, { v: 735 }] },
      'led 1': { x: 772, y: 246, exit: 'right', via: [{ v: 226 }, { v: 763 }] },
      // (Button 2's top, from a lane over the LEDs: its side faces their row)
      'btn 1': { x: 844, y: 233, exit: 'right', via: [{ v: 198 }] },
      btn_n: { dx: 17, y: 15, exit: 'left' },
      ledg_n: { dx: 8, y: 6, exit: 'left' }, ledr_n: { dx: 8, y: 6, exit: 'left' },
    },
  },
  upduino: {
    chip: { x: 214.7, y: 107.8, w: 105, h: 105, rot: -90 },   // (a quarter turn back, as its drawing has it, #8553)
    points: {
      // (the FT232H's UART on its left edge; the RGB LED's bottoms, from lanes left of the chip)
      'rx 0': { x: 589.5, y: 140 }, 'tx 0': { x: 589.5, y: 154 },
      rgb_n: { dx: 0, y: 9, exit: 'left', via: [{ v: 166, d: -3 }] },
    },
  },
  // (#8365) its J1's, J3's and Pmod J2's pins its connectors' (the switches, the buttons, the display or the VGA on their
  // breadboards); its own I/O: the oscillator X1's right side; the FT2232H's UART on its right edge, from lanes over the
  // flash; the LEDs' cross, D1, D4 and D3 by their left sides, D5 and D2 by their bottoms from lanes under them; the IrDA
  // transceiver U4's pins from lanes under J1, past the Pmod
  icestick: {
    chip: { x: 528, y: 30, w: 176, h: 176 },
    points: {
      'clk 0': { x: 226, y: 66, exit: 'left' },
      'rx 0': { x: 336, y: 115, exit: 'left', via: [{ v: 96 }] }, 'tx 0': { x: 340, y: 129, exit: 'left', via: [{ v: 93 }] },
      'led 0': { x: 809, y: 72, exit: 'right' }, 'led 3': { x: 782, y: 118, exit: 'right' }, 'led 2': { x: 809, y: 164, exit: 'right' },
      'led 4': { x: 814, y: 127, exit: 'right', via: [{ v: 140 }] }, 'led 1': { x: 841, y: 127, exit: 'right', via: [{ v: 146 }] },
      'irda_tx 0': { x: 946, y: 100, exit: 'right', via: [{ v: 25 }] }, 'irda_rx 0': { x: 943, y: 117, exit: 'right', via: [{ v: 27.5 }] },
      'irda_sd 0': { x: 940, y: 134, exit: 'right', via: [{ v: 30 }] },
    },
  },
};
