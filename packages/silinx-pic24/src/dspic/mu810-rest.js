// silinx-pic24/dspic - the dsPIC33EP512MU810's peripherals that are not emulated (#5506; DS70616G's register maps, 4-9 to 4-51): each with the
// register and the bits that turn it on, so that a program that uses one is told, once.
// { at, mask: its enable's bits, off: their value while it is off (0), reset: the register's (0), clear: bits put back to 0 (a request that
// nothing would end), name }

const each = (n, at, step, mask, name) => Array.from({ length: n }, (_, i) => ({ at: at + i * step, mask, name: name(i + 1) }));

export const NOT_EMULATED = [
  ...each(16, 0x0140, 8, 0x0007, (n) => `IC${n}CON1's ICM, input capture ${n}`),
  ...each(16, 0x0900, 0xa, 0x0007, (n) => `OC${n}CON1's OCM, output compare ${n}`),
  { at: 0x0c00, mask: 0x8000, name: 'PTCON\'s PTEN, the motor control PWM' },
  { at: 0x01c0, mask: 0x8000, name: 'QEI1CON\'s QEIEN, quadrature encoder 1' },
  { at: 0x05c0, mask: 0x8000, name: 'QEI2CON\'s QEIEN, quadrature encoder 2' },
  { at: 0x0206, mask: 0x8000, reset: 0x1000, name: 'I2C1CON\'s I2CEN, I2C1' },
  { at: 0x0216, mask: 0x8000, reset: 0x1000, name: 'I2C2CON\'s I2CEN, I2C2' },
  ...[0x0240, 0x0260, 0x02a0, 0x02c0].map((at, i) => ({ at, mask: 0x8000, name: `SPI${i + 1}STAT's SPIEN, SPI${i + 1}` })),
  { at: 0x0320, mask: 0x8000, name: 'AD1CON1\'s ADON, A/D converter 1' },
  { at: 0x0360, mask: 0x8000, name: 'AD2CON1\'s ADON, A/D converter 2' },
  { at: 0x0280, mask: 0x8000, name: 'DCICON1\'s DCIEN, the data converter interface' },
  { at: 0x0490, mask: 0x0001, name: 'U1PWRC\'s USBPWR, the USB' },
  { at: 0x0400, mask: 0x0700, off: 0x0400, reset: 0x0480, name: 'C1CTRL1\'s REQOP, CAN 1' },
  { at: 0x0500, mask: 0x0700, off: 0x0400, reset: 0x0480, name: 'C2CTRL1\'s REQOP, CAN 2' },
  { at: 0x0600, mask: 0x8000, name: 'PMCON\'s PMPEN, the parallel master port' },
  { at: 0x0640, mask: 0x8000, name: 'CRCCON1\'s CRCEN, the CRC generator' },
  { at: 0x0626, mask: 0x8000, name: 'RCFGCAL\'s RTCEN, the real-time clock' },
  { at: 0x074e, mask: 0x8000, name: 'REFOCON\'s ROON, the reference clock output' },
  { at: 0x0758, mask: 0x8000, name: 'ACLKCON3\'s ENAPLL, the auxiliary PLL' },
  { at: 0x0728, mask: 0x8000, clear: 0x8000, name: 'NVMCON\'s WR, the program\'s writes to the flash' },
  ...each(3, 0x0a84, 8, 0x8000, (n) => `CM${n}CON's CON, comparator ${n}`),
  ...Array.from({ length: 15 }, (_, i) => ({ at: 0x0b00 + 16 * i, mask: 0x8000, name: `DMA${i}CON's CHEN, DMA channel ${i}` })),
];
