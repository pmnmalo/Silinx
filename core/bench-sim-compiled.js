// Silinx - a System's adapter of Silinx's compiled engine (#4696; the scheduler: core/bench-sim.js): an
// FPGA node, its design compiled (core/compiled-sim.js) with its own main clock, its output pins' changes recorded
// with their cycles (compileNetlist's watch.pins), the cycle k's rising edge at k periods (as the Board Emulator's
// time, core/emulate-compiled.js). An input set at t is seen by the first edge after t.
//
//   const { model, pins, index } = compiledNodeModel(json, { top: 'uart', clock: 'clk', pins: ['tx'] });
//   const node = new CompiledNode({ model, pins, index, period: 20000 });
//
// Isomorphic ES module (browser + Node), no DOM.
import { compileNetlist, CompiledSim, portBit } from './compiled-sim.js';
import { splitPads } from './compiled-inout.js';
import { parsePin } from './bench-sim.js';
import { ContractNode } from './bench-contract.js';
import { boardWatch, BoardReader } from './emulate-board-watch.js';
import * as V from './values.js';
import { analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { XadcHeader, xadcNets, setXadcInput } from './emulate-xadc.js';

// (an oscilloscope probe's changes kept between two reads at most, as a trace's points, core/scope.js)
const PROBE_KEEP = 200000;

/**
 * The model of an FPGA node: the word-level netlist (netlistOf's json and top) compiled with its output pins watched.
 * pins: the outputs the links read (their names: 'tx', 'led[3]'); clock: the main clock's port. A pin of a pad (an inout
 * port, an output driven with 'Z', #4709) is what the design drives on it: its level where it drives it, null where it
 * does not (its enable 0: an I²C peripheral's SDA released, #5214), from its value and its enable (watched both: `index`,
 * each pin's watched bits). board: { wiring, res } (boardWiring's, its board's resources): what its board shows watched
 * too, as the Board Emulator's (core/emulate-board-watch.js, #8051: its LEDs, digits, LCD, VGA and serial port), `bw`,
 * and its oscilloscope's two probes (#5383: CompiledNode.probeWaves; `probes` false: none).
 */
export function compiledNodeModel(json, { top, clock = null, pins = [], board = null, probes = board != null }) {
  const mod = json.modules[top];
  const { mod: split } = mod ? splitPads(mod) : { mod };
  const net = split === mod ? json : { ...json, modules: { ...json.modules, [top]: split } };
  const bits = [], index = [];
  for (const p of pins) {
    const { port, bit } = parsePin(p);
    const dir = mod?.ports?.[port]?.direction;
    if (dir === 'input') throw new Error(`'${p}' is an input, not an output`);
    const en = split?.ports?.[`${port}:en`];
    index.push(en ? [bits.length, bits.length + 1] : [bits.length]);
    bits.push(portBit(net, top, dir === 'inout' ? `${port}:out` : port, bit ?? 0));
    if (en) bits.push(portBit(net, top, `${port}:en`, bit ?? 0));
  }
  const bw = board ? boardWatch(net, top, board.wiring, board.res) : null;
  return { model: compileNetlist(net, { top, clock: clock || false, watch: { ...bw?.spec, pins: bits, probes } }), pins: [...pins], index, ...(bw ? { bw, wiring: board.wiring } : {}) };
}

/** An FPGA node's pins in a Simulate run (#6651: its waves the whole top's, as a processor's pins, #6550): `pins` (its
 *  links' outputs) first, then its top's every other output (an inout's too), each bit by itself ('led[3]'); its clock
 *  left out. */
export function recordedPins(json, top, pins = [], clock = null) {
  const all = Object.entries(json.modules[top]?.ports ?? {}).filter(([n, p]) => p.direction !== 'input' && n !== clock)
    .flatMap(([n, p]) => (p.bits.length === 1 ? [n] : p.bits.map((_, i) => `${n}[${i}]`)));
  return [...new Set([...pins, ...all])];
}

export class CompiledNode {
  /** model, pins, index (bw, wiring: its board's): compiledNodeModel's; period: the main clock's (ps). */
  constructor({ model, pins, index = null, period, bw = null, wiring = null, adc = null }) {
    if (!(period > 0)) throw new Error('a node\'s clock period (ps) above 0');
    this.model = model;
    this.period = period;
    this.cs = new CompiledSim(model);
    // (what its board shows, as the Board Emulator reads it, #8051)
    this.board = bw ? new BoardReader(this.cs, bw, period, wiring) : null;
    this.clock = model.clock?.port ?? null;
    this.ports = new Map(model.inputs.filter((p) => p.name !== this.clock).map((p) => [p.name, p]));
    this.outputs = [...pins];
    this.index = index ?? pins.map((_, i) => [i]);
    this.pad = new Map(this.outputs.map((p, i) => [p, i]).filter(([, i]) => this.index[i].length > 1));
    this.inputs = [...this.ports.values()].flatMap((p) => (p.w === 1 ? [p.name] : [p.name, ...Array.from({ length: p.w }, (_, i) => `${p.name}[${i}]`)]));
    this.inVals = new Map([...this.ports.keys()].map((n) => [n, 0n]));
    // (its board's analog header's voltages, #9268: its XADC's VAUX inputs, core/emulate-xadc.js; its pins `~<package pin>`)
    this.header = new XadcHeader(adc ?? {});
    this.inputs.push(...this.header.pins.map(analogPin));
    // (each watched bit's level, a pad's value and enable)
    this.bitLv = [];
    this.outputs.forEach((p, i) => { const { port, bit } = parsePin(p); this.index[i].forEach((k, j) => { this.bitLv[k] = this.bitOf(j ? `${port}:en` : this.pad.has(p) && model.nets.has(`${port}:out`) ? `${port}:out` : port, bit); }); });
    this.last = this.outputs.map((p) => this.value(p));
    this.now = 0;
    this.setAt = 0;
    this.out = [];
    this.queue = [];
    this.log = [];
    this.logN = 0;
    this.finished = null;
    this.warnings = model.warnings || [];
  }

  // a port's bit now (the whole port: bit null)
  bitOf(port, bit) {
    const bits = this.model.nets.get(port);
    if (!bits) throw new Error(`no pin '${port}'`);
    return Number(bit == null ? this.cs.bits(bits) : this.cs.bits([bits[bit]]));
  }

  // an output pin's level from its watched bits (a pad's: null where its enable is 0)
  level(i) {
    const [v, e] = this.index[i];
    return e == null || this.bitLv[e] ? this.bitLv[v] : null;
  }

  /** A pin's value now (an input: as set; an output: the design's; a pad's: what the design drives, null where it does
   *  not). */
  value(name) {
    if (this.pad.has(name)) return this.level(this.pad.get(name));
    const { port, bit } = parsePin(name);
    let v;
    if (this.inVals.has(port)) v = this.inVals.get(port);
    else {
      const bits = this.model.nets.get(port);
      if (!bits) throw new Error(`no pin '${name}'`);
      v = this.cs.bits(bits);
    }
    return Number(bit == null ? v : (v >> BigInt(bit)) & 1n);
  }

  /** What the design itself drives on a pin now: an output's level, an inout's or a tristate output's where its enable is 1;
   *  null for an input or a 'Z' (a short over a cable, #10305: core/bench-sim.js). */
  strong(name) {
    const { port, bit } = parsePin(name), { nets } = this.model;
    if (nets.has(`${port}:en`)) return this.bitOf(`${port}:en`, bit) ? this.bitOf(nets.has(`${port}:out`) ? `${port}:out` : port, bit) : null;
    return this.ports.has(port) || port === this.clock || !nets.has(port) ? null : this.bitOf(port, bit);
  }

  /** Its design started again from now (its board's power switch on, #8051 phase 3c): its registers as after its
   *  configuration, its inputs where they are, its time going on; what its board read before forgotten. */
  restart() {
    this.collect();
    this.takeProbes();
    const at = this.cs.cycles;
    this.cs.reset();
    this.cs.cycles = at;
    this.probeBase = at;
    this.board?.reset();
  }

  /** Its oscilloscope's probes (#5383, a model compiled with its board: compiledNodeModel), as the event-driven engine's
   *  waveforms: `nets` the nets of up to two signals (their names in the netlist; null: none), each recorded from its
   *  first call, its value after each cycle's rising edge; [{ t: [ps], v: [V] } | null] each one's value at `from` (ps)
   *  and its changes after (null: no such net, or no probes), let go up to now once read. */
  probeWaves(nets, from) {
    this.probeNets ??= [null, null];
    this.waves ??= [null, null];
    this.takeProbes();
    return [0, 1].slice(0, nets.length).map((k) => {
      const name = nets[k] ?? null;
      if (name !== this.probeNets[k]) {
        const bits = name == null ? null : this.model.nets.get(name);
        this.probeNets[k] = name;
        this.waves[k] = null;
        if (!this.cs.probes) return null;
        this.cs.probe(k, bits && bits.length <= 64 ? bits : null);
        if (bits && bits.length <= 64) this.waves[k] = { w: bits.length, t: [this.now], v: [V.fromInt(this.cs.bits(bits), bits.length, false)] };
      }
      const w = this.waves[k];
      if (!w) return null;
      let i = w.t.length;
      while (i > 0 && w.t[i - 1] > from) i--;
      const out = { t: [from, ...w.t.slice(i)], v: [w.v[Math.max(0, i - 1)], ...w.v.slice(i)] };
      if (w.t.length > 1) { w.t.splice(0, w.t.length - 1); w.v.splice(0, w.v.length - 1); }
      return out;
    });
  }

  // the probes' changes the cycles recorded ([cycle, probe, value…]) into their waveforms, at their edges' times
  takeProbes() {
    const raw = this.cs.probes?.take();
    if (!raw?.length || !this.waves) return;
    const base = this.probeBase ?? 0;
    for (let j = 0; j + 2 < raw.length; j += 3) {
      const w = this.waves[raw[j + 1]];
      if (!w) continue;
      const v = V.fromInt(raw[j + 2], w.w, false), last = w.v[w.v.length - 1];
      if (last && !last.x && last.v === v.v) continue;
      w.t.push(Math.max((raw[j] + base) * this.period, w.t[w.t.length - 1]));
      w.v.push(v);
      if (w.t.length > PROBE_KEEP) { w.t.splice(0, w.t.length - PROBE_KEEP); w.v.splice(0, w.v.length - PROBE_KEEP); }
    }
  }

  /** An input pin from now on (unknown, null, as 0: the compiled engine has two states). */
  setPin(name, value) {
    if (isAnalogPin(name)) {   // (a header pin's voltage, #9268: every XADC of the design's channel)
      const r = this.header.set(pinOfAnalog(name), value);
      if (!r) throw new Error(`'${name}' is not an input of the node`);
      this.collect();
      for (const x of xadcNets(this.model)) setXadcInput(x, r.what, r.volts, (net, val) => this.cs.poke(net, val.v));
      return;
    }
    const { port, bit } = parsePin(name);
    const p = this.ports.get(port);
    if (!p || (bit != null && bit >= p.w)) throw new Error(`'${name}' is not an input of the node`);
    const v = BigInt(value ?? 0);
    const now = bit == null ? BigInt.asUintN(p.w, v) : (this.inVals.get(port) & ~(1n << BigInt(bit))) | ((v & 1n) << BigInt(bit));
    this.collect();   // (the changes recorded before it, at their times)
    this.inVals.set(port, now);
    this.cs.set(port, now);
    this.setAt = this.now;
  }

  at(t, fn) {
    let i = this.queue.length;
    while (i && this.queue[i - 1].t > t) i--;
    this.queue.splice(i, 0, { t: Math.max(t, this.now), fn });
  }

  /** Its outputs driven, never only pulled (core/bench-sim.js, #10395). */
  pinsStamp() { return 0; }

  nextEventTime() { return this.queue.length ? this.queue[0].t : Infinity; }

  // the cycles whose rising edges are up to t
  step(t) {
    const n = Math.floor(t / this.period) - this.cs.cycles;
    if (n <= 0 || this.finished) return;
    try { this.cs.cycle(n); } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: this.cs.cycles * this.period, text: e.message });
    }
  }

  advanceTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    while (this.queue.length && this.queue[0].t <= t) {
      const e = this.queue.shift();
      this.step(e.t);
      this.now = e.t;
      e.fn(this);
    }
    this.step(t);
    this.now = t;
    this.collect();
    return this.out.length ? this.out.splice(0) : [];
  }

  // the pins' changes the cycles recorded, [cycle, index, level…] (the level after the cycle's rising edge), into out: at
  // their edges' times, a change after an input was set (a combinational path) not before it; a pad's value and enable
  // changed in one cycle one change
  collect() {
    const raw = this.cs.pins?.take();
    if (!raw?.length) return;   // (a window with no change, most of them: #10520)
    const out = this.out, touched = new Set(), of = this.pinOfBit ??= this.index.flatMap((ks, i) => ks.map(() => i));
    let cy = null;
    const flush = () => {
      for (const i of touched) {
        const v = this.level(i);
        if (v === this.last[i]) continue;
        this.last[i] = v;
        out.push({ pin: this.outputs[i], t: Math.max(cy * this.period, this.setAt), value: v });
      }
      touched.clear();
    };
    for (let k = 0; k + 2 < raw.length; k += 3) {
      if (raw[k] !== cy) { flush(); cy = raw[k]; }
      this.bitLv[raw[k + 1]] = raw[k + 2];
      touched.add(of[raw[k + 1]]);
    }
    flush();
  }

  messages() { return this.logN === this.log.length ? [] : this.log.slice(this.logN, (this.logN = this.log.length)); }
}

/** What the compiled engine models and what it does not (the node contract's fidelity notes, #5499). */
export const COMPILED_FIDELITY = [
  { kind: 'models', text: 'the design\'s registers and logic, cycle by cycle, at its main clock' },
  { kind: 'approximates', text: 'an input is seen at the first rising edge after it is set; an unknown or high-impedance input is 0 (two states)' },
  { kind: 'omits', text: 'the gates\' and wires\' delays; clocks other than the main one' },
];

/** An FPGA node of the compiled engine behind the node contract (core/bench-contract.js): `opts` CompiledNode's, its
 *  pins at `volts` (its bank's level; null: not known). */
export const compiledContract = (opts, { volts = null } = {}) => new ContractNode({ make: () => new CompiledNode(opts), volts, fidelity: COMPILED_FIDELITY });
