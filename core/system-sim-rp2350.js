// Silinx - a System's Raspberry Pi Pico 2 node (#6644; the scheduler: core/system-sim.js): its RP2350 in MicroPython,
// behavioural and said so; since #7038 the node where MicroPython's firmware cannot be read (the static site), the
// emulated one (core/system-sim-rp2350-emu.js) everywhere else. No emulator runs the RP2350's cores (rp2040js has the RP2040's Cortex-M0+ only), so its program
// runs as an ESP32's does (core/system-sim-esp32.js: MicroPython's WebAssembly port in a Worker of its own, or under JSPI,
// each line of Python 1 µs) with the RP2 port's `machine` (core/esp32-python.js: its pins GP<n>, "LED" its GP25,
// Pin.toggle(), ADC's channels, the default pins of its UART, SPI and I2C buses: core/system-doc.js MCU_BOARDS' pico2).
//
//   await prepareEsp32(['pico2']);
//   const node = new Rp2350Node({ id: 'pico2', program: { name: 'pico2/main.py', data } });
//
// Isomorphic ES module, no DOM.
import { Esp32Node } from './system-sim-esp32.js';

/** What the behavioural Raspberry Pi Pico 2 models and what it does not (the node contract's fidelity notes). */
export const RP2350_FIDELITY = [
  { kind: 'models', text: 'a Raspberry Pi Pico 2 in MicroPython, behavioural: MicroPython\'s WebAssembly port runs the program with Silinx\'s machine (the RP2 port\'s Pin, UART, Timer, PWM, ADC, SPI, I2C) and time; each line of Python 1 µs, a sleep its time' },
  { kind: 'approximates', text: 'the timing of the program (a line\'s time, not the RP2350\'s), a UART\'s, a PWM\'s, SPI\'s and I²C\'s pins as their waveforms at the program\'s rates, a Timer\'s callback between two lines (its own lines untimed), an ADC\'s reading its pin\'s logic level (0 or full scale), its temperature sensor 27 °C' },
  { kind: 'omits', text: 'interrupts (Pin.irq), the PIO state machines, analog voltages, SPI and I²C peripheral modes, the second core, the real firmware (no RP2350 emulator: its Cortex-M33 and Hazard3 cores not run)' },
];

/** A Pico 2 node: an ESP32's MicroPython node on the Pico 2's board (its pins, its port), its own fidelity notes. */
export class Rp2350Node extends Esp32Node {
  /** id: the node's (its engine made by prepareEsp32); program: { name, data } (a .py); files: its folder's other files;
   *  note: why it is behavioural (#7038: the firmware not read), a warning at its start. */
  constructor({ id, board = 'pico2', program, files = [], note = null }) {
    super({ id, board, program, files });
    this.fidelity = RP2350_FIDELITY;
    if (note) this.log.push({ kind: 'warning', time: 0, text: note });
  }
}
