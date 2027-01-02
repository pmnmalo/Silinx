// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The synchronous reactive model's C on the PIC32 (#12185, core/reactive-c.js; the PIC24's and the dsPIC33's,
// core/reactive-c-pic24.js): a drawing in a node of the Explorer 16/32 with its PIC32MX360F512L is a unit of its node's
// program as an Arduino's is, its HAL the chip's port registers by Silinx's <xc.h> (@silinx/mips-gcc, the data sheet's
// names): a pin an input or an output by its port's TRISx, read from PORTx, written through LATxSET and LATxCLR (a bit set or
// cleared at once, the port's others left alone). A pin of port B is analog at the reset: its bit of AD1PCFG set makes it digital. RA0, RA1,
// RA4 and RA5 are the JTAG port's at the reset (the LEDs D3, D4, D7, D8): a unit that takes one turns the JTAG port off
// (DDPCON's JTAGEN). Its pins: those the node's GPIO interfaces give, else the board's: the inputs on the buttons (S3, S4,
// S6, S5; a press reads 0), the outputs on the LEDs (lit by a 1), then the pins its module leaves free. The node's program,
// the user's `<id>/main.c`, calls each unit's <module>_init(), then its <module>_tick() at every tick (Timer1's, say).
// Compiled by mipsel-elf-gcc (core/pic32-device-build.js) and run on silinx-pic24/pic32.
// Isomorphic ES module: no DOM and no Node APIs.
import { C_TAKEN, generateUnit } from './reactive-c.js';
import { mcuBoard } from './bench-doc.js';
import { assignBoardPins, readBits } from './reactive-c-board-pins.js';

const BOARD = 'explorer-1632-pic32';
const range = (port, from, to) => Array.from({ length: to - from + 1 }, (_, k) => `R${port}${from + k}`);
// the board's buttons and LEDs (packages/silinx-pic24/src/explorer1632-pins.js EXPLORER_1632_MX360), in the PIC24's order
const BUTTONS = ['RD6', 'RD13', 'RD7', 'RA7'], LEDS = range('A', 0, 7);
// what the board puts on a pin a port is given (a warning): no port is given one of them on its own
const USED = { RF4: 'the USB-UART\'s RX', RF5: 'the USB-UART\'s TX', RB4: 'the temperature sensor\'s', RB5: 'the potentiometer\'s', RB15: 'the LCD\'s RS', RD4: 'the LCD\'s E',
  RD5: 'the LCD\'s R/W', RD12: 'the EEPROM\'s CS', RG6: 'the EEPROM\'s SCK', RG7: 'the EEPROM\'s SO', RG8: 'the EEPROM\'s SI', RC12: 'the 8 MHz crystal\'s', RC15: 'the 8 MHz crystal\'s',
  RC13: 'the 32 kHz crystal\'s', RC14: 'the 32 kHz crystal\'s', ...Object.fromEntries(range('E', 0, 7).map((p, i) => [p, `the LCD's D${i}`])) };
// the programming pins, one of the two pairs, which is not known here: a port's only when it is given them
const PROGRAMMING = ['RB0', 'RB1', 'RB6', 'RB7'];
// the pins the module leaves free, those the PIC24's drawings take first
const FIRST = ['RB2', 'RB3', ...range('B', 8, 14), ...range('D', 0, 3), ...range('D', 8, 11), 'RD14', 'RD15'];
// the JTAG port's pins at the reset
const JTAG = ['RA0', 'RA1', 'RA4', 'RA5'];

const PIN = /^R([A-G])(\d{1,2})$/;
const pinOf = (pin) => { const m = PIN.exec(pin); return { port: m[1], bit: Number(m[2]) }; };

/** A pin's name as the chip writes it (RA0, RD13), or null when it has no such pin. */
export function pic32Pin(name) {
  const m = /^\s*R([A-G])(\d{1,2})\s*$/i.exec(String(name));
  const pin = m ? `R${m[1].toUpperCase()}${Number(m[2])}` : null;
  return pin && mcuBoard(BOARD).pins.includes(pin) ? pin : null;
}

// the board's pins for assignBoardPins
function boardPins() {
  const b = mcuBoard(BOARD), own = new Set([...BUTTONS, ...LEDS, ...FIRST, ...PROGRAMMING, ...Object.keys(USED)]);
  return { name: b.name, chip: b.mcu, range: 'RA0 to RG15', buttons: BUTTONS, leds: LEDS, used: USED, free: [...FIRST, ...b.pins.filter((p) => !own.has(p))], pinOf: pic32Pin };
}

/** The ports' pins on the board: { pins, errors, warnings } (core/reactive-c-board-pins.js assignBoardPins'). */
export const assignPic32Pins = (inputs, outputs, given = {}) => assignBoardPins(inputs, outputs, given, boardPins());

// the chip's registers by Silinx's header (packages/silinx-mips-gcc/build/mx360-registers.txt), each with its SET, CLR, INV and
// bits: names a port could take
const REGISTER = new RegExp(`^(?:${['[A-Z][A-Z0-9]*CON[123]?', '(?:TRIS|PORT|LAT|ODC)[A-G]', '(?:RTC|ALRM)(?:ALRM|TIME|DATE)', '(?:TMR|PR)[1-5]', 'IC[1-5]BUF', 'OC[1-5]RS?',
  'I2C[12](?:STAT|ADD|MSK|BRG|TRN|RCV)', 'SPI[12](?:STAT|BUF|BRG)', 'U[12](?:MODE|STA|TXREG|RXREG|BRG)', 'PM(?:MODE|ADDR|DOUT|DIN|AEN|STAT)', 'AD1(?:CHS|CSSL|PCFG)', 'ADC1BUF[0-9A-F]', 'CMSTAT',
  'OSCTUN', 'SYSKEY', 'NVM(?:KEY|ADDR|DATA|SRCADDR)', 'RSWRST', 'INTSTAT', 'IPTMR', 'I[FE][SC][01]', 'IPC\\d+', 'BMX[A-Z]+', 'DMA(?:STAT|ADDR)', 'DCRC(?:DATA|XOR)', 'DCH[0-3][A-Z]+',
  'CHE(?:ACC|TAG|MSK|W[0-3]|LRU|HIT|MIS|PFABT)', 'CNEN', 'CNPUE'].join('|')})(?:SET|CLR|INV|bits)?$`);
// (C23's words, GCC 16's default, and GNU C's; what its MIPS target defines of itself, a number in the place of the name)
const WORDS = new Set([...C_TAKEN, 'main', 'bool', 'true', 'false', 'typeof', 'typeof_unqual', 'nullptr', 'constexpr', 'static_assert', 'thread_local',
  'mips', 'MIPSEL', 'R3000', 'LANGUAGE_C']);
// <stdint.h>'s types and limits, and the marks of Silinx's own headers
const STDINT = /^(?:u?int(?:(?:_least|_fast)?(?:8|16|32|64)|max|ptr)_t|(?:U?INT(?:(?:_LEAST|_FAST)?(?:8|16|32|64)|MAX|PTR)|PTRDIFF|SIG_ATOMIC|SIZE|WCHAR|WINT)_(?:MIN|MAX|WIDTH)|SILINX_\w+_H)$/;
/** Whether the C name `c` is one of C's, of the unit's own, of the compiler's and its headers' or of the chip's registers. */
export const pic32Taken = (c) => WORDS.has(c) || REGISTER.test(c) || STDINT.test(c) || /^_/.test(c);

const bitOf = (pin) => { const { port, bit } = pinOf(pin); return { reg: `PORT${port}`, port, bit, mask: `1u << ${bit}` }; };

/** The PIC32's HAL (core/reactive-c.js ARDUINO_HAL's members). */
const PIC32_HAL = {
  taken: { has: pic32Taken }, api: 'the PIC32\'s device header', init: 'main()\'s',
  caller: (name) => `the node's main.c calls it every tick, its main() ${name}_init() first`,
  assign: (model, given) => assignPic32Pins(model.inputs, model.outputs, given),
  include: ['#include <xc.h>', '#include <stdint.h>'],
  declare: () => [],
  helpers: () => [],
  read: (i, c, name, pins) => [`  ${c} = ${readBits(pins, bitOf, 31)};   // ${pins.join(' ')}`],
  write: (o, c, name, pins) => pins.map((p, k) => { const b = bitOf(p); const v = o.width === 1 ? c : `(${c} >> ${k}) & 1`; return `  if (${v}) LAT${b.port}SET = ${b.mask}; else LAT${b.port}CLR = ${b.mask};   // ${p}`; }),
  start: (all) => (Object.values(all).flat().some((p) => JTAG.includes(p)) ? ['  DDPCONbits.JTAGEN = 0;   // the JTAG port off: RA0, RA1, RA4, RA5 free'] : []),
  mode: (p, out, name, pins) => pins.flatMap((x) => { const b = bitOf(x); return [...(b.port === 'B' ? [`  AD1PCFGSET = ${b.mask};   // ${x} digital`] : []), `  TRIS${b.port}${out ? 'CLR' : 'SET'} = ${b.mask};   // ${x} an ${out ? 'output' : 'input'}`]; }),
};

/** The model as a unit of a PIC32 node's program: generateUnit's, on its registers (C only). */
export function generatePic32Unit(model, { pins: given = {} } = {}) { return generateUnit(model, { pins: given, lang: 'c', hal: PIC32_HAL }); }
