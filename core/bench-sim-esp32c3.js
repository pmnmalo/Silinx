// Silinx - an ESP32-C3's engine for a program in C behind the node contract (#9232, phase 2; the scheduler:
// core/bench-sim.js, the contract: core/bench-contract.js): the chip run by silinx-riscv (packages/silinx-riscv, MIT: its
// RISC-V core instruction by instruction, its pins, UARTs, system timer, interrupt matrix, clocks and watchdogs), its
// program's segments in the SRAM. Its pins are the chip's GPIOs (GPIO0…GPIO21), each an input and an output of the node
// at 3.3 V: a pin's value 0 or 1 when the chip drives it, else its level from outside or its own pull's, null floating.
//
// It runs a node's program in C, its Build's .hex (core/esp32c3-device-build.js); its MicroPython is another engine's
// (core/bench-sim-esp32.js). Its printf is on UART0, GPIO21 and GPIO20: its board's USB serial port (core/bench-usb-serial.js).
// Its debugger is an STM32's (core/stm32-debug.js: its Build's ELF gives its C lines their addresses, its functions and its
// globals; ArmCalls its stops, its steps and its call stack, RA in LR's place), before silinx-riscv's instructions: runProgram.
//
//   const node = esp32c3Contract({ program: { name: 'c3/build/c3.hex', data: text } });
//   const node = esp32c3Contract({ image: { entry, segments: [{ address, data }] } });
//
// Isomorphic ES module, no DOM: silinx-riscv has no dependency.
import { Esp32c3Node, DRAM, IRAM, SRAM_SIZE } from '../packages/silinx-riscv/src/index.js';
import { ContractNode, countPulls } from './bench-contract.js';
import { esp32c3HexProgram } from './esp32c3-compile.js';
import { ArmCalls } from './stm32-debug.js';
import { memoryRows } from './bench-debug.js';

// its registers in the waves, x1 to x31 by the calling convention's names (x0 is always 0)
const REG_NAMES = ['RA', 'SP', 'GP', 'TP', 'T0', 'T1', 'T2', 'S0', 'S1', ...Array.from({ length: 8 }, (_, i) => `A${i}`), ...Array.from({ length: 10 }, (_, i) => `S${i + 2}`), 'T3', 'T4', 'T5', 'T6'];
const RA = 1, SP = 2;
// its GPIO_PINn registers, their pad driver's bit: an open drain
const PIN0 = 0x74, OPEN_DRAIN = 4;

/** What silinx-riscv models of the ESP32-C3 and what it does not (the node contract's fidelity notes, #5499). */
export const ESP32C3_FIDELITY = [
  { kind: 'models', text: 'the ESP32-C3\'s RISC-V core (RV32IMC) instruction by instruction at the CPU\'s clock as the program sets it: its exceptions, its interrupts and their priorities' },
  { kind: 'models', text: 'its GPIO with the GPIO matrix, the pulls and the pins\' interrupts, UART0 and UART1, the system timer, the interrupt matrix, and the watchdogs, on after a reset as on the chip' },
  { kind: 'approximates', text: 'the instructions\' cycles: Espressif gives none; one each, 3 for a jump or a taken branch, 33 for a division, no cache and no flash wait states' },
  { kind: 'approximates', text: 'the clocks: they change at once, the RC oscillators at their nominal frequencies' },
  { kind: 'omits', text: 'the chip\'s ROM and its boot, the flash (a program is in the SRAM), the memory protection' },
  { kind: 'omits', text: 'the timer groups\' timers, the LED PWM, SPI, I²C, the ADC, RMT, the DMA, the chip\'s own USB serial port (USB Serial/JTAG), Wi-Fi and Bluetooth: each said when a program uses it (its registers read 0)' },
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
    // (its globals of up to 4 bytes and its debugger, its Build's ELF's: core/program-vars.js programDebug)
    this.vars = program?.vars ?? [];
    this.data = program?.debug?.data ?? [];
    this.dbg = new ArmCalls(program);
    this.onVar = this.onReg = this.hit = null;
    this.pulls = countPulls(this.node.chip.gpio, 'refresh', () => this.node.pins, pin => this.node.pulled(pin));
    const { chip } = this.node, plain = chip.runTo.bind(chip), reset = chip.resetChip.bind(chip);
    chip.runTo = (t, park) => (this.onVar || this.onReg || this.dbg.active || this.dbg.halted ? this.runProgram(t) : plain(t, park));
    // (a reset, a watchdog's: its calls over)
    chip.resetChip = () => { reset(); this.dbg.frames.length = 0; this.wasReset = true; };
  }

  // the program run instruction by instruction to t, as the chip's runTo: a breakpoint or a step's end before one, not in a
  // sleep nor where an interrupt is taken first; its call stack, its variables and its registers after each
  runProgram(t) {
    const { chip } = this.node, { cpu } = chip, { dbg } = this;
    if (dbg.halted) return;
    chip.settle();
    while (chip.ps < t && !cpu.halted) {
      const left = Math.max(1, Math.ceil((t - chip.ps) / chip.psPerCycle));
      this.wasReset = false;
      if (cpu.stuck) cpu.advance(Math.min(left, cpu.sync()));
      else {
        const interrupted = cpu.interrupts.next && (cpu.mie || cpu.mode !== 3);
        const where = dbg.active && !cpu.sleeping && !interrupted ? dbg.check(cpu.pc) : null;
        if (where) { dbg.halted = true; this.hit = { pc: cpu.pc, t: chip.ps, ...where }; return; }
        const pc = cpu.pc, sp = cpu.x[SP], n = cpu.instructions;
        cpu.step(left);
        // (a call left in RA the address after it: its own length, 2 or 4 bytes, so that a branch just before a call is none)
        const taken = cpu.instructions === n, after = pc + ((cpu.fetched & 3) === 3 ? 4 : 2);
        // (a loop of one instruction ran it and is back at it, #10474)
        if ((cpu.pc !== pc || !taken) && !this.wasReset) dbg.after(pc, sp, cpu.pc, (cpu.x[RA] >>> 0) === after ? after : 0, taken);
      }
      if (this.onVar) this.vars.forEach((v, i) => { const x = this.varValue(v); if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(v.name, chip.ps, x); } });
      if (this.onReg) for (let i = 0; i < 31; i++) if (cpu.x[i + 1] !== this.regLast[i]) { this.regLast[i] = cpu.x[i + 1]; this.onReg?.(REG_NAMES[i], chip.ps, cpu.x[i + 1] >>> 0); }
    }
  }

  // a byte of its SRAM, by its data's address; a variable's value now, little-endian
  sramByte(a) { return this.node.chip.bus.find(DRAM).bytes[a - DRAM]; }
  varValue(v) { let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + this.sramByte(v.addr + k); return x; }

  /** Its variables' changes from now on (a Simulate run's waves): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    this.varLast = this.vars.map(v => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    if (this.vars.length) this.onVar = on;
  }

  /** Its registers in a Simulate run's waves: [name, width] each (its PC left out: it changes at every instruction). */
  regNames() { return REG_NAMES.map(n => [n, 32]); }

  /** Its registers' changes from now on: `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (!on) return;
    this.regLast = [...this.node.cpu.x.subarray(1)];
    REG_NAMES.forEach((n, i) => on(n, this.now, this.regLast[i] >>> 0));
  }

  /** Its registers now: RA, SP … T6, PC. */
  registers() { const { x, pc } = this.node.cpu; return { ...Object.fromEntries(REG_NAMES.map((n, i) => [n, x[i + 1] >>> 0])), PC: pc }; }

  // (the scheduler's, core/bench-sim.js, as an STM32's: the stop since the last call; on, a step; Pause; whether it can be
  // debugged, its ELF's lines read, and whether it is; its call stack and its SRAM's rows)
  takeBreak() { const h = this.hit; this.hit = null; return h; }
  resume(o = {}) { return this.dbg.resume(o, this.node.cpu.pc); }
  pause() { this.dbg.pause(); }
  debuggable() { return !this.finished && this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }
  debugState() {
    const { cpu } = this.node;
    return { stack: this.dbg.stack(cpu.pc), memory: memoryRows(a => this.sramByte(a), { labels: this.data, sp: (cpu.x[SP] >>> 0) - 1, down: true, start: DRAM, end: DRAM + SRAM_SIZE - 1 }) };
  }

  get now() { return this.node.time; }

  /** A pin's value now: the chip's drive, else its level (from outside, a pull), null floating. */
  value(pin) { return this.node.value(pin); }

  /** Whether a pin is pulled now, not driven (a weak level: a circuit's switch on it wins). */
  pulled(pin) { return this.node.pulled(pin); }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return this.pulls.n; }

  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) {
    const { gpio } = this.node.chip, n = this.node.number(pin);
    return gpio.kept(PIN0 + 4 * n) & OPEN_DRAIN ? null : gpio.drive[n] ?? null;
  }

  run(t1, inputEvents = []) { return this.finished ? { outputs: [], t: t1 } : this.node.run(t1, inputEvents); }

  messages() { return [...this.refused.splice(0), ...this.node.messages()]; }
}

/** An ESP32-C3 node behind the node contract: its pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const esp32c3Contract = (opts) => new ContractNode({ make: () => new Esp32c3Board(opts), volts: 3.3, fidelity: ESP32C3_FIDELITY });
