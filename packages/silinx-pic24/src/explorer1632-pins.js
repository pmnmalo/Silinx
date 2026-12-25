// silinx-pic24 - the Explorer 16/32 board's pins, data alone (#6117): the PIM's header (PIM_PINS) and what the board
// connects to the device's pins (EXPLORER_1632), read on its schematic and the PIM's information sheet (explorer1632.js's
// header says where), for a page that draws the board without loading the emulator (explorer1632.js re-exports them).

/** The device's pin on each of the PIM's (its 100-pin header, JP1: PIM p2; p1 table 1, its pins not one-to-one), the
 *  jumpers J1-J4 on 1-2 (USB, as the PIM comes: PIM p1 table 2): RG0 on 79, RG1 on 77, D-/RG3 on 89, D+/RG2 on 90.
 *  None on the supplies' (2, 16, 30, 37, 46, 62 VDD; 15, 31, 36, 45, 65, 75 ground), MCLR's (13), nor 73, 74 and 86. */
export const PIM_PINS = {
  1: 'RF7', 3: 'RE5', 4: 'RE6', 5: 'RE7', 6: 'RC1', 7: 'RC2', 8: 'RG15', 9: 'RG14', 10: 'RG6', 11: 'RG7', 12: 'RG8', 14: 'RG9',
  17: 'RA0', 18: 'RE8', 19: 'RE9', 20: 'RB5', 21: 'RB4', 22: 'RB3', 23: 'RB2', 24: 'RB1', 25: 'RB10', 26: 'RB6', 27: 'RB7',
  28: 'RA9', 29: 'RA10', 32: 'RB8', 33: 'RB9', 34: 'RB10', 35: 'RB11', 38: 'RA1', 39: 'RF13', 40: 'RF12', 41: 'RB12',
  42: 'RB13', 43: 'RB14', 44: 'RB15', 47: 'RD14', 48: 'RD15', 49: 'RF4', 50: 'RF5', 51: 'RF2', 52: 'RC4', 53: 'RF8',
  54: 'RD2', 55: 'RB0', 56: 'RA15', 57: 'RA14', 58: 'RA2', 59: 'RA3', 60: 'RA4', 61: 'RA5', 63: 'RC12', 64: 'RC15', 66: 'RC3',
  67: 'RD12', 68: 'RD8', 69: 'RD9', 70: 'RD10', 71: 'RD11', 72: 'RD0', 76: 'RD1', 77: 'RG1', 78: 'RD3', 79: 'RG0', 80: 'RD13',
  81: 'RD4', 82: 'RD5', 83: 'RD6', 84: 'RD7', 87: 'RF0', 88: 'RF1', 89: 'RG3', 90: 'RG2', 91: 'RA6', 92: 'RA7', 93: 'RE0',
  94: 'RE1', 95: 'RF3', 96: 'RG12', 97: 'RG13', 98: 'RE2', 99: 'RE3', 100: 'RE4',
};

export const EXPLORER_1632 = {
  leds: { D3: 'RA0', D4: 'RA1', D5: 'RA2', D6: 'RA3', D7: 'RA4', D8: 'RA5', D9: 'RA6', D10: 'RA7' },
  buttons: { S3: 'RD6', S4: 'RD13', S5: 'RA7', S6: 'RD7' },
  analog: { R6: 'AN5', TC1047A: 'AN4' },
  uart: { rx: 'RF4', tx: 'RF5' },
  lcd: { data: ['RE0', 'RE1', 'RE2', 'RE3', 'RE4', 'RE5', 'RE6', 'RE7'], rs: 'RB15', e: 'RD4', rw: 'RD5' },
  eeprom: { sck: 'RG6', so: 'RG7', si: 'RG8', cs: 'RG0' },
  // the mikroBUS sockets' pins (the mikroBUS names; RX the device's input, TX its output)
  mikrobus: {
    A: { AN: 'RB10', RST: 'RF3', CS: 'RG9', SCK: 'RG6', MISO: 'RG7', MOSI: 'RG8', PWM: 'RD0', INT: 'RD12', RX: 'RC4', TX: 'RF2', SCL: 'RA14', SDA: 'RA15' },
    B: { AN: 'RB1', RST: 'RE9', CS: 'RB2', SCK: 'RB0', MISO: 'RD2', MOSI: 'RF8', PWM: 'RD3', INT: 'RE8', RX: 'RF4', TX: 'RF5', SCL: 'RA14', SDA: 'RA15' },
  },
  primaryHz: 8e6,
};

// ---- the same board with another module (#5506): its nets by the PIM's pin, one table; a module's pins theirs through its own header

/** The board's nets, by the PIM's pin each reaches (its schematic's names, P17_LED3…). */
export const EXPLORER_NETS = {
  leds: { D3: 17, D4: 38, D5: 58, D6: 59, D7: 60, D8: 61, D9: 91, D10: 92 },
  buttons: { S3: 83, S4: 80, S5: 92, S6: 84 },
  uart: { rx: 49, tx: 50 },
  lcd: { data: [93, 94, 98, 99, 100, 3, 4, 5], rs: 44, e: 81, rw: 82 },
  eeprom: { sck: 10, so: 11, si: 12, cs: 79 },
  mikrobus: {
    A: { AN: 25, RST: 95, CS: 14, SCK: 10, MISO: 11, MOSI: 12, PWM: 72, INT: 67, RX: 52, TX: 51, SCL: 57, SDA: 56 },
    B: { AN: 24, RST: 19, CS: 23, SCK: 55, MISO: 54, MOSI: 53, PWM: 78, INT: 18, RX: 49, TX: 50, SCL: 57, SDA: 56 },
  },
};

/** The board's table (EXPLORER_1632's form) with the module whose header is `pim` (its PIM pin -> the device's; none: null) and
 *  whose analog channels on the PIM's 20 and 21 are `analog` ({ R6, TC1047A }). */
export function explorerWith(pim, analog) {
  const through = (v) => (typeof v === 'number' ? pim[v] ?? null : Array.isArray(v) ? v.map(through) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, through(x)])));
  return { ...through(EXPLORER_NETS), analog, primaryHz: 8e6 };
}

// the dsPIC33EP512MU810's module, MA330025-1 (DS51886B table 2: its jumpers for a program without USB)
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

/** The Explorer 16/32 with it. Its mikroBUS sockets' I2C is on RG2 and RG3, inputs only on this chip, and socket B's MISO on its VBUS, no
 *  port: neither works. */
export const EXPLORER_1632_MU810 = explorerWith(MU810_PIM_PINS, { R6: 'AN5', TC1047A: 'AN4' });

// the PIC32MX360F512L's module (DS61147B, figures A-3 and A-4: each of its pins on the chip's own of that number)
/** The device's pin on each of the PIM's 100 (DS61143H's 100-pin TQFP): the dsPIC33's, but 54 and 55, SPI1's, ports here. */
export const MX360_PIM_PINS = { ...MU810_PIM_PINS, 54: 'RF7', 55: 'RF6' };

/** The Explorer 16/32 with it: every line of its sockets on a port. */
export const EXPLORER_1632_MX360 = explorerWith(MX360_PIM_PINS, { R6: 'AN5', TC1047A: 'AN4' });
