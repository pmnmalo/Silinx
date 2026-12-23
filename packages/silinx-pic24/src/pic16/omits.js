// silinx-pic24 - what a PIC16F877A's program uses that is not emulated (Silinx's #5499), said once: the A/D converter, the
// CCP modules, the MSSP, the data EEPROM, the comparators and their reference, Timer1's own crystal.
// (The Parallel Slave Port: ports.js; the USART's synchronous modes: usart.js.)

// each: its register, whether a value written turns it on (Timer1's crystal: when Timer1 is on and counts it), what is said
const OMITTED = [
  ['ADCON0', (v) => v & 0x01, 'adc', 'the A/D converter (ADCON0\'s ADON) is not emulated: a conversion never ends'],
  ['CCP1CON', (v) => v & 0x0f, 'ccp1', 'the CCP1 module (CCP1CON) is not emulated: no capture, compare or PWM'],
  ['CCP2CON', (v) => v & 0x0f, 'ccp2', 'the CCP2 module (CCP2CON) is not emulated: no capture, compare or PWM'],
  ['SSPCON', (v) => v & 0x20, 'mssp', 'the MSSP (SSPCON\'s SSPEN; SPI, I²C) is not emulated: it sends and receives nothing'],
  ['EECON1', (v) => v & 0x03, 'eeprom', 'the data EEPROM and the program memory\'s access (EECON1\'s RD and WR) are not emulated: nothing is read or written'],
  ['CMCON', (v) => (v & 0x07) !== 0x07, 'comparators', 'the comparators (CMCON\'s CM) are not emulated: their outputs stay 0'],
  ['CVRCON', (v) => v & 0x80, 'reference', 'the comparators\' voltage reference (CVRCON\'s CVREN) is not emulated'],
  ['T1CON', (v) => (v & 0x0b) === 0x0b, 't1osc', 'Timer1\'s own crystal (T1CON\'s T1OSCEN) is not emulated: its clock is RC1\'s level, given from outside'],
];

/** The registers of `mcu` (a Pic16f877a, its peripherals made) watched, each write then stored as before. */
export function watchOmitted(mcu) {
  const { cpu, regs } = mcu;
  for (const [name, on, key, text] of OMITTED) {
    const a = regs[name], own = cpu.writeHooks[a];
    cpu.writeHooks[a] = (v, old) => {
      if (on(v)) cpu.say('warning', text, `omits-${key}`);
      return own?.(v, old);
    };
  }
}
