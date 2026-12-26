// Silinx - a System's PIC24 node (#5484; the scheduler: core/bench-sim.js, the contract: core/bench-contract.js): the
// Explorer 16/32's PIC24FJ1024GB610 run by silinx-pic24 (packages/silinx-pic24, MIT: its core and peripherals, #5480,
// #5481), its firmware a given .hex (XC16's Intel HEX; compiling C is #5482's). The board is around it as on the bench
// (silinx-pic24's Explorer1632): its buttons' pull-ups (S3 RD6, S4 RD13, S5 RA7, S6 RD7), the potentiometer at its
// middle, the room at 25 °C, the LCD on the PMP, the EEPROM on SPI. Its pins are the device's port pins (RA0..RG15),
// each an input and an output of the node at 3.3 V: a pin's value 0 or 1 when the device (its port, or a peripheral
// through PPS: a UART's TX) drives it, else its level from outside (a link's, the board's pull-up), null floating. Its
// UART is pins: the System's UART link takes the USB-UART's place (TX RF5, RX RF4); so are its SPI and I²C masters
// (#6074): an SPI link on a mikroBUS socket's pins, an I²C link on I2C1's.
//
//   const node = pic24Contract({ firmware: { name: 'pic/blink.hex', data: text } });   // a contract node
//
// Isomorphic ES module, no DOM: silinx-pic24 has no dependency (node_modules nor an import map needed).
import { Pic24Node, Explorer1632, Ports } from '../packages/silinx-pic24/src/index.js';
import { adcPins, analogPin, runWithVolts } from './bench-analog.js';
import { ContractNode, countPulls } from './bench-contract.js';
import { mcuBoard } from './bench-doc.js';
import { explorerOfBoard } from './explorer-boards.js';
import { ProgramDebug, memoryRows } from './bench-debug.js';
import { RAM_START, RAM_END } from '../packages/silinx-pic24/src/device.js';

const BOARD = 'explorer-1632';
// the pins the board pulls up: its buttons' (20 kΩ, S3-S6) and its EEPROM's CS (5.1 kΩ), its schematic's
const boardPulled = ({ parts }) => new Set([...Object.values(parts.buttons), parts.eeprom.cs]);

/** What silinx-pic24 models and what it does not (the node contract's fidelity notes, #5499). */
export const PIC24_FIDELITY = [
  { kind: 'models', text: 'the PIC24FJ1024GB610 instruction by instruction at Fcy (its configuration words\' oscillator): its ports, PPS, timers, input capture and output compare, UARTs, A/D converter, PMP, interrupts and watchdog' },
  { kind: 'models', text: 'the Explorer 16/32 around it: its buttons\' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on the PMP, the 25LC256 EEPROM on SPI' },
  { kind: 'approximates', text: 'a UART\'s pins as its frames\' bits at the program\'s baud' },
  { kind: 'approximates', text: 'an SPI master\'s SCK and SDO as its words\' bits at its rate and mode, SDI read at its sampling edges; an I²C master\'s SCL and SDA, open drain, as its events\' bits at its rate, no clock stretching' },
  { kind: 'omits', text: 'the PMP\'s pin waveforms; SPI\'s and I²C\'s slave modes' },
];

/** The PIC24 on its board as an engine with the contract's run of its own (wrapped by pic24Contract). firmware:
 *  { name, data } (a .hex's text). A firmware not read: the node finished at once, its message logged. Another chip on the
 *  same board is this engine with its own node, board and data memory (chip, #5506: core/bench-sim-dspic33.js). */
export class Pic24Board {
  /** Its architecture and its name, its node and its board (silinx-pic24's), its RAM's first and last bytes. */
  get chip() { return { arch: 'pic24', name: 'PIC24', Node: Pic24Node, Board: Explorer1632, ram: [RAM_START, RAM_END] }; }

  constructor({ board = BOARD, firmware } = {}) {
    const b = mcuBoard(board), { arch, name, Node, Board } = this.chip;
    if (b?.arch !== arch) throw new Error(`no ${name} board '${board}'`);
    this.board = b;
    this.pulledUp = boardPulled(explorerOfBoard(b.id));
    this.finished = null;
    this.log = [];
    this.logN = 0;
    let node;
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      node = new Node({ hex: String(firmware.data ?? ''), primaryHz: 8e6 });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      node = new Node({ program: [], primaryHz: 8e6 });
    }
    this.pic = node;
    this.pulls = countPulls(this.pic.device.ports, 'update', p => b.pins.filter(x => x[1] === p), pin => this.pulled(pin));
    this.vars = firmware?.vars ?? [];   // (its assembly program's variables, #6558: core/program-vars.js)
    this.onVar = null;
    this.onReg = null;   // (its registers' changes, a Simulate run's waves, #6651: watchRegs)
    // (its debugger, #6565, #6609: its breakpoints, its steps, its call stack: core/bench-debug.js; its program run by
    // runProgram)
    this.dbg = new ProgramDebug(firmware, { down: false, retBytes: 4, sizes: [2, 4] });
    this.data = firmware?.debug?.data ?? [];
    this.hit = null;
    const plain = this.pic.runTo.bind(this.pic);
    this.pic.runTo = t => (this.onVar || this.onReg || this.dbg.active || this.dbg.halted ? this.runProgram(t) : plain(t));
    this.explorer = new Board(node.device);
    // (its ADC's pins' voltages too, AN0..AN15 on RB0..RB15, #9268: a circuit's, core/bench-analog.js; null: its pin's level's)
    this.inputs = [...b.pins, ...adcPins({ kind: 'mcu', board: b.id }).map(analogPin)];
    this.outputs = [...b.pins];
  }

  // (a pin's voltage, #9268: RB<n>'s AN<n>)
  setVolts(pin, v) {
    const an = `AN${pin.slice(2)}`, adc = this.pic.device.adc;
    if (v == null) adc.volts.delete(an); else adc.setAnalog(an, v);
  }

  get now() { return this.pic.time; }

  /** A pin's value now: the device's drive, else its level (from outside, a pull-up), null floating. */
  value(pin) { return this.pic.device.ports.level(pin); }

  /** Whether a pin is pulled now, not driven: the device leaves it (an input) and the board's pull-up or its own weak one
   *  (IOCPU, IOCPD) sets its level (a weak level: a circuit's switch on it wins, #5484; an AVR's pulled(), #5215). */
  pulled(pin) {
    const ports = this.pic.device.ports, p = Ports.parse(pin);
    if (!p || ports.driven(pin) != null) return false;
    return this.pulledUp.has(pin) || !!(((ports.reg(p.port, 'IOCPU') | ports.reg(p.port, 'IOCPD')) >> p.bit) & 1);
  }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return this.pulls.n; }

  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(pin) {
    const ports = this.pic.device.ports, p = Ports.parse(pin);
    if (!p || /^S(CL|DA)\d/.test(ports.overrides.get(pin)?.owner ?? '') || (ports.reg(p.port, 'ODC') >> p.bit) & 1) return null;
    return ports.driven(pin);
  }

  // a variable's value now: its bytes in the data memory (16-bit words), little-endian
  varValue(v) { const m = this.pic.cpu.mem; let x = 0; for (let k = v.size - 1; k >= 0; k--) { const a = v.addr + k; x = x * 256 + ((m[a >> 1] >> ((a & 1) * 8)) & 0xff); } return x; }

  /** Its variables' changes from now on (a Simulate run's waves, #6558): `on(name, t, value)` each, from its value now;
   *  the program then run instruction by instruction, each checked after it (runProgram). */
  watchVars(on) {
    this.varLast = this.vars.map(v => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    if (this.vars.length) this.onVar = on;
  }

  // the program run instruction by instruction to t: its variables checked after each (#6558), a breakpoint before one
  // (#6565), a step after one; stopped, it waits (it catches up once resumed)
  runProgram(t) {
    const mcu = this.pic.mcu, cpu = mcu.cpu, m = cpu.mem, dbg = this.dbg;
    if (dbg.halted) return;
    // (the return address on top of the stack, which grows up: its low word, whose bit 0 is a dsPIC33's SFA, then its high one's 7 bits)
    const retAt = () => (m[(m[15] - 4) >> 1] & 0xfffe) | ((m[(m[15] - 2) >> 1] & 0x7f) << 16);
    while (mcu.time < t) {
      const where = dbg.active ? dbg.check(cpu.pc) : null;
      if (where) { this.halt(where); return; }
      const pc0 = cpu.pc, sp0 = m[15];
      cpu.step();
      if (dbg.active) dbg.after(pc0, sp0, cpu.pc, m[15], retAt);
      if (this.onVar) for (let i = 0; i < this.vars.length; i++) { const x = this.varValue(this.vars[i]); if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(this.vars[i].name, mcu.time, x); } }
      if (this.onReg) {
        const last = this.regLast;
        for (let i = 0; i < 16; i++) if (m[i] !== last[i]) { last[i] = m[i]; this.onReg?.(`W${i}`, mcu.time, m[i]); }
        if (cpu.sr !== last[16]) { last[16] = cpu.sr; this.onReg?.('SR', mcu.time, cpu.sr); }
      }
    }
  }

  // stopped before the instruction at PC (`where`: its file and line, when known)
  halt(where) { this.dbg.halted = true; this.hit = { pc: this.pic.cpu.pc, t: this.pic.mcu.time, ...where }; }

  /** The stop since the last call ({ pc, t (ps), file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run again after a stop (core/bench-debug.js resume's: on, a step, to a line), or { error }. */
  resume(o = {}) { return this.dbg.resume(o, this.pic.cpu.pc); }

  /** Stop before the next instruction (Pause, #6609). */
  pause() { this.dbg.pause(); }

  /** Whether its program can be debugged (a source of its, #6609), and whether it is now (a breakpoint, a step: the
   *  scheduler's windows narrowed). */
  debuggable() { return this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }

  /** Where it stopped, for the debugger's panels (#6609): its call stack and its data memory's rows (its labels', its
   *  stack's top). */
  debugState() {
    const m = this.pic.cpu.mem, [start, end] = this.chip.ram;
    return { stack: this.dbg.stack(this.pic.cpu.pc), memory: memoryRows(a => (m[a >> 1] >> ((a & 1) * 8)) & 0xff, { labels: this.data, sp: m[15], down: false, start, end }) };
  }

  /** Its registers in a Simulate run's waves (#6651): [name, width] each, W0..W15, SR (its PC left out: it changes at
   *  every instruction). */
  regNames() { return [...Array.from({ length: 16 }, (_, i) => [`W${i}`, 16]), ['SR', 16]]; }

  /** Its registers' changes from now on (#6651): `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (!on) return;
    const c = this.pic.cpu;
    this.regLast = [...Array.from({ length: 16 }, (_, i) => c.mem[i]), c.sr];
    this.regNames().forEach(([n], i) => on(n, this.now, this.regLast[i]));
  }

  /** Its registers now (#6558: Simulate's when the run stops): W0..W15, SR, PC. */
  registers() {
    const c = this.pic.cpu, out = {};
    for (let i = 0; i < 16; i++) out[`W${i}`] = c.mem[i];
    return { ...out, SR: c.sr, PC: c.pc };
  }

  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: Math.max(t1, this.pic.time) };
    // (stopped at a breakpoint before t1, #6565: its time the program's, behind t1, its changes at their own times)
    return runWithVolts((t, e) => this.pic.run(t, e), t1, inputEvents, (pin, v) => this.setVolts(pin, v));
  }

  /** The emulator's log since the last call, its times in ps (a message's cycle at the node's Fcy now). */
  messages() {
    const cyc = 1e12 / this.pic.fcy;
    for (const m of this.pic.messages()) this.log.push({ kind: m.kind, time: Math.round(m.cycle * cyc), text: m.pc != null && !m.text.startsWith('PC 0x') ? `${m.text} (PC 0x${m.pc.toString(16)})` : m.text });
    return this.log.slice(this.logN, (this.logN = this.log.length));
  }

  save() { return this.pic.save(); }
  restore(s) { this.pic.restore(s); }
}

/** A PIC24 node behind the node contract (core/bench-contract.js): `opts` Pic24Board's ({ board, firmware }), its
 *  pins at its board's I/O level (3.3 V); its state its inputs, replayed on a new engine. */
export const pic24Contract = (opts) => new ContractNode({ make: () => new Pic24Board(opts), volts: mcuBoard(opts.board ?? BOARD)?.vio ?? null, fidelity: PIC24_FIDELITY });

export { explorerOf } from './explorer-boards.js';
