// Silinx toolchain - the top's ports as nextpnr names them, for the back ends whose constraints nextpnr reads (the iCE40's
// PCF, #2295; the 7-series' XDC, #3146), and the attributes given to a whole bus or a pattern of them, each bit's (#9384).
import { byName, setByName, ucfPattern } from './ucf.js';

/** The index that a port of a Yosys netlist declares for its bit i, bits[0] its least significant: from its offset up, or down to it when it is
 *  declared [0:3] or (0 to 3), its upto (#11628). */
export const portIndex = (p, i) => (p.offset || 0) + (p.upto ? p.bits.length - 1 - i : i);

/** That bit's name as nextpnr has it: q[2], clk (a port of one bit, but one declared from another index than 0: q[3]). */
export const portBitName = (name, p, i) => (p.bits.length > 1 || p.offset ? `${name}[${portIndex(p, i)}]` : name);

/** A port's bits as nextpnr names them: q[0], q[1]… (a bus), clk (a bit); a vector of one bit too: btn, not btn[0] (#2518). */
export function portBits(netlistText, top) {
  const mods = JSON.parse(netlistText).modules || {};
  const mod = mods[top] || Object.values(mods).find(m => m.attributes?.top) || {};
  return Object.entries(mod.ports || {}).flatMap(([name, p]) => p.bits.map((_, i) => ({ name: portBitName(name, p, i), ...(p.bits.length === 1 && !p.offset && { bit: `${name}[0]` }) })));
}

/** (#11628) The netlist (its JSON's text) with its top's ports, and their nets, of the ranges that the design declares: ranges, { port: { left,
 *  right } }, of the flat Verilog's, whose vectors are all [n-1:0]. The bits stay where they are, only their names change. */
export function withPortRanges(json, top, ranges) {
  const given = Object.entries(ranges || {});
  if (!json || !given.length) return json;
  const j = JSON.parse(json), m = j.modules?.[top];
  for (const [name, { left, right }] of given) {
    // (a name that starts with a digit keeps its escape in Yosys's JSON)
    for (const x of [m?.ports, m?.netnames].map(o => o?.[name] ?? o?.[`\\${name}`])) {
      if (!x || x.bits.length !== Math.abs(left - right) + 1) continue;
      delete x.offset;
      delete x.upto;
      Object.assign(x, Math.min(left, right) && { offset: Math.min(left, right) }, left < right && { upto: 1 });
    }
  }
  return JSON.stringify(j, null, 2);
}

/** A synthesis's result (r) with its netlist's ports of the ranges that its input says (input.ranges): what every back end reads. */
export function declaredPorts(r, input) {
  const file = `${r.top}.json`;
  return input.ranges && r.files?.[file] ? { ...r, files: { ...r.files, [file]: withPortRanges(r.files[file], r.top, input.ranges) } } : r;
}

/** (#11628) nextpnr's routed design (its JSON) with its top's ports as the netlist given to it declares them: nextpnr writes a port [0:3] as
 *  [3:0], its bit 0 the least significant, and what is connected to the whole port would be turned round. */
export function routedPortsAs(routedJson, netlistText, top) {
  const mods = JSON.parse(netlistText).modules || {}, mod = mods[top] || Object.values(mods).find(m => m.attributes?.top) || {};
  const up = Object.entries(mod.ports || {}).filter(([, p]) => p.upto && p.bits.length > 1).map(([n]) => n);
  if (!up.length) return routedJson;
  const j = JSON.parse(typeof routedJson === 'string' ? routedJson : new TextDecoder().decode(routedJson));
  for (const m of Object.values(j.modules || {})) {
    for (const x of up.flatMap(n => [m.ports?.[n], m.netnames?.[n]])) if (x && !x.upto) { x.bits.reverse(); x.upto = 1; }
  }
  return JSON.stringify(j);
}

// the pad's pin of the pad cells that nextpnr builds on a free pin when no port is on it (ECP5's and MachXO2's; the iCE40's)
const PADS = { TRELLIS_IO: 'B', SB_IO: 'PACKAGE_PIN', SB_GB_IO: 'PACKAGE_PIN', SB_IO_OD: 'PACKAGEPIN' };
/** (#10835) The error of the netlist's pad cells on no port of the top, or null: each would be built on a pin that the design does not
 *  name, and drive what a board has there. */
export function padsOfNoPort(netlistText, top) {
  const mods = JSON.parse(netlistText).modules || {}, mod = mods[top] || Object.values(mods).find(m => m.attributes?.top) || {};
  const bits = new Set(Object.values(mod.ports || {}).flatMap(p => p.bits));
  const lost = Object.entries(mod.cells || {}).filter(([, c]) => PADS[c.type] && !bits.has(c.connections?.[PADS[c.type]]?.[0]));
  if (!lost.length) return null;
  const names = lost.slice(0, 3).map(([n, c]) => `${n} (${c.type})`).join(', ') + (lost.length > 3 ? '…' : '');
  return `${lost.length === 1 ? 'a pad cell is' : `${lost.length} pad cells are`} on no port of <${top}>: ${names}. A pin that the design does not name would be used: connect the pad to a port of the top module`;
}

/** (#2518) The constraints' names as nextpnr's: a one-bit port's btn[0] (a board's constraints name every bus's bits so) as btn. */
export function nextpnrNames(model, bits) {
  const rename = new Map(bits.filter(b => b.bit && !model.assignments?.[b.name] && model.assignments?.[b.bit]).map(b => [b.bit, b.name]));
  if (!rename.size) return model;
  const to = n => rename.get(n) || n;
  return { ...model, assignments: Object.fromEntries(Object.entries(model.assignments).map(([n, a]) => [to(n), a])), clocks: (model.clocks || []).map(c => ({ ...c, net: to(c.net) })) };
}

// a port's attributes with a later statement's: the format's own ones (lpf, pdc, cst, ccf: { KEY: value }) key by key
const merged = (a, b) => ({ ...a, ...b, ...Object.fromEntries(['lpf', 'pdc', 'cst', 'ccf'].filter(k => a?.[k] && b[k]).map(k => [k, { ...a[k], ...b[k] }])) });

/**
 * (#9384) The constraints of the design's port bits, named as nextpnr's (names: x[1]): an attribute given to a whole bus (led) or to a
 * pattern (led[*], led?) is each of its bits', since nextpnr looks for a port of that very name and says nothing when there is
 * none; of two statements on one port the last wins, as the vendors' tools read them. A pin given to several ports is none's, and a
 * pattern of no port changes nothing: both are said. A plain name of no port stays as it is (a board's file names every pin).
 * Returns { model, warnings }: the warnings' texts (without the WARNING:Place - prefix); file: the constraints file's name in them.
 */
export function bitConstraints(model, bits, file = 'the constraints') {
  const { netStatements, ...rest } = nextpnrNames(model, bits);
  const names = bits.map(b => b.name), has = new Set(names), of = new Map(bits.filter(b => b.bit).map(b => [b.bit, b.name]));
  const wild = n => /[*?]/.test(n);
  const targets = n => {
    if (has.has(n)) return [n];
    if (of.has(n)) return [of.get(n)];
    if (!wild(n)) return names.filter(b => b.startsWith(`${n}[`));
    const p = ucfPattern(n);
    return bits.filter(b => p.test(b.name) || (b.bit && p.test(b.bit))).map(b => b.name);
  };
  const given = netStatements?.length ? netStatements.map(s => [s.net, s.attrs]) : Object.entries(rest.assignments || {});
  const assignments = {}, warnings = new Set();
  for (const [net, attrs] of given) {
    const to = targets(net);
    if (!to.length && wild(net)) { warnings.add(`${net} (in ${file}) is no port of the design: its constraints change nothing.`); continue; }
    const { loc, pairLoc, ...io } = attrs;
    if (to.length > 1 && loc) warnings.add(`the pin ${loc} is given to ${net} (in ${file}), ${to.length} ports: it is not applied. Give each port its own.`);
    for (const n of to.length ? to : [net]) setByName(assignments, n, merged(byName(assignments, n), to.length > 1 ? io : attrs));
  }
  return { model: { ...rest, assignments }, warnings: [...warnings] };
}

/**
 * (#9404) The clocks a constraints file asks of the design's port bits (bits, nextpnr's names), those on no port left out, said:
 * nextpnr takes them in silence. Returns { clocks, warnings }.
 */
export function portClocks(clocks, bits, file = 'the constraints') {
  const has = new Set(bits.map(b => b.name)), lost = clocks.filter(c => !has.has(c.net));
  return { clocks: clocks.filter(c => has.has(c.net)), warnings: lost.map(c => lostClock(c, file)) };
}
/** The warning of a clock on no port of the design. */
export const lostClock = (c, file) => `the clock ${c.name || c.net} (create_clock in ${file}) is on ${c.net}, which is no port of the design: it constrains nothing.`;

/** (#9402) The port whose clock a net of the synthesized design is (netlistText: its JSON): the port's own net, an alias of it, or the
 *  output of its input buffer (buffer: its cell's type, { type, i, o }): Map from each such net's name to the port's. */
export function clockPortsOf(netlistText, top, buffer) {
  const mods = JSON.parse(netlistText).modules || {}, mod = mods[top] || Object.values(mods).find(m => m.attributes?.top) || {};
  const flat = Object.values(mod.ports || {}).flatMap(p => p.bits), port = new Map(portBits(netlistText, top).map((b, i) => [flat[i], b.name]));
  for (const c of Object.values(mod.cells || {})) {
    const from = c.type === buffer?.type && port.get(c.connections?.[buffer.i]?.[0]), to = from && c.connections?.[buffer.o]?.[0];
    if (typeof to === 'number') port.set(to, from);
  }
  return new Map(Object.entries(mod.netnames || {}).flatMap(([n, w]) => (w.bits.length === 1 && port.has(w.bits[0]) ? [[n, port.get(w.bits[0])]] : [])));
}
