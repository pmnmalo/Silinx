// Silinx - an ESP32 node's MicroPython (#5495; the node's side: core/bench-sim-esp32.js): MicroPython's WebAssembly port
// (MIT) runs the node's program with Silinx's `machine` and `time` (core/esp32-python.js), each line a time (LINE_PS), a
// sleep a time too. The node asks it to run to a time t; it runs the program until its virtual time reaches t, hands over
// what its pins and UARTs did, and waits for the next t. Deterministic: its time is the program's lines and sleeps, never
// the wall clock. Two back ends behind the same program state (Esp32Program), the same results (#5658):
//   - Worker + Atomics (runEsp32Engine): in a Worker of its own, sharing a SharedArrayBuffer with the scheduler's thread
//     (core/esp32-link.js), blocked (Atomics.wait) between the windows; MicroPython's npm build (its settrace one);
//   - JSPI (esp32JspiEngine): on the scheduler's own thread, Silinx's MicroPython build (scripts/micropython-wasm/: its
//     silinx_jspi.wait() suspends the program until the next command), each command a promise.
//
//   await runEsp32Engine({ sab, load });               // in its Worker; load(): MicroPython's loadMicroPython and .wasm
//   const e = await esp32JspiEngine({ load });  await e.command(t, { inputs, program, name }) -> { vt, out }
//
// Isomorphic ES module, no DOM.
import { LINE_PS, esp32Prelude } from './esp32-python.js';
import { mailbox } from './esp32-link.js';
import { spiTime, i2cStep, halfOf } from './esp32-buses.js';
import { guardJsFfi, guardedTables, assertGuarded, jsBridge } from './micropython-guard.js';
import { MicrobitInputs } from './microbit-sense.js';
import { soundSteps } from './microbit-audio.js';
import { sayMissingModule } from './micropython-missing.js';

// a traceback as the program's: the prelude's frames left out, the program named by its file
const programTrace = (text, name = 'main.py') => text.split('\n').filter(l => !/File "<stdin>"/.test(l)).join('\n').replaceAll('File "<string>"', `File "${name}"`);
const bytesOf = text => [...new TextEncoder().encode(text)];
// (bytes handed to the program as a string: it holds no JavaScript object, #6323)
const hexOf = a => a.map(b => (b & 255).toString(16).padStart(2, '0')).join('');

/** What a program did and has to do, between the scheduler's commands: its time, what it said, its inputs. */
class Esp32Program {
  constructor() {
    this.vt = 0;
    this.target = 0;
    this.out = [];
    this.pins = new Map();
    this.pulls = new Map();
    this.volts = new Map();     // (its ADC pins' voltages, #9268: a circuit's)
    this.outs = new Map();      // (an output pin's mode and level: { drain, value }, #5881)
    this.pending = [];
    this.rx = new Map();
    this.repl = [];
    this.name = 'main.py';
    this.port = 'esp32';
    this.prefix = 'GPIO';       // (its pins' names: GPIO<n>, a Pico 2's GP<n>, #6644: the first command's)
    this.spis = new Map();      // (an SPI bus's set-up, its transfers' times)
    this.i2cs = new Map();      // (an I²C bus's: { freq, held })
    this.buses = new Map();     // (a bus step's result: 'spi1' -> its words, 'i2c0' -> an ACK or a byte)
    this.busEnd = 0;            // (the last bus step's end)
    // (its debugger, #6619: its breakpoints' lines, its step, whether it is stopped, its depth there)
    this.dbg = { breaks: new Set(), mode: null, halted: false, depth: 0 };
    this.watch = [];            // (its variables watched, #7070: their names, the first command's)
    this.prefix = 'GPIO';       // (its pins' names: an ESP32's GPIO0…, a micro:bit's P0…, #6646)
    this.falls = new Map();     // (a pin's falling edges counted: a micro:bit's button presses, #6646)
    // (a micro:bit's sensors, microphone and radio, core/microbit-sense.js, #6646's phases 2 and 3)
    this.mb = new MicrobitInputs();
  }

  // (what it prints, its bytes of one time together)
  say(b) { const last = this.out.at(-1); if (last?.kind === 'console' && last.t === this.vt) last.bytes.push(...b); else this.out.push({ kind: 'console', t: this.vt, bytes: [...b] }); }

  // (inputs at their times: applied once the program's time passes them)
  take() {
    while (this.pending.length && this.pending[0].t <= this.vt) {
      const e = this.pending.shift();
      if (e.pin != null) {
        const n = String(e.pin).startsWith(this.prefix) ? Number(String(e.pin).slice(this.prefix.length)) : -1;   // (an ESP8266's A0: no GPIO)
        if (e.value === 0 && this.levelOf(e.pin, n) === 1) this.falls.set(n, (this.falls.get(n) ?? 0) + 1);
        this.pins.set(e.pin, e.value);
      }
      else if (e.volts != null) this.volts.set(e.volts, e.value);   // (a pin's voltage, #9268)
      else if (e.uart != null) (this.rx.get(e.uart) ?? this.rx.set(e.uart, []).get(e.uart)).push(e.byte);
      else if (e.repl != null) this.repl.push(e.eol ? `${e.repl}\n` : e.repl);
      else if (e.sense != null || e.radio != null) this.mb.apply(e, Math.floor(this.vt / 1e6));
      else if (e.bus != null) this.buses.set(e.bus, e.value);
    }
  }

  /** A command of the scheduler's: its inputs, the time to reach. */
  accept(t, cmd) {
    this.target = t;
    this.from = cmd.from ?? this.from ?? 0;   // (the scheduler's time when it gave the command: its inputs' latest)
    this.pending.push(...(cmd.inputs ?? []));
    this.pending.sort((a, b) => a.t - b.t);
    if (cmd.name) this.name = cmd.name;
    if (cmd.port) this.port = cmd.port;
    if (cmd.prefix) this.prefix = cmd.prefix;
    if (cmd.breaks) this.dbg.breaks = new Set(cmd.breaks);
    if (cmd.watch) this.watch = cmd.watch.map(String);
    if (cmd.debug) this.debugged(cmd.debug);
  }

  // a debugger's command (#6619): Pause ({ pause: true }: before its next line), or on from a stop ({ mode: 'continue',
  // 'into', 'over', 'out', 'cursor' with its line })
  debugged(d) {
    const g = this.dbg;
    if (d.pause) { if (!g.halted) g.mode = { kind: 'pause' }; return; }
    if (!g.halted) return;
    g.halted = false;
    g.mode = d.mode === 'continue' || !d.mode ? null : { kind: d.mode, depth: g.depth, line: d.line ?? null };
  }

  // whether the program stops before its line `line` (its frames' depth `depth`): a breakpoint, a step's end
  stopsAt(line, depth) {
    const g = this.dbg, m = g.mode;
    if (m?.kind === 'pause' || g.breaks.has(line)) return true;
    if (!m) return false;
    if (m.kind === 'cursor') return line === m.line;
    return m.kind === 'into' || (m.kind === 'over' && depth <= m.depth) || (m.kind === 'out' && depth < m.depth);
  }

  /** What the program did since the last answer, at its time. */
  answer() { const a = { vt: this.vt, out: this.out }; this.out = []; return a; }

  // (time passed: whether the program has to wait for the scheduler)
  advance(dt) { this.vt += dt; this.take(); return this.vt >= this.target; }
  level(n) { this.take(); return this.levelOf(`${this.prefix}${n}`, n); }
  levelOf(name, n) { const v = this.pins.get(name); return v == null ? (this.pulls.get(n) ?? 0) : v; }

  /** The module _silinx (`pause`: the Worker's wait, blocking); what it returns a number, a boolean, a string or null,
   *  never an object (core/micropython-guard.js keeps the program from any other, #6323). */
  bridge(pause) {
    const p = this;
    return {
      line: () => p.advance(LINE_PS),
      // (its debugger, #6619: whether a line is checked, whether it stops there, its stop: its frames and globals)
      debugging: () => p.dbg.breaks.size > 0 || !!p.dbg.mode,
      at: (line, depth) => { p.dbg.depth = depth; return p.stopsAt(line, depth); },
      stop: (stack, globals) => {
        p.dbg.mode = null; p.dbg.halted = true;
        p.out.push({ kind: 'stop', t: p.vt, stack: String(stack), globals: String(globals) });
      },
      // (its variables, #7070: the names watched; a change, its value's decimal text ('' none, not an int), now)
      watched: () => p.watch.join(','),
      var: (name, value) => { p.out.push({ kind: 'var', t: p.vt, name: String(name), value: String(value) }); },
      sleep_us: us => p.advance(Math.max(0, Number(us)) * 1e6),
      pause,
      ticks_us: () => Math.floor(p.vt / 1e6),
      now_us: () => p.vt / 1e6,
      // (the program waits for the node now: a bus step's result not there yet)
      hold: () => { p.target = p.vt; },
      pwm: (n, freq, duty) => p.out.push({ kind: 'pwm', t: p.vt, pin: `${p.prefix}${n}`, freq, duty }),
      // (a pin's number, or its name where it is no GPIO: an ESP8266's A0, #10123)
      adc: n => (typeof n === 'string' ? (p.take(), p.pins.get(n) ?? 0) : p.level(n)),
      // (a pin's voltage, #9268: a circuit's, its voltage pin's; none, -1e9)
      adcv: n => { p.take(); const v = p.volts.get(typeof n === 'string' ? n : `${p.prefix}${n}`); return v == null ? -1e9 : v; },
      // (a micro:bit's display, #6646: its 25 LEDs' brightness, 0 to 9, row after row; a pin's falling edges so far)
      display: levels => p.out.push({ kind: 'display', t: p.vt, levels: String(levels) }),
      falls: n => { p.take(); return p.falls.get(n) ?? 0; },
      // (a micro:bit's sensors, microphone and radio, #6646: core/microbit-sense.js; its speaker's tone, Hz (0: none),
      // and a radio's config and packet sent, phase 3)
      ...p.mb.bridge(() => p.take()),
      tone: hz => p.out.push({ kind: 'tone', t: p.vt, hz: Number(hz) }),
      // (its audio's sounds, #7098: their tones, and the sound playing now by its name, '' none)
      sound_steps: spec => soundSteps(String(spec)),
      sound: name => p.out.push({ kind: 'sound', t: p.vt, name: String(name) }),
      radio_config: (channel, group, address, rate, power) => p.out.push({ kind: 'radio-config', t: p.vt, channel, group, address, rate, power }),
      radio_send: hex => p.out.push({ kind: 'radio', t: p.vt, hex: String(hex) }),
      spi_init: (key, sck, mosi, miso, baud, polarity, phase, bits, lsb) => { p.spis.set(key, { baud, bits }); p.out.push({ kind: 'spi-init', t: p.vt, key, sck, mosi, miso, baud, polarity, phase, bits, lsb }); },
      spi_xfer: (key, bytes) => { const w = [...bytes]; p.busEnd = p.vt + spiTime(p.spis.get(key), w.length); p.out.push({ kind: 'spi', t: p.vt, key, bytes: w }); },
      i2c_init: (key, scl, sda, freq) => { p.i2cs.set(key, { freq, held: false }); p.out.push({ kind: 'i2c-init', t: p.vt, key, scl, sda, freq }); },
      i2c_op: (key, op, arg) => {
        const c = p.i2cs.get(key);
        p.busEnd = p.vt + i2cStep(op, arg, c.held).end * halfOf(c.freq);
        c.held = op !== 'stop';
        p.out.push({ kind: 'i2c', t: p.vt, key, op, arg });
      },
      bus_wait: () => p.advance(Math.max(0, p.busEnd - p.vt)),
      bus_ready: key => { p.take(); return p.buses.has(key); },
      bus_take: key => { const v = p.buses.get(key); p.buses.delete(key); return Array.isArray(v) ? hexOf(v) : v; },
      pin_mode: (n, mode, pull) => {
        p.pulls.set(n, pull === 2 ? 1 : 0);
        if (mode === 3 || mode === 7) p.outs.set(n, { drain: mode === 7, value: p.outs.get(n)?.value ?? 0 }); else if (mode !== -1) p.outs.delete(n);
        p.out.push({ kind: 'mode', t: p.vt, pin: `${p.prefix}${n}`, out: mode === 3 || mode === 7 });
      },
      pin_set: (n, v) => { const o = p.outs.get(n); if (o) o.value = v; p.out.push({ kind: 'pin', t: p.vt, pin: `${p.prefix}${n}`, value: v }); },
      // (an output reads back the level it drives, as on the board; an open drain's released 1 the line's, #5881)
      pin_get: n => { const o = p.outs.get(n); return o && !(o.drain && o.value) ? o.value : p.level(n); },
      // (a line typed to its console while the program runs, for input(); null: none yet, #5884)
      console_line: () => { p.take(); return p.repl.length ? p.repl.shift().replace(/\n$/, '') : null; },
      // (the same with its end, when typed: a Pico 2's sys.stdin, #6644)
      console_raw: () => { p.take(); return p.repl.length ? p.repl.shift() : null; },
      uart_init: (id, baud, bits, parity, stop, tx, rx) => p.out.push({ kind: 'uart', t: p.vt, id, baud, bits, parity, stop, tx, rx }),
      uart_write: (id, bytes) => p.out.push({ kind: 'tx', t: p.vt, id, bytes: [...bytes] }),
      uart_any: id => { p.take(); return p.rx.get(id)?.length ?? 0; },
      uart_read: (id, n) => { p.take(); const q = p.rx.get(id) ?? []; return hexOf(q.splice(0, n < 0 ? q.length : n)); },
      uart_readline: id => { p.take(); const q = p.rx.get(id) ?? [], k = q.indexOf(10); return hexOf(q.splice(0, k < 0 ? q.length : k + 1)); },
    };
  }

  /** The program ended (an error: its traceback). */
  ended(e) {
    if (e !== undefined) this.out.push({ kind: 'error', t: this.vt, text: sayMissingModule(programTrace(String(e?.message ?? e), this.name), this.port) });
    this.out.push({ kind: 'end', t: this.vt });
  }

  /** The program ended: a line typed to its REPL run as it comes (`run`: MicroPython's runPython), its time the
   *  scheduler's. */
  idle(run) {
    // (its time the scheduler's: its inputs, the lines typed, all applied at their times)
    this.vt = Math.max(this.vt, this.from);
    this.take();
    while (this.repl.length) {
      const line = this.repl.shift().replace(/\n$/, '');
      this.out.push({ kind: 'console', t: this.vt, bytes: bytesOf(`>>> ${line}\n`) });
      try { const r = run(line); if (r !== undefined && r !== null) this.out.push({ kind: 'console', t: this.vt, bytes: bytesOf(`${r}\n`) }); } catch (e) { this.out.push({ kind: 'console', t: this.vt, bytes: bytesOf(`${String(e?.message ?? e).trim()}\n`) }); }
    }
    this.vt = Math.max(this.vt, this.target);
  }
}

// MicroPython loaded for a program, what it prints the program's; its JavaScript bridge guarded first: the program reaches
// its node's _silinx only (#6323)
// (fail closed: a MicroPython whose load did not go through the guard runs no program, assertGuarded)
const loadFor = async (p, { loadMicroPython, url }) => {
  guardJsFfi();
  const before = guardedTables();
  const mp = await loadMicroPython({ url, linebuffer: false, stdout: b => p.say(b), stderr: b => p.say(b) });
  if (mp._module) globalThis.Module = mp._module;   // (Silinx's JSPI build reads the global Module)
  assertGuarded(mp, before);
  return mp;
};

/** The Worker + Atomics back end: the engine of one node in its Worker, MicroPython loaded (`load`: { loadMicroPython,
 *  url }), `ready()` said, then the program the first command gives run, window after window, until the Worker is
 *  terminated. */
export async function runEsp32Engine({ sab, load, ready = () => {} }) {
  const box = mailbox(sab), p = new Esp32Program();
  const mp = await loadFor(p, await load());
  // (the target reached: what the program did handed over, the next target and inputs awaited)
  const pause = () => { const cmd = box.handOver(p.answer()); p.accept(box.target(), cmd); return cmd; };
  mp.registerJsModule('_silinx', jsBridge(p.bridge(() => { while (p.vt >= p.target || p.dbg.halted) pause(); p.take(); })));
  ready();
  const first = pause();   // (the first command: the program)
  try { mp.runPython(esp32Prelude(first.program ?? '', 'worker', first.files, first.chip, first.port, first.network)); p.ended(); } catch (e) { p.ended(e); }
  for (;;) { p.idle(line => mp.runPython(line)); pause(); }
}

/** The JSPI back end: one node's engine on this thread, MicroPython loaded (`load`: Silinx's build's { loadMicroPython,
 *  runPythonSuspending, url }). command(t, { inputs, program, name }) -> a promise of { vt, out } once the program
 *  reached t (the first command's program started). */
export async function esp32JspiEngine({ load }) {
  const p = new Esp32Program(), lib = await load();
  const mp = await loadFor(p, lib);
  // (MicroPython's JavaScript reads the global Module: this instance's before each call into it)
  const use = () => { globalThis.Module = mp._module; };
  use();
  mp.registerJsModule('_silinx', jsBridge(p.bridge(() => { throw new Error('the JSPI back end waits through silinx_jspi'); })));
  let toHost = null, toEngine = null, state = 'new';
  const reply = () => { const r = toHost; toHost = null; r(p.answer()); };
  // (the program's wait: the target reached, its answer handed over, the next command awaited)
  const wait = async () => {
    while (p.vt >= p.target || p.dbg.halted) { await new Promise(r => { toEngine = r; reply(); }); }
    p.take();
    return 0;
  };
  const idle = () => { use(); p.idle(line => mp.runPython(line)); reply(); };
  return {
    command(t, cmd) {
      return new Promise((res) => {
        p.accept(t, cmd);
        toHost = res;
        if (state === 'new') {
          state = 'running';
          use();
          lib.runPythonSuspending(mp, esp32Prelude(cmd.program ?? '', 'jspi', cmd.files, cmd.chip, cmd.port, cmd.network), wait).then(() => p.ended(), e => p.ended(e)).then(() => { state = 'ended'; idle(); });
        } else if (state === 'running') { const r = toEngine; toEngine = null; r(); } else idle();
      });
    },
  };
}
