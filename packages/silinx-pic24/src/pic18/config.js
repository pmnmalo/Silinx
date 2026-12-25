// silinx-pic24 - the PIC18FXX2's configuration registers read (#5506, DS39564C section 19.1, table 19-1): 14 bytes from
// 0x300000, CONFIG1L (none) to CONFIG7H.

/** What each byte is when nothing programmed it (table 19-1); a bit that is not there is 0. */
export const DEFAULT_CONFIG = Uint8Array.of(0x00, 0x27, 0x0f, 0x0f, 0x00, 0x01, 0x85, 0x00, 0x0f, 0xc0, 0x0f, 0xe0, 0x0f, 0x40);

// FOSC2:FOSC0; the PLL makes the clock four times the crystal's, RA6 is a port's pin with the last three
const OSCILLATORS = [['LP'], ['XT'], ['HS'], ['RC'], ['EC'], ['EC', 'ra6'], ['HS', 'pll'], ['RC', 'ra6']];
const BROWN_OUT_VOLTS = [4.5, 4.2, 2.7, 2.5];

/** The configuration: the oscillator's mode ('LP', 'XT', 'HS', 'RC', 'EC'; its frequency is the board's), pll, ra6 (the
 *  port's pin, not OSC2), oscillatorSwitch (to Timer1's, allowed), the power-up timer, the brown-out reset and its
 *  voltage, the watchdog and its postscaler, ccp2Pin, the reset by the stack's ends, low-voltage programming (RB5 is
 *  then PGM), the in-circuit debugger (RB6 and RB7 are then its own); and the protections, each list the four blocks'
 *  (codeProtected, writeProtected, tableReadProtected) with the boot block's, the data EEPROM's and the configuration's. */
export function readConfig(bytes = DEFAULT_CONFIG) {
  const b = DEFAULT_CONFIG.map((v, i) => (bytes[i] ?? v) & v);
  const on = (i, bit) => ((b[i] >> bit) & 1) === 1, off = (i, bit) => !on(i, bit);
  const blocks = (i) => [0, 1, 2, 3].map((n) => off(i, n));
  const [oscillator, more] = OSCILLATORS[b[1] & 7];
  return {
    bytes: b,
    oscillator, pll: more === 'pll', ra6: more === 'ra6',
    oscillatorSwitch: off(1, 5),
    powerUpTimer: off(2, 0),
    brownOut: on(2, 1), brownOutVolts: BROWN_OUT_VOLTS[(b[2] >> 2) & 3],
    watchdog: on(3, 0), watchdogPostscaler: 1 << ((b[3] >> 1) & 7),
    ccp2Pin: on(5, 0) ? 'RC1' : 'RB3',
    stackReset: on(6, 0), lowVoltageProgramming: on(6, 2), debugger: off(6, 7),
    codeProtected: blocks(8), bootCodeProtected: off(9, 6), dataProtected: off(9, 7),
    writeProtected: blocks(10), configWriteProtected: off(11, 5), bootWriteProtected: off(11, 6), dataWriteProtected: off(11, 7),
    tableReadProtected: blocks(12), bootTableReadProtected: off(13, 6),
  };
}
