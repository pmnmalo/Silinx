// Silinx - a System's ESP32 node (#5495, roadmap #4695's phase 4; the scheduler: core/bench-sim.js): an ESP32 DevKitC
// in MicroPython, behavioural and said so: MicroPython's WebAssembly port (MIT) runs the node's .py with Silinx's
// `machine` and `time` (core/esp32-python.js), no Xtensa instruction emulated, each line of Python 1 µs. The back end
// here is the Worker + Atomics one (its engine: core/esp32-engine.js, in a Worker of its own; their shared memory:
// core/esp32-link.js): advanceTo(t) asks the engine to run to t and blocks until it has, so the node is in lockstep with
// the scheduler, deterministic; the JSPI one (#5658: esp32JspiEngine, Silinx's own MicroPython build) runs on the
// scheduler's thread, advanceTo(t) a promise (`async`: the scheduler's runAsync), where the browser or Node has JSPI
// (esp32Backend: WebAssembly.Suspending and promising), with no SharedArrayBuffer. Both give the same run. Its pins are the DevKitC's GPIOs at 3.3 V: a pin the program drives (Pin.OUT) its
// value, an input its link's level; a UART's TX its frames at the program's baud, its RX sampled back into bytes. What it
// prints is its REPL's console, a terminal of its own (`<id>.repl`), and a line typed there runs once the program ended.
// Its PWM outputs and its SPI and I²C masters are their pins' waveforms (core/esp32-buses.js), an ADC reads its pin's
// level (0 or full scale).
// Its engine is made before the run (prepareEsp32: a browser starts a Worker only while its creator is not blocked).
//
//   await prepareEsp32(['esp']);   // JSPI; else in Node, or in a cross-origin isolated page (#5648)
//   const node = new Esp32Node({ id: 'esp', program: { name: 'esp/main.py', data } });
//
// Isomorphic ES module, no DOM.
import { mcuBoard } from './bench-doc.js';
import { adcPins, analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { UartLinkDecoder, parseFrame, uartFrameBits, lineLevelAt } from './bench-decode.js';
import { esp32Buffer, hostLink } from './esp32-link.js';
import { esp32JspiEngine } from './esp32-engine.js';
import { isolationProblem } from './cross-origin.js';
import { Esp32Buses } from './esp32-buses.js';
import { engineOf } from './bench-contract.js';
import { boardChip } from './esp32-chips.js';
import { pyVarValue } from './micropython-vars.js';
import { micropythonJspiBase } from './micropython-jspi.js';
import { assetBase, workerFrom } from './worker-assets.js';
import { FRAME_END, FRAME_START, frameText } from './micropython-net.js';

/** The boards whose MicroPython runs behaviourally on this node (core/bench-doc.js MCU_BOARDS' arch): an ESP32's, a
 *  Raspberry Pi Pico 2's RP2350 (#6644: no RP2350 emulator; its `machine` the RP2 port's, its pins GP<n>). */
export const MICROPYTHON_ARCHS = ['esp32', 'rp2350', 'nrf52', 'nrf52840'];
const workers = new Map();   // (a node's engine made before its run: { sab, terminate } or { jspi })
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined' && !globalThis.WorkerGlobalScope;

// where the Worker's MicroPython (its WebAssembly port's settrace build) is: the local server's /vendor/micropython-wasm/,
// the browser edition's assets (#8559: the page gives it to the System's worker, whose Blob address resolves no path)
let wasmBase = assetBase('/vendor/micropython-wasm/', 'micropythonWasm');
/** Where the Worker + Atomics back end's MicroPython is (#8559): the folder's absolute URL, which the page gives the
 *  System's worker. */
export function setEsp32WasmBase(url) { wasmBase = url || null; }
// a Worker running the engine on `sab`, once its MicroPython is loaded: a page's or a worker's (web/js/esp32-worker.js;
// the browser edition's from its embedded text, #8559), else the one setEsp32Spawner gave (Node's worker_threads:
// server/esp32-worker.js)
let spawn = async (sab) => {
  const w = workerFrom('/js/esp32-worker.js', globalThis.SILINX_ESP32_WORKER_SRC);
  await new Promise((ok, fail) => { w.onmessage = ok; w.onerror = e => fail(new Error(e.message || 'its Worker did not start')); w.postMessage({ sab, base: wasmBase }); });
  return { terminate: () => w.terminate() };
};
/** Where an ESP32 node's engine runs in Node: `fn(sab)` -> { terminate } once its MicroPython is loaded. */
export function setEsp32Spawner(fn) { spawn = fn; }

// Silinx's MicroPython build for JSPI (scripts/micropython-wasm/): where this side loads it from (its module's exports
// and the .wasm's URL); none: the Worker + Atomics back end only
// (a computed address: the bundlers leave it to the page; its folder the page's, given to the System's worker, #7784)
let jspiBase = micropythonJspiBase();
/** Where a page's or a worker's JSPI build is (#7784): the folder's absolute URL, which the page gives the System's worker
 *  (a Blob's address resolves no path). */
export function setEsp32JspiBase(url) { jspiBase = url || null; }
let jspiLoad = typeof window !== 'undefined' || globalThis.WorkerGlobalScope
  ? async () => {
    if (!jspiBase) throw new Error('no address of it here');
    return { ...(await import(new URL('micropython.mjs', jspiBase).href)), url: new URL('micropython.wasm', jspiBase).href };
  }
  : null;
/** Where an ESP32 node's JSPI build is loaded from in Node: `fn()` -> { loadMicroPython, runPythonSuspending, url }. */
export function setEsp32JspiLoader(fn) { jspiLoad = fn; }

/** The back end an ESP32 node runs on here (#5658): 'jspi' where WebAssembly has JSPI (Suspending, promising) and its
 *  build can be loaded, else 'worker'; `forced` ('worker', 'jspi') chooses (a test, a diagnosis). */
export function esp32Backend(g = globalThis, forced = null) {
  if (forced === 'worker' || forced === 'jspi') return forced;
  return typeof g.WebAssembly?.Suspending === 'function' && typeof g.WebAssembly?.promising === 'function' && jspiLoad ? 'jspi' : 'worker';
}

/** Why an ESP32 node cannot run here (its Worker + Atomics back end needs SharedArrayBuffer: the page cross-origin
 *  isolated; `node`: in Node, always), or null. */
export function esp32Problem(g = globalThis, node = isNode) {
  if (typeof g.SharedArrayBuffer === 'function' && (node || g.crossOriginIsolated)) return null;
  return `an ESP32 node runs in a page cross-origin isolated: ${isolationProblem(g) ?? 'no SharedArrayBuffer here'}`;
}

/** The engines of the ESP32 nodes `ids` made, each its MicroPython loaded (before the System's run is built), on the
 *  back end esp32Backend chooses (`backend`: forced). */
export async function prepareEsp32(ids, { backend = null } = {}) {
  let which = esp32Backend(globalThis, backend), note = null;
  const drop = () => { for (const id of ids) { workers.get(id)?.terminate?.(); workers.delete(id); } };   // (one made for a run that was not built)
  drop();
  if (which === 'jspi') {
    try {
      const engines = await Promise.all(ids.map(() => esp32JspiEngine({ load: jspiLoad })));
      ids.forEach((id, i) => workers.set(id, { jspi: engines[i] }));
      return;
    } catch (e) {
      // (its build not loaded, JSPI not forced: the Worker + Atomics back end, said so, #7784)
      if (backend === 'jspi') throw e;
      note = `Silinx's MicroPython build for JSPI not loaded (${e.message})`;
      which = 'worker';
    }
  }
  const why = esp32Problem();
  if (why) throw new Error(note ? `${note}; ${why}` : why);
  await Promise.all(ids.map(async id => {
    const sab = esp32Buffer();
    workers.set(id, { sab, ...(await spawn(sab)), ...(note ? { note } : {}) });
  }));
}

/** What the console says of an ESP32 node's back end (#5658): the same run on both; `b` its back end ('jspi', 'worker'),
 *  or another board's on this engine { backend, name } (a Pico 2's, #6644), with its `note` (#7784: its JSPI build not
 *  loaded). */
export function esp32EngineText(id, b) {
  const { backend, name = 'ESP32', note = null } = typeof b === 'string' ? { backend: b } : b ?? {};
  return `${name} ${id}: MicroPython ${backend === 'jspi' ? 'on this thread (JSPI)' : 'in a Worker (Atomics)'}${note ? `: ${note}` : ''}`;
}

/** The back ends of a run's MicroPython nodes: { id: 'jspi' | 'worker' } (an ESP32's), { id: { backend, name } } (another
 *  board's, its name the board's less "Raspberry Pi ": Pico 2, #6644); `note`: why a node is in a Worker where JSPI is
 *  (#7784). */
export const esp32Engines = sim => Object.fromEntries([...sim.nodes].map(([id, a]) => [id, engineOf(a)]).filter(([, a]) => a instanceof Esp32Node)
  .map(([id, a]) => [id, !a.board.port && !a.fallback ? a.backend : { backend: a.backend, ...(a.board.port ? { name: a.board.name.replace(/^Raspberry Pi /, '') } : {}), ...(a.fallback ? { note: a.fallback } : {}) }]));


/** What the behavioural ESP32 models and what it does not (the node contract's fidelity notes, #5499). */
export const ESP32_FIDELITY = [
  { kind: 'models', text: 'an ESP32 DevKitC in MicroPython, behavioural: MicroPython\'s WebAssembly port runs the program with Silinx\'s machine (Pin, UART, Timer, PWM, ADC, SPI, I2C) and time; each line of Python 1 µs, a sleep its time' },
  { kind: 'approximates', text: 'the timing of the program (a line\'s time, not the Xtensa\'s), a UART\'s, a PWM\'s, SPI\'s and I²C\'s pins as their waveforms at the program\'s rates, a Timer\'s callback between two lines (its own lines untimed), an ADC\'s reading its pin\'s logic level (0 or full scale)' },
  { kind: 'omits', text: 'interrupts (Pin.irq), analog voltages, SPI and I²C peripheral modes, Wi-Fi but through the bench\'s network cables, the real firmware' },
];

/** The same of an ESP8266's (#10123). */
export const ESP8266_FIDELITY = [
  { kind: 'models', text: 'an ESP8266 in MicroPython, behavioural: MicroPython\'s WebAssembly port runs the program with Silinx\'s machine, its esp8266 port\'s (Pin, UART, Timer, one PWM frequency for all pins, ADC(0), SPI(1), I2C in software), and time; each line of Python 1 µs, a sleep its time' },
  { kind: 'approximates', text: 'the timing of the program (a line\'s time, not the chip\'s, at 80 or 160 MHz alike), a UART\'s, a PWM\'s, SPI\'s and I²C\'s pins as their waveforms at the program\'s rates, its console on no pin (the board\'s is on TX and RX)' },
  { kind: 'omits', text: 'interrupts (Pin.irq), its watchdog\'s reset of a program that never waits, deep sleep, its memory\'s limit, how it starts by GPIO0, GPIO2 and GPIO15 (Check says of a circuit that holds one at the wrong level), Wi-Fi but through the bench\'s network cables, the real firmware' },
];

/** What the behavioural Arduino Nano 33 BLE Rev2 (#10124) models and what it does not. */
export const NRF52840_FIDELITY = [
  { kind: 'models', text: 'an Arduino Nano 33 BLE Rev2 in MicroPython, behavioural: MicroPython\'s WebAssembly port runs the program with Silinx\'s machine, its nrf port\'s (Pin, UART(0), Timer(1) to Timer(4), four PWM devices, the 8-bit ADC, SPI, I2C), and time; each line of Python 1 µs, a sleep its time' },
  { kind: 'approximates', text: 'the timing of the program (a line\'s time, not the nRF52840\'s), a UART\'s, a PWM\'s, SPI\'s and I²C\'s pins as their waveforms at the program\'s rates, a Timer\'s callback between two lines of the program, its console its USB\'s' },
  { kind: 'omits', text: 'its radio (Bluetooth), interrupts (Pin.irq), its temperature and battery readings, RTCounter, sleep, the real firmware (its Cortex-M4 not run), Arduino sketches and C' },
];
// (the notes of a board's MicroPython port, the ESP32's when it has none of its own)
const PORT_FIDELITY = { esp8266: ESP8266_FIDELITY, nrf: NRF52840_FIDELITY };

export class Esp32Node {
  // (its board's engine, and its MicroPython's modules and pins' names: a micro:bit's its own, core/bench-sim-nrf52.js)
  static arch = 'esp32';
  static port = 'esp32';
  static prefix = 'GPIO';

  /** id: the node's (its Worker, made by prepareEsp32); board: the ESP32 DevKitC; program: { name, data } (a .py);
   *  files: its folder's other files ([{ name (in the folder), data }]), on its file system before the program (#6098);
   *  network: its network link's pins too (net_tx, net_rx: Silinx's network and umqtt.simple in its sys.modules first,
   *  its frames on its console, the Pico W's, #9038). */
  constructor({ id, board = 'esp32-devkitc', program, files = [], network = false }) {
    const b = mcuBoard(board);
    if (!MICROPYTHON_ARCHS.includes(b?.arch)) throw new Error(`no ESP32 board '${board}'`);
    const w = workers.get(id);
    if (!w) throw new Error(`${id}: its MicroPython not started (prepareEsp32 first)`);
    workers.delete(id);
    this.worker = w;
    this.backend = w.jspi ? 'jspi' : 'worker';
    this.fallback = w.note ?? null;   // (why not on JSPI where it would be: its build not loaded, #7784)
    this.async = !!w.jspi;   // (its advanceTo a promise: the scheduler's runAsync)
    this.link = w.jspi ?? hostLink(w.sab);
    this.board = b;
    this.chip = boardChip(b);   // (its chip's MicroPython: its GPIOs, buses and their default pins, #6645)
    this.fidelity = PORT_FIDELITY[b.port] ?? ESP32_FIDELITY;   // (the node contract's notes, #5499; a Pico 2's its own: core/bench-sim-rp2350.js)
    this.prefix = b.pinPrefix ?? 'GPIO';   // (its pins' names, the engine's too: GPIO<n>, a Pico 2's GP<n>, #6644)
    this.port = b.port ?? 'esp32';         // (its MicroPython port's machine: esp32, a Pico 2's rp2)
    this.pins = b.pins;
    this.network = !!network;
    this.inputs = [...this.pins, ...(this.network ? ['net_rx'] : []), ...adcPins({ kind: 'mcu', board: this.board.id }).map(analogPin)];   // (its ADC's pins' voltages, #9268)
    this.outputs = [...this.pins, ...(this.network ? ['net_tx'] : [])];
    this.netOut = null;
    this.netIn = null;
    this.frame = null;           // (a network frame being read off its console)
    this.now = 0;
    this.out = [];
    this.queue = [];
    this.log = [];
    this.logN = 0;
    this.finished = null;
    this.inVals = new Map(this.pins.map(p => [p, null]));
    this.drive = new Map();      // (a pin the program drives: its value)
    this.last = new Map(this.pins.map(p => [p, null]));
    this.uarts = new Map();      // (id -> { tx, rx, baud, frame, decoder, bits: [{ t, value }], end })
    this.buses = new Esp32Buses(this);   // (its PWM, SPI and I²C pins)
    this.pending = [];           // (the inputs since the last window)
    this.vars = program?.vars ?? [];   // (its program's variables, #7070: core/micropython-vars.js; watched: watchVars)
    this.onVar = null;
    this.received = [];          // (its REPL's console)
    this.program = String(program?.data ?? '');
    this.name = String(program?.name ?? 'main.py').split('/').pop();
    this.files = (files ?? []).map(f => ({ name: f.name, data: typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data) }));
    this.started = false;
    this.engineAt = 0;           // (its engine's time at its last answer)
    this.ended = false;          // (its program ended: its REPL's)
    // (its debugger, #6619: its program's breakpoints' lines, the command to send its engine, its stop)
    this.path = String(program?.name ?? '');
    this.breaks = [...new Set((program?.breaks ?? []).map(Number))];
    this.debugIn = null;
    this.halted = false;
    this.hit = null;
    this.stopState = null;
    if (!/\.py$/i.test(String(program?.name ?? ''))) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: `its program ${program?.name ?? '(none)'} is not a .py` }); }
  }

  /** A pin's value now: as the program drives it, else as it was set. */
  value(name) {
    if (name === 'net_tx' && this.network) return this.netOut;
    if (name === 'net_rx' && this.network) return this.netIn;
    const P = String(name).toUpperCase();
    if (!this.inVals.has(P)) throw new Error(`no pin '${name}'`);
    return this.levelOf(P, this.now) ?? this.inVals.get(P);
  }

  /** What the program itself drives on a pin now: null for an input, a pull or an I²C line (a short over a cable, #10305:
   *  core/bench-sim.js). */
  strong(name) {
    const P = String(name).toUpperCase();
    return !this.inVals.has(P) || this.buses.openDrain(P) ? null : this.levelOf(P, this.now);
  }

  // what the program drives on a pin at t (a UART's TX: its frames), or null
  levelOf(P, t) {
    if (this.buses.drives(P)) return this.buses.levelOf(P, t);
    for (const u of this.uarts.values()) if (u.tx === P) return lineLevelAt(u.bits, t, u.level);
    return this.drive.has(P) ? this.drive.get(P) : null;
  }

  /** An input pin's value from now on; a UART's RX sampled into bytes. */
  setPin(name, value) {
    // (a message from its network link: typed to its console as a frame, read by its umqtt.simple, #9038)
    if (name === 'net_rx' && this.network) {
      if (value && typeof value === 'object' && value !== this.netIn && !this.ended) this.pending.push({ repl: frameText(value).slice(0, -1), eol: true, t: this.now });
      this.netIn = value;
      return;
    }
    // (a pin's voltage, #9268: its ADC's, read by the program's ADC; null: its level's again)
    if (isAnalogPin(name)) { this.pending.push({ volts: pinOfAnalog(name), t: this.now, value: value == null ? null : Number(value) }); return; }
    const P = String(name).toUpperCase();
    if (!this.inVals.has(P)) throw new Error(`'${name}' is not a pin of the ${this.board.name}`);
    const v = value == null ? null : Number(value) ? 1 : 0;
    this.inVals.set(P, v);
    this.buses.got(P, this.now, v);
    const u = [...this.uarts.values()].find(x => x.rx === P);
    if (u) u.decoder.feed([this.now, v ?? 1]);
    else this.pending.push({ pin: P, t: this.now, value: v });
  }

  /** A line typed to its REPL (run once the program ended). */
  send(bytes) {
    // (each line with whether its end was typed: a Pico 2's sys.stdin reads it a character at a time, #6644)
    for (const m of new TextDecoder().decode(Uint8Array.from(bytes)).matchAll(/([^\r\n]+)(\r?\n)?/g)) this.pending.push({ repl: m[1], ...(m[2] ? { eol: true } : {}), t: this.now });
  }

  at(t, fn) {
    let i = this.queue.length;
    while (i && this.queue[i - 1].t > t) i--;
    this.queue.splice(i, 0, { t: Math.max(t, this.now), fn });
  }

  /** Its pins' strengths never told (core/bench-sim.js, #10395): none changes. */
  pinsStamp() { return 0; }

  // (a bus step's end too: its result read at its time)
  nextEventTime() { return Math.min(this.queue.length ? this.queue[0].t : Infinity, this.buses.next()); }

  // a UART the program set up: its pins (its defaults when none), its frame, its receiver
  uartInit(e) {
    // (its pins, or its chip's defaults in MicroPython's port: UART(n) with no tx nor rx)
    const d = this.chip.uart[e.id] ?? [], tx = `${this.prefix}${e.tx >= 0 ? e.tx : d[0]}`, rxn = e.rx >= 0 ? e.rx : d[1], rx = rxn == null ? null : `${this.prefix}${rxn}`;   // (no RX: an ESP8266's UART(1), #10123)
    const frame = `${e.bits}${e.parity < 0 ? 'N' : e.parity ? 'O' : 'E'}${e.stop}`;
    const u = { id: e.id, tx, rx, baud: e.baud, frame, level: 1, bits: [], end: 0, decoder: new UartLinkDecoder({ baud: e.baud, frame }) };
    u.decoder.feed([e.t, this.inVals.get(rx) ?? 1]);
    this.uarts.set(e.id, u);
    this.drive.delete(tx);
    if (this.last.get(tx) !== 1) { this.last.set(tx, 1); this.out.push({ pin: tx, t: Math.max(e.t, this.now), value: 1 }); }
  }

  // bytes the program wrote: their frames on the UART's TX from their time (after the one being sent)
  transmit(e) {
    const u = this.uarts.get(e.id);
    if (!u) { this.log.push({ kind: 'warning', time: e.t, text: `UART(${e.id}).write before its init` }); return; }
    const bit = 1e12 / u.baud, f = parseFrame(u.frame);
    let t = Math.max(e.t, u.end);
    for (const byte of e.bytes) for (const v of uartFrameBits(byte, f)) { u.bits.push({ t, value: v }); t += bit; }
    u.end = t;
  }

  // what the engine said the program did up to its time
  took(out) {
    for (const e of out) {
      if (e.kind === 'pin') {
        this.buses.release(e.pin);
        this.drive.set(e.pin, e.value);
        if (e.value !== this.last.get(e.pin)) { this.last.set(e.pin, e.value); this.out.push({ pin: e.pin, t: e.t, value: e.value }); }
      } else if (e.kind === 'mode') {
        if (!e.out && this.drive.has(e.pin)) { this.drive.delete(e.pin); if (this.last.get(e.pin) !== null) { this.last.set(e.pin, null); this.out.push({ pin: e.pin, t: e.t, value: null }); } }
      } else if (e.kind === 'uart') this.uartInit(e);
      else if (e.kind === 'end') this.ended = true;
      else if (e.kind === 'stop') this.stopped(e);
      else if (e.kind === 'var') this.onVar?.(e.name, e.t, pyVarValue(e.value, this.varBits.get(e.name) ?? 32));
      else if (['pwm', 'spi-init', 'spi', 'i2c-init', 'i2c'].includes(e.kind)) this.buses.took(e);
      else if (e.kind === 'tx') this.transmit(e);
      else if (e.kind === 'console') for (const byte of e.bytes) { if (this.network && (this.frame || byte === FRAME_START)) this.frameByte(byte, e.t); else this.received.push({ t: e.t, byte }); }
      else if (e.kind === 'error') { const text = e.text.trim().split(/\r?\n/).filter(Boolean).join(' | '); this.log.push({ kind: 'error', time: e.t, text: `its program: ${text}` }); for (const byte of new TextEncoder().encode(`${e.text.trim()}\n`)) this.received.push({ t: e.t, byte }); }
    }
  }

  // the command to its engine for a run to t: its events up to t, its inputs (its UARTs' bytes received up to t, to the
  // program at their stop bit); null when it has stopped
  commandTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    while (this.queue.length && this.queue[0].t <= t) { const e = this.queue.shift(); this.now = e.t; e.fn(this); }
    if (this.finished) return null;
    this.pending.push(...this.buses.due(t));
    const inputs = this.pending.splice(0);
    for (const u of this.uarts.values()) { u.decoder.flush(t); for (const r of u.decoder.take()) { if (r.error) this.log.push({ kind: 'warning', time: r.t, text: `UART(${u.id}) RX: a ${r.error} error at ${u.baud} baud` }); else inputs.push({ uart: u.id, t: r.t + (1 + Number(u.frame[0]) + (u.frame[1] === 'N' ? 0 : 1)) * 1e12 / u.baud, byte: r.byte }); } }
    const cmd = { inputs, from: this.now, ...(this.started ? {} : { program: this.program, name: this.name, files: this.files, breaks: this.breaks, chip: this.chip, prefix: this.prefix, port: this.port, ...(this.network ? { network: true } : {}), ...(this.onVar ? { watch: this.vars.map(v => v.name) } : {}) }), ...(this.debugIn ? { debug: this.debugIn } : {}) };
    this.debugIn = null;
    this.started = true;
    return cmd;
  }

  // a byte of a network frame (RS, its JSON, LF): the message on net_tx at its time, once whole (the Pico W's, #9038)
  frameByte(byte, t) {
    if (byte === FRAME_START) { this.frame = []; return; }
    if (byte !== FRAME_END) { this.frame.push(byte); return; }
    const text = new TextDecoder().decode(Uint8Array.from(this.frame));
    this.frame = null;
    let m;
    try { m = JSON.parse(text); } catch { this.log.push({ kind: 'warning', time: t, text: `its network: a frame that is no message: ${text.slice(0, 80)}` }); return; }
    this.netOut = m;
    this.out.push({ pin: 'net_tx', t, value: m });
  }

  // its engine stopped answering: the node stopped, said
  failed(t, e) { this.finished = 'error'; this.log.push({ kind: 'error', time: t, text: e.message }); return this.out.splice(0); }

  advanceTo(t) {
    const cmd = this.commandTo(t);
    // (its engine already past t, waiting for a later time (a sleep, a bus step), or its program ended and nothing
    // came: nothing to ask it, its inputs kept for the next command, which applies them at their times; the same run,
    // without a round trip a window)
    if (cmd && !cmd.program && !cmd.debug && (this.engineAt >= t || (this.ended && !cmd.inputs.length))) { this.pending.unshift(...cmd.inputs); return this.async ? Promise.resolve(this.reached(t, null)) : this.reached(t, null); }
    if (this.async) return cmd ? this.link.command(t, cmd).then(r => this.reached(t, r), e => this.failed(t, e)) : Promise.resolve(this.reached(t, null));
    if (cmd) { let r; try { r = this.link.command(t, cmd); } catch (e) { return this.failed(t, e); } return this.reached(t, r); }
    return this.reached(t, null);
  }

  // what its engine did up to t taken: its pins' changes up to t
  reached(t, r) {
    if (r) { this.engineAt = r.vt; this.took(r.out); }
    this.now = t;
    // (the UARTs' TX frames' bits up to t)
    for (const u of this.uarts.values()) while (u.bits.length && u.bits[0].t <= t) {
      const b = u.bits.shift();
      u.level = b.value;
      if (b.value !== this.last.get(u.tx)) { this.last.set(u.tx, b.value); this.out.push({ pin: u.tx, t: b.t, value: b.value }); }
    }
    this.buses.emit(t, (pin, at, value) => { if (value !== this.last.get(pin)) { this.last.set(pin, value); this.out.push({ pin, t: at, value }); } });
    return this.out.splice(0).sort((a, b) => a.t - b.t);
  }

  /** Its variables' changes from its start (a Simulate run's waves, #7070): `on(name, t, value)` each, as its program's
   *  trace says them (core/esp32-python.js: after each line, at its time; null unknown, not an int); its program's lines
   *  1 µs each, watched or not, so the run is the same. Before its start only. */
  watchVars(on) {
    if (this.started || !this.vars.length) return;
    this.onVar = on;
    this.varBits = new Map(this.vars.map(v => [v.name, v.bits ?? v.size * 8]));
  }

  messages() { return this.log.slice(this.logN, (this.logN = this.log.length)); }

  // its program stopped (#6619): at a breakpoint, a step's end, Pause; its frames ('name:line', the innermost first) and
  // its globals ('name=repr')
  stopped(e) {
    const top = this.name.replace(/\.py$/i, '');
    const stack = e.stack ? e.stack.split('\x1e').map(f => { const i = f.lastIndexOf(':'), name = f.slice(0, i); return { routine: name === '<module>' ? top : name, file: this.path, line: Number(f.slice(i + 1)), pc: 0 }; }) : [];
    const vars = e.globals ? e.globals.split('\x1e').map(g => { const i = g.indexOf('='); return { name: g.slice(0, i), value: g.slice(i + 1) }; }) : [];
    this.halted = true;
    this.hit = { pc: 0, t: e.t, file: this.path, line: stack[0]?.line ?? null };
    this.stopState = { stack, memory: [], vars };
  }

  /** The stop since the last call ({ pc, t, file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run on after a stop (#6619): `mode` 'continue', 'into', 'over', 'out', 'cursor' (to its program's `line`), `step`
   *  true 'into'; its engine told with its next command. */
  resume({ mode = 'continue', step = false, line = null } = {}) {
    if (!this.halted) return null;
    this.halted = false;
    this.stopState = null;
    this.debugIn = { mode: step ? 'into' : mode, line: line == null ? null : Number(line) };
    return null;
  }

  /** Pause (#6619): its program stopped before its next line. */
  pause() { if (!this.halted) this.debugIn = { pause: true }; }

  /** Whether it can be debugged (a MicroPython program), whether it is now (its breakpoints, a step: narrow windows). */
  debuggable() { return !this.finished && /\.py$/i.test(this.path); }
  debugging() { return this.breaks.length > 0 || !!this.debugIn || this.halted; }

  /** Where it stopped, for the debugger's panels: its call stack and its globals (`vars`), no memory. */
  debugState() { return this.stopState ?? { stack: [], memory: [], vars: [] }; }

  /** Its Worker ended (the run over). */
  dispose() { this.worker.terminate?.(); }
}

