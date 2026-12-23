// Silinx - a multi-device project's System simulated (#4701, docs/SPECIFICATION.md): the System document (core/bench-doc.js)
// made the co-simulation scheduler's system (core/bench-sim.js): each node its engine's adapter (an FPGA node Silinx's
// compiled engine, core/bench-sim-compiled.js, at its board's clock; a microcontroller avr8js, core/bench-sim-avr.js;
// a serial terminal core/bench-sim-terminal.js), each link its wires: a UART link two (a's TX to b's RX, b's TX to a's
// RX), a GPIO link one a pin, from its `out` end, an SPI link four, an I²C link three (SCL, and SDA each way, #5214); a
// circuit node its own (core/bench-sim-circuit.js), a wire each way to an Arduino's pin it wires, one to or from an
// FPGA's port, as the port goes (core/bench-circuit.js, #5215). The FPGA node's pins are its module's ports (a UART's tx and rx); a
// microcontroller's its board's (Serial: D1, D0); a terminal's tx and rx. A UART's RX that no link drives idles at 1.
// Every wire has a fixed latency, a sixteenth of the UART's bit (a wire's 1 µs): the run is exact and deterministic.
//
//   const plan = systemPlan(sys, { ports });          // what to compile: each FPGA node's module, clock and pins
//   const { sim, terminals, wires } = buildSystem(sys, plan, { fpga: { id: { model, pins } }, firmware: { id: { name, data } } });
//   sim.run(10e9); linkTraffic(sim, { frames: wireFrames(wires) });
//
// Isomorphic ES module, no DOM.
import { boardKind, mcuBoard, nodeMcuBoard, linkEnd } from './bench-doc.js';
import { MCU_KINDS } from './device-classes.js';
import { resolveBoard } from './devices.js';
import { SystemSim } from './bench-sim.js';
import { lookahead } from './bench-links.js';
import { adcPins, analogPin } from './bench-analog.js';
import { nodePs } from './zynq-ps-clocks.js';
import { mqttRefusal, isCByChoice } from './bench-plan.js';
import { psPlPlan } from './bench-ps-pl.js';
import { nodeEmio } from './zynq-ps-map.js';
import { psAlone } from './project-devices.js';
import { usbSerialPlan, usbSimNode, usbTerminalId } from './bench-usb-serial.js';
import { realPlan, realWord } from './bench-real.js';
import { nodeKind, nodeKindOf, createNode, psNodeId, cableOf } from './bench-kinds.js';
import { circuitNodePins, circuitLatency } from './bench-circuit.js';
import { takeOwnClocks, sourceNotes } from './bench-own-clock.js';

const CLOCK_NAME = /^(clk|clock|mclk|sys_?clk|clk_?in)$/i;
const periodPs = text => { const m = /^([\d.]+)\s*ns$/i.exec(String(text || '')); return m ? Math.round(Number(m[1]) * 1000) : null; };

/**
 * An FPGA node's main clock: { port, period (ps), hz } (`ports`: its module's, [{ name, dir }]): the input on a pin of
 * a clock of its board (its period), else an input named clk (clock, mclk…) on no pin at the board's first clock's period
 * (one on a button's or a switch's pin is a manual clock, the user's, #8135);
 * 50 MHz when the board says none. null: the module has no such input; with `virtual`, { port: null, … } at the board's
 * first clock's period, the steps a combinational module is run at (#7808: gates-fpga on the bench, as the Board Emulator
 * runs it).
 */
export function fpgaClock(node, ports = [], { virtual = false } = {}) {
  const r = node.board ? resolveBoard(node.board, { variant: node.variant }) : null;
  const clocks = (r?.resources || []).filter(x => x.group === 'Clock' && x.dir === 'in');
  const inputs = ports.filter(p => p.dir === 'in' && (p.width ?? 1) === 1);
  let port = null, res = null;
  for (const p of inputs) {
    const pin = String(node.pins?.[p.name] || '').toUpperCase();
    const c = pin && clocks.find(x => x.pins.some(q => String(q).toUpperCase() === pin));
    if (c) { port = p.name; res = c; break; }
  }
  // (an input named clk on a pin of the board that is no clock's, a button or a switch: a manual clock, never driven,
  // as the Board Emulator's #347, #8135)
  if (!port) { port = inputs.find(p => CLOCK_NAME.test(p.name) && !node.pins?.[p.name])?.name ?? null; res = clocks.find(c => periodPs(c.extra?.period)); }
  if (!port && !virtual) return null;
  const period = periodPs(res?.extra?.period) ?? 20000;
  return { port, period, hz: Math.round(1e12 / period) };
}

/** The other clocks of its board an FPGA node's module has inputs on (`main`: its main clock's port): their ports, which a
 *  run does not drive (#5499). */
export function undrivenClocks(node, ports = [], main = null) {
  const r = node.board ? resolveBoard(node.board, { variant: node.variant }) : null;
  const pins = new Set((r?.resources || []).filter(x => x.group === 'Clock' && x.dir === 'in').flatMap(x => x.pins.map(p => String(p).toUpperCase())));
  return ports.filter(p => p.dir === 'in' && (p.width ?? 1) === 1 && p.name !== main && pins.has(String(node.pins?.[p.name] || '').toUpperCase())).map(p => p.name);
}

export { psNodeId } from './bench-kinds.js';   // (a Zynq FPGA node's PS, a node of the run of its own, #4689: its name)

// a link's end: its node, its interface and the node's pins for it ({ tx, rx } a UART's; pins a GPIO's)
function endOf(sys, end) {
  const e = linkEnd(end), n = e && sys.nodes.find(x => x.id === e.node), f = n?.interfaces.find(x => x.name === e.iface);
  if (!f) return null;
  // (a real board's, #9248: its serial port's)
  if (n.real && f.kind === 'uart') return { n, f, tx: 'tx', rx: 'rx' };
  // (a Zynq's PS UART: its PS's node's TX and RX, #4689)
  if (f.ps && n.kind === 'fpga') return n.ps && nodePs(n) ? { n: { id: psNodeId(n.id), kind: 'ps' }, f, tx: 'tx', rx: 'rx' } : { n, f };
  // (an FPGA's bus bit led<0>, as the UCF writes it: the scheduler's led[0], #5213)
  if (f.kind === 'gpio') return { n, f, pins: n.kind === 'fpga' ? f.pins.map(p => String(p).replace(/<(\d+)>$/, '[$1]')) : f.pins };
  if (f.kind === 'spi') { const s = n.kind === 'mcu' ? mcuBoard(n.board)?.spis?.[f.name] : f; return s ? { n, f, spi: { sck: s.sck, mosi: s.mosi, miso: s.miso, ss: s.ss } } : null; }
  if (f.kind === 'i2c') { const s = n.kind === 'mcu' ? mcuBoard(n.board)?.i2cs?.[f.name] : f; return s ? { n, f, i2c: { scl: s.scl, sda: s.sda } } : null; }
  if (f.kind === 'mqtt') return { n, f, mqtt: true };
  if (n.kind === 'fpga') return { n, f, tx: f.tx, rx: f.rx };
  if (n.kind === 'mcu') { const u = nodeMcuBoard(n)?.uarts[f.name]; return u ? { n, f, tx: u.tx, rx: u.rx } : null; }
  return { n, f, tx: 'tx', rx: 'rx' };
}

/**
 * What to simulate: { fpga: [{ id, module, clock, pins }] (each FPGA node: its module, its clock ({ port, period, hz }),
 * the output pins its links read), circuits: [{ id, model, latency, pins }] (each circuit node: its circuit, its wires'
 * latency (circuitLatency's, #5384), its pins of the nodes, #5215; clocks: [{ name, half (ps) }], its pins a board's clock
 * ticks, #8971; still: its clock sources that are an FPGA's own clock, #11163), clockNotes: what is said of them (sourceNotes', by `written`, { node: the Hz its design is
 * written for }), mirrors: [{ node, pin, circuit, name }] (an FPGA's input a board's control sets, its circuit's pin set
 * to it too, #8971), wires: [{ name, link, kind, from, to, baud, frame,
 * latency }], idle: [{ node, pin, value, held }] (held: a GPIO
 * input held at 0, its link cut, #5581), usb: [usbSerialOf's] (a board's USB serial port, core/bench-usb-serial.js, #5885), ps: [{ id, node, program, pl }] (a Zynq FPGA node's PS and its program, #4689;
 * pl: its PS–PL registers, { regs, fclkHz }, when its map is read, `psMaps`: { id: its psMap's register map }, or its
 * program's function in the PL, fn: { name, base, regs }, #9246, `psFns`: { id: core/zynq-pl-fn.js's }; its
 * registers' wires the plan's, core/bench-ps-pl.js; emio: its GPIO's lines over EMIO, [{ line, dir }], #9245), real:
 * [{ id, link, baud, frame, unjoined: [pin] }] (a real board, core/bench-real.js, #9248; unjoined: its pins a circuit
 * wires, which do not reach it), errors: [text] }
 * (`ports`: { module: [{ name, dir, width }] }, `nodePorts`: { id: them } first, two devices' modules of one name told apart, #10308; `circuits`: { id: its circuit, read }). An error: the System cannot be
 * simulated (a node with no module, no clock, no firmware, no circuit; a circuit's board that names no node).
 */
export function systemPlan(sys, { ports = {}, circuits = {}, psMaps = {}, psFns = {}, nodePorts = {}, written = {} } = {}) {
  const clockNotes = [], errors = [], wires = [], idle = [], mirrors = [], outs = new Map();
  const fpga = [], circ = [], ps = [], real = [];
  for (const n of sys.nodes) {
    // (a real board, #9248: nothing of it compiled nor read)
    if (n.real) { const r = realPlan(sys, n); if (r.error) errors.push(r.error); else real.push({ ...r, unjoined: [] }); continue; }
    if (n.kind === 'fpga') {
      // (its PS, a Zynq board's with a program, #4689)
      if (n.ps && nodePs(n)) {
        const emio = nodeEmio(n).map(({ line, dir }) => ({ line, dir }));   // (its GPIO's lines over EMIO, #9245)
        ps.push({ id: psNodeId(n.id), node: n.id, program: n.ps, ...(n.psEngine === 'arm' ? { engine: 'arm' } : {}), ...(emio.length ? { emio } : {}) });
      }
      // (its program alone on its board's EMIO lines, no module of its own, #9657: its PL its function's hardware, if any)
      const alone = psAlone(n) && ps.find(x => x.node === n.id);
      if (alone) {
        const f = psFns[n.id];
        if (!f) continue;
        const r = psPlPlan(n, null, [], alone.id, f);
        errors.push(...r.errors);
        alone.pl = { regs: r.regs, fclkHz: r.fclkHz, fn: { name: f.name, base: f.base, regs: f.regs } };
        continue;
      }
      if (!n.module) { errors.push(`${n.id}: no top module (Set as Top Module on one of its modules)`); continue; }
      // (a module with no clock, combinational, run at its board's clock's steps, #7808)
      let clock = fpgaClock(n, nodePorts[n.id] ?? ports[n.module] ?? [], { virtual: true });
      outs.set(n.id, new Set());
      // (its PS–PL registers: the PS's slave's wires to the module and back, its clk FCLK_CLK0, #4689)
      const q = ps.find(x => x.node === n.id);
      const fn = psFns[n.id] ?? null;
      if (q && (psMaps[n.id] || fn)) {
        const r = psPlPlan(n, psMaps[n.id] ?? null, nodePorts[n.id] ?? ports[n.module] ?? [], q.id, fn);
        errors.push(...r.errors);
        q.pl = { regs: r.regs, fclkHz: r.fclkHz, ...(r.irq ? { irq: true } : {}), ...(fn ? { fn: { name: fn.name, base: fn.base, regs: fn.regs } } : {}) };
        wires.push(...r.wires);
        for (const p of r.reads) outs.get(n.id).add(p);
        if (r.fclk && r.fclk === clock.port) clock = { port: clock.port, period: Math.round(1e12 / r.fclkHz), hz: r.fclkHz };
      }
      fpga.push({ id: n.id, module: n.module, clock, pins: [] });
    } else if (isCByChoice(n) && !n.firmware) errors.push(`${n.id}: no firmware: a .hex of the project (its Build's)`);
    else if (n.kind === 'mcu' && !n.firmware) errors.push(`${n.id}: no ${MCU_KINDS[boardKind(mcuBoard(n.board))]?.firmware ?? 'firmware: a .hex or an .elf of the project'}`);
    else if (n.kind === 'circuit' && !n.circuit) errors.push(`${n.id}: no circuit: a .circ.json of the project`);
    else if (n.kind === 'circuit' && !circuits[n.id]) errors.push(`${n.id}: its circuit ${n.circuit} not read`);
  }
  const driven = new Set();
  for (const l of sys.links) {
    const a = endOf(sys, l.a), b = endOf(sys, l.b);
    if (!a || !b) { errors.push(`${l.id}: an end unknown`); continue; }
    const wire = (from, to, i, kind, uart) => {
      wires.push({ name: i == null ? `${l.id}_${from.n.id}` : `${l.id}_${i}`, link: l.id, kind, from: `${from.n.id}.${from.pin}`, to: `${to.n.id}.${to.pin}`, ...uart });
      outs.get(from.n.id)?.add(from.pin);
      driven.add(`${to.n.id}.${to.pin}`);
    };
    if (l.kind === 'mqtt') {
      // (an MQTT link, #5500: its messages up to the broker and down to the client, each a wire of its own, `<link>_up`
      // and `<link>_down`, at the network's latency)
      const [c, k] = a.n.kind === 'broker' ? [b, a] : [a, b], why = mqttRefusal(c.n);
      if (why) { errors.push(why); continue; }
      wires.push({ name: `${l.id}_up`, link: l.id, kind: 'mqtt', from: `${c.n.id}.net_tx`, to: `${k.n.id}.rx_${c.n.id}` });
      wires.push({ name: `${l.id}_down`, link: l.id, kind: 'mqtt', from: `${k.n.id}.tx_${c.n.id}`, to: `${c.n.id}.net_rx` });
    } else if (l.kind === 'uart') {
      const uart = { baud: a.f.baud, frame: a.f.frame };
      for (const [s, d] of [[a, b], [b, a]]) if (s.tx && d.rx) wire({ n: s.n, pin: s.tx }, { n: d.n, pin: d.rx }, null, 'uart', uart);
    } else if (l.kind === 'spi') {
      // (the master's SCK, MOSI and SS to the peripheral, its MISO back: four wires, `<link>_sck`…, #5214)
      const [m, p] = a.n.kind === 'mcu' ? [a, b] : [b, a];
      for (const k of ['sck', 'mosi', 'ss', 'miso']) {
        const [s, d] = k === 'miso' ? [p, m] : [m, p];
        if (s.spi[k] && d.spi[k]) wire({ n: s.n, pin: s.spi[k] }, { n: d.n, pin: d.spi[k] }, k, 'spi', { hz: m.f.hz, mode: m.f.mode, line: k });
      }
    } else if (l.kind === 'i2c') {
      // (the master's SCL to the peripheral; SDA a wire each way, each end's pulling it low or releasing it: `<link>_scl`,
      // `<link>_sda` the master's, `<link>_sda_back` the peripheral's, #5214)
      const [m, p] = a.n.kind === 'mcu' ? [a, b] : [b, a];
      const i2c = line => ({ hz: m.f.hz, line });
      if (m.i2c.scl && p.i2c.scl) wire({ n: m.n, pin: m.i2c.scl }, { n: p.n, pin: p.i2c.scl }, 'scl', 'i2c', i2c('scl'));
      if (m.i2c.sda && p.i2c.sda) {
        wire({ n: m.n, pin: m.i2c.sda }, { n: p.n, pin: p.i2c.sda }, 'sda', 'i2c', i2c('sda'));
        wire({ n: p.n, pin: p.i2c.sda }, { n: m.n, pin: m.i2c.sda }, 'sda_back', 'i2c', i2c('sda_back'));
      }
    } else {
      const [s, d] = a.f.dir === 'out' ? [a, b] : [b, a];
      s.pins.forEach((p, i) => { if (d.pins[i]) wire({ n: s.n, pin: p }, { n: d.n, pin: d.pins[i] }, s.pins.length > 1 ? i : null, 'wire', {}); });
    }
  }
  // (a circuit node's pins: a wire from each node's pin the circuit reads, one to each it drives, #5215)
  for (const n of sys.nodes.filter(x => x.kind === 'circuit' && circuits[x.id])) {
    const r = circuitNodePins(sys, n, circuits[n.id], { ports, nodePorts });
    errors.push(...r.problems.filter(x => x.severity === 'error').map(x => x.message));
    // (its wires' latency: an SPI part's, a sixteenth of its SCK, #5384)
    const lat = circuitLatency(n, circuits[n.id]), latency = lat.latency == null ? {} : { latency: lat.latency, said: lat.said };
    const clocks = [];
    // (a real board's pins, #9248: only its serial port is on the bench)
    for (const q of r.pins) real.find(x => x.id === q.node)?.unjoined.push(q.pin);
    r.pins = r.pins.filter(q => !real.some(x => x.id === q.node));
    // (a clock source above 50 Hz an FPGA's own clock, #11163: no wire of the run, its engine at its frequency)
    clockNotes.push(...sourceNotes(circuits[n.id], r.pins, id => fpga.some(f => f.id === id), written));
    const { taken, still } = takeOwnClocks(circuits[n.id], r.pins, fpga);
    r.pins = r.pins.filter(q => !taken.has(q.name));
    for (const q of r.pins) {
      const name = `${n.id}_${q.part}_${q.pin}`;
      // (a board's own control on its design's input, #8971: its clock's ticks at its period, else the level the board
      // sets the input to, mirrored, `mirrors`)
      if (q.board) {
        const c = fpga.find(f => f.id === q.node)?.clock;
        if (c?.port && c.port === q.nodePin) clocks.push({ name: q.name, half: Math.round(c.period / 2) });
        else mirrors.push({ node: q.node, pin: q.nodePin, circuit: n.id, name: q.name });
        continue;
      }
      // (a net of meters and probes alone reads the pin, #8844: what drives it, a link's other end, else the node's pin)
      if (q.to === 'read') {
        const by = wires.filter(w => w.to === `${q.node}.${q.nodePin}`);
        const from = by.length ? by.map(w => w.from) : q.own ? [`${q.node}.${q.nodePin}`] : [];
        if (from.length === 1) { wires.push({ name, link: n.id, kind: 'wire', from: from[0], to: `${n.id}.${q.name}`, ...latency }); if (!by.length) outs.get(q.node)?.add(q.nodePin); }
        continue;
      }
      if (q.to !== 'node') { wires.push({ name, link: n.id, kind: 'wire', from: `${q.node}.${q.nodePin}`, to: `${n.id}.${q.name}`, ...latency }); outs.get(q.node)?.add(q.nodePin); }
      if (q.to !== 'circuit') { wires.push({ name: q.to === 'both' ? `${name}_back` : name, link: n.id, kind: 'wire', from: `${n.id}.${q.name}`, to: `${q.node}.${q.nodePin}`, ...latency }); driven.add(`${q.node}.${q.nodePin}`); }
      // (a pin on the node's ADC: its voltage too, on its voltage pins, #9268: core/bench-analog.js; an FPGA's its package pin's)
      const adc = q.to !== 'circuit' ? adcPins(sys.nodes.find(x => x.id === q.node)) : [], at = q.loc == null ? q.nodePin : String(q.loc).toUpperCase();
      if (adc.includes(at)) q.analog = at;
      if (q.analog) wires.push({ name: `${name}_volts`, link: n.id, kind: 'analog', from: `${n.id}.${analogPin(q.name)}`, to: `${q.node}.${analogPin(q.analog)}` });
    }
    circ.push({ id: n.id, model: circuits[n.id], latency: lat, ...(clocks.length ? { clocks } : {}), ...(still.length ? { still } : {}), pins: r.pins.map(q => ({ name: q.name, part: q.part, n: q.n, ...(q.to === 'both' ? { node: q.node, nodePin: q.nodePin } : {}), ...(q.analog ? { analog: true } : {}) })) });
  }
  // (a processor board's USB serial port its UART's no link takes: a terminal of its own, `<id>.usb`, #5885)
  const heldPins = (sys.held ?? []).flatMap(end => (endOf(sys, end)?.pins ?? []).map(pin => `${linkEnd(end).node}.${pin}`));
  const usb = usbSerialPlan(sys, wires, heldPins);
  for (const u of usb) driven.add(`${u.node}.${u.rx}`);
  // (a UART's RX no link drives: idle at 1; a board's whose RX nothing on it drives floats, a micro:bit's P2, #6646)
  for (const n of sys.nodes) for (const f of n.interfaces) {
    const e = f.kind === 'uart' && !mcuBoard(n.board)?.rxFloats ? endOf(sys, `${n.id}.${f.name}`) : null;
    if (e?.rx && !driven.has(`${e.n.id}.${e.rx}`)) idle.push({ node: e.n.id, pin: e.rx, value: 1 });
  }
  // (a GPIO input whose link's other node does not run: held at 0, #5581: core/bench-alone.js's `held`)
  for (const end of sys.held ?? []) for (const pin of endOf(sys, end)?.pins ?? []) idle.push({ node: linkEnd(end).node, pin, value: 0, held: true });
  for (const f of fpga) f.pins = [...outs.get(f.id)];
  return { fpga, circuits: circ, wires, idle, mirrors, ps, usb, real, errors, ...(clockNotes.length ? { clockNotes } : {}) };
}

/** The frames of the plan's UART wires ({ name: '8N1' }), for linkTraffic. */
export const wireFrames = wires => Object.fromEntries(wires.filter(w => w.kind === 'uart').map(w => [w.name, w.frame]));

/**
 * The scheduler's system of a plan: { sim, terminals: Map(id → TerminalNode), wires }. fpga: { id: { model, pins } }
 * (compiledNodeModel's, its pins the plan's); firmware: { id: { name, data } } (a microcontroller's .hex text or .elf bytes);
 * psFns: { id: { model, pins } } (a PS node's function in the PL's, #9246); real: { id: channel } (each real board's, core/bench-real.js), clock: their RealTimeClock (a test's own).
 */
export function buildSystem(sys, plan, { fpga = {}, psFns = {}, firmware = {}, real = {}, clock = null } = {}) {
  if (plan.errors.length) throw new Error(plan.errors[0]);
  const sim = new SystemSim();
  const terminals = new Map(), made = new Map();
  const ctx = { sys, plan, fpga, psFns, firmware, real, clock };
  // (each node by its kind, core/bench-kinds.js, #6189: an unknown kind or board an error; a microcontroller's terminal
  // its console's, `<id>.repl`, an RP2040's and an ESP32's, #5494, #5495, or its own USB's, `<id>.usb`, a Leonardo's, #10121; a broker's its traffic's, #5500)
  for (const n of sys.nodes) {
    // (a Zynq with no module of its own, #9657: its PS alone)
    const k = nodeKindOf(n), r = psAlone(n) ? null : createNode(n, ctx);
    if (r) { sim.addNode(n.id, r.node); made.set(n.id, { k, node: r.node }); }
    if (r?.terminal) terminals.set(k.repl ? `${n.id}.repl` : mcuBoard(n.board)?.usbCdc ? usbTerminalId(n.id) : n.id, r.terminal);
    // (a Zynq FPGA node's PS, its program in a Worker of its own, #4689, or its compiled one's emulator, #4690)
    for (const q of (plan.ps ?? []).filter(x => x.node === n.id)) sim.addNode(q.id, nodeKind(q.engine === 'arm' ? 'zynq-ps-arm' : 'zynq-ps').create(q, ctx).node);
  }
  // (a board's USB serial port, its terminal, #5885)
  for (const u of plan.usb ?? []) { const r = nodeKind('usb-terminal').create(u, ctx); sim.addNode(usbSimNode(u.node), r.node); terminals.set(u.id, r.terminal); }
  // (a circuit's pin a microcontroller's: weak while its kind says the pin is pulled, an AVR's input with its pull-up,
  // #5215, a PIC24's its board or its port pulls, #5484, a Pico's input with its pull-up or pull-down, #6072; a set-up
  // step of the circuit's node, done again after a restore)
  for (const c of plan.circuits ?? []) for (const q of c.pins.filter(x => x.node)) {
    const m = made.get(q.node), pulled = m?.k.pull ? () => m.k.pull(m.node, q.nodePin) : () => false;
    made.get(c.id).node.setup(e => e.weakWhile(q.name, () => !!pulled()));
  }
  for (const w of plan.wires) {
    // (an SPI or I²C wire: a sixteenth of its clock's period, the peripheral's answer in time for the master's next edge;
    // SS and I²C's lines pulled up, #5214; a UART's line too, at rest while its transmitter is not enabled yet: an AVR's D1
    // an input before Serial.begin, #5561)
    const latency = lookahead({ protocol: w.kind, baud: w.baud, hz: w.hz, latency: w.latency });   // (an MQTT wire's: the network's, 1 ms; a circuit's with an SPI part, #5384)
    sim.link({ name: w.name, from: w.from, to: w.to, kind: w.kind === 'uart' ? 'uart' : 'wire', baud: w.baud, latency, pull: w.line === 'ss' || w.kind === 'i2c' || w.kind === 'uart' ? 1 : null, cable: cableOf(sys, plan, w) });
  }
  // (an FPGA's input its board's control sets, its circuit's pin set to it too, #8971)
  for (const m of plan.mirrors ?? []) {
    const a = sim.nodes.get(m.node), c = sim.nodes.get(m.circuit), set = a.setPin.bind(a);
    a.setPin = (pin, value) => { set(pin, value); if (pin === m.pin) c.setPin(m.name, value); };
  }
  for (const { node, pin, value } of plan.idle) sim.nodes.get(node).setPin(pin, value);
  for (const r of plan.real ?? []) if (r.unjoined.length) sim.log.push({ node: r.id, kind: 'warning', time: 0, text: `${realWord(r)}, only its serial port is on the bench: its ${r.unjoined.join(', ')} in the circuit ${r.unjoined.length > 1 ? 'are' : 'is'} left out` });
  return { sim, terminals, wires: plan.wires };
}
