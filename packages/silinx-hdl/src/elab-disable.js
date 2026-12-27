// Verilog's disable of a block, a fork or a task (#11134, IEEE 1800-2017 9.6.2) as it is elaborated: what each name reaches,
// found once the design is whole. Its run: the simulator's disable() and interp.js's guarded().
import { diag } from './elaborate.js';

// The blocks, forks and tasks a disable may name: ctx.blocks, for each instance, those of each path (g.blk.inner, tk, tk.blk).
function blocksAt(E, path) {
  const all = E.ctx.blocks ??= new Map();
  if (!all.has(E.inst)) all.set(E.inst, new Map());
  const of = all.get(E.inst), key = `${E.prefix || ''}${path.join('.')}`;
  if (!of.has(key)) of.set(key, []);
  return of.get(key);
}
/** The block (or fork) `label` in E, BE its inside: the list that takes its node, once bound. own: the blocks around, in one thread */
export function namedBlock(E, BE, label) {
  BE.within = [...(E.within || []), label];
  BE.own = [...(E.own || []), label];
  return blocksAt(E, BE.within);
}
/** A task (or function) being bound in FE: fn, a target too. */
export function namedTask(DE, FE, fn) {
  FE.within = [fn.name]; FE.own = [fn.name];
  blocksAt(DE, FE.within).push(fn);
}
// What the name reaches from E: from the blocks around it outwards, then down the instances from this one, and from those above
function disabled(E, name) {
  const of = (inst, key) => E.ctx.blocks?.get(inst)?.get(key);
  const pre = (E.prefix || '').split('.').slice(0, -1), around = [...pre, ...(E.within || [])];
  for (let k = around.length; k >= 0; k--) { const found = of(E.inst, [...around.slice(0, k), name].join('.')); if (found) return found; }
  const down = (inst, rest) => {
    const found = of(inst, rest);
    if (found) return found;
    for (const c of inst.children) if (rest.startsWith(`${c.name}.`)) { const f = down(c, rest.slice(c.name.length + 1)); if (f) return f; }
    return null;
  };
  for (let inst = E.inst; inst; inst = inst.parent) {
    const own = [inst.module, inst.name].find(n => name.startsWith(`${n}.`));
    const found = down(inst, name) || (own && down(inst, name.slice(own.length + 1)));
    if (found) return found;
  }
  return null;
}
// Whether the hierarchical name goes through an instance with no module (a black box)
function unknownBelow(E, name) {
  const some = inst => inst.children.some(c => (c.blackbox && name.split('.').includes(c.name)) || some(c));
  let top = E.inst;
  while (top.parent) top = top.parent;
  return name.includes('.') && some(top);
}
/** The design's disables whose block another thread may run, resolved once it is all elaborated: design.disables, of each its targets. */
export function resolveDisables(ctx) {
  for (const { E, node, own, mine } of ctx.disables || []) {
    if (mine && !ctx.leaves) continue;   // (its own thread's block, and no fork of the design leaves a thread running: left at once)
    const to = disabled(E, node.label);
    if (to || !own) (ctx.design.disables ??= new Map()).set(node, { to: to || [], own, mine });
    // (an error, as Icarus Verilog's and Verilator's, #11218; below an instance whose module is not known, or not elaborated, nothing can be said)
    if (!to && !own && !ctx.tooDeep && !unknownBelow(E, node.label)) diag(E, `disable: no block or task named '${node.label}' is found`, node.loc);
  }
}
