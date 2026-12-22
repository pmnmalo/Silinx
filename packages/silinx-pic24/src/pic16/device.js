// silinx-pic24 - the PIC16F877A's memory map (#5506): its program memory, its register file's four banks with their
// registers seen from more than one, each special function register's reset values and writable bits. From the
// PIC16F87XA's data sheet (DS39582C): figures 2-1 and 2-3, table 2-1, table 14-6 and each register's own figure.
//
// An unknown value ('x' in the data sheet: the RAM, TMR0, the ports' latches after a power-on) is 0 here.

/** The program memory's words, 14 bits each (figure 2-1), and an erased one. */
export const FLASH_WORDS = 0x2000;
export const ERASED = 0x3fff;
/** The word addresses past it that a .hex holds: the ID locations (section 14.17), the configuration word (14.1), the
 *  data EEPROM's bytes, one a word (DS39589C sections 2.1 and 4.0). */
export const ID_BASE = 0x2000, CONFIG_ADDR = 0x2007, EEPROM_BASE = 0x2100, EEPROM_BYTES = 256;
/** The interrupts' vector (section 14.11). */
export const VECTOR = 0x0004;

/** The core's registers, at their first address (table 2-1). */
export const REG = {
  INDF: 0x00, PCL: 0x02, STATUS: 0x03, FSR: 0x04, PCLATH: 0x0a, INTCON: 0x0b, PIR1: 0x0c, PIR2: 0x0d,
  OPTION_REG: 0x81, PIE1: 0x8c, PIE2: 0x8d, PCON: 0x8e,
};

// STATUS's bits (register 2-1), INTCON's (register 2-3; its enables 3 bits above their flags), PCON's (register 2-8)
export const C = 0x01, DC = 0x02, Z = 0x04, PD = 0x08, TO = 0x10, RP = 0x60, IRP = 0x80;
export const GIE = 0x80, PEIE = 0x40, INTCON_FLAGS = 0x07;
export const BOR = 0x01;

// the special function registers: [address, name, its value after a power-on or a brown-out, its writable bits, the
// bits another reset (MCLR, the watchdog) leaves unchanged: table 14-6's 'u']. STATUS's, PCON's and PCL's are the
// core's (table 14-5).
const SFRS = [
  [0x01, 'TMR0', 0x00, 0xff, 0xff],
  [0x02, 'PCL', 0x00, 0xff, 0],
  [0x03, 'STATUS', 0x18, 0xe7, 0xff],
  [0x04, 'FSR', 0x00, 0xff, 0xff],
  [0x05, 'PORTA', 0x00, 0x3f, 0x10],
  [0x06, 'PORTB', 0x00, 0xff, 0xff],
  [0x07, 'PORTC', 0x00, 0xff, 0xff],
  [0x08, 'PORTD', 0x00, 0xff, 0xff],
  [0x09, 'PORTE', 0x00, 0x07, 0x07],
  [0x0a, 'PCLATH', 0x00, 0x1f, 0],
  [0x0b, 'INTCON', 0x00, 0xff, 0x01],
  [0x0c, 'PIR1', 0x00, 0xcf, 0],       // (RCIF and TXIF read-only)
  [0x0d, 'PIR2', 0x00, 0x59, 0],
  [0x0e, 'TMR1L', 0x00, 0xff, 0xff],
  [0x0f, 'TMR1H', 0x00, 0xff, 0xff],
  [0x10, 'T1CON', 0x00, 0x3f, 0x3f],
  [0x11, 'TMR2', 0x00, 0xff, 0],
  [0x12, 'T2CON', 0x00, 0x7f, 0],
  [0x13, 'SSPBUF', 0x00, 0xff, 0xff],
  [0x14, 'SSPCON', 0x00, 0xff, 0],
  [0x15, 'CCPR1L', 0x00, 0xff, 0xff],
  [0x16, 'CCPR1H', 0x00, 0xff, 0xff],
  [0x17, 'CCP1CON', 0x00, 0x3f, 0],
  [0x18, 'RCSTA', 0x00, 0xf8, 0],      // (FERR, OERR and RX9D read-only)
  [0x19, 'TXREG', 0x00, 0xff, 0],
  [0x1a, 'RCREG', 0x00, 0x00, 0],
  [0x1b, 'CCPR2L', 0x00, 0xff, 0xff],
  [0x1c, 'CCPR2H', 0x00, 0xff, 0xff],
  [0x1d, 'CCP2CON', 0x00, 0x3f, 0],
  [0x1e, 'ADRESH', 0x00, 0xff, 0xff],
  [0x1f, 'ADCON0', 0x00, 0xfd, 0],
  [0x81, 'OPTION_REG', 0xff, 0xff, 0],
  [0x85, 'TRISA', 0x3f, 0x3f, 0],
  [0x86, 'TRISB', 0xff, 0xff, 0],
  [0x87, 'TRISC', 0xff, 0xff, 0],
  [0x88, 'TRISD', 0xff, 0xff, 0],
  [0x89, 'TRISE', 0x07, 0x37, 0],      // (IBF and OBF read-only)
  [0x8c, 'PIE1', 0x00, 0xff, 0],
  [0x8d, 'PIE2', 0x00, 0x59, 0],
  [0x8e, 'PCON', 0x01, 0x03, 0xff],
  [0x91, 'SSPCON2', 0x00, 0xff, 0],
  [0x92, 'PR2', 0xff, 0xff, 0],
  [0x93, 'SSPADD', 0x00, 0xff, 0],
  [0x94, 'SSPSTAT', 0x00, 0xc0, 0],    // (SMP and CKE alone writable)
  [0x98, 'TXSTA', 0x02, 0xf5, 0],      // (TRMT read-only)
  [0x99, 'SPBRG', 0x00, 0xff, 0],
  [0x9c, 'CMCON', 0x07, 0x3f, 0],      // (C2OUT and C1OUT read-only)
  [0x9d, 'CVRCON', 0x00, 0xef, 0],
  [0x9e, 'ADRESL', 0x00, 0xff, 0xff],
  [0x9f, 'ADCON1', 0x00, 0xcf, 0],
  [0x10c, 'EEDATA', 0x00, 0xff, 0xff],
  [0x10d, 'EEADR', 0x00, 0xff, 0xff],
  [0x10e, 'EEDATH', 0x00, 0x3f, 0xff],
  [0x10f, 'EEADRH', 0x00, 0x1f, 0xff],
  [0x18c, 'EECON1', 0x00, 0x8f, 0x88],
  [0x18d, 'EECON2', 0x00, 0x00, 0],    // (not a physical register: it reads as 0)
];

// the general purpose registers, 368 bytes (figure 2-3); 0x70 to 0x7F are seen from every bank
const GPR = [[0x20, 0x7f], [0xa0, 0xef], [0x110, 0x16f], [0x190, 0x1ef]];
// the registers seen from every bank, and those of banks 0 and 1 seen from 2 and 3
const EVERY_BANK = [0x02, 0x03, 0x04, 0x0a, 0x0b], TWO_BANKS = [0x01, 0x06, 0x81, 0x86];

/** An address that holds nothing: it reads as 0, a write to it is lost. INDF's own address is one too (section 2.5). */
export const NOWHERE = -1;

/** The PIC16F877A: its register file (map: the 512 addresses, each the first address of what it holds, or NOWHERE;
 *  sfrs: the special function registers' addresses; por, writable, kept: SFRS' columns by address; names: a register's
 *  address by its name). */
export const PIC16F877A = (() => {
  const map = new Int16Array(0x200).fill(NOWHERE), writable = new Uint8Array(0x200), por = new Uint8Array(0x200);
  const kept = new Uint8Array(0x200), names = {};
  for (const [lo, hi] of GPR) for (let a = lo; a <= hi; a++) { map[a] = a; writable[a] = 0xff; }
  for (const [a, name, v, w, k] of SFRS) { map[a] = a; por[a] = v; writable[a] = w; kept[a] = k; names[name] = a; }
  for (const a of EVERY_BANK) for (let b = 1; b < 4; b++) map[a + 0x80 * b] = a;
  for (const a of TWO_BANKS) map[a + 0x100] = a;
  for (let a = 0x70; a <= 0x7f; a++) for (let b = 1; b < 4; b++) map[a + 0x80 * b] = a;
  return { name: 'PIC16F877A', map, sfrs: SFRS.map(([a]) => a), por, writable, kept, names };
})();
