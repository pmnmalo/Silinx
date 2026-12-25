// silinx-pic24/dspic - the Explorer 16/32's pins with the dsPIC33EP512MU810 PIM (MA330025-1, #5506), data alone: the PIM's header, read on its
// information sheet (DS51886B table 2: its jumpers for a program without USB), and what the board connects to each of its pins (the board's
// nets by the PIM's pin, as ../explorer1632-pins.js reads them on its schematic).

/** The device's pin on each of the PIM's 100: the package's own pin of that number, but 62 (VUSB) and 55 (RD0's too, as 72). None on the
 *  supplies', MCLR's (13), 54 (VBUS) nor 85 (VCAP). */
export const MU810_PIM_PINS = {
  1: 'RG15', 3: 'RE5', 4: 'RE6', 5: 'RE7', 6: 'RC1', 7: 'RC2', 8: 'RC3', 9: 'RC4', 10: 'RG6', 11: 'RG7', 12: 'RG8', 14: 'RG9',
  17: 'RA0', 18: 'RE8', 19: 'RE9', 20: 'RB5', 21: 'RB4', 22: 'RB3', 23: 'RB2', 24: 'RB1', 25: 'RB0', 26: 'RB6', 27: 'RB7',
  28: 'RA9', 29: 'RA10', 32: 'RB8', 33: 'RB9', 34: 'RB10', 35: 'RB11', 38: 'RA1', 39: 'RF13', 40: 'RF12', 41: 'RB12',
  42: 'RB13', 43: 'RB14', 44: 'RB15', 47: 'RD14', 48: 'RD15', 49: 'RF4', 50: 'RF5', 51: 'RF3', 52: 'RF2', 53: 'RF8',
  55: 'RD0', 56: 'RG3', 57: 'RG2', 58: 'RA2', 59: 'RA3', 60: 'RA4', 61: 'RA5', 63: 'RC12', 64: 'RC15', 66: 'RA14', 67: 'RA15',
  68: 'RD8', 69: 'RD9', 70: 'RD10', 71: 'RD11', 72: 'RD0', 73: 'RC13', 74: 'RC14', 76: 'RD1', 77: 'RD2', 78: 'RD3', 79: 'RD12',
  80: 'RD13', 81: 'RD4', 82: 'RD5', 83: 'RD6', 84: 'RD7', 87: 'RF0', 88: 'RF1', 89: 'RG1', 90: 'RG0', 91: 'RA6', 92: 'RA7',
  93: 'RE0', 94: 'RE1', 95: 'RG14', 96: 'RG12', 97: 'RG13', 98: 'RE2', 99: 'RE3', 100: 'RE4',
};

/** What the board connects: on the same port pins as the PIC24's PIM, but the EEPROM's CS (79: RD12). */
export const EXPLORER_1632_MU810 = {
  leds: { D3: 'RA0', D4: 'RA1', D5: 'RA2', D6: 'RA3', D7: 'RA4', D8: 'RA5', D9: 'RA6', D10: 'RA7' },
  buttons: { S3: 'RD6', S4: 'RD13', S5: 'RA7', S6: 'RD7' },
  analog: { R6: 'AN5', TC1047A: 'AN4' },
  uart: { rx: 'RF4', tx: 'RF5' },
  lcd: { data: ['RE0', 'RE1', 'RE2', 'RE3', 'RE4', 'RE5', 'RE6', 'RE7'], rs: 'RB15', e: 'RD4', rw: 'RD5' },
  eeprom: { sck: 'RG6', so: 'RG7', si: 'RG8', cs: 'RD12' },
  primaryHz: 8e6,
};
