// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's Zynq PS (#4689, part 5b of #4688; the scheduler: core/bench-sim.js): the processing system of a Zynq
// board's FPGA node, a node of the run of its own, `<id>_ps`, its program's bare-metal C run by the C interpreter on the
// PS's model (core/zynq-ps-sim.js), behavioural and said so. The interpreter runs in a Worker (core/zynq-ps-engine.js),
// in step with the scheduler through core/esp32-link.js's shared buffer, as an ESP32's MicroPython does: advanceTo(t)
// asks the engine to run to t and blocks until it has, so the run is deterministic. It runs ahead of t (ZynqPsNode.ahead,
// #10198), as nothing the program sees changes but by its reads, at which it waits: what it did ahead comes in pieces, each
// taken, and each read answered, in the window it would be with none run ahead, so that the run is the same. Its pins: its UART's TX (`tx`, the
// bytes the program wrote, in frames of 8N1 at the baud its BRGR and BDIV make) and RX (`rx`, nothing received), and its
// board's PS LEDs on the MIO (the Zybo Z7's LD4), each change at its time. With its node's PS–PL register map (`pl`,
// part 5c, core/bench-ps-pl.js), it is the map's AXI4-Lite slave too, transaction by transaction: a write of the
// program's to M_AXI_GP0's window its register's pins at the write's time (a strobe's <name>_wr high for one clock of
// FCLK0), wired to the module's inputs; a read its register's value: an ro register's the module's outputs as this node
// sees them (their wires' changes up to the window's start), an rw one's as written, a wo one's 0, as the slave reads
// them (core/regmap-axi.js); a word with no register read as 0, written to nothing, said once. Its GPIO's lines over EMIO
// (`emio`, #9245, core/zynq-ps-map.js) are pins of its own, `emio_<line>`, on its board's pins as the PL's top puts them
// (core/zynq-pl-top.js): an output its DATA's bit, one both ways driven while DIRM and OEN are set, else floating (null);
// its inputs read at the program's read, as this node sees them, a floating one 0.
// A function of its program in the PL (`pl.fn`, #9246) is in this node too, core/bench-ps-pl.js's PlFunction: its registers in
// their own window (alone, every other address has no register), its hardware run in the compiled engine to each access's time.
// These pins and registers are PsNode's, whatever runs the program: the compiled one's engine is core/bench-sim-zynq-arm.js's.
// Its engine is made before the run (prepareZynqPs; a SharedArrayBuffer: in Node, or a page cross-origin isolated).
//
//   await prepareZynqPs(['zybo_ps']);
//   const node = new ZynqPsNode({ id: 'zybo_ps', ps: nodePs(n), program: { name: 'zybo/ps/main.c', data } });
//
// Isomorphic ES module, no DOM.
import { esp32Buffer, hostLink } from './esp32-link.js';
import { isolationProblem } from './cross-origin.js';
import { IRQ_PIN, sigPins, PlFunction } from './bench-ps-pl.js';
import { workerFrom } from './worker-assets.js';
import { emioPin } from './zynq-ps-map.js';

const workers = new Map();   // (a node's engine made before its run: { sab, terminate })
const GP0 = 0x40000000, gp0Hex = (off) => `0x${(GP0 + off).toString(16).toUpperCase()}`;   // (M_AXI_GP0's window)
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined' && !globalThis.WorkerGlobalScope;

// a Worker running the engine on `sab`: a page's or a worker's (web/js/zynq-ps-worker.js; the browser edition's from its
// embedded text, #8559), else the one setZynqPsSpawner gave (Node's worker_threads: server/zynq-ps-spawn.js)
let spawn = async (sab) => {
  const w = workerFrom('/js/zynq-ps-worker.js', globalThis.SILINX_ZYNQ_PS_WORKER_SRC);
  await new Promise((ok, fail) => { w.onmessage = ok; w.onerror = (e) => fail(new Error(e.message || 'its Worker did not start')); w.postMessage({ sab }); });
  return { terminate: () => w.terminate() };
};
/** Where a Zynq PS's engine runs in Node: `fn(sab)` -> { terminate } once it waits for its program. */
export function setZynqPsSpawner(fn) { spawn = fn; }

/** Why a Zynq PS cannot run here (its Worker + Atomics needs SharedArrayBuffer: the page cross-origin isolated; in Node,
 *  always), or null. */
export function zynqPsProblem(g = globalThis, node = isNode) {
  if (typeof g.SharedArrayBuffer === 'function' && (node || g.crossOriginIsolated)) return null;
  return `a Zynq's PS runs in a page cross-origin isolated: ${isolationProblem(g) ?? 'no SharedArrayBuffer here'}`;
}

/** The engines of the PS nodes `ids` made (before the System's run is built). */
export async function prepareZynqPs(ids) {
  const why = zynqPsProblem();
  if (why) throw new Error(why);
  await Promise.all(ids.map(async (id) => {
    workers.get(id)?.terminate?.();   // (one made for a run that was not built)
    workers.delete(id);
    const sab = esp32Buffer();
    workers.set(id, { sab, ...(await spawn(sab)) });
  }));
}

/** What the behavioural PS models and what it does not (the node contract's fidelity notes, #5499). */
const PS_FIDELITY = [
  { kind: 'models', text: 'a Zynq\'s processing system, behavioural: Silinx\'s C interpreter runs the program\'s bare-metal C, its memory-mapped registers the PS\'s model\'s (its UART, GPIO banks 0, 2 and 3, M_AXI_GP0\'s window), the PS as Silinx\'s ps7_init sets it up' },
  { kind: 'approximates', text: 'the program\'s timing: each step of the interpreter one clock of the Cortex-A9, not its instructions\' cycles; the UART\'s frames at the baud its registers make; a function in the PL cycle by cycle at FCLK0, the AXI transfers of its registers taking no time' },
  { kind: 'omits', text: 'the ARM instructions, the caches and the DDR, interrupts, the UART\'s receiver, the PS\'s other peripherals (an access to one stops the run, said)' },
];

/** A PS's pins and registers, whatever runs its program: engineTo(t), a subclass's, runs it to t (ps), gives what it did to
 *  took(), and returns why it could not (an Error), or null. */
export class PsNode {
  /** id: the node's (`<fpga id>_ps`); ps: the board's PS (nodePs); fidelity: its engine's notes;
   *  pl: its PS–PL registers, { regs: the map's registers, fclkHz, irq: whether it has an interrupt } (core/bench-ps-pl.js), or null, `fn` its
   *  program's function in the PL's { name, base, regs, node: its hardware's CompiledNode }; emio: its GPIO's lines
   *  over EMIO on its board's pins, [{ line, dir }]. */
  constructor({ id, ps, pl = null, emio = [], fidelity }) {
    this.id = id;
    this.ps = ps;
    this.fidelity = fidelity;
    this.leds = (ps.gpio ?? []).filter((g) => g.dir === 'out');
    // (the slave's registers: the written ones' pins out, a strobe's <name>_wr; the ro ones' in)
    this.pl = pl;
    this.fn = pl?.fn ? new PlFunction(pl.fn, pl.fn.node) : null;
    const regs = pl?.regs ?? [];
    this.regOut = regs.filter((r) => r.access !== 'ro').flatMap((r) => [...sigPins(r.name, r.width), ...(r.strobe ? [`${r.name}_wr`] : [])]);
    this.regIn = regs.filter((r) => r.access === 'ro').flatMap((r) => sigPins(r.name, r.width));
    this.regVal = new Map(regs.filter((r) => r.access !== 'ro').map((r) => [r.name, BigInt(r.reset ?? 0)]));
    this.fclkPs = pl?.fclkHz ? Math.round(1e12 / pl.fclkHz) : null;
    this.emio = new Map(emio.map((x) => [x.line, x.dir]));
    const lines = (not) => emio.filter((x) => x.dir !== not).map((x) => emioPin(x.line));
    this.irqIn = pl?.irq ? [IRQ_PIN] : [];
    this.inVals = new Map([...this.regIn, ...this.irqIn, ...lines('out')].map((p) => [p, 0]));
    this.saidOff = new Set();
    this.inputs = ['rx', ...this.regIn, ...this.irqIn, ...lines('out')];
    this.outputs = ['tx', ...this.leds.map((g) => g.name), ...this.regOut, ...lines('in')];
    this.now = 0;
    this.out = [];
    this.queue = [];
    this.log = [];
    this.logN = 0;
    this.finished = null;
    this.last = new Map([['tx', 1], ...this.leds.map((g) => [g.name, 0]), ...this.regOut.map((p) => [p, 0]), ...emio.filter((x) => x.dir !== 'in').map((x) => [emioPin(x.line), x.dir === 'out' ? 0 : null])]);
    this.bits = [];              // (the TX frames' bits not yet reached: { t, value })
    this.changes = [];           // (the LEDs' changes not yet reached: { pin, t, value })
    this.rx = 1;
    this.started = false;
    this.engineAt = 0;           // (the engine's time)
    this.ended = false;
  }

  value(name) {
    if (this.last.has(name)) return this.last.get(name);   // (an EMIO line both ways: what it drives)
    if (this.inVals.has(name)) return this.inVals.get(name);
    if (name !== 'rx') throw new Error(`no pin '${name}'`);
    return this.rx;
  }

  /** Its UART's RX: held (nothing received: the model has no receiver); an ro register's bit: the module's. */
  setPin(name, value) {
    if (this.inVals.has(name)) { this.inVals.set(name, value ? 1 : 0); return; }
    if (name !== 'rx') throw new Error(`'${name}' is not an input of the PS`);
    this.rx = value;
  }

  // whether the word `off` is the function's, its window's
  inFn(off) { return !!this.fn && Math.floor(off / 0x1000) * 0x1000 === this.fn.base - GP0; }

  // an access to the function's window: its value (a read's); a word with no register, or an interrupt's, said once
  fnAccess(off, t, value = null) {
    const at = off & 0xfff, what = value == null ? 'reads' : 'writes';
    if (!this.fn.has(at) && !this.saidOff.has(off)) {
      this.saidOff.add(off);
      this.log.push({ kind: 'warning', time: t, text: `its program ${what} ${gp0Hex(off)}, ${at < 0x10 ? `an interrupt register of ${this.fn.name} in the PL, not simulated` : `where ${this.fn.name} in the PL has no register`}: ${value == null ? 'read as 0' : 'written to nothing'}` });
    }
    const v = value == null ? this.fn.read(at, t) : this.fn.write(at, value, t);
    for (const m of this.fn.node.messages()) this.log.push({ ...m, text: `${this.fn.name}, in the PL: ${m.text}` });
    return v;
  }

  // the register at the word `off` of M_AXI_GP0's window (its low 12 bits, the slave's 4 KB), or null, said once
  regAt(off, t, what) {
    const r = this.pl.regs.find((x) => x.addr === (off & 0xfff));
    if (!r && !this.saidOff.has(off)) { this.saidOff.add(off); this.log.push({ kind: 'warning', time: t, text: `its program ${what} ${gp0Hex(off)}, where the ${this.fn && !this.pl.regs.length ? 'PL' : 'PS–PL register map'} has no register: ${what === 'reads' ? 'read as 0' : 'written to nothing'}` }); }
    return r ?? null;
  }

  // a write of the program's: its register's bits from t, a strobe's pulse
  plWrite(off, value, t) {
    if (this.inFn(off)) { this.fnAccess(off, t, value); return; }
    const r = this.regAt(off, t, 'writes');
    if (!r || r.access === 'ro') return;
    const v = BigInt.asUintN(r.width, BigInt(value));
    this.regVal.set(r.name, v);
    sigPins(r.name, r.width).forEach((p, i) => this.changes.push({ pin: p, t, value: Number((v >> BigInt(i)) & 1n) }));
    if (r.strobe) this.changes.push({ pin: `${r.name}_wr`, t, value: 1 }, { pin: `${r.name}_wr`, t: t + this.fclkPs, value: 0 });
  }

  // a read of the program's: its register's value as the slave gives it
  plRead(off, t) {
    if (this.inFn(off)) return this.fnAccess(off, t);
    const r = this.regAt(off, t, 'reads');
    if (!r || r.access === 'wo') return 0;
    if (r.access === 'rw') return Number(this.regVal.get(r.name));
    return sigPins(r.name, r.width).reduce((v, p, i) => v + (this.inVals.get(p) ? 2 ** i : 0), 0);
  }

  // a read of the program's of GPIO bank `bank`'s inputs (2 or 3) at t: its lines as the PL's top gives them to EMIOGPIOI
  // (an input's level; one both ways its own while it drives it; an output's or no line's low)
  emioRead(bank, t) {
    let v = 0;
    for (const [line, dir] of this.emio) {
      if (dir === 'out' || line >> 5 !== bank - 2) continue;
      const pin = emioPin(line), own = dir === 'inout' ? this.drivenAt(pin, t) : null;
      if (own ?? this.inVals.get(pin)) v += 2 ** (line & 31);
    }
    return v;
  }

  // what the EMIO line on `pin` drives at t, its changes not reached yet too; null: floating
  drivenAt(pin, t) {
    let v = this.last.get(pin);
    for (const c of this.changes) if (c.pin === pin && c.t <= t) v = c.value;
    return v;
  }

  at(t, fn) {
    let i = this.queue.length;
    while (i && this.queue[i - 1].t > t) i--;
    this.queue.splice(i, 0, { t: Math.max(t, this.now), fn });
  }

  nextEventTime() { return this.queue.length ? this.queue[0].t : Infinity; }

  // the pieces of what the program did, in the window to t: its bytes' frames (start bit, 8 data bits LSB first, stop
  // bit), each at the baud it was sent at (its ten bits from its start to its end, #10347), its LEDs' changes, its end
  took(got, t) {
    if (!got.length) return;
    const all = (k) => got.flatMap((g) => g[k]), { end, vt } = got.at(-1);
    for (const b of all('bytes')) for (const [i, v] of [0, ...Array.from({ length: 8 }, (_, k) => (b.byte >> k) & 1), 1].entries()) this.bits.push({ t: Math.round(b.t + i * (b.end - b.t) / 10), value: v });
    for (const w of all('writes')) this.plWrite(w.off, w.value, w.t);
    const mio = new Map(this.leds.map((g) => [g.mio, g.name]));
    for (const g of all('gpio')) if (mio.has(g.mio)) this.changes.push({ pin: mio.get(g.mio), t: g.t, value: g.value });
    for (const g of all('emio')) {
      const dir = this.emio.get(g.line);
      if (dir && dir !== 'in') this.changes.push({ pin: emioPin(g.line), t: g.t, value: dir === 'out' || g.oe ? g.value : null });
    }
    if (end) {
      const time = Math.max(vt, t);
      this.ended = true;
      if (end.error) { this.finished = 'error'; this.log.push({ kind: 'error', time, text: `its program: ${end.error}` }); }
      else this.log.push({ kind: 'info', time, text: end.exit == null ? 'its program stopped' : `its program returned ${end.exit}` });
    }
  }

  failed(t, e) { this.finished = 'error'; this.log.push({ kind: 'error', time: t, text: e.message }); return this.out.splice(0); }

  advanceTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    while (this.queue.length && this.queue[0].t <= t) { const e = this.queue.shift(); this.now = e.t; e.fn(this); }
    if (!this.finished && !this.ended) {
      // (its registers' reset values on their pins from 0)
      if (!this.started) for (const [name, v] of this.regVal) { const r = this.pl.regs.find((x) => x.name === name); sigPins(name, r.width).forEach((p, i) => { if ((v >> BigInt(i)) & 1n) this.changes.push({ pin: p, t: 0, value: 1 }); }); }
      const why = this.engineTo(t);
      this.started = true;
      if (why) return this.failed(t, why);
      this.changes.sort((a, b) => a.t - b.t);
    }
    this.now = t;
    // (the TX's bits and the LEDs' changes up to t)
    const due = [];
    while (this.bits.length && this.bits[0].t <= t) due.push({ pin: 'tx', ...this.bits.shift() });
    while (this.changes.length && this.changes[0].t <= t) due.push(this.changes.shift());
    for (const c of due.sort((a, b) => a.t - b.t)) if (c.value !== this.last.get(c.pin)) { this.last.set(c.pin, c.value); this.out.push(c); }
    return this.out.splice(0);
  }

  /** What its program was still waiting for when the run ended (a function in the PL not finished, #9246), or null. */
  waitedFor() { return this.ended || this.finished ? null : this.fn?.waitedFor() ?? null; }

  messages() { return this.log.slice(this.logN, (this.logN = this.log.length)); }

  dispose() {}
}

export class ZynqPsNode extends PsNode {
  /** How far ahead of the scheduler the engine runs (ps; 0: not at all, the same run). */
  static ahead = 100e6;

  /** PsNode's; id: its Worker made by prepareZynqPs; program: { name, data } (a .c). */
  constructor({ program, ...o }) {
    const w = workers.get(o.id);
    if (!w) throw new Error(`${o.id}: its PS's engine not started (prepareZynqPs first)`);
    workers.delete(o.id);
    super({ ...o, fidelity: PS_FIDELITY });
    this.worker = w;
    this.link = hostLink(w.sab, { engine: 'its PS\'s C interpreter' });
    this.program = { source: String(program?.data ?? ''), file: String(program?.name ?? 'main.c') };
    this.segs = [];              // (what the engine did up to its time and not taken yet; the read it waits at)
    this.reading = null;
    if (!/\.c$/i.test(this.program.file)) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: `its program ${program?.name ?? '(none)'} is not a .c` }); }
  }

  engineTo(t) {
    let cmd = this.started ? {} : { program: this.program, ps: this.ps, pl: !!this.pl, emio: this.emio.size > 0 };
    const first = !this.started;
    for (let ask = first, got = []; ;) {
      if (ask) {
        let r;
        try { r = this.link.command(t + ZynqPsNode.ahead, { ...cmd, need: t }); } catch (e) { return e; }
        this.engineAt = r.vt;
        this.segs = r.out.segs;
        this.reading = r.out.read ?? null;
        cmd = {};
      }
      // (the pieces of this window: those the engine, run to t alone, would have come to)
      while (this.segs.length && this.segs[0].since < t) got.push(this.segs.shift());
      const end = got.at(-1)?.end, q = !this.segs.length && !end && this.reading?.since < t ? this.reading : null;
      ask = !!q || (!end && !this.segs.length && !this.reading && this.engineAt < t);
      if (ask && !q) continue;
      this.took(got, t);
      if (!q) return null;
      // (a read of the PL's registers or inputs: answered, the run to t going on)
      got = [];
      this.reading = null;
      cmd = { value: q.emio != null ? this.emioRead(q.emio, q.t) : this.plRead(q.off, q.t), ...(this.still(q) && { until: t }) };
    }
  }

  // whether the read `q` gives the same all along a window (its inputs change between two): an input's lines, none the program
  // drives; an ro register of the map
  still(q) {
    if (q.emio != null) return ![...this.emio].some(([line, dir]) => dir === 'inout' && line >> 5 === q.emio - 2);
    return !this.inFn(q.off) && this.pl.regs.some((r) => r.addr === (q.off & 0xfff) && r.access === 'ro');
  }

  /** Its Worker ended (the run over). */
  dispose() { this.worker.terminate?.(); }
}

export { PS_FIDELITY };   // (its kind's notes: core/bench-kinds.js, #5499)
