// Silinx - a System's MSP430 node (#6648, phase 4a; the scheduler: core/bench-sim.js, the contract:
// core/bench-contract.js): the MSP-EXP430G2ET's MSP430G2553 or the MSP-EXP430FR2433's MSP430FR2433 run by
// silinx-msp430 (packages/silinx-msp430, MIT: the MSP430 and MSP430X CPUs, the devices' peripherals), its firmware the
// program's ELF or Intel HEX (msp430-elf-gcc's, @silinx/msp430-gcc's build: core/msp430-device-build.js) or a TI-TXT. Its
// pins are the device's port pins (P1.0..P2.7, the FR2433's P3.0..P3.2 too), each an input and an output of the node at
// 3.3 V: a pin's value 0 or 1 when the device drives it (its port, or a peripheral's function: a UART's TXD, a timer's
// output), else its level from outside (a link's, its own pull-up or pull-down), null floating. The LaunchPads around it
// (their LEDs, buttons, the eZ-FET's backchannel UART) are its board's (core/bench-doc.js MCU_BOARDS, core/bench-emu.js),
// its kind 'mcu:msp430' (core/bench-kinds.js). Its debugger (#7071, phase 4b): its breakpoints, steps and call stack
// (core/msp430-debug.js Msp430Calls), its variables and registers in a Simulate run's waves, as an STM32's.
//
//   const node = msp430Contract({ device: 'MSP430G2553', crystal: false, firmware: { name: 'n/n.hex', data: text } });
//
// Isomorphic ES module, no DOM: silinx-msp430 has no dependency.
import { Msp430Node, parseImage, parseElf, deviceByName } from '../packages/silinx-msp430/src/index.js';
import { ContractNode } from './bench-contract.js';
import { Msp430Calls, msp430Memory } from './msp430-debug.js';
import { analogPin, runWithVolts } from './bench-analog.js';

/** What silinx-msp430 models and what it does not (the node contract's fidelity notes, #5499). */
export const MSP430_FIDELITY = [
  { kind: 'models', text: 'the MSP430 or MSP430X CPU instruction by instruction at MCLK, each instruction\'s cycles by TI\'s tables, its interrupts and low-power modes' },
  { kind: 'models', text: 'the device\'s clocks, watchdog, ports with their pin interrupts and functions, Timer_A (PWM, compare, capture), UARTs, SPI and I²C masters, ADC, (the G2553\'s) Comparator_A+ and flash controller, (the FR2433\'s) RTC counter and MPY32' },
  { kind: 'approximates', text: 'the DCO at its calibrated or typical frequency (no spread, no drift), the FLL locked at once, a UART\'s received bit sampled once at its middle, an I²C slave answering in time (no clock stretching)' },
  { kind: 'omits', text: 'SPI\'s and I²C\'s slave modes, the FR2433\'s CRC, the LPMx.5 modes' },
];

/** A firmware { name, data } as a program's bytes: an ELF (bytes), an Intel HEX or a TI-TXT (text); an Error when it is
 *  none of them. */
export function msp430Image(firmware) {
  const name = String(firmware?.name ?? ''), data = firmware?.data;
  if (/\.elf$/i.test(name)) return parseElf(data instanceof Uint8Array ? data : new Uint8Array(data ?? []));
  if (!/\.(hex|txt)$/i.test(name)) throw new Error(`${name || 'no firmware'} is not an .elf, a .hex (Intel HEX) or a .txt (TI-TXT)`);
  return parseImage(typeof data === 'string' ? data : new TextDecoder().decode(data ?? new Uint8Array()));
}

/** The MSP430 as an engine with the contract's run of its own (wrapped by msp430Contract). A firmware not read: the node
 *  finished at once, its message logged. */
export class Msp430Board {
  constructor({ device = 'MSP430G2553', crystal = true, firmware } = {}) {
    this.device = deviceByName(device).name;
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
      this.node = new Msp430Node({ device, image, crystal });
    } catch (e) {
      // (a byte outside the device's memory: the firmware is another device's)
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.node = new Msp430Node({ device, crystal });
    }
    // (its ADC's pins' voltages too, A0..A7 on P1.0..P1.7, #9268: a circuit's, core/bench-analog.js)
    this.inputs = [...this.node.pins, ...this.node.pins.filter(p => /^P1_[0-7]$/.test(p)).map(analogPin)];
    this.outputs = [...this.node.pins];
    // (its program's variables, its globals of up to 4 bytes in its ELF, core/msp430-debug.js; its registers' changes;
    // its debugger: its breakpoints, its steps, its call stack; each checked around each instruction while on)
    this.vars = firmware?.vars ?? [];
    this.data = firmware?.debug?.data ?? [];
    this.onVar = null;
    this.onReg = null;
    this.dbg = new Msp430Calls(firmware);
    this.hit = null;
    this.hook();
  }

  // the node's hooks around each instruction: on while a debugger, a variable or a register is watched
  hook() {
    const on = this.onVar || this.onReg || this.dbg.active || this.dbg.halted;
    const cpu = this.node.cpu, dbg = this.dbg;
    let n0 = 0;   // (the instructions run before this step: a loop of one instruction ran it and is back at it, #10474)
    this.node.before = on ? () => {
      if (dbg.halted) return false;
      // (before an instruction, not in a sleep: its PC the next one's then)
      const where = dbg.active && !cpu.sleeping ? dbg.check(cpu.pc) : null;
      if (where) { this.halt(where); return false; }
      n0 = cpu.instructions;
      return true;
    } : null;
    this.node.after = on ? (pc0, sp0) => {
      if (dbg.active && (cpu.pc !== pc0 || cpu.instructions !== n0 || cpu.tookInterrupt)) dbg.after(pc0, sp0, cpu.pc, cpu.sp, a => cpu.bus.read16(a), cpu.tookInterrupt);
      const t = this.now;
      if (this.onVar) for (let i = 0; i < this.vars.length; i++) { const x = this.varValue(this.vars[i]); if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(this.vars[i].name, t, x); } }
      if (this.onReg) for (const [n] of this.regNames()) { const x = this.reg(n); if (x !== this.regLast[n]) { this.regLast[n] = x; this.onReg?.(n, t, x); } }
    } : null;
  }

  // a variable's value now: its bytes in the RAM, little-endian
  varValue(v) { const bus = this.node.cpu.bus; let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + bus.read8(v.addr + k); return x; }

  /** Its variables' changes from now on (a Simulate run's waves): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    this.varLast = this.vars.map(v => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    if (this.vars.length) { this.onVar = on; this.hook(); }
  }

  // stopped before the instruction at PC (`where`: its file and line, when known)
  halt(where) { this.dbg.halted = true; this.hit = { pc: this.node.cpu.pc, t: this.now, ...where }; }

  /** The stop since the last call ({ pc, t (ps), file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run again after a stop (core/bench-debug.js resume's: on, a step, to a line), or { error }. */
  resume(o = {}) { const r = this.dbg.resume(o, this.node.cpu.pc); this.hook(); return r; }

  /** Stop before the next instruction (Pause). */
  pause() { this.dbg.pause(); this.hook(); }

  /** Whether its program can be debugged (its ELF's lines), and whether it is now (the scheduler's windows narrowed). */
  debuggable() { return this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }

  /** Where it stopped, for the debugger's panels: its call stack and its RAM's rows (its globals', its stack's top). */
  debugState() {
    const c = this.node.cpu;
    return { stack: this.dbg.stack(c.pc), memory: msp430Memory(a => c.bus.read8(a), { labels: this.data, sp: c.sp, device: this.device }) };
  }

  // a register by its wave's name
  reg(n) { const c = this.node.cpu; return n === 'SP' ? c.sp : n === 'SR' ? c.sr : c.r[Number(n.slice(1))]; }

  /** Its registers in a Simulate run's waves: [name, width] each, R4..R15, SP, SR (its PC left out: it changes at every
   *  instruction), 20 bits on the MSP430X. */
  regNames() {
    const w = this.node.cpu.x ? 20 : 16;
    return [...Array.from({ length: 12 }, (_, i) => [`R${i + 4}`, w]), ['SP', w], ['SR', 9]];
  }

  /** Its registers' changes from now on: `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (on) {
      this.regLast = Object.fromEntries(this.regNames().map(([n]) => [n, this.reg(n)]));
      for (const [n] of this.regNames()) on(n, this.now, this.regLast[n]);
    }
    this.hook();
  }

  get now() { return this.node.time; }

  /** A pin's value now: the device's drive, else its level (from outside, a pull), null floating. */
  value(pin) { return this.node.value(pin); }

  /** Whether a pin is pulled now, not driven (a weak level: a circuit's switch on it wins). */
  pulled(pin) { return this.node.pulled(pin); }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return this.node.cpu.ports.pulls; }

  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an I²C line (UCB0's in I²C mode,
   *  UCMODEx 11), which short nothing (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) {
    const { cpu } = this.node, p = String(pin).replace('_', '.');
    if (/SDA|SCL/.test(cpu.ports.selected(p) ?? '') && (cpu.device.x ? cpu.bus.read16(0x0540) >> 9 : cpu.bus.read8(0x68) >> 1) % 4 === 3) return null;
    return cpu.ports.driven(p);
  }

  /** Its registers now: R4..R15, PC, SP, SR. */
  registers() {
    const c = this.node.cpu, out = {};
    for (let i = 4; i < 16; i++) out[`R${i}`] = c.r[i];
    return { ...out, PC: c.pc, SP: c.sp, SR: c.sr };
  }

  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: Math.max(t1, this.now) };
    return runWithVolts((t, e) => this.node.run(t, e), t1, inputEvents, (pin, v) => this.node.cpu.adc?.setInput(pin.replace('_', '.'), v));
  }

  /** Its log since the last call (the firmware's refusal first), its times in ps. */
  messages() {
    return [...this.log.splice(0), ...this.node.messages()];
  }
}

/** An MSP430 node behind the node contract (core/bench-contract.js): `opts` Msp430Board's ({ device, crystal, firmware }),
 *  its pins at 3.3 V (the LaunchPads' supply); its state its inputs, replayed on a new engine. */
export const msp430Contract = (opts) => new ContractNode({ make: () => new Msp430Board(opts), volts: 3.3, fidelity: MSP430_FIDELITY });
