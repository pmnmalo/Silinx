// silinx-pic24 - what a mid-range PIC's program uses that is not emulated (Silinx's #5499), said once: the PIC16F877A's
// program memory's access, comparators and their reference; Timer1's own crystal on a board with none.
// (The Parallel Slave Port: ports.js; the USART's synchronous modes: usart.js; the MSSP's SPI and
// I2C slave modes: mssp.js; the CCP modules' capture and compare: ccp.js.)

// each: its register, whether a value written turns it on (Timer1's crystal: when Timer1 is on and counts it), what is said
const timer1 = (pin) => ['T1CON', (v, mcu) => (v & 0x0b) === 0x0b && !mcu.timer1.hz, 't1osc', `Timer1's own crystal (T1CON's T1OSCEN) is not emulated: its clock is ${pin}'s level, given from outside`];
const F877A = [
  ['EECON1', (v) => (v & 0x80) && (v & 0x03), 'flash', 'the program memory\'s access (EECON1\'s RD and WR with EEPGD 1) is not emulated: nothing is read or written'],
  ['CMCON', (v) => (v & 0x07) !== 0x07, 'comparators', 'the comparators (CMCON\'s CM) are not emulated: their outputs stay 0'],
  ['CVRCON', (v) => v & 0x80, 'reference', 'the comparators\' voltage reference (CVRCON\'s CVREN) is not emulated'],
];

/** The registers of `mcu` (a Pic16Mcu, its peripherals made) watched, each write then stored as before. */
export function watchOmitted(mcu) {
  const { cpu, regs } = mcu;
  for (const [name, on, key, text] of [...(mcu.device.comparators ? [] : F877A), timer1(mcu.device.timer1.crystal)]) {
    const a = regs[name], own = cpu.writeHooks[a];
    cpu.writeHooks[a] = (v, old) => {
      if (on(v, mcu)) cpu.say('warning', text, `omits-${key}`);
      return own?.(v, old);
    };
  }
}
