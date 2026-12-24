// silinx-pic24 - the PICDEM 4's pins, data alone (#10068): what Microchip's demonstration board connects to an 18-pin
// PIC16 in its socket U7, or to an 8-pin PIC12 or a 14-pin PIC16 in its socket U5, from its user's guide of 2007 (DS51337B: "A.n" its hardware detail's sections, table A-1, its
// schematic figure A-7).
//
//   LEDs               D9, D11, D13, D15 on RA0 to RA3 by the jumper J22, D8, D10, D12, D14 on RB4 to RB7 by J21: lit by a 1
//                      (A.2, figure A-7)
//   buttons            S1 on RA4, S2 on RA5 (MCLR), S3 on RB0: a press grounds the pin, pulled to 1 (A.5, table A-1)
//   potentiometers     R33, R34, R15, R12 on RA0 to RA3 by J24 to J27: 0 to 5 V (A.7, figure A-7)
//   oscillators        an RC of about 2 MHz on OSC1 by J14; 32.768 kHz on RB6 and RB7, Timer1's, by J7 and J9; no
//                      crystal and no canned oscillator fitted (A.6, table 2-1)
//   RS-232             TX RB5, RX RB2 (J18, J19), turned on by RB3 (A.4, table A-1): the PIC16F88's USART's pins,
//                      not the PIC16F62XA's
//   LCD                through a second PIC (U3), its clock on RB4 and its data on RB1 (A.14, table A-1)

// (An 8-pin chip sits in the upper 8 pins of U5, the socket of 14 (A.1). Its pins are on the lines figure A-7 takes there: GP0
// to GP2 on RA0's to RA2's, GP3 on RA5's (MCLR), GP4 on OSC2's and GP5 on OSC1's, which are the 18-pin chips' RA6 and RA7; a
// 14-pin chip's RA0 to RA5 on the same, and its RC0 to RC5 on RB0's to RB5's. The guide does not agree with itself: its table A-1
// gives U5's chips S1 too, and RS-232 on other lines. The figure is followed; no real board has settled it.)
const U5_8 = { RA0: 'GP0', RA1: 'GP1', RA2: 'GP2', RA5: 'GP3', RA6: 'GP4', RA7: 'GP5' };
const U5_14 = { RA0: 'RA0', RA1: 'RA1', RA2: 'RA2', RA5: 'RA3', RA6: 'RA4', RA7: 'RA5', RB0: 'RC0', RB1: 'RC1', RB2: 'RC2', RB3: 'RC3', RB4: 'RC4', RB5: 'RC5' };

export const PICDEM_4 = {
  /** The chips of its socket U7 that are emulated, its first the one it has unless another is chosen; then U5's. */
  chips: ['PIC16F628A', 'PIC16F627A', 'PIC16F648A', 'PIC16F88', 'PIC16F819', 'PIC16F818', 'PIC12F675', 'PIC12F629', 'PIC16F676', 'PIC16F630', 'PIC16F684'],
  /** U5's chips: the pin each has on each of the board's lines, named as U7's pins are; a line not here reaches none. */
  u5: { PIC12F675: U5_8, PIC12F629: U5_8, PIC16F676: U5_14, PIC16F630: U5_14, PIC16F684: U5_14 },
  leds: { D9: 'RA0', D11: 'RA1', D13: 'RA2', D15: 'RA3', D8: 'RB4', D10: 'RB5', D12: 'RB6', D14: 'RB7' },
  buttons: { S1: 'RA4', S2: 'RA5', S3: 'RB0' },
  analog: { R33: 'RA0', R34: 'RA1', R15: 'RA2', R12: 'RA3' },
  rs232: { tx: 'RB5', rx: 'RB2', on: 'RB3' },
  lcd: { clock: 'RB4', data: 'RB1' },
  /** The jumper of each part, and those on unless others are given: all of these, the guide's for its demonstration
   *  (section 2.1: J7, J9 and J24 to J27 on, the others as one likes). */
  jumpers: { ledsA: 'J22', ledsB: 'J21', R33: 'J24', R34: 'J25', R15: 'J26', R12: 'J27', timer1: ['J7', 'J9'], rc: 'J14' },
  on: ['J7', 'J9', 'J14', 'J21', 'J22', 'J24', 'J25', 'J26', 'J27'],
  fosc: 2e6,
  timer1Hz: 32768,
};

/** The board's parts that reach the chip `name`, each with that chip's own pin: { leds, buttons, analog, crystal (whether
 *  Timer1's reaches it) }. */
export function picdem4Of(name) {
  const { leds, buttons, analog } = PICDEM_4, lines = Object.hasOwn(PICDEM_4.u5, name ?? '') ? PICDEM_4.u5[name] : null;
  const own = (parts) => (lines ? Object.fromEntries(Object.entries(parts).filter(([, l]) => lines[l]).map(([k, l]) => [k, lines[l]])) : { ...parts });
  return { leds: own(leds), buttons: own(buttons), analog: own(analog), crystal: !lines };
}
