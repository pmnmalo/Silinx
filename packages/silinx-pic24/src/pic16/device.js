// silinx-pic24 - the mid-range PICs' memory maps (#5506, #10068), a chip a row: its program memory, its register file's
// four banks with their registers seen from more than one, each special function register's reset values and writable
// bits. The PIC16F877A's from the PIC16F87XA's data sheet (DS39582C): figures 2-1 and 2-3, table 2-1, table 14-6 and each
// register's own figure; the PIC16F627A's, PIC16F628A's and PIC16F648A's from theirs (DS40044, below), and the PIC16F88's
// (DS30487D, below); the PIC12F629's and PIC12F675's (DS41190G, below); the PIC16F630's and
// PIC16F676's (DS40039F, below); the PIC16F818's and PIC16F819's (DS39598F, below); the PIC16F684's (DS41202F, below).
//
// An unknown value ('x' in the data sheet: the RAM, TMR0, the ports' latches after a power-on) is 0 here.

/** An erased word of the program memory, 14 bits. */
export const ERASED = 0x3fff;
/** The word addresses past it that a .hex holds: the ID locations (section 14.17), the configuration word (14.1), the
 *  PIC16F88's second one (DS30487D register 15-2), the data EEPROM's bytes, one a word (DS39589C sections 2.1 and 4.0). */
export const ID_BASE = 0x2000, CONFIG_ADDR = 0x2007, CONFIG2_ADDR = 0x2008, EEPROM_BASE = 0x2100;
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
const F877A_SFRS = [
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
const F877A_GPR = [[0x20, 0x7f], [0xa0, 0xef], [0x110, 0x16f], [0x190, 0x1ef]];
// the registers seen from every bank, and those of banks 0 and 1 seen from 2 and 3
const EVERY_BANK = [0x02, 0x03, 0x04, 0x0a, 0x0b], TWO_BANKS = [0x01, 0x06, 0x81, 0x86];

/** An address that holds nothing: it reads as 0, a write to it is lost. INDF's own address is one too (section 2.5). */
export const NOWHERE = -1;

// The PIC16F627A, PIC16F628A and PIC16F648A (DS40044G tables 4-3 to 4-6; the bits another reset leaves: table
// 14-7, but RA4's, which it has as unknown and table 5-2 as unchanged).
const F62XA_SFRS = [
  [0x01, 'TMR0', 0x00, 0xff, 0xff],
  [0x02, 'PCL', 0x00, 0xff, 0],
  [0x03, 'STATUS', 0x18, 0xe7, 0xff],
  [0x04, 'FSR', 0x00, 0xff, 0xff],
  [0x05, 'PORTA', 0x00, 0xff, 0x10],
  [0x06, 'PORTB', 0x00, 0xff, 0xff],
  [0x0a, 'PCLATH', 0x00, 0x1f, 0],
  [0x0b, 'INTCON', 0x00, 0xff, 0x01],
  [0x0c, 'PIR1', 0x00, 0xc7, 0],       // (RCIF and TXIF read-only)
  [0x0e, 'TMR1L', 0x00, 0xff, 0xff],
  [0x0f, 'TMR1H', 0x00, 0xff, 0xff],
  [0x10, 'T1CON', 0x00, 0x3f, 0x3f],
  [0x11, 'TMR2', 0x00, 0xff, 0],
  [0x12, 'T2CON', 0x00, 0x7f, 0],
  [0x15, 'CCPR1L', 0x00, 0xff, 0xff],
  [0x16, 'CCPR1H', 0x00, 0xff, 0xff],
  [0x17, 'CCP1CON', 0x00, 0x3f, 0],
  [0x18, 'RCSTA', 0x00, 0xf8, 0],      // (FERR, OERR and RX9D read-only)
  [0x19, 'TXREG', 0x00, 0xff, 0],
  [0x1a, 'RCREG', 0x00, 0x00, 0],
  [0x1f, 'CMCON', 0x00, 0x3f, 0],      // (C2OUT and C1OUT read-only)
  [0x81, 'OPTION_REG', 0xff, 0xff, 0],
  [0x85, 'TRISA', 0xff, 0xdf, 0],      // (RA5 an input only)
  [0x86, 'TRISB', 0xff, 0xff, 0],
  [0x8c, 'PIE1', 0x00, 0xf7, 0],
  [0x8e, 'PCON', 0x09, 0x0b, 0x03],    // (OSCF 1 after any reset: the internal oscillator at 4 MHz)
  [0x92, 'PR2', 0xff, 0xff, 0],
  [0x98, 'TXSTA', 0x02, 0xf5, 0],      // (TRMT read-only)
  [0x99, 'SPBRG', 0x00, 0xff, 0],
  [0x9a, 'EEDATA', 0x00, 0xff, 0xff],
  [0x9b, 'EEADR', 0x00, 0xff, 0xff],
  [0x9c, 'EECON1', 0x00, 0x0f, 0x08],
  [0x9d, 'EECON2', 0x00, 0x00, 0],     // (not a physical register: it reads as 0)
  [0x9f, 'VRCON', 0x00, 0xef, 0],
];

// The PIC16F88 (DS30487D figure 2-3, table 2-1; the bits another reset leaves: table 15-4, where RA4 is 0). 0x18E and
// 0x18F, reserved ("maintain clear"), hold nothing here.
const F88_SFRS = [
  [0x01, 'TMR0', 0x00, 0xff, 0xff],
  [0x02, 'PCL', 0x00, 0xff, 0],
  [0x03, 'STATUS', 0x18, 0xe7, 0xff],
  [0x04, 'FSR', 0x00, 0xff, 0xff],
  [0x05, 'PORTA', 0x00, 0xff, 0xe0],
  [0x06, 'PORTB', 0x00, 0xff, 0x3f],
  [0x0a, 'PCLATH', 0x00, 0x1f, 0],
  [0x0b, 'INTCON', 0x00, 0xff, 0x01],
  [0x0c, 'PIR1', 0x00, 0x4f, 0],       // (RCIF and TXIF read-only)
  [0x0d, 'PIR2', 0x00, 0xd0, 0],
  [0x0e, 'TMR1L', 0x00, 0xff, 0xff],
  [0x0f, 'TMR1H', 0x00, 0xff, 0xff],
  [0x10, 'T1CON', 0x00, 0x3f, 0x7f],   // (T1RUN read-only)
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
  [0x1e, 'ADRESH', 0x00, 0xff, 0xff],
  [0x1f, 'ADCON0', 0x00, 0xfd, 0],
  [0x81, 'OPTION_REG', 0xff, 0xff, 0],
  [0x85, 'TRISA', 0xff, 0xdf, 0],      // (RA5 an input only)
  [0x86, 'TRISB', 0xff, 0xff, 0],
  [0x8c, 'PIE1', 0x00, 0x7f, 0],
  [0x8d, 'PIE2', 0x00, 0xd0, 0],
  [0x8e, 'PCON', 0x01, 0x03, 0xff],
  [0x8f, 'OSCCON', 0x00, 0x73, 0],     // (OSTS and IOFS the device's: clock.js)
  [0x90, 'OSCTUNE', 0x00, 0x3f, 0],
  [0x92, 'PR2', 0xff, 0xff, 0],
  [0x93, 'SSPADD', 0x00, 0xff, 0],
  [0x94, 'SSPSTAT', 0x00, 0xc0, 0],    // (SMP and CKE alone writable)
  [0x98, 'TXSTA', 0x02, 0xf5, 0],      // (TRMT read-only)
  [0x99, 'SPBRG', 0x00, 0xff, 0],
  [0x9b, 'ANSEL', 0x7f, 0x7f, 0],
  [0x9c, 'CMCON', 0x07, 0x3f, 0],      // (C2OUT and C1OUT read-only)
  [0x9d, 'CVRCON', 0x00, 0xef, 0],
  [0x9e, 'ADRESL', 0x00, 0xff, 0xff],
  [0x9f, 'ADCON1', 0x00, 0xf0, 0],
  [0x105, 'WDTCON', 0x08, 0x1f, 0],
  [0x10c, 'EEDATA', 0x00, 0xff, 0xff],
  [0x10d, 'EEADR', 0x00, 0xff, 0xff],
  [0x10e, 'EEDATH', 0x00, 0x3f, 0x3f],
  [0x10f, 'EEADRH', 0x00, 0x0f, 0x0f],
  [0x18c, 'EECON1', 0x00, 0x9f, 0x88],
  [0x18d, 'EECON2', 0x00, 0x00, 0],    // (not a physical register: it reads as 0)
];

// The PIC12F675 (DS41190G figure 2-2, table 2-1; the bits another reset leaves: table 9-7), and the PIC12F629, the same with no
// A/D converter. Two banks: the data sheet reserves RP1 and IRP, and what they would reach holds nothing here but the core's
// registers.
const F675_SFRS = [
  [0x01, 'TMR0', 0x00, 0xff, 0xff],
  [0x02, 'PCL', 0x00, 0xff, 0],
  [0x03, 'STATUS', 0x18, 0xe7, 0xff],
  [0x04, 'FSR', 0x00, 0xff, 0xff],
  [0x05, 'GPIO', 0x00, 0x3f, 0x3f],
  [0x0a, 'PCLATH', 0x00, 0x1f, 0],
  [0x0b, 'INTCON', 0x00, 0xff, 0x01],
  [0x0c, 'PIR1', 0x00, 0xc9, 0],
  [0x0e, 'TMR1L', 0x00, 0xff, 0xff],
  [0x0f, 'TMR1H', 0x00, 0xff, 0xff],
  [0x10, 'T1CON', 0x00, 0x7f, 0x7f],
  [0x19, 'CMCON', 0x00, 0x1f, 0],      // (COUT read-only)
  [0x1e, 'ADRESH', 0x00, 0xff, 0xff],
  [0x1f, 'ADCON0', 0x00, 0xcf, 0],
  [0x81, 'OPTION_REG', 0xff, 0xff, 0],
  [0x85, 'TRISIO', 0x3f, 0x37, 0],     // (GP3 an input only)
  [0x8c, 'PIE1', 0x00, 0xc9, 0],
  [0x8e, 'PCON', 0x01, 0x03, 0xff],
  [0x90, 'OSCCAL', 0x80, 0xfc, 0],
  [0x95, 'WPU', 0x37, 0x37, 0],
  [0x96, 'IOC', 0x00, 0x3f, 0],
  [0x99, 'VRCON', 0x00, 0xaf, 0],
  [0x9a, 'EEDATA', 0x00, 0xff, 0],
  [0x9b, 'EEADR', 0x00, 0x7f, 0],
  [0x9c, 'EECON1', 0x00, 0x0f, 0x08],
  [0x9d, 'EECON2', 0x00, 0x00, 0],     // (not a physical register: it reads as 0)
  [0x9e, 'ADRESL', 0x00, 0xff, 0xff],
  [0x9f, 'ANSEL', 0x0f, 0x7f, 0],
];
const WITH_ADC = ['ADRESH', 'ADCON0', 'ADRESL', 'ANSEL', 'ADCON1'];
const withoutAdc = (sfrs) => sfrs.filter(([, name]) => !WITH_ADC.includes(name)).map(([a, name, v, w, k]) => [a, name, v, name === 'PIR1' || name === 'PIE1' ? 0x89 : w, k]);
const F629_SFRS = withoutAdc(F675_SFRS);
// The PIC16F676 (DS40039F tables 2-1, 2-2 and 9-7) and the PIC16F630, with no A/D converter: the PIC12F675's registers but these. What
// table 2-1 calls EEDAT is EEDATA in the rest of the data sheet, and here.
const RENAMED = { GPIO: 'PORTA', TRISIO: 'TRISA', WPU: 'WPUA', IOC: 'IOCA' };
const F676_SFRS = [
  ...F675_SFRS.filter(([, name]) => name !== 'ANSEL' && name !== 'ADCON0').map(([a, name, ...rest]) => [a, RENAMED[name] ?? name, ...rest]),
  [0x07, 'PORTC', 0x00, 0x3f, 0x3f],
  [0x1f, 'ADCON0', 0x00, 0xdf, 0],
  [0x87, 'TRISC', 0x3f, 0x3f, 0],
  [0x91, 'ANSEL', 0xff, 0xff, 0],
  [0x9f, 'ADCON1', 0x00, 0x70, 0],
];

// The PIC16F818 and PIC16F819 (DS39598F figures 2-3 and 2-4, table 2-1; the bits another reset leaves: table 12-4): the PIC16F88's
// registers with no USART, comparators, ANSEL and WDTCON, and these. 0x18E and 0x18F, reserved ("maintain clear"), hold nothing here.
const NOT_F819 = ['RCSTA', 'TXREG', 'RCREG', 'TXSTA', 'SPBRG', 'CMCON', 'CVRCON', 'ANSEL', 'WDTCON'];
const F819_OWN = {
  PORTB: [0x00, 0xff, 0xff], PIR1: [0x00, 0x4f, 0], PIR2: [0x00, 0x10, 0], T1CON: [0x00, 0x3f, 0x3f], PIE1: [0x00, 0x4f, 0], PIE2: [0x00, 0x10, 0],
  OSCCON: [0x00, 0x70, 0], ADCON1: [0x00, 0xcf, 0], EEADRH: [0x00, 0x07, 0x07],   // (OSCCON's IOFS the device's: clock.js)
};
const F819_SFRS = F88_SFRS.filter(([, name]) => !NOT_F819.includes(name)).map(([a, name, ...rest]) => [a, name, ...(F819_OWN[name] ?? rest)]);

// The PIC16F684 (DS41202F tables 2-1, 2-2 and 12-4), two banks as the PIC16F676. What it calls EEDAT is EEDATA too here, as in the others.
const F684_SFRS = [
  [0x01, 'TMR0', 0x00, 0xff, 0xff],
  [0x02, 'PCL', 0x00, 0xff, 0],
  [0x03, 'STATUS', 0x18, 0xe7, 0xff],
  [0x04, 'FSR', 0x00, 0xff, 0xff],
  [0x05, 'PORTA', 0x00, 0x37, 0x28],   // (RA3 an input only)
  [0x07, 'PORTC', 0x00, 0x3f, 0x30],
  [0x0a, 'PCLATH', 0x00, 0x1f, 0],
  [0x0b, 'INTCON', 0x00, 0xff, 0],
  [0x0c, 'PIR1', 0x00, 0xff, 0],
  [0x0e, 'TMR1L', 0x00, 0xff, 0xff],
  [0x0f, 'TMR1H', 0x00, 0xff, 0xff],
  [0x10, 'T1CON', 0x00, 0xff, 0xff],
  [0x11, 'TMR2', 0x00, 0xff, 0],
  [0x12, 'T2CON', 0x00, 0x7f, 0],
  [0x13, 'CCPR1L', 0x00, 0xff, 0xff],
  [0x14, 'CCPR1H', 0x00, 0xff, 0xff],
  [0x15, 'CCP1CON', 0x00, 0xff, 0],
  [0x16, 'PWM1CON', 0x00, 0xff, 0],
  [0x17, 'ECCPAS', 0x00, 0xff, 0],
  [0x18, 'WDTCON', 0x08, 0x1f, 0],
  [0x19, 'CMCON0', 0x00, 0x3f, 0],     // (C2OUT and C1OUT read-only)
  [0x1a, 'CMCON1', 0x02, 0x03, 0],
  [0x1e, 'ADRESH', 0x00, 0xff, 0xff],
  [0x1f, 'ADCON0', 0x00, 0xdf, 0],
  [0x81, 'OPTION_REG', 0xff, 0xff, 0],
  [0x85, 'TRISA', 0x3f, 0x37, 0],
  [0x87, 'TRISC', 0x3f, 0x3f, 0],
  [0x8c, 'PIE1', 0x00, 0xff, 0],
  [0x8e, 'PCON', 0x11, 0x33, 0x13],    // (SBOREN 1 after a power-on)
  [0x8f, 'OSCCON', 0x60, 0x71, 0],     // (OSTS, HTS and LTS the device's: clock.js)
  [0x90, 'OSCTUNE', 0x00, 0x1f, 0x1f],
  [0x91, 'ANSEL', 0xff, 0xff, 0],
  [0x92, 'PR2', 0xff, 0xff, 0],
  [0x95, 'WPUA', 0x37, 0x37, 0],
  [0x96, 'IOCA', 0x00, 0x3f, 0],
  [0x99, 'VRCON', 0x00, 0xaf, 0],
  [0x9a, 'EEDATA', 0x00, 0xff, 0],
  [0x9b, 'EEADR', 0x00, 0xff, 0],
  [0x9c, 'EECON1', 0x00, 0x0f, 0x08],
  [0x9d, 'EECON2', 0x00, 0x00, 0],     // (not a physical register: it reads as 0)
  [0x9e, 'ADRESL', 0x00, 0xff, 0xff],
  [0x9f, 'ADCON1', 0x00, 0x70, 0],
];

/** What a port is called: its register, its TRIS, its pins' first letters. */
export const portNames = (p) => (p === 'GPIO' ? { port: 'GPIO', tris: 'TRISIO', pin: 'GP' } : { port: `PORT${p}`, tris: `TRIS${p}`, pin: `R${p}` });

/** A chip: its register file (map: the 512 addresses, each the first address of what it holds, or NOWHERE; sfrs: the
 *  special function registers' addresses; por, writable, kept: its rows' columns by address; names: a register's address
 *  by its name), flashWords (a power of two: the program counter wraps around them), eepromBytes, older (it has the older family's OPTION and TRIS), configuration (its
 *  configuration word's kind, config.js), lvpPin (low-voltage programming's), and where its peripherals are: ports (how
 *  many pins each has: portNames), openDrain (its pin whose 1 is released), inputOnly, analogPins, analogBy (the register that makes them
 *  analog), timer1 (its clock's pin, its crystal's other one), ccps (other: the pin its configuration word may give it), usart
 *  (its pins), adc (its references' field, null without one), mssp (whether it is emulated), comparators (their CMIF's
 *  register and bit, or one for each, their reference's register and the bit that puts it on RA2; null: not emulated), eeprom (its EEIF's
 *  register and bit, and EECON1's EEPGD, 0 where there is none), internalOscillator (what chooses its frequency, clock.js;
 *  null without one), wdt (its period's register, null: fixed; timeOut: then its typical value in ps, 18 ms without one), oscillatorPins (the clock's in and out), interruptPin (INT's),
 *  timer0 (its clock's pin), pulls (the port with the weak pull-ups and the change interrupt; by, change: the registers that
 *  choose their pins, null: all, and the port's 7 to 4), shared (the general purpose registers seen from every bank it has,
 *  `banks`), also (a register's second name), repeated (more of them seen from another bank: [the first, the last, the bank]), calibrated (its program memory's last word is the factory's: a RETLW with OSCCAL's value). */
function chip(name, { sfrs, gpr, banks = 4, shared = [0x70, 0x7f], repeated = [], also = {}, calibrated = false, ...rest }) {
  const map = new Int16Array(0x200).fill(NOWHERE), writable = new Uint8Array(0x200), por = new Uint8Array(0x200);
  const kept = new Uint8Array(0x200), names = {};
  for (const [lo, hi] of gpr) for (let a = lo; a <= hi; a++) { map[a] = a; writable[a] = 0xff; }
  for (const [a, reg, v, w, k] of sfrs) { map[a] = a; por[a] = v; writable[a] = w; kept[a] = k; names[reg] = a; }
  for (const [second, reg] of Object.entries(also)) names[second] = names[reg];
  for (const a of EVERY_BANK) for (let b = 1; b < 4; b++) map[a + 0x80 * b] = a;
  if (banks === 4) for (const a of TWO_BANKS) map[a + 0x100] = a;
  for (let a = shared[0]; a <= shared[1]; a++) for (let b = 1; b < banks; b++) map[a + 0x80 * b] = a;
  for (const [lo, hi, bank] of repeated) for (let a = lo; a <= hi; a++) map[a + 0x80 * bank] = a;
  return { name, ...rest, banks, shared, calibrated, map, sfrs: sfrs.map(([a]) => a), por, writable, kept, names };
}

// (where the pull-ups, INT, Timer0's clock and the oscillator are on the chips with a PORTB)
const PORTB_IO = { interruptPin: 'RB0', timer0: 'RA4', pulls: { port: 'B', by: null, change: null }, oscillatorPins: { in: 'RA7', out: 'RA6' } };
const F877A_IO = {
  ...PORTB_IO,
  ports: { A: 6, B: 8, C: 8, D: 8, E: 3 }, openDrain: 'RA4', inputOnly: null, analogBy: 'ADCON1',
  analogPins: ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2'],
  timer1: { clock: 'RC0', crystal: 'RC1' }, ccps: [{ n: 1, pin: 'RC2' }, { n: 2, pin: 'RC1' }], usart: { tx: 'RC6', rx: 'RC7' },
  adc: 'PCFG', mssp: true, comparators: null, eeprom: { flag: ['PIR2', 0x10], selects: 0x80 }, internalOscillator: null, wdt: null,
};
// (DS40044G tables 5-1 and 5-3, register 10-1, section 7.2)
const F62XA_IO = {
  ...PORTB_IO,
  ports: { A: 8, B: 8 }, openDrain: 'RA4', inputOnly: 'RA5', analogBy: 'CMCON', analogPins: ['RA0', 'RA1', 'RA2', 'RA3'],
  timer1: { clock: 'RB6', crystal: 'RB7' }, ccps: [{ n: 1, pin: 'RB3' }], usart: { tx: 'RB2', rx: 'RB1' },
  adc: null, mssp: false, comparators: { flag: ['PIR1', 0x40], reference: 'VRCON', output: 'VROE' }, eeprom: { flag: ['PIR1', 0x80], selects: 0 },
  internalOscillator: 'PCON', wdt: null,
};
// (DS30487D tables 5-1 and 5-3, registers 12-1, 12-3 and 15-1, section 7.6: RA4 a full CMOS output, CCP1 on RB0 or RB3)
const F88_IO = {
  ...PORTB_IO,
  ports: { A: 8, B: 8 }, openDrain: null, inputOnly: 'RA5', analogBy: 'ANSEL', analogPins: ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RB6', 'RB7'],
  timer1: { clock: 'RB6', crystal: 'RB7' }, ccps: [{ n: 1, pin: 'RB0', other: 'RB3' }], usart: { tx: 'RB5', rx: 'RB2' },
  adc: 'VCFG', mssp: false, comparators: { flag: ['PIR2', 0x40], reference: 'CVRCON', output: 'CVROE' }, eeprom: { flag: ['PIR2', 0x10], selects: 0x80 },
  internalOscillator: 'OSCCON', wdt: 'WDTCON',
};
// (DS39598F tables 5-1 and 5-3, registers 7-1 and 12-1, table 15-3: 31; no USART, no comparators)
const F819_IO = {
  ...PORTB_IO,
  ports: { A: 8, B: 8 }, openDrain: null, inputOnly: 'RA5', analogBy: 'ADCON1', analogPins: ['RA0', 'RA1', 'RA2', 'RA3', 'RA4'],
  timer1: { clock: 'RB6', crystal: 'RB7' }, ccps: [{ n: 1, pin: 'RB2', other: 'RB3' }], usart: null,
  adc: 'PCFG', mssp: false, comparators: null, eeprom: { flag: ['PIR2', 0x10], selects: 0x80 },
  internalOscillator: 'OSCCON', wdt: null, timeOut: 16e9,
};
// (DS41190G table 1-1, registers 3-3, 3-4 and 5-1, section 3.3: T1G gates Timer1; its oscillator only on the internal clock)
const F675_IO = {
  ports: { GPIO: 6 }, openDrain: null, inputOnly: 'GP3', interruptPin: 'GP2', timer0: 'GP2', pulls: { port: 'GPIO', by: 'WPU', change: 'IOC' },
  oscillatorPins: { in: 'GP5', out: 'GP4' }, timer1: { clock: 'GP5', crystal: 'GP4', gate: 'GP4', internalOnly: true }, ccps: [], usart: null, mssp: false,
  comparators: { flag: ['PIR1', 0x08], reference: 'VRCON', output: null, single: true }, eeprom: { flag: ['PIR1', 0x80], selects: 0 },
  internalOscillator: 'OSCCAL', wdt: null, timeOut: 17e9,
};
// (DS40039F registers 3-3, 3-4 and 5-1, sections 3.2.3 and 3.3: the PIC12F675's on PORTA, AN4 to AN7 on RC0 to RC3)
const F676_IO = {
  ...F675_IO, ports: { A: 6, C: 6 }, inputOnly: 'RA3', interruptPin: 'RA2', timer0: 'RA2', pulls: { port: 'A', by: 'WPUA', change: 'IOCA' },
  oscillatorPins: { in: 'RA5', out: 'RA4' }, timer1: { clock: 'RA5', crystal: 'RA4', gate: 'RA4', internalOnly: true },
};
// (DS41202F tables 1-1 and 15-4, registers 4-4, 4-5 and 6-1, section 12.6: the PIC16F676's ports, its watchdog on the 31 kHz clock)
const F684_IO = {
  ...F676_IO, ccps: [{ n: 1, pin: 'RC5', enhanced: true }], eeprom: { flag: ['PIR1', 0x80], selects: 0 },
  comparators: { flag: ['PIR1', 0x08, 0x10], reference: 'VRCON', output: null, control: 'CMCON0' },
  internalOscillator: 'HFINTOSC', wdt: 'WDTCON', wdtClock: 31e3,
};
const F62XA = { sfrs: F62XA_SFRS, configuration: 'F62XA', older: true, lvpPin: 'RB4', ...F62XA_IO };
export const PIC16F877A = chip('PIC16F877A', { sfrs: F877A_SFRS, gpr: F877A_GPR, flashWords: 0x2000, eepromBytes: 256, configuration: 'F87XA', lvpPin: 'RB3', ...F877A_IO });
// (tables 1-1 and 4-2: 224 bytes of RAM, the PIC16F648A's 256)
export const PIC16F627A = chip('PIC16F627A', { ...F62XA, gpr: [[0x20, 0x7f], [0xa0, 0xef], [0x120, 0x14f]], flashWords: 0x400, eepromBytes: 128 });
export const PIC16F628A = chip('PIC16F628A', { ...F62XA, gpr: [[0x20, 0x7f], [0xa0, 0xef], [0x120, 0x14f]], flashWords: 0x800, eepromBytes: 128 });
export const PIC16F648A = chip('PIC16F648A', { ...F62XA, gpr: [[0x20, 0x7f], [0xa0, 0xef], [0x120, 0x16f]], flashWords: 0x1000, eepromBytes: 256 });
// (table 1-1: 368 bytes of RAM, where the PIC16F877A has its own)
export const PIC16F88 = chip('PIC16F88', { sfrs: F88_SFRS, gpr: F877A_GPR, flashWords: 0x1000, eepromBytes: 256, configuration: 'F88', lvpPin: 'RB3', ...F88_IO });
// (table 1-1: 64 bytes of RAM, the same in both banks)
const SMALL = { gpr: [[0x20, 0x5f]], banks: 2, shared: [0x20, 0x5f], calibrated: true, flashWords: 0x400, eepromBytes: 128, lvpPin: null };
// (both names are in the PIC16F630's and PIC16F676's data sheet)
const EEDAT = { EEDAT: 'EEDATA' };
const F675 = { ...F675_IO, ...SMALL }, F676 = { ...F676_IO, ...SMALL };
export const PIC12F629 = chip('PIC12F629', { ...F675, sfrs: F629_SFRS, configuration: 'F629', analogBy: 'CMCON', analogPins: ['GP0', 'GP1'], adc: null });
export const PIC12F675 = chip('PIC12F675', { ...F675, sfrs: F675_SFRS, configuration: 'F675', analogBy: 'ANSEL', analogPins: ['GP0', 'GP1', 'GP2', 'GP4'], adc: 'ANSEL' });
export const PIC16F630 = chip('PIC16F630', { ...F676, sfrs: withoutAdc(F676_SFRS), also: EEDAT, configuration: 'F630', analogBy: 'CMCON', analogPins: ['RA0', 'RA1'], adc: null });
export const PIC16F676 = chip('PIC16F676', { ...F676, sfrs: F676_SFRS, also: EEDAT, configuration: 'F676', analogBy: 'ANSEL', analogPins: ['RA0', 'RA1', 'RA2', 'RA4', 'RC0', 'RC1', 'RC2', 'RC3'], adc: 'ANSEL' });
// (figure 2-3: 128 bytes, banks 2 and 3 bank 0's again; figure 2-4: 256, bank 3 bank 0's again)
const F819 = { sfrs: F819_SFRS, lvpPin: 'RB3', ...F819_IO };
export const PIC16F818 = chip('PIC16F818', { ...F819, configuration: 'F818', gpr: [[0x20, 0x7f], [0xa0, 0xbf]], shared: [0x40, 0x7f], repeated: [[0x20, 0x3f, 2], [0x20, 0x3f, 3]], flashWords: 0x400, eepromBytes: 128 });
export const PIC16F819 = chip('PIC16F819', { ...F819, configuration: 'F819', gpr: [[0x20, 0x7f], [0xa0, 0xef], [0x120, 0x16f]], repeated: [[0x20, 0x6f, 3]], flashWords: 0x800, eepromBytes: 256 });
// (figure 2-2: 128 bytes)
export const PIC16F684 = chip('PIC16F684', { ...F684_IO, sfrs: F684_SFRS, also: EEDAT, configuration: 'F684', gpr: [[0x20, 0x7f], [0xa0, 0xbf]], banks: 2, flashWords: 0x800, eepromBytes: 256, lvpPin: null,
  analogBy: 'ANSEL', analogPins: PIC16F676.analogPins, adc: 'ANSEL' });
