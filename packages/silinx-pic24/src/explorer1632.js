// silinx-pic24 - the Explorer 16/32 board with the PIC24FJ1024GB610 PIM (MA240023) (#5481): what the board connects
// to the device's pins. The node's wiring (#5484) draws it. Read on the board's schematic (Explorer 16/32, revision
// 6.3, 01872-2: "sch 1" and "sch 2", its two sheets) and the PIM's information sheet (DS50002423A: "PIM p1" its tables,
// "PIM p2" its schematic, revision 1.1, #5484): the schematic names each net by the PIM's pin it reaches (P17_LED3 is
// the PIM's pin 17), and the PIM puts a device's pin on each of its 100 pins (PIM_PINS).
//
//   LEDs D3-D10       green, from the pin through the LED and 2 kΩ (R35-R42; 36 kΩ across each LED) to ground
//                     through the jumper JP2 (sch 1, LEDs): lit by a 1. RA0-RA7; D10 shares RA7 with S5
//   buttons S3-S6     a press grounds the pin through 470 Ω (S5: 1 kΩ, R27), a 20 kΩ to 3.3 V (R30-R33) pulls it to 1
//                     (sch 1, Buttons): S3 RD6, S4 RD13, S5 RA7, S6 RD7
//   potentiometer R6  10 kΩ slide (PS30), its wiper through 1 kΩ (R12) on AN5 (RB5): 0 to 3.3 V (sch 1, Potentiometer)
//   TC1047A (U4)      its output through 1 kΩ (R24) on AN4 (RB4): 500 mV + 10 mV/°C (sch 1, Temperature Sensor)
//   USB-UART (U10)    the MCP2221A, through the jumpers J37 and J38: its RX the device's TX RF5 (RP17), its TX the
//                     device's RX RF4 (RP10) (sch 1, USB to UART / I2C Serial); mikroBUS B's RX and TX too
//   LCD (LCD1)        Truly TSB1G7000, 16x2, HD44780-compatible, through the PMP: DB0-DB7 RE0-RE7 (PMD0-7), RS RB15
//                     (PMA0), E RD4 (PMWR/PMENB), R/W RD5 (PMRD) through the jumper J19 (sch 1, LCD)
//   EEPROM (U5)       25LC256 on SPI: SCK RG6 (RP21), SO to the device's SDI RG7 (RP26), SI from its SDO RG8 (RP19),
//                     CS through the jumper J27 (a 5.1 kΩ pull-up, R2) on the PIM's pin 79 (sch 1, Serial EEPROM): RG0
//                     with the PIM's jumpers as they come, J1-J4 on 1-2 (PIM p1 table 2, p2); RD12 with them on 2-3
//                     (the 16-bit EPMP's, table 3)
//   crystals          8 MHz (Y3) on OSCI / OSCO, the PIM's pins 63 and 64: RC12, RC15 (sch 1, Crystals); 32.768 kHz
//                     on SOSCI / SOSCO, the PIM's own (X1, PIM p2): the board's (Y2) does not reach them (PIM p1 table 1)
//   mikroBUS A, B     J20 and J21 (sch 2, mikroBUS Interface), EXPLORER_1632.mikrobus; their I2C one bus (RA14, RA15);
//                     A's INT and B's RX through 1 kΩ (R50, R52), B's INT through 1 kΩ (R124)
//   Pmod JA, JB       J16 and J17, not fitted (DNP: sch 2, Pmod Interface): JA mikroBUS A's SPI and the LCD's RS, R/W
//                     and E; JB the LCD's DB0-DB7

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

import { SerialTerminal } from './serial.js';
import { CharacterLcd } from './lcd.js';
import { Eeprom25lc256 } from './eeprom25lc.js';

export class Explorer1632 {
  /** The board around a device (gb610.js's): its buttons released (their pull-ups on the pins), the potentiometer at
   *  its middle, the room at 25 °C, its LCD (lcd) on the PMP, its
   *  EEPROM (eeprom) on SPI. */
  constructor(dev) {
    this.dev = dev;
    this.pressed = new Set();
    for (const b of Object.keys(EXPLORER_1632.buttons)) this.release(b);
    this.setPotentiometer(0.5);
    this.setTemperature(25);
    // the LCD on the PMP: no chip select (its E the write strobe of any cycle), RS on PMA0
    const { mcu } = dev;
    this.lcd = new CharacterLcd({ now: () => mcu.time, say: (t) => mcu.cpu.say('warning', t, 'lcd-busy') });
    dev.pmp.attach('any', { write: (a, v) => this.lcd.write(a & 1, v), read: (a) => this.lcd.read(a & 1) });
    // the 25LC256 on SPI: it hears an SPI module whose SCK, SDO and SDI the program maps to its pins (PPS), while CS
    // (RG0, the PIM's jumpers as they come) is low
    this.eeprom = new Eeprom25lc256({ now: () => mcu.time });
    const { sck, so, si, cs } = EXPLORER_1632.eeprom;
    dev.ports.setInput(cs, 1);   // (the board's pull-up)
    dev.ports.onLevel((pin, level) => { if (pin === cs) { if (level === 0) this.eeprom.select(); else this.eeprom.end(); } });
    for (const spi of dev.spis) spi.onTransfer((word, bits) => {
      const { pps } = dev, n = spi.n;
      const wired = pps.outputPins(`SCK${n}OUT`).includes(sck) && pps.outputPins(`SDO${n}`).includes(si) && pps.inputPin(`SDI${n}`) === so;
      if (!wired || dev.ports.level(cs) !== 0 || bits !== 8) return undefined;
      return this.eeprom.transfer(word);
    });
  }

  get ports() { return this.dev.ports; }

  /** The USB-UART (the MCP2221A) as a terminal: the device's TX on RF5, its RX on RF4, at the terminal's baud. */
  usbUart(baud = 9600) {
    this.terminal ??= new SerialTerminal(this.dev, { tx: EXPLORER_1632.uart.tx, rx: EXPLORER_1632.uart.rx, baud });
    return this.terminal;
  }

  /** The potentiometer R6 (AN5) at a share of its travel, 0 to 1: 0 to 3.3 V. */
  setPotentiometer(share) { this.dev.adc.setAnalog(EXPLORER_1632.analog.R6, 3.3 * Math.max(0, Math.min(1, share))); }
  /** The TC1047A (AN4) at a temperature (°C, -40 to 125): 500 mV + 10 mV/°C. */
  setTemperature(c) { this.dev.adc.setAnalog(EXPLORER_1632.analog.TC1047A, 0.5 + 0.01 * Math.max(-40, Math.min(125, c))); }

  /** A button pressed (its pin to 0). */
  press(name) { this.button(name, true); }
  release(name) { this.button(name, false); }
  button(name, down) {
    const pin = EXPLORER_1632.buttons[name];
    if (!pin) throw new Error(`the Explorer 16/32 has no button '${name}' (S3, S4, S5, S6)`);
    if (down) this.pressed.add(name); else this.pressed.delete(name);
    this.ports.setInput(pin, down ? 0 : 1);
  }

  /** The LEDs lit: { D3: true, … }; an LED is lit while the device drives its pin to 1. */
  leds() {
    return Object.fromEntries(Object.entries(EXPLORER_1632.leds).map(([d, pin]) => [d, this.ports.driven(pin) === 1]));
  }
}
