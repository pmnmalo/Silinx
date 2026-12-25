// Silinx - a System's RP2040 node (#5494, roadmap #4695's phase 4; the scheduler: core/bench-sim.js, the contract:
// core/bench-contract.js): a Raspberry Pi Pico's RP2040 run by rp2040js (MIT, Wokwi's) on MicroPython's own firmware
// (its .uf2, MIT, with the RP2040's bootrom: core/rp2040-firmware.js, downloaded once), the node's program a
// .py of the project. Its time is rp2040js's simulation clock (125 MHz), so the node runs as the scheduler says, not as
// the wall clock does. MicroPython's REPL is its USB serial port: once the firmware has started its USB, the program is
// typed into its raw REPL and run; what it prints is the node's console (`repl`: its bytes, and the bytes typed to it),
// a traceback its error. On CircuitPython's firmware instead (#5697, `runtime: 'circuitpython'`) the program is code.py
// on its CIRCUITPY drive in the flash (core/circuitpython-drive.js), with the node's other files, run as CircuitPython
// runs it after its boot; its console its serial output from "code.py output:" on, then its REPL. Its pins are the
// Pico's GP0..GP22, GP25 (the LED) and GP26..GP28, each an input and an output at 3.3 V: a pin's value 0 or 1 when the RP2040 drives it (its SIO, PWM or PIO), 1 or 0 with its pull-up or pull-down,
// null floating. A UART's pins (its function) are its frames: a byte the program writes becomes its TX pin's waveform at
// the UART's baud and format, and its RX pin's waveform is sampled back into bytes (a wrong baud gives garbage). Its
// SPI's and I²C's pins (their functions) are their masters' frames and steps (#9095: core/bench-sim-rp2040-buses.js). An ADC
// input (GP26..GP28) reads its circuit's voltage (~GP26, #9268), else its pin's level: 0 V or 3.3 V (#5697).
//
//   await loadRp2040();   // rp2040js and the firmware, once (loadRp2040(['circuitpython']): CircuitPython's)
//   const node = rp2040Contract({ program: { name: 'pico/main.py', data: text } });
//   const cp = rp2040Contract({ runtime: 'circuitpython', program: { name: 'pico/code.py', data }, files: [{ name: 'lib/x.py', data }] });
//
// rp2040js: node_modules in Node, the page's import map, a Web Worker's own (SILINX_RP2040JS). Isomorphic ES module.
import { ContractNode } from './bench-contract.js';
import { watchOmitted } from './bench-sim-rp2040-omits.js';
import { mcuBoard } from './bench-doc.js';
import { adcPins, analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { UartLinkDecoder, parseFrame, uartFrameBits, lineLevelAt } from './bench-decode.js';
import { runtimeFiles, RUNTIME_NAMES } from './rp2040-firmware.js';
import { assetBase } from './worker-assets.js';
import { FRAME_END, FRAME_START, NETWORK_SETUP, frameText } from './micropython-net.js';
import { driveImage, DRIVE_OFFSET, ConsoleFilter, OUTPUT_START, DONE, tracebackOf } from './circuitpython-drive.js';
import { nodeFilesSetup } from './micropython-files.js';
import { PyLineDebug, RECORD, FLAG, AT, CP_MODULE, cpTraceback } from './micropython-debug.js';
import { pyVarValue } from './micropython-vars.js';
import { uf2Missing } from '../packages/silinx-cortexm/src/uf2.js';
import { systickOf } from './rp2040-systick.js';
import { Rp2040Spi, Rp2040I2c, spiPinOf, i2cPinOf, SPI_FUNC, I2C_FUNC } from './bench-sim-rp2040-buses.js';

/** The RP2040's clock under MicroPython (Hz), and a cycle's time (ns). */
const RP2040_HZ = 125e6;
const CYCLE_NS = 1e9 / RP2040_HZ;
const FLASH = 0x10000000;
const SRAM = 0x20000000;
const STACK_TOP = 0x20042000;   // (its RAM's end: a stack's use from there)
let lib = null, bootrom = null;
const uf2s = new Map();   // (runtime -> its .uf2's bytes)
// where the page or the worker reads the firmware (#8560): the local server's /vendor/rp2040/, the browser edition's site's
// assets (#8581: assets/vendor/rp2040/<release>/), the page's address of it (given to the System's worker, whose Blob
// address resolves no path)
let firmwareBase = assetBase('/vendor/rp2040/', 'rp2040');
/** Where the firmware's files are (#8560, #8581): the local server's folder's or the site's assets' absolute URL, which the
 *  page gives the System's worker; null: none here (a Worker the page gave none, Node with no local server). */
export function setRp2040Base(url) { firmwareBase = url || null; }
/** Why the firmware cannot be read here (no address of its folder: a Worker the page gave none), or null. */
export const rp2040Problem = (base = firmwareBase) => base ? null
  : 'the Raspberry Pi Pico\'s firmware has no address here (neither the local server\'s /vendor/rp2040/ nor the site\'s assets)';
// a firmware file's bytes (core/rp2040-firmware.js): the local server's in Node (setRp2040Source), else the page's or the
// worker's from the server (/vendor/rp2040/<file>) or the site's assets
let source = async (file) => {
  const why = rp2040Problem();
  if (why) throw new Error(why);
  const r = await fetch(new URL(file, firmwareBase));
  if (!r.ok) throw new Error(`the RP2040's firmware ${file} could not be read (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
};
/** Where the firmware's files are read from in Node: `fn(file)` -> their bytes (server/rp2040-firmware.js). */
export function setRp2040Source(fn) { source = fn; bootrom = null; uf2s.clear(); }

/** A firmware file's bytes, from where they are read (the Pico 2's too, #7038: core/bench-sim-rp2350-emu.js). */
export const rp2040Source = (file) => source(file);

/** rp2040js and the firmware (the bootrom, the .uf2 of each of `runtimes`: MicroPython's, CircuitPython's) loaded, once,
 *  before an Rp2040Node is made; `runtimes` []: no Python's (C programs alone, #9231: core/bench-sim-rp2040-c.js). */
export async function loadRp2040(runtimes = ['micropython']) {
  // (a Web Worker has no import map: rp2040js where the server serves it)
  if (!lib) lib = globalThis.SILINX_RP2040JS ?? await import('rp2040js').catch(() => import('/vendor/npm/rp2040js/dist/esm/index.js'));
  const want = [...new Set(runtimes.map(r => r || 'micropython'))].filter(r => !uf2s.has(r));
  const [boot, ...uf2] = await Promise.all([bootrom ? null : source(runtimeFiles().bootrom.file), ...want.map(r => source(runtimeFiles(r).uf2.file))]);
  if (boot) bootrom = new Uint32Array(boot.buffer.slice(boot.byteOffset, boot.byteOffset + boot.byteLength));
  want.forEach((r, i) => uf2s.set(r, uf2[i]));
  return lib;
}

/** A UF2 file's blocks written into a flash (Uint8Array from 0x10000000): the bytes written; throws on a file
 *  that is not UF2 and, before anything is written, on one with blocks missing. */
export function loadUf2(uf2, flash) {
  let n = 0;
  const blocks = [], numbers = [];
  for (let o = 0; o + 512 <= uf2.length; o += 512) {
    const v = new DataView(uf2.buffer, uf2.byteOffset + o, 512);
    if (v.getUint32(0, true) !== 0x0a324655 || v.getUint32(4, true) !== 0x9e5d5157) throw new Error(`not a UF2 file: no block at ${o}`);
    const addr = v.getUint32(12, true), size = v.getUint32(16, true);
    // (picotool's RP2350-E10 block is numbered on its own)
    if (addr !== 0x10ffff00) numbers.push({ number: v.getUint32(20, true), total: v.getUint32(24, true) });
    blocks.push({ o, addr, size });
  }
  const missing = uf2Missing(numbers);
  if (missing) throw new Error(missing);
  for (const { o, addr, size } of blocks) {
    if (addr < FLASH || addr - FLASH + size > flash.length) continue;
    flash.set(uf2.subarray(o + 32, o + 32 + size), addr - FLASH);
    n += size;
  }
  return n;
}

// a GPIO's number from its pin's name (GP0..GP29), or null
// (asked of every pin at every window's end: each name read once)
const gps = new Map();
const readGp = name => { const m = /^GP(\d+)$/.exec(String(name).toUpperCase()); return m ? Number(m[1]) : null; };
const gpOf = name => { let gp = gps.get(name); if (gp === undefined) gps.set(name, gp = readGp(name)); return gp; };
const UART_FUNC = 2;
const BANNER_END = 'Type "help()" for more information.\r\n';
// (what MicroPython says as it is soft-reset: Ctrl-D at its REPL, machine.soft_reset() typed there)
const REBOOT = 'MPY: soft reboot\r\n';

// (its console's REPL, the program typed into its raw REPL, its debugger's and its network's records: the Pico 2's
// emulated node's too, #7038, core/bench-sim-rp2350-emu.js, which borrows these methods)
export class Rp2040Node {
  /** board: the Pico; program: { name, data } (a .py's text); runtime: its firmware, 'micropython' or 'circuitpython'
   *  (#5697); files: its folder's other files ([{ name (in the node's folder), data }]): CircuitPython's drive's, else
   *  on a file system in its RAM before the program (#6098: core/micropython-files.js); network: its network
   *  link's pins too (net_tx, net_rx: Silinx's network and umqtt.simple written into its file system first, #5500);
   *  pullUps: its pins an I²C cable's pull-ups hold at 1 while nothing drives them (#9095: CircuitPython's busio.I2C
   *  looks for them). A program in error: the node finished at once, its message logged. */
  constructor({ board = 'pico', program, runtime = 'micropython', files = [], network = false, pullUps = [] } = {}) {
    runtime = runtime || 'micropython';
    const c = runtime === 'c', fw = c ? null : runtimeFiles(runtime).uf2;   // (a C program, #9231: no firmware but its own)
    if (!lib || !bootrom || !(c || uf2s.has(runtime))) throw new Error(`rp2040js is not loaded: await loadRp2040([${c ? '' : `'${runtime}'`}]) first`);
    this.runtime = runtime;
    const b = mcuBoard(board);
    if (b?.arch !== 'rp2040') throw new Error(`no RP2040 board '${board}'`);
    this.board = b;
    this.log = [];
    this.logN = 0;
    this.finished = null;
    this.now = 0;
    this.out = [];
    this.queue = [];
    this.program = String(program?.data ?? '');
    if (!(c ? /\.hex$/i : /\.py$/i).test(String(program?.name ?? ''))) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: `its program ${program?.name ?? '(none)'} is not a ${c ? '.hex' : '.py'}` }); }
    const { RP2040, ConsoleLogger, LogLevel, GPIOPinState } = lib;
    this.S = GPIOPinState;
    const mcu = this.mcu = new RP2040();
    systickOf(mcu);
    this.cycleNs = CYCLE_NS;
    mcu.logger = new ConsoleLogger(LogLevel.Error);
    mcu.loadBootrom(bootrom);
    this.flashProgram(mcu, { program, files, fw });
    mcu.core.PC = FLASH;
    // (its BOOTSEL button released: the flash's chip select pulled high, as CircuitPython reads it at its start, #5697)
    Object.defineProperty(mcu.qspi[1], 'inputValue', { get: () => true });
    // (its ADC's inputs GP26..GP28 their circuits' voltages (#9268), else their pins' levels, 0 V or 3.3 V (setPin); its temperature sensor's 27 °C, #5697)
    mcu.adc.channelValues[4] = 876;
    this.pins = b.pins;
    this.network = !!network;
    this.record = null;   // (a record of its hooks' being read off its console)
    this.prepareSetup({ files });
    // (its ADC's pins' voltages, #9268: a circuit's, core/bench-analog.js; none given, its pins' levels, 0 V or 3.3 V)
    this.volts = new Map();
    this.inputs = [...this.pins, ...(network ? ['net_rx'] : []), ...adcPins({ kind: 'mcu', board: this.board.id }).map(analogPin)];
    this.outputs = [...this.pins, ...(network ? ['net_tx'] : [])];
    this.netOut = null;
    this.netIn = null;
    this.frame = null;   // (a network frame being read off its console)
    this.pullUps = new Set(pullUps.map(p => String(p).toUpperCase()));
    this.inVals = new Map(this.pins.map(p => [p, this.pullUps.has(p) ? 1 : null]));
    this.last = new Map();
    this.weak = new Map();   // (each pin's: whether it was only pulled, at its last change)
    this.pulls = 0;   // (how many times one began or ceased to be: pinsStamp)
    this.drove = { on: 0, a: 0, b: 0 };   // (its buses on, its PIOs' directions, when pinsStamp was last asked)
    // its USB serial port: MicroPython's REPL (`repl`: what it said and what was typed, as a terminal's)
    this.received = [];
    this.base = 0;      // (where its console of now begins in `received`: after a soft reset, what was said before kept, #9829)
    this.held = [];     // (typed while it restarts: its program's, once typed again)
    this.typing = [];   // (the bytes to type, waiting for the USB FIFO)
    this.stage = 'boot';   // boot → setup (its network's modules, #5500) → run (the program typed into its raw REPL) → banner → repl
    this.said = '';
    this.openConsole(mcu);
    // the UARTs: their TX's frames on their pins, their RX pins sampled
    this.uarts = mcu.uart.map((u, k) => {
      const s = { u, k, tx: { level: 1, end: 0, bits: [] }, decoder: null, baud: 0, frame: '' };
      u.onByte = byte => this.transmit(s, byte);
      this.edgeTxInterrupt(u);
      return s;
    });
    // its SPI and I²C masters: their frames and steps on their pins, MISO and SDA read back (#9095)
    this.spis = mcu.spi.map((s, k) => new Rp2040Spi(this, s, k));
    this.i2cs = mcu.i2c.map((s, k) => new Rp2040I2c(this, s, k));
    for (const p of this.pins) { this.last.set(p, this.driven(p)); mcu.gpio[gpOf(p)].addListener(() => this.pinChanged(p)); }
    // (a pin's function given (its GPIO's CTRL written): its level from then, an SPI's SCK at rest its CPOL, #9095;
    // rp2040js tells its listeners only of its pad's changes)
    for (const p of this.pins) {
      const g = mcu.gpio[gpOf(p)];
      let ctrl = g.ctrl;
      Object.defineProperty(g, 'ctrl', { get: () => ctrl, set: v => { ctrl = v; this.pinChanged(p); } });
      // (its pad's pulls written: counted here, as rp2040js tells nothing of the reset's pull-down first turned off, #10395)
      let pad = g.padValue;
      Object.defineProperty(g, 'padValue', { get: () => pad, set: v => { if ((v ^ pad) & 0xc) this.pulls++; pad = v; } });
    }
    for (const p of this.pullUps) if (this.inVals.has(p)) mcu.gpio[gpOf(p)].setInputValue(true);
    for (const p of this.pins) if (this.inVals.get(p) != null) this.busInput(gpOf(p), 0, this.inVals.get(p));
    this.last.set('net_tx', null);
    watchOmitted(this);   // (what rp2040js leaves out, said when used, #5499)
  }

  // the firmware in the flash, its program with it (a C program's its .hex: core/bench-sim-rp2040-c.js)
  flashProgram(mcu, { program, files, fw }) {
    const { runtime } = this;
    loadUf2(uf2s.get(runtime), mcu.flash);
    // (its debugger, #6649: a program debugged (its breakpoints, a run that may pause it) run with its line hooks, their
    // Python in its setup, or CircuitPython's in a module of its drive, #6722: core/micropython-debug.js)
    const cp = runtime === 'circuitpython';
    // (its variables watched in a Simulate run's waves, #7070: its program hooked too, its hooks writing their changes)
    this.vars = program?.watch ? program.vars ?? [] : [];
    this.onVar = null;
    const watch = this.vars.map(v => v.name);
    this.dbg = !this.finished && (program?.debug || program?.breaks?.length || watch.length) ? new PyLineDebug({ path: program.name, text: this.program, breaks: program.breaks ?? [], circuitpython: cp, watch, read: (a, n) => mcu.sram.slice(a - SRAM, a - SRAM + n), write: (a, bytes) => mcu.sram.set(bytes, a - SRAM) }) : null;
    if (this.dbg) this.program = this.dbg.code;
    // (its CIRCUITPY drive, #5697: the program as code.py)
    if (cp && !this.finished) mcu.flash.set(driveImage({ program: { ...program, data: this.program }, files: [...(files ?? []), ...(this.dbg ? [{ name: CP_MODULE, data: this.dbg.setup }] : [])], bootOut: fw.bootOut }), DRIVE_OFFSET);
  }

  prepareSetup({ files }) {
    const { runtime, network } = this, cp = runtime === 'circuitpython';
    // (MicroPython's other files and its network's modules, written in an exec of their own before the program: its setup)
    this.setup = runtime === 'circuitpython' ? '' : `${network ? NETWORK_SETUP : ''}${nodeFilesSetup(files ?? [], { ram: true })}`;
    if (this.dbg && !cp) this.setup += this.dbg.setup;
    this.setupWhat = [network && 'its network\'s modules', files?.length && 'its files', this.dbg && 'its debugger'].filter(Boolean).join(' and ');
  }

  // its console: its USB serial port, its firmware's REPL
  openConsole(mcu) {
    const { runtime } = this, { USBCDC } = lib;
    const cdc = this.cdc = new USBCDC(mcu.usbCtrl);
    if (runtime === 'circuitpython') {
      // (its port's DTR set as a host does, to its interface: TinyUSB takes no class request to the device, which
      // MicroPython does not wait for and CircuitPython does)
      const { createSetupPacket, DataDirection, SetupType, SetupRecipient } = lib;
      cdc.cdcSetControlLineState = function (value = 3, interfaceNumber = 0) {
        this.usb.sendSetupPacket(createSetupPacket({ dataDirection: DataDirection.HostToDevice, type: SetupType.Class, recipient: SetupRecipient.Interface, bRequest: 0x22, wValue: value, wIndex: interfaceNumber, wLength: 0 }));
        this.initialized = true;
      };
      this.filter = new ConsoleFilter();
      this.output = '';
      cdc.onSerialData = data => this.heardCp(data);
    } else {
      cdc.onDeviceConnected = () => { if (this.stage === 'boot' && !this.finished) this.type('\r\x03\x03\x01'); };
      cdc.onSerialData = data => this.heard(data);
    }
  }

  // rp2040js raises a UART's TX interrupt again as soon as it is cleared (its TX FIFO not modelled): MicroPython's
  // interrupt-driven write then never returns. As the PL011 does with its FIFO empty, it is raised when a byte leaves.
  edgeTxInterrupt(u) {
    const TX = 1 << 5;
    u.checkInterrupts = function () { this.rp2040.setInterrupt(this.irq, !!(this.interruptStatus & this.interruptMask)); };
    const write = u.writeUint32.bind(u);
    u.writeUint32 = (offset, value) => {
      write(offset, value);
      if (offset === 0) { u.interruptStatus |= TX; u.checkInterrupts(); }   // (UARTDR)
      if (offset === 0x38 && value & TX) { u.interruptStatus |= TX; u.checkInterrupts(); }   // (UARTIMSC: TX unmasked, the FIFO empty)
      // (UARTCR: the UART on or off, its TX pin idle high from then, #5697)
      if (offset === 0x30) for (const p of this.pins) this.pinChanged(p);
    };
  }

  get time() { return this.mcu.clock.nanos * 1000; }

  // the UART whose function a pin has, and its role (the RP2040's function table: GPn's n % 4 is 0 TX, 1 RX, 2 CTS,
  // 3 RTS), or null
  uartOf(gp) {
    if (gp == null || this.mcu.gpio[gp].functionSelect !== UART_FUNC) return null;
    return { s: this.uarts[uartIndex(gp)], role: ['tx', 'rx', null, null][gp % 4] };
  }

  // the SPI or I²C master whose function a pin has, and its role there ('sck', 'mosi', 'miso', 'csn', 'scl', 'sda'), or null
  busOf(gp) {
    const f = gp == null ? null : this.mcu.gpio[gp].functionSelect;
    if (f === SPI_FUNC) { const r = spiPinOf(gp); return { bus: this.spis[r.k], role: r.role }; }
    if (f === I2C_FUNC) { const r = i2cPinOf(gp); return { bus: this.i2cs[r.k], role: r.role }; }
    return null;
  }

  // a pin's value from the RP2040 (a UART's TX: its frames'; an SPI's SCK and MOSI, an I²C's SCL and SDA: theirs, #9095),
  // or null when it does not drive it
  driven(name) {
    const gp = gpOf(name), u = this.uartOf(gp);
    if (u?.role === 'tx') return u.s.u.enabled ? this.txLevel(u.s, this.time) : 1;
    const b = this.busOf(gp);
    if (b?.bus.drives(b.role)) return b.bus.level(b.role);
    const S = this.S, st = this.mcu.gpio[gp].value;
    return st === S.Low ? 0 : st === S.High || st === S.InputPullUp ? 1 : st === S.InputPullDown ? 0 : null;
  }

  /** Whether a pin is pulled now, not driven: an input with its pull-up or its pull-down (the program's, or the reset's
   *  pull-down before it runs), about 50 kΩ on the RP2040: a weak level, a circuit's button or switch on it wins (#6072;
   *  an AVR's pulled(), #5215). */
  pulled(name) {
    const gp = gpOf(name), pin = gp == null ? null : this.mcu.gpio[gp];
    // (asked of every pin at every window, #10653: its pad's one pull and its output off first, the pin's whole value not
    // worked out; both pulls: the pad's bus keeper, no pull)
    if (!pin || pin.pullupEnabled === pin.pulldownEnabled || pin.outputEnable) return false;
    const f = pin.functionSelect;
    if (f === UART_FUNC) return this.uartOf(gp).role !== 'tx';
    if (f !== SPI_FUNC && f !== I2C_FUNC) return true;
    const b = this.busOf(gp);
    return !b.bus.drives(b.role);
  }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395):
   *  its SPIs and I²Cs on or off too, whose pins they then drive, and its PIOs' directions, told to no pin while they are
   *  stopped. */
  pinsStamp() {
    let on = 0;
    for (const b of this.spis) on = on * 2 + (b.drives('sck') ? 1 : 0);
    for (const b of this.i2cs) on = on * 2 + (b.drives('scl') ? 1 : 0);
    const [a, b] = this.mcu.pio, was = this.drove;
    // (a count, that only goes up: the scheduler adds the engines')
    if (on !== was.on || a.pinDirections !== was.a || b.pinDirections !== was.b) { this.drove = { on, a: a.pinDirections, b: b.pinDirections }; this.pulls++; }
    return this.pulls;
  }

  /** What the RP2040 itself drives on a pin now: null for an input, a pull or an I²C line (a short over a cable, #10305:
   *  core/bench-sim.js). */
  strong(name) {
    const P = String(name).toUpperCase(), gp = gpOf(P);
    if (gp == null || !this.inVals.has(P)) return null;
    const b = this.busOf(gp);
    return b?.role === 'scl' || b?.role === 'sda' || this.pulled(P) ? null : this.driven(P);
  }

  /** A pin's value now: as the RP2040 drives it (or its pull), else as it was set (an input). */
  value(name) {
    if (name === 'net_tx' && this.network) return this.netOut;
    if (name === 'net_rx' && this.network) return this.netIn;
    if (gpOf(name) == null || !this.inVals.has(String(name).toUpperCase())) throw new Error(`no pin '${name}'`);
    const P = String(name).toUpperCase(), d = this.driven(P);
    const pulled = d != null && this.pulled(P);
    return (pulled ? this.inVals.get(P) ?? d : d) ?? this.inVals.get(P) ?? null;
  }

  pinChanged(p) {
    // (what the pin's input reads: an output its own level, as the RP2040's pad reads back what it drives (#5881:
    // MicroPython's value() of an output read 0); a floating input its pull-up (#5697: rp2040js's input stays low
    // otherwise); else the level set from outside)
    const g = this.mcu.gpio[gpOf(p)], S = this.S, st = g.value;
    const reads = st === S.High ? true : st === S.Low ? false : this.inVals.get(p) == null ? g.pullupEnabled : !!this.inVals.get(p);
    if (g.rawInputValue !== reads) g.setInputValue(reads);
    // (held from outside, its pull's level driven from now on: said too, the pin no longer what reaches it, #9642)
    const v = this.driven(p), weak = this.pulled(p), was = this.weak.get(p) ?? true;
    if (weak !== this.weak.get(p)) this.pulls++;
    this.weak.set(p, weak);
    if (v === this.last.get(p) && !(was && !weak && v != null && this.inVals.get(p) != null)) return;
    this.last.set(p, v);
    this.out.push({ pin: p, t: Math.max(this.time, this.now), value: v });
  }

  // a pin's level got: its SPI's, if it can be its MISO, or its I²C's, if it can be its SDA, whatever its function now
  // (the bus reads the pin whose function it is when it samples it, #9095)
  busInput(gp, t, v) {
    const s = spiPinOf(gp), i = i2cPinOf(gp);
    if (s.role === 'miso') this.spis[s.k].got(gp, t, v);
    if (i.role === 'sda') this.i2cs[i.k].got(gp, t, v);
  }

  txLevel(s, t) { return lineLevelAt(s.tx.bits, t, s.tx.level); }

  // the UART's format (its LCR_H: word length, parity, stop bits) as a frame's text ('8N1')
  frameOf(u) {
    const l = u.lineCtrlRegister;
    return `${5 + ((l >> 5) & 3)}${l & 2 ? (l & 4 ? 'E' : 'O') : 'N'}${l & 8 ? 2 : 1}`;
  }

  // a byte the program wrote: its frame on the UART's TX pin from now (after the one being sent)
  transmit(s, byte) {
    const u = s.u, bit = 1e12 / (u.baudRate || 115200), f = parseFrame(this.frameOf(u));
    let t = Math.max(this.time, s.tx.end);
    // (its TX pin not idle yet, its function just given to the UART: idle high for a bit first)
    const pin = this.pins.find(p => { const x = this.uartOf(gpOf(p)); return x?.s === s && x.role === 'tx'; });
    if (pin && this.last.get(pin) !== 1 && !s.tx.bits.length) { this.last.set(pin, 1); this.out.push({ pin, t, value: 1 }); t += bit; }
    for (const v of uartFrameBits(byte, f)) { s.tx.bits.push({ t, value: v }); t += bit; }
    s.tx.end = t;
  }

  /** An input pin's value from now on (null: floating: its pull, or 0). */
  setPin(name, value) {
    // (a message from its network link: typed to the program as a frame, #5500)
    if (name === 'net_rx' && this.network) {
      if (value && typeof value === 'object' && value !== this.netIn && !this.restarting()) this.type(frameText(value));
      this.netIn = value;
      return;
    }
    if (isAnalogPin(name)) {   // (a pin's voltage, #9268: its channel's 12 bits of 3.3 V; null: its level's again)
      const P = pinOfAnalog(name), gp = gpOf(P);
      this.volts.set(P, value);
      this.mcu.adc.channelValues[gp - 26] = value == null ? (this.inVals.get(P) ? 4095 : 0) : Math.round(Math.min(Math.max(value / 3.3, 0), 1) * 4095);
      return;
    }
    const P = String(name).toUpperCase(), gp = gpOf(P);
    if (gp == null || !this.inVals.has(P)) throw new Error(`'${name}' is not a pin of the ${this.board.name}`);
    const v = value == null ? (this.pullUps.has(P) ? 1 : null) : Number(value) ? 1 : 0;
    this.inVals.set(P, v);
    const pin = this.mcu.gpio[gp];
    pin.setInputValue(v == null ? pin.pullupEnabled : !!v);
    if (gp >= 26 && this.volts.get(P) == null) this.mcu.adc.channelValues[gp - 26] = v ? 4095 : 0;
    const u = this.uartOf(gp);
    if (u?.role === 'rx') this.rxDecoder(u.s).feed([this.now, v ?? 1]);
    this.busInput(gp, this.now, v);
  }

  // a UART's receiver at its settings now (made again when the program changes them)
  rxDecoder(s) {
    const baud = s.u.baudRate, frame = this.frameOf(s.u);
    if (!s.decoder || s.baud !== baud || s.frame !== frame) {
      s.decoder = new UartLinkDecoder({ baud: baud || 115200, frame });
      s.baud = baud; s.frame = frame;
      s.decoder.feed([this.now, 1]);
    }
    return s.decoder;
  }

  // the bytes the REPL said: its console; the raw REPL's answers followed (OK, the program's output, its traceback)
  heard(data) {
    const t = this.time, text = String.fromCharCode(...data);
    this.said += text;
    // (its friendly REPL's banner not shown: its prompt is)
    if (this.stage === 'banner') {
      const k = this.said.indexOf(BANNER_END);
      if (k < 0) return;
      this.stage = 'repl';
      data = [...this.said.slice(k + BANNER_END.length)].map(c => c.charCodeAt(0));
      this.said = '';
    }
    for (const byte of data) {
      if (this.skip > 0 && this.stage === 'run') { this.skip--; continue; }
      // (its debugger's record, #6649: off the console, to its debugger)
      if (this.dbg && (this.record || byte === RECORD)) { this.recordByte(byte); continue; }
      // (a network frame: off the console, onto its link)
      if (this.network && (this.frame || byte === FRAME_START)) { this.frameByte(byte, t); continue; }
      if (!this.restarting()) this.received.push({ t, byte });
    }
    if (this.stage === 'repl') this.softReset();
    // (soft-reset: its friendly REPL again, no main.py in its flash: its raw one asked)
    if (this.restarting() && this.stage === 'boot' && this.said.includes(BANNER_END)) { this.said = ''; this.type('\x01'); return; }
    if (this.stage === 'boot' && this.said.includes('raw REPL; CTRL-B to exit\r\n>')) {
      this.said = '';
      this.received.length = this.base;   // (the console from the program on: the banner and the raw REPL's prompt not shown)
      // (its network's modules and its files written first, in an exec of their own, #5500, #6098)
      if (this.setup) { this.stage = 'setup'; this.type(`${this.setup}\x04`); return; }
      this.startProgram();
      return;
    }
    if (this.stage === 'setup') {
      const m = /^OK([\s\S]*?)\x04([\s\S]*?)\x04>/.exec(this.said);
      if (!m) return;
      if (m[2].trim()) this.log.push({ kind: 'error', time: t, text: `${this.setupWhat} not written: ${m[2].trim().split(/\r?\n/).filter(Boolean).join(' | ')}` });
      this.said = '';
      this.received.length = this.base;
      this.startProgram();
      return;
    }
    if (this.stage === 'run') {
      // (OK, its output, \x04, its error, \x04, '>')
      const m = /^OK([\s\S]*?)\x04([\s\S]*?)\x04>/.exec(this.said);
      if (!m) return;
      this.stage = 'banner';
      this.said = '';
      const err = m[2].trim();
      if (err) this.log.push({ kind: 'error', time: t, text: `its program: ${err.split(/\r?\n/).filter(Boolean).join(' | ')}` });
      this.received.splice(this.base, this.received.length, ...[...m[1].replace(/[\x1e\x1f][^\n]*\n/g, '')].map(c => ({ t, byte: c.charCodeAt(0) })), ...[...(err ? `${err}\r\n` : '')].map(c => ({ t, byte: c.charCodeAt(0) })));
      this.type('\x02');   // (its friendly REPL, >>>, for what is typed)
    }
  }

  /** Whether it was soft-reset and its program does not run again yet (#9829). */
  restarting() { return this.base > 0 && (this.stage === 'boot' || this.stage === 'setup'); }

  // a soft reset said at its REPL (#9829): a board runs its main.py again. Its simulated flash has none (its firmware's
  // _boot.py cannot mount it, which is not shown): its files are written and its program typed again, as at its start
  softReset() {
    const k = this.said.indexOf(REBOOT);
    if (k < 0) { this.said = this.said.slice(-REBOOT.length); return; }
    this.said = this.said.slice(k + REBOOT.length);
    this.received.length -= this.said.length;
    this.base = this.received.length;
    this.stage = 'boot';
    if (this.dbg) this.dbg.addr = null;   // (its flag gone with its RAM: its setup says the new one's address)
  }

  // a byte of its debugger's record (\x1f, its text, LF): to its debugger once whole
  recordByte(byte) {
    if (byte === RECORD) { this.record = []; return; }
    if (byte !== 0x0a) { this.record.push(byte); return; }
    const text = new TextDecoder().decode(Uint8Array.from(this.record));
    this.record = null;
    this.dbg.record(text);
  }

  /** Its debugger's (#6649, core/micropython-debug.js), for the scheduler: its stop, on, Pause, whether it can be debugged
   *  and is now, where it stopped. */
  /** Its variables' changes from now on (a Simulate run's waves, #7070): `on(name, t, value)` each, as its hooks write
   *  them (core/micropython-debug.js: after each line, at its time; null unknown, not an int). */
  watchVars(on) {
    if (!this.vars.length || !this.dbg) return;
    this.onVar = on;
    this.varBits = new Map(this.vars.map(v => [v.name, v.bits ?? v.size * 8]));
  }

  takeBreak() { return this.dbg?.takeBreak() ?? null; }
  resume(o) { return this.dbg?.resume(o) ?? null; }
  pause() { this.dbg?.pause(); }
  debuggable() { return !!this.dbg && !this.finished && this.stage !== 'repl' && this.stage !== 'banner'; }
  debugging() { return !!this.dbg?.debugging(); }
  debugState() { return this.dbg?.debugState() ?? { stack: [], memory: [], vars: [] }; }

  /** Whether its firmware is still starting (#8606: booting, or its files being written, its program not run yet):
   *  { firmware (its name), ms (the time it boots in, measured on this engine: BOOT_MS) }, or null. */
  starting() {
    if (this.finished || (this.stage !== 'boot' && this.stage !== 'setup')) return null;
    const runtime = this.runtime || 'micropython';
    return { firmware: RUNTIME_NAMES[runtime] ?? runtime, ms: this.bootMs[runtime] ?? null };
  }

  // the program typed into the raw REPL and run (its console from then on: the raw REPL's OK not shown)
  startProgram() {
    this.stage = 'run';
    this.skip = 2;
    this.type(`${this.program}\x04`);
    if (this.held.length) this.send(this.held.splice(0));
  }

  // a byte of a network frame (RS, its JSON, LF): the message on net_tx at its time, once whole
  frameByte(byte, t) {
    if (byte === FRAME_START) { this.frame = []; return; }
    if (byte !== FRAME_END) { this.frame.push(byte); return; }
    const text = new TextDecoder().decode(Uint8Array.from(this.frame));
    this.frame = null;
    let m;
    try { m = JSON.parse(text); } catch { this.log.push({ kind: 'warning', time: t, text: `its network: a frame that is no message: ${text.slice(0, 80)}` }); return; }
    this.netOut = m;
    this.out.push({ pin: 'net_tx', t: Math.max(t, this.now), value: m });
  }

  // CircuitPython's serial output (#5697): from "code.py output:" on, its escapes taken out; its run's traceback its error
  heardCp(data) {
    // (its debugger's record, #6722: off the console, to its debugger)
    if (this.dbg) data = [...data].filter(byte => { if (!this.record && byte !== RECORD) return true; this.recordByte(byte); return false; });
    const t = this.time, text = this.filter.push(String.fromCharCode(...data));
    if (this.stage === 'boot') {
      this.said += text;
      const k = this.said.indexOf(OUTPUT_START);
      if (k < 0) return;
      this.stage = 'run';
      this.output = this.said.slice(k);
      this.said = '';
      for (const c of this.output) this.received.push({ t, byte: c.charCodeAt(0) });
    } else {
      for (const c of text) this.received.push({ t, byte: c.charCodeAt(0) });
      if (this.stage === 'run') this.output += text;
    }
    // (its run done: its traceback logged)
    const k = this.stage === 'run' ? this.output.indexOf(DONE) : -1;
    if (k < 0) return;
    this.stage = 'repl';
    const tb = tracebackOf(this.output.slice(0, k)), lines = tb && this.dbg ? cpTraceback(tb) : tb;   // (its prelude's line out, #6722)
    if (tb) this.log.push({ kind: 'error', time: t, text: `its program: ${lines.map(l => l.trim()).join(' | ')}` });
    this.output = '';
  }

  // bytes to the REPL over USB, as its 512 bytes' FIFO takes them (rp2040js drops what overflows it)
  type(text) { for (const b of new TextEncoder().encode(text)) this.typing.push(b); this.pump(); }   // (UTF-8, #6259)
  pump() {
    const fifo = this.cdc.txFIFO;
    while (this.typing.length && !fifo.full) this.cdc.sendSerialByte(this.typing.shift());
  }

  /** Bytes typed to the REPL (the console's line). */
  send(bytes) {
    if (this.restarting()) { this.held.push(...bytes); return; }
    for (const b of bytes) this.typing.push(b === 10 ? 13 : b);
    this.pump();
  }

  at(t, fn) {
    let i = this.queue.length;
    while (i && this.queue[i - 1].t > t) i--;
    this.queue.splice(i, 0, { t: Math.max(t, this.now), fn });
  }

  nextEventTime() { return this.queue.length ? this.queue[0].t : Infinity; }

  // the RP2040 up to t (its clock's ns: an instruction that starts before t ends after it)
  run(t) {
    const end = t / 1000, { mcu } = this, clock = mcu.clock;
    if (this.finished || this.dbg?.halted) return;   // (stopped, #6649: it catches up once resumed)
    // (its debugger's flag read after each instruction, #6649: its program stopped there and then; its hooks run with
    // its clock still, so that a debugged run keeps its times and nothing of its timers' happens in them)
    const at = this.dbg?.addr != null ? this.dbg.addr - SRAM : -1, ram = mcu.sram;
    while (clock.nanos < end) {
      if (this.typing.length) this.pump();
      const hooked = at >= 0 && ram[at + AT.hook];
      if (mcu.core.waiting) clock.tick(Math.min(clock.nextAlarm ? clock.nanosToNextAlarm : Infinity, end - clock.nanos));
      else if (hooked) mcu.core.executeInstruction();
      else clock.tick(mcu.core.executeInstruction() * this.cycleNs);
      if (at < 0) continue;
      // (its hook begun: its depth its stack's use, for CircuitPython's, which cannot say it, #6722)
      if (!hooked && ram[at + AT.hook]) this.dbg.begun(STACK_TOP - mcu.core.SP);
      // (its hook ended: its variables' changes then, at its time, #7070)
      else if (hooked && this.onVar && !ram[at + AT.hook]) for (const c of this.dbg.changes()) this.onVar(c.name, this.time, pyVarValue(c.value, this.varBits.get(c.name) ?? 32));
      if (ram[at] === FLAG.halted && this.dbg.check(this.time)) return;
    }
  }


  advanceTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    while (this.queue.length && this.queue[0].t <= t) { const e = this.queue.shift(); this.runTo(e.t); this.now = e.t; e.fn(this); }
    this.runTo(t);
    // (stopped, #6649: its time the program's, behind t; its changes once it goes on, at their own times)
    this.now = this.dbg?.halted ? Math.max(this.now, this.time) : t;
    // (its SPI's and I²C's changes up to t, on their pins, #9095)
    for (const bus of [...this.spis, ...this.i2cs]) for (const e of bus.take(t)) {
      const p = `GP${e.gp}`;
      if (e.value !== this.last.get(p)) { this.last.set(p, e.value); this.out.push({ pin: p, t: e.t, value: e.value }); }
    }
    for (const s of this.uarts) {
      // (its TX pin's frames up to t; its pin looked for only with a bit due)
      if (!(s.tx.bits.length && s.tx.bits[0].t <= t)) continue;
      const gp = this.pins.map(gpOf).find(g => { const u = this.uartOf(g); return u?.s === s && u.role === 'tx'; });
      while (s.tx.bits.length && s.tx.bits[0].t <= t) {
        const b = s.tx.bits.shift();
        s.tx.level = b.value;
        const p = gp == null ? null : `GP${gp}`;
        if (p && b.value !== this.last.get(p)) { this.last.set(p, b.value); this.out.push({ pin: p, t: b.t, value: b.value }); }
      }
    }
    return this.out.splice(0).sort((a, b) => a.t - b.t);
  }

  // run to t, each byte its UARTs' RX pins get given to the program as its last bit is read, whatever the window's end
  runTo(t) {
    for (;;) {
      const next = Math.min(...this.uarts.map(s => s.decoder?.next() ?? Infinity)), to = Math.min(Math.max(next, this.now), t);
      this.run(to);
      if (this.dbg?.halted) return;   // (stopped, #6649: its bytes to come once it goes on)
      this.now = to;
      for (const s of this.uarts) this.receive(s, to);
      if (to >= t) return;
    }
  }

  // a UART's bytes read off its RX pin up to t, to the program
  receive(s, t) {
    if (!s.decoder) return;
    s.decoder.flush(t);
    for (const r of s.decoder.take()) {
      if (r.error) this.log.push({ kind: 'warning', time: r.t, text: `UART${s.k} RX: a ${r.error} error at ${s.baud} baud` });
      else if (s.u.enabled) s.u.feedByte(r.byte);
    }
  }

  messages() { return this.log.slice(this.logN, (this.logN = this.log.length)); }
}
// the time each firmware boots in on rp2040js, measured (#8606): from its start to its program's (MicroPython's raw REPL
// typed into, CircuitPython's "code.py output:")
Rp2040Node.prototype.bootMs = { micropython: 14, circuitpython: 266 };

// the UART a GPIO's UART function is (the RP2040's function table: GP0-3 UART0, 4-7 UART1, 8-11 UART1, 12-15 UART0,
// 16-19 UART0, 20-23 UART1, 24-27 UART1, 28-29 UART0)
function uartIndex(gp) { return [0, 1, 1, 0, 0, 1, 1, 0][Math.floor(gp / 4)]; }

/** What rp2040js and MicroPython model and what they do not (the node contract's fidelity notes, #5499). */
export const RP2040_FIDELITY = [
  { kind: 'models', text: 'the RP2040\'s core 0 at 125 MHz, instruction by instruction, running MicroPython\'s own firmware (v1.24.1) and its bootrom: GPIO, PWM, PIO, timers, UARTs, SPI and I²C masters (machine.SPI, machine.I2C), the USB serial port of its REPL' },
  { kind: 'approximates', text: 'a UART\'s pins as its frames\' bits at the program\'s baud; its TX FIFO as one that never fills; an ADC input at its circuit\'s voltage, else its pin\'s level, 0 V or 3.3 V; its file system, with its folder\'s other files (its modules, its data), as a LittleFS in its RAM; a debugged program with a hook on each line, each some µs more' },
  { kind: 'omits', text: 'the second core (_thread), SPI\'s and I²C\'s peripheral modes (rp2040js: masters only), I²C\'s clock stretching, the flash\'s file system kept between runs' },
];

/** The same on CircuitPython's firmware (#5697). */
export const CIRCUITPYTHON_FIDELITY = [
  { kind: 'models', text: 'the RP2040\'s core 0 at 125 MHz, instruction by instruction, running CircuitPython\'s own firmware (10.3.2) and its bootrom: GPIO (digitalio), PWM (pwmio), timers (time), UARTs (busio.UART), SPI and I²C masters (busio.SPI, busio.I2C), the USB serial port of its console and REPL, its CIRCUITPY drive with code.py' },
  { kind: 'approximates', text: 'a UART\'s pins as its frames\' bits at the program\'s baud; its TX FIFO as one that never fills; an ADC input (analogio.AnalogIn) at its circuit\'s voltage, else its pin\'s level, 0 V or 3.3 V; its start as a board\'s already connected (no wait for the reset button, the console from code.py\'s first line)' },
  { kind: 'omits', text: 'SPI\'s and I²C\'s peripheral modes (rp2040js: masters only), I²C\'s clock stretching, the drive\'s writes (its flash is read only), USB\'s drive, keyboard and MIDI' },
];

/** An RP2040 node behind the node contract (core/bench-contract.js): `opts` Rp2040Node's ({ board, program, runtime,
 *  files }), its pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const rp2040Contract = (opts) => new ContractNode({ make: () => new Rp2040Node(opts), volts: mcuBoard(opts.board ?? 'pico')?.vio ?? null, fidelity: opts.runtime === 'circuitpython' ? CIRCUITPYTHON_FIDELITY : RP2040_FIDELITY });

/** The REPL's console of an RP2040 node of the scheduler (its NodeEngine, around rp2040Contract's ContractNode), or of a
 *  Pico 2's (#7038), as a terminal: { received, send(bytes) }, or null. */
export function replOf(adapter) {
  const eng = () => adapter?.node?.engine;
  if (!(eng() instanceof Rp2040Node) && !eng()?.picoRepl) return null;
  return { get received() { return eng().received; }, send: bytes => eng().send(bytes) };
}
