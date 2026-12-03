// Silinx - a System's STM32 node (#6647, phase 3; the scheduler: core/system-sim.js, the contract:
// core/system-contract.js): the Blue Pill's STM32F103C8 or the Nucleo-F401RE's STM32F401RE run by silinx-cortexm
// (packages/silinx-cortexm, MIT: the Cortex-M core, its FPU, the parts' peripherals), its firmware the program's ELF
// (core/stm32-compile.js builds it), an Intel HEX or a raw binary at the flash's start. Its pins are the part's port
// pins (PA0..PH1), each an input and an output of the node at 3.3 V: a pin's value 0 or 1 when the part drives it (its
// port, or a peripheral's alternate function: a USART's TX, a timer's channel), else its level from outside (a link's,
// its own pull-up or pull-down), null floating. The boards around it (their LEDs, buttons, the Nucleo's ST-Link virtual
// COM port) and the node's kind in a System document come with #6647's boards.
//
//   const node = stm32Contract({ part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true }, firmware: { name: 'n/out/n.elf', data } });
//
// Isomorphic ES module, no DOM: silinx-cortexm has no dependency.
import { Stm32Node, readElf, readHex, readBinary, FLASH_BASE, PARTS } from '../packages/silinx-cortexm/src/index.js';
import { ContractNode } from './system-contract.js';

/** What silinx-cortexm models and what it does not (the node contract's fidelity notes, #5499). */
export const STM32_FIDELITY = [
  { kind: 'models', text: 'the Cortex-M3 or Cortex-M4F instruction by instruction at HCLK (as its RCC sets it): its exceptions, NVIC, SysTick, the M4\'s DSP instructions and FPU' },
  { kind: 'models', text: 'the part\'s RCC, GPIO with their alternate functions, EXTI, USARTs, timers (PWM, output compare, input capture) and ADC1' },
  { kind: 'approximates', text: 'the instructions\' cycles as the Cortex-M3 and M4 manuals give them, a taken branch\'s pipeline refill one cycle, no flash wait states' },
  { kind: 'omits', text: 'SPI, I²C, DMA, the RTC, the watchdogs, the low-power modes\' clocks; their registers read 0, said' },
];

/** A firmware { name, data } as a program's image: an .elf or .bin (bytes), a .hex (text); an Error when it is none. */
export function stm32Image(firmware) {
  const name = String(firmware?.name ?? ''), data = firmware?.data;
  if (/\.elf$/i.test(name)) return readElf(data instanceof Uint8Array ? data : new Uint8Array(data ?? []));
  if (/\.hex$/i.test(name)) return readHex(String(data ?? ''));
  if (/\.bin$/i.test(name)) return readBinary(data instanceof Uint8Array ? data : new Uint8Array(data ?? []), FLASH_BASE);
  throw new Error(`${name || 'no firmware'} is not an .elf, a .hex or a .bin`);
}

/** The STM32 as an engine with the contract's run of its own (wrapped by stm32Contract). A firmware not read: the node
 *  finished at once, its message logged. */
export class Stm32Board {
  constructor({ part = 'stm32f401re', hse = null, firmware } = {}) {
    if (!PARTS[part]) throw new Error(`no STM32 part '${part}'`);
    this.finished = null;
    this.log = [];
    let image;
    try {
      image = stm32Image(firmware);
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      image = { segments: [] };
    }
    this.node = new Stm32Node({ part, hse, image });
    this.inputs = [...this.node.pins];
    this.outputs = [...this.node.pins];
  }

  get now() { return this.node.time; }

  /** A pin's value now: the part's drive, else its level (from outside, a pull), null floating. */
  value(pin) { return this.node.value(pin); }

  /** Whether a pin is pulled now, not driven (a weak level: a circuit's switch on it wins). */
  pulled(pin) { return this.node.pulled(pin); }

  /** Its registers now: R0..R12, SP, LR, PC, xPSR. */
  registers() {
    const c = this.node.cpu, out = {};
    for (let i = 0; i < 13; i++) out[`R${i}`] = c.r[i];
    return { ...out, SP: c.r[13], LR: c.r[14], PC: c.pc, xPSR: c.xpsr };
  }

  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: Math.max(t1, this.now) };
    return this.node.run(t1, inputEvents);
  }

  /** Its log since the last call (the firmware's refusal first), its times in ps. */
  messages() {
    const own = this.log.splice(0);
    return [...own, ...this.node.messages()];
  }
}

/** An STM32 node behind the node contract (core/system-contract.js): `opts` Stm32Board's ({ part, hse, firmware }), its
 *  pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const stm32Contract = (opts) => new ContractNode({ make: () => new Stm32Board(opts), volts: 3.3, fidelity: STM32_FIDELITY });
