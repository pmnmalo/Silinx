// A PIC32MX360F512L's programs for the bench's tests (#5506), as .hex files: their lines, the instructions of the tests' assembler
// (pic24-pic32-lib.mjs) and the peripherals' registers by their names. The clock is the 8 MHz crystal's, the watchdog off.
import { writeHex } from '../packages/silinx-pic24/src/pic32/index.js';
import { m32, chip, bytes32, SFR, CONFIG } from './pic24-pic32-lib.mjs';

const { sfrs } = chip();
// a program from its lines: ['SW', register, value] sets a peripheral's register (4 instructions, 3 with a small value),
// ['LW', r, register] reads one, ['ST', r, register] writes one; else an instruction of the tests' assembler
const at = (name) => { const a = SFR + sfrs.offsetOf(name), lo = a & 0xffff; return { hi: ((a >>> 16) + (lo >> 15)) & 0xffff, lo }; };
const code = (lines) => lines.flatMap(([op, a, b]) => {
  if (op === 'SW') { const r = at(a); return [m32('LUI', { t: 9, i: b >>> 16 }), m32('ORI', { t: 9, s: 9, i: b & 0xffff }), m32('LUI', { t: 8, i: r.hi }), m32('SW', { t: 9, s: 8, i: r.lo })]; }
  if (op === 'LW') { const r = at(b); return [m32('LUI', { t: 8, i: r.hi }), m32('LW', { t: a, s: 8, i: r.lo })]; }
  if (op === 'ST') { const r = at(b); return [m32('LUI', { t: 8, i: r.hi }), m32('SW', { t: a, s: 8, i: r.lo })]; }
  return [m32(op, a)];
});
export const BACK = (words) => ['BEQ', { i: -words & 0xffff }], NOP = ['SLL', {}];
export const fw = (lines, config = {}) => {
  const c = { ...CONFIG, ...config };
  return { name: 'pic/fw.hex', data: writeHex({ 0x1fc00000: bytes32(code(lines)), 0x1fc02ff0: bytes32([c.DEVCFG3, c.DEVCFG2, c.DEVCFG1, c.DEVCFG0]) }) };
};
// UART2 at 9615 baud, each character received sent back
export const ECHO = [['SW', 'U2BRG', 51], ['SW', 'U2MODE', 0x8000], ['SW', 'U2STA', 0x1400],
  ['LW', 10, 'U2STA'], ['ANDI', { t: 10, s: 10, i: 1 }], ['BEQ', { s: 10, i: -4 & 0xffff }], NOP, ['LW', 11, 'U2RXREG'], ['ST', 11, 'U2TXREG'], BACK(10), NOP];

// the parallel port free, and the LCD: its busy flag read until it is 0 (a read of PMDIN gives the last access's, and starts one)
const FREE = [['LW', 10, 'PMMODE'], ['ANDI', { t: 10, s: 10, i: 0x8000 }], ['BNE', { s: 10, i: -4 & 0xffff }], NOP];
const IDLE = [['SW', 'PMADDR', 0], ['LW', 11, 'PMDIN'], ...FREE, ['LW', 11, 'PMDIN'], ...FREE, ['ANDI', { t: 10, s: 11, i: 0x80 }], ['BNE', { s: 10, i: -16 & 0xffff }], NOP];
const send = (rs, v) => [...IDLE, ['SW', 'PMADDR', rs], ['SW', 'PMDIN', v], ...FREE];
const text = (s) => [...s].flatMap((c) => send(1, c.charCodeAt(0)));
/** Its LCD written; then D4 (RA1) lit, D3 (RA0) while S3 (RD6) is pressed, D5 (RA2) as RD13 is (S4 pulls it to 0). */
export const SHOW = [['SW', 'DDPCONCLR', 8], ['SW', 'TRISACLR', 7], ['SW', 'PMMODE', 0x03ff], ['SW', 'PMAEN', 1], ['SW', 'PMCON', 0x8303],
  ...[0x38, 0x0c, 6, 1].flatMap((c) => send(0, c)), ...text('Silinx PIC32'), ...send(0, 0xc0), ...text('Explorer 16/32'),
  ['LW', 10, 'PORTD'], ['SRL', { d: 11, t: 10, a: 6 }], ['XORI', { t: 11, s: 11, i: 1 }], ['ANDI', { t: 11, s: 11, i: 1 }],
  ['SRL', { d: 12, t: 10, a: 11 }], ['ANDI', { t: 12, s: 12, i: 4 }], ['OR', { d: 11, s: 11, t: 12 }], ['ORI', { t: 11, s: 11, i: 2 }], ['ST', 11, 'LATA'], BACK(12), NOP];

/** 0xA5 sent by SPIn as a master at 1 MHz, mode 0, the byte it reads put on RE0 to RE7. */
export const SPI = (n) => [['SW', 'TRISECLR', 0xff], ['SW', `SPI${n}BRG`, 3], ['SW', `SPI${n}CON`, 0x8120], ['SW', `SPI${n}BUF`, 0xa5],
  ['LW', 10, `SPI${n}STAT`], ['ANDI', { t: 10, s: 10, i: 1 }], ['BEQ', { s: 10, i: -4 & 0xffff }], NOP, ['LW', 11, `SPI${n}BUF`], ['ST', 11, 'LATE'], BACK(1), NOP];
