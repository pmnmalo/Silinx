// silinx-pic24 - what a mid-range PIC's program uses that is not emulated (Silinx's #5499), said once: the PIC16F877A's
// and the PIC16F88's program memory's access, the PIC16F877A's comparators and their reference, the PIC16F88's, PIC16F818's and PIC16F819's SSP and
// oscillator's tuning, the PIC12F629's, PIC12F675's, PIC16F630's and PIC16F676's calibration, the PIC16F684's low-power
// wake-up, its comparator C2 in step with Timer1 and its PWM's shutdown; Timer1's own crystal on a board with none.
// (The Parallel Slave Port: ports.js; the USART's synchronous modes: usart.js; the MSSP's SPI and
// I2C slave modes: mssp.js; the CCP modules' capture and compare: ccp.js.)

// each: its register, whether a value written turns it on (Timer1's crystal: when Timer1 is on and counts it), what is said
const timer1 = (pin) => ['T1CON', (v, mcu) => (v & 0x0b) === 0x0b && mcu.ports.timer1Crystal && !mcu.timer1.hz, 't1osc', `Timer1's own crystal (T1CON's T1OSCEN) is not emulated: its clock is ${pin}'s level, given from outside`];
const FLASH = ['EECON1', (v) => (v & 0x80) && (v & 0x03), 'flash', 'the program memory\'s access (EECON1\'s RD and WR with EEPGD 1) is not emulated: nothing is read or written'];
const COMPARATORS = [
  ['CMCON', (v) => (v & 0x07) !== 0x07, 'comparators', 'the comparators (CMCON\'s CM) are not emulated: their outputs stay 0'],
  ['CVRCON', (v) => v & 0x80, 'reference', 'the comparators\' voltage reference (CVRCON\'s CVREN) is not emulated'],
];
const F88 = [
  ['SSPCON', (v) => v & 0x20, 'ssp', 'the SSP (SSPCON\'s SSPEN: SPI, and I2C as a slave) is not emulated: RB1, RB2, RB4 and RB5 stay ports'],
  ['OSCTUNE', (v) => v & 0x3f, 'osctune', 'the internal oscillator\'s tuning (OSCTUNE) is not emulated: it stays at its calibrated frequency'],
];
// (the value of the factory's word is the calibrated one, whatever it is)
const F675 = [['OSCCAL', (v, { cpu, device }) => (v & 0xfc) !== (cpu.prog[device.flashWords - 1] & 0xfc), 'osccal', 'the internal oscillator\'s calibration (OSCCAL) is not emulated: it stays at 4 MHz']];
const F684 = [
  ['PCON', (v) => v & 0x20, 'ulpwu', 'the ultra low-power wake-up (PCON\'s ULPWUE) is not emulated: RA0 is not discharged'],
  ['CMCON1', (v) => v & 0x01, 'c2sync', 'comparator C2\'s output in step with Timer1 (CMCON1\'s C2SYNC) is not emulated: it changes at once'],
  ['ECCPAS', (v) => v & 0xf0, 'eccpas', 'the PWM\'s automatic shutdown (ECCPAS) is not emulated: the PWM goes on'],
];
const omitted = ({ eeprom, comparators, mssp, names }) => [...('ECCPAS' in names ? F684 : []), ...(eeprom.selects ? [FLASH] : []), ...(comparators ? [] : COMPARATORS), ...(mssp ? [] : F88), ...F675].filter(([reg]) => reg in names);

/** The registers of `mcu` (a Pic16Mcu, its peripherals made) watched, each write then stored as before. */
export function watchOmitted(mcu) {
  const { cpu, regs } = mcu;
  for (const [name, on, key, text] of [...omitted(mcu.device), timer1(mcu.device.timer1.crystal)]) {
    const a = regs[name], own = cpu.writeHooks[a];
    cpu.writeHooks[a] = (v, old) => {
      if (on(v, mcu)) cpu.say('warning', text, `omits-${key}`);
      return own?.(v, old);
    };
  }
}
