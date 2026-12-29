// A circuit's live simulation (#3897, docs/CIRCUITS.md): event driven, in nanoseconds, each gate with its part's delay
// (inertial: a pulse shorter than the delay does not get through, as VHDL's `after` and Verilog's `#` on a continuous
// assignment, so that the HDL generated from the circuit, core/circuit-hdl.js, simulates the same). Each net's level is
// resolved from its drivers: a strong 0 or 1 (the supply, a logic switch, an IC's output), a weak one (none yet: the
// pull-ups and pull-downs), or nothing (Z); two strong drivers of opposite levels are a short, the net X; an open
// collector output drives a 0 or nothing. A closed contact (a pressed button, a switch's, a DIP switch's lever) joins its
// two nets. An IC reads its inputs as the real one (a floating 74LS input reads high, a 4000's X) and drives nothing
// while unpowered (its VCC pin's net not 1, its GND pin's not 0). The student's inputs (switches, buttons, a clock's
// level) are set from outside (set()): the editor's clock ticks in real time. Isomorphic module.
import { partDef, supplyPins, partDefOf } from './circuit-parts.js';
import { circuitNets, netText } from './circuit-net.js';
import { namedNets } from './part-names.js';
import { supplyPinsOf } from './circuit-supply.js';
import { spreadUnknown } from './circuit-switches.js';
import { evaluateIc } from './circuit-sim-ics.js';
import { savedInputs, partLamps } from './circuit-io.js';
import { coreModel, MODEL_TPD } from './circuit-live-model.js';
import { setupDevice, evaluateDevice, deviceViews } from './circuit-sim-devices.js';
import { createCircuitAnalog, isAnalogCircuit, analogViews } from './circuit-analog.js';
import { OUTPUT_SPEC, supplySpec, boardSpec } from './circuit-analog-parts.js';
import { pinKey } from './circuit-modules.js';
import { pulsedCore, pulseTiming } from './circuit-pulse.js';
// (a circuit's chip run by this simulation, #7195: its model set for the runners)
import './circuit-chip.js';

const SETTLE_NS = 1000;   // a circuit still changing after this long is said to oscillate

/**
 * A circuit's simulation, at time 0 with its switches as saved and its buttons released (run() settles it).
 * nets: its nets (circuitNets), onLevel(net, level, time): each change of a net's level; runner(module): a KiCad part
 * modelled by a module of the project, run live (core/circuit-live-model.js modelRunners, #4284; none: not run);
 * onUpdate(time): after each update of the levels (an oscilloscope's samples, #5383); external: pins ('A1.5') driven from outside (a board's, by its System's node, #5215: drive()), nothing at first.
 */
export function createCircuitSim(m, { nets = circuitNets(m), onLevel = null, onUpdate = null, runner = null, external = [] } = {}) {
  nets = namedNets(m, nets);   // (its messages' names of the devices, #11303)
  const N = nets.nets.length;
  const drivers = [];                       // { net, value, strength, pending, gen, tpd, elec } (elec: its volts and output
                                            // resistance on an analog net, #5382: core/circuit-analog-parts.js)
  const byNet = Array.from({ length: N }, () => []);
  const readers = Array.from({ length: N }, () => new Set());   // the ICs that read a net (an input or a power pin)
  const parts = new Map(m.parts.map((p) => [p.id, p]));
  const netOfPin = (part, n) => nets.pinNet.get(`${part}.${n}`);
  const addDriver = (net, value, strength = 's', tpd = 0, elec = null) => { const d = { net, value, strength, pending: null, gen: 0, tpd, elec }; drivers.push(d); byNet[net].push(d); return d; };
  const gates = new Map();                  // a chip's switches (#9237): each contact's gate, a driver on no net
  const state = new Map();                  // each part's inputs: [level] (a switch's, a button pressed, a clock's)
  const sources = new Map();                // a part's input → its strong driver ('S1:0')
  const ics = [];
  for (const p of m.parts) {
    const d = partDefOf(p);
    if (!d) continue;
    if (d.inputs) state.set(p.id, savedInputs(p));
    // (the supply's terminals, a board's 5V and GND, #5215)
    for (const x of supplyPins(d)) addDriver(netOfPin(p.id, x.n), x.value, 's', 0, supplySpec(x.volts || 5));
    for (const s of d.sources || []) sources.set(`${p.id}:${s.input}`, addDriver(netOfPin(p.id, s.pin), state.get(p.id)[s.input] ? '1' : '0'));
    for (const u of d.pulls || []) addDriver(netOfPin(p.id, u.pin), u.value, 'w');
    // (a KiCad part modelled by a module of the project, #4284: its own copy of the module, run live; its outputs after
    // its delay; none to run: its pins drive nothing)
    // (an instance's parameters, #7194: its module elaborated with them)
    const live = d.kind === 'model' && runner?.(d.module)?.make?.(p.generics ?? null);
    if (live && !live.reason) {
      const ic = { part: p, def: d, live, ins: d.pins.filter((q) => q.dir === 'in').map((q) => ({ port: pinKey(q), net: netOfPin(p.id, q.n) })),   // (a module part's bit its port[bit], #6839)
        outs: d.pins.filter((q) => q.dir === 'out').map((q) => ({ port: pinKey(q), d: addDriver(netOfPin(p.id, q.n), 'X', 's', MODEL_TPD) })) };
      ics.push(ic);
      for (const x of ic.ins) readers[x.net].add(ic);
    }
    // (a character LCD, a graphic OLED, a servo, a temperature sensor: core/circuit-sim-devices.js)
    const dev = setupDevice(p, d, { at: (name) => netOfPin(p.id, d.pins.find((q) => q.name === name).n), addDriver, level: (net) => levels[net] });
    if (dev) { ics.push(dev.ic); for (const net of dev.reads) readers[net].add(dev.ic); }
    if (d.kind === 'ic') {
      const { vcc, gnd } = supplyPinsOf(d), on = (q) => netOfPin(p.id, q.n);
      const elec = OUTPUT_SPEC[d.family] ?? null;
      const ic = { part: p, def: d, vcc: on(vcc[0]), gnd: on(gnd[0]), rails: [...vcc.slice(1).map((q) => [on(q), '1']), ...gnd.slice(1).map((q) => [on(q), '0'])],   // (rails: a second supply's, #9236)
       
        gates: (d.gates || []).map((g) => ({ g, ins: g.ins.map((n) => netOfPin(p.id, n)), en: (g.en || []).map(([n, a]) => [netOfPin(p.id, n), a]), out: addDriver(netOfPin(p.id, g.out), 'X', 's', d.tpd, elec) })) };
      // (an MSI IC: its model, its inputs and outputs by port, core/circuit-msi.js)
      if (d.model || d.seq || d.core) {
        // (an IC written once in VHDL, #4397: its own copy of its core, run live)
        // (a monostable's, its pulses timed by the circuit's resistors and capacitors, #9237)
        if (d.core) ic.core = d.pulse ? pulsedCore(coreModel(d), d, { now: () => time, wake: (at) => wake(ic, at), timing: (u) => pulseTiming(m, nets, p, u, (id, k) => (an?.senses(id, k) ? an.sensed(id, k) : null)) }) : coreModel(d);
        ic.ins = d.pins.filter((q) => q.dir === 'in').map((q) => ({ port: q.port, net: netOfPin(p.id, q.n), pullup: q.pullup }));
        ic.outs = d.pins.filter((q) => q.dir === 'out' || q.dir === 'oc').map((q) => ({ port: q.port, oc: q.dir === 'oc', d: addDriver(netOfPin(p.id, q.n), 'X', 's', d.tpd, elec) }));
      }
      // (its switches, #9237: each closed, after the chip's delay, while its controls are at their levels)
      ic.switches = d.contacts ? nets.contacts.filter((c) => c.part === p.id && c.on) : [];
      for (const c of ic.switches) gates.set(c, { value: 'X', pending: null, gen: 0, tpd: d.tpd, gate: true });
      ics.push(ic);
      for (const net of [...ic.switches.flatMap((c) => c.on.map(([n]) => n)), ic.vcc, ic.gnd, ...ic.rails.map(([net]) => net), ...ic.gates.flatMap((x) => [...x.ins, ...x.en.map(([n]) => n)]), ...(ic.ins || []).map((x) => x.net)]) readers[net].add(ic);
    }
  }
  // (the pins driven from outside, #5215: a driver each, nothing (Z) until drive())
  // (on an analog net, #5382: a board's pin at its volts)
  const pinVoltsOf = (ref) => { const [id, n] = ref.split('.'); return partDef(parts.get(id)?.type)?.pins.find((q) => String(q.n) === n)?.volts; };
  const outside = new Map(external.map((ref) => [ref, addDriver(nets.pinNet.get(ref), 'Z', 's', 0, boardSpec(pinVoltsOf(ref)))]));
  // (a circuit with an analog part, #5382: core/circuit-analog.js, its nodes solved as a circuit, stepped in time by its
  // own wake-ups while its capacitors move)
  const an = isAnalogCircuit(m) ? createCircuitAnalog(m, nets, { byNet }) : null;
  let anaAt = Infinity, anaGen = 0;
  // (a device's analog side, #5384: a DAC's output set, a net's voltage read; the comparators evaluated at each update)
  let api = null;
  const analogIo = { setSource: (k, o) => an?.setSource(k, o), volts: (net) => (api ? api.volts(net) : NaN) };
  const comparators = ics.filter((x) => x.cmp);
  // (a chip's switch, #9237: its gate's value, '1' closed, '0' open, 'X' unknown)
  const closed = (c) => (c.on ? gates.get(c).value === '1' : state.get(c.part)[c.input] === c.when);

  // the nodes: the nets joined by the closed contacts
  let nodeOf = [], nodeNets = [];
  function regroup() {
    const parent = Array.from({ length: N }, (_, i) => i);
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    for (const c of nets.contacts) if (closed(c)) parent[find(c.a)] = find(c.b);
    const ids = new Map();
    nodeOf = parent.map((_, i) => { const r = find(i); if (!ids.has(r)) ids.set(r, ids.size); return ids.get(r); });
    nodeNets = Array.from({ length: ids.size }, () => []);
    nodeOf.forEach((k, i) => nodeNets[k].push(i));
    an?.regroup(nodeOf);
    stamps = stamps.map((x) => x + 1);
    allMoved = true;
  }
  // (a net's stamp, #10021: another once a driver of its node changed, or the closed contacts)
  let stamps = new Array(N).fill(0);
  const stamp = (d) => { const k = nodeOf[d.net]; moved.add(k); for (const net of nodeNets[k]) stamps[net]++; };
  // the nodes a driver of which changed since the last update, or all of them: the others' levels are as they were
  const moved = new Set();
  let allMoved = true, resolved = [], worked = 0;
  // a node's level and whether it is a short: its strongest drivers' level (X: they differ)
  function resolveNode(k) {
    let strong = null, weak = null, low = false, high = false;
    for (const net of nodeNets[k]) for (const d of byNet[net]) {
      const v = d.value;
      if (v === 'Z') continue;
      if (d.strength !== 's') { weak = weak === null || weak === v ? v : 'X'; continue; }
      strong = strong === null || strong === v ? v : 'X';
      if (v === '0') low = true; else if (v === '1') high = true;
    }
    if (strong !== null) return { level: strong, short: low && high, strong: true };
    return { level: weak ?? 'Z', short: false };
  }
  let levels = new Array(N).fill('Z'), shorted = new Array(N).fill(false);
  const queue = [];                         // [{ t, d, v, gen }], by time (a stable order for equal times)
  let time = 0, changes = new Array(N).fill(0), lastChange = new Array(N).fill(-1);

  const powered = (ic) => levels[ic.vcc] === '1' && levels[ic.gnd] === '0' && !(ic.rails?.some(([net, v]) => levels[net] !== v));
  function evaluate(ic) {
    if (ic.analog) { if (ic.analog === anaGen) { anaAt = Infinity; scheduleAnalog(); } return; }   // (its next step)
    if (evaluateDevice(ic, { powered, level: (net) => levels[net], now: () => time, drive, wake: (at) => wake(ic, at), input: (k) => !!state.get(ic.part.id)?.[k], analog: analogIo })) return;
    if (ic.live) {   // (a module: its inputs' levels in, its outputs' out)
      const o = ic.live.run(Object.fromEntries(ic.ins.map((x) => [x.port, levels[x.net]])));
      // (its ports in lower case, a live model's: a composition's level's in upper case too, #7052)
      for (const x of ic.outs) drive(x.d, o[x.port] ?? o[x.port.toLowerCase()] ?? 'X');
      return;
    }
    evaluateIc(ic, { on: powered(ic), levels, gates, drive });
  }
  // an output's new value, after its delay (inertial: a pending change to another value is cancelled)
  function drive(d, v) {
    if (d.pending && d.pending.v === v) return;
    d.gen++;
    d.pending = null;
    if (v === d.value) return;
    const ev = { t: time + d.tpd, d, v, gen: d.gen };
    d.pending = ev;
    let i = queue.length;
    while (i > 0 && queue[i - 1].t > ev.t) i--;
    queue.splice(i, 0, ev);
  }
  // a device evaluated again at `at` (ns), its own time (#5456: an echo's start and its end), as an event of the queue
  function wake(ic, at) {
    const ev = { t: Math.max(at, time), wake: ic };
    let i = queue.length;
    while (i > 0 && queue[i - 1].t > ev.t) i--;
    queue.splice(i, 0, ev);
  }
  // the analog side's next step while its capacitors move (#5382): a wake-up, sooner if a change asks for smaller steps
  function scheduleAnalog() {
    if (!an?.dynamic) return;
    const at = time + an.dtNs;
    if (at < anaAt) { anaAt = at; wake({ analog: ++anaGen }, at); }
  }
  // the levels after a change of drivers: the nodes whose drivers changed (every one after the contacts did, or with a
  // chip's switches, which spread an unknown level from node to node), and the ICs that read a net that changed evaluated (an
  // analog node's level its voltage's, #5382, its capacitors moved on to now first)
  function update() {
    const touched = new Set();
    an?.at(time * 1e-9);
    const all = allMoved || gates.size > 0, n = nodeNets.length;
    if (allMoved) resolved = new Array(n);
    for (let k = 0; k < n; k++) {
      if (all || moved.has(k)) { resolved[k] = resolveNode(k); worked++; }
      if (an?.has(k)) resolved[k] = { level: an.resolve(k, levels[nodeNets[k][0]]), short: resolved[k].short, strong: true };
    }
    spreadUnknown(resolved, nodeOf, gates);   // (a switch neither open nor closed, #9237)
    for (let k = 0; k < n; k++) {
      if (!all && !moved.has(k) && !an?.has(k)) continue;
      const r = resolved[k];
      for (const net of nodeNets[k]) {
        shorted[net] = r.short;
        if (levels[net] !== r.level) { levels[net] = r.level; changes[net]++; lastChange[net] = time; onLevel?.(net, r.level, time); for (const ic of readers[net]) touched.add(ic); }
      }
    }
    allMoved = false;
    moved.clear();
    for (const ic of touched) evaluate(ic);
    for (const ic of comparators) evaluate(ic);
    scheduleAnalog();
    onUpdate?.(time);
  }

  regroup();
  update();
  for (const ic of ics) evaluate(ic);

  /**
   * Runs until the circuit is quiet, at most `maxNs` from now: { quiet, time, oscillating: [net index] } (the nets
   * still changing in the last tenth of the window, when it is not quiet).
   */
  function run({ maxNs = SETTLE_NS, steps = false } = {}) {
    const start = time, end = time + maxNs;
    changes = new Array(N).fill(0);
    // (an analog circuit's own steps alone left, #5382: quiet; the time moving on is advance's, `steps`)
    while (queue.length && queue[0].t <= end && (steps || !queue.every((e) => e.wake?.analog))) {
      time = queue[0].t;
      const woke = new Set();
      let switched = false;
      while (queue.length && queue[0].t === time) {
        const ev = queue.shift();
        if (ev.wake) { woke.add(ev.wake); continue; }
        if (ev.gen !== ev.d.gen) continue;
        ev.d.value = ev.v;
        ev.d.pending = null;
        if (ev.d.gate) switched = true; else stamp(ev.d);   // (a chip's switch is on no net: regroup stamps them all, #10062)
      }
      if (switched) { an?.at(time * 1e-9); regroup(); }
      update();
      for (const ic of woke) evaluate(ic);
    }
    // (quiet: nothing left but a device's own wake-ups, #5456, which a later run or advance reaches)
    const quiet = queue.every((e) => e.wake);
    if (!quiet) time = end;
    const late = end - maxNs / 10;
    return { quiet, time, start, oscillating: quiet ? [] : levels.map((_, i) => i).filter((i) => lastChange[i] >= late) };
  }

  /** One of a part's inputs set (true: a switch on, a button pressed, a clock high; `index`: a DIP switch's lever), now. */
  function set(id, value, index = 0) {
    const st = state.get(id), d = partDef(parts.get(id)?.type);
    if (!st || index < 0 || index >= st.length) throw new Error(`${id}${index ? ` (${index + 1})` : ''} is not a switch, a button or a clock of the circuit`);
    st[index] = !!value;
    const src = sources.get(`${id}:${index}`);
    if (src) { src.value = value ? '1' : '0'; stamp(src); }
    if (d.contacts) regroup();
    update();
    // (a device whose input it is, #5463: a motion sensor's someone moving)
    for (const ic of ics.filter((x) => x.pir && x.part.id === id)) evaluate(ic);
  }

  /** A pin driven from outside (one of `external`), now: its level ('0', '1', 'Z': nothing) and strength ('s' strong,
   *  'w' weak: an AVR's pull-up), #5215. */
  function driveOutside(ref, level, strength = 's') {
    const d = outside.get(ref);
    if (!d) throw new Error(`${ref} is not a pin driven from outside the circuit`);
    if (d.value === level && d.strength === strength) return;
    d.value = level;
    d.strength = strength;
    stamp(d);
    update();
  }

  // a lamp: on (its anode 1, its cathode 0), x (either unknown) or off; on an analog circuit, lit by its current (#5382)
  const lampState = (x) => {
    const i = an?.lamp(x.part, x.index);
    if (i != null) return an.lit(i) ? 'on' : 'off';
    const a = levels[x.anode], k = levels[x.cathode];
    return a === '1' && k === '0' ? 'on' : a === 'X' || k === 'X' ? 'x' : 'off';
  };
  const lit = m.parts.filter((p) => partDefOf(p)?.lamps);
  // (each lamp with its nets, found once: read at every change of a run, #10482; `alone`: its part's only one)
  const lampsOf = lit.map((p) => partLamps(p).map((x, i, all) => ({ ...x, name: partDefOf(p).lamps[i].name, alone: all.length === 1, anode: netOfPin(x.part, x.a), cathode: netOfPin(x.part, x.k) })));
  const lampList = lampsOf.flat();
  const views = deviceViews(ics, { now: () => time, evaluate, update });
  api = {
    nets, run, set, drive: driveOutside,
    /** the simulated time moved on by `ns` (a clock's half period between its ticks), the circuit run meanwhile */
    advance(ns) {
      // (nothing to come and no capacitor to move: only the time, #10520; most of a bench's microseconds)
      if (!queue.length && !an) { changes.fill(0); const start = time; time += ns; return { quiet: true, time, start, oscillating: [] }; }
      const r = run({ maxNs: ns, steps: true });
      if (r.quiet) { time = r.start + ns; if (an) update(); }   // (an analog circuit's capacitors moved on to it too, #5382)
      return { ...r, time };
    },
    /** the time (ns) a device waits for, its next own wake-up (#5456), or null */
    nextWake: () => queue.find((e) => e.wake)?.t ?? null,
    /** whether its parts are still changing (an output's delay under way), or its voltages move in time (#10395) */
    settling: () => queue.some((e) => !e.wake) || !!an?.dynamic,
    /** whether it has an analog part: its voltages solved again at each advance's end */
    analog: !!an,
    /** each logic probe's tip level: 0, 1, Z (open), X */
    probes: () => Object.fromEntries(m.parts.filter((p) => p.type === 'probe').map((p) => [p.id, levels[netOfPin(p.id, 1)]])),
    get time() { return time; },
    level: (net) => levels[net],
    /** the nodes whose level was worked out from their drivers so far (its cost, #10571) */
    nodesWorked: () => worked,
    /** the analog side's time steps so far (0 with none, #10266) */
    analogSteps: () => an?.steps ?? 0,
    /** a net's stamp: the same, its voltage has not changed (#10021); NaN, never the same, on an analog net, whose
     *  voltage moves in time too */
    voltsStamp: (net) => (an?.has(nodeOf[net]) ? NaN : stamps[net]),
    /** a pin's level ('U1.3', or a part id and a pin number) */
    pin: (ref, n) => levels[n == null ? nets.pinNet.get(ref) : netOfPin(ref, n)],
    shorts: () => levels.map((_, i) => i).filter((i) => shorted[i]),
    ...views,
    // (the analog side's views, #5382: core/circuit-analog.js)
    ...analogViews(m, an, views, { nets, netOfPin, lit, level: (net) => levels[net], nodeDrivers: (net) => nodeNets[nodeOf[net]].flatMap((i) => byNet[i]), nodeOf: () => nodeOf, update, retime: () => { for (const ic of ics.filter((x) => x.def.pulse)) evaluate(ic); } }),
    powered: (id) => { const ic = ics.find((x) => x.part.id === id); return ic ? powered(ic) : null; },
    /** each part's lamps: an LED's state, a display's or a bar's list of them */
    leds: () => Object.fromEntries(lampsOf.map((ls, i) => { const s = ls.map(lampState); return [lit[i].id, s.length === 1 ? s[0] : s]; })),
    /** its lamps ({ part, port, name, index, alone }), and their states now, in the same order (core/circuit-lamps.js) */
    lampList, lampStates: () => lampList.map(lampState),
    /** the outputs as the HDL's ports: a lamp's port → '1' while lit */
    outputs: () => Object.fromEntries(lampList.map((x) => [x.port, lampState(x) === 'on' ? '1' : '0'])),
    /** each part's inputs: a level (one), or a list (a DIP switch's) */
    inputs: () => Object.fromEntries([...state].map(([id, st]) => [id, st.length === 1 ? st[0] : [...st]])),
    changed: (net) => changes[net],
  };
  return api;
}

/**
 * A run's messages, as the console says them (the editor's Try it, the MCP server's try_it): the shorts
 * (the nets two outputs drive opposite ways) and an oscillation (the nets still changing after SETTLE_NS).
 */
export function runMessages(sim, r) {
  const out = [];
  for (const i of sim.shorts()) out.push(`ERROR: Short circuit at ${r.time} ns: ${netText(sim.nets.nets[i])} driven to 0 and 1 at once`);
  if (!r.quiet) out.push(`WARNING: The circuit oscillates: still changing ${SETTLE_NS} ns after ${r.start} ns (${r.oscillating.slice(0, 4).map((i) => netText(sim.nets.nets[i])).join('; ')})`);
  return out;
}
