// Silinx - a circuit as a System's node (#5215, the Systems' phase 2, docs/SPECIFICATION.md): what lies between the boards (a
// level shifter, LEDs, buttons), a circuit of the project whose boards (core/circuit-boards.js: an Arduino, an FPGA board)
// are the System's nodes their labels name (a board labelled `uno` is the node uno; no label: its id). Each pin of a
// board the circuit wires to something is a pin of that node: an Arduino's its board's pin (D2; SDA and SCL its A4 and A5),
// both ways (an AVR's pin is an input or an output as its program says); an FPGA board's the port of its node's module on
// that package pin (its UCF's), the way the port goes (an output drives the circuit, an input reads it), else its Zynq's PS's
// EMIO line there (#9245: the PS's node's pin, `<id>_ps`'s emio_<line>, both ways on a header). One resolution
// for the System's check (core/bench-check-circuit.js) and its plan (core/bench-build.js). Isomorphic module.
import { partDefOf, supplyPins } from './circuit-parts.js';
import { circuitNets, netSupply } from './circuit-net.js';
import { mcuBoard, nodeMcuBoard } from './bench-doc.js';
import { nameOf } from './part-names.js';
import { overvoltage, OVERVOLTAGE, notHigh } from './bench-ports.js';
import { emioPin, nodeEmio, psNodeId } from './zynq-ps-map.js';

const lc = (s) => String(s).toLowerCase();
// (the parts that only read a net: an oscilloscope, a voltmeter, a logic probe)
const READERS = new Set(['meter', 'probe']);
const portBase = (name) => { const m = /^(.+?)<(\d+)>$/.exec(name); return m ? { base: m[1], bit: Number(m[2]) } : { base: name, bit: null }; };

/** The node a board part of a circuit names: its label, else its id. */
export const boardNodeId = (p) => p.label || p.id;

// what a net has that is no board's I/O (#5498), (net) => { high, needs, pulled }: `high` the pins that hold it at a supply's level
// [{ part, pin, volts, from }], a supply's rail, or an output of an IC of one supply, at the level of the rail its VCC is on;
// `needs` the inputs of such an IC [{ part, pin, volts, vih }]; `pulled`: a pull resistor on it, or a resistor to a rail, so that an
// output off leaves it high. An open-collector output, an IC of two supplies (a level shifter), one whose VCC is on no rail and
// a module's pins have no level known: not among them.
function netHolds(m, nets, icVih) {
  const defs = new Map(m.parts.map((p) => [p.id, partDefOf(p)]));
  const rails = (net) => (nets.nets[net]?.pins ?? []).flatMap((q) => supplyPins(defs.get(q.part)).filter((x) => x.n === q.n && x.value === '1').map((x) => ({ part: q.part, pin: q.name, volts: x.volts, from: `a supply, ${x.volts} V` })));
  const vccOf = (part) => { const v = defs.get(part).pins.filter((x) => x.dir === 'vcc'); return v.length === 1 ? rails(nets.pinNet.get(`${part}.${v[0].n}`))[0]?.volts ?? null : null; };
  const far = (q) => (defs.get(q.part)?.pins ?? []).filter((x) => x.n !== q.n).map((x) => nets.pinNet.get(`${q.part}.${x.n}`));
  return (net) => {
    const on = nets.nets[net]?.pins ?? [], ics = (dir) => on.filter((q) => q.dir === dir && defs.get(q.part)?.kind === 'ic').map((q) => ({ part: q.part, pin: q.name, volts: vccOf(q.part) })).filter((q) => q.volts);
    return { high: [...rails(net), ...ics('out').map((q) => ({ ...q, from: `powered at ${q.volts} V` }))],
      needs: ics('in').map((q) => ({ ...q, vih: icVih(defs.get(q.part).family, q.volts) })),
      pulled: on.some((q) => q.dir === 'weak' || (defs.get(q.part)?.type === 'resistor' && far(q).some((x) => rails(x).length))) };
  };
}

// the levels on the nets of a board's pins (`pins`, circuitNodePins's), #5498, each mismatch once a net: an output, an IC's and a
// supply's rail among them, on an input of a lower level (its lowest, one that takes 5 V aside; what drives it, its highest),
// and one of a higher level that may not read its high (core/bench-ports.js notHigh: the input that needs the most; not where a
// resistor pulls the net up). A microcontroller's pin whose way is not known may be either: after the ones known to drive,
// and said with the condition; an analog one (A0) may read a voltage, no 1: not said to need one.
function levelProblems(n, pins, { of, wayOf, holds, who }, { err, warn }) {
  for (const net of new Set(pins.map((x) => x.net))) {
    const { high, needs, pulled } = holds(net);
    const on = pins.filter((x) => x.net === net && x.volts != null).map((x) => ({ ...x, ...of(x), way: { circuit: 'out', node: 'in', both: wayOf(x) }[x.to] ?? (x.to === 'both' ? null : 'read') }));
    const drivers = [...high, ...on.filter((x) => x.way === 'out' || x.way === null).map((x) => ({ ...x, from: `${x.node}'s, ${x.volts} V`, maybe: !x.way }))];
    const reads = on.filter((x) => x.way === 'in' || x.way === null);
    const text = (h, f, why) => `${n.id}: ${who(h.part)} ${h.pin} (${h.from}) and ${who(f.part)} ${f.pin} (${f.node ? `${f.node}'s${f.loc ? ` ${f.port}, pin ${f.loc}` : ''}, ` : ''}a ${f.volts} V input) are on one net: ${h.maybe ? `if ${who(h.part)} ${h.pin} drives it, ` : ''}${why}`;
    const tops = [...drivers].sort((a, b) => !!a.maybe - !!b.maybe || b.volts - a.volts);
    const over = (h, x) => overvoltage(h.volts, x.volts) && !(x.takes5V && h.volts <= 5);
    const f = reads.filter((x) => drivers.some((h) => over(h, x))).sort((a, b) => a.volts - b.volts)[0];
    if (f) (OVERVOLTAGE === 'error' ? err : warn)(text(tops.find((h) => over(h, f)), f, 'the real board may be damaged; use a level shifter or a divider'));
    // (what drives it: the ones known to, else those that may; its high their highest's)
    const known = drivers.filter((x) => !x.maybe), by = (known.length ? known : drivers).sort((a, b) => (b.voh ?? b.volts) - (a.voh ?? a.volts))[0];
    if (!by || pulled) continue;
    const low = [...reads.filter((x) => x.way === 'in' || (known.length && !/^A\d/.test(x.nodePin))), ...needs].filter((x) => notHigh(by, x)).sort((a, b) => b.vih - a.vih)[0];
    if (low) warn(text(by, low, notHigh(by, low)));
  }
}

/**
 * A circuit node's boards and pins: { boards: [{ part, title, node }] (the nodes it reaches), pins: [{ name (its pin of
 * the node: 'A1:D2'), part, n, pin ('D2', 'JB1'), node, nodePin (the node's pin: 'D2', 'led[0]'), to ('both': an
 * Arduino's; 'circuit': an FPGA's output drives it; 'node': it drives an FPGA's input; 'read': a net of meters and probes
 * alone, which reads the node's pin and drives nothing, #8844; own: a microcontroller's, which may drive it; board: a board's own
 * I/O on its design's input, its control's, #8971), volts, loc, port }], problems:
 * [{ severity, message }] }. `n` the circuit node, `m` its circuit (normalized), `ports`: { module: [{ name, dir, width }]
 * or null } (null: the modules' ports not known, an FPGA's pins not resolved), `nodePorts`: { id: them } first (#10308); the check's (core/bench-check-circuit.js): `levelsOf`(a pin
 * of them): { vih, voh, takes5V }, `icVih` an IC's inputs' (core/part-datasheet.js); `wayOf`(a microcontroller's pin): 'in' or 'out', or null, not known.
 */
export function circuitNodePins(sys, n, m, { ports = null, nodePorts = {}, levelsOf = () => ({}), icVih = () => null, wayOf = () => null } = {}) {
  const problems = [], boards = [], pins = [];
  const err = (message) => problems.push({ severity: 'error', message }), warn = (message) => problems.push({ severity: 'warning', message });
  const nets = circuitNets(m), seen = new Set(), names = new Map(m.parts.map((p) => [p.id, nameOf(p)])), who = (id) => names.get(id) ?? id;   // (what a message calls a part, #11303)
  // (a net whose other pins are all meters' and probes': an oscilloscope's channel on a UART's RX, #8844)
  const kindOf = new Map(m.parts.map((p) => [p.id, partDefOf(p)?.kind]));
  const readsOnly = (net, part, n) => net.pins.every((x) => (x.part === part ? x.n === n : READERS.has(kindOf.get(x.part))));
  for (const p of m.parts) {
    const d = partDefOf(p);
    // (an FPGA's own chip, #6840: its package's every pin its node's, the pin's name its LOC, #8049)
    const chip = d?.kind === 'chip' && !mcuBoard(d.board);
    if (d?.kind !== 'board' && !(d?.kind === 'chip' && mcuBoard(d.board)) && !chip) continue;   // (a microcontroller's chip its board's, #7662)
    const id = boardNodeId(p), T = sys.nodes.find((x) => x.id === id);
    if (!T && n.off?.includes(id)) continue;   // (a device the run leaves out, #11285: there, its pins driven by nothing)
    if (!T) { err(`${n.id}: its circuit's ${p.id} (${d.title}) names no device: its label, ${id}, is to be a device's id`); continue; }
    // (a microcontroller's board: an Arduino's, an ESP32's, a Pico's, #5898)
    const mcu = !!mcuBoard(d.board);
    if (chip ? T.kind !== 'fpga' || T.board || `chip:${T.chip}` !== p.type : mcu ? T.kind !== 'mcu' || T.board !== d.board : T.kind !== 'fpga' || T.board !== d.board) {
      err(`${n.id}: its circuit's ${p.id} is ${/^Arduino /.test(d.title) ? 'an' : 'a'} ${d.title}, the device ${T.id} ${T.kind === 'mcu' || T.kind === 'fpga' ? `is on ${T.board ?? (T.chip ? `its chip ${String(T.chip).toUpperCase()}` : 'no board')}` : `is a ${T.kind}`}`);
      continue;
    }
    boards.push({ part: p.id, title: d.title, node: T.id });
    const emio = nodeEmio(T);   // (its PS's GPIO lines over EMIO, #9245)
    const ps = nodePorts[T.id] ?? (ports && T.kind === 'fpga' ? Object.entries(ports).find(([k]) => lc(k) === lc(T.module ?? ''))?.[1] ?? null : null);
    for (const q0 of d.pins.filter((x) => chip || x.dir === 'board')) {
      const q = chip ? { ...q0, loc: q0.name } : q0;
      const net = nets.nets[nets.pinNet.get(`${p.id}.${q.n}`)];
      if (!net || (!net.wires.length && !net.pins.some((x) => x.part !== p.id))) continue;   // (wired to nothing: not the System's)
      const pin = { name: `${p.id}:${q.name}`, part: p.id, n: q.n, pin: q.name, node: T.id, volts: q.volts ?? null, net: nets.pinNet.get(`${p.id}.${q.n}`) };
      // (the port of the node's module on that package pin, as its UCF says: led<0>, the scheduler's led[0]; else its PS's EMIO line)
      const at = String(q.loc).toUpperCase(), key = Object.keys(T.pins || {}).find((k) => String(T.pins[k]).toUpperCase() === at);
      const line = key == null ? emio.find((x) => x.loc === at) : null;
      if (mcu) {
        // (a board's chip on some of its lines alone, #10068: those of its socket U5 on the PICDEM 4)
        const { lines, mcu: name } = nodeMcuBoard(T), l = String(q.as ?? q.name).toUpperCase(), own = lines ? lines[l] : l;
        if (!own) { warn(`${n.id}: ${who(p.id)} ${q.name} is wired in the circuit, but no pin of ${T.id}'s ${name} is on it`); continue; }
        Object.assign(pin, { nodePin: own, to: 'both' });
      }
      else if (line) {
        if (!T.ps) { warn(`${n.id}: ${who(p.id)} ${q.name} (pin ${q.loc}) is ${T.id}'s PS's EMIO line ${line.line}, but it has no PS program: not simulated`); continue; }
        Object.assign(pin, { node: psNodeId(T.id), nodePin: emioPin(line.line), port: `EMIO line ${line.line}`, loc: q.loc, to: { in: 'node', out: 'circuit', inout: 'both' }[line.dir] });
      } else {
        if (key == null) { warn(`${n.id}: ${who(p.id)} ${q.name} (pin ${q.loc}) is wired in the circuit, but no port of ${T.id}'s module is on that pin`); continue; }
        const { base, bit } = portBase(key), def = ps?.find((x) => lc(x.name) === lc(base));
        if (ps && !def) { warn(`${n.id}: ${who(p.id)} ${q.name} is ${T.id}'s ${key} (pin ${q.loc}), no port of ${T.module}`); continue; }
        if (def?.dir === 'inout') { warn(`${n.id}: ${who(p.id)} ${q.name} is ${T.id}'s ${key}, an inout port: not joined to the circuit yet (an input or an output)`); continue; }
        const one = (def?.width ?? 1) === 1;
        Object.assign(pin, { nodePin: bit == null || (def && one) ? base : `${base}[${bit}]`, port: key, loc: q.loc, to: def?.dir === 'out' ? 'circuit' : 'node' });
      }
      // (a board's own I/O an input of its design, #8971: its control drives it, as on the real board: a switch's, a button's
      // level, its clock's ticks; the circuit reads it, a part's output on it a short)
      if (q.onboard && pin.to === 'node') Object.assign(pin, { to: 'read', board: true });
      else if (pin.to !== 'circuit' && readsOnly(net, p.id, q.n)) Object.assign(pin, { to: 'read', ...(mcu ? { own: true } : {}) });
      // (a node's pin once: an Uno's SDA is its A4)
      const k = `${pin.node}.${pin.nodePin}`;
      if (seen.has(k)) continue;
      seen.add(k);
      pins.push(pin);
    }
  }
  // (an FPGA's output, or a board's own control, #8971, on a net a part's output, the supply or another of them drives too,
  // #8931: Check's shorts, as core/circuit-check.js says them; once a net)
  const said = new Set(), drives = (x) => x.to === 'circuit' || x.board;
  for (const f of pins.filter(drives)) {
    if (said.has(f.net)) continue;
    said.add(f.net);
    const net = nets.nets[f.net], sup = netSupply(net);
    const text = [...pins.filter((x) => x.net === f.net && drives(x)).map((x) => `${who(x.part)} ${x.pin}`), ...net.pins.filter((q) => q.dir === 'out' && !q.tri).map((q) => `${who(q.part)} ${q.name}`)];
    if (sup.vcc || sup.gnd) err(`${n.id}: Short circuit: ${text.join(', ')} drive${text.length > 1 ? '' : 's'} the supply's ${sup.vcc ? '+' : '−'} rail`);
    else if (text.length > 1) err(`${n.id}: Short circuit: ${text.join(' and ')} drive one net (a short whenever they differ)`);
  }
  levelProblems(n, pins, { of: levelsOf, wayOf, holds: netHolds(m, nets, icVih), who }, { err, warn });
  return { boards, pins: pins.map(({ net, ...x }) => x), problems };
}

/** (Hz) the SCK a circuit node's SPI part is taken to run at when its node gives none (#5384): 50 MHz / 16, its wires'
 *  latency a sixteenth of its period, 20 ns (an SPI link's, core/bench-links.js lookahead) */
const CIRCUIT_SPI_HZ = 3125000;
const spiClocks = (d) => (d?.pins ?? []).filter((q) => /^(SCK|SCLK)$/.test(q.name));

// (the parts whose SPI clock something is wired to, #10759: an answer has to be back before its next edge; one with nothing
// on it, a Leonardo's ICSP header's, or only an instrument that reads it, clocks nothing)
function spiParts(m) {
  const all = (m?.parts ?? []).filter((p) => spiClocks(partDefOf(p)).length);
  if (!all.length) return all;
  const { nets, pinNet } = circuitNets(m), reads = new Set(m.parts.filter((p) => READERS.has(partDefOf(p)?.kind)).map((p) => p.id));
  return all.filter((p) => spiClocks(partDefOf(p)).some((q) => nets[pinNet.get(`${p.id}.${q.n}`)]?.pins.some((x) => !(x.part === p.id && x.n === q.n) && !reads.has(x.part))));
}

/**
 * The latency of a circuit node's wires (#5384): { latency (ps; null: a wire's own, 1 µs), hz (the SCK it is taken from),
 * parts (its SPI parts' ids, the boards' whose own SCK is wired too), set (whether its node's spiHz gave it), said (the
 * console's line) }. A part with an SPI's clock wired (the Pmod AD1, the DA2, an SD card, a Leonardo's ICSP header: an SCK or
 * SCLK pin with something on it, #10759) makes its wires answer within a sixteenth of the SCK's period, as an SPI link's do,
 * so that a converter's bit is read on the clock edge that asks for it: the node's spiHz (the bus's SCK, set in its
 * Properties), else CIRCUIT_SPI_HZ. A circuit with no such clock keeps a wire's 1 µs (unless its spiHz is set).
 */
export function circuitLatency(n, m) {
  const spi = spiParts(m), parts = spi.map((p) => p.id), isBoard = (p) => !!partDefOf(p).board;
  const set = Number(n.spiHz) > 0;
  if (!parts.length && !set) return { latency: null, hz: null, parts, set };
  const hz = set ? Number(n.spiHz) : CIRCUIT_SPI_HZ;
  const latency = Math.max(1, Math.round(1e12 / hz / 16));
  const ics = spi.filter((p) => !isBoard(p)).map((p) => p.id), whose = ics.length ? `its SPI part${ics.length > 1 ? 's' : ''} ${ics.join(', ')}` : `the SCK wired on ${spi.filter(isBoard).map(boardNodeId).join(', ')}`;
  const said = `${n.id}: its wires answer in ${nsText(latency)}, a sixteenth of ${set ? 'its SPI clock' : `an SPI clock of ${hzText(hz)}`}${set ? ` (${hzText(hz)})` : `, for ${whose}`}${set ? '' : ': a faster one, its SPI clock in its Properties'}`;
  return { latency, hz, parts, set, said };
}
const nsText = (ps) => (ps >= 1e6 ? `${+(ps / 1e6).toPrecision(3)} µs` : ps >= 1e3 ? `${+(ps / 1e3).toPrecision(3)} ns` : `${ps} ps`);
const hzText = (hz) => (hz >= 1e6 ? `${+(hz / 1e6).toPrecision(4)} MHz` : hz >= 1e3 ? `${+(hz / 1e3).toPrecision(4)} kHz` : `${hz} Hz`);
