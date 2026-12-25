// Silinx - a System's adapter of the event-driven simulator (#4696; the scheduler: core/bench-sim.js;
// the simulator: packages/silinx-hdl/src/simulator.js): an FPGA node (or a test bench's module) simulated with its
// X values, delays and waveforms. Its clocks are its own (each rising at its periods: k × period, as the compiled
// engine's edges, core/bench-sim-compiled.js); its registers with no initial value start at 0, as on the FPGA (as the
// removed Board Emulator's powerUpZero, #8051); its output pins' changes are read from their waveforms (the
// simulator's sig.wave), each at its time. A pin's unknown value (X, Z) is null.
//
//   const node = new EventNode({ design, clocks: [{ port: 'clk', period: 20000 }], pins: ['tx'] });
//
// Isomorphic ES module (browser + Node), no DOM.
import { Simulator, resolveExcept } from './simulator.js';
import * as V from './values.js';
import { parsePin } from './bench-sim.js';
import { ContractNode } from './bench-contract.js';
import { boardWiring, boardOutputs, lcdFeed } from './emulate.js';
import { designLevels } from './emulate-headers.js';
import { analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { XadcHeader, xadcInputs, setXadcInput } from './emulate-xadc.js';

// the changes of a board's signal kept while it is shown (#8051): those of a window, cut at its next one's start
const BOARD_TAIL = 1 << 20;

const allX = (v) => v && !Array.isArray(v) && v.w > 0 && v.x === V.mask(v.w);
// (as the removed Board Emulator's powerUpZero, #8051; the waveform's value at 0 too, so that a pin starts at its value)
function powerUpZero(design) {
  const zeroOf = (v) => V.withSign(V.fromInt(0, v.w, false), v.s);
  for (const s of design.signals) {
    if (Array.isArray(s.val)) { if (s.val.some(allX)) s.val = s.val.map((e) => (allX(e) ? zeroOf(e) : e)); } else if (allX(s.val)) s.val = zeroOf(s.val);
    if (s.wave) s.wave.v[0] = s.val;
  }
}

// a simulator value as a pin's: a number, null when one of its bits is unknown
function pinValue(val, bit) {
  if (!val || Array.isArray(val) || val.x === undefined) return null;
  if (bit != null) return (val.x >> BigInt(bit)) & 1n ? null : Number((val.v >> BigInt(bit)) & 1n);
  return val.x ? null : Number(val.v);
}

export class EventNode {
  /**
   * design: the elaborated design (its top's ports); clocks: [{ port, period (ps) }]; pins: the outputs the links read;
   * sim: the simulator's options (waveTail…); powerUp: 'zero' (the registers with no initial value at 0) or 'x'. board:
   * { assignments, res } (its pins on its board, the board's resources): what its board shows read from its waveforms, as
   * the Board Emulator's event-driven engine reads it (#8051: `board`, EventBoard), only its pins' and its board's
   * signals recorded (a run with no end).
   */
  constructor({ design, clocks = [], pins = [], sim = {}, powerUp = 'zero', board = null, adc = null }) {
    this.design = design;
    this.ports = new Map(design.top.ports.map((p) => [p.name, p]));
    const clockPorts = this.clocks = new Set(clocks.map((c) => c.port));
    for (const c of clocks) {
      if (this.ports.get(c.port)?.dir !== 'in') throw new Error(`'${c.port}' is not an input to clock`);
      if (!(c.period > 0)) throw new Error(`the clock '${c.port}': a period (ps) above 0`);
    }
    this.outputs = pins.map((p) => {
      const port = this.ports.get(parsePin(p).port);
      if (!port || port.dir === 'in') throw new Error(`'${p}' is not an output of the node`);
      return p;
    });
    this.inputs = design.top.ports.filter((p) => p.dir !== 'out' && !clockPorts.has(p.name))
      .flatMap((p) => (p.sig.t.w === 1 ? [p.name] : [p.name, ...Array.from({ length: p.sig.t.w }, (_, i) => `${p.name}[${i}]`)]));
    // (its board's analog header's voltages, #9268: its XADC's VAUX inputs, core/emulate-xadc.js; its pins `~<package pin>`)
    this.header = new XadcHeader(adc ?? {});
    this.inputs.push(...this.header.pins.map(analogPin));
    this.pending = [];
    if (board) sim = { waveTail: () => BOARD_TAIL, ...sim };
    this.sim = new Simulator(design, { ...sim, onLog: (e) => { if (e.kind !== 'print') this.pending.push({ kind: e.kind, text: e.text, time: e.time }); } });
    if (powerUp === 'zero') powerUpZero(design);
    for (const c of clocks) this.sim.addClock(this.ports.get(c.port).sig, { period: c.period, offset: c.period / 2 });
    // (time 0 settled, so that the pins' values are those of the start; a change at 0 after it, an input set then, is
    // read from the waveform's entry at 0)
    this.sim.run(0);
    this.out = this.outputs.map((p) => ({ pin: p, ...parsePin(p), sig: this.ports.get(parsePin(p).port).sig, next: 0 }));
    this.board = board ? new EventBoard(this, board) : null;
    for (const o of this.out) o.last = pinValue(o.sig.val, o.bit);
    this.events = [];
    this.now = 0;
  }

  get finished() { return this.sim.finished; }

  value(name) {
    const { port, bit } = parsePin(name);
    const p = this.ports.get(port);
    if (!p) throw new Error(`no pin '${name}'`);
    return pinValue(p.sig.val, bit);
  }

  /** What the design itself drives on a pin now: an output's level; an inout's, its own drivers' with what the outside
   *  sets left out; null for an input, a 'Z', a weak level or an X (a short over a cable, #10305: core/bench-sim.js). */
  strong(name) {
    const { port, bit } = parsePin(name), p = this.ports.get(port);
    if (!p || p.dir === 'in' || (p.dir !== 'out' && !p.sig.res)) return null;
    const v = p.dir === 'out' ? p.sig.val : resolveExcept({ ...p.sig, forced: null }, 'outside');
    return (v?.h ?? 0n) >> BigInt(bit ?? 0) & 1n ? null : pinValue(v, bit);
  }

  /** An input pin from now on (null: unknown, X). */
  setPin(name, value) {
    if (isAnalogPin(name)) {   // (a header pin's voltage, #9268: every XADC of the design's channel)
      const r = this.header.set(pinOfAnalog(name), value);
      if (!r) throw new Error(`'${name}' is not an input of the node`);
      for (const x of xadcInputs(this.design)) setXadcInput(x, r.what, r.volts, (sig, val) => this.sim.force(sig, val));
      return;
    }
    const { port, bit } = parsePin(name);
    const p = this.ports.get(port), w = p?.sig.t.w;
    if (!p || p.dir === 'out' || this.clocks.has(port) || (bit != null && bit >= w)) throw new Error(`'${name}' is not an input of the node`);
    let val;
    if (bit == null) val = value == null ? V.allX(w) : V.fromInt(value, w, false);
    else {
      const cur = p.sig.val, m = 1n << BigInt(bit);
      val = V.mk(w, (cur.v & ~m) | (value ? m : 0n), (cur.x & ~m) | (value == null ? m : 0n));
    }
    this.sim.force(p.sig, val);
  }

  at(t, fn) {
    t = Math.max(t, this.now);
    this.sim.at(t, () => fn(this));
    let i = this.events.length;
    while (i && this.events[i - 1] > t) i--;
    this.events.splice(i, 0, t);
  }

  /** Its outputs driven, never only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return 0; }

  nextEventTime() {
    while (this.events.length && this.events[0] <= this.now) this.events.shift();
    return this.events.length ? this.events[0] : Infinity;
  }

  advanceTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    this.sim.run(t);
    this.now = t;
    return this.changes(t);
  }

  // the output pins' changes in their waveforms, those before t (a change at t may still be merged with another at t)
  changes(t) {
    const out = [];
    for (const o of this.out) {
      const w = o.sig.wave;
      if (!w) continue;
      const base = w.dropped || 0;
      let i = Math.max(o.next - base, 0);
      for (; i < w.t.length && w.t[i] < t; i++) {
        const v = pinValue(w.v[i], o.bit);
        if (v !== o.last) { o.last = v; out.push({ pin: o.pin, t: w.t[i], value: v }); }
      }
      o.next = base + i;
    }
    return out.length > 1 ? out.sort((a, b) => a.t - b.t) : out;
  }

  messages() { return this.pending.splice(0); }
}

/** What an event-driven node's board shows (#8051), as the removed Board Emulator's event-driven engine read it
 *  (#8051): from the waveforms of its board's signals (core/emulate.js boardOutputs, lcdFeed); no VGA monitor
 *  nor serial port of its (the compiled engine's only, as the Board Emulator's). Only its pins' and its board's signals
 *  are recorded, each cut at a window's start to its value then. */
class EventBoard {
  constructor(node, { assignments, res }) {
    this.node = node;
    this.wiring = boardWiring({ ports: node.design.top.ports, assignments, board: res, levels: designLevels(node.design.top.params) });
    const keep = new Set([...this.wiring.bits.filter((b) => b.dir !== 'in').map((b) => b.sig), ...node.out.map((o) => o.sig)]);
    for (const s of node.design.signals) if (!keep.has(s) && s.wave) s.wave = null;
    this.sigs = [...keep].filter((s) => s.wave && !node.out.some((o) => o.sig === s));
    this.hasLcd = this.wiring.bits.some((b) => b.res?.name === 'lcd_e' && b.dir !== 'in');
    this.decoder = null;
    this.span = [0, 0];
  }
  // each board signal's waveform from t on: its value then, the changes after (a link's pin keeps its own, read by changes())
  cut(t) {
    for (const s of this.sigs) {
      const w = s.wave;
      let i = 0;
      while (i + 1 < w.t.length && w.t[i + 1] <= t) i++;
      if (i) { w.t.splice(0, i); w.v.splice(0, i); w.dropped = (w.dropped || 0) + i; }
    }
  }
  /** What the board shows after the window [t0, t1] (boardOutputs). */
  outputs(t0, t1, prev = null) {
    this.cut(this.span[0]);
    this.span = [t0, t1];
    return boardOutputs(this.wiring, t0, t1, prev);
  }
  /** The LCD's transfers in the last window (lcdFeed): true when there were some. */
  lcd(st) { return lcdFeed(st, this.wiring, this.span[0], this.span[1]); }
  vga() { return null; }
  serial() { return []; }
}

/** What the event-driven simulator models and what it does not (the node contract's fidelity notes, #5499). */
export const EVENT_FIDELITY = [
  { kind: 'models', text: 'the design\'s signals with their unknown and high-impedance values, its delays, the clocks it makes of its main one' },
  { kind: 'approximates', text: 'the registers with no initial value start at 0, as on the FPGA' },
  { kind: 'omits', text: 'the board\'s clocks other than the main one; the speed of the board: it is for short windows' },
];

/** An FPGA node of the event-driven simulator behind the node contract (core/bench-contract.js): `opts` EventNode's, its
 *  design made by `design()` (the simulator changes its signals: a new one for each engine), its pins at `volts`. */
export const eventContract = ({ design, ...opts }, { volts = null } = {}) =>
  new ContractNode({ make: () => new EventNode({ ...opts, design: design() }), volts, fidelity: EVENT_FIDELITY });
