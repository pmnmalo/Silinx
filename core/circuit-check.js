// A circuit's check (#3897, #3899, docs/CIRCUITS.md): its errors and warnings, as the console says them (the editor
// after every change and on Check, the MCP server's check_drawing), each pointing at its part or wire. Isomorphic module.
import { isNodePart, mcuBoard } from './bench-doc.js';
import { partDef, partPins, partDefOf, pullAt } from './circuit-parts.js';
import { circuitNets, netSupply, netText, isSupplyPin } from './circuit-net.js';
import { portName, partInputs, partLamps, busOf } from './circuit-io.js';
import { supplyPinsOf } from './circuit-supply.js';
import { isName } from './ident.js';
import { reservedError } from './reserved.js';
import { checkModels } from './circuit-kicad-hdl.js';
import { keypadKey } from './circuit-keypad.js';
import { resistiveLinks } from './circuit-analog-parts.js';
import { headerPins, shieldOffBoard } from './circuit-shields.js';
import { benchOnlyWarnings, benchPlace } from './mode-parts.js';
import { pulseWarnings } from './circuit-pulse.js';
import { BENCH_NOT_MODULE } from './bench-flatten.js';
import { BOARDS } from './boards.js';
import { misplacedSignals, misplacedText } from './board-constraints.js';

// a name of the HDL: an identifier (core/ident.js), not a reserved word of VHDL or Verilog (core/reserved.js), nor a
// name the generated VHDL uses itself
const badName = (n) => !isName(n) || !!reservedError(n) || /^(std_logic|ieee)$/i.test(n);
const isSupply = isSupplyPin;
const pinText = (q) => `${q.who ?? q.part} ${q.name}`;
const part = (id) => ({ kind: 'part', id });
// what a message calls a part: a device of the bench (a board, a chip, an instrument) by its name, as the Design pane's tree and the
// drawing do (#11303), another part by its id (its label is its port's)
const nameOf = (p) => (p.label && isNodePart(partDefOf(p)) ? p.label : p.id);
// the nets with their devices' pins named so (`who`)
function namedNets(m, nets) {
  const names = new Map(m.parts.filter((p) => nameOf(p) !== p.id).map((p) => [p.id, nameOf(p)]));
  const named = (pins) => (pins.some((q) => names.has(q.part)) ? pins.map((q) => (names.has(q.part) ? { ...q, who: names.get(q.part) } : q)) : pins);
  return names.size ? { ...nets, nets: nets.nets.map((n) => ({ ...n, pins: named(n.pins) })), at: new Map([...nets.at].map(([k, s]) => [k, { ...s, pins: named(s.pins) }])) } : nets;
}

/** The circuit's problems: [{ severity: 'error' | 'warning', message, ref: { kind: 'part' | 'wire', id } }]. */
// (`modules`: the project's, a KiCad part modelled by one of them checked against it, #4283; `runner`: their live models,
// one that cannot run in Try it said, #4284; `path`: its file's, a board in a circuit other than the bench said, #6809)
/** The path of circuits from the module `from` back to the circuit `to` through the chips of the project's circuits
 *  (`chips`: { circuit's module, lower case: [its chips' modules] }): [from, …, to], or null (none: no cycle). */
export function circuitCycle(from, to, chips) {
  const target = String(to ?? '').toLowerCase(), seen = new Set();
  const walk = (name, path) => {
    const k = String(name).toLowerCase();
    if (k === target) return path;
    if (seen.has(k)) return null;
    seen.add(k);
    for (const next of chips[k] ?? []) { const r = walk(next, [...path, next]); if (r) return r; }
    return null;
  };
  return walk(from, [from]);
}

/** The chips' modules of each circuit (`circuits`: { path: text }, the project's .circ.json): { its module, lower case:
 *  [the modules of its parts module:<name>] } (#7195, checkCircuit's circuitChips). */
export function circuitChipsOf(circuits = {}) {
  const out = {};
  for (const text of Object.values(circuits)) {
    let c;
    try { c = JSON.parse(text); } catch { continue; }
    if (!c?.name || !Array.isArray(c.parts)) continue;
    out[String(c.name).toLowerCase()] = c.parts.filter((x) => /^module:/i.test(String(x.type ?? ''))).map((x) => String(x.type).slice(7).toLowerCase());
  }
  return out;
}

/**
 * The Nucleo's PA2 and PA3 joined to something on its CN10, each said once: [{ part, message }]. As shipped they reach only
 * its ST-LINK's serial port (UM1724, 7.10); wireable all the same (the maintainer's decision). Check Circuit's warning and
 * Check Bench's (core/bench-check-circuit.js), in the same words.
 */
export function unbridgedPins(m, nets = circuitNets(m)) {
  return m.parts.flatMap((p) => (partDefOf(p)?.pins ?? []).filter((q) => q.unbridged).flatMap((q) => {
    const net = nets.nets[nets.pinNet.get(`${p.id}.${q.n}`)];
    if (!net || (!net.wires.length && !net.pins.some((x) => x.part !== p.id))) return [];
    return [{ part: p.id, message: `${nameOf(p)} (${partDefOf(p).title}): ${q.name} reaches only the ST-LINK's serial port on the board as shipped, not ${q.unbridged}: for it to reach the header, close the solder bridges SB62 and SB63 and open SB13 and SB14` }];
  }));
}

export function checkCircuit(m, nets = circuitNets(m), { modules = null, runner = null, path = null, circuitChips = null, bench = null, signals = null, device = null, clocks = null } = {}) {
  const out = (device ?? []).map((message) => ({ severity: 'error', message }));   // (its lone Zynq's PS's problems, #9683)
  for (const message of clocks ?? []) out.push({ severity: 'warning', message });   // (its clock sources against its design, #11163: core/bench-clock-check.js)
  nets = namedNets(m, nets);
  const say = { err: (message, ref) => out.push({ severity: 'error', message, ref }), warn: (message, ref) => out.push({ severity: 'warning', message, ref }) };
  // (`bench`: the project's bench's module, lower case, #7780: a chip of it said)
  const ids = checkNames(m, say, bench);
  for (const w of m.wires) if (ids.has(w.id.toLowerCase())) say.err(`A wire and a part are both named ${w.id}`, { kind: 'wire', id: w.id });
  // two pins on one point (a hole holds one lead; a shield's pin on its board's header pin one, #6321)
  const defOf = (id) => partDef(m.parts.find((x) => x.id === id)?.type);
  for (const [k, s] of nets.at) {
    const pins = headerPins(s.pins, defOf);
    if (pins.length > 1) say.err(`${pins.map(pinText).join(' and ')} are on the same ${s.holes.length ? `hole (${s.holes[0].name})` : 'point'} (${k})`, part(pins[1].part));
  }
  checkNets(withDesignOutputs(m, nets, signals, modules), m, say);
  const driven = drivenNets(nets, m, say);
  // (the boards a cable joins, by the node each names, #6328: core/circuit-cables.js; a broker's MQTT links too, #6701)
  const cabled = new Set([...(m.cables ?? []), ...(m.parts ?? []).flatMap((p) => p.links ?? [])].flatMap((c) => [c.a, c.b]).map((e) => String(e).split('.')[0].toLowerCase()));
  for (const p of m.parts) {
    const d = partDefOf(p);
    if (d?.kind === 'ic') {
      checkIc(p, d, nets, driven, say);
      // (a monostable's resistor and capacitor, #9237)
      const used = (n) => { const net = nets.nets[nets.pinNet.get(`${p.id}.${n}`)]; return net.pins.length > 1 || net.wires.length > 0; };
      if (d.pulse) for (const w of pulseWarnings(m, nets, p, used, path != null && !benchPlace(path))) say.warn(w, part(p.id));
    }
    // (a project's KiCad part with no logic, #4280: drawn only)
    // (a module's part, #6839: never its own circuit's module, a circuit holding itself)
    else if (d?.fromModule && d.module.toLowerCase() === String(m.name ?? '').toLowerCase()) say.err(`${p.id} (${d.module}): a circuit cannot hold its own module`, part(p.id));
    // (#7195: nor itself through other circuits, at any depth: `circuitChips` the project's circuits' chips' modules)
    else if (d?.fromModule && circuitChips && circuitCycle(d.module, m.name, circuitChips)) say.err(`${p.id} (${d.module}): a circuit cannot hold itself: ${[m.name, ...circuitCycle(d.module, m.name, circuitChips)].join(' → ')}`, part(p.id));
    else if (d?.kind === 'model') continue;   // (checkModels, below)
    // (a part package's bits work, #6394: its switches drive their pins, its LEDs light)
    else if (d?.kind === 'drawn' && !d.pkgBits?.length) say.warn(`${p.id} (${d.kicad.value}) is drawn only: it is not simulated and its pins drive nothing`, part(p.id));
    else if (d?.kind === 'shield') { const off = shieldOffBoard(p, d, nets, defOf); if (off) say.warn(off, part(p.id)); }   // (#6321)
    else if (d?.kind === 'lcd') checkLcd(p, d, nets, say);
    else if (d?.kind === 'servo') checkServo(p, d, nets, driven, say);
    else if (d?.kind === 'buzzer') checkBuzzer(p, d, nets, driven, say);
    else if (d?.kind === 'sonar') checkSonar(p, d, nets, driven, say);
    else if (d?.kind === 'pir') checkPir(p, d, nets, say);
    else if (d?.kind === 'stepper') checkStepper(p, d, nets, driven, say);
    else if (d?.kind === 'sd') checkSd(p, d, nets, driven, say);
    else if (d?.kind === 'dht') checkDht(p, d, nets, say);
    else if (d?.kind === 'oled' || d?.kind === 'sensor') checkOled(p, d, nets, say, m);
    // (a bench's one board, alone: a board works on its own, its buttons and its display, #6834)
    else if (d?.kind === 'board' && m.parts.filter((x) => partDefOf(x)?.kind === 'board').length === 1) continue;
    // (a device's own chip, #6840: its pins its top's in a run, #8049; nothing said of them here)
    else if (d?.kind === 'chip') continue;
    else if (d && d.kind !== 'breadboard') checkOther(p, d, nets, say, cabled);
  }
  // (a port of the design on another kind's part of its board, #8356: `signals` core/bench-signals.js partSignals', by part id;
  // an LED's on the VGA connector's pin: its constraints another board's)
  for (const p of signals ? m.parts : []) {
    const d = partDefOf(p), b = d?.kind === 'board' ? BOARDS.find((x) => x.id === d.board) : null;
    for (const x of misplacedSignals(b, signals[p.id])) say.warn(`${nameOf(p)} (${d.title}): ${misplacedText(x)}: its constraints are another board's (Update Constraints, or I/O Pin Planning)`, part(p.id));
  }
  // (its own module's chips said above: refused, their module none of the project's then, a drawing of the bench's, #8219)
  const own = (p) => partDefOf(p)?.module?.toLowerCase() === String(m.name ?? '').toLowerCase();
  checkModels(m.parts.filter((p) => !own(p)), partDef, modules, say, part, runner);
  for (const x of unbridgedPins(m, nets)) say.warn(x.message, part(x.part));
  // (a pin a board's chip starts by held at the wrong level, #10123)
  for (const w of bootWarnings(m, nets)) say.warn(w.text, part(w.part));
  // a wire's end that joins nothing
  for (const w of m.wires) {
    for (const [i, q] of [w.points[0], w.points[w.points.length - 1]].entries()) {
      const s = nets.at.get(`${q[0]},${q[1]}`);
      if (s && !s.pins.length && !s.holes.length && s.ends.length < 2) say.warn(`The wire ${w.id}'s ${i ? 'end' : 'start'} (${q[0]},${q[1]}) joins nothing`, { kind: 'wire', id: w.id });
    }
  }
  return [...out, ...benchOnlyWarnings(m, path)];
}

// the parts: their types, ids, labels and the HDL's names they make (a DIP switch's <label>_1…), each once
function checkNames(m, { err }, bench = null) {
  const ids = new Map(), names = new Map(), buses = new Map();
  if (badName(m.name)) err(`The circuit's name '${m.name}' is not a valid HDL name`, null);
  for (const p of m.parts) {
    // (the project's bench placed as a chip, #7780: said as such, not as a part missing)
    if (bench && /^module:/i.test(p.type) && String(p.type).slice(7).toLowerCase() === bench) err(`${p.id} (${String(p.type).slice(7)}): ${BENCH_NOT_MODULE}`, part(p.id));
    else if (!partDefOf(p)) err(`${p.id}: no part '${p.type}' in the library`, part(p.id));
    if (!p.id) err(`A ${p.type} has no id`, part(p.id));
    else if (ids.has(p.id.toLowerCase())) err(`Two parts are named ${p.id}`, part(p.id));
    ids.set(p.id.toLowerCase(), p);
    const ports = [...partInputs(p), ...partLamps(p)].map((x) => x.port);
    if (!ports.length) continue;
    // (a bus's bit, led[0]: a single port's label, its base the name checked, #3901)
    const bus = busOf(portName(p));
    if (bus.bit != null && ports.length > 1) { err(`${p.id}: its label '${portName(p)}' is a bus's bit: a part of one port only (a switch, a button, a clock, an LED) has one`, part(p.id)); continue; }
    const n = bus.base;
    if (badName(n) || /__|_$/.test(n)) { err(`${p.id}: its label '${n}' is not a valid HDL name`, part(p.id)); continue; }
    if (n.toLowerCase() === m.name.toLowerCase()) err(`${p.id}: its label '${n}' is the circuit's name`, part(p.id));
    if (bus.bit != null) { const kind = partInputs(p).length ? 'in' : 'out'; (buses.get(n.toLowerCase()) ?? buses.set(n.toLowerCase(), { name: n, kind, bits: new Map() }).get(n.toLowerCase())).bits.set(bus.bit, { id: p.id, kind }); }
    const clash = ports.find((x) => names.has(x.toLowerCase()));
    if (clash) err(`${p.id}: its label '${n}' is ${names.get(clash.toLowerCase())}'s too${clash === n ? '' : ` (${clash})`}`, part(p.id));
    for (const x of ports) names.set(x.toLowerCase(), p.id);
  }
  // a bus: its bits 0 to its last, all inputs or all outputs, its name no scalar port's
  for (const b of buses.values()) {
    const ks = [...b.bits.keys()].sort((x, y) => x - y), first = b.bits.get(ks[0]);
    const gap = ks.findIndex((k, i) => k !== i);
    if (gap >= 0) err(`The bus ${b.name} has no bit ${gap} (its bits: ${ks.join(', ')}): its bits 0 to ${ks.at(-1)}, each a part's`, part(first.id));
    const mixed = [...b.bits.values()].find((x) => x.kind !== first.kind);
    if (mixed) err(`The bus ${b.name}: ${first.id} is an ${first.kind === 'in' ? 'input' : 'output'}, ${mixed.id} an ${mixed.kind === 'in' ? 'input' : 'output'}: a bus is one or the other`, part(mixed.id));
    if (names.has(b.name.toLowerCase())) err(`The bus ${b.name} is also ${names.get(b.name.toLowerCase())}'s port`, part(first.id));
  }
  return ids;
}

// a bench's nets with the design's outputs among their outputs (#8931): a board's or a chip's pin a port of its module is
// on (`signals` core/bench-signals.js partSignals', by part id; `modules` the project's, their ports), an output of it, or
// a board's own I/O on an input of it, its control's (#8971)
function withDesignOutputs(m, nets, signals, modules) {
  if (!signals || !modules) return nets;
  const mods = new Map(Object.entries(modules).map(([k, v]) => [k.toLowerCase(), v]));
  const outs = new Set();
  for (const p of m.parts) {
    const sig = signals[p.id], ports = mods.get(String(p.module ?? '').toLowerCase())?.ports, d = partDefOf(p);
    if (!sig || !ports || !d) continue;
    for (const q of d.pins.filter((x) => x.dir === 'board' || d.kind === 'chip')) {
      const port = sig[String((d.kind === 'chip' ? q.name : q.loc) ?? '').toUpperCase()], base = port && String(port).replace(/[<([]\d+[>)\]]$/, '').toLowerCase();
      const dir = base && ports.find((x) => x.name.toLowerCase() === base)?.dir;
      // (a board's own I/O on an input: its control drives it, #8971)
      if (dir === 'out' || (dir === 'in' && q.onboard)) outs.add(`${p.id}.${q.n}`);
    }
  }
  if (!outs.size) return nets;
  return { ...nets, nets: nets.nets.map((net) => (net.pins.some((q) => outs.has(`${q.part}.${q.n}`)) ? { ...net, pins: net.pins.map((q) => (outs.has(`${q.part}.${q.n}`) ? { ...q, dir: 'out' } : q)) } : net)) };
}

// the pins a board's chip reads as it starts (#10123, docs/SPECIFICATION.md, The ESP8266): an ESP8266 runs its program only
// if GPIO0 and GPIO2 are 1 and GPIO15 is 0 then; a circuit that holds one the other way is warned of. A button does not: it
// holds its pin only while it is pressed. `boot`, its board's row's (core/boards-mcu.js): { pin: the level it needs }
// what holds the net `i` at `level` (1 or 0): its rail, a pull part, a resistor to that rail; or null
function pinHolder(m, nets, typeOf, i, level) {
  const on = (k) => { const s = netSupply(nets.nets[k]); return level ? s.vcc && !s.gnd : s.gnd && !s.vcc; };
  if (on(i)) return level ? 'the supply\'s +' : 'GND';
  const pull = nets.nets[i].pins.find((q) => q.dir === 'weak' && partDef(typeOf.get(q.part))?.pulls?.[0]?.value === String(level));
  if (pull) return pull.part;
  const link = resistiveLinks(m, nets.pinNet).find((l) => typeOf.get(l.part) === 'resistor' && ((l.a === i && on(l.b)) || (l.b === i && on(l.a))));
  return link?.part ?? null;
}

/** The warnings of the circuit `m` (its nets `nets`): [{ part (its board's id), text }]. */
function bootWarnings(m, nets) {
  const out = [], typeOf = new Map(m.parts.map((p) => [p.id, p.type]));
  for (const p of m.parts) {
    const d = partDef(p.type), boot = d?.kind === 'board' ? mcuBoard(d.board)?.boot : null;
    for (const [name, needs] of Object.entries(boot ?? {})) {
      const q = d.pins.find((x) => x.name === name), i = q && nets.pinNet.get(`${p.id}.${q.n}`);
      const by = i == null ? null : pinHolder(m, nets, typeOf, i, 1 - needs);
      if (by) out.push({ part: p.id, text: `${nameOf(p)}'s ${name} (pin ${q.n}) is held at ${1 - needs} by ${by}: the ${d.title} reads it as it starts, and runs its program only if it is ${needs}` });
    }
  }
  return out;
}

// the nets a resistor, or a chain of them, joins to the supply's + (#9274: an open collector's pull-up), or to a
// pull-up's net: not past a net that is driven, the supply's − or an output's
function resistorPulls(nets, m) {
  const links = resistiveLinks(m, nets.pinNet), typeOf = new Map(m.parts.map((p) => [p.id, p.type]));
  const stops = nets.nets.map((net) => net.pins.some((q) => q.dir === 'out' || isSupply(q)));
  const up = new Set(nets.nets.map((_, i) => i).filter((i) => {
    const sup = netSupply(nets.nets[i]);
    return (sup.vcc && !sup.gnd) || (!stops[i] && nets.nets[i].pins.some((q) => pullAt(typeOf.get(q.part), q) === '1'));
  }));
  for (let size = -1; size !== up.size;) {
    size = up.size;
    for (const { a, b } of links) for (const [x, y] of [[a, b], [b, a]]) if (up.has(x) && !stops[y]) up.add(y);
  }
  return up;
}

// the nets: shorts of the supply, outputs on a rail or on each other (open collector outputs on one net: a wired AND)
function checkNets(nets, m, { err, warn }) {
  const pulledUp = resistorPulls(nets, m);
  nets.nets.forEach((net, i) => {
    const sup = netSupply(net);
    // (three-state outputs, #4409: several on one net a bus; with a plain output or a rail, a short while one is enabled)
    const tris = net.pins.filter((q) => q.tri), outs = net.pins.filter((q) => q.dir === 'out' && !q.tri), ocs = net.pins.filter((q) => q.dir === 'oc');
    if (tris.length && (outs.length || ocs.length || sup.vcc || sup.gnd)) warn(`${tris.map(pinText).join(', ')} (3-state) and ${[...outs, ...ocs].map(pinText).concat(sup.vcc ? ["the supply's +"] : sup.gnd ? ["the supply's −"] : []).join(', ')} drive one net: a short whenever ${tris.length > 1 ? 'one is' : 'it is'} enabled`, part(tris[0].part));
    if (sup.vcc && sup.gnd) err(`Short circuit: the supply's + and − are joined (${netText(net)})`, part(net.pins.find(isSupply).part));
    else if ((sup.vcc || sup.gnd) && outs.length) err(`Short circuit: ${outs.map(pinText).join(', ')} drive${outs.length > 1 ? '' : 's'} the supply's ${sup.vcc ? '+' : '−'} rail`, part(outs[0].part));
    else if (sup.vcc && ocs.length) err(`Short circuit: ${ocs.map(pinText).join(', ')} (open collector) on the supply's + rail: a short whenever ${ocs.length > 1 ? 'one is' : 'it is'} 0`, part(ocs[0].part));
    else if (outs.length > 1 || (outs.length && ocs.length)) err(`Short circuit: ${[...outs, ...ocs].map(pinText).join(' and ')} drive one net (a short whenever they differ)`, part([...outs, ...ocs][1].part));
    else if (ocs.length && !net.pins.some((q) => q.dir === 'weak') && !pulledUp.has(i) && net.pins.some((q) => q.dir === 'in')) {
      warn(`${ocs.map(pinText).join(', ')}: open collector with no pull-up: the net floats while ${ocs.length > 1 ? 'they are' : 'it is'} off (a 74LS input reads it high, an LED stays off)`, part(ocs[0].part));
    }
  });
}

// a chip's switches (#9237): what one reaches from a driven net is driven too, through others in series (its level while
// they are on); one across the supply, or between two nets driven whatever the switch does, a short while it is on
function chipSwitches(nets, { strong, driven }, { err, warn }) {
  const on = nets.contacts.filter((c) => c.on && c.a !== c.b), firm = nets.nets.map((net) => net.pins.some((q) => (q.dir === 'out' && !q.tri) || isSupply(q)));
  const said = new Set();
  for (const c of on) {
    const sa = netSupply(nets.nets[c.a]), sb = netSupply(nets.nets[c.b]);
    if ((sa.vcc && sb.gnd) || (sa.gnd && sb.vcc)) err(`Short circuit while a switch of ${c.part} is on: it joins the supply's + and −`, part(c.part));
    else if (firm[c.a] && firm[c.b] && !(sa.vcc && sb.vcc) && !(sa.gnd && sb.gnd)) {
      const k = [c.a, c.b].sort((x, y) => x - y).join(); if (said.has(k)) continue; said.add(k);
      warn(`A switch of ${c.part} joins two driven nets while it is on (${netText(nets.nets[c.a])}; ${netText(nets.nets[c.b])}): a short whenever they differ`, part(c.part));
    }
  }
  for (let grew = on.length > 0; grew;) { grew = false; for (const c of on) if (driven[c.a] !== driven[c.b]) { driven[c.a] = driven[c.b] = true; grew = true; } }
}

// what drives each net (the supply, an output, a switch, a pull-up), and the nets a contact drives while closed (their
// floating inputs warned so); a contact across the supply, or between two strongly driven nets, an error (a pulled net
// is what a contact drives: a pull-down and a button to +)
function drivenNets(nets, m, { err, warn }) {
  const strong = nets.nets.map((net) => net.pins.some((q) => q.dir === 'out' || q.dir === 'oc' || isSupply(q)));
  const driven = nets.nets.map((net, i) => strong[i] || net.pins.some((q) => q.dir === 'weak'));
  // (driven both ways: an output, the supply; an open drain only pulls low, a contact may join it to GND, #5470)
  const hard = nets.nets.map((net) => net.pins.some((q) => q.dir === 'out' || isSupply(q)));
  // (an analog circuit's resistors, #5382: a net a resistor joins to a driven one is driven, a pull-up's or a series
  // resistor's)
  const links = resistiveLinks(m, nets.pinNet);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of links) if (driven[l.a] !== driven[l.b]) { driven[l.a] = driven[l.b] = true; grew = true; }
  }
  const via = new Map();
  const typeOf = new Map(m.parts.map((p) => [p.id, p.type]));
  chipSwitches(nets, { strong, driven }, { err, warn });
  for (const c of nets.contacts) {
    if (c.on) continue;
    const how = typeOf.get(c.part) === 'button' ? 'pressed' : typeOf.get(c.part) === 'keypad-4x4' ? `pressed (its key ${keypadKey(c.input)})`
      : typeOf.get(c.part) === 'rotary-encoder' ? (c.input === 2 ? 'pressed (its switch)' : `turned (its ${'AB'[c.input]} contact closed)`) : c.when ? 'on' : 'off';   // (an encoder's, #5451)
    if (strong[c.a] && !driven[c.b]) via.set(c.b, c);
    if (strong[c.b] && !driven[c.a]) via.set(c.a, c);
    const sa = netSupply(nets.nets[c.a]), sb = netSupply(nets.nets[c.b]);
    if ((sa.vcc && sb.gnd) || (sa.gnd && sb.vcc)) err(`Short circuit while ${c.part} is ${how}: it joins the supply's + and −`, part(c.part));
    else if (c.a !== c.b && strong[c.a] && strong[c.b] && hard[c.a] === hard[c.b]) err(`${c.part} joins two driven nets while ${how} (${netText(nets.nets[c.a])}; ${netText(nets.nets[c.b])}): one of its sides must be driven by nothing else`, part(c.part));
  }
  return { driven, via, typeOf };
}

// an IC: powered by its VCC (VDD) and GND (VSS); its used gates' inputs floating (a gate unused, its output joined to
// nothing, is the bench's habit: not warned; one on a board's pin is driven by its node, #7027)
function checkIc(p, d, nets, { driven, via, typeOf }, { err, warn }) {
  const netOf = (n) => nets.nets[nets.pinNet.get(`${p.id}.${n}`)];
  // (every supply pin of it, #9236: a level shifter's two VCC)
  const { vcc, gnd } = supplyPinsOf(d), at = (q) => netSupply(netOf(q.n)), its = (q) => `its ${q.name} (pin ${q.n})`, who = `${p.id} (${d.kicad?.value ?? d.type})`;
  const off = [...vcc.filter((q) => !at(q).vcc).map((q) => `${its(q)} is not on the supply's +`), ...gnd.filter((q) => !at(q).gnd).map((q) => `${its(q)} is not on the supply's −`)];
  if (vcc.every((q) => at(q).gnd) && gnd.every((q) => at(q).vcc)) err(`${who} is powered the wrong way round: ${vcc.map(its).join(' and ')} on the supply's − and ${gnd.map(its).join(' and ')} on its +`, part(p.id));
  else if (off.length) err(`${who} is not powered: ${off.join(' and ')}`, part(p.id));
  const pins = partPins(p);
  const reads = d.family === 'ttl' ? 'a 74LS input reads high' : 'a CMOS input reads X';
  // (an MSI IC's inputs all, once one of its outputs is used)
  const used = (n) => netOf(n).pins.length > 1 || netOf(n).wires.length > 0;
  const groups = d.gates ? [...d.gates] : (d.pins.some((q) => (q.dir === 'out' || q.dir === 'oc') && used(q.n)) ? [{ ins: d.pins.filter((q) => q.dir === 'in').map((q) => q.n), out: null }] : []);
  // (a chip of switches, #9237: the controls of those whose two sides are joined to something)
  const ctl = (d.contacts || []).filter((c) => c.on && used(c.a) && used(c.b)).flatMap((c) => c.on.map(([n]) => n));
  if (ctl.length) groups.push({ ins: [...new Set(ctl)].sort((x, y) => x - y), out: null });
  // (a gate IC's input that is no gate's, #9236: the 4504's SELECT, read while a gate is used)
  const mode = d.pins.filter((q) => q.mode).map((q) => q.n);
  if (mode.length && groups.some((g) => used(g.out))) groups.push({ ins: mode, out: null });
  for (const g of groups) {
    if (g.out != null && !used(g.out)) continue;
    for (const n of g.ins) {
      const k = nets.pinNet.get(`${p.id}.${n}`);
      if (d.pins.find((x) => x.n === n).pullup) continue;   // (pulled up inside the chip, the MM74C923's rows, #9237)
      // (a board's pin drives it: its node's, in the System, #7027)
      if (driven[k] || nets.nets[k].pins.some((q) => q.dir === 'board')) continue;
      const q = pins.find((x) => x.n === n), c = via.get(k);
      const when = !c ? null : typeOf.get(c.part) === 'button' ? `the button ${c.part} is released` : typeOf.get(c.part) === 'keypad-4x4' ? `no key of ${c.part} is pressed`
        : typeOf.get(c.part) === 'rotary-encoder' ? (c.input === 2 ? `the switch of ${c.part} is released` : `the ${'AB'[c.input]} contact of ${c.part} is open`) : `${c.part} is ${c.when ? 'off' : 'on'}`;
      warn(when ? `${p.id} pin ${n} (${q.name}) floats while ${when}: ${reads}` : `${p.id} pin ${n} (${q.name}) is floating: ${reads}`, part(p.id));
    }
  }
}

// another part (`cabled`: the nodes a bench's cables reach, lower case, #6328): one that joins nothing; an LED or a display that never lights (its anode and cathode joined, the wrong
// way round, a display's common on the wrong rail)
function checkOther(p, d, nets, { warn }, cabled = new Set()) {
  const netOf = (n) => nets.nets[nets.pinNet.get(`${p.id}.${n}`)];
  // (a board on a communication cable joins its other end's, #6328)
  if (cabled.has(String(p.label || p.id).toLowerCase())) return;
  // (a board's pins joined inside it, its GNDs, #5215: its own pins only)
  const alone = (net) => (d.kind === 'board' ? net.pins.every((q) => q.part === p.id) : net.pins.length < 2) && !net.wires.length;
  if (partPins(p).every((q) => alone(netOf(q.n)))) { warn(`${nameOf(p)} (${d.title}) joins nothing`, part(p.id)); return; }
  const base = d.kicad ? d.behaves : p.type;   // (a KiCad part behaving as the library's, #4349)
  if (base === 'led') {
    const a = netOf(1), k = netOf(2), sa = netSupply(a), sk = netSupply(k);
    if (a === k) warn(`${p.id} never lights: its anode and its cathode are joined`, part(p.id));
    else if (sa.gnd || sk.vcc) warn(`${p.id} never lights: it is the wrong way round (${[sa.gnd && 'its anode on the supply\'s −', sk.vcc && 'its cathode on the supply\'s +'].filter(Boolean).join(', ')})`, part(p.id));
  } else if (p.type === 'seg7-cc' || p.type === 'seg7-ca') {
    const com = netSupply(netOf(3)), cc = p.type === 'seg7-cc';
    if (cc ? com.vcc : com.gnd) warn(`${p.id} never lights: its common ${cc ? 'cathode is on the supply\'s + (a common anode display\'s place)' : 'anode is on the supply\'s − (a common cathode display\'s place)'}`, part(p.id));
  }
}

// a character LCD (#5330): joined to something; powered by its VDD and VSS (else it shows nothing); its RW low (its reads
// not simulated: tied to GND, as LiquidCrystal's wiring)
function checkLcd(p, d, nets, say) {
  const netOf = (name) => nets.nets[nets.pinNet.get(`${p.id}.${d.pins.find((q) => q.name === name).n}`)];
  if (partPins(p).every((q) => { const net = nets.nets[nets.pinNet.get(`${p.id}.${q.n}`)]; return net.pins.length < 2 && !net.wires.length; })) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vdd = netSupply(netOf('VDD')), vss = netSupply(netOf('VSS'));
  if (!vdd.vcc || !vss.gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vdd.vcc && 'its VDD (pin 2) is not on the supply\'s +', !vss.gnd && 'its VSS (pin 1) is not on the supply\'s −'].filter(Boolean).join(' and ')}`, part(p.id));
  if (!netSupply(netOf('RW')).gnd) say.warn(`${p.id}'s RW (pin 5) is not on GND: its reads are not simulated (tie it low, as LiquidCrystal's wiring does)`, part(p.id));
}

// a graphic OLED on I²C (#5336): joined to something; powered by its VCC and GND; its SCL and SDA each pulled up (the
// bus's lines released high: a Pull-up part or a resistor to + each, the module's own not drawn)
function checkOled(p, d, nets, say, m) {
  const pinOf = (name) => d.pins.find((q) => q.name === name), netOf = (name) => nets.nets[nets.pinNet.get(`${p.id}.${pinOf(name).n}`)];
  if (partPins(p).every((q) => { const net = nets.nets[nets.pinNet.get(`${p.id}.${q.n}`)]; return net.pins.length < 2 && !net.wires.length; })) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(netOf('VCC')), gnd = netSupply(netOf('GND'));
  if (!vcc.vcc || !gnd.gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc.vcc && `its VCC (pin ${pinOf('VCC').n}) is not on the supply's +`, !gnd.gnd && `its GND (pin ${pinOf('GND').n}) is not on the supply's −`].filter(Boolean).join(' and ')}`, part(p.id));
  // (a line's pull-up: the part, or a resistor from it to the supply's + or to a net pulled up, #9283; its driver's
  // output on it or not)
  const typeOf = (id) => m.parts.find((x) => x.id === id)?.type, up = resistorPulls(nets, m), links = resistiveLinks(m, nets.pinNet);
  const pulled = (name) => {
    const i = nets.pinNet.get(`${p.id}.${pinOf(name).n}`);
    return netOf(name).pins.some((q) => pullAt(typeOf(q.part), q) === '1')
      || (!netOf(name).pins.some(isSupply) && links.some(({ a, b }) => (a === i && up.has(b)) || (b === i && up.has(a))));
  };
  for (const name of ['SCL', 'SDA']) {
    // (a line joined to something: an unused one is not a bus, #5342)
    if ((netOf(name).pins.length > 1 || netOf(name).wires.length) && !pulled(name)) say.warn(`${p.id}'s ${name} (pin ${pinOf(name).n}) has no pull-up: the I²C bus's lines are released high by a pull-up each`, part(p.id));
  }

}

// a servo (#5347): joined to something; powered by its VCC and GND; its signal driven (a board's pin is: its program's,
// its design's, in a System)
function checkServo(p, d, nets, { driven }, say) {
  const pinOf = (name) => d.pins.find((q) => q.name === name), at = (name) => nets.pinNet.get(`${p.id}.${pinOf(name).n}`), netOf = (name) => nets.nets[at(name)];
  if (partPins(p).every((q) => { const net = nets.nets[nets.pinNet.get(`${p.id}.${q.n}`)]; return net.pins.length < 2 && !net.wires.length; })) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(netOf('VCC')), gnd = netSupply(netOf('GND'));
  if (!vcc.vcc || !gnd.gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc.vcc && `its VCC (pin ${pinOf('VCC').n}) is not on the supply's +`, !gnd.gnd && `its GND (pin ${pinOf('GND').n}) is not on the supply's −`].filter(Boolean).join(' and ')}`, part(p.id));
  if (!driven[at('SIG')] && !netOf('SIG').pins.some((q) => q.dir === 'board')) say.warn(`${p.id}'s signal (pin ${pinOf('SIG').n}) is driven by nothing: its arm stays where it is`, part(p.id));
}

// a temperature and humidity sensor (#5470): joined to something; powered (its DATA's pull-up: an open drain's check)
function checkDht(p, d, nets, say) {
  const net = (n) => nets.nets[nets.pinNet.get(`${p.id}.${n}`)];
  if ([1, 2, 4].every((n) => net(n).pins.length < 2 && !net(n).wires.length)) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(net(1)).vcc, gnd = netSupply(net(4)).gnd;
  if (!vcc || !gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc && 'its VCC (pin 1) is not on the supply\'s +', !gnd && 'its GND (pin 4) is not on the supply\'s −'].filter(Boolean).join(' and ')}`, part(p.id));
}

// an SD card (#5477): joined to something; powered; its SCK, MOSI and CS driven (a board's pins are, in a System)
function checkSd(p, d, nets, { driven }, say) {
  const pin = (k) => d.pins.find((q) => q.name === k).n, net = (k) => nets.nets[nets.pinNet.get(`${p.id}.${pin(k)}`)];
  if (d.pins.every((q) => { const x = net(q.name); return x.pins.length < 2 && !x.wires.length; })) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(net('VCC')).vcc, gnd = netSupply(net('GND')).gnd;
  if (!vcc || !gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc && `its VCC (pin ${pin('VCC')}) is not on the supply's +`, !gnd && `its GND (pin ${pin('GND')}) is not on the supply's −`].filter(Boolean).join(' and ')}`, part(p.id));
  const idle = ['SCK', 'MOSI', 'CS'].filter((k) => !driven[nets.pinNet.get(`${p.id}.${pin(k)}`)] && !net(k).pins.some((q) => q.dir === 'board'));
  if (idle.length) say.warn(`${p.id}'s ${idle.join(', ')} ${idle.length > 1 ? 'are' : 'is'} driven by nothing: no host talks to it`, part(p.id));
}

// a stepper motor (#5476): joined to something; powered; its inputs driven (a board's pins are, in a System)
function checkStepper(p, d, nets, { driven }, say) {
  const pin = (k) => d.pins.find((q) => q.name === k).n, net = (k) => nets.nets[nets.pinNet.get(`${p.id}.${pin(k)}`)];
  if (d.pins.every((q) => { const x = net(q.name); return x.pins.length < 2 && !x.wires.length; })) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(net('VCC')).vcc, gnd = netSupply(net('GND')).gnd;
  if (!vcc || !gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc && `its VCC (pin ${pin('VCC')}) is not on the supply's +`, !gnd && `its GND (pin ${pin('GND')}) is not on the supply's −`].filter(Boolean).join(' and ')}`, part(p.id));
  const idle = ['IN1', 'IN2', 'IN3', 'IN4'].filter((k) => !driven[nets.pinNet.get(`${p.id}.${pin(k)}`)] && !net(k).pins.some((q) => q.dir === 'board'));
  if (idle.length) say.warn(`${p.id}'s ${idle.join(', ')} ${idle.length > 1 ? 'are' : 'is'} driven by nothing: ${idle.length === 4 ? 'it never turns' : 'its coils\' cycle is not whole'}`, part(p.id));
}

// a motion sensor (#5463): joined to something; powered (its VCC on the supply's +, its GND on its −)
function checkPir(p, d, nets, say) {
  const net = (n) => nets.nets[nets.pinNet.get(`${p.id}.${n}`)];
  if ([1, 2, 3].every((n) => net(n).pins.length < 2 && !net(n).wires.length)) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(net(1)).vcc, gnd = netSupply(net(3)).gnd;
  if (!vcc || !gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc && 'its VCC (pin 1) is not on the supply\'s +', !gnd && 'its GND (pin 3) is not on the supply\'s −'].filter(Boolean).join(' and ')}`, part(p.id));
}

// an ultrasonic range sensor (#5456): joined to something; powered (its VCC on the supply's +, its GND on its −); its
// Trig driven (a board's pin is, in a System)
function checkSonar(p, d, nets, { driven }, say) {
  const net = (n) => nets.nets[nets.pinNet.get(`${p.id}.${n}`)];
  if ([1, 2, 3, 4].every((n) => net(n).pins.length < 2 && !net(n).wires.length)) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  const vcc = netSupply(net(1)).vcc, gnd = netSupply(net(4)).gnd;
  if (!vcc || !gnd) say.warn(`${p.id} (${d.title}) is not powered: ${[!vcc && 'its VCC (pin 1) is not on the supply\'s +', !gnd && 'its GND (pin 4) is not on the supply\'s −'].filter(Boolean).join(' and ')}`, part(p.id));
  if (!driven[nets.pinNet.get(`${p.id}.2`)] && !net(2).pins.some((q) => q.dir === 'board')) say.warn(`${p.id}'s Trig (pin 2) is driven by nothing: it never measures`, part(p.id));
}

// a buzzer (#5454): joined to something; its − on GND; its + driven (a board's pin is, in a System)
function checkBuzzer(p, d, nets, { driven }, say) {
  const net = (n) => nets.nets[nets.pinNet.get(`${p.id}.${n}`)];
  if ([1, 2].every((n) => net(n).pins.length < 2 && !net(n).wires.length)) { say.warn(`${p.id} (${d.title}) joins nothing`, part(p.id)); return; }
  if (!netSupply(net(2)).gnd) say.warn(`${p.id} (${d.title}): its − (pin 2) is not on the supply's −: it never sounds`, part(p.id));
  else if (!driven[nets.pinNet.get(`${p.id}.1`)] && !net(1).pins.some((q) => q.dir === 'board')) say.warn(`${p.id}'s + (pin 1) is driven by nothing: it stays silent`, part(p.id));
}

/** The circuit's errors only (what keeps its HDL from being generated). */
export const circuitErrors = (m) => checkCircuit(m).filter((d) => d.severity === 'error');
