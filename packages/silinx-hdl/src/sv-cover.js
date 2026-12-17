// Silinx - SystemVerilog's covergroups in test benches (#8829, #8664 phase 5; IEEE 1800-2017 19), loaded with the
// classes. A covergroup is a class (verilog/parser-refuse.js coverMethods): its instances objects made by new, its sample() a method
// whose body, `cgsample`, counts its coverpoints' bins; its sampling event a process of the module, `cgtick`, that
// samples each of its instances. Its bins are made when it is declared (declareCover: the values constants, the
// coverpoints' widths from their expressions); each object keeps its counts (o.cg) and the run lists its covergroups'
// instances (sim.cgs), which the Coverage report reads (core/coverage.js's coverGroups).
//
// A coverpoint's coverage is its bins hit at least option.at_least times of its bins (its default bin, its ignore_bins
// and illegal_bins not counted); a covergroup's, its coverpoints' weighted by option.weight (IEEE 1800-2017 19.11):
// get_inst_coverage() the instance's, get_coverage() the type's (its instances' counts merged), $get_coverage() every
// covergroup type's, each 0 to 100 (a real). A value with x or z bits is not sampled; an illegal bin's value is an
// error of the run, which goes on.
import { ElabError, Scope, constOf, elabType } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, evalE, exec, formatTime, runSync } from './interp.js';
import * as V from './values.js';

const REAL = { kind: 'real', w: 64, s: true };
const OPTIONS = { at_least: 1, auto_bin_max: 64, weight: 1, goal: 100, per_instance: 0 };
const MAX_VALUES = 1 << 16;   // (the values an array of bins lists, at most)

// a constant's BigInt; `$` (in a range: the coverpoint's last value) as `dollar`
function constBig(E, e, loc, dollar = null) {
  if (dollar != null && ((e.op === 'ref' || e.op === 'sysref' || e.op === 'call') && e.name === '$')) return dollar;
  return BigInt(V.toBig(constOf(E, bindExpr(E, e, null, loc), loc)));
}

// options [{ name, value }] as { at_least, … } over `base`
function optionsOf(E, opts, base, loc) {
  const out = { ...base };
  for (const o of opts) {
    if (o.name === 'comment') continue;
    if (!(o.name in OPTIONS) || o.type) throw new ElabError(`${o.type ? 'type_option' : 'option'}.${o.name} is not supported (option.at_least, auto_bin_max, weight, goal, per_instance, comment)`, o.loc ?? loc);
    out[o.name] = Number(constBig(E, o.value, o.loc ?? loc));
    if (out[o.name] < 0 || (o.name === 'auto_bin_max' && out[o.name] < 1)) throw new ElabError(`option.${o.name} cannot be ${out[o.name]}`, o.loc ?? loc);
  }
  return out;
}

// a set's ranges [[lo, hi]] (each in order)
const rangesOf = (E, values, lo, hi, loc) => values.map(v => {
  const r = v.range ? [constBig(E, v.range[0], loc, lo), constBig(E, v.range[1], loc, hi)] : [constBig(E, v, loc), constBig(E, v, loc)];
  return r[0] <= r[1] ? r : [r[1], r[0]];
});
const within = (ranges, x) => ranges.some(([a, b]) => x >= a && x <= b);
const count = ranges => ranges.reduce((n, [a, b]) => n + (b - a + 1n), 0n);

// a coverpoint's bins: [{ name, ranges, default?, iff }] and its ignore and illegal values
function pointBins(E, p, width, signed, opt, loc) {
  const lo = signed ? -(1n << BigInt(width - 1)) : 0n, hi = signed ? (1n << BigInt(width - 1)) - 1n : (1n << BigInt(width)) - 1n;
  const bins = [], ignore = [], illegal = [];
  const names = new Set();
  const add = (b) => {
    if (names.has(b.name)) throw new ElabError(`bins '${b.name}' is declared twice in coverpoint '${p.name}'`, b.loc ?? loc);
    names.add(b.name);
    bins.push(b);
  };
  for (const b of p.bins) {
    if (b.default) {
      if (b.kind !== 'bins') { if (b.kind === 'illegal') illegal.push({ name: b.name, default: true }); continue; }
      if (b.array != null) throw new ElabError(`bins ${b.name} = default: one bin, not an array`, b.loc);
      add({ name: b.name, default: true, ranges: [], iffAst: b.iff });
      continue;
    }
    const ranges = rangesOf(E, b.values, lo, hi, b.loc);
    if (b.kind === 'ignore') { ignore.push(...ranges); continue; }
    if (b.kind === 'illegal') { illegal.push({ name: b.name, ranges }); continue; }
    if (b.array == null) { add({ name: b.name, ranges, iffAst: b.iff }); continue; }
    // (an array of bins: one per value, b[], or the values shared by N bins in their order, b[N], the last taking the rest)
    if (count(ranges) > BigInt(MAX_VALUES)) throw new ElabError(`bins ${b.name}[]: more than ${MAX_VALUES} values`, b.loc);
    const vals = ranges.flatMap(([a, z]) => { const out = []; for (let x = a; x <= z; x++) out.push(x); return out; });
    const n = b.array === true ? vals.length : Number(constBig(E, b.array, b.loc));
    if (!(n > 0)) throw new ElabError(`bins ${b.name}[${n}]: at least one bin`, b.loc);
    const k = Math.min(n, vals.length), size = Math.floor(vals.length / k);
    for (let i = 0; i < k; i++) {
      const part = vals.slice(i * size, i === k - 1 ? vals.length : (i + 1) * size);
      add({ name: b.array === true ? `${b.name}[${part[0]}]` : `${b.name}[${i}]`, ranges: part.map(x => [x, x]), iffAst: b.iff });
    }
  }
  const out = (x) => within(ignore, x) || illegal.some(b => b.ranges && within(b.ranges, x));
  if (!bins.some(b => !b.default)) {
    // (automatic bins: one per value, or auto_bin_max of them sharing the values evenly, IEEE 1800-2017 19.5.3; a
    // value ignored or illegal has no bin of its own)
    const all = hi - lo + 1n, n = all < BigInt(opt.auto_bin_max) ? all : BigInt(opt.auto_bin_max), size = all / n, autos = [];
    for (let i = 0n; i < n; i++) {
      const a = lo + i * size, z = i === n - 1n ? hi : a + size - 1n;
      if (a === z && out(a)) continue;
      autos.push({ name: a === z ? `auto[${a}]` : `auto[${a}:${z}]`, ranges: [[a, z]], auto: true });
    }
    bins.unshift(...autos);
  }
  return { bins, ignore, illegal };
}

/** A covergroup's bins, made when its class is declared: cls.cover = { scope, points: [{ name, bins, ignore, illegal,
 *  at_least, weight, … }], at_least, weight, … }. CE: its class's env; d: its declaration (parser-refuse.js coverMethods'). */
export function declareCover(CE, cls, d) {
  const cover = d.cover, opt = optionsOf(CE, cover.options, OPTIONS, cover.loc);
  // (the coverpoints' expressions bound for their types, sample()'s arguments as constants of theirs)
  const sc = new Scope(CE.sc), sample = d.methods.find(m => m.name === 'sample');
  for (const a of sample?.params ?? []) { const t = elabType(CE, a.type, true); sc.def(a.name, { kind: 'const', val: V.allX(t.w || 1, t.s), t }); }
  const TE = { ...CE, sc };
  const seen = new Set();
  const points = cover.points.map((p, i) => {
    const t = bindExpr(TE, p.e, null, p.loc).t;
    if (!(t.w > 0) || ['real', 'str', 'class', 'null', 'queue', 'assoc', 'array'].includes(t.kind) || t.fields) throw new ElabError('a coverpoint covers an integral value (bit, logic, int…)', p.loc);
    if (t.w > 64) throw new ElabError(`a coverpoint of ${t.w} bits: at most 64`, p.loc);
    const name = p.name ?? (p.e.op === 'ref' && !p.e.name.includes('.') ? p.e.name : `coverpoint_${i}`);
    if (seen.has(name)) throw new ElabError(`coverpoint '${name}' is declared twice in covergroup '${cls.name}'`, p.loc);
    seen.add(name);
    const popt = optionsOf(CE, p.options, { ...opt, auto_bin_max: opt.auto_bin_max }, p.loc);
    return { name, width: t.w, signed: !!t.s, ...popt, ...pointBins(CE, { ...p, name }, t.w, !!t.s, popt, p.loc), ast: p };
  });
  cls.cover = { scope: CE.inst?.path ?? '', points, ...opt };
}

/** A covergroup's statements: its sample()'s body, `cgsample` (the bins of `this` counted), and its sampling event's,
 *  `cgtick` (each of its instances sampled). classOf: a handle type's class of a type entry; callNode sv-class.js's. */
export function bindCover(E, s, loc, callNode) {
  if (s.kind === 'cgtick') {
    const ent = E.sc.lookup(s.name), t = ent.t;
    const cur = { k: 'svc', op: 'cgcur', t };
    const n = { k: 'svtask', m: 'cgtick', call: callNode(E, cur, 'sample', [], loc, true), loc };
    // (not enumerable: the walkers of a process's reads do not go into the class)
    return Object.defineProperty(n, 'cls', { value: t.cls, enumerable: false });
  }
  const self = bindExpr(E, { op: 'ref', name: 'this' }, null, loc), cls = self.t.cls;
  const nodes = cls.cover.points.map(p => ({
    e: bindExpr(E, p.ast.e, null, p.ast.loc),
    iff: p.ast.iff ? bindExpr(E, p.ast.iff, null, p.ast.loc) : null,
    bins: p.bins.map(b => (b.iffAst ? bindExpr(E, b.iffAst, null, loc) : null)),
  }));
  return { k: 'svtask', m: 'cgsample', obj: self, nodes, loc };
}

/** A new covergroup object: its counts, and the run's list of its covergroups' instances. */
export function coverNew(o, ctx) {
  o.cg = { on: true, counts: o.cls.cover.points.map(p => p.bins.map(() => 0)) };
  const sim = ctx.sim;
  if (sim) (sim.cgs ??= []).push({ type: o.cls.name, scope: o.cls.cover.scope, cover: o.cls.cover, o });
}

const truth = (v) => !v.x && v.v !== 0n;

/** cgsample / cgtick / start / stop run. */
export function execCover(s, ctx) {
  if (s.m === 'cgtick') {
    for (const e of ctx.sim?.cgs ?? []) if (e.o.cls === s.cls) runSync(exec(s.call, { ...ctx, cgObj: e.o }));
    return;
  }
  const o = evalE(s.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${s.m === 'cgsample' ? 'sample' : s.m}() called`);
  if (s.m === 'start' || s.m === 'stop') { o.cg.on = s.m === 'start'; return; }
  if (!o.cg.on) return;
  o.cls.cover.points.forEach((p, i) => {
    const n = s.nodes[i];
    if (n.iff && !truth(evalE(n.iff, ctx))) return;
    const v = evalE(n.e, ctx);
    if (v.x) return;
    const x = p.signed ? BigInt.asIntN(p.width, BigInt(V.toBig(v))) : BigInt.asUintN(p.width, BigInt(V.toBig(v)));
    const bad = p.illegal.find(b => (b.default ? !p.bins.some(c => !c.default && within(c.ranges, x)) : within(b.ranges, x)));
    if (bad) {
      ctx.sim?.emit({ kind: 'error', text: `illegal bin ${bad.name} of coverpoint ${p.name} in covergroup ${o.cls.name} hit at ${formatTime(ctx.sim?.now ?? 0)}: value ${x}` });
      return;
    }
    if (within(p.ignore, x)) return;
    let hit = false;
    p.bins.forEach((b, k) => {
      if (b.default || !within(b.ranges, x)) return;
      hit = true;
      if (!n.bins[k] || truth(evalE(n.bins[k], ctx))) o.cg.counts[i][k]++;
    });
    const d = hit ? -1 : p.bins.findIndex(b => b.default);
    if (d >= 0 && (!n.bins[d] || truth(evalE(n.bins[d], ctx)))) o.cg.counts[i][d]++;
  });
}

/** A coverpoint's coverage, 0 to 100, of its counts: its bins (not its default one) hit at least at_least times. */
function pointCoverage(p, counts) {
  const idx = p.bins.map((b, k) => k).filter(k => !p.bins[k].default);
  if (!idx.length) return 100;
  return (100 * idx.filter(k => counts[k] >= Math.max(1, p.at_least)).length) / idx.length;
}
/** A covergroup's coverage of counts (per coverpoint): its coverpoints' weighted by option.weight. */
function groupCoverage(cover, counts) {
  let sum = 0, w = 0;
  cover.points.forEach((p, i) => { sum += p.weight * pointCoverage(p, counts[i]); w += p.weight; });
  return w ? sum / w : 100;
}
// the counts of a type's instances merged
const merged = (cgs, cls) => {
  const insts = cgs.filter(e => e.o.cls === cls);
  return cls.cover.points.map((p, i) => p.bins.map((_, k) => insts.reduce((n, e) => n + e.o.cg.counts[i][k], 0)));
};

/** h.get_coverage() / h.get_inst_coverage() (values: reals) and h.start() / h.stop() (statements) of a covergroup handle. */
export function coverCall(E, h, m, args, loc, stmt) {
  if (args.length) throw new ElabError(`${m}() takes no argument here`, loc);
  if (m === 'start' || m === 'stop') {
    if (!stmt) throw new ElabError(`${m}() is a statement: it returns nothing`, loc);
    return { k: 'svtask', m, obj: h, loc };
  }
  if (stmt) throw new ElabError(`${m}() returns the coverage, a real: use its value`, loc);
  return { k: 'svc', op: 'cgcov', m, obj: h, t: REAL };
}

/** $get_coverage(): every covergroup type's coverage, their mean (0 to 100). */
export const getCoverageNode = () => ({ k: 'svc', op: 'cgall', t: REAL });

/** The values of covergroups' nodes: the instance being sampled, a coverage. */
export function evalCover(n, ctx) {
  if (n.op === 'cgcur') return ctx.cgObj;
  const cgs = ctx.sim?.cgs ?? [];
  if (n.op === 'cgall') {
    const types = [...new Set(cgs.map(e => e.o.cls))];
    return V.real(types.length ? types.reduce((a, c) => a + groupCoverage(c.cover, merged(cgs, c)), 0) / types.length : 0);
  }
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${n.m}() called`);
  return V.real(groupCoverage(o.cls.cover, n.m === 'get_inst_coverage' ? o.cg.counts : merged(cgs, o.cls)));
}
