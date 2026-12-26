// Silinx - a System's adapter of a circuit (#5215; the scheduler: core/bench-sim.js): a circuit node, what
// lies between the boards, run by the circuit's own simulation (core/circuit-sim.js: event driven, in ns, each IC with its
// delay). Its pins are its boards' pins the circuit wires to something ('A1:D2', core/bench-circuit.js), each an input
// and an output of the node: set (setPin), it drives the board's pin in the circuit (strong, or weak while `weak(pin)`
// says so: an AVR's input with its pull-up); its value is the pin's net's level (1, 0, null: open or unknown). Its
// switches and buttons are as saved, or set (setInput: the System Emulator's clicks, the MCP's controls, #5322); its
// clocks tick at their frequency from 0; its LEDs' states and the times each lit are kept (lamps()); a short is said,
// once a net. A pin on a device's analog input (`analog`: an ADC channel's, #9268) is an output of its voltage too, `~<name>`
// (V, to the millivolt; null floating): sent when it moves by 1 mV or more, at most once a microsecond (ANALOG_HZ), the
// analog/digital boundary the device's ADC converts.
//
//   const node = new CircuitNode({ model, pins: [{ name: 'A1:D2', part: 'A1', n: 5 }] });
//
// Isomorphic ES module, no DOM.
import { createCircuitSim } from './circuit-sim.js';
import { circuitNets, netText } from './circuit-net.js';
import { ContractNode } from './bench-contract.js';
import { createScopeRecorder, scopeSettings } from './circuit-scope.js';
import { ANALOG_HZ } from './bench-links.js';
import { LampWatch } from './circuit-lamps.js';

const num = (level) => (level === '1' ? 1 : level === '0' ? 0 : null);
const lvl = (v) => (v == null ? 'Z' : Number(v) ? '1' : '0');
const mv = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);   // (a voltage to the millivolt)
const SAMPLE = Math.round(1e12 / ANALOG_HZ);   // (ps) an analog pin's samples at most once in it

export class CircuitNode {
  /** model: the circuit (normalized); pins: [{ name, part, n }], its pins of the System's nodes; runner: its chips of the
   *  project's modules' (#7194: core/circuit-live-model.js chipRunner), none: they drive nothing; clocks: [{ name, half
   *  (ps) }], its pins a board's clock ticks, from 0 (#8971); still: its clock sources that are
   *  devices' own clocks, read by nothing in it: they do not tick (#11163); a pin's `analog`: its voltage an output too, `~<name>`
   *  (#9268). */
  constructor({ model, pins, runner = null, clocks = [], still = [] }) {
    const nets = circuitNets(model);
    this.refs = new Map(pins.map((p) => [p.name, `${p.part}.${p.n}`]));
    this.inputs = [...this.refs.keys()];
    // (its analog pins: each its voltage last sent, and when, #9268; its voltage now, and its net's stamp when read, #10021)
    this.analog = new Map(pins.filter((p) => p.analog).map((p) => [`~${p.name}`, { ref: `${p.part}.${p.n}`, net: nets.pinNet.get(`${p.part}.${p.n}`), v: null, t: -Infinity, i: -1, now: null, stamp: NaN }]));
    this.outputs = [...this.refs.keys(), ...this.analog.keys()];
    const byNet = new Map();
    for (const [name, ref] of this.refs) { const k = nets.pinNet.get(ref); byNet.set(k, [...(byNet.get(k) || []), name]); }
    this.out = [];
    // (its oscilloscopes recording it, #8799: their samples sent with each state, core/bench-emu.js boardStates, the run's
    // time from 0)
    this.rec = model.parts.some((p) => p.type === 'oscilloscope') ? createScopeRecorder(model) : null;
    this.sim = createCircuitSim(model, { nets, external: [...this.refs.values()], runner,
      onLevel: (net, level, time) => { this.changed = true; for (const pin of byNet.get(net) || []) this.out.push({ pin, t: Math.round((time - (this.base ?? 0)) * 1000), value: num(level) }); },
      onUpdate: (time) => {
        this.moved = true;
        if (!this.sim) return;
        if (this.changed) { this.changed = false; this.watch?.at(time); }
        this.rec?.sample(this.sim, Math.max(0, time - (this.base ?? time)));
        if (this.base != null) this.sampleVolts(Math.round((time - this.base) * 1000));
      } });
    this.sim.run();
    for (const a of this.analog.values()) a.v = this.voltsNow(a);
    this.out = [];   // (settled at 0: its levels at the start, value()'s)
    this.base = this.sim.time;
    this.now = 0;
    // (what its lamps show, counted at each change of its levels, #10483; `moved`: something in it updated since the last
    // window's end, else its lamps and its shorts are as they were, #10482)
    this.watch = new LampWatch(this.sim);
    this.moved = true;
    this.rec?.sample(this.sim, 0);   // (its probes' voltages at the start)
    this.set = new Map();   // a pin's value as set, and its strength
    this.weak = new Map();
    this.log = [];
    this.logN = 0;
    this.shorted = new Set();
    this.finished = null;
    this.lit = new Map(Object.entries(this.sim.outputs()).map(([k, v]) => [k, { on: v === '1', times: v === '1' ? 1 : 0 }]));
    // (its clocks: each its half period, ps, and its next edge, #5322)
    this.clocks = model.parts.filter((p) => p.type === 'clock' && !still.includes(p.id)).map((p) => ({ id: p.id, half: Math.round(5e11 / (p.hz || 1)), next: Math.round(5e11 / (p.hz || 1)) }));
    for (const c of clocks) { this.clocks.push({ pin: c.name, half: c.half, next: c.half }); this.setPin(c.name, 0); }
  }

  /** One of its parts' inputs set now (a switch on, a button pressed; `index`: a DIP switch's lever), #5322. */
  setInput(part, value, index = 0) { this.sim.set(part, !!value, index); }

  /** A temperature sensor's temperature set now (°C, #5342). */
  setTemp(part, t) { this.sim.setTemp(part, t); }

  /** Its temperature sensors' states (#5342). */
  sensors() { return this.sim.sensors(); }

  /** Its servos' states (#5347). */
  servos() { return this.sim.servos(); }
  /** Its SD cards' states (#5477). */
  sds() { return this.sim.sds(); }
  /** An SD card's block's bytes (#5477). */
  sdBlock(id, n) { return this.sim.sdBlock(id, n); }
  /** Its stepper motors' states (#5476). */
  steppers() { return this.sim.steppers(); }
  /** Its buzzers' states (#5454). */
  buzzers() { return this.sim.buzzers(); }
  /** Its shields' states (#6321: the Multi-function Shield's display and buzzer). */
  shields() { return this.sim.shields(); }
  /** Its temperature and humidity sensors' states (#5470). */
  dhts() { return this.sim.dhts(); }
  /** Its part packages' serial text displays (#6504). */
  serials() { return this.sim.serials(); }
  /** Its motion sensors' states (#5463). */
  pirs() { return this.sim.pirs(); }
  /** Its ultrasonic sensors' states (#5456). */
  sonars() { return this.sim.sonars(); }
  /** A part's sensed value set now (#5456: an ultrasonic sensor's distance, cm). */
  setSensed(part, prop, v) { this.sim.setSensed(part, prop, v); }

  /** A pin set weak while weak() says so (an AVR's input with its pull-up). */
  weakWhile(name, weak) { this.weak.set(name, { weak, was: false }); }

  setPin(name, value) {
    const ref = this.refs.get(name);
    if (!ref) throw new Error(`'${name}' is not a pin of the circuit`);
    this.set.set(name, value);
    const w = this.weak.get(name);
    if (w) w.was = !!w.weak();
    this.sim.drive(ref, lvl(value), w?.was ? 'w' : 's');
  }

  // (an analog pin's voltage now, #10021: read again only when its net's drivers changed, or on an analog net, whose
  // voltage moves in time)
  voltsNow(a) {
    const s = this.sim.voltsStamp(a.net);
    if (s !== a.stamp) { a.stamp = s; a.now = mv(this.sim.pinVolts(a.ref)); }
    return a.now;
  }

  // (its analog pins' voltages at t (ps), #9268: one that moved by 1 mV or more from the last sent, sent; within a
  // microsecond of that one, that one's value changed instead while it is still unsent, else held to a later sample,
  // at the latest the window's end)
  sampleVolts(t) {
    for (const [pin, a] of this.analog) {
      const v = this.voltsNow(a);
      if (v === a.v || (v != null && a.v != null && Math.abs(v - a.v) < 0.001)) continue;
      if (t - a.t < SAMPLE) {
        if (this.out[a.i]?.pin === pin) { this.out[a.i].value = v; a.v = v; }
        continue;
      }
      a.v = v;
      a.t = t;
      a.i = this.out.push({ pin, t, value: v }) - 1;
    }
  }

  value(name) {
    const a = this.analog.get(name);
    if (a) return a.v;
    const ref = this.refs.get(name);
    if (!ref) throw new Error(`no pin '${name}'`);
    return num(this.sim.pin(ref));
  }

  // (a device's own wake-up, #5456: an ultrasonic sensor's echo starting or ending, at its time, ps)
  nextEventTime() { const w = this.sim.nextWake(); return w == null ? Infinity : Math.round((w - this.base) * 1000); }

  /** The time before which nothing in it changes, given nothing (core/bench-sim.js, #10395): its next wake-up, its
   *  clocks' next edge; now while something in it changed since the last window's end, its parts are still changing, a
   *  voltage waits to be sent (sampleVolts), or an oscilloscope samples an analog circuit at each window's end. */
  quietUntil() {
    if (this.moved || this.out.length || this.sim.settling() || (this.rec && this.sim.analog)) return this.now;
    for (const a of this.analog.values()) if (this.voltsNow(a) !== a.v) return this.now;
    let t = this.nextEventTime();
    for (const c of this.clocks) t = Math.min(t, c.next);
    return t;
  }

  /** `asleep` (#10395): nothing in the other nodes changed up to t, its pins' strengths as they were read last. */
  advanceTo(t, asleep = false) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    // (a pin's strength as its driver's now: an AVR's pin from an output to an input with its pull-up, the same 1)
    // (driven again when its strength changed alone: asked of every pin at every window)
    if (!asleep) for (const [name, w] of this.weak) if (!!w.weak() !== w.was && this.set.has(name)) this.setPin(name, this.set.get(name));
    const step = (to) => { const ns = this.base + to / 1000 - this.sim.time; if (ns > 0) this.sim.advance(ns); };
    // (its clocks' edges up to t, each at its time)
    while (this.clocks.length) {
      const e = Math.min(...this.clocks.map((c) => c.next));
      if (!(e <= t)) break;
      step(e);
      for (const c of this.clocks.filter((x) => x.next === e)) {
        if (c.pin) this.setPin(c.pin, this.set.get(c.pin) ? 0 : 1);
        else this.sim.set(c.id, !this.sim.inputs()[c.id]);
        c.next += c.half;
      }
    }
    step(t);
    this.now = t;
    this.sampleVolts(t);
    // (a servo's pulses that are no servo's, #5347; a buzzer's tone no one hears, #5454: once each)
    const warned = this.sim.servoWarnings();
    for (let i = this.saidServo ?? 0; i < warned.length; i++) this.log.push({ kind: 'warning', text: warned[i], time: t });
    this.saidServo = warned.length;
    for (const a of this.analog.values()) a.i = -1;
    if (this.moved) this.lookAgain(t);
    return this.out.length ? this.out.splice(0).sort((a, b) => a.t - b.t) : [];
  }

  // its shorts said and its lamps' times lit counted, at a window's end (t, ps) after something in it changed
  lookAgain(t) {
    this.moved = false;
    if (this.sim.analogSteps()) this.watch.at(this.sim.time);   // (an LED lit by its current, no level changed)
    for (const i of this.sim.shorts()) {
      if (this.shorted.has(i)) continue;
      this.shorted.add(i);
      this.log.push({ kind: 'warning', text: `a short circuit at ${+(t / 1e6).toFixed(3)} µs: ${netText(this.sim.nets.nets[i])} driven to 0 and 1 at once`, time: t });
    }
    for (const [k, v] of Object.entries(this.sim.outputs())) {
      const l = this.lit.get(k), on = v === '1';
      if (on && !l.on) l.times++;
      l.on = on;
    }
  }

  /** What its lamps showed since the last call (core/circuit-lamps.js take: each LED by the time it was lit, a
   *  multiplexed display's digits as the eye sees them, #10483). */
  shown() { return this.watch.take(this.sim.time); }

  /** Its character LCDs' displays (#5330): { id: { on, lines, cursor, blink } }. */
  lcds() { return this.sim.lcds(); }

  /** Its graphic OLEDs' displays (#5336): { id: { on, lit, pages, rows } }. */
  oleds() { return this.sim.oleds(); }

  /** Its oscilloscopes' samples since the last call (#8799: core/circuit-scope.js drain), or null: none. */
  scopes() { return this.rec?.drain() ?? null; }

  /** Its oscilloscopes' screens now (#8799: try_it's bench), each on its part's settings, `views`' ({ id: { setting } })
   *  over them: { id: { settings, m: [CH1's measurements, CH2's] (null: off, its lead free, nothing on its screen) } }. */
  scopeScreens(views = {}) {
    return Object.fromEntries((this.rec?.scopes ?? []).map((s) => {
      const settings = scopeSettings({ ...s.part, ...views[s.id] }), sc = this.rec.screen(s.id, settings, this.now * 1e-12);
      return [s.id, { settings, m: sc.m.map((x, k) => (x && sc.ch[k].on ? x : null)) }];
    }));
  }

  /** Its lamps (an LED, a display's segments): { port: { on, times } } (lit now, the times it lit, seen at the windows' ends). */
  lamps() { return Object.fromEntries([...this.lit].map(([k, v]) => [k, { ...v }])); }

  messages() { return this.logN === this.log.length ? [] : this.log.slice(this.logN, (this.logN = this.log.length)); }
}

/** What the circuit's simulation models and what it does not (the node contract's fidelity notes, #5499). */
export const CIRCUIT_FIDELITY = [
  { kind: 'models', text: 'the circuit\'s digital parts, event by event in ns, each IC with its delay' },
  // (a circuit with an analog part: its analog nodes solved in time, core/circuit-analog.js, #5382, #5913)
  { kind: 'models', text: 'an analog part\'s nodes: their voltages solved as a circuit, its capacitors stepped in time' },
  { kind: 'approximates', text: 'a pin pulled up is a weak 1; a short is said once a net' },
  { kind: 'omits', text: 'a digital net\'s voltages, currents, rise and fall times: its levels only' },
];

/** A circuit node behind the node contract (core/bench-contract.js): `opts` CircuitNode's ({ model, pins }). */
export const circuitContract = (opts) => new ContractNode({ make: () => new CircuitNode(opts), fidelity: CIRCUIT_FIDELITY });
