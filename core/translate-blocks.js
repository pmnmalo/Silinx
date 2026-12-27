// A VHDL architecture's block statements for a flat language (#11325): what a block declares with a name that the unit has elsewhere
// too gets one of its own, b1_s, so that the block's declarations can be the module's (util.js's liftBlocks). Isomorphic.
import { walkItems } from './util.js';

const low = s => String(s).toLowerCase();
// the names of an identifier's use: a reference, an indexed name or a call, a type's mark, a procedure's call
const usesName = n => n.op === 'ref' || n.op === 'apply' || n.kind === 'named' || n.kind === 'call';
const lists = n => Object.entries(n).filter(([k, v]) => k !== 'loc' && k !== 'endLoc' && v && typeof v === 'object');

function countUses(root, into = new Map()) {
  const todo = [root];
  while (todo.length) {
    const n = todo.pop();
    if (!Array.isArray(n) && usesName(n) && n.name) into.set(low(n.name), (into.get(low(n.name)) ?? 0) + 1);
    for (const [, v] of lists(n)) todo.push(v);
  }
  return into;
}
// what a region or a subprogram declares: its declarations, an enumeration's values, its parameters, a loop's or a generate's index
const declared = n => [...(Array.isArray(n.decls) ? n.decls : []).flatMap(d => [d.name, ...(d.type?.kind === 'enum' ? d.type.values : [])]),
  ...(n.kind === 'function' ? n.params.map(p => p.name) : []), ...(['forrange', 'generate_for'].includes(n.kind) ? [n.var ?? n.genvar] : [])].filter(x => typeof x === 'string').map(low);
const labelled = items => items.map(x => (x.kind === 'instance' ? x.name : x.label)).filter(Boolean).map(low);

// the uses of the names of `to` (a name -> its new one) in root, but where an inner region has a name of its own. false: one is where it
// may be a record's field or a port's name (an aggregate's choice, a formal), nothing changed
function rename(root, to) {
  const found = [], todo = [[root, to]];
  while (todo.length) {
    const [n, map] = todo.pop();
    if (Array.isArray(n)) { for (const x of n) if (x && typeof x === 'object') todo.push([x, map]); continue; }
    const own = n === root ? [] : declared(n), inner = own.some(x => map.has(x)) ? new Map([...map].filter(([k]) => !own.includes(k))) : map;
    if (usesName(n) && n.name && map.has(low(n.name))) found.push([n, map.get(low(n.name))]);
    for (const [k, v] of lists(n)) {
      if ((k === 'choices' && n.kind !== 'case' && !n.body) || k === 'formal') { const used = countUses(v); if ([...map.keys()].some(x => used.has(x))) return false; }
      todo.push([v, inner]);
    }
    if (n.kind === 'attrspec') found.push([n, null, (n.targets ?? []).map(x => inner.get(low(x)) ?? x)]);
  }
  for (const [n, name, targets] of found) if (name) n.name = name; else n.targets = targets;
  return true;
}

/** Gives each name that a block of the unit `mod` declares, and that is another's in the unit too, a name that nothing has. mod is changed. */
export function renameShared(mod) {
  const blocks = [];
  walkItems(mod.items, x => { if (x.block) blocks.push(x); });
  if (!blocks.length) return;
  const regions = [{ names: [...declared(mod), ...labelled(mod.items), ...(mod.ports ?? []).map(p => low(p.name)), ...(mod.params ?? []).map(p => low(p.name))] }];
  walkItems(mod.items, x => { if (x.kind === 'generate_if' || x.kind === 'generate_for') regions.push({ of: x, names: [...declared(x), ...labelled(x.then ?? x.items ?? [])] }); });
  const uses = countUses(mod.items), all = new Set([...uses.keys(), ...countUses(mod.decls).keys(), ...regions.flatMap(r => r.names)]);
  for (const d of mod.decls ?? []) if (d.kind === 'function') for (const x of declared(d)) all.add(x);
  walkItems(mod.items, x => { if (x.kind === 'process') for (const n of declared(x)) all.add(n); });
  for (const b of blocks) {
    const region = regions.find(r => r.of === b), inside = countUses([b.decls, b.then]), to = new Map();
    for (const name of new Set(region.names)) {
      if (!regions.some(r => r !== region && r.names.includes(name)) && (uses.get(name) ?? 0) === (inside.get(name) ?? 0)) continue;
      if (!/^[a-z]\w*$/.test(name)) { to.clear(); break; }   // (a character's, an extended identifier)
      let made = `${low(b.label)}_${name}`;
      for (let k = 2; all.has(made); k++) made = `${low(b.label)}_${name}_${k}`;
      all.add(made);
      to.set(name, made);
    }
    if (!to.size || !rename(b, to)) continue;
    const now = x => to.get(low(x)) ?? x;
    for (const d of b.decls) { if (d.name) d.name = now(d.name); if (d.type?.kind === 'enum') d.type.values = d.type.values.map(now); }
    for (const x of b.then) { if (x.kind === 'instance') x.name = now(x.name); if (x.label) x.label = now(x.label); }
  }
}
