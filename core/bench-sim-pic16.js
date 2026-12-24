// Silinx - the PIC16F877A behind the device contract (#5506; core/bench-contract.js), run by silinx-pic24/pic16 (MIT: its
// core and peripherals): its firmware a given .hex, its pins RA0 to RE2, each an input and an output, a pin only pulled up
// at 1 (pulled() says so). Alone, its oscillator's frequency and its supply are given; or on Microchip's PICDEM 2 Plus, that of 2002
// (`board: 'picdem2plus'`): its LEDs, buttons, LCD and crystals around it, its serial EEPROM and its thermal
// sensor (core/bench-picdem-i2c.js), its potentiometer, its S1 and its sensor's temperature inputs too: ~R16 (0 to 1),
// ~MCLR (0 pressed), ~TC74 (°C). Or a PIC16F62XA, a PIC16F88, a PIC16F819, a PIC16F818, a PIC12F675, a PIC12F629, a PIC16F676, a PIC16F630 or a PIC16F684 (`chip`, #10068), alone or on the PICDEM 4 (`board: 'picdem4'`, the
// PIC16F628A unless another of its chips is given): its LEDs and buttons, its four potentiometers' inputs ~R33, ~R34, ~R15
// and ~R12 (0 to 1). No kind of the bench has these yet (core/bench-kinds.js).
//
//   const node = pic16Contract({ firmware: { name: 'pic/blink.hex', data: text }, fosc: 4e6 });
//   const node = pic16Contract({ firmware, board: 'picdem2plus' });     // picdemOf(its scheduler's node): the board
//   const node = pic16Contract({ firmware, board: 'picdem4', chip: 'PIC16F648A' });
//
// Isomorphic ES module, no DOM.
import { Pic16Node, Picdem2Plus, PICDEM_2_PLUS, Picdem4, PICDEM_4, picdem4Of, device } from '../packages/silinx-pic24/src/pic16/index.js';
import { ContractNode, countPulls } from './bench-contract.js';
import { analogPin, runWithVolts } from './bench-analog.js';
import { PicdemI2c, TC74_RANGE } from './bench-picdem-i2c.js';

/** What silinx-pic24/pic16 models and what it does not (the contract's fidelity notes, #5499). */
export const PIC16_FIDELITY = [
  { kind: 'models', text: 'the PIC16F877A instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, the CCP modules\' PWM, the USART\'s asynchronous mode, the A/D converter, the MSSP as an I²C master, the data EEPROM, interrupts, Sleep, resets and configuration word, from its data sheet (DS39582C), not yet checked against MPLAB X\'s simulator' },
  { kind: 'approximates', text: 'the watchdog\'s time-out, its typical 18 ms (7 to 33 ms on a real device)' },
  { kind: 'approximates', text: 'a bit the USART receives, read once at its middle, not by three samples\' majority' },
  { kind: 'approximates', text: 'what is unknown after a power-on (the RAM, the ports\' latches), 0' },
  { kind: 'approximates', text: 'the A/D converter, ideal, its own clock at its typical 4 us; a conversion too soon after its channel was selected said, its result the pin\'s voltage' },
  { kind: 'approximates', text: 'an EEPROM write, its typical 4 ms' },
  { kind: 'omits', text: 'the CCP modules\' capture and compare modes, the MSSP\'s other modes (SPI, an I²C slave), the program memory\'s access, the comparators and their reference, the Parallel Slave Port, the USART\'s synchronous modes' },
  { kind: 'omits', text: 'the MCLR pin, Timer1\'s own crystal, the pins\' voltages and currents' },
];
/** The same on the PICDEM 2 Plus. */
export const PICDEM_FIDELITY = [
  ...PIC16_FIDELITY.slice(0, -1),
  { kind: 'models', text: 'the PICDEM 2 Plus around it, the board of 2002, from its user\'s guide (DS51275B): the LEDs on RB0 to RB3, S2 and S3 with their pull-ups, S1 a reset, the 16x2 LCD on RD0 to RD3 and RA1 to RA3, the 4 MHz oscillator, Timer1\'s 32.768 kHz crystal, the potentiometer on RA0, the buzzer on RC2 as its frequency, the 24LC256 and the TC74 on RC3 and RC4' },
  { kind: 'approximates', text: 'a button, with no bounce; the LCD, ready at once; the TC74, a temperature always ready; the 24LC256, a write in 5 ms' },
  { kind: 'omits', text: 'S1 held (a press is one reset), the jumpers (all fitted but J7), the pins\' voltages and currents' },
];

/** The PIC16F88's (#10068). */
const f88Fidelity = [
  { kind: 'models', text: 'the PIC16F88 instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, CCP1\'s PWM, the USART\'s asynchronous mode, the A/D converter, the comparators and their reference, the data EEPROM, the internal oscillator from 31.25 kHz to 8 MHz, interrupts, Sleep, resets and configuration words, from its data sheet (DS30487D), not yet checked against MPLAB X\'s simulator' },
  { kind: 'approximates', text: 'the watchdog\'s time-out, its clock\'s typical 31.25 kHz' },
  ...PIC16_FIDELITY.slice(2, 5),
  { kind: 'approximates', text: 'the comparators, ideal and at once; an EEPROM write, its typical 4 ms' },
  { kind: 'omits', text: 'the SSP (SPI, I²C), CCP1\'s capture and compare modes, the USART\'s synchronous modes, the program memory\'s access, the oscillator\'s tuning (OSCTUNE), Timer1\'s oscillator as the device\'s clock, the two-speed start-up, the fail-safe clock monitor, the clock out on RA6' },
];
/** The PIC16F819's and PIC16F818's (#10068). */
const f819Fidelity = (chip) => [
  { kind: 'models', text: `the ${chip} instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, CCP1's PWM, the A/D converter, the data EEPROM, the internal oscillator from 31.25 kHz to 8 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS39598F), not yet checked against MPLAB X's simulator` },
  { kind: 'approximates', text: 'the watchdog\'s time-out, its typical 16 ms' },
  ...PIC16_FIDELITY.slice(2, 5),
  { kind: 'approximates', text: 'an EEPROM write, its typical 4 ms' },
  { kind: 'omits', text: 'the SSP (SPI, I²C), CCP1\'s capture and compare modes, the program memory\'s access, the oscillator\'s tuning (OSCTUNE), the clock out on RA6' },
];
/** The PIC16F684's (#10068). */
const f684Fidelity = [
  { kind: 'models', text: 'the PIC16F684 instruction by instruction at Fosc / 4: its ports PORTA and PORTC, PORTA\'s pull-ups and its interrupt on change, Timer0, Timer1 and its gate, Timer2, the PWM on RC5, the A/D converter, the two comparators and their reference, the data EEPROM, the internal oscillator from 31 kHz to 8 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS41202F), not yet checked against MPLAB X\'s simulator' },
  { kind: 'approximates', text: 'the watchdog\'s time-out, its clock\'s typical 31 kHz' },
  ...PIC16_FIDELITY.slice(2, 5),
  { kind: 'approximates', text: 'the comparators, ideal and at once; an EEPROM write, its typical 4 ms' },
  { kind: 'omits', text: 'the PWM\'s other outputs and its automatic shutdown, the capture and compare modes, the oscillator\'s tuning (OSCTUNE), the ultra low-power wake-up, comparator C2 in step with Timer1, the two-speed start-up, the fail-safe clock monitor, the clock out on RA4' },
];
/** A chip of the smallest ones' (#10068): a PIC12F675 or PIC12F629, of 8 pins, and a PIC16F676 or PIC16F630, the same core with 14. */
const SMALL = {
  PIC12F675: { ports: 'its port GPIO, its', adc: true, sheet: 'DS41190G', clockOut: 'GP4' }, PIC12F629: { ports: 'its port GPIO, its', adc: false, sheet: 'DS41190G', clockOut: 'GP4' },
  PIC16F676: { ports: 'its ports PORTA and PORTC, PORTA\'s', adc: true, sheet: 'DS40039F', clockOut: 'RA4' }, PIC16F630: { ports: 'its ports PORTA and PORTC, PORTA\'s', adc: false, sheet: 'DS40039F', clockOut: 'RA4' },
};
const smallFidelity = (chip, { ports, adc, sheet, clockOut } = SMALL[chip]) => [
  { kind: 'models', text: `the ${chip} instruction by instruction at Fosc / 4: ${ports} pull-ups and its interrupt on change, Timer0, Timer1 and its gate, ${adc ? 'the A/D converter, ' : ''}the comparator and its reference, the data EEPROM, the internal oscillator at 4 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (${sheet}), not yet checked against MPLAB X's simulator` },
  PIC16_FIDELITY[1], PIC16_FIDELITY[3], ...(adc ? [PIC16_FIDELITY[4]] : []),
  { kind: 'approximates', text: 'the comparators, ideal and at once; an EEPROM write, its typical 4 ms' },
  { kind: 'approximates', text: 'the factory\'s calibration of the oscillator (OSCCAL), its centre, with no effect on the 4 MHz' },
  { kind: 'omits', text: `the clock out on ${clockOut}` },
];
/** A chip's own notes, `chip` its name (#10068). */
const chipFidelity = (chip) => (chip === 'PIC16F88' ? f88Fidelity : chip === 'PIC16F684' ? f684Fidelity : chip in SMALL ? smallFidelity(chip) : /^PIC16F81[89]$/.test(chip) ? f819Fidelity(chip) : f62xaFidelity(chip));
const f62xaFidelity = (chip) => [
  { kind: 'models', text: `the ${chip} instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, CCP1's PWM, the USART's asynchronous mode, the comparators and their reference, the data EEPROM, the internal oscillator at 4 MHz and 48 kHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS40044G), not yet checked against MPLAB X's simulator` },
  ...PIC16_FIDELITY.slice(1, 4),
  { kind: 'approximates', text: 'the comparators, ideal and at once; an EEPROM write, its typical 4 ms' },
  { kind: 'omits', text: 'CCP1\'s capture and compare modes, the USART\'s synchronous modes, the reference\'s voltage on RA2 outside the device, the clock out on RA6' },
];
const PINS_OMITTED = { kind: 'omits', text: 'MCLR held (its fall is one reset), Timer1\'s own crystal, the pins\' voltages and currents' };
const picdem4Fidelity = (chip) => [
  ...chipFidelity(chip),
  chip in PICDEM_4.u5 ? { kind: 'models', text: `the PICDEM 4 around it, from its user's guide (DS51337B), its schematic followed where a table of it differs: ${/^PIC12/.test(chip)
    ? 'the LEDs D9, D11 and D13 and the potentiometers R33, R34 and R15 on GP0 to GP2, S2 on GP3 with its pull-up'
    : 'the LEDs D9, D11, D13, D8 and D10 on RA0 to RA2, RC4 and RC5, the potentiometers R33, R34 and R15 on RA0 to RA2, S2 on RA3 and S3 on RC0 with their pull-ups'}, the RC oscillator` }
    : { kind: 'models', text: 'the PICDEM 4 around it, from its user\'s guide (DS51337B): the LEDs on RA0 to RA3 and RB4 to RB7, S1, S2 and S3 with their pull-ups, the potentiometers on RA0 to RA3, the RC oscillator, Timer1\'s 32.768 kHz crystal' },
  { kind: 'approximates', text: 'the RC oscillator, 2 MHz; a button, with no bounce' },
  { kind: 'omits', text: 'the LCD and the RS-232 port, S2 held as MCLR (a press is one reset), one part\'s load on another of its pin, the pins\' voltages and currents' },
];

// the boards: their chips (the first unless another is given), their oscillator, the inputs that are no pin of the device's
// ports, their model around a device, and what a voltage pin's value does on it (false: the device's own pin's voltage)
const BOARDS = {
  // (S1, R16's turn and the TC74's temperature)
  picdem2plus: { chips: ['PIC16F877A'], fosc: PICDEM_2_PLUS.fosc, controls: () => ['~MCLR', '~R16', '~TC74'], fidelity: () => PICDEM_FIDELITY,
    make: (mcu) => ({ picdem: new Picdem2Plus(mcu), i2c: new PicdemI2c(mcu) }),
    // (RA0 let go, the potentiometer's again)
    set({ picdem, i2c }, pin, v) {
      if (pin === 'MCLR') picdem.button(PICDEM_2_PLUS.reset, v === 0);
      else if (pin === 'R16') picdem.setPotentiometer(v ?? 0.5);
      else if (pin === 'TC74') i2c.setTemperature(v ?? TC74_RANGE.rest);
      else if (v == null && pin === PICDEM_2_PLUS.analog.R16) picdem.setPotentiometer(picdem.potentiometer);
      else return false;
      return true;
    } },
  picdem4: { chips: PICDEM_4.chips, fosc: PICDEM_4.fosc, controls: (chip) => Object.keys(picdem4Of(chip).analog).map(analogPin), fidelity: picdem4Fidelity,
    make: (mcu) => ({ picdem: new Picdem4(mcu), i2c: null }),
    set({ picdem }, pin, v) {
      const { analog } = picdem.parts, of = Object.entries(analog).find(([, p]) => p === pin)?.[0];
      if (pin in analog) picdem.setPotentiometer(pin, v ?? 0.5);
      else if (v == null && of) picdem.setPotentiometer(of, picdem.turned[of]);
      else return false;
      return true;
    } },
};
/** The fidelity of each board's PIC16, by its chip (#10068): { on: whether a board (core/bench-doc.js nodeMcuBoard's) has it, notes }. */
export const PIC16_BOARD_FIDELITY = Object.entries(BOARDS).flatMap(([id, b]) => b.chips.map((chip) => ({ on: (board) => board?.id === id && board.mcu === chip, notes: b.fidelity(chip) })));

// (what is asked for: the board, the chip's row of silinx-pic24, its fidelity)
function setOf({ board, chip }) {
  const b = board ? BOARDS[board] : null, name = chip ?? b?.chips[0] ?? 'PIC16F877A';
  if (board && !b) throw new Error(`no PIC16 board '${board}'`);
  const row = Object.values(device).find((d) => d?.name === name);
  if (!row) throw new Error(`no PIC16 '${name}'`);
  if (b && !b.chips.includes(name)) throw new Error(`the board '${board}' takes no ${name} (${b.chips.join(', ')})`);
  return { b, row, fidelity: b ? b.fidelity(name) : name === 'PIC16F877A' ? PIC16_FIDELITY : [...chipFidelity(name), PINS_OMITTED] };
}

// the device as an engine with the contract's run of its own. A firmware not read: finished at once, why logged
class Pic16Engine {
  constructor({ firmware, fosc, vdd, b, row }) {
    this.finished = null;
    this.log = [];
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      this.pic = new Pic16Node({ device: row, hex: String(firmware.data ?? ''), fosc, vdd, pulls: true });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.pic = new Pic16Node({ device: row, fosc, vdd, pulls: true });
    }
    this.pulls = countPulls(this.pic.mcu.ports, 'update', () => this.pic.pins, (pin) => this.pulled(pin));
    this.board = b;
    this.parts = b?.make(this.pic.mcu) ?? null;
    this.picdem = this.parts?.picdem ?? null;
    this.i2c = this.parts?.i2c ?? null;
    // (its analog pins' voltages too, a circuit's: core/bench-analog.js)
    this.inputs = [...this.pic.pins, ...this.pic.analogPins.map(analogPin), ...(b?.controls(row.name) ?? [])];
    this.outputs = this.pic.pins;
  }

  value(pin) { return this.pic.value(pin); }
  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) { return this.pic.mcu.ports.driven.get(pin) ?? null; }
  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return this.pulls.n; }
  /** Whether a pin is only pulled up now, by the device or its board (a weak 1). */
  pulled(pin) { return this.pic.mcu.ports.pulled(pin); }
  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: t1 };
    return runWithVolts((t, e) => this.pic.run(t, e), t1, inputEvents, (pin, v) => this.setVolts(pin, v));
  }
  // (a voltage pin's: a board's part's, else the device's pin's)
  setVolts(pin, v) { if (!this.board?.set(this.parts, pin, v)) this.pic.setAnalog(pin, v); }
  messages() { return [...this.log.splice(0), ...(this.finished ? [] : this.pic.messages())]; }
}

/** A PIC16 behind the contract. firmware: { name, data } (a .hex's text); chip: 'PIC16F877A' (unless its board has another),
 *  'PIC16F627A', 'PIC16F628A', 'PIC16F648A', 'PIC16F88', 'PIC16F819', 'PIC16F818', 'PIC12F675', 'PIC12F629', 'PIC16F676', 'PIC16F630' or 'PIC16F684'; fosc: its oscillator (Hz, up to 20 MHz); volts: its supply, its pins' level;
 *  board: 'picdem2plus' or 'picdem4', its oscillator and its supply that board's. Its state its inputs, replayed on a new engine. */
export function pic16Contract({ firmware, board = null, chip = null, fosc = PICDEM_2_PLUS.fosc, volts = 5 }) {
  const { b, row, fidelity } = setOf({ board, chip });
  return new ContractNode({ make: () => new Pic16Engine({ firmware, b, row, fosc: b?.fosc ?? fosc, vdd: b ? 5 : volts }), volts: b ? 5 : volts, fidelity });
}

/** The board's model (silinx-pic24's Picdem2Plus or Picdem4) of a node of the scheduler (its NodeEngine, around pic16Contract's), or
 *  null. */
export const picdemOf = (adapter) => adapter?.node?.engine?.picdem ?? null;
