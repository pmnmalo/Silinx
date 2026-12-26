// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's Arduino Uno R4 node (#10124; the scheduler: core/bench-sim.js, the contract: core/bench-contract.js): its
// RA4M1 run by silinx-cortexm, its firmware the ELF its build makes (core/ra4m1-compile.js), an Intel HEX or a raw binary
// at 0x4000, after Arduino's bootloader, which is not run. Its pins are the header's, D0 to D13 and A0 to A5, at 5 V, each
// one of the part's (UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS by its board); the part's other pins keep its names (the Minima's
// P012, P013: its TX and RX LEDs'; the WiFi's P109, P110: its USB's serial port's).
//
//   const node = unoR4Contract({ firmware: { name: 'uno/build/uno.elf', data } });
//
// Isomorphic ES module, no DOM.
import { UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS } from './uno-r4-pins.js';
import { Ra4m1Node, RA4M1 } from '../packages/silinx-cortexm/src/index.js';
import { ContractNode } from './bench-contract.js';
import { adcPins } from './bench-analog.js';
import { ArmBoard } from './bench-sim-stm32.js';
import { RA4M1_START } from './ra4m1-compile.js';

export { UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS };
const PINS = { 'uno-r4-minima': UNO_R4_MINIMA_PINS, 'uno-r4-wifi': UNO_R4_WIFI_PINS };

/** What silinx-cortexm models of the RA4M1 and what it does not (the node contract's fidelity notes, #5499). */
export const UNO_R4_FIDELITY = [
  { kind: 'models', text: 'the Cortex-M4F instruction by instruction at ICLK (as its clock registers set it): its exceptions, NVIC, SysTick, DSP instructions and FPU' },
  { kind: 'models', text: 'the RA4M1\'s clocks, ports, interrupt links (ICU), AGT timers, GPT timers with their PWM, 14-bit ADC, SPI0 and SPI1, IIC0 and IIC1, and SCI0, SCI1, SCI2 and SCI9 as UARTs' },
  { kind: 'approximates', text: 'the instructions\' cycles as the Cortex-M4 manual gives them, no flash wait states; an oscillator is stable as soon as it is started' },
  { kind: 'approximates', text: 'an ADC input at its circuit\'s voltage, else its pin\'s level, 0 V or 5 V, with no noise and no error; the temperature sensor at 25 °C' },
  { kind: 'omits', text: 'Arduino\'s bootloader (the program is started at 0x4000, as after it), the GPT timers\' input capture, dead time and starts by a pin, the ADC\'s triggers, group scan and comparison, the DAC, CAN, the USB, the RTC, the watchdogs, DMA: each said' },
];

/** The Uno R4 WiFi's: the same part's, and what of the board itself is simulated. */
export const UNO_R4_WIFI_FIDELITY = [
  ...UNO_R4_FIDELITY,
  { kind: 'models', text: 'the 12 x 8 LED matrix, scanned by the program on its eleven pins' },
  { kind: 'approximates', text: 'an LED of the matrix: its share of the last 50 ms against 1/96, an LED scanned alone; that much or more is fully lit, less is dimmer' },
  { kind: 'approximates', text: 'the USB serial port: the ESP32-S3 between SCI9 (P109, P110) and the USB is a plain wire' },
  { kind: 'omits', text: 'the ESP32-S3: its Wi-Fi, its Bluetooth and its own program (nothing answers on SCI1); the Qwiic connector, the battery pin (VRTC) and OFF' },
];

/** The part's node with its pins by the board's names. */
class NamedNode extends Ra4m1Node {
  constructor(image, names, circuit, pullUp) {
    super({ start: RA4M1_START, image, circuit: circuit.map((p) => names[p] ?? p), pullUp: pullUp.map((p) => names[p] ?? p) });
    this.partPin = names;
    this.boardPin = Object.fromEntries(Object.entries(names).map(([name, pin]) => [pin, name]));
    this.pins = this.pins.map((p) => this.boardPin[p] ?? p);
  }

  value(pin) { return super.value(this.partPin[pin] ?? pin); }
  pulled(pin) { return super.pulled(this.partPin[pin] ?? pin); }
  setInput(pin, value) { super.setInput(this.partPin[pin] ?? pin, value); }
  setAnalog(pin, volts) { super.setAnalog(this.partPin[pin] ?? pin, volts); }
  /** Its messages, their pins by the board's names (D12, not P110). */
  messages() { return super.messages().map((m) => ({ ...m, text: m.text.replace(/\bP\d{3}\b/g, (p) => this.boardPin[p] ?? p) })); }

  run(t1, events = []) {
    const r = super.run(t1, events.length ? events.map((e) => ({ ...e, pin: this.partPin[e.pin] ?? e.pin })) : events);
    for (const o of r.outputs) o.pin = this.boardPin[o.pin] ?? o.pin;
    return r;
  }
}

/** The Uno R4 as an engine with the contract's run of its own (wrapped by unoR4Contract); `board`: which, the Minima; `circuit`: its pins a circuit or
 *  a cable is on, their shorts said there (#10295); `pullUp`: those an I²C cable pulls up (#10124). */
export class UnoR4Board extends ArmBoard {
  constructor({ board = 'uno-r4-minima', firmware, circuit = [], pullUp = [] } = {}) {
    super({ make: (image) => new NamedNode(image, PINS[board], circuit, pullUp), analog: adcPins({ kind: 'mcu', board }), sram: RA4M1.sram, base: RA4M1_START, firmware });
  }

  /** What the part itself drives on a pin, by the board's name or the part's (ArmBoard's). */
  strong(pin) { return super.strong(this.node.partPin[pin] ?? pin); }
}

/** An Uno R4 node behind the node contract: `opts` UnoR4Board's, its pins at 5 V; its state its inputs, replayed. */
export const unoR4Contract = (opts) => new ContractNode({ make: () => new UnoR4Board(opts), volts: 5, fidelity: opts.board === 'uno-r4-wifi' ? UNO_R4_WIFI_FIDELITY : UNO_R4_FIDELITY });
