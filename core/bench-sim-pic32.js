// Silinx - the PIC32MX360F512L behind the device contract (#5506; core/bench-contract.js), run by silinx-pic24/pic32 (MIT:
// its core and peripherals): its firmware a given .hex, its port pins RA0 to RG15, each an input and an output at 3.3 V, a
// pin only pulled up at 1 (pulled() says so), the voltages of its A/D converter's, ~RB0 to ~RB15. The Explorer 16/32 is around
// it (`explorer`: the package's, by its module's pins): its buttons' pull-ups, potentiometer, thermometer, LCD and EEPROM.
// Its debugger (#12187, core/pic32-debug.js Pic32Calls): its C's breakpoints, steps and call stack, its variables and registers
// in a Simulate run's waves, as an STM32's. Its emulator is loaded when a bench has one (loadPic32).
//
//   await loadPic32();
//   const node = pic32Contract({ firmware: { name: 'pic/blink.hex', data: text } });
//
// Isomorphic ES module, no DOM.
import { ContractNode } from './bench-contract.js';
import { analogPin, runWithVolts } from './bench-analog.js';
import { mcuBoard } from './bench-doc.js';
import { explorerOfBoard } from './explorer-boards.js';
import { Pic32Calls, pic32Memory } from './pic32-debug.js';

const BOARD = 'explorer-1632-pic32';
let lib = null;
// its registers by their o32 names, $1 to $31
const REG_NAMES = 'at v0 v1 a0 a1 a2 a3 t0 t1 t2 t3 t4 t5 t6 t7 s0 s1 s2 s3 s4 s5 s6 s7 t8 t9 k0 k1 gp sp fp ra'.split(' ');
const SP = 29, RA = 31, EXL = 2;   // (EXL: the Status register's exception level, DS61113E)
/** silinx-pic24's PIC32 loaded (once), before a contract is made. */
export async function loadPic32() { return lib ??= await import('../packages/silinx-pic24/src/pic32/index.js'); }

/** What silinx-pic24/pic32 models and what it does not (the contract's fidelity notes, #5499). */
export const PIC32_FIDELITY = [
  { kind: 'models', text: 'the PIC32MX360F512L instruction by instruction at its system clock (MIPS32 release 2 and MIPS16e): its interrupt controller, ports and change notification, oscillators and PLL, Timer1 to Timer5, UARTs, SPI modules, A/D converter, parallel master port, watchdog, resets, Idle and Sleep, from its data sheet (DS61143H) and the PIC32 family\'s manual, not yet checked against MPLAB X\'s simulator' },
  { kind: 'models', text: 'the Explorer 16/32 around it, by its PIC32MX360F512L module\'s pins (DS61147B): its buttons\' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on its pins, the 25LC256 EEPROM on SPI2' },
  { kind: 'approximates', text: 'an instruction, one cycle: the flash\'s wait states, the prefetch cache and the wait for a load\'s value are not counted' },
  { kind: 'approximates', text: 'an oscillator\'s start and the PLL\'s lock, their nominal times; the internal oscillators, with no error' },
  { kind: 'approximates', text: 'the A/D converter, ideal, its input sampled at once' },
  { kind: 'omits', text: 'the I²C modules, the input captures, the output compares, the DMA, the comparators and their reference, the real-time clock, the CRC, the flash\'s programming; the UARTs\' infrared and measure of the bauds, the SPI\'s framed mode, the parallel port as a slave' },
  { kind: 'omits', text: 'the MCLR pin, the JTAG and trace ports, the pins\' voltages and currents' },
];

// (a firmware not read: a program that only waits, never run)
const none = () => lib.writeHex({ 0x1fc00000: [0xff, 0xff, 0x00, 0x10, 0, 0, 0, 0] });

// the chip on its board as an engine with the contract's run of its own. A firmware not read: finished at once, why logged
class Pic32Engine {
  constructor({ board = BOARD, firmware, crystals }) {
    if (!lib) throw new Error('the PIC32\'s emulator is not loaded: await loadPic32() first');
    const { parts } = explorerOfBoard(board);
    this.finished = null;
    this.log = [];
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      this.pic = new lib.Pic32Node({ hex: String(firmware.data ?? ''), crystals });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.pic = new lib.Pic32Node({ hex: none(), crystals });
    }
    this.explorer = new lib.Pic32Explorer1632(this.pic);
    // (the pins the board pulls up: its buttons' and its EEPROM's CS)
    this.pulledUp = new Set([...Object.values(parts.buttons), parts.eeprom.cs]);
    this.inputs = [...this.pic.pins, ...this.pic.analogPins.map(analogPin)];
    this.outputs = this.pic.pins;
    // (its program's variables, its globals of up to 4 bytes in its ELF; its registers' changes; its debugger: its
    // breakpoints, its steps, its call stack; each checked around each instruction while on)
    this.vars = firmware?.vars ?? [];
    this.data = firmware?.debug?.data ?? [];
    this.ram = this.pic.mcu.cpu.bus.find(0);
    this.onVar = null;
    this.onReg = null;
    this.dbg = new Pic32Calls(firmware);
    this.hit = null;
    this.hook();
  }

  get now() { return this.pic.time; }

  // the node's hooks around each instruction (a jump and its delay slot one): on while a debugger, a variable or a register
  // is watched
  hook() {
    const on = this.onVar || this.onReg || this.dbg.active || this.dbg.halted;
    const { cpu } = this.pic.mcu, { dbg } = this;
    let exl = 0, slept = false;
    this.pic.before = on ? () => {
      if (dbg.halted) return false;
      // (before an instruction, not in a WAIT: its PC the next one's then)
      const where = dbg.active && !cpu.sleeping ? dbg.check(cpu.pc >>> 0) : null;
      if (where) { this.halt(where); return false; }
      exl = cpu.cp0.status & EXL;
      slept = cpu.sleeping;
      return true;
    } : null;
    this.pic.after = on ? (pc0, sp0) => {
      const pc = cpu.pc >>> 0, x = cpu.cp0.status & EXL, back = (cpu.cp0.epc & ~1) >>> 0;
      const taken = !exl && !!x && back === pc0 && pc !== pc0 + 4;
      if (dbg.active && (!slept || taken)) dbg.after(pc0, sp0, { pc, sp: cpu.r[SP] >>> 0, ra: cpu.r[RA] >>> 0, taken, eret: !!exl && !x && pc === back });
      const t = this.now;
      if (this.onVar) this.vars.forEach((v, i) => { const n = this.varValue(v); if (n !== this.varLast[i]) { this.varLast[i] = n; this.onVar(v.name, t, n); } });
      if (this.onReg) { const r = this.regsNow(); r.forEach((n, i) => { if (n !== this.regLast[i]) this.onReg?.(this.regNames()[i][0], t, n); }); this.regLast = r; }
    } : null;
  }

  // a byte of the RAM by its physical address; a variable's value now, little-endian
  byte(a) { return this.ram.bytes[a]; }
  varValue(v) { let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + this.byte((v.addr & 0x1fffffff) + k); return x; }

  /** Its variables' changes from now on (a Simulate run's waves): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    this.varLast = this.vars.map((v) => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    if (this.vars.length) { this.onVar = on; this.hook(); }
  }

  /** Its registers in a Simulate run's waves: [name, width] each, at to ra, HI and LO ($0 and its PC left out). */
  regNames() { return [...REG_NAMES, 'HI', 'LO'].map((n) => [n, 32]); }
  regsNow() { const { cpu } = this.pic.mcu; return [...REG_NAMES.map((_, i) => cpu.r[i + 1] >>> 0), cpu.hi >>> 0, cpu.lo >>> 0]; }

  /** Its registers' changes from now on: `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (on) { this.regLast = this.regsNow(); this.regNames().forEach(([n], i) => on(n, this.now, this.regLast[i])); }
    this.hook();
  }

  /** Its registers now: at to ra, HI, LO, PC. */
  registers() { const r = this.regsNow(); return { ...Object.fromEntries(this.regNames().map(([n], i) => [n, r[i]])), PC: this.pic.mcu.cpu.pc >>> 0 }; }

  // stopped before the instruction at PC (`where`: its file and line, when known)
  halt(where) { this.dbg.halted = true; this.hit = { pc: this.pic.mcu.cpu.pc >>> 0, t: this.now, ...where }; }

  /** The stop since the last call ({ pc, t (ps), file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run again after a stop (core/bench-debug.js resume's: on, a step, to a line), or { error }. */
  resume(o = {}) { const r = this.dbg.resume(o, this.pic.mcu.cpu.pc >>> 0); this.hook(); return r; }

  /** Stop before the next instruction (Pause). */
  pause() { this.dbg.pause(); this.hook(); }

  /** Whether its program can be debugged (its ELF's lines), and whether it is now (the scheduler's windows narrowed). */
  debuggable() { return this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }

  /** Where it stopped, for the debugger's panels: its call stack and its RAM's rows (its globals', its stack's top). */
  debugState() {
    const { cpu } = this.pic.mcu;
    return { stack: this.dbg.stack(cpu.pc >>> 0), memory: pic32Memory((a) => this.byte(a), { labels: this.data, sp: cpu.r[SP] >>> 0, size: this.ram.size }) };
  }

  value(pin) { return this.pic.value(pin); }
  /** What the chip itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing (a
   *  short over a cable, #10305: core/bench-sim.js). */
  strong(pin) { return this.pic.mcu.ports.strong(pin); }
  /** Whether a pin is only pulled up now, by the board or the chip (a weak 1). */
  pulled(pin) {
    const { ports } = this.pic.mcu;
    return ports.pins.has(pin) && (ports.pulled(pin) || (this.pulledUp.has(pin) && ports.driven(pin) === null));
  }
  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: t1 };
    return runWithVolts((t, e) => this.pic.run(t, e), t1, inputEvents, (pin, v) => this.pic.setAnalog(pin, v));
  }
  messages() { return [...this.log.splice(0), ...(this.finished ? [] : this.pic.messages())]; }
}

/** A PIC32MX360F512L on its board behind the contract. firmware: { name, data } (a .hex's text); crystals: { posc, sosc } (Hz, 0: none),
 *  the Explorer 16/32's module's when not given. Its state its inputs, replayed on a new engine. */
export const pic32Contract = (opts) => new ContractNode({ make: () => new Pic32Engine(opts), volts: mcuBoard(opts.board ?? BOARD)?.vio ?? null, fidelity: PIC32_FIDELITY });
