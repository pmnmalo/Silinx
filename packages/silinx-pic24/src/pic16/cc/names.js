// silinx-pic24/pic16-cc - a chip's names in C (#10325), <xc.h>'s: its registers' bits and fields, and its configuration's
// settings. The registers and their addresses are the emulator's (../device.js); the bits' names are the data sheets'
// (DS39582B table 2-1; DS40044G tables 4-3 to 4-6; DS30487D and DS41190G tables 2-1; DS40039F tables 2-1 and 2-2; DS39598F table 2-1; DS41202F tables 2-1 and 2-2), each register's from bit 7 to bit 0. A name the data sheet writes with a
// bar over it has an n before it in C (nRBPU), and GO/DONE is GO_nDONE or GO; those whose C name is not known (D/A, R/W:
// '?') are left out, so an error says the register's others.
//
// The names that are not the data sheet's own, each with the public page that shows it in a C program (read in 2026; none
// is from a compiler's file). A wrong one is corrected here alone.
//   GO_nDONE                                  electrosome.com/?p=11418; ee-diary.net, "ADC example code for PIC16F877A"
//   nRBPU                                     medium.com/jungletronics, "PIC 16 - 7 awesome MPLAB X projects" (a search's extract)
//   GO, nT1SYNC, nTO, nPD, nPOR, nBOR         no page found: the n of the two above
//   FOSC = HS; WDTE, PWRTE, BOREN = ON, OFF;
//   LVP, CPD, CP = OFF; WRT = OFF             the two pages of GO_nDONE; circuitdigest.com, "PIC microcontroller timer tutorial"
//   FOSC = INTOSCIO, MCLRE = OFF              Microchip's forum, topic t339828 (a user's program for a PIC16F628A)
//   the PIC16F88's FOSC = INTOSCIO, WDTE, PWRTE, BOREN, LVP, CPD, CP, WRT, OSCCONbits.IRCF
//                                             facultyweb.cortland.edu, D. Armstead's "Laboratory 12" (a PIC16F88 in XC8)
//   CCPMX = RB0, RB3; IESO, FCMEN = ON, OFF   no page of a program found: the data sheet's names and pins
//   the PIC12F629's and PIC12F675's FOSC = INTRCIO; GP0, GP1, GP3 of GPIO
//                                             electro-tech-online.com, a thread on a LED and "PIC Base C 2" (a search's extracts)
//   their TRISIO, ANSEL, CMCON                is.muni.cz, PB171, "10 GPIO in C"
//   the PIC16F630's and PIC16F676's           no page looked for: the PIC12F675's settings, their data sheet's bits
//   the PIC16F818's and PIC16F819's FOSC = INTOSCIO, WDTE, BOREN, LVP, CCPMX = RB2
//                                             aki-technical.blogspot.com, "using internal rc oscillator of" (a PIC16F819; a search's extract)
//   the PIC16F684's                         no page of a program found: its data sheet's names (INTOSCIO too), ON and OFF as the others'
//   their other bits and settings             no page found: the data sheet's names, BOREN as the others'
//   FOSC = XT, LP; LVP, CPD, CP, MCLRE = ON   no page found: the data sheet's modes, and the others' ON

const COMMON = {
  STATUS: 'IRP RP1 RP0 nTO nPD Z DC C',
  T1CON: '- - T1CKPS1 T1CKPS0 T1OSCEN nT1SYNC TMR1CS TMR1ON',
  T2CON: '- TOUTPS3 TOUTPS2 TOUTPS1 TOUTPS0 TMR2ON T2CKPS1 T2CKPS0',
  CCP1CON: '- - CCP1X CCP1Y CCP1M3 CCP1M2 CCP1M1 CCP1M0',
  OPTION_REG: 'nRBPU INTEDG T0CS T0SE PSA PS2 PS1 PS0',
  TXSTA: 'CSRC TX9 TXEN SYNC - BRGH TRMT TX9D',
  CMCON: 'C2OUT C1OUT C2INV C1INV CIS CM2 CM1 CM0',
};
const port = (p, n) => ({ [`PORT${p}`]: pins(`R${p}`, n), [`TRIS${p}`]: pins(`TRIS${p}`, n) });
const pins = (name, n) => Array.from({ length: 8 }, (_, i) => (7 - i < n ? `${name}${7 - i}` : '-')).join(' ');

const F87XA_BITS = {
  ...COMMON, ...port('A', 6), ...port('B', 8), ...port('C', 8), ...port('D', 8), ...port('E', 3),
  TRISE: 'IBF OBF IBOV PSPMODE - TRISE2 TRISE1 TRISE0',
  INTCON: 'GIE PEIE TMR0IE INTE RBIE TMR0IF INTF RBIF',
  PIR1: 'PSPIF ADIF RCIF TXIF SSPIF CCP1IF TMR2IF TMR1IF', PIR2: '- CMIF - EEIF BCLIF - - CCP2IF',
  PIE1: 'PSPIE ADIE RCIE TXIE SSPIE CCP1IE TMR2IE TMR1IE', PIE2: '- CMIE - EEIE BCLIE - - CCP2IE',
  PCON: '- - - - - - nPOR nBOR',
  SSPCON: 'WCOL SSPOV SSPEN CKP SSPM3 SSPM2 SSPM1 SSPM0', SSPCON2: 'GCEN ACKSTAT ACKDT ACKEN RCEN PEN RSEN SEN',
  SSPSTAT: 'SMP CKE ? P S ? UA BF',
  RCSTA: 'SPEN RX9 SREN CREN ADDEN FERR OERR RX9D',
  CCP2CON: '- - CCP2X CCP2Y CCP2M3 CCP2M2 CCP2M1 CCP2M0',
  ADCON0: 'ADCS1 ADCS0 CHS2 CHS1 CHS0 GO_nDONE - ADON', ADCON1: 'ADFM ADCS2 - - PCFG3 PCFG2 PCFG1 PCFG0',
  CVRCON: 'CVREN CVROE CVRR - CVR3 CVR2 CVR1 CVR0',
  EECON1: 'EEPGD - - - WRERR WREN WR RD',
};
const F62XA_BITS = {
  ...COMMON, ...port('A', 8), ...port('B', 8),
  INTCON: 'GIE PEIE T0IE INTE RBIE T0IF INTF RBIF',
  PIR1: 'EEIF CMIF RCIF TXIF - CCP1IF TMR2IF TMR1IF', PIE1: 'EEIE CMIE RCIE TXIE - CCP1IE TMR2IE TMR1IE',
  PCON: '- - - - OSCF - nPOR nBOR',
  RCSTA: 'SPEN RX9 SREN CREN ADEN FERR OERR RX9D',
  EECON1: '- - - - WRERR WREN WR RD',
  VRCON: 'VREN VROE VRR - VR3 VR2 VR1 VR0',
};
const F88_BITS = {
  ...COMMON, ...port('A', 8), ...port('B', 8),
  INTCON: 'GIE PEIE TMR0IE INT0IE RBIE TMR0IF INT0IF RBIF',
  PIR1: '- ADIF RCIF TXIF SSPIF CCP1IF TMR2IF TMR1IF', PIE1: '- ADIE RCIE TXIE SSPIE CCP1IE TMR2IE TMR1IE',
  PIR2: 'OSFIF CMIF - EEIF - - - -', PIE2: 'OSFIE CMIE - EEIE - - - -',
  T1CON: '- T1RUN T1CKPS1 T1CKPS0 T1OSCEN nT1SYNC TMR1CS TMR1ON',
  PCON: '- - - - - - nPOR nBOR',
  OSCCON: '- IRCF2 IRCF1 IRCF0 OSTS IOFS SCS1 SCS0', OSCTUNE: '- - TUN5 TUN4 TUN3 TUN2 TUN1 TUN0',
  SSPCON: 'WCOL SSPOV SSPEN CKP SSPM3 SSPM2 SSPM1 SSPM0', SSPSTAT: 'SMP CKE ? P S ? UA BF',
  RCSTA: 'SPEN RX9 SREN CREN ADDEN FERR OERR RX9D',
  ANSEL: '- ANS6 ANS5 ANS4 ANS3 ANS2 ANS1 ANS0',
  ADCON0: 'ADCS1 ADCS0 CHS2 CHS1 CHS0 GO_nDONE - ADON', ADCON1: 'ADFM ADCS2 VCFG1 VCFG0 - - - -',
  CVRCON: 'CVREN CVROE CVRR - CVR3 CVR2 CVR1 CVR0',
  WDTCON: '- - - WDTPS3 WDTPS2 WDTPS1 WDTPS0 SWDTEN',
  EECON1: 'EEPGD - - FREE WRERR WREN WR RD',
};
const F819_BITS = {
  STATUS: COMMON.STATUS, T1CON: COMMON.T1CON, T2CON: COMMON.T2CON, CCP1CON: COMMON.CCP1CON, OPTION_REG: COMMON.OPTION_REG, ...port('A', 8), ...port('B', 8),
  INTCON: F87XA_BITS.INTCON, PCON: F87XA_BITS.PCON, ADCON0: F87XA_BITS.ADCON0, ADCON1: F87XA_BITS.ADCON1, SSPCON: F87XA_BITS.SSPCON, SSPSTAT: F87XA_BITS.SSPSTAT,
  PIR1: '- ADIF - - SSPIF CCP1IF TMR2IF TMR1IF', PIE1: '- ADIE - - SSPIE CCP1IE TMR2IE TMR1IE', PIR2: '- - - EEIF - - - -', PIE2: '- - - EEIE - - - -',
  OSCCON: '- IRCF2 IRCF1 IRCF0 - IOFS - -', OSCTUNE: F88_BITS.OSCTUNE, EECON1: F88_BITS.EECON1,
};
const F629_BITS = {
  STATUS: COMMON.STATUS, GPIO: pins('GP', 6), TRISIO: pins('TRISIO', 6),
  INTCON: 'GIE PEIE T0IE INTE GPIE T0IF INTF GPIF',
  PIR1: 'EEIF - - - CMIF - - TMR1IF', PIE1: 'EEIE - - - CMIE - - TMR1IE',
  T1CON: '- TMR1GE T1CKPS1 T1CKPS0 T1OSCEN nT1SYNC TMR1CS TMR1ON',
  CMCON: '- COUT - CINV CIS CM2 CM1 CM0', VRCON: 'VREN - VRR - VR3 VR2 VR1 VR0',
  OPTION_REG: 'nGPPU INTEDG T0CS T0SE PSA PS2 PS1 PS0', PCON: '- - - - - - nPOR nBOD',
  OSCCAL: 'CAL5 CAL4 CAL3 CAL2 CAL1 CAL0 - -', WPU: '- - WPU5 WPU4 - WPU2 WPU1 WPU0', IOC: pins('IOC', 6),
  EECON1: '- - - - WRERR WREN WR RD',
};
const F675_BITS = {
  ...F629_BITS, PIR1: 'EEIF ADIF - - CMIF - - TMR1IF', PIE1: 'EEIE ADIE - - CMIE - - TMR1IE',
  ADCON0: 'ADFM VCFG - - CHS1 CHS0 GO_nDONE ADON', ANSEL: '- ADCS2 ADCS1 ADCS0 ANS3 ANS2 ANS1 ANS0',
};
// (the PIC12F629's and PIC12F675's but for these)
const onPortA = (bits) => { const { GPIO, TRISIO, WPU, IOC, ...rest } = bits; return { ...rest, ...port('A', 6), ...port('C', 6), INTCON: 'GIE PEIE T0IE INTE RAIE T0IF INTF RAIF', OPTION_REG: 'nRAPU INTEDG T0CS T0SE PSA PS2 PS1 PS0', WPUA: '- - WPUA5 WPUA4 - WPUA2 WPUA1 WPUA0', IOCA: pins('IOCA', 6) }; };
const F630_BITS = onPortA(F629_BITS);
const F676_BITS = { ...onPortA(F675_BITS), ADCON0: 'ADFM VCFG - CHS2 CHS1 CHS0 GO_nDONE ADON', ADCON1: '- ADCS2 ADCS1 ADCS0 - - - -', ANSEL: 'ANS7 ANS6 ANS5 ANS4 ANS3 ANS2 ANS1 ANS0' };
const { CMCON: _one, OSCCAL: _factory, ...F676_SHARED } = F676_BITS;
const F684_BITS = {
  ...F676_SHARED, T2CON: COMMON.T2CON, WDTCON: F88_BITS.WDTCON, CMCON0: COMMON.CMCON, CMCON1: '- - - - - - T1GSS C2SYNC',
  PIR1: 'EEIF ADIF CCP1IF C2IF C1IF OSFIF TMR2IF TMR1IF', PIE1: 'EEIE ADIE CCP1IE C2IE C1IE OSFIE TMR2IE TMR1IE',
  T1CON: 'T1GINV TMR1GE T1CKPS1 T1CKPS0 T1OSCEN nT1SYNC TMR1CS TMR1ON', PCON: '- - ULPWUE SBOREN - - nPOR nBOR',
  CCP1CON: 'P1M1 P1M0 DC1B1 DC1B0 CCP1M3 CCP1M2 CCP1M1 CCP1M0', PWM1CON: 'PRSEN PDC6 PDC5 PDC4 PDC3 PDC2 PDC1 PDC0', ECCPAS: 'ECCPASE ECCPAS2 ECCPAS1 ECCPAS0 PSSAC1 PSSAC0 PSSBD1 PSSBD0',
  OSCCON: '- IRCF2 IRCF1 IRCF0 OSTS HTS LTS SCS', OSCTUNE: '- - - TUN4 TUN3 TUN2 TUN1 TUN0',
};
const BITS = { F684: F684_BITS, F818: F819_BITS, F819: F819_BITS, F630: F630_BITS, F676: F676_BITS, F629: F629_BITS, F675: F675_BITS, F87XA: F87XA_BITS, F62XA: F62XA_BITS, F88: F88_BITS };

// (the fields of several bits, as the data sheets write them, CHS2:CHS0)
const FIELDS = ['T1CKPS', 'TOUTPS', 'T2CKPS', 'CCP1M', 'CCP2M', 'PS', 'CM', 'SSPM', 'ADCS', 'CHS', 'PCFG', 'CVR', 'VR', 'IRCF', 'SCS', 'TUN', 'ANS', 'VCFG', 'WDTPS', 'CAL', 'IOC', 'IOCA', 'P1M', 'DC1B', 'PDC', 'ECCPAS', 'PSSAC', 'PSSBD'];
const ALSO = { GO_nDONE: ['GO'] };

// the configuration word (DS39582B and DS40044G registers 14-1, DS30487D registers 15-1 and 15-2, the second one's `second`; DS41190G register 9-1, DS39598F and DS41202F registers 12-1): a setting's bits, the low one first, and the values it takes by
// name; by number it takes any. The names' sources are above: one that is not here is refused with these.
const SWITCH = { ON: 1, OFF: 0 }, INVERTED = { ON: 0, OFF: 1 };
const SETTINGS = { WDTE: { bits: [2], values: SWITCH }, PWRTE: { bits: [3], values: INVERTED }, BOREN: { bits: [6], values: SWITCH },
  LVP: { bits: [7], values: SWITCH }, CPD: { bits: [8], values: INVERTED }, CP: { bits: [13], values: INVERTED } };
const F675_SETTINGS = { FOSC: { bits: [0, 1, 2], values: { LP: 0, XT: 1, HS: 2, INTRCIO: 4 } }, WDTE: { bits: [3], values: SWITCH }, PWRTE: { bits: [4], values: INVERTED },
  MCLRE: { bits: [5], values: SWITCH }, BOREN: { bits: [6], values: SWITCH }, CP: { bits: [7], values: INVERTED }, CPD: { bits: [8], values: INVERTED } };
const F819_SETTINGS = { FOSC: { bits: [0, 1, 4], values: { LP: 0, XT: 1, HS: 2, INTOSCIO: 4 } }, ...SETTINGS, MCLRE: { bits: [5], values: SWITCH }, WRT: { bits: [9, 10], values: { OFF: 3 } },
  CCPMX: { bits: [12], values: { RB2: 1, RB3: 0 } } };
const F684_SETTINGS = { FOSC: { bits: [0, 1, 2], values: { LP: 0, XT: 1, HS: 2, INTOSCIO: 4 } }, WDTE: { bits: [3], values: SWITCH }, PWRTE: { bits: [4], values: INVERTED },
  MCLRE: { bits: [5], values: SWITCH }, CP: { bits: [6], values: INVERTED }, CPD: { bits: [7], values: INVERTED }, BOREN: { bits: [8, 9], values: { ON: 3, OFF: 0 } },
  IESO: { bits: [10], values: SWITCH }, FCMEN: { bits: [11], values: SWITCH } };
const CONFIGURATIONS = {
  F684: F684_SETTINGS,
  F818: F819_SETTINGS, F819: F819_SETTINGS,
  F629: F675_SETTINGS, F675: F675_SETTINGS, F630: F675_SETTINGS, F676: F675_SETTINGS,
  F87XA: { FOSC: { bits: [0, 1], values: { LP: 0, XT: 1, HS: 2 } }, ...SETTINGS, WRT: { bits: [9, 10], values: { OFF: 3 } } },
  F62XA: { FOSC: { bits: [0, 1, 4], values: { LP: 0, XT: 1, HS: 2, INTOSCIO: 4 } }, ...SETTINGS, MCLRE: { bits: [5], values: SWITCH } },
  F88: { FOSC: { bits: [0, 1, 4], values: { LP: 0, XT: 1, HS: 2, INTOSCIO: 4 } }, ...SETTINGS, MCLRE: { bits: [5], values: SWITCH }, WRT: { bits: [9, 10], values: { OFF: 3 } },
    CCPMX: { bits: [12], values: { RB0: 1, RB3: 0 } }, IESO: { second: true, bits: [1], values: SWITCH }, FCMEN: { second: true, bits: [0], values: SWITCH } },
};

// what a program in C may read and not write: the compiler's own, the banks', the pages' and the pointer's
const OWN = ['STATUS', 'PCL', 'PCLATH', 'FSR'];

/** A chip's names in C: registers (name → { addr, own }), bits (register → bit or field → { pos, width }), loose (a bit's
 *  name alone → { reg, pos, width }: those of one register only, but STATUS's), settings (its configuration's). */
export function chipNames(device) {
  const table = BITS[device.configuration], registers = {}, bits = {}, loose = {}, twice = new Set();
  for (const [name, addr] of Object.entries(device.names)) registers[name] = { addr, own: OWN.includes(name) };
  for (const [reg, row] of Object.entries(table)) {
    const of = (bits[reg] = {}), names = row.split(' ');
    names.forEach((name, i) => { if (/^\w+$/.test(name)) for (const n of [name, ...(ALSO[name] ?? [])]) of[n] = { pos: 7 - i, width: 1 }; });
    for (const f of FIELDS) {
      let width = 0;
      while (of[`${f}${width}`]) width++;
      if (width > 1) of[f] = { pos: of[`${f}0`].pos, width };
    }
    if (reg === 'STATUS') continue;
    for (const [n, b] of Object.entries(of)) { if (loose[n]) twice.add(n); loose[n] = { reg, ...b }; }
  }
  for (const n of twice) delete loose[n];
  return { device, registers, bits, loose, settings: CONFIGURATIONS[device.configuration] };
}
