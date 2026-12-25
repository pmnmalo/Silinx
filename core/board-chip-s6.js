// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Spartan-6 boards' chips under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP): the Nexys3, the Atlys, the
// Mimas V2, the Cmod S6 and the EDGE Spartan 6. Each board's chip over its drawing's own and the connection points of
// the I/O its drawing's parts do not place, written as core/board-chip-s3.js's header says (a button enclosed by others
// by its own point, reached through the gaps between them). In each board's drawing's coordinates (core/circuit-boards.js
// BOARD_ART). Isomorphic module.
import { pinsOf, row, segments } from './board-chip-points.js';

const VGA8 = [...pinsOf('vga_red', 3), ...pinsOf('vga_green', 3), ...pinsOf('vga_blue', 2), 'vga_hsync 0', 'vga_vsync 0'];
const VGA12 = [...pinsOf('vga_red', 4), ...pinsOf('vga_green', 4), ...pinsOf('vga_blue', 4), 'vga_hsync 0', 'vga_vsync 0'];

export const S6_CHIPS = {
  nexys3: {
    chip: { x: 393, y: 365, w: 108, h: 130 },
    points: {
      // (the display's segment lines down its left edge, each from its lane between the chip and it; its anodes on its
      // digits' tops, out of the chip's right side, round the segments' lanes, from a lane over the display)
      ...segments(574, 616, 8, { exit: 'bottom', via: (i) => [{ v: 556 - 3 * i }] }),
      an: { y: -2, exit: 'right', via: [{ v: 470, d: 3 }, { v: 569, d: -3 }, { v: 590, d: 3 }] },
      led: { dx: -12, y: 5 }, sw: { dx: 17, y: 4 },
      // (the buttons from the lanes under the display: BTNU's, BTNL's and BTNR's tops, BTNC's and BTND's left sides by
      // the gap between BTNL and them)
      'btn 1': { x: 731, y: 724, exit: 'bottom', via: [{ v: 524 }, { v: 700 }] },
      'btn 2': { x: 656, y: 792, exit: 'bottom', via: [{ v: 512 }, { v: 712 }] },
      'btn 4': { x: 806, y: 792, exit: 'bottom', via: [{ v: 528 }, { v: 696 }] },
      'btn 0': { x: 711, y: 812, exit: 'bottom', via: [{ v: 520 }, { v: 704 }, { v: 693 }] },
      'btn 3': { x: 711, y: 880, exit: 'bottom', via: [{ v: 516 }, { v: 708 }, { v: 689 }] },
      // (its 100 MHz clock left of the chip, its oscillator not drawn)
      'clk 0': { x: 360, y: 380 },
      // (the VGA connector's pins on its right edge, the USB HOST's keyboard and mouse lines on its right edge, the
      // UART's micro USB's left edge, the VHDC connector's pins down its left edge)
      ...row(VGA8, 106, 504, 0, 15),
      ...row(['ps2_kbd_clk 0', 'ps2_kbd_data 0', 'ps2_mouse_clk 0', 'ps2_mouse_data 0'], 104, 760, 0, 12),
      'uart_rx 0': { x: 866, y: 797 }, 'uart_tx 0': { x: 866, y: 809 },
      ...row(Array.from({ length: 20 }, (_, k) => [`exp_io_p ${k}`, `exp_io_n ${k}`]).flat(), 842, 304, 0, 7, { exit: 'right' }),
    },
  },
  atlys: {
    chip: { x: 400, y: 240, w: 110, h: 110 },
    points: {
      // (the VHDCI module's display: its segment lines down its left edge, from lanes left of it; its anodes on its
      // digits' bottoms, from lanes under the module)
      ...segments(890, 268, 8, { exit: 'right', via: (i) => [{ v: 311 - 3 * i }, { v: 880 - 3 * i }] }),
      an: { y: 63, exit: 'right', via: [{ v: 349, d: -3 }] },
      led: { dx: -9, y: 7, exit: 'left', via: [{ v: 589, d: 3 }] }, sw: { dx: -5, y: 0, exit: 'left', via: [{ v: 669, d: 3 }] },
      // (the buttons' left sides, BTNC's and BTND's by the gap between BTNL and them, BTNR's by the gap left of it)
      'btn 0': { x: 751, y: 470, exit: 'right', via: [{ v: 360 }, { v: 745 }] },
      'btn 4': { x: 751, y: 530, exit: 'right', via: [{ v: 364 }, { v: 741 }] },
      'btn 2': { x: 751, y: 590, exit: 'right', via: [{ v: 368 }, { v: 737 }] },
      'btn 1': { x: 693, y: 530, exit: 'right', via: [{ v: 372 }, { v: 683 }] },
      'btn 3': { x: 809, y: 530, exit: 'right', via: [{ v: 358 }, { v: 799 }] },
      'btn_reset 0': { x: 825, y: 474, exit: 'right', via: [{ v: 356 }, { v: 815 }] },
      // (its 100 MHz oscillator's right edge; the UART's micro USB; the AC97 codec's bottom edge; the VGA lines on the
      // module; the VHDCI connector's pins down its left edge)
      'clk 0': { x: 292, y: 207 },
      'uart_rx 0': { x: 34, y: 480 }, 'uart_tx 0': { x: 34, y: 490 },
      ...row(['ac97_bitclk 0', 'ac97_sdi 0', 'ac97_sdo 0', 'ac97_sync 0', 'ac97_reset 0'], 336, 180, 11, 0, { exit: 'top' }),
      ...row(VGA8, 890, 210, 19, 0, { exit: 'right' }),
      ...row([...pinsOf('vhdci_io1', 8), ...pinsOf('vhdci_io2', 10)], 802, 190, 0, 13, { exit: 'right' }),
    },
  },
  'mimas-v2': {
    chip: { x: 474, y: 165, w: 114, h: 113 },
    points: {
      // (the display's segment lines at their names over it, from lanes over the digits; its anodes on its digits'
      // bottoms, from lanes under them)
      ...row([...pinsOf('seg', 7), 'dp 0'], 101, 288, 29, 0, { exit: 'left', via: (i) => [{ v: 274 + 1.5 * i }] }),
      an: { y: 92, exit: 'bottom', via: [{ v: 430, d: 3 }, { v: 399, d: 3 }] },
      led: { dx: 0, y: -1 }, sw: { dx: 0, y: -1 },
      // (the push buttons' left sides, SW6's top and SW2's bottom past the others)
      'btn 4': { x: 674, y: 185, exit: 'right' }, 'btn 3': { x: 741, y: 232, exit: 'right' },
      'btn 0': { x: 674, y: 299, exit: 'right' }, 'btn 2': { x: 741, y: 366, exit: 'right' },
      'btn 5': { x: 837, y: 173, exit: 'right', via: [{ v: 158 }] }, 'btn 1': { x: 837, y: 311, exit: 'right', via: [{ v: 339 }] },
      // (its 100 MHz oscillator's left edge; the audio jack's and the VGA connector's bottom edges; the USB's right one)
      'clk 0': { x: 511, y: 313, exit: 'bottom' },
      'audio 0': { x: 610, y: 79, exit: 'top' }, 'audio 1': { x: 634, y: 79, exit: 'top' },
      ...row(VGA8, 341, 120, 14, 0, { exit: 'top' }),
      'uart_tx 0': { x: 50, y: 237 },
      // (the headers P6…P9: each one's eight I/O on its pins 1…8, from its right, the odd ones over the even ones, #10538)
      ...Object.fromEntries([91, 247, 402, 557].flatMap((hx, h) => Array.from({ length: 8 }, (_, k) =>
        [`io_p${6 + h} ${k}`, { x: hx + 10.5 + (5 - (k >> 1)) * 19.05, y: k & 1 ? 477.5 : 460, exit: 'bottom' }]))),
    },
  },
  'cmod-s6': {
    chip: { x: 450, y: 70, w: 126, h: 112 },
    points: {
      // (its 8 MHz clock from the USB controller IC3's right edge, #10827; the LEDs' left sides; the buttons' tops, from a lane over the board)
      'clk 0': { x: 262, y: 149 },
      led: { dx: -10, y: 4, exit: 'right' },
      btn: { y: 0, exit: 'right', via: [{ v: 43, d: -3 }] },
    },
  },
  'edge-spartan6': {
    chip: { x: 420, y: 350, w: 152, h: 162 },
    points: {
      // (the display's segment lines down its right edge; its anodes on its digits' tops, from lanes over it)
      ...segments(295, 424, 8, { exit: 'left' }),
      an: { y: -2, exit: 'left', via: [{ v: 392, d: -3 }] },
      led: { dx: -6, y: 7 }, sw: { dx: -10, y: 0 },
      // (the buttons: SW14's and SW23's left sides, SW16's and SW20's tops, SW18's left side by the gap left of it)
      'btn 4': { x: 616, y: 441, exit: 'right' }, 'btn 0': { x: 703, y: 508, exit: 'right' },
      'btn 3': { x: 727, y: 351, exit: 'right', via: [{ v: 340 }] }, 'btn 1': { x: 813, y: 417, exit: 'right', via: [{ v: 404 }] },
      'btn 2': { x: 703, y: 441, exit: 'right', via: [{ v: 410 }, { v: 684 }] },
      // (its 50 MHz oscillator's bottom; the USB UART header J16's RX and TX; the VGA connector's and the USB PS2's
      // pins; the LCD header J2's RS and E; the buzzer, the audio jack, the ADC's and the DAC's pins, the Wi-Fi's and
      // the Bluetooth modules' edges)
      'clk 0': { x: 567, y: 312, exit: 'top' },
      'uart_rx 0': { x: 276, y: 244 }, 'uart_tx 0': { x: 276, y: 262 },
      ...row(VGA12, 404, 124, 12, 0, { exit: 'top' }),
      'ps2_clk 0': { x: 834, y: 129, exit: 'top' }, 'ps2_data 0': { x: 853, y: 129, exit: 'top' },
      'lcd_rs 0': { x: 281, y: 694, exit: 'bottom' }, 'lcd_e 0': { x: 317, y: 694, exit: 'bottom' },
      'buzzer 0': { x: 706, y: 194, exit: 'top' },
      'audio 0': { x: 832, y: 190, exit: 'right' }, 'audio 1': { x: 832, y: 204, exit: 'right' },
      ...row(['adc_cs 0', 'adc_din 0', 'adc_dout 0', 'adc_sck 0'], 183, 363, 14, 0, { exit: 'left' }),
      ...row(['dac_cs 0', 'dac_mosi 0', 'dac_sck 0'], 258, 363, 12, 0, { exit: 'left' }),
      'wifi_rxd 0': { x: 695, y: 112, exit: 'top' }, 'wifi_txd 0': { x: 719, y: 112, exit: 'top' },
      'bt_rxd 0': { x: 333, y: 120, exit: 'top' }, 'bt_txd 0': { x: 333, y: 135, exit: 'top' },
    },
  },
};
