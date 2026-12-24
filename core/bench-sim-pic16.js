// Silinx - the PIC16F877A behind the device contract (#5506; core/bench-contract.js), run by silinx-pic24/pic16 (MIT: its
// core and peripherals): its firmware a given .hex, its pins RA0 to RE2, each an input and an output, a pin only pulled up
// at 1 (pulled() says so). Alone, its oscillator's frequency and its supply are given; or on Microchip's PICDEM 2 Plus, that of 2002
// (`board: 'picdem2plus'`): its LEDs, buttons, LCD and crystals around it, its serial EEPROM and its thermal
// sensor (core/bench-picdem-i2c.js), its potentiometer, its S1 and its sensor's temperature inputs too: ~R16 (0 to 1),
// ~MCLR (0 pressed), ~TC74 (°C).
//
//   const node = pic16Contract({ firmware: { name: 'pic/blink.hex', data: text }, fosc: 4e6 });
//   const node = pic16Contract({ firmware, board: 'picdem2plus' });     // picdemOf(its scheduler's node): the board
//
// Isomorphic ES module, no DOM.
import { Pic16Node, Picdem2Plus, PICDEM_2_PLUS } from '../packages/silinx-pic24/src/pic16/index.js';
import { ContractNode } from './bench-contract.js';
import { analogPin, runWithVolts } from './bench-analog.js';
import { PicdemI2c, TC74_RANGE } from './bench-picdem-i2c.js';

/** What silinx-pic24/pic16 models and what it does not (the contract's fidelity notes, #5499). */
export const PIC16_FIDELITY = [
  { kind: 'models', text: 'the PIC16F877A instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, the CCP modules\' PWM, the USART\'s asynchronous mode, the A/D converter, the MSSP as an I²C master, interrupts, Sleep, resets and configuration word, from its data sheet (DS39582C), not yet checked against MPLAB X\'s simulator' },
  { kind: 'approximates', text: 'the watchdog\'s time-out, its typical 18 ms (7 to 33 ms on a real device)' },
  { kind: 'approximates', text: 'a bit the USART receives, read once at its middle, not by three samples\' majority' },
  { kind: 'approximates', text: 'what is unknown after a power-on (the RAM, the ports\' latches), 0' },
  { kind: 'approximates', text: 'the A/D converter, ideal, its own clock at its typical 4 us; a conversion too soon after its channel was selected said, its result the pin\'s voltage' },
  { kind: 'omits', text: 'the CCP modules\' capture and compare modes, the MSSP\'s other modes (SPI, an I²C slave), the data EEPROM, the comparators and their reference, the Parallel Slave Port, the USART\'s synchronous modes' },
  { kind: 'omits', text: 'the MCLR pin, Timer1\'s own crystal, the pins\' voltages and currents' },
];
/** The same on the PICDEM 2 Plus. */
export const PICDEM_FIDELITY = [
  ...PIC16_FIDELITY.slice(0, -1),
  { kind: 'models', text: 'the PICDEM 2 Plus around it, the board of 2002, from its user\'s guide (DS51275B): the LEDs on RB0 to RB3, S2 and S3 with their pull-ups, S1 a reset, the 16x2 LCD on RD0 to RD3 and RA1 to RA3, the 4 MHz oscillator, Timer1\'s 32.768 kHz crystal, the potentiometer on RA0, the buzzer on RC2 as its frequency, the 24LC256 and the TC74 on RC3 and RC4' },
  { kind: 'approximates', text: 'a button, with no bounce; the LCD, ready at once; the TC74, a temperature always ready; the 24LC256, a write in 5 ms' },
  { kind: 'omits', text: 'S1 held (a press is one reset), the jumpers (all fitted but J7), the pins\' voltages and currents' },
];

// (the PICDEM 2 Plus's inputs that are no pin of the device's ports: S1, R16's turn and the TC74's temperature)
const PICDEM_CONTROLS = ['~MCLR', '~R16', '~TC74'];

// the device as an engine with the contract's run of its own. A firmware not read: finished at once, why logged
class Pic16Engine {
  constructor({ firmware, fosc, vdd, board = null }) {
    if (board && board !== 'picdem2plus') throw new Error(`no PIC16 board '${board}'`);
    this.finished = null;
    this.log = [];
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      this.pic = new Pic16Node({ hex: String(firmware.data ?? ''), fosc, vdd, pulls: true });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.pic = new Pic16Node({ fosc, vdd, pulls: true });
    }
    this.picdem = board ? new Picdem2Plus(this.pic.mcu) : null;
    this.i2c = board ? new PicdemI2c(this.pic.mcu) : null;
    // (its analog pins' voltages too, a circuit's: core/bench-analog.js)
    this.inputs = [...this.pic.pins, ...this.pic.analogPins.map(analogPin), ...(board ? PICDEM_CONTROLS : [])];
    this.outputs = this.pic.pins;
  }

  value(pin) { return this.pic.value(pin); }
  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) { return this.pic.mcu.ports.driven.get(pin) ?? null; }
  /** Whether a pin is only pulled up now, by the device or its board (a weak 1). */
  pulled(pin) { return this.pic.mcu.ports.pulled(pin); }
  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: t1 };
    return runWithVolts((t, e) => this.pic.run(t, e), t1, inputEvents, (pin, v) => this.setVolts(pin, v));
  }
  // (a voltage pin's: the board's S1 and temperature too; RA0 let go, the potentiometer's again)
  setVolts(pin, v) {
    if (!this.picdem) this.pic.setAnalog(pin, v);
    else if (pin === 'MCLR') this.picdem.button(PICDEM_2_PLUS.reset, v === 0);
    else if (pin === 'R16') this.picdem.setPotentiometer(v ?? 0.5);
    else if (pin === 'TC74') this.i2c.setTemperature(v ?? TC74_RANGE.rest);
    else if (v == null && pin === PICDEM_2_PLUS.analog.R16) this.picdem.setPotentiometer(this.picdem.potentiometer);
    else this.pic.setAnalog(pin, v);
  }
  messages() { return [...this.log.splice(0), ...(this.finished ? [] : this.pic.messages())]; }
}

/** A PIC16F877A behind the contract. firmware: { name, data } (a .hex's text); fosc: its oscillator (Hz, up to 20 MHz);
 *  volts: its supply, its pins' level; board: 'picdem2plus', its oscillator and its supply that board's. Its state its inputs, replayed on a new engine. */
export const pic16Contract = ({ firmware, board = null, fosc = PICDEM_2_PLUS.fosc, volts = 5 }) => new ContractNode({
  make: () => new Pic16Engine({ firmware, board, fosc: board ? PICDEM_2_PLUS.fosc : fosc, vdd: board ? 5 : volts }), volts: board ? 5 : volts,
  fidelity: board ? PICDEM_FIDELITY : PIC16_FIDELITY,
});

/** The board's model (silinx-pic24's Picdem2Plus) of a node of the scheduler (its NodeEngine, around pic16Contract's), or
 *  null. */
export const picdemOf = (adapter) => adapter?.node?.engine?.picdem ?? null;
