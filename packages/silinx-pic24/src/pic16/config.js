// silinx-pic24 - the mid-range PICs' configuration words read: the PIC16F87XA's (#5506, DS39582C register 14-1) and the
// PIC16F627A/628A/648A's (#10068, DS40044G register 14-1), the PIC16F88's two (DS30487D registers 15-1 and 15-2), the PIC12F629's
// and PIC12F675's (DS41190G register 9-1), the PIC16F630's and PIC16F676's (DS40039F register 9-1: the same), the PIC16F818's and PIC16F819's (DS39598F register 12-1), the PIC16F684's (DS41202F register 12-1). An erased one is 0x3FFF: the RC oscillator, the watchdog, the
// brown-out reset and low-voltage programming on, no protection.

import { ERASED, PIC16F877A } from './device.js';

const OSCILLATORS = ['LP', 'XT', 'HS', 'RC'];
// (the PIC16F62XA's, by FOSC2:FOSC0, bits 4, 1 and 0; the odd ones of the last four give the clock out on RA6)
const F62XA_OSCILLATORS = ['LP', 'XT', 'HS', 'EC', 'INTOSC', 'INTOSC', 'RC', 'RC'];
// WRT1:WRT0 (the 8K devices): the first words that the program may not write
const WRITE_PROTECTED = [0x1000, 0x0800, 0x0100, 0];

// (by WRT1:WRT0, DS39598F register 12-1; the PIC16F818's 00 is not in it: all its words here)
const F819_PROTECTED = { F818: [0x400, 0x400, 0x200, 0], F819: [0x600, 0x400, 0x200, 0] };
const SMALL = new Set(['F629', 'F675', 'F630', 'F676']);

/** The configuration: the oscillator's mode ('LP', 'XT', 'HS', 'RC'; its frequency is the board's), the watchdog, the
 *  power-up timer, the brown-out reset, low-voltage programming (RB3 is then PGM, not a port's pin), the in-circuit
 *  debugger (RB6 and RB7 are then its own), the code and data EEPROM protections, writeProtected (how many words from
 *  0 the program may not write). The PIC16F62XA's oscillator is one of 'EC' and 'INTOSC' too, and it has clockOut (the
 *  clock out on RA6) and masterClear (RA5 is MCLR, else an input). The PIC16F88 has
 *  these, ccpOther (CCP1 on RB3; the PIC16F818's and PIC16F819's too) and, in its second word (`second`), twoSpeed and failSafe. */
export function readConfig(word, device = PIC16F877A, second = ERASED) {
  if (device.configuration === 'F62XA') return readF62xa(word);
  if (device.configuration === 'F88') return readF88(word, second);
  if (device.configuration in F819_PROTECTED) return readF819(word, F819_PROTECTED[device.configuration]);
  if (device.configuration === 'F684') return readF684(word);
  if (SMALL.has(device.configuration)) return readF675(word);
  const on = (bit) => ((word >> bit) & 1) === 1;
  return {
    word: word & 0x3fff,
    oscillator: OSCILLATORS[word & 3],
    watchdog: on(2),
    powerUpTimer: !on(3),
    brownOut: on(6),
    lowVoltageProgramming: on(7),
    dataProtected: !on(8),
    writeProtected: WRITE_PROTECTED[(word >> 9) & 3],
    debugger: !on(11),
    codeProtected: !on(13),
  };
}

// (bits 12 to 9 read as 0; no debugger, no write protection of the program memory)
function readF62xa(word) {
  const on = (bit) => ((word >> bit) & 1) === 1, fosc = ((word >> 2) & 4) | (word & 3);
  return {
    word: word & 0x21ff,
    oscillator: F62XA_OSCILLATORS[fosc],
    clockOut: fosc === 5 || fosc === 7,
    masterClear: on(5),
    watchdog: on(2),
    powerUpTimer: !on(3),
    brownOut: on(6),
    lowVoltageProgramming: on(7),
    dataProtected: !on(8),
    writeProtected: 0,
    debugger: false,
    codeProtected: !on(13),
  };
}

// (the PIC16F62XA's fields where it has them; RB6 and RB7 the in-circuit debugger's, the program memory's write protection)
function readF88(word, second) {
  const on = (bit) => ((word >> bit) & 1) === 1;
  return {
    ...readF62xa(word),
    word: word & 0x3fff,
    writeProtected: WRITE_PROTECTED[(word >> 9) & 3],
    debugger: !on(11),
    ccpOther: !on(12),
    second: second & 0x3fff,
    twoSpeed: (second & 2) !== 0,
    failSafe: (second & 1) !== 0,
  };
}

// (the PIC16F88's first word, but for what WRT protects)
function readF819(word, wrt) {
  const { second, twoSpeed, failSafe, ...first } = readF88(word, ERASED);
  return { ...first, writeProtected: wrt[(word >> 9) & 3] };
}

// (the PIC16F62XA's oscillators, by FOSC2:FOSC0 together, the clock out on GP4; bits 13 and 12 the factory's bandgap calibration; no
// low-voltage programming, no debugger)
function readF675(word) {
  const on = (bit) => ((word >> bit) & 1) === 1, fosc = word & 7;
  return {
    word: word & 0x31ff,
    oscillator: F62XA_OSCILLATORS[fosc],
    clockOut: fosc === 5 || fosc === 7,
    masterClear: on(5),
    watchdog: on(3),
    powerUpTimer: !on(4),
    brownOut: on(6),
    lowVoltageProgramming: false,
    dataProtected: !on(8),
    writeProtected: 0,
    debugger: false,
    codeProtected: !on(7),
  };
}

// (the PIC12F675's oscillators, clock out and master clear; bits 13 and 12 read as 1. BOREN 10, off in Sleep, and 01, by PCON's SBOREN,
// 1 after a power-on, are on here)
function readF684(word) {
  const on = (bit) => ((word >> bit) & 1) === 1;
  return {
    ...readF675(word),
    word: (word & 0x0fff) | 0x3000,
    brownOut: ((word >> 8) & 3) !== 0,
    dataProtected: !on(7),
    codeProtected: !on(6),
    twoSpeed: on(10),
    failSafe: on(11),
  };
}
