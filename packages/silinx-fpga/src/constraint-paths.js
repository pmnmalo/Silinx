// Silinx toolchain - the names of a constraints file that are not ports': an instance's and an internal net's (#11603). The hierarchy is
// written u1/x (ISE's), u1.x or as the netlist has it (the net u1.x, the instance u1_x): each finds the same one. A register that a
// process makes is an instance too, by its signal's name, as in ISE (s, u1/s, cnt_3): Yosys gives its cell a name of its own.
// (A signal of a VHDL block or a generate is s in ISE, no label, and an instance in one b1.u: both are found, and an instance with no label, u,
// as the netlist had it before #11325, when one alone has the name.) The model is given the netlist's own names, so what reads it afterwards (the packer, nextpnr's netlist, the timing analysis, nextpnr's files) finds them.
import { topModule } from './fpga/netlist.js';
import { ucfPattern } from './ucf-pattern.js';

/** A name with the hierarchy's separators and a bit's brackets written in one way. */
const flat = name => String(name).replace(/[/.]/g, '_').replace(/<(\d+)>/g, '[$1]').toLowerCase();
const wild = name => /[*?]/.test(name);
// the INST statements the toolchain applies by the instance's name: the site of one (a pin's name is an I/O buffer's: pad-settings.js), IOB
const INST = /^INST\s+"?([^"\s]+)"?\s+(LOC\s*=\s*"?(?!(?:[A-Z]{1,2}|P)\d+"?\s*$)[^"\s;]+"?|IOB\s*=\s*"?(?:TRUE|FALSE|FORCE)"?)\s*$/i;

/** The names of `list` that `name` is: the one written so, else those it is with its separators as the netlist's. */
function named(list, name) {
  if (list.includes(name)) return [name];
  const re = ucfPattern(flat(name));
  return list.filter(n => re.test(flat(n)));
}

/** A net's path (u1.b1.s) as ISE has it, without the labels of the blocks and the generates that it is in (labels: the netlist's; a turn's, g[0], by its form): u1.s. */
function unlabelled(path, labels) {
  const parts = path.split('.'), leaf = parts.pop();
  let at = '';
  return [...parts.filter(p => { at = at ? `${at}.${p}` : p; return !/\[-?\d+\]$/.test(p) && !labels.has(at.toLowerCase()); }), leaf].join('.');
}

/** An instance's name in the netlist (b1_u) without the label of the block it is in, u; null when it is in none. */
export function instanceWithNoLabel(name, labels = []) {
  const n = flat(name);
  const inside = labels.filter(l => n.startsWith(`${flat(l)}_`)).sort((a, b) => b.length - a.length)[0];
  return inside === undefined ? null : flat(unlabelled(`${inside}.`, new Set(labels.map(l => l.toLowerCase())))) + n.slice(inside.length + 1);
}

/** The registers that a process makes, by the signals of their outputs: [{ cell, names }], a name u1.s, a vector's bit cnt_3 (mod: the top of Yosys's JSON). */
function registersOf(mod) {
  if (!mod) return [];
  const at = new Map(), out = [];
  for (const [cell, c] of Object.entries(mod.cells ?? {})) {
    if (!cell.startsWith('$') || !/^(FD|LD)/.test(c.type) || typeof c.connections?.Q?.[0] !== 'number') continue;
    const x = { cell, names: [] };
    at.set(c.connections.Q[0], x); out.push(x);
  }
  // (a clock made in the design: its name is the net's past the global buffer that the synthesis puts on it)
  for (const [n, c] of Object.entries(mod.cells ?? {})) if (n.startsWith('$') && c.type === 'BUFG' && at.has(c.connections.I?.[0])) at.set(c.connections.O[0], at.get(c.connections.I[0]));
  for (const [net, n] of Object.entries(mod.netnames ?? {})) {
    // (a port's register, before its buffer: the port's name)
    const port = /^\$iopadmap\$(.+)$/.exec(net)?.[1];
    if (n.hide_name && !port) continue;
    // (one bit: x or x_0, as the front end writes a scalar as a bus of one bit)
    n.bits.forEach((b, i) => at.get(b)?.names.push(`${port ?? net}_${(n.offset ?? 0) + (n.upto ? n.bits.length - 1 - i : i)}`, ...(n.bits.length > 1 ? [] : [port ?? net])));
  }
  return out;
}

/** The cells of the registers that `name` is: a wildcard's by the path (u_* is not u/s). as: a register's name to the one compared. */
function registersNamed(registers, name, as = n => n) {
  const by = wild(name) ? n => n.replace(/\//g, '.').toLowerCase() : flat, re = ucfPattern(by(name));
  return registers.filter(r => r.names.some(n => re.test(by(as(n))))).map(r => r.cell);
}

/** The internal net that `name` is, among those of `nl` that have a name: { net } (none: undefined), or { several: their names }. An alias of a net (mod: the top of Yosys's JSON) is the net. */
function netNamed(nl, name, mod, labels) {
  const own = new Set(nl.nets.filter(n => n.const === undefined && n.name).map(n => n.name));
  if (own.has(name)) return { net: name };
  const nets = new Map([...own].map(n => [n, n]));   // a name -> the netlist's of the same net
  if (mod) {
    const at = new Map();
    for (const [net, n] of Object.entries(mod.netnames ?? {})) if (!n.hide_name) n.bits.forEach((b, i) => { if (typeof b === 'number') at.set(b, [...(at.get(b) ?? []), n.bits.length > 1 ? `${net}<${(n.offset ?? 0) + (n.upto ? n.bits.length - 1 - i : i)}>` : net]); });
    for (const names of at.values()) { const is = names.find(n => own.has(n)); if (is) for (const n of names) nets.set(n, is); }
  }
  const all = [...nets.keys()], is = flat(name);
  const on = all.filter(n => flat(n) === is), found = new Set((on.length ? on : all.filter(n => flat(unlabelled(n, labels)) === is)).map(n => nets.get(n)));
  return found.size > 1 ? { several: [...found] } : { net: [...found][0] };
}

/**
 * A constraints' model (readConstraints's, or null) with the netlist's names (nl: fpga/netlist.js; text: Yosys's JSON of it, for its registers) for its instances and its clocks'
 * internal nets: { model, warnings }, a warning for each INST that names no instance, or several with no wildcard, and for a clock on several nets; a clock's net that is not
 * found stays as written (the timing analysis says it, or nextpnr). The same model when nothing changes.
 */
export function withNetlistNames(model, nl, text = null) {
  if (!model || !['ucf', 'pcf', 'lpf'].includes(model.format)) return { model, warnings: [] };
  const warnings = [], ports = new Set(nl.ports.flatMap(p => [p.name, ...p.bits.map(b => b.name)]).map(flat));
  const labels = new Set((nl.labels ?? []).map(l => l.toLowerCase())), file = model.name || 'the constraints';
  let cells = null, registers = null, top = null, changed = false;
  const mod = () => (text ? top ??= topModule(JSON.parse(text))[1] : null);
  // (the names to write, when they have some)
  const of = on => { const names = on.map(n => (n.startsWith('$') ? registers?.find(r => r.cell === n)?.names.at(-1) : n)).filter(Boolean); return names.length ? ` (${names.join(', ')})` : ''; };
  const other = model.format !== 'ucf' ? model.other : (model.other ?? []).flatMap(st => {
    const m = INST.exec(String(st).trim());
    if (!m || m[1] === '*') return [st];   // (every one: as it is)
    let on = named(cells ??= nl.cells.map(c => c.name), m[1]);
    if (!on.length || wild(m[1])) on = [...new Set([...on, ...registersNamed(registers ??= registersOf(mod()), m[1])])];
    if (!on.length || wild(m[1])) {   // (with no label: a block's or a generate's)
      const re = ucfPattern(flat(m[1]));
      on = [...new Set([...on, ...cells.filter(c => re.test(instanceWithNoLabel(c, nl.labels) ?? '')), ...registersNamed(registers, m[1], n => unlabelled(n, labels))])];
    }
    if (!on.length || (on.length > 1 && !wild(m[1]))) {
      warnings.push(`${file}: "${String(st).trim()}" is not applied: ${on.length ? `${on.length} instances or registers of the netlist have that name${of(on)}` : `the netlist has no instance or register named ${m[1]}`}.`);
      return [st];
    }
    if (on.length === 1 && on[0] === m[1]) return [st];
    changed = true;
    return on.map(n => `INST "${n}" ${m[2]}`);
  });
  const clocks = (model.clocks ?? []).map(c => {
    if (ports.has(flat(c.net))) return c;
    const { net, several } = netNamed(nl, c.net, mod(), labels);
    if (several) warnings.push(`${file}: the clock's net ${c.net} is ${several.length} nets of the netlist (${several.join(', ')}): its constraint is not applied. Write one of them.`);
    if (!net || net === c.net) return c;
    changed = true;
    return { ...c, net: model.format === 'ucf' ? net : net.replace(/<(\d+)>$/, '[$1]') };
  });
  if (!changed) return { model, warnings };
  const { forPorts } = model;
  // (read again knowing the top's ports, #63: the names of this model kept)
  return { model: { ...model, other, clocks, ...(forPorts ? { forPorts: p => ({ ...forPorts(p), other, clocks }) } : {}) }, warnings };
}
