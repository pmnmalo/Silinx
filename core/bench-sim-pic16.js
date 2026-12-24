// Silinx - the PIC16F877A behind the device contract (#5506; core/bench-contract.js), run by silinx-pic24/pic16 (MIT: its
// core and peripherals): its firmware a given .hex, its pins RA0 to RE2, each an input and an output. No board of the
// bench has it yet (core/bench-kinds.js): its oscillator's frequency and its supply, the board's, are given.
//
//   const node = pic16Contract({ firmware: { name: 'pic/blink.hex', data: text }, fosc: 4e6 });
//
// Isomorphic ES module, no DOM.
import { Pic16Node } from '../packages/silinx-pic24/src/pic16/index.js';
import { ContractNode } from './bench-contract.js';
import { analogPin, runWithVolts } from './bench-analog.js';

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

// the device as an engine with the contract's run of its own. A firmware not read: finished at once, why logged
class Pic16Engine {
  constructor({ firmware, fosc, vdd }) {
    this.finished = null;
    this.log = [];
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      this.pic = new Pic16Node({ hex: String(firmware.data ?? ''), fosc, vdd });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.pic = new Pic16Node({ fosc, vdd });
    }
    // (its analog pins' voltages too, a circuit's: core/bench-analog.js)
    this.inputs = [...this.pic.pins, ...this.pic.analogPins.map(analogPin)];
    this.outputs = this.pic.pins;
  }

  value(pin) { return this.pic.value(pin); }
  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) { return this.pic.mcu.ports.driven.get(pin) ?? null; }
  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: t1 };
    return runWithVolts((t, e) => this.pic.run(t, e), t1, inputEvents, (pin, v) => this.pic.setAnalog(pin, v));
  }
  messages() { return [...this.log.splice(0), ...(this.finished ? [] : this.pic.messages())]; }
}

/** A PIC16F877A behind the contract. firmware: { name, data } (a .hex's text); fosc: its oscillator (Hz, up to 20 MHz);
 *  volts: its supply, its pins' level. Its state its inputs, replayed on a new engine. */
export const pic16Contract = ({ firmware, fosc = 4e6, volts = 5 }) => new ContractNode({ make: () => new Pic16Engine({ firmware, fosc, vdd: volts }), volts, fidelity: PIC16_FIDELITY });
