// Silinx - a System's MSP430 node (#6648, phase 4a; the scheduler: core/system-sim.js, the contract:
// core/system-contract.js): the MSP-EXP430G2ET's MSP430G2553 or the MSP-EXP430FR2433's MSP430FR2433 run by
// silinx-msp430 (packages/silinx-msp430, MIT: the MSP430 and MSP430X CPUs, the devices' peripherals), its firmware the
// program's Intel HEX (msp430-elf-objcopy's, @silinx/msp430-gcc's build) or TI-TXT. Its pins are the device's port pins
// (P1.0..P2.7, the FR2433's P3.0..P3.2 too), each an input and an output of the node at 3.3 V: a pin's value 0 or 1 when
// the device drives it (its port, or a peripheral's function: a UART's TXD, a timer's output), else its level from
// outside (a link's, its own pull-up or pull-down), null floating. The LaunchPads around it (their LEDs, buttons, the
// eZ-FET's back-channel UART) and the node's kind in a System document come with #6648's boards (phase 4b).
//
//   const node = msp430Contract({ device: 'MSP430G2553', firmware: { name: 'n/n.hex', data: text } });
//
// Isomorphic ES module, no DOM: silinx-msp430 has no dependency.
import { Msp430Node, parseImage, deviceByName } from '../packages/silinx-msp430/src/index.js';
import { ContractNode } from './system-contract.js';

/** What silinx-msp430 models and what it does not (the node contract's fidelity notes, #5499). */
export const MSP430_FIDELITY = [
  { kind: 'models', text: 'the MSP430 or MSP430X CPU instruction by instruction at MCLK, each instruction\'s cycles by TI\'s tables, its interrupts and low-power modes' },
  { kind: 'models', text: 'the device\'s clocks, watchdog, ports with their pin interrupts and functions, Timer_A (PWM, compare, capture), UARTs, ADC and (the FR2433\'s) RTC counter' },
  { kind: 'approximates', text: 'the DCO at its calibrated or typical frequency (no spread, no drift), the FLL locked at once, a UART\'s received bit sampled once at its middle' },
  { kind: 'omits', text: 'SPI, I²C, the comparator, the G2553\'s flash controller, the FR2433\'s CRC and MPY32, the LPMx.5 modes' },
];

/** A firmware { name, data } as a program's bytes: an Intel HEX or a TI-TXT (text); an Error when it is neither. */
export function msp430Image(firmware) {
  const name = String(firmware?.name ?? ''), data = firmware?.data;
  if (!/\.(hex|txt)$/i.test(name)) throw new Error(`${name || 'no firmware'} is not a .hex (Intel HEX) or a .txt (TI-TXT)`);
  return parseImage(typeof data === 'string' ? data : new TextDecoder().decode(data ?? new Uint8Array()));
}

/** The MSP430 as an engine with the contract's run of its own (wrapped by msp430Contract). A firmware not read: the node
 *  finished at once, its message logged. */
export class Msp430Board {
  constructor({ device = 'MSP430G2553', firmware } = {}) {
    deviceByName(device);
    this.finished = null;
    this.log = [];
    let image = [];
    try {
      image = msp430Image(firmware);
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
    }
    try {
      this.node = new Msp430Node({ device, image });
    } catch (e) {
      // (a byte outside the device's memory: the firmware is another device's)
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.node = new Msp430Node({ device });
    }
    this.inputs = [...this.node.pins];
    this.outputs = [...this.node.pins];
  }

  get now() { return this.node.time; }

  /** A pin's value now: the device's drive, else its level (from outside, a pull), null floating. */
  value(pin) { return this.node.value(pin); }

  /** Whether a pin is pulled now, not driven (a weak level: a circuit's switch on it wins). */
  pulled(pin) { return this.node.pulled(pin); }

  /** Its registers now: R4..R15, PC, SP, SR. */
  registers() {
    const c = this.node.cpu, out = {};
    for (let i = 4; i < 16; i++) out[`R${i}`] = c.r[i];
    return { ...out, PC: c.pc, SP: c.sp, SR: c.sr };
  }

  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: Math.max(t1, this.now) };
    return this.node.run(t1, inputEvents);
  }

  /** Its log since the last call (the firmware's refusal first), its times in ps. */
  messages() {
    return [...this.log.splice(0), ...this.node.messages()];
  }
}

/** An MSP430 node behind the node contract (core/system-contract.js): `opts` Msp430Board's ({ device, firmware }), its
 *  pins at 3.3 V (the LaunchPads' supply); its state its inputs, replayed on a new engine. */
export const msp430Contract = (opts) => new ContractNode({ make: () => new Msp430Board(opts), volts: 3.3, fidelity: MSP430_FIDELITY });
