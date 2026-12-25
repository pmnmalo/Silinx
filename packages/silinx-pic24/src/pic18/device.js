// silinx-pic24 - the PIC18's memory map (#5506): the PIC18F452's program memory, its register file, each special
// function register's reset values and writable bits, from the PIC18FXX2's data sheet (DS39564C): sections 4.1 and 4.9,
// tables 3-3, 4-1 and 4-2 and each register's own figure. A chip is a row of data, as the mid-range's (../pic16/device.js).
//
// An unknown value ('x' in the data sheet: the RAM, the ports' latches after a power-on) is 0 here.

/** An erased word of the program memory: a NOP. */
export const ERASED = 0xffff;
/** The byte addresses past the program memory that a table read and a .hex reach: the ID locations, the configuration
 *  registers, the device's ID (section 19.0), and the data EEPROM's bytes in a .hex (DS39576C). */
export const ID_BASE = 0x200000, CONFIG_BASE = 0x300000, DEVID_BASE = 0x3ffffe, EEPROM_BASE = 0xf00000;
/** The interrupts' vectors, the high priority's (and the only one with IPEN 0) and the low one's (section 8.0). */
export const VECTOR_HIGH = 0x0008, VECTOR_LOW = 0x0018;

// STATUS's bits (register 4-2), RCON's (register 4-3), STKPTR's (register 4-1), INTCON's (register 8-1)
export const C = 0x01, DC = 0x02, Z = 0x04, OV = 0x08, N = 0x10;
export const IPEN = 0x80, RI = 0x10, TO = 0x08, PD = 0x04, POR = 0x02, BOR = 0x01;
export const STKFUL = 0x80, STKUNF = 0x40;
export const GIEH = 0x80, GIEL = 0x40;

/** An address that holds nothing: it reads as 0, a write to it is lost. */
export const NOWHERE = -1;

// the special function registers: [address, name, its value after a power-on or a brown-out, its writable bits, the bits
// another reset (MCLR, the watchdog, RESET, the stack's) leaves unchanged: table 3-3's 'u']. RCON's and STKPTR's are the
// core's (table 3-2).
const F452_SFRS = [
  [0xfff, 'TOSU', 0x00, 0x1f, 0],
  [0xffe, 'TOSH', 0x00, 0xff, 0],
  [0xffd, 'TOSL', 0x00, 0xff, 0],
  [0xffc, 'STKPTR', 0x00, 0x1f, 0xc0],
  [0xffb, 'PCLATU', 0x00, 0x1f, 0],
  [0xffa, 'PCLATH', 0x00, 0xff, 0],
  [0xff9, 'PCL', 0x00, 0xfe, 0],
  [0xff8, 'TBLPTRU', 0x00, 0x3f, 0],
  [0xff7, 'TBLPTRH', 0x00, 0xff, 0],
  [0xff6, 'TBLPTRL', 0x00, 0xff, 0],
  [0xff5, 'TABLAT', 0x00, 0xff, 0],
  [0xff4, 'PRODH', 0x00, 0xff, 0xff],
  [0xff3, 'PRODL', 0x00, 0xff, 0xff],
  [0xff2, 'INTCON', 0x00, 0xff, 0x01],
  [0xff1, 'INTCON2', 0xf5, 0xf5, 0],
  [0xff0, 'INTCON3', 0xc0, 0xdb, 0],
  [0xfea, 'FSR0H', 0x00, 0x0f, 0x0f],
  [0xfe9, 'FSR0L', 0x00, 0xff, 0xff],
  [0xfe8, 'WREG', 0x00, 0xff, 0xff],
  [0xfe2, 'FSR1H', 0x00, 0x0f, 0x0f],
  [0xfe1, 'FSR1L', 0x00, 0xff, 0xff],
  [0xfe0, 'BSR', 0x00, 0x0f, 0],
  [0xfda, 'FSR2H', 0x00, 0x0f, 0x0f],
  [0xfd9, 'FSR2L', 0x00, 0xff, 0xff],
  [0xfd8, 'STATUS', 0x00, 0x1f, 0x1f],
  [0xfd7, 'TMR0H', 0x00, 0xff, 0xff],
  [0xfd6, 'TMR0L', 0x00, 0xff, 0xff],
  [0xfd5, 'T0CON', 0xff, 0xff, 0],
  [0xfd3, 'OSCCON', 0x00, 0x01, 0],
  [0xfd2, 'LVDCON', 0x05, 0x1f, 0],    // (IRVST read-only)
  [0xfd1, 'WDTCON', 0x00, 0x01, 0],
  [0xfd0, 'RCON', 0x1c, 0x93, 0x1f],   // (TO and PD read-only)
  [0xfcf, 'TMR1H', 0x00, 0xff, 0xff],
  [0xfce, 'TMR1L', 0x00, 0xff, 0xff],
  [0xfcd, 'T1CON', 0x00, 0xbf, 0xbf],
  [0xfcc, 'TMR2', 0x00, 0xff, 0],
  [0xfcb, 'PR2', 0xff, 0xff, 0],
  [0xfca, 'T2CON', 0x00, 0x7f, 0],
  [0xfc9, 'SSPBUF', 0x00, 0xff, 0xff],
  [0xfc8, 'SSPADD', 0x00, 0xff, 0],
  [0xfc7, 'SSPSTAT', 0x00, 0xc0, 0],   // (SMP and CKE alone writable)
  [0xfc6, 'SSPCON1', 0x00, 0xff, 0],
  [0xfc5, 'SSPCON2', 0x00, 0xff, 0],
  [0xfc4, 'ADRESH', 0x00, 0xff, 0xff],
  [0xfc3, 'ADRESL', 0x00, 0xff, 0xff],
  [0xfc2, 'ADCON0', 0x00, 0xfd, 0],
  [0xfc1, 'ADCON1', 0x00, 0xcf, 0],
  [0xfbf, 'CCPR1H', 0x00, 0xff, 0xff],
  [0xfbe, 'CCPR1L', 0x00, 0xff, 0xff],
  [0xfbd, 'CCP1CON', 0x00, 0x3f, 0],
  [0xfbc, 'CCPR2H', 0x00, 0xff, 0xff],
  [0xfbb, 'CCPR2L', 0x00, 0xff, 0xff],
  [0xfba, 'CCP2CON', 0x00, 0x3f, 0],
  [0xfb3, 'TMR3H', 0x00, 0xff, 0xff],
  [0xfb2, 'TMR3L', 0x00, 0xff, 0xff],
  [0xfb1, 'T3CON', 0x00, 0xff, 0xff],
  [0xfaf, 'SPBRG', 0x00, 0xff, 0],
  [0xfae, 'RCREG', 0x00, 0x00, 0],
  [0xfad, 'TXREG', 0x00, 0xff, 0],
  [0xfac, 'TXSTA', 0x02, 0xf5, 0],     // (TRMT read-only)
  [0xfab, 'RCSTA', 0x00, 0xf8, 0],     // (FERR, OERR and RX9D read-only)
  [0xfa9, 'EEADR', 0x00, 0xff, 0],
  [0xfa8, 'EEDATA', 0x00, 0xff, 0],
  [0xfa7, 'EECON2', 0x00, 0x00, 0],    // (not a physical register: it reads as 0)
  [0xfa6, 'EECON1', 0x00, 0xdf, 0xc8],
  [0xfa2, 'IPR2', 0x1f, 0x1f, 0],
  [0xfa1, 'PIR2', 0x00, 0x1f, 0],
  [0xfa0, 'PIE2', 0x00, 0x1f, 0],
  [0xf9f, 'IPR1', 0xff, 0xff, 0],
  [0xf9e, 'PIR1', 0x00, 0xcf, 0],      // (RCIF and TXIF read-only)
  [0xf9d, 'PIE1', 0x00, 0xff, 0],
  [0xf96, 'TRISE', 0x07, 0x37, 0],     // (IBF and OBF read-only)
  [0xf95, 'TRISD', 0xff, 0xff, 0],
  [0xf94, 'TRISC', 0xff, 0xff, 0],
  [0xf93, 'TRISB', 0xff, 0xff, 0],
  [0xf92, 'TRISA', 0x7f, 0x7f, 0],
  [0xf8d, 'LATE', 0x00, 0x07, 0x07],
  [0xf8c, 'LATD', 0x00, 0xff, 0xff],
  [0xf8b, 'LATC', 0x00, 0xff, 0xff],
  [0xf8a, 'LATB', 0x00, 0xff, 0xff],
  [0xf89, 'LATA', 0x00, 0x7f, 0x7f],
  [0xf84, 'PORTE', 0x00, 0x07, 0],
  [0xf83, 'PORTD', 0x00, 0xff, 0xff],
  [0xf82, 'PORTC', 0x00, 0xff, 0xff],
  [0xf81, 'PORTB', 0x00, 0xff, 0xff],
  [0xf80, 'PORTA', 0x00, 0x7f, 0x50],
];

/** Each FSR's five registers that are no memory: an address -> [FSRnL's address, what an access does to it] (section
 *  4.12). FSRnH is the address after FSRnL's. */
export const INDIRECT = {};
for (const [n, low] of [0xfe9, 0xfe1, 0xfd9].entries()) {
  ['INDF', 'POSTINC', 'POSTDEC', 'PREINC', 'PLUSW'].forEach((kind, i) => { INDIRECT[low + 6 - i] = [low, kind, `${kind}${n}`]; });
}

/** A chip: its register file (map: the 4096 addresses, each its own or NOWHERE; sfrs: the special function registers'
 *  addresses; por, writable, kept: its rows' columns by address; names: a register's address by its name), flashBytes,
 *  ramBytes (from bank 0 up), eepromBytes, devid (DEVID2:DEVID1, the revision's 5 bits 0), and where its peripherals are:
 *  ports (how many pins each has), openDrain (its pin whose 1 is released), lvpPin (low-voltage programming's), analogPins
 *  (AN0 up), timer0 (its clock's pin), timer1 (its clock's, its crystal's other one), ccps, usart (its pins). */
function chip(name, { sfrs, ramBytes, ...rest }) {
  const map = new Int16Array(0x1000).fill(NOWHERE), writable = new Uint8Array(0x1000), por = new Uint8Array(0x1000);
  const kept = new Uint8Array(0x1000), names = {};
  for (let a = 0; a < ramBytes; a++) { map[a] = a; writable[a] = 0xff; }
  for (const [a, reg, v, w, k] of sfrs) { map[a] = a; por[a] = v; writable[a] = w; kept[a] = k; names[reg] = a; }
  for (const [a, [, , reg]] of Object.entries(INDIRECT)) names[reg] = +a;
  return { name, ramBytes, ...rest, map, sfrs: sfrs.map(([a]) => a), por, writable, kept, names };
}

// (tables 1-3, 9-1 to 9-9 and 17-2; ../pic16/adc.js's kind of converter, ../pic16/eeprom.js's flag)
const F452_IO = {
  ports: { A: 7, B: 8, C: 8, D: 8, E: 3 }, openDrain: 'RA4', lvpPin: 'RB5', analogPins: ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2'],
  timer0: 'RA4', timer1: { clock: 'RC0', crystal: 'RC1' }, ccps: [{ n: 1, pin: 'RC2' }, { n: 2, pin: 'RC1' }], usart: { tx: 'RC6', rx: 'RC7' },
  adc: 'PCFG', eeprom: { flag: ['PIR2', 0x10], selects: 0xc0 },
};
export const PIC18F452 = chip('PIC18F452', { sfrs: F452_SFRS, ramBytes: 0x600, flashBytes: 0x8000, eepromBytes: 256, devid: 0x0420, ...F452_IO });
/** The special function registers' addresses by name (the core's own are every PIC18FXX2's). */
export const REG = PIC18F452.names;
