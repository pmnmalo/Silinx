// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bare microcontroller chips (#7662, after the FPGAs' #7658; the maintainer's): a microcontroller's chip in its real
// package, chip:<part>-<package>, its pins its datasheet's (PD0, GPIO0, P1.0…), placed on a bench as a device of its own.
// Each runs as the board it is the microcontroller of (`board`: an ATmega328P as an Arduino Uno, an RP2040 as a Pico, an
// MSP430G2553 as the G2ET LaunchPad): its node that board's (its language, its firmware, its build and its emulator), each of
// its pins that board's pin (`as`: PD0 the Uno's D0), as an Uno's SCL is its A5. Its supply pins and those its board does
// not bring out (its crystal's, its reset, its flash's) not simulated. Drawn as the FPGAs' chips are (core/circuit-parts.js
// chipPart, web/js/circuit-draw-chip.js): a DIP's two rows (pin 1 at its bottom row's left, numbered counter-clockwise), a
// QFN's four sides. Loaded when first used (core/mcu-chip-index.js: the index the bench's reader needs). Isomorphic module.
import { mcuBoard } from './system-doc.js';
import { MCU_CHIP_BOARDS, registerMcuChips } from './mcu-chip-index.js';

// a DIP's pins, seen from above: 1…n/2 along its bottom row left to right, then back along its top row, `rows` steps apart
const dip = (names, rows = 3) => names.map((name, i) => { const h = names.length / 2; return { name, dx: i < h ? i : names.length - 1 - i, dy: i < h ? 0 : -rows, side: i < h ? 'bottom' : 'top' }; });
// a QFN's (or a QFP's) pins on its four sides: its left side top to bottom from pin 1, its bottom, its right, its top
const quad = (names) => {
  const s = names.length / 4;
  return names.map((name, i) => { const side = Math.floor(i / s), j = i % s; const [dx, dy] = [[0, 1 + j], [1 + j, s + 1], [s + 1, s - j], [s - j, 0]][side]; return { name, dx, dy, side: ['left', 'bottom', 'right', 'top'][side] }; });
};

const ATMEGA328P = ['PC6', 'PD0', 'PD1', 'PD2', 'PD3', 'PD4', 'VCC', 'GND', 'PB6', 'PB7', 'PD5', 'PD6', 'PD7', 'PB0',
  'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'AVCC', 'AREF', 'GND', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5'];
const RP2040 = ['IOVDD', 'GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'IOVDD', 'GPIO8', 'GPIO9',
  'GPIO10', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14', 'GPIO15', 'TESTEN', 'XIN', 'XOUT', 'IOVDD', 'DVDD', 'SWCLK', 'SWD', 'RUN',
  'GPIO16', 'GPIO17', 'GPIO18', 'GPIO19', 'GPIO20', 'GPIO21', 'IOVDD', 'GPIO22', 'GPIO23', 'GPIO24', 'GPIO25', 'GPIO26_ADC0',
  'GPIO27_ADC1', 'GPIO28_ADC2', 'GPIO29_ADC3', 'IOVDD', 'ADC_AVDD', 'VREG_VIN', 'VREG_VOUT', 'USB_DM', 'USB_DP', 'USB_VDD',
  'IOVDD', 'DVDD', 'QSPI_SD3', 'QSPI_SCLK', 'QSPI_SD0', 'QSPI_SD2', 'QSPI_SD1', 'QSPI_SS'];
const MSP430G2553 = ['DVCC', 'P1.0', 'P1.1', 'P1.2', 'P1.3', 'P1.4', 'P1.5', 'P2.0', 'P2.1', 'P2.2', 'P2.3', 'P2.4', 'P2.5',
  'P1.6', 'P1.7', 'RST', 'TEST', 'P2.7', 'P2.6', 'DVSS'];

// each chip: its part, its package, its maker's mark, its board, its pins' places and the board's pin of each
const CHIPS = [
  { part: 'ATmega328P', pkg: 'PDIP28', maker: 'MICROCHIP', board: 'arduino-uno', form: 'dip', pins: dip(ATMEGA328P),
    as: (s) => (/^PD[0-7]$/.test(s) ? `D${s[2]}` : /^PB[0-5]$/.test(s) ? `D${8 + +s[2]}` : /^PC[0-5]$/.test(s) ? `A${s[2]}` : null) },
  { part: 'RP2040', pkg: 'QFN56', maker: 'RASPBERRY PI', board: 'pico', form: 'qfp', pins: quad(RP2040),
    as: (s) => { const m = /^GPIO(\d+)/.exec(s); return m ? `GP${m[1]}` : null; } },
  { part: 'MSP430G2553', pkg: 'PDIP20', maker: 'TEXAS INSTRUMENTS', board: 'msp-exp430g2et', form: 'dip', pins: dip(MSP430G2553),
    as: (s) => (/^P[12]\.[0-7]$/.test(s) ? s.replace('.', '_') : null) },
];
const typeOf = (c) => `chip:${c.part.toLowerCase()}-${c.pkg.toLowerCase()}`;

const memo = new Map();
/** A microcontroller chip's part description by its type (chip:atmega328p-pdip28), or null (no such chip). */
export function mcuChipPart(type) {
  const t = String(type ?? '').toLowerCase(), c = CHIPS.find((x) => typeOf(x) === t);
  if (!c) return null;
  if (memo.has(t)) return memo.get(t);
  const b = mcuBoard(c.board), V = { volts: b.vio };
  // (a pin its board brings out: that pin, its board's level; another, its supply's, its crystal's: not simulated)
  const pins = c.pins.map((q, i) => { const to = c.as(q.name); const on = to && b.pins.includes(to); return { n: i + 1, name: q.name, dir: on ? 'board' : 'nc', dx: q.dx, dy: q.dy, side: q.side, ...(on ? { as: to, ...V } : {}) }; });
  const xs = pins.map((q) => q.dx), ys = pins.map((q) => q.dy);
  const def = { type: t, title: `${c.part.toUpperCase()} ${c.pkg}`, kind: 'chip', device: c.part.toUpperCase(), package: c.pkg, maker: c.maker, board: c.board, vio: b.vio,
    form: c.form, count: pins.length, pins, size: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
  memo.set(t, def);
  return def;
}
registerMcuChips(mcuChipPart);
// (the index and the tables one list)
for (const c of CHIPS) if (MCU_CHIP_BOARDS[typeOf(c)] !== c.board) throw new Error(`core/mcu-chip-index.js: ${typeOf(c)} is ${c.board}'s`);
