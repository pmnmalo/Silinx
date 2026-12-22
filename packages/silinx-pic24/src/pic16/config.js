// silinx-pic24 - the PIC16F87XA's configuration word read (#5506, DS39582C register 14-1). An erased one is 0x3FFF:
// the RC oscillator, the watchdog, the brown-out reset and low-voltage programming on, no protection.

const OSCILLATORS = ['LP', 'XT', 'HS', 'RC'];
// WRT1:WRT0 (the 8K devices): the first words that the program may not write
const WRITE_PROTECTED = [0x1000, 0x0800, 0x0100, 0];

/** The configuration: the oscillator's mode ('LP', 'XT', 'HS', 'RC'; its frequency is the board's), the watchdog, the
 *  power-up timer, the brown-out reset, low-voltage programming (RB3 is then PGM, not a port's pin), the in-circuit
 *  debugger (RB6 and RB7 are then its own), the code and data EEPROM protections, writeProtected (how many words from
 *  0 the program may not write). */
export function readConfig(word) {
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
