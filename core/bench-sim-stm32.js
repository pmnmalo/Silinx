// Silinx - a System's STM32 node (#6647, phase 3; the scheduler: core/bench-sim.js, the contract:
// core/bench-contract.js): the Blue Pill's STM32F103C8, the Nucleo-F401RE's STM32F401RE, the Nucleo-F446RE's STM32F446RE or the Black Pill's STM32F411CE run by silinx-cortexm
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
import { Stm32Node, readElf, readHex, readBinary, FLASH_BASE, SRAM_BASE, PARTS } from '../packages/silinx-cortexm/src/index.js';
import { ContractNode, countPulls } from './bench-contract.js';
import { ArmCalls } from './stm32-debug.js';
import { memoryRows } from './bench-debug.js';
import { analogPin, runWithVolts, STM32_ADC_PINS } from './bench-analog.js';

/** What silinx-cortexm models and what it does not (the node contract's fidelity notes, #5499). */
export const STM32_FIDELITY = [
  { kind: 'models', text: 'the Cortex-M3 or Cortex-M4F instruction by instruction at HCLK (as its RCC sets it): its exceptions, NVIC, SysTick, the M4\'s DSP instructions and FPU' },
  { kind: 'models', text: 'the part\'s RCC, GPIO with their alternate functions, EXTI, USARTs, timers (PWM, output compare, input capture), ADC1, and SPI1 and I2C1 as masters' },
  { kind: 'approximates', text: 'the instructions\' cycles as the Cortex-M3 and M4 manuals give them, a taken branch\'s pipeline refill one cycle, no flash wait states' },
  { kind: 'omits', text: 'SPI1\'s and I2C1\'s slave modes, their CRC and PEC, SMBus, the other SPIs and I²Cs, DMA, the RTC, the watchdogs, the low-power modes\' clocks: each said (the peripherals\' registers read 0)' },
];

/** A firmware { name, data } as a program's image: an .elf or .bin (bytes, a .bin's at `base`), a .hex (text); an Error when it is none. */
export function stm32Image(firmware, base = FLASH_BASE) {
  const name = String(firmware?.name ?? ''), data = firmware?.data;
  if (/\.elf$/i.test(name)) return readElf(data instanceof Uint8Array ? data : new Uint8Array(data ?? []));
  if (/\.hex$/i.test(name)) return readHex(String(data ?? ''));
  if (/\.bin$/i.test(name)) return readBinary(data instanceof Uint8Array ? data : new Uint8Array(data ?? []), base);
  throw new Error(`${name || 'no firmware'} is not an .elf, a .hex or a .bin`);
}

// its registers in the waves, R0..R14 (R13 its SP, R14 its LR)
const REG_NAMES = [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR'];

/** A silinx-cortexm part as an engine with the contract's run of its own (an STM32's; an Uno R4's, core/bench-sim-ra4m1.js).
 *  make(image): its node (soc-node.js's); analog: its pins an ADC reads; sram: its bytes; base: a .bin's address. A firmware
 *  not read: the node finished at once, its message logged. */
export class ArmBoard {
  constructor({ make, analog = [], sram, base = FLASH_BASE, firmware }) {
    this.finished = null;
    this.log = [];
    let image;
    try {
      image = stm32Image(firmware, base);
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      image = { segments: [] };
    }
    this.node = make(image);
    // (its ADC's pins' voltages too, #9268: a circuit's, core/bench-analog.js; none given, their levels', 0 V or 3.3 V)
    this.inputs = [...this.node.pins, ...analog.filter(p => this.node.pins.includes(p)).map(analogPin)];
    this.outputs = [...this.node.pins];
    this.sram = sram;
    // (its program's variables, its globals of up to 4 bytes in its ELF, #7068: core/stm32-debug.js; its registers' changes;
    // its debugger: its breakpoints, its steps, its call stack; its program then run instruction by instruction, runProgram)
    this.vars = firmware?.vars ?? [];
    this.data = firmware?.debug?.data ?? [];
    this.onVar = null;
    this.onReg = null;
    this.dbg = new ArmCalls(firmware);
    this.hit = null;
    this.pulls = countPulls(this.node.soc, 'pinChanged', pin => [pin], pin => this.node.pulled(pin));
    const plain = this.node.runTo.bind(this.node);
    this.node.runTo = t => (this.onVar || this.onReg || this.dbg.active || this.dbg.halted ? this.runProgram(t) : plain(t));
  }

  // a variable's value now: its bytes in the SRAM, little-endian
  varValue(v) { const bus = this.node.soc.cpu.bus; let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + bus.read(v.addr + k, 1); return x; }

  /** Its variables' changes from now on (a Simulate run's waves, #7068): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    this.varLast = this.vars.map(v => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    if (this.vars.length) this.onVar = on;
  }

  // the program run instruction by instruction to t: a breakpoint before one, a step after one; its variables and
  // registers checked after each; stopped, it waits (it catches up once resumed); a locked-up core's time on
  runProgram(t) {
    const soc = this.node.soc, cpu = soc.cpu, dbg = this.dbg;
    if (dbg.halted) return;
    while (soc.ps < t && !cpu.lockup && !cpu.halted) {
      // (before an instruction, not in a sleep: its PC the next one's then)
      const where = dbg.active && !cpu.sleeping ? dbg.check(cpu.pc) : null;
      if (where) { this.halt(where); return; }
      const pc0 = cpu.pc, sp0 = cpu.r[13], n0 = cpu.instructions;
      cpu.step(Math.max(1, Math.ceil((t - soc.ps) / soc.psPerCycle)));
      // (asleep, nothing ran; a loop of one instruction ran it and is back at it, #10474)
      if (dbg.active && (cpu.pc !== pc0 || cpu.instructions !== n0)) dbg.after(pc0, sp0, cpu.pc, cpu.r[14], cpu.instructions === n0);
      if (this.onVar) for (let i = 0; i < this.vars.length; i++) { const x = this.varValue(this.vars[i]); if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(this.vars[i].name, soc.ps, x); } }
      if (this.onReg) {
        const last = this.regLast, r = cpu.r;
        for (let i = 0; i < 15; i++) if (r[i] !== last[i]) { last[i] = r[i]; this.onReg?.(REG_NAMES[i], soc.ps, r[i] >>> 0); }
        if (cpu.xpsr !== last[15]) { last[15] = cpu.xpsr; this.onReg?.('xPSR', soc.ps, cpu.xpsr >>> 0); }
      }
    }
    if (cpu.lockup && soc.ps < t) soc.ps = t;
  }

  // stopped before the instruction at PC (`where`: its file and line, when known)
  halt(where) { this.dbg.halted = true; this.hit = { pc: this.node.cpu.pc, t: this.node.soc.ps, ...where }; }

  /** The stop since the last call ({ pc, t (ps), file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run again after a stop (core/bench-debug.js resume's: on, a step, to a line), or { error }. */
  resume(o = {}) { return this.dbg.resume(o, this.node.cpu.pc); }

  /** Stop before the next instruction (Pause). */
  pause() { this.dbg.pause(); }

  /** Whether its program can be debugged (its ELF's lines), and whether it is now (the scheduler's windows narrowed). */
  debuggable() { return this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }

  /** Where it stopped, for the debugger's panels: its call stack and its SRAM's rows (its globals', its stack's top: its
   *  SP the last word pushed, a full descending stack's). */
  debugState() {
    const c = this.node.cpu;
    return { stack: this.dbg.stack(c.pc), memory: memoryRows(a => c.bus.read(a, 1), { labels: this.data, sp: (c.r[13] >>> 0) - 1, down: true, start: SRAM_BASE, end: SRAM_BASE + this.sram - 1 }) };
  }

  /** Its registers in a Simulate run's waves: [name, width] each, R0..R12, SP, LR, xPSR (its PC left out: it changes at
   *  every instruction). */
  regNames() { return [...REG_NAMES, 'xPSR'].map(n => [n, 32]); }

  /** Its registers' changes from now on: `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (!on) return;
    const c = this.node.cpu;
    this.regLast = [...Array.from({ length: 15 }, (_, i) => c.r[i]), c.xpsr];
    this.regNames().forEach(([n], i) => on(n, this.now, this.regLast[i] >>> 0));
  }

  get now() { return this.node.time; }

  /** A pin's value now: the part's drive, else its level (from outside, a pull), null floating. */
  value(pin) { return this.node.value(pin); }

  /** Whether a pin is pulled now, not driven (a weak level: a circuit's switch on it wins). */
  pulled(pin) { return this.node.pulled(pin); }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return this.pulls.n; }

  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) {
    const p = this.node.soc.pins.get(pin);
    return p && !p.openDrain ? p.driven ?? null : null;
  }

  /** Its registers now: R0..R12, SP, LR, PC, xPSR. */
  registers() {
    const c = this.node.cpu, out = {};
    for (let i = 0; i < 13; i++) out[`R${i}`] = c.r[i];
    return { ...out, SP: c.r[13], LR: c.r[14], PC: c.pc, xPSR: c.xpsr };
  }

  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: Math.max(t1, this.now) };
    return runWithVolts((t, e) => this.node.run(t, e), t1, inputEvents, (pin, v) => this.node.soc.setAnalog(pin, v));
  }

  /** Its log since the last call (the firmware's refusal first), its times in ps. */
  messages() {
    const own = this.log.splice(0);
    return [...own, ...this.node.messages()];
  }
}

/** The STM32's (wrapped by stm32Contract). */
export class Stm32Board extends ArmBoard {
  constructor({ part = 'stm32f401re', hse = null, firmware, circuit = [] } = {}) {
    if (!PARTS[part]) throw new Error(`no STM32 part '${part}'`);
    super({ make: image => new Stm32Node({ part, hse, image, circuit }), analog: STM32_ADC_PINS, sram: PARTS[part].sram, firmware });
  }
}

/** An STM32 node behind the node contract (core/bench-contract.js): `opts` Stm32Board's ({ part, hse, firmware }), its
 *  pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const stm32Contract = (opts) => new ContractNode({ make: () => new Stm32Board(opts), volts: 3.3, fidelity: STM32_FIDELITY });
