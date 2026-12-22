// Silinx toolchain - the top's ports as nextpnr names them, for the back ends whose constraints nextpnr reads (the iCE40's
// PCF, #2295; the 7-series' XDC, #3146), and the attributes given to a whole bus or a pattern of them, each bit's (#9384).
import { byName, setByName, ucfPattern } from './ucf.js';

/** A port's bits as nextpnr names them: q[0], q[1]… (a bus), clk (a bit); a vector of one bit too: btn, not btn[0] (#2518). */
export function portBits(netlistText, top) {
  const mods = JSON.parse(netlistText).modules || {};
  const mod = mods[top] || Object.values(mods).find(m => m.attributes?.top) || {};
  return Object.entries(mod.ports || {}).flatMap(([name, p]) => (p.bits.length > 1 ? p.bits.map((_, i) => `${name}[${(p.offset || 0) + i}]`)
    : [{ name, bit: `${name}[${p.offset || 0}]` }])).map(b => (typeof b === 'string' ? { name: b } : b));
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
