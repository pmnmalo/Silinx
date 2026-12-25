// Silinx - a System's Raspberry Pi Pico 2 node, emulated (#7038, phase 4; the scheduler: core/bench-sim.js, the
// contract: core/bench-contract.js): its RP2350 run by silinx-cortexm (packages/silinx-cortexm, MIT: core 0, its Cortex-M33
// at 150 MHz, the boot ROM emulated, the GPIO, UARTs, timers, USB) on MicroPython's own firmware for the Pico 2 (its
// RPI_PICO2 .uf2, MIT: core/rp2040-firmware.js RP2350_FILES, downloaded once by the local server), or on
// CircuitPython's (#7038 phase 5: its raspberry_pi_pico2 .uf2, MIT, its program code.py on its CIRCUITPY drive, its
// console its serial output from "code.py output:" on, as the Pico's, #5697). As the Pico's node
// (core/bench-sim-rp2040.js, whose console's methods it borrows), MicroPython's REPL is its USB serial port: once the
// computer's side has opened it, the program is typed into its raw REPL and run (its folder's other files and its
// debugger's hooks first); what it prints is the node's console (`repl`), a traceback its error. Its pins are the
// Pico 2's GP0..GP22, GP25 (the LED) and GP26..GP28, each an input and an output at 3.3 V: a pin's value what the RP2350
// drives (its SIO, its UART's frames), else its pull (pulled, a circuit's level wins), else what is set; the part's own
// messages (a peripheral not modelled yet) its warnings.
//
//   await loadRp2350();   // the firmware, once
//   const node = rp2350Contract({ program: { name: 'pico2/main.py', data: text } });
//
// Isomorphic ES module, no DOM.
import { createRp2350 } from '../packages/silinx-cortexm/src/index.js';
import { ContractNode } from './bench-contract.js';
import { mcuBoard } from './bench-doc.js';
import { adcPins, analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { rp2350File } from './rp2040-firmware.js';
import { driveImage, DRIVE_OFFSET, ConsoleFilter } from './circuitpython-drive.js';
import { Rp2040Node, rp2040Source } from './bench-sim-rp2040.js';
import { I2C_FUNC } from './bench-sim-rp2040-buses.js';
import { nodeFilesSetup } from './micropython-files.js';
import { NETWORK_SETUP, frameText } from './micropython-net.js';
import { PyLineDebug, AT, FLAG, CP_MODULE } from './micropython-debug.js';
import { pyVarValue } from './micropython-vars.js';

const SRAM = 0x20000000, STACK_TOP = 0x20082000;
const FAULT = /^(UsageFault|BusFault|MemManage|HardFault|SecureFault|lockup)\b/;
const uf2s = new Map();   // (runtime -> its .uf2's bytes)

/** The Pico 2's firmware of each of `runtimes` (MicroPython's, CircuitPython's, #7038) read, once, before an
 *  Rp2350EmuNode is made (throws why one cannot be: no local server, the download failed). */
export async function loadRp2350(runtimes = ['micropython']) {
  for (const r of new Set(runtimes.map((x) => x || 'micropython'))) if (!uf2s.has(r)) uf2s.set(r, await rp2040Source(rp2350File(r).file));
}

/** Whether a runtime's firmware is read (an emulated node of it can be made). */
export const rp2350Loaded = (runtime = 'micropython') => uf2s.has(runtime || 'micropython');

const gpOf = (name) => { const m = /^GP(\d+)$/.exec(String(name).toUpperCase()); return m ? Number(m[1]) : null; };

class Rp2350EmuNode {
  /** board: the Pico 2; program: { name, data } (a .py's text); runtime: its firmware, 'micropython' or 'circuitpython'
   *  (as the Pico's, #5697); files: its folder's other files ([{ name, data }]): CircuitPython's drive's, else on a file
   *  system in its RAM before the program (core/micropython-files.js); network: its network link's pins too (net_tx,
   *  net_rx: Silinx's network and umqtt.simple written first, as the Pico W's, #5500; a Pico 2 W's, #7038); pullUps: its
   *  pins an I²C cable's pull-ups hold at 1 while nothing drives them (#9095, as the Pico's). A program in error: the node
   *  finished at once, its message logged. */
  constructor({ board = 'pico2', program, runtime = 'micropython', files = [], network = false, pullUps = [] } = {}) {
    runtime = runtime || 'micropython';
    if (!uf2s.has(runtime)) throw new Error(`the Pico 2's firmware is not read: await loadRp2350(['${runtime}']) first`);
    const b = mcuBoard(board);
    if (b?.mcu !== 'RP2350') throw new Error(`no RP2350 board '${board}'`);
    this.board = b;
    this.runtime = runtime;
    this.picoRepl = true;
    this.log = [];
    this.logN = 0;
    this.partN = 0;
    this.finished = null;
    this.now = 0;
    this.out = [];
    this.queue = [];
    this.program = String(program?.data ?? '');
    if (!/\.py$/i.test(String(program?.name ?? ''))) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: `its program ${program?.name ?? '(none)'} is not a .py` }); }
    const soc = this.soc = createRp2350({ shorts: false });   // (its nets' shorts the System's)
    soc.cpu.debug = false;   // (a BKPT a HardFault, as on the board with no debugger)
    soc.loadUf2(uf2s.get(runtime));
    const cp = runtime === 'circuitpython';
    // (its debugger and its watched variables, #6649, #7070: its program run with its line hooks, as the Pico's)
    this.vars = program?.watch ? program.vars ?? [] : [];
    this.onVar = null;
    const watch = this.vars.map((v) => v.name), ram = soc.sram.bytes;
    this.dbg = !this.finished && (program?.debug || program?.breaks?.length || watch.length) ? new PyLineDebug({ path: program.name, text: this.program, breaks: program.breaks ?? [], circuitpython: cp, watch, read: (a, n) => ram.slice(a - SRAM, a - SRAM + n), write: (a, bytes) => ram.set(bytes, a - SRAM) }) : null;
    if (this.dbg) this.program = this.dbg.code;
    // (CircuitPython's CIRCUITPY drive, at the same place as on the Pico: the program as code.py, the node's files, its
    // debugger's module)
    if (cp && !this.finished) soc.flash.bytes.set(driveImage({ program: { ...program, data: this.program }, files: [...(files ?? []), ...(this.dbg ? [{ name: CP_MODULE, data: this.dbg.setup }] : [])], bootOut: rp2350File(runtime).bootOut }), DRIVE_OFFSET);
    this.pins = b.pins;
    this.network = !!network && !cp;
    this.setup = cp ? '' : `${this.network ? NETWORK_SETUP : ''}${nodeFilesSetup(files ?? [], { ram: true })}${this.dbg ? this.dbg.setup : ''}`;
    this.setupWhat = [this.network && 'its network\'s modules', files?.length && 'its files', this.dbg && 'its debugger'].filter(Boolean).join(' and ');
    this.record = null;
    this.frame = null;   // (a network frame being read off its console)
    this.netOut = null;
    this.netIn = null;
    this.inputs = [...this.pins, ...(this.network ? ['net_rx'] : []), ...adcPins({ kind: 'mcu', board: this.board.id }).map(analogPin)];   // (its ADC's pins' voltages, #9268)
    this.outputs = [...this.pins, ...(this.network ? ['net_tx'] : [])];
    this.pullUps = new Set(pullUps.map((p) => String(p).toUpperCase()));
    this.inVals = new Map(this.pins.map((p) => [p, this.pullUps.has(p) ? 1 : null]));
    for (const p of this.pullUps) if (this.inVals.has(p)) soc.setInput(p, 1);
    this.last = new Map(this.pins.map((p) => [p, this.driven(p)]));
    this.weak = new Map();   // (each pin's: whether it was only pulled, at its last change)
    this.pulls = { n: 0 };   // (its pins' drives' and pulls' changes: pinsStamp)
    soc.onPin((pin, s, t) => { this.pulls.n++; this.pinChanged(pin, s, t); });
    // its USB serial port: MicroPython's REPL, or CircuitPython's console from "code.py output:" on (`received`: what it
    // said, as a terminal's)
    this.received = [];
    this.base = 0;      // (its console of now's beginning, after a soft reset, and what is typed while it restarts, #9829)
    this.held = [];
    this.stage = 'boot';   // boot → setup (its files) → run (the program typed into its raw REPL) → banner → repl
    this.said = '';
    if (cp) {
      this.filter = new ConsoleFilter();
      this.output = '';
      soc.usbHost.onData((data) => this.heardCp(data));
    } else {
      soc.usbHost.onConnect(() => { if (this.stage === 'boot' && !this.finished) this.type('\r\x03\x03\x01'); });
      soc.usbHost.onData((data) => this.heard(data));
    }
  }

  get time() { return this.soc.time; }

  // a pin's value from the RP2350: what it drives, else its pull (null: neither)
  driven(name) {
    const p = this.soc.pins.get(name);
    return p ? p.driven ?? p.pull ?? null : null;
  }

  /** Whether a pin is pulled now, not driven: its pull-up or pull-down (the reset's pull-down before the program), a
   *  weak level a circuit's wins (#6072). */
  pulled(name) {
    const p = this.soc.pins.get(String(name).toUpperCase());
    return !!p && p.driven == null && p.pull != null;
  }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return this.pulls.n; }

  /** What the part itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing
   *  (a short over a cable, #10305: core/bench-sim.js). */
  strong(name) {
    const P = String(name).toUpperCase(), gp = gpOf(P);
    if (gp == null || (this.soc.io.ctrl[gp] & 0x1f) === I2C_FUNC) return null;
    return this.soc.pins.get(P)?.driven ?? null;
  }

  /** A pin's value now: as the RP2350 drives it, else as it was set, else its pull. */
  value(name) {
    if (name === 'net_tx' && this.network) return this.netOut;
    if (name === 'net_rx' && this.network) return this.netIn;
    const P = String(name).toUpperCase();
    if (gpOf(P) == null || !this.inVals.has(P)) throw new Error(`no pin '${name}'`);
    return this.soc.pinLevel(P);
  }

  pinChanged(pin, s, t) {
    if (!this.inVals.has(pin)) return;
    // (held from outside, its pull's level driven from now on: said too, the pin no longer what reaches it, #9642)
    const v = s.driven ?? s.pull ?? null, weak = s.driven == null, was = this.weak.get(pin) ?? true;
    this.weak.set(pin, weak);
    if (v === this.last.get(pin) && !(was && !weak && this.inVals.get(pin) != null)) return;
    this.last.set(pin, v);
    this.out.push({ pin, t: Math.max(t, this.now), value: v });
  }

  /** An input pin's value from now on (null: floating: its pull). */
  setPin(name, value) {
    // (a message from its network link: typed to the program as a frame, #5500)
    if (name === 'net_rx' && this.network) {
      if (value && typeof value === 'object' && value !== this.netIn && !this.restarting()) this.type(frameText(value));
      this.netIn = value;
      return;
    }
    if (isAnalogPin(name)) { this.soc.setAnalog(pinOfAnalog(name), value); return; }   // (a pin's voltage, #9268: null its level's)
    const P = String(name).toUpperCase();
    if (gpOf(P) == null || !this.inVals.has(P)) throw new Error(`'${name}' is not a pin of the ${this.board.name}`);
    const v = value == null ? (this.pullUps.has(P) ? 1 : null) : Number(value) ? 1 : 0;
    this.inVals.set(P, v);
    this.soc.setInput(P, v);
  }

  // bytes to the REPL over USB (UTF-8)
  type(text) { this.soc.usbHost.write(new TextEncoder().encode(text)); }

  /** Bytes typed to the REPL (the console's line). */
  send(bytes) {
    if (this.restarting()) { this.held.push(...bytes); return; }
    this.soc.usbHost.write(Uint8Array.from(bytes, (b) => (b === 10 ? 13 : b)));
  }

  // the RP2350 up to t (ps: an instruction that starts before t ends after it)
  run(t) {
    const soc = this.soc, cpu = soc.cpu;
    if (this.finished || this.dbg?.halted) return;   // (stopped, #6649: it catches up once resumed)
    const at = this.dbg?.addr != null ? this.dbg.addr - SRAM : -1, ram = soc.sram.bytes;
    if (at < 0) { soc.runTo(t); return; }
    // (its debugger's flag read after each instruction, as the Pico's: its program stopped there and then)
    while (soc.ps < t && !cpu.lockup) {
      const hooked = ram[at + AT.hook];
      cpu.step(Math.max(1, Math.ceil((t - soc.ps) / soc.psPerCycle)));
      if (!hooked && ram[at + AT.hook]) this.dbg.begun(STACK_TOP - cpu.r[13]);
      else if (hooked && this.onVar && !ram[at + AT.hook]) for (const c of this.dbg.changes()) this.onVar(c.name, this.time, pyVarValue(c.value, this.varBits.get(c.name) ?? 32));
      if (ram[at] === FLAG.halted && this.dbg.check(this.time)) return;
    }
  }

  advanceTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    while (this.queue.length && this.queue[0].t <= t) { const e = this.queue.shift(); this.run(e.t); this.now = e.t; e.fn(this); }
    this.run(t);
    // (a locked-up core: its time on, its pins as they were)
    if (this.soc.cpu.lockup && this.soc.ps < t) this.soc.ps = t;
    this.now = this.dbg?.halted ? Math.max(this.now, this.time) : t;
    return this.out.splice(0).sort((a, b) => a.t - b.t);
  }

  /** Its log since the last call: its own, and the part's (a fault an error, a peripheral not modelled a warning). */
  messages() {
    const part = this.soc.cpu.log;
    for (const m of part.slice(this.partN, (this.partN = part.length))) this.log.push({ kind: FAULT.test(m.message) ? 'error' : 'warning', time: m.time ?? 0, text: m.message });
    return this.log.slice(this.logN, (this.logN = this.log.length));
  }
}

// (the console's REPL, the raw REPL's stages, the debugger's: the Pico's, borrowed)
for (const m of ['heard', 'restarting', 'softReset', 'heardCp', 'recordByte', 'watchVars', 'takeBreak', 'resume', 'pause', 'debuggable', 'debugging', 'debugState', 'startProgram', 'frameByte', 'at', 'nextEventTime', 'starting']) {
  Rp2350EmuNode.prototype[m] = Rp2040Node.prototype[m];
}
// (its firmware's boot time on its emulator, measured, #8606)
Rp2350EmuNode.prototype.bootMs = { micropython: 27, circuitpython: 282 };

/** What the emulated Pico 2 models and what it does not (the node contract's fidelity notes, #5499). */
export const RP2350_EMU_FIDELITY = [
  { kind: 'models', text: 'the RP2350\'s core 0, its Cortex-M33 at 150 MHz, instruction by instruction (silinx-cortexm), running MicroPython\'s own firmware (v1.24.1): GPIO, timers, UARTs as their frames on the pins, SPI and I²C masters as their pins\' waveforms and the DMA that moves a long transfer, PWM on its pins, the ADC and its temperature sensor, the USB serial port of its REPL' },
  { kind: 'approximates', text: 'its boot ROM (emulated, not run: the image\'s boot and the ROM functions MicroPython calls), its file system, with its folder\'s other files, as a LittleFS in its RAM; an ADC input at its circuit\'s voltage, else its pin\'s level, 0 V or 3.3 V, the temperature sensor at 27 °C; a debugged program with a hook on each line, each some µs more' },
  { kind: 'omits', text: 'the second core (_thread) and PIO (each said when the program reaches it), the DMA\'s other requests (PIO\'s, HSTX\'s…), the SPI\'s and I²C\'s peripheral modes and clock stretching, the RISC-V cores, the flash\'s file system kept between runs' },
];

/** The same on CircuitPython's firmware (#7038, phase 5). */
export const RP2350_CP_FIDELITY = [
  { kind: 'models', text: 'the RP2350\'s core 0, its Cortex-M33 at 150 MHz, instruction by instruction (silinx-cortexm), running CircuitPython\'s own firmware (10.3.2): GPIO (digitalio), timers (time), UARTs (busio.UART), SPI and I²C masters (busio.SPI, busio.I2C) as their pins\' waveforms and the DMA that moves a long transfer, PWM (pwmio) on its pins and its audio (audiopwmio, by the DMA\'s pacing timers), the ADC (analogio, analogbufio) and its temperature sensor, the USB serial port of its console and REPL, its CIRCUITPY drive with code.py' },
  { kind: 'approximates', text: 'its boot ROM (emulated, not run), its drive made anew for each run, with its folder\'s other files; an ADC input at its circuit\'s voltage, else its pin\'s level, 0 V or 3.3 V, the temperature sensor at 27 °C; a debugged program with a hook on each line, each some µs more' },
  { kind: 'omits', text: 'the second core and PIO (each said when the program reaches it), the DMA\'s other requests (PIO\'s, HSTX\'s…), the SPI\'s and I²C\'s peripheral modes and clock stretching, the drive\'s USB mass storage, the RISC-V cores' },
];

/** An emulated Pico 2 node as the scheduler's contract (its state saved by replaying its inputs on a new engine). */
export const rp2350Contract = (opts) => new ContractNode({ make: () => new Rp2350EmuNode(opts), volts: mcuBoard(opts.board ?? 'pico2')?.vio ?? 3.3, fidelity: opts.runtime === 'circuitpython' ? RP2350_CP_FIDELITY : RP2350_EMU_FIDELITY });
