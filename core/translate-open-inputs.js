// Silinx - the inputs that a VHDL instance leaves open, in its Verilog (#11680): one with a default has it in VHDL, and in Verilog an open one
// floats, so its value is written in the port map. Isomorphic ES module.
import { atLine, cannot, walk } from './translate-util.js';

const lc = s => String(s ?? '').toLowerCase();
// the expression or type x with the names of `values` put in place of (the unit's generics by what the instance gives them)
function withValues(x, values) {
  if (Array.isArray(x)) return x.map(y => withValues(y, values));
  if (!x || typeof x !== 'object') return x;
  if (x.op === 'ref' && values.has(lc(x.name))) return values.get(lc(x.name));
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'loc' ? v : withValues(v, values)]));
}

/** The connections of the inputs with a default that the instance `it` leaves open, or does not name: Map(name -> its text), of the component it
 *  is of, and of the entity (a unit; either null when it is not known) those the component has not; the generics replaced by the instance's.
 *  known(name): whether the file has a name; write(value, type): the text. */
export function openInputs(it, component, entity, { known, write }) {
  const given = new Map((it.conns || []).map(c => [lc(c.port), !!c.expr])), out = new Map(), seen = new Set(), values = new Map();
  for (const unit of [component, entity]) {
    if (!unit) continue;
    for (const g of unit.generics ?? unit.params ?? []) {
      const p = (it.params || []).find(x => lc(x.name) === lc(g.name))?.value ?? values.get(lc(g.name)) ?? withValues(g.default, values);
      if (p) values.set(lc(g.name), p);
    }
    for (const p of unit.ports || []) {
      const name = lc(p.name);
      if (seen.has(name)) continue;
      seen.add(name);
      if (p.dir !== 'in' || !p.default || given.get(name)) continue;
      const value = withValues(p.default, values);
      walk(value, n => {
        if ((n.op === 'ref' || n.op === 'apply') && !known(lc(n.name))) { atLine(it); cannot(`the default of the input '${p.name}' of '${it.name}' (it reads '${n.name}', which is not of this file)`, it); }
      });
      out.set(name, write(value, withValues(p.type, values)));
    }
  }
  return out;
}
