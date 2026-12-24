// silinx-pic24 - the PICDEM 2 Plus's pins, data alone (#5506): what Microchip's demonstration board connects to the
// device in its 40-pin socket (U1). The board is the older one, "PICDEM 2 PLUS DEMO BOARD (c)2002" on its silkscreen,
// with a header for each port (RA to RE) and no J3 or J4: its user's guide's edition of 2004 has its schematic
// (DS51275B, figures A-2 and A-3; "A.n" its hardware detail's sections, table A-1).
//
//   LEDs D2 to D5      RB0 to RB3, through 470 ohm to ground by the jumper J6: lit by a 1 (A.2, figure A-3)
//   buttons            S2 on RA4, S3 on RB0: a press grounds the pin, a 4.7 kohm pulls it to 1 (A.5, figure A-2); S1 is MCLR
//   potentiometer R16  5 kohm, through 470 ohm on RA0 (AN0): 0 to 5 V (A.7)
//   buzzer P1          RC2 (CCP1), through a transistor and the jumper J9 (table A-1, figure A-2)
//   RS-232             TX RC6, RX RC7, through a level shifter to J1 (A.4, table A-1)
//   I2C                SCL RC3, SDA RC4, each pulled up by 4.7 kohm: a 24LC256 (U4, its A0 to A2 grounded) and a TC74
//                      (U5) at 1001101 (A.9, A.10, figure A-2)
//   oscillators        a canned one of 4 MHz (Y2), or an RC of about 2 MHz by the jumper J7; 32.768 kHz on RC0 and RC1,
//                      Timer1's (Y3; A.6, figure A-2)
//   ICD                RB6 and RB7 (J5; A.8)
//   LCD                16x2, always powered, four data lines, RD0 to RD3 on its D4 to D7; E on RA1, R/W on RA2, RS on RA3
//                      (A.11, figure A-3)
//
// The newer board (J3 and J4, a daughter board's connectors, in place of the ports' headers; the schematic of the guide's
// edition of 2007, DS51275D, whose text still has the older's) differs in its LCD: NEWER_LCD.

/** The newer board's LCD: its control lines on PORTD, its power through a transistor that RD7 turns on. */
const NEWER_LCD = { rs: 'RD4', rw: 'RD5', e: 'RD6', data: ['RD0', 'RD1', 'RD2', 'RD3'], power: 'RD7' };

export const PICDEM_2_PLUS = {
  leds: { D2: 'RB0', D3: 'RB1', D4: 'RB2', D5: 'RB3' },
  buttons: { S2: 'RA4', S3: 'RB0' },
  reset: 'S1',
  analog: { R16: 'RA0' },
  buzzer: 'RC2',
  uart: { tx: 'RC6', rx: 'RC7' },
  i2c: { scl: 'RC3', sda: 'RC4' },
  lcd: { rs: 'RA3', rw: 'RA2', e: 'RA1', data: ['RD0', 'RD1', 'RD2', 'RD3'] },
  newerLcd: NEWER_LCD,
  fosc: 4e6,
  timer1Hz: 32768,
};
