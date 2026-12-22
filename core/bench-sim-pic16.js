// Silinx - the PIC16F877A behind the device contract (#5506; core/bench-contract.js), run by silinx-pic24/pic16 (MIT: its
// core and peripherals): its firmware a given .hex, its pins RA0 to RE2, each an input and an output. No board of the
// bench has it yet (core/bench-kinds.js): its oscillator's frequency and its supply, the board's, are given.
//
//   const node = pic16Contract({ firmware: { name: 'pic/blink.hex', data: text }, fosc: 4e6 });
//
// Isomorphic ES module, no DOM.
import { Pic16Node } from '../packages/silinx-pic24/src/pic16/index.js';
import { ContractNode } from './bench-contract.js';

/** What silinx-pic24/pic16 models and what it does not (the contract's fidelity notes, #5499). */
export const PIC16_FIDELITY = [
  { kind: 'models', text: 'the PIC16F877A instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, the USART\'s asynchronous mode, interrupts, Sleep, resets and configuration word, from its data sheet (DS39582C), not yet checked against MPLAB X\'s simulator' },
  { kind: 'approximates', text: 'the watchdog\'s time-out, its typical 18 ms (7 to 33 ms on a real device)' },
  { kind: 'approximates', text: 'a bit the USART receives, read once at its middle, not by three samples\' majority' },
  { kind: 'approximates', text: 'what is unknown after a power-on (the RAM, the ports\' latches), 0' },
  { kind: 'omits', text: 'the A/D converter, the CCP modules, the MSSP (SPI, I²C), the data EEPROM\'s writes, the comparators and their reference, the Parallel Slave Port, the USART\'s synchronous modes' },
  { kind: 'omits', text: 'the MCLR pin, Timer1\'s own crystal, the pins\' voltages and currents' },
];

// the device as an engine with the contract's run of its own. A firmware not read: finished at once, why logged
class Pic16Engine {
  constructor({ firmware, fosc }) {
    this.finished = null;
    this.log = [];
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      this.pic = new Pic16Node({ hex: String(firmware.data ?? ''), fosc });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.pic = new Pic16Node({ fosc });
    }
    this.inputs = this.outputs = this.pic.pins;
  }

  value(pin) { return this.pic.value(pin); }
  run(t1, inputEvents) { return this.finished ? { outputs: [], t: t1 } : this.pic.run(t1, inputEvents); }
  messages() { return [...this.log.splice(0), ...(this.finished ? [] : this.pic.messages())]; }
}

/** A PIC16F877A behind the contract. firmware: { name, data } (a .hex's text); fosc: its oscillator (Hz, up to 20 MHz);
 *  volts: its supply, its pins' level. Its state its inputs, replayed on a new engine. */
export const pic16Contract = ({ firmware, fosc = 4e6, volts = 5 }) => new ContractNode({ make: () => new Pic16Engine({ firmware, fosc }), volts, fidelity: PIC16_FIDELITY });
