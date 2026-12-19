// Silinx - SystemVerilog's virtual interfaces (#8836, #8664 phase 6; IEEE 1800-2017 25.9), loaded with the classes
// (sv-class.js). The interfaces are flattened before they are parsed (verilog/sv-interfaces.js): `virtual bus_if vif`
// reaches the parser as `virtual interface bus_if (logic [7:0] data, …)`, its signals' types, and an instance used as a
// value, `vif = bus`, as `$__interface("bus_if", \bus.data , …)`, its signals. A virtual interface's value is a handle
// to an instance's signals, { inst, sigs: Map name -> signal } (null by default, V.NULL_H): `vif.data` reads the signal,
// written at once (=) or at the end of the time step (<=), and an event control or a wait on it (@(posedge vif.clk))
// waits on the signal the handle has when it runs.
import { ElabError, elabType } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, evalE } from './interp.js';

/** A virtual interface's type: { kind: 'vif', name, modport, sigs: [{ name, dir, t }], w: 0 }. */
export function vifType(E, ts) {
  const sigs = ts.sigs.map(s => ({ name: s.name, dir: s.dir, t: elabType(E, s.dims ? { kind: 'array', elem: s.type, range: s.dims[0] } : s.type) }));
  // (its clocking blocks: [{ name, vars: [{ name, dir, t }] }], their signals the interface's, part 3)
  const cbs = (ts.clockings ?? []).map(c => ({ name: c.name, vars: c.vars.map(v => ({ ...v, t: sigs.find(s => s.name === (v.sig ?? v.name))?.t })) }));
  return { kind: 'vif', name: ts.name, modport: ts.modport, sigs, cbs, w: 0 };
}
const vifName = t => `virtual interface ${t.name}${t.modport ? `.${t.modport}` : ''}`;

/** $__interface("bus_if", \bus.data , …): an instance's (or a modport's) signals as a virtual interface's value. */
export function vifValue(E, e, loc) {
  const [name, modport = null] = (e.args[0].value ?? e.args[0].str).split('.');
  const all = e.args.slice(1).map(a => bindExpr(E, a, null, loc));
  // (its signals, then its clocking blocks, part 3)
  const nodes = all.filter(n => n.op !== 'cbref'), cbs = all.filter(n => n.op === 'cbref').map(n => n.cb);
  const inst = nodes[0]?.name?.replace(/\.[^.]*$/, '') ?? '';
  const sigs = nodes.map(n => ({ name: n.name.slice(inst.length + 1), dir: null, t: n.t }));
  const cbNames = cbs.map(c => c.name.slice(inst.length + 1));
  return { k: 'svc', op: 'vifval', nodes, names: sigs.map(s => s.name), cbs, cbNames, inst, t: { kind: 'vif', name, modport, sigs, cbs: cbNames.map(n => ({ name: n })), w: 0, inst } };
}

/** A value of type vt assigned to a virtual interface of type t (or the other way): its error, if any. */
export function checkVif(t, vt, loc) {
  if (t.kind !== 'vif') throw new ElabError(`${vt.inst ? `interface ${vt.name}'s '${vt.inst}'` : `a ${vifName(vt)}`} assigned to a value: assign it to a virtual interface (virtual ${vt.name} v), or use one of its signals (${vt.inst || 'v'}.<signal>)`, loc);
  if (vt.kind === 'null') return;
  if (vt.kind !== 'vif') throw new ElabError(`a ${vifName(t)} takes an instance of interface ${t.name}, another virtual interface of it or null, not a value`, loc);
  if (vt.name !== t.name) throw new ElabError(`a ${vifName(t)} takes an instance of interface ${t.name}, not of interface ${vt.name}`, loc);
  const missing = t.sigs.find(s => !vt.sigs.some(x => x.name === s.name));
  if (missing) throw new ElabError(`a ${vifName(t)} takes an instance with signal '${missing.name}': ${vt.inst ? `'${vt.inst}${vt.modport ? `.${vt.modport}` : ''}'` : `the ${vifName(vt)}`} has none`, loc);
  const cb = (t.cbs ?? []).find(c => !(vt.cbs ?? []).some(x => x.name === c.name));
  if (cb) throw new ElabError(`a ${vifName(t)} takes an instance with clocking block ${cb.name}: ${vt.inst ? `'${vt.inst}${vt.modport ? `.${vt.modport}` : ''}'` : `the ${vifName(vt)}`} has none`, loc);
}

/** vif.name of virtual interface node h: its signal. */
export function vifSignal(h, name, loc) {
  // (a clocking block of it: vif.cb, its block chosen when it runs, part 3)
  const cb = (h.t.cbs ?? []).find(x => x.name === name);
  if (cb) return { k: 'svc', op: 'vifcb', obj: h, name, cbName: `${h.name ?? h.t.name}.${name}`, t: { kind: 'clocking', w: 0, vars: cb.vars } };
  const s = h.t.sigs.find(x => x.name === name);
  if (!s) throw new ElabError(`'${name}' is not a signal of ${h.t.modport ? `modport ${h.t.modport} of ` : ''}interface ${h.t.name}`, loc);
  return { k: 'svc', op: 'vifsig', obj: h, name, t: s.t };
}

/** The triggers of an event control on node n (@(posedge vif.clk)): its signal chosen when it waits; null when n reads
 *  no virtual interface. */
export function vifTriggers(n, edge, pos = null) {
  if (n.k === 'svc' && n.op === 'vifsig') return [{ dyn: n, edge, pos }];
  const found = [];
  const visit = (x) => {
    if (!x || typeof x !== 'object') return;
    if (x.k === 'svc' && x.op === 'vifsig') { found.push({ dyn: x, edge: 'any', pos: null }); return; }
    for (const v of Object.values(x)) if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && v.k) visit(v);
  };
  visit(n);
  return found.length ? found : null;
}

/** Triggers with a virtual interface's signal: each its signal now. */
export const resolveTriggers = (triggers, ctx) => triggers.flatMap(tr => (!tr.dyn ? [tr]
  : tr.dyn.op === 'evref' ? [{ sig: evalE(tr.dyn.a, ctx), edge: 'any', pos: null }]   // (a class's event, #8665)
  : tr.dyn.op === 'vifcb' ? vifClocking(evalE(tr.dyn.obj, ctx), tr.dyn.name, 'waited on').triggers   // (@(vif.cb), part 3)
    : [{ sig: handle(evalE(tr.dyn.obj, ctx), tr.dyn.name, 'waited on').sigs.get(tr.dyn.name), edge: tr.edge, pos: tr.pos }]));
/** The clocking block `name` of virtual interface value o. */
export const vifClocking = (o, name, what) => handle(o, name, what, 'clocking block').cbs.get(name);

function handle(o, name, what, kind = 'signal') {
  if (!o?.sigs) throw new SimError(`null virtual interface: its ${kind} '${name}' ${what}`);
  return o;
}

/** A virtual interface's node's value (evalSvc's). */
export function evalVif(n, ctx) {
  if (n.op === 'vifsig') return handle(evalE(n.obj, ctx), n.name, 'read').sigs.get(n.name).val;
  // (one handle per instance and list of signals; == compares their signals: sameVif)
  const sig0 = n.nodes[0].sig, key = [...n.names, ...n.cbNames].join(',');
  const all = (sig0.vifs ??= new Map());
  // (cls: null, a handle's, V.isObj: passed to a function as it is)
  if (!all.has(key)) all.set(key, { cls: null, inst: n.inst, sigs: new Map(n.nodes.map((x, k) => [n.names[k], x.sig])), cbs: new Map(n.cbs.map((c, k) => [n.cbNames[k], c])) });
  return all.get(key);
}
/** Two virtual interfaces' values: the same instance's (a signal in common), or both null. */
export const sameVif = (a, b) => a === b || (!!a?.sigs && !!b?.sigs && [...a.sigs.values()].some(s => [...b.sigs.values()].includes(s)));

/** The write of vif.name (svcTarget's): the signal the handle has. */
export function vifTarget(L, ctx, out) {
  const s = handle(evalE(L.obj, ctx), L.name, 'written').sigs.get(L.name);
  out.push({ sig: s, elem: null, lo: 0, w: L.t.w, whole: true });
}
