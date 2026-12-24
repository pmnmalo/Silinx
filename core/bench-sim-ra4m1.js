// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's Arduino Uno R4 node (#10124; the scheduler: core/bench-sim.js, the contract: core/bench-contract.js): its
// RA4M1 run by silinx-cortexm, its firmware the ELF its build makes (core/ra4m1-compile.js), an Intel HEX or a raw binary
// at 0x4000, after Arduino's bootloader, which is not run. Its pins are the header's, D0 to D13 and A0 to A5, at 5 V, each
// one of the part's (UNO_R4_MINIMA_PINS); the part's other pins keep its names (P012, P013: the TX and RX LEDs').
//
//   const node = unoR4Contract({ firmware: { name: 'uno/build/uno.elf', data } });
//
// Isomorphic ES module, no DOM.
import { Ra4m1Node, RA4M1 } from '../packages/silinx-cortexm/src/index.js';
import { ContractNode } from './bench-contract.js';
import { ArmBoard } from './bench-sim-stm32.js';
import { RA4M1_START } from './ra4m1-compile.js';

/** The Uno R4 Minima's header pins, each its RA4M1's (Arduino's full pinout of the ABX00080; A4 and A5 are SDA and SCL too). */
export const UNO_R4_MINIMA_PINS = {
  D0: 'P301', D1: 'P302', D2: 'P105', D3: 'P104', D4: 'P103', D5: 'P102', D6: 'P106', D7: 'P107', D8: 'P304', D9: 'P303',
  D10: 'P112', D11: 'P109', D12: 'P110', D13: 'P111', A0: 'P014', A1: 'P000', A2: 'P001', A3: 'P002', A4: 'P101', A5: 'P100',
};

/** What silinx-cortexm models of the RA4M1 and what it does not (the node contract's fidelity notes, #5499). */
export const UNO_R4_FIDELITY = [
  { kind: 'models', text: 'the Cortex-M4F instruction by instruction at ICLK (as its clock registers set it): its exceptions, NVIC, SysTick, DSP instructions and FPU' },
  { kind: 'models', text: 'the RA4M1\'s clocks, ports, interrupt links (ICU), AGT timers and SCI0, SCI1, SCI2 and SCI9 as UARTs' },
  { kind: 'approximates', text: 'the instructions\' cycles as the Cortex-M4 manual gives them, no flash wait states; an oscillator is stable as soon as it is started' },
  { kind: 'omits', text: 'Arduino\'s bootloader (the program is started at 0x4000, as after it), the GPT timers and their PWM, the ADC, the DAC, SPI, I²C, CAN, the USB, the RTC, the watchdogs, DMA: each said (their registers read 0)' },
];

/** The part's node with its pins by the board's names. */
class NamedNode extends Ra4m1Node {
  constructor(image, names, circuit) {
    super({ start: RA4M1_START, image, circuit: circuit.map((p) => names[p] ?? p) });
    this.partPin = names;
    this.boardPin = Object.fromEntries(Object.entries(names).map(([name, pin]) => [pin, name]));
    this.pins = this.pins.map((p) => this.boardPin[p] ?? p);
  }

  value(pin) { return super.value(this.partPin[pin] ?? pin); }
  pulled(pin) { return super.pulled(this.partPin[pin] ?? pin); }
  setInput(pin, value) { super.setInput(this.partPin[pin] ?? pin, value); }
  /** Its messages, their pins by the board's names (D12, not P110). */
  messages() { return super.messages().map((m) => ({ ...m, text: m.text.replace(/\bP\d{3}\b/g, (p) => this.boardPin[p] ?? p) })); }

  run(t1, events = []) {
    const r = super.run(t1, events.length ? events.map((e) => ({ ...e, pin: this.partPin[e.pin] ?? e.pin })) : events);
    for (const o of r.outputs) o.pin = this.boardPin[o.pin] ?? o.pin;
    return r;
  }
}

/** The Uno R4 as an engine with the contract's run of its own (wrapped by unoR4Contract); `circuit`: its pins a circuit or
 *  a cable is on, their shorts said there (#10295). */
export class UnoR4Board extends ArmBoard {
  constructor({ pins = UNO_R4_MINIMA_PINS, firmware, circuit = [] } = {}) {
    super({ make: (image) => new NamedNode(image, pins, circuit), sram: RA4M1.sram, base: RA4M1_START, firmware });
  }

  /** What the part itself drives on a pin, by the board's name or the part's (ArmBoard's). */
  strong(pin) { return super.strong(this.node.partPin[pin] ?? pin); }
}

/** An Uno R4 node behind the node contract: `opts` UnoR4Board's, its pins at 5 V; its state its inputs, replayed. */
export const unoR4Contract = (opts) => new ContractNode({ make: () => new UnoR4Board(opts), volts: 5, fidelity: UNO_R4_FIDELITY });
