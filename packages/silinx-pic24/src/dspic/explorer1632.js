// silinx-pic24/dspic - the Explorer 16/32 with the dsPIC33EP512MU810 PIM (#5506): the PIC24's board (../explorer1632.js: its LEDs, buttons,
// potentiometer, thermometer, LCD, EEPROM and USB-UART) by this PIM's pins, the EEPROM on SPI2's own pins or on a module the program maps there.

import { Explorer1632 } from '../explorer1632.js';
import { EXPLORER_1632_MU810 } from '../explorer1632-pins.js';

export class DspicExplorer1632 extends Explorer1632 {
  constructor(dev) { super(dev, EXPLORER_1632_MU810); }
  onEeprom(n) { return n === 2 || super.onEeprom(n); }
  setVolts(an, volts) { this.dev.analog.set(an, volts); }
}
