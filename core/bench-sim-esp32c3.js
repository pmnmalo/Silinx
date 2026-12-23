// Silinx - an ESP32-C3's engine for a program in C behind the node contract (#9232, phase 2; the scheduler:
// core/bench-sim.js, the contract: core/bench-contract.js): the chip run by silinx-riscv (packages/silinx-riscv, MIT: its
// RISC-V core instruction by instruction, its pins, UARTs, system timer, interrupt matrix, clocks and watchdogs), its
// program's segments in the SRAM. Its pins are the chip's GPIOs (GPIO0…GPIO21), each an input and an output of the node
// at 3.3 V: a pin's value 0 or 1 when the chip drives it, else its level from outside or its own pull's, null floating.
//
// It runs a node's program in C, its Build's .hex (core/esp32c3-device-build.js); its MicroPython is another engine's
// (core/bench-sim-esp32.js). It has no console of its own: its printf is on UART0, GPIO21 and GPIO20.
//
//   const node = esp32c3Contract({ program: { name: 'c3/build/c3.hex', data: text } });
//   const node = esp32c3Contract({ image: { entry, segments: [{ address, data }] } });
//
// Isomorphic ES module, no DOM: silinx-riscv has no dependency.
import { Esp32c3Node, IRAM } from '../packages/silinx-riscv/src/index.js';
import { ContractNode } from './bench-contract.js';
import { esp32c3HexProgram } from './esp32c3-compile.js';

/** What silinx-riscv models of the ESP32-C3 and what it does not (the node contract's fidelity notes, #5499). */
export const ESP32C3_FIDELITY = [
  { kind: 'models', text: 'the ESP32-C3\'s RISC-V core (RV32IMC) instruction by instruction at the CPU\'s clock as the program sets it: its exceptions, its interrupts and their priorities' },
  { kind: 'models', text: 'its GPIO with the GPIO matrix, the pulls and the pins\' interrupts, UART0 and UART1, the system timer, the interrupt matrix, and the watchdogs, on after a reset as on the chip' },
  { kind: 'approximates', text: 'the instructions\' cycles: Espressif gives none; one each, 3 for a jump or a taken branch, 33 for a division, no cache and no flash wait states' },
  { kind: 'approximates', text: 'the clocks: they change at once, the RC oscillators at their nominal frequencies' },
  { kind: 'omits', text: 'the chip\'s ROM and its boot, the flash (a program is in the SRAM), the memory protection' },
  { kind: 'omits', text: 'the timer groups\' timers, the LED PWM, SPI, I²C, the ADC, RMT, the DMA, the USB serial port, Wi-Fi and Bluetooth: each said when a program uses it (its registers read 0)' },
];

/** The ESP32-C3 as an engine with the contract's run of its own (wrapped by esp32c3Contract). */
class Esp32c3Board {
  constructor({ image = null, program = null }) {
    const p = image ? {} : esp32c3HexProgram(program?.name ?? '', program?.data ?? '');
    // (a firmware that is not one: said, the chip left empty, never run)
    this.refused = p.error ? [{ kind: 'error', time: 0, text: p.error }] : [];
    this.node = new Esp32c3Node({ image: image ?? { entry: p.entry ?? IRAM, segments: (p.segments ?? []).map((s) => ({ address: s.address, data: s.bytes })) } });
    this.inputs = [...this.node.pins];
    this.outputs = [...this.node.pins];
    this.finished = p.error ? 'error' : null;
  }

  get now() { return this.node.time; }

  /** A pin's value now: the chip's drive, else its level (from outside, a pull), null floating. */
  value(pin) { return this.node.value(pin); }

  /** Whether a pin is pulled now, not driven (a weak level: a circuit's switch on it wins). */
  pulled(pin) { return this.node.pulled(pin); }

  run(t1, inputEvents = []) { return this.finished ? { outputs: [], t: t1 } : this.node.run(t1, inputEvents); }

  messages() { return [...this.refused.splice(0), ...this.node.messages()]; }
}

/** An ESP32-C3 node behind the node contract: its pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const esp32c3Contract = (opts) => new ContractNode({ make: () => new Esp32c3Board(opts), volts: 3.3, fidelity: ESP32C3_FIDELITY });
