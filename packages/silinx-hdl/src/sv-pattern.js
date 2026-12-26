// Silinx - SystemVerilog's assignment patterns (#8665, for Accellera's UVM; IEEE 1800-2017 10.9): '{a, b, c}, '{},
// '{default: v}, '{k: v}, typed by their target:
//   a queue or a dynamic array   '{a, b}: its elements, in order ('{}: empty); no keys
//   an associative array         '{k: v, …}: its entries; '{default: v}: the value of a key it has not; no positions
//   a struct                     '{a, b}: its fields in order, one each; '{f: v}: field f; '{default: v}: the others
//                                (a packed one's: their concatenation, each field's value fitted to its width)
//   a fixed unpacked array       '{a, b}: its elements from the left, one each; '{i: v}: element i; '{default: v}
// A struct's and a fixed array's are bound as VHDL's aggregates (elab-expr.js), an associative array's as the node
// { k: 'svq', op: 'alit', keys, vals, ad, t } (sv-queue.js), a queue's as its concatenation. Loaded with the classes,
// off the start-up (sv-class.js re-exports it, sv-queue.js calls it through svClasses).
import { ElabError, defaultValue } from './elaborate.js';
import { bindExpr, bindTo } from './elab-expr.js';

const WHAT = "an assignment pattern '{…}";

/** Assignment pattern e ({ op: 'pattern', items: [{ key?: expr | 'default', value }] }) bound to type expect. */
export function bindPattern(E, e, expect, loc) {
  const items = e.items, keyed = items.filter(i => i.key), dflt = items.find(i => i.key === 'default');
  if (items.filter(i => i.key === 'default').length > 1) throw new ElabError(`${WHAT} has one default: at most`, loc);
  if (keyed.length && keyed.length < items.length) throw new ElabError(`${WHAT} is either positional or keyed: not both`, loc);
  const k = expect?.kind;
  if (k === 'queue') {
    if (keyed.length) throw new ElabError(`${WHAT} of ${expect.dyn ? 'a dynamic array' : 'a queue'} lists its elements: no keys`, loc);
    const args = items.map(i => bindTo(E, i.value, expect.elem, loc));
    return { k: 'svq', op: 'cat', args, spread: args.map(() => false), t: expect };
  }
  if (k === 'assoc') {
    if (items.length && !keyed.length) throw new ElabError(`${WHAT} of an associative array lists its entries, key: value`, loc);
    const entries = keyed.filter(i => i !== dflt);
    return {
      k: 'svq', op: 'alit', args: [], t: expect,
      keys: entries.map(i => bindTo(E, i.key, expect.key, loc)), vals: entries.map(i => bindTo(E, i.value, expect.elem, loc)),
      ad: dflt ? bindTo(E, dflt.value, expect.elem, loc) : null,
    };
  }
  if (k === 'logic' && expect.members && !expect.members.every(m => m.lo === 0)) return structPattern(E, items, keyed, dflt, expect, loc);
  if (k === 'array' && !expect.unconstrained) {
    const n = expect.fields ? expect.fields.length : expect.len;
    if (!keyed.length && items.length !== n) {
      throw new ElabError(`${WHAT} of ${expect.fields ? 'a struct' : 'an array'} of ${n} ${expect.fields ? 'field' : 'element'}${n === 1 ? '' : 's'} lists ${items.length}`, loc);
    }
    for (const i of keyed) {
      if (expect.fields && i.key !== 'default' && !(i.key.op === 'ref' && expect.fields.some(f => f.name === i.key.name))) {
        throw new ElabError(`${WHAT}: the struct has no field '${i.key.name ?? '?'}'`, loc);
      }
    }
    const agg = items.map(i => (i.key === 'default' ? { choices: ['others'], value: i.value } : i.key ? { choices: [i.key], value: i.value } : { value: i.value }));
    // (default last: VHDL's others fills what the keys leave)
    return bindExpr(E, { op: 'aggregate', items: [...agg.filter(a => a.choices?.[0] !== 'others'), ...agg.filter(a => a.choices?.[0] === 'others')] }, expect, loc);
  }
  throw new ElabError(`${WHAT} takes its target's type: a queue's, a dynamic or associative array's, a struct's or a fixed array's`, loc);
}

// a packed struct's pattern: its fields' values, the first the most significant
function structPattern(E, items, keyed, dflt, t, loc) {
  const M = t.members, n = M.length;
  if (!keyed.length && items.length !== n) throw new ElabError(`${WHAT} of a struct of ${n} field${n === 1 ? '' : 's'} lists ${items.length}`, loc);
  const byName = new Map();
  for (const i of keyed) {
    if (i === dflt) continue;
    if (i.key.op !== 'ref' || !M.some(m => m.name === i.key.name)) throw new ElabError(`${WHAT}: the struct has no field '${i.key.name ?? '?'}'`, loc);
    byName.set(i.key.name, i.value);
  }
  const parts = M.map((m, k) => {
    const v = keyed.length ? byName.get(m.name) ?? dflt?.value : items[k].value;
    if (!v) return { k: 'c', val: defaultValue(m.t, 'verilog'), t: m.t };
    const b = bindTo(E, v, m.t, loc);
    return b.t.w === m.t.w ? b : { k: 'conv', a: b, ext: !!b.t.s, t: m.t };
  });
  return { k: 'cat', parts, t, vl: true };
}
