// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Convert to Schematic of a circuit (#3901, docs/user/en/circuits-reference.md): a new schematic that does what the
// circuit's logic does (its digital model, core/circuit-digital.js), the circuit kept. Its gate ICs' gates are palette
// gates, one each; an IC the palette has is its symbol; the others are module symbols, their HDL beside the schematic
// (core/circuit-to-sch-ics.js); the switches, buttons and clocks are input markers, the LEDs' and displays' lights output
// markers, named as the circuit's ports. The supply is VCC and GND, a contact the level it lets through, a pull or a
// floating input its level. A part it does not convert is said, one warning each; one whose level the logic reads refuses
// the conversion. Used by the Design pane's menu (web/js/circuit-convert.js) and the MCP's convert_drawing. Isomorphic module.
import { partDefOf, supplyPins } from './circuit-parts.js';
import { circuitNets, netText } from './circuit-net.js';
import { circuitPorts, normalizeCircuit } from './circuit.js';
import { busOf, partInputs, partLamps, portDecls } from './circuit-io.js';
import { resistiveLinks } from './circuit-analog-parts.js';
import { checkCircuit } from './circuit-check.js';
import { pinPort } from './circuit-hdl-ics.js';
import { wiredContacts } from './circuit-hdl-switches.js';
import { defaultParams, modulesFromLibrary, newDoc, normModules } from './schdoc.js';
import { placeAndRoute } from './schdoc-place.js';
import { compile } from './compile.js';
import { moduleIcHdl, moduleIcName, moduleIcPorts, paletteUnits, threeState } from './circuit-to-sch-ics.js';

/** The name in messages of the command. */
export const TO_SCHEMATIC = 'Convert to Schematic';
const isSupply = (q) => !!q.supply || q.name === '+' || q.name === '-';
const isOut = (q) => q.dir === 'out' || q.dir === 'oc';
const named = (p, d) => `${p.id} (${d.kicad?.value ?? d.title})`;

// a chip whose contacts its own pins close (an analog switch or multiplexer, `on` its levels, #9237): not converted yet
const switched = (d) => !!d?.contacts?.some((c) => c.on);
/** Whether the conversion draws the part of the description `d` (else it is left out, said). */
function converts(d) {
  if (switched(d) || d.pulse) return false;   // (a monostable, #9237: its resistor and capacitor time its pulse, and a schematic has neither)
  if (['ic', 'input', 'pull', 'output', 'supply', 'breadboard'].includes(d.kind) || d.type === 'resistor') return true;
  if (d.kind === 'model') return !d.hdls;   // (a level of a palette symbol's composition: Silinx's own HDL, no module of the project)
  return d.kind === 'drawn' && !!d.pkgBits?.length;   // (a part package's switches and LEDs, #6394)
}

/**
 * The circuit `model` as a schematic: { doc, modules: [{ name, path, text, made }], warnings: [message], counts: { drawn,
 * modules } }, or { errors: [message] }. `name`: the schematic's; `dir`: its folder (its ICs' modules' files' too);
 * `modules`: the project's (modulesFromLibrary's, a module chip's symbol); `taken`: the names its ICs' modules may not take,
 * in lower case; `textOf(path)`: a file's text, or null (an IC's module already written is used); `layout`: elkjs's.
 */
export async function circuitToSchematic(model, { name, dir = 'src', modules = {}, taken = new Set(), textOf = () => null, layout, path = null } = {}) {
  const m = normalizeCircuit(model);
  const nets = circuitNets(m);
  const errs = checkCircuit(m, nets, { modules, path }).filter((d) => d.severity === 'error');
  if (errs.length) return { errors: errs.map((e) => e.message) };
  const b = new Builder(m, nets, { name: name ?? `${m.name}_sch`, dir, modules: normModules(modules), taken, textOf });
  if (!b.ports.outputs.length) return { errors: [`the circuit '${m.name}' has no LED nor display: a schematic of it would have no output`] };
  b.build();
  if (b.errors.length) return { errors: b.errors };
  const all = b.allModules();
  await placeAndRoute(b.doc, b.finish(), { layout, modules: all, nk: b.doc.lang === 'verilog' ? String : (s) => String(s).toLowerCase() });
  return { doc: b.doc, modules: [...b.icModules.values()], warnings: b.warnings,
    counts: { drawn: b.doc.symbols.filter((s) => s.type !== 'module').length, modules: b.doc.symbols.filter((s) => s.type === 'module').length } };
}

// The schematic being built. A value is { c: '0' | '1' } (a constant), or a net of the schematic, { eps, drivers, to }
// (`to`: the value it turned out to be, a net a contact or a wire only copies).
class Builder {
  constructor(m, nets, o) {
    Object.assign(this, { m, nets, ...o, errors: [], warnings: [], icModules: new Map(), made: new Map(), queue: [], invs: [], units: new Map(), wires: [], used: new Set(), names: new Set() });
    this.doc = newDoc(o.name, m.lang);
    this.ports = circuitPorts(m);
    this.parts = m.parts.map((p) => ({ p, d: partDefOf(p) })).filter((x) => x.d);
    this.typeOf = new Map(this.parts.map(({ p, d }) => [p.id, d]));
    this.readNets();
  }
  netOf(p, n) { return this.nets.pinNet.get(`${p.id}.${n}`); }
  portNet(p, d, port) { return this.netOf(p, d.pins.find((q) => q.port != null || q.name ? pinPort(q) === port : false).n); }

  // ---------------------------------------------------------------- what drives each net of the circuit
  readNets() {
    const push = (map, k, v) => { if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
    this.source = new Map(); this.gates = new Map(); this.outs = new Map(); this.contacts = new Map(); this.same = new Map(); this.pulls = new Map();
    for (const { p, d } of this.parts) {
      for (const x of supplyPins(d)) this.source.set(this.netOf(p, x.n), { c: x.value });
      if (!converts(d)) continue;
      for (const s of d.sources || []) this.source.set(this.netOf(p, s.pin), { port: partInputs(p)[s.input].port });
      for (const [k, g] of (d.gates || []).entries()) push(this.gates, this.netOf(p, g.out), { p, d, g, k });
      if (!d.gates && (d.kind === 'ic' || d.kind === 'model')) for (const q of d.pins.filter(isOut)) push(this.outs, this.netOf(p, q.n), { p, d, q });
      for (const x of d.pulls || []) push(this.pulls, this.netOf(p, x.pin), x.value);
    }
    const strong = (i) => this.source.has(i) || this.gates.has(i) || this.outs.has(i);
    // (a contact: the level of its driven side on its other one while closed; both driven: an open collector's line with a
    // contact, neither: contacts in series, refused if their level is read)
    // (one to a net with nothing else on it, a slide switch's throw left open: joins nothing, left out, #10126; a net that
    // another contact may join at the same time, a keypad's open column, is a way between two)
    this.odd = new Map();
    const open = (i, c) => this.nets.nets[i].pins.length === 1
      && this.nets.contacts.every((x) => x === c || (x.a !== i && x.b !== i) || (x.part === c.part && x.input === c.input && !!x.when !== !!c.when));
    for (const c of this.nets.contacts) {
      if (c.a === c.b || switched(this.typeOf.get(c.part))) continue;
      const [from, to] = strong(c.a) && !strong(c.b) ? [c.a, c.b] : strong(c.b) && !strong(c.a) ? [c.b, c.a] : [null, null];
      if (from == null && (open(c.a, c) || open(c.b, c))) continue;
      if (from == null) { push(this.odd, c.a, c); push(this.odd, c.b, c); continue; }
      push(this.contacts, to, { from, c, when: c.when, port: partInputs(this.m.parts.find((p) => p.id === c.part))[c.input].port });
    }
    // (a resistor: a pull from a rail, else its driven side's level on its other one, a chain of them too)
    const links = resistiveLinks(this.m, this.nets.pinNet).filter((l) => this.typeOf.get(l.part).type === 'resistor');
    const rail = (i) => this.source.get(i)?.c, series = [];
    for (const l of links) {
      const a = rail(l.a), b = rail(l.b);
      if (a != null && b == null) push(this.pulls, l.b, a); else if (b != null && a == null) push(this.pulls, l.a, b); else if (a == null) series.push(l);
    }
    // (an input pulled up inside its chip, the MM74C923's rows, #9237)
    for (const { p, d } of this.parts) if (d.kind === 'ic') for (const q of d.pins) if (q.dir === 'in' && q.pullup) push(this.pulls, this.netOf(p, q.n), '1');
    const driven = (i) => strong(i) || this.contacts.has(i) || this.pulls.has(i) || this.same.has(i);
    for (let grew = true; grew;) {
      grew = false;
      for (const l of series) {
        const [from, to] = driven(l.a) && !driven(l.b) ? [l.a, l.b] : driven(l.b) && !driven(l.a) ? [l.b, l.a] : [null, null];
        if (from != null) { this.same.set(to, from); grew = true; }
      }
    }
    this.strong = strong;
  }
  // a net no output drives: its pull's level, else 1 where an IC reads it (a 74LS input, open), 0 where only a lamp does
  idle(i) {
    const p = this.pulls.get(i);
    if (p) return p[0];
    return this.nets.nets[i].pins.some((q) => q.dir === 'in' && this.typeOf.get(q.part)?.kind === 'ic') ? '1' : '0';
  }
  constOf(i) {
    if (this.same.has(i)) return this.constOf(this.same.get(i));
    const s = this.source.get(i);
    if (s) return s.c ?? null;
    return this.strong(i) || this.contacts.has(i) || this.odd.has(i) ? null : this.idle(i);
  }

  // ---------------------------------------------------------------- the schematic's values
  net() { return { eps: [], drivers: [], to: null }; }
  /** The value of the circuit's net i, what makes it drawn once (a queue: a loop through a register, or a latch of gates). */
  ref(i) {
    this.used.add(i);
    const c = this.constOf(i);
    if (c != null) { if (!this.source.has(i)) this.floating(i, c); return { c }; }
    if (!this.made.has(i)) { this.made.set(i, this.net()); this.queue.push(i); }
    return this.made.get(i);
  }
  // (a net only a lamp reads, a display's point left open: dark, as on the circuit: nothing to say)
  floating(i, level) {
    if (level === '0' || this.same.has(i) || this.pulls.has(i) || this.said?.has(i)) return;
    (this.said ??= new Set()).add(i);
    // (as the circuit's digital model: 1; its simulation gives a CMOS input X)
    const cmos = this.nets.nets[i].pins.some((q) => q.dir === 'in' && this.typeOf.get(q.part)?.kind === 'ic' && this.typeOf.get(q.part).family !== 'ttl');
    const open = this.contacts.has(i) ? 'floats while its contacts are open' : 'is floating';
    this.warnings.push(`the net of ${netText(this.nets.nets[i])} ${open}: the schematic reads it high (VCC)${cmos ? ', where a CMOS input reads X' : ''}`);
  }
  symbol(type, params, name) {
    let n = name, k = 1;
    while (this.names.has(n.toLowerCase())) n = `${name}_${++k}`;
    this.names.add(n.toLowerCase());
    const s = { id: `S${this.doc.symbols.length + 1}`, type, x: 0, y: 0, rot: 0, mirror: false, name: n, params: { ...defaultParams(type), ...params } };
    this.doc.symbols.push(s);
    return s;
  }
  into(v, s, pin) { this.wires.push([v, { sym: s.id, pin }]); }
  from(s, pin) { const n = this.net(); n.eps.push({ sym: s.id, pin }); n.drivers.push(n.eps[0]); return n; }
  // a gate of any number of inputs: `op` and, or, xor…; at most four a gate, more through a first row of them
  gate(op, ins, name) {
    if (ins.length === 1) return /^n|xnor/.test(op) ? this.inv(ins[0], name) : ins[0];
    const first = { nand: 'and', nor: 'or', xnor: 'xor' }[op] ?? op;
    let xs = ins;
    while (xs.length > 4) { const next = []; for (let k = 0; k < xs.length; k += 4) next.push(this.gate(first, xs.slice(k, k + 4), `${name}_in`)); xs = next; }
    const s = this.symbol(`${op}${xs.length}`, {}, name);
    xs.forEach((x, k) => this.into(x, s, `I${k}`));
    return this.from(s, 'O');
  }
  inv(v, name) {
    if (v.c) return { c: v.c === '1' ? '0' : '1' };
    const s = this.symbol('inv', {}, name), out = this.from(s, 'O');
    this.into(v, s, 'I');
    this.invs.push({ s, v, out });
    return out;
  }
  /** Whether every condition [value, level] holds: 1 when none is left once the constants are taken, an AND with its low ones inverted. */
  all(conds, name) {
    if (conds.some(([v, l]) => v.c && v.c !== l)) return { c: '0' };
    const left = conds.filter(([v]) => !v.c), lows = left.filter(([, l]) => l === '0'), xs = [...lows, ...left.filter(([, l]) => l === '1')].map(([v]) => v);
    if (!xs.length) return { c: '1' };
    if (xs.length === 1) return lows.length ? this.inv(xs[0], name) : xs[0];
    if (xs.length > 4) return this.gate('and', left.map(([v, l], k) => (l === '0' ? this.inv(v, `${name}_n${k}`) : v)), name);
    const s = this.symbol(`and${xs.length}${lows.length ? `b${lows.length}` : ''}`, {}, name);
    xs.forEach((x, k) => this.into(x, s, `I${k}`));
    return this.from(s, 'O');
  }
  /** Whether any of the conditions holds: not every one the other way. */
  any(conds, name) { return this.inv(this.all(conds.map(([v, l]) => [v, l === '1' ? '0' : '1']), name), `${name}_ANY`); }
  /** on ? a : b, a wire or an inverter when that is all it is. */
  choose(on, a, b, name) {
    if (on.c) return on.c === '1' ? a : b;
    if (a.c && b.c) return a.c === b.c ? a : a.c === '1' ? on : this.inv(on, name);
    const s = this.symbol('mux2', {}, name);
    this.into(b, s, 'D0'); this.into(a, s, 'D1'); this.into(on, s, 'S0');
    return this.from(s, 'O');
  }

  // ---------------------------------------------------------------- a net's logic
  build() {
    this.markers();
    while (this.queue.length) { const i = this.queue.shift(); this.made.get(i).to = this.logic(i); }
    this.leftOut();
  }
  logic(i) {
    if (this.same.has(i)) return this.ref(this.same.get(i));
    const src = this.source.get(i);
    if (src) return this.port(src.port);
    if (this.odd.has(i)) {
      const c = this.odd.get(i)[0];
      this.fail(`${c.part} joins two nets ${this.strong(i) ? 'both driven' : 'that no output nor supply drives itself'} (${netText(this.nets.nets[c.a])}; ${netText(this.nets.nets[c.b])}): ${this.strong(i) ? 'a contact on an open collector\'s line' : 'contacts in series'} cannot be converted`);
      return { c: '0' };
    }
    const gs = this.gates.get(i) || [], os = this.outs.get(i) || [];
    const always = [...gs.filter((x) => !x.g.en).map((x) => this.gateOf(x)), ...os.filter((x) => !this.enables(x).length).map((x) => this.output(x))];
    const some = [...gs.filter((x) => x.g.en).map((x) => ({ on: x.g.en.map(([n, l]) => [this.ref(this.netOf(x.p, n)), l]), of: () => this.gateOf(x), id: x.p.id })),
      ...os.filter((x) => this.enables(x).length).map((x) => ({ on: this.enables(x).map(([port, l]) => [this.ref(this.portNet(x.p, x.d, port)), l]), any: x.d.threeState?.any, of: () => this.output(x), id: x.p.id }))];
    // (open collector outputs on one net: a wired AND)
    let v = always.length ? this.gate('and', always, `WIRED_${(gs[0] ?? os[0]).p.id}`) : null;
    if (some.length) {
      v ??= { c: this.idle(i) };
      for (const x of some.reverse()) { const on = this[x.any ? 'any' : 'all'](x.on, `${x.id}_EN`); v = on.c === '0' ? v : this.choose(on, x.of(), v, `${x.id}_BUS`); }
    }
    if (v) return v;
    return this.contactsOf(i);
  }
  // the contacts that close onto a net: the first closed one's level, else its idle level (a slide switch's two, one of them always closed)
  contactsOf(i) {
    const cs = this.contacts.get(i), last = cs[cs.length - 1];
    const both = cs.length > 1 && cs[cs.length - 2].port === last.port && cs[cs.length - 2].when !== last.when;
    const wired = wiredContacts(this.nets, cs);
    if (wired.length) return this.wiredOf(i, cs, wired);
    if (!both) this.floating(i, this.idle(i));
    let v = both ? this.ref(last.from) : { c: this.idle(i) };
    for (const c of cs.slice(0, both ? -1 : undefined).reverse()) {
      const on = this.port(c.port), x = this.ref(c.from);
      v = c.when ? this.choose(on, x, v, `${c.port.replace(/\W+/g, '_')}_SEL`) : this.choose(on, v, x, `${c.port.replace(/\W+/g, '_')}_SEL`);
    }
    return v;
  }
  // (open collector lines, each through a contact of its own: low while any closed one's is, #9945)
  wiredOf(i, cs, wired) {
    const idle = this.idle(i), on = (c) => [this.port(c.port), c.when ? '1' : '0'], sel = (c) => `${c.port.replace(/\W+/g, '_')}_SEL`;
    this.floating(i, idle);
    let v = this.gate('nor', wired.map((c) => this.all([on(c), [this.ref(c.from), '0']], sel(c))), `WIRED_${wired[0].c.part}`);
    if (idle === '0') v = this.choose(this.any(wired.map(on), `${wired[0].c.part}_ON`), v, { c: '0' }, `${wired[0].c.part}_BUS`);
    for (const c of cs.filter((x) => !wired.includes(x)).reverse()) v = this.choose(this.all([on(c)], sel(c)), this.ref(c.from), v, sel(c));
    return v;
  }
  enables({ d, q }) { return threeState(d)?.(pinPort(q)) ?? []; }
  gateOf({ p, d, g, k }) {
    const name = d.gates.length > 1 ? `${p.id}_${k + 1}` : p.id;
    // (a transceiver's pin, driven both ways: its direction must be fixed, one way's buffers then never on)
    if (d.pins.find((q) => q.n === g.out).io && !g.en.every(([n]) => this.constOf(this.netOf(p, n)) != null)) {
      this.fail(`${named(p, d)} drives its pins both ways: only one with its direction and enable fixed (on the supply) is converted`);
      return { c: '0' };
    }
    const ins = g.ins.map((n) => this.ref(this.netOf(p, n)));
    if (g.fn === 'not') { const s = this.symbol('inv', {}, name); this.into(ins[0], s, 'I'); return this.from(s, 'O'); }
    // (a three-state buffer that is always on is a buffer; one that is not, its bus's multiplexer)
    if (g.fn === 'buf') { if (g.en && !g.en.every(([n]) => this.constOf(this.netOf(p, n)) != null)) return ins[0]; const s = this.symbol('buf', {}, name); this.into(ins[0], s, 'I'); return this.from(s, 'O'); }
    if (g.fn === 'aoi') { let at = 0; return this.gate('nor', g.terms.map((n, t) => this.gate('and', ins.slice(at, (at += n)), `${name}_T${t + 1}`)), name); }
    return this.gate(g.fn, ins, name);
  }

  // ---------------------------------------------------------------- an IC's output
  output({ p, d, q }) {
    const port = pinPort(q);
    if (d.kind === 'model') return this.moduleChip(p, d, q);
    const units = paletteUnits(d);
    const val = (x) => this.ref(this.portNet(p, d, x));
    // (a control never active is none; a preset and a clear both used: the chip's own answer to both, the module's)
    const live = (c) => c && this.constOf(this.portNet(p, d, c[0])) !== (c[1] === '1' ? '0' : '1');
    if (!units || units.some((u) => u.kind === 'ff' && live(u.pre) && live(u.clr))) return this.moduleIc(p, d, port);
    const k = units.findIndex((u) => [u.q, u.qn, u.yn, u.co, ...(u.s && u.kind === 'add' ? u.s : []), ...[u.y ?? []].flat()].includes(port)), u = units[k];
    const name = units.length > 1 ? `${p.id}_${k + 1}` : p.id, key = `${p.id}/${k}`;
    const once = (make) => { if (!this.units.has(key)) this.units.set(key, make()); return this.units.get(key); };
    if (u.kind === 'ff') return this.flipFlop(u, port, { val, live, name, once });
    const s = once(() => {
      if (u.kind === 'add') {
        const x = this.symbol('add', { width: u.a.length, cin: true, cout: true, bits: true }, name);
        u.a.forEach((a, i) => this.into(val(a), x, `A${i}`)); u.b.forEach((a, i) => this.into(val(a), x, `B${i}`)); this.into(val(u.ci), x, 'CI');
        return x;
      }
      const on = this.all(u.en.map(([e, l]) => [val(e), l]), `${name}_EN`), en = on.c !== '1';
      const x = u.kind === 'decoder' ? this.symbol('decoder', { n: u.a.length, en }, name) : this.symbol(`mux${u.d.length}`, { en }, name);
      if (u.kind === 'decoder') u.a.forEach((a, i) => this.into(val(a), x, `A${i}`));
      else { u.d.forEach((a, i) => this.into(val(a), x, `D${i}`)); u.s.forEach((a, i) => this.into(val(a), x, `S${i}`)); }
      if (en) this.into(on, x, 'E');
      return x;
    });
    if (u.kind === 'add') return this.pin(s, port === u.co ? 'CO' : `S${u.s.indexOf(port)}`);
    if (u.kind === 'mux') return port === u.y ? this.pin(s, 'O') : this.inv(this.pin(s, 'O'), `${name}_N`);
    const o = this.pin(s, `D${u.y.indexOf(port)}`);
    return u.inv ? this.inv(o, `${name}_Y${u.y.indexOf(port)}`) : o;
  }
  // (an output pin's net, one for all it drives)
  pin(s, pin) { const key = `${s.id}.${pin}`; if (!this.units.has(key)) this.units.set(key, this.from(s, pin)); return this.units.get(key); }
  flipFlop(u, port, { val, live, name, once }) {
    const s = once(() => {
      const [pre, clr] = [live(u.pre), live(u.clr)];
      const x = this.symbol(`f${u.d ? 'd' : 'jk'}${clr ? 'c' : ''}${pre ? 'p' : ''}${u.ce ? 'e' : ''}`, { init: '0' }, name);   // (a preset's starts at 1 else: the chip's start is unknown)
      const at = ([c, l], n) => (l === '1' ? val(c) : this.inv(val(c), `${name}_${n}`));
      if (u.d) this.into(val(u.d), x, 'D');
      else { this.into(val(u.j), x, 'J'); this.into(u.k ? val(u.k) : this.inv(val(u.kn), `${name}_K`), x, 'K'); }
      this.into(at(u.clk, 'C'), x, 'C');
      if (pre) this.into(at(u.pre, 'PRE'), x, 'PRE');
      if (clr) this.into(at(u.clr, 'CLR'), x, 'CLR');
      if (u.ce) this.into(at(u.ce, 'CE'), x, 'CE');
      return x;
    });
    if (port === u.qn) s.params.qn = true;
    return this.pin(s, port === u.qn ? 'QN' : 'Q');
  }
  // an IC as a module of its own, its HDL written beside the schematic once for all of its kind
  moduleIc(p, d, port) {
    const ports = moduleIcPorts(d), key = `${p.id}/module`;
    if (!this.units.has(key)) {
      const x = this.symbol('module', { module: this.icModule(d, ports).name, ports: ports.map((q) => ({ ...q })), generics: {} }, p.id);
      this.units.set(key, x);
      for (const q of ports.filter((y) => y.dir === 'in')) this.into(this.ref(this.portNet(p, d, q.name)), x, q.name);
    }
    return this.pin(this.units.get(key), port);
  }
  icModule(d, ports) {
    if (this.icModules.has(d.chip)) return this.icModules.get(d.chip);
    const base = moduleIcName(d), ext = this.doc.lang === 'verilog' ? '.v' : '.vhd';
    for (let k = 1; ; k++) {
      const name = k > 1 ? `${base}_${k}` : base, path = `${this.dir}/${name}${ext}`, text = moduleIcHdl(d, name, this.doc.lang), was = this.textOf(path);
      // (already there, as this one writes it: that one)
      if (was != null ? was.trim() !== text.trim() : this.taken.has(name)) continue;
      const mod = { name, path, text, made: was == null, chip: d.chip, ports };
      this.icModules.set(d.chip, mod);
      return mod;
    }
  }
  // a chip of a module of the project: its symbol, a vector port's bits joined and taken from its bus
  moduleChip(p, d, q) {
    const key = `${p.id}/module`;
    if (!this.units.has(key)) {
      const mod = Object.values(this.modules).find((x) => x.name.toLowerCase() === String(d.module).toLowerCase());
      if (!mod) { this.fail(`${named(p, d)}: its module '${d.module}' is not in the project`); return { c: '0' }; }
      const x = this.symbol('module', { module: mod.name, ports: mod.ports.map((y) => ({ ...y })), generics: { ...(p.generics ?? {}) } }, p.id);
      this.units.set(key, x);
      for (const y of mod.ports.filter((z) => z.dir === 'in')) {
        const bits = d.pins.filter((z) => z.port === y.name && z.dir === 'in').map((z) => ({ bit: z.bit, v: this.ref(this.netOf(p, z.n)) }));
        this.into(y.width > 1 ? this.join(bits, d.vectors[y.name], `${p.id}_${y.name}`) : bits[0].v, x, y.name);
      }
    }
    const s = this.units.get(key);
    if (q.bit == null) return this.pin(s, q.port);
    const order = d.vectors[q.port];
    return this.tap(this.pin(s, q.port), order.length - 1 - order.indexOf(q.bit), order.length, `${p.id}_${q.port}_${q.bit}`);
  }
  // a bus of bits ({ bit, v }), the first of `order` its most significant
  join(bits, order, name) {
    const s = this.symbol('busjoin', { widths: order.map(() => 1).join(',') }, name);
    order.forEach((b, k) => this.into(bits.find((x) => x.bit === b)?.v ?? { c: '0' }, s, `I${k}`));
    return Object.assign(this.from(s, 'O'), { width: order.length });
  }
  tap(bus, bit, width, name) {
    const s = this.symbol('slice', { msb: bit, lsb: bit }, name);
    bus.width = width;
    this.into(bus, s, 'I');
    return this.from(s, 'O');
  }

  // ---------------------------------------------------------------- the I/O markers
  markers() {
    const decls = portDecls(this.ports);
    this.inputs = new Map();
    decls.forEach((x, k) => this.doc.ports.push({ id: `P${k + 1}`, name: x.name, dir: x.dir, width: x.width ?? 1, x: 0, y: 0 }));
    const marker = new Map(this.doc.ports.map((x) => [x.name, x]));
    this.portNets = new Map(this.doc.ports.filter((x) => x.dir === 'in').map((x) => { const n = this.net(); n.eps.push({ port: x.id }); n.drivers.push(n.eps[0]); n.width = x.width; return [x.name, n]; }));
    const bits = new Map();
    for (const { p } of this.parts) for (const l of partLamps(p)) {
      const b = busOf(l.port), a = this.ref(this.netOf(p, l.a)), k = this.ref(this.netOf(p, l.k));
      const v = this.all([[k, '0'], [a, '1']], `${b.base}${b.bit ?? ''}_ON`);
      if (b.bit == null) this.wires.push([v, { port: marker.get(b.base).id }]);
      else { if (!bits.has(b.base)) bits.set(b.base, []); bits.get(b.base).push({ bit: b.bit, v }); }
    }
    for (const [base, list] of bits) {
      const w = marker.get(base).width;
      // (a bus of one bit: its marker is one, base(0:0))
      this.wires.push([w > 1 ? this.join(list, Array.from({ length: w }, (_, k) => w - 1 - k), `${base}_BUS`) : list[0].v, { port: marker.get(base).id }]);
    }
  }
  port(name) {
    const b = busOf(name), n = this.portNets.get(b.base);
    if (b.bit == null || n.width === 1) return n;
    if (!this.inputs.has(name)) this.inputs.set(name, this.tap(n, b.bit, n.width, `${b.base}_${b.bit}`));
    return this.inputs.get(name);
  }

  // ---------------------------------------------------------------- what is not converted
  fail(text) { if (!this.errors.includes(text)) this.errors.push(text); }
  leftOut() {
    for (const { p, d } of this.parts) {
      if (converts(d)) {
        // (an IC, or a module's chip, that nothing the lamps show depends on)
        if ((d.kind === 'ic' || d.kind === 'model') && !d.pins.some((q) => isOut(q) && this.used.has(this.netOf(p, q.n)))) this.warnings.push(`${p.id} (${d.kicad?.value ?? d.type}) is not converted: no LED nor display depends on its outputs`);
        continue;
      }
      // (its pins on a net the logic reads: one that may drive it, and nothing converted does)
      const pin = d.pins.find((q) => {
        const i = this.netOf(p, q.n);
        if (i == null || !this.used.has(i) || isSupply(q) || ['in', 'vcc', 'gnd', 'nc', 'probe'].includes(q.dir)) return false;
        if (d.kind === 'meter') return false;
        if (switched(d)) return !this.source.has(i);
        return isOut(q) || !(this.strong(i) || this.same.has(i) || (d.type === 'capacitor' && (this.contacts.has(i) || this.pulls.has(i))));
      });
      if (pin) this.fail(`${named(p, d)} cannot be converted, and the circuit's logic reads its pin ${pin.name}`);
      else this.warnings.push(`${named(p, d)} is not converted: the schematic is the circuit's logic without it`);
    }
  }

  // ---------------------------------------------------------------- the nets as placeAndRoute reads them
  // (two of its own inverters in a row, an active low output lighting an LED by its cathode: a wire; a gate of the circuit stays)
  unpair(end) {
    const by = new Map(this.invs.map((x) => [x.out, x])), gone = new Set();
    for (const x of this.invs) { const y = by.get(end(x.v)); if (y && !gone.has(y.s.id)) { x.out.to = y.v; gone.add(x.s.id); } }
    this.wires = this.wires.filter(([, ep]) => !gone.has(ep.sym));
    const read = new Set(this.wires.map(([v]) => end(v)));
    for (const x of this.invs) if (!read.has(x.out)) gone.add(x.s.id);
    this.wires = this.wires.filter(([, ep]) => !gone.has(ep.sym));
    this.doc.symbols = this.doc.symbols.filter((s) => !gone.has(s.id));
  }
  finish() {
    const end = (v) => { const seen = new Set(); while (v.to && !seen.has(v)) { seen.add(v); v = v.to; } return v; };
    this.unpair(end);
    const conns = new Set(this.portNets.values()), consts = new Map();
    for (const [v0, ep] of this.wires) {
      let v = end(v0);
      if (v.c) {
        // (a constant beside the symbol it goes to: one of each level a symbol)
        const key = `${ep.sym ?? ep.port}/${v.c}`;
        if (!consts.has(key)) consts.set(key, this.from(this.symbol(v.c === '1' ? 'vcc' : 'gnd', { width: 1 }, `${v.c === '1' ? 'VCC' : 'GND'}_1`), v.c === '1' ? 'P' : 'G'));
        v = consts.get(key);
      }
      v.eps.push(ep);
      conns.add(v);
    }
    return [...conns].filter((n) => n.eps.length > 1).map((n, k) => ({ name: `__n${k + 1}`, width: n.width ?? 1, eps: n.eps, drivers: n.drivers }));
  }
  allModules() {
    const out = { ...this.modules }, lang = this.doc.lang;
    for (const x of this.icModules.values()) Object.assign(out, modulesFromLibrary(compile([{ path: x.path, lang, text: x.text }]), { sources: { [x.path]: x.text } }));
    return out;
  }
}
