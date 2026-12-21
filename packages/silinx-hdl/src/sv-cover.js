// Silinx - SystemVerilog's covergroups in test benches (#8829, #8664 phase 5; IEEE 1800-2017 19), loaded with the
// classes. A covergroup is a class (verilog/parser-refuse.js coverMethods): its instances objects made by new, its sample() a method
// whose body, `cgsample`, counts its coverpoints' bins; its sampling event a process of the module, `cgtick`, that
// samples each of its instances. Its bins are made when it is declared (declareCover: the values constants, the
// coverpoints' widths from their expressions); each object keeps its counts (o.cg) and the run lists its covergroups'
// instances (sim.cgs), which the Coverage report reads (core/coverage.js's coverGroups).
//
// A coverpoint's coverage is its bins hit at least option.at_least times of its bins (its default bin, its ignore_bins
// and illegal_bins not counted); a covergroup's, its coverpoints' weighted by option.weight (IEEE 1800-2017 19.11):
// get_inst_coverage() the instance's, get_coverage() the type's (its instances' mean, or with
// type_option.merge_instances their counts merged), $get_coverage() every covergroup type's weighted by its
// type_option.weight, each 0 to 100 (a real). Transition bins (part 3) match the coverpoint's last sampled values, each
// instance keeping as many as its longest transition; a wildcard bins' x, z and ? bits match any bit. A value with x or z bits is not sampled; an illegal bin's value is an
// error of the run, which goes on.
import { ElabError, Scope, constOf, diag, elabType } from './elaborate.js';
import { bindExpr, bindTo } from './elab-expr.js';
import { SimError, evalE, exec, formatTime, runSync } from './interp.js';
import * as V from './values.js';

const REAL = { kind: 'real', w: 64, s: true };
const OPTIONS = { __proto__: null, at_least: 1, auto_bin_max: 64, weight: 1, goal: 100, per_instance: 0, detect_overlap: 0, cross_num_print_missing: 0, get_inst_coverage: 0 };
const TYPE_OPTIONS = { __proto__: null, weight: 1, goal: 100, merge_instances: 0, strobe: 0 };
// (a covergroup's options its coverpoints and crosses take as their own defaults, IEEE 1800-2017 19.7: weight, goal,
// name and comment are each one's own)
const INHERITED = ['at_least', 'auto_bin_max', 'detect_overlap', 'cross_num_print_missing'];
const MAX_VALUES = 1 << 16;   // (the values an array of bins lists, at most)

// a constant's BigInt; `$` (in a range: the coverpoint's last value) as `dollar`
function constBig(E, e, loc, dollar = null) {
  if (dollar != null && ((e.op === 'ref' || e.op === 'sysref' || e.op === 'call') && e.name === '$')) return dollar;
  return BigInt(V.toBig(constOf(E, bindExpr(E, e, null, loc), loc)));
}

// options [{ name, value, type }] as { at_least, …, name, type: { weight, goal, merge_instances, strobe } }, the
// inherited ones `base`'s; group: a covergroup's (every type_option), else a coverpoint's or a cross's (type_option's
// weight, goal and comment)
function optionsOf(E, opts, base, loc, group = false) {
  const out = { ...OPTIONS, ...Object.fromEntries(INHERITED.map(k => [k, base[k] ?? OPTIONS[k]])), type: { ...TYPE_OPTIONS } };
  for (const o of opts) {
    const at = o.loc ?? loc, what = `${o.type ? 'type_option' : 'option'}.${o.name}`;
    if (o.name === 'comment' || (o.name === 'name' && !o.type)) {
      if (o.value.op !== 'str') throw new ElabError(`${what} is a string`, at);
      if (o.name === 'name') out.name = o.value.value;
      continue;
    }
    if (!(o.name in (o.type ? TYPE_OPTIONS : OPTIONS)) || (o.type && !group && o.name !== 'weight' && o.name !== 'goal')) {
      throw new ElabError(`${what} is not supported (option.at_least, auto_bin_max, weight, goal, name, comment, per_instance, detect_overlap, cross_num_print_missing, get_inst_coverage; type_option.weight, goal, comment, merge_instances, strobe)`, at);
    }
    const v = Number(constBig(E, o.value, at));
    if (v < 0 || (o.name === 'auto_bin_max' && v < 1)) throw new ElabError(`${what} cannot be ${v}`, at);
    if (o.type && o.name === 'strobe' && v) throw new ElabError('type_option.strobe = 1 (sampling at the end of the time step) is not supported', at);
    (o.type ? out.type : out)[o.name] = v;
  }
  return out;
}

// a set's ranges [[lo, hi]] (each in order)
const rangesOf = (E, values, lo, hi, loc) => values.map(v => {
  const r = v.range ? [constBig(E, v.range[0], loc, lo), constBig(E, v.range[1], loc, hi)] : [constBig(E, v, loc), constBig(E, v, loc)];
  return r[0] <= r[1] ? r : [r[1], r[0]];
});
const within = (ranges, x) => ranges.some(([a, b]) => x >= a && x <= b);
// a set of values: its ranges, and a wildcard bins' patterns { care, val } (its x, z and ? bits matching any bit)
const inSet = (m, x, width) => within(m.ranges, x) || !!m.wild?.some(w => (BigInt.asUintN(width, x) & w.care) === w.val);
const MAX_TRANS = 4096;   // (a transition bins' sequences, its repetitions unrolled, at most)

// a wildcard bins' values: ranges, and the constants' patterns
function wildOf(E, values, lo, hi, loc) {
  const ranges = [], wild = [];
  for (const v of values) {
    if (v.range) { ranges.push(...rangesOf(E, [v], lo, hi, loc)); continue; }
    const c = constOf(E, bindExpr(E, v, null, loc), loc);
    const care = ~c.x & V.mask(c.w);
    wild.push({ care, val: c.v & care });
  }
  return { ranges, wild };
}

// a transition bins' sequences: each one value set (ranges) per sample, its repetitions ([* n:m]) unrolled
function transOf(E, b, lo, hi) {
  const out = [];
  for (const seq of b.trans) {
    let alts = [[]];
    for (const st of seq) {
      const set = rangesOf(E, st.values, lo, hi, b.loc);
      const [n, m] = st.rep ? st.rep.map(e => Number(constBig(E, e, b.loc))) : [1, 1];
      if (!(n >= 1 && m >= n)) throw new ElabError(`bins ${b.name}: a repetition [* ${n}${m !== n ? `:${m}` : ''}] is of 1 or more`, b.loc);
      alts = alts.flatMap(a => Array.from({ length: m - n + 1 }, (_, r) => [...a, ...Array(n + r).fill(set)]));
      if (alts.length > MAX_TRANS || alts[0].length > 256) throw new ElabError(`bins ${b.name}: more than ${MAX_TRANS} transitions, or one of more than 256 values`, b.loc);
    }
    out.push(...alts);
  }
  return out;
}
// a transition array's bins, b[]: one per transition of single values, named b[1=>2]
function transArray(b, seqs) {
  const out = [];
  for (const seq of seqs) {
    let alts = [[]];
    for (const set of seq) {
      const vals = set.flatMap(([a, z]) => { const r = []; for (let x = a; x <= z && r.length <= MAX_TRANS; x++) r.push(x); return r; });
      alts = alts.flatMap(a => vals.map(x => [...a, x]));
      if (alts.length > MAX_TRANS) throw new ElabError(`bins ${b.name}[]: more than ${MAX_TRANS} transitions`, b.loc);
    }
    for (const a of alts) out.push({ name: `${b.name}[${a.join('=>')}]`, ranges: [], trans: [a.map(x => [[x, x]])], iffAst: b.iff });
  }
  return out;
}
const count = ranges => ranges.reduce((n, [a, b]) => n + (b - a + 1n), 0n);

// a coverpoint's bins: [{ name, ranges, default?, iff }] and its ignore and illegal values
function pointBins(E, p, width, signed, opt, loc) {
  const lo = signed ? -(1n << BigInt(width - 1)) : 0n, hi = signed ? (1n << BigInt(width - 1)) - 1n : (1n << BigInt(width)) - 1n;
  const bins = [], ignore = [], illegal = [], ignoreWild = [], ignoreTrans = [];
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
    if (b.trans) {
      // (transition bins, IEEE 1800-2017 19.5.2: a sequence of the coverpoint's sampled values)
      if (b.wildcard) throw new ElabError(`wildcard bins ${b.name}: of values, not transitions`, b.loc);
      const seqs = transOf(E, b, lo, hi);
      if (b.kind === 'ignore') { ignoreTrans.push(...seqs); continue; }
      if (b.kind === 'illegal') { illegal.push({ name: b.name, ranges: [], trans: seqs }); continue; }
      if (b.array == null) add({ name: b.name, ranges: [], trans: seqs, iffAst: b.iff });
      else if (b.array === true) transArray(b, seqs).forEach(add);
      else throw new ElabError(`bins ${b.name}[N] of transitions: write ${b.name}[] (one bin per transition) or one bin`, b.loc);
      continue;
    }
    if (b.wildcard) {
      const m = wildOf(E, b.values, lo, hi, b.loc);
      if (b.kind === 'ignore') { ignore.push(...m.ranges); ignoreWild.push(...m.wild); continue; }
      if (b.kind === 'illegal') { illegal.push({ name: b.name, ...m }); continue; }
      if (b.array != null) throw new ElabError(`wildcard bins ${b.name}: one bin, not an array`, b.loc);
      add({ name: b.name, ...m, iffAst: b.iff });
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
  const out = (x) => inSet({ ranges: ignore, wild: ignoreWild }, x, width) || illegal.some(b => b.ranges && !b.trans && inSet(b, x, width));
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
  const hist = Math.max(0, ...bins.concat(illegal).flatMap(b => b.trans ?? []).concat(ignoreTrans).map(q => q.length));
  return { bins, ignore: { ranges: ignore, wild: ignoreWild }, illegal, ignoreTrans, hist };
}
// a sequence's match with the last samples (hist: the coverpoint's sampled values, the last one last)
const ends = (seq, hist) => seq.length <= hist.length && seq.every((set, k) => within(set, hist[hist.length - seq.length + k]));

// a coverpoint of a covergroup: its bins over the type of its expression (a cross's variable: an implicit one)
function coverpointOf(CE, TE, cls, opt, p, name, shape = false) {
  const t = bindExpr(TE, p.e, null, p.loc).t;
  if (!(t.w > 0) || ['real', 'str', 'class', 'null', 'queue', 'assoc', 'array'].includes(t.kind) || t.fields) throw new ElabError('a coverpoint covers an integral value (bit, logic, int…)', p.loc);
  if (t.w > 64) throw new ElabError(`a coverpoint of ${t.w} bits: at most 64`, p.loc);
  if (shape) return { name, width: t.w, signed: !!t.s, ...optionsOf(CE, [], opt, p.loc), bins: [], ast: p };   // (its bins: each instance's)
  const popt = optionsOf(CE, p.options, opt, p.loc);
  const bins = pointBins(CE, { ...p, name }, t.w, !!t.s, popt, p.loc);
  if (popt.detect_overlap) {
    // (option.detect_overlap: a warning for each two of its value bins with a value in common, IEEE 1800-2017 19.7)
    const vb = bins.bins.filter(b => !b.default && !b.trans && b.ranges.length);
    vb.forEach((a, k) => vb.slice(k + 1).forEach(b => {
      if (a.ranges.some(([p0, p1]) => b.ranges.some(([q0, q1]) => p0 <= q1 && q0 <= p1))) diag(CE, `coverpoint '${name}': bins ${a.name} and ${b.name} overlap (option.detect_overlap)`, p.loc, 'warning');
    }));
  }
  return { name, width: t.w, signed: !!t.s, ...popt, ...bins, ast: p };
}

// a cross's bins (IEEE 1800-2017 19.6): one per tuple of its coverpoints' bins (their default ones left out), but the
// tuples a user-defined bins selects (one bin of them all), and the ignored and illegal ones (neither counted).
// { name, cross: [point indices], bins: [{ name }], index: Map(tuple's key → [bin]), ignore, illegal: Map(key → name) }
function crossOf(CE, cls, opt, x, comps, points) {
  const ps = comps.map(i => points[i]);
  const lists = ps.map(p => p.bins.map((b, k) => k).filter(k => !p.bins[k].default));
  const total = lists.reduce((n, l) => n * l.length, 1);
  if (total > MAX_VALUES) throw new ElabError(`cross ${x.name}: ${total} bins, more than ${MAX_VALUES}`, x.loc);
  let tuples = [[]];
  for (const l of lists) tuples = tuples.flatMap(t => l.map(k => [...t, k]));
  const sel = (e) => {
    if (e.op === '!') { const f = sel(e.a); return t => !f(t); }
    if (e.op === '&&' || e.op === '||') { const f = sel(e.a), g = sel(e.b); return e.op === '&&' ? t => f(t) && g(t) : t => f(t) || g(t); }
    const j = ps.findIndex(p => p.name === e.point);
    if (j < 0) throw new ElabError(`binsof(${e.point}): '${e.point}' is not a coverpoint of cross '${x.name}'`, e.loc ?? x.loc);
    const p = ps[j];
    let ok = () => true;
    if (e.bin) {
      const ks = new Set(p.bins.map((b, k) => k).filter(k => p.bins[k].name === e.bin || p.bins[k].name.startsWith(`${e.bin}[`)));
      if (!ks.size) throw new ElabError(`binsof(${e.point}.${e.bin}): coverpoint '${e.point}' has no bins '${e.bin}'`, e.loc ?? x.loc);
      ok = t => ks.has(t[j]);
    }
    if (!e.values) return ok;
    const lo = p.signed ? -(1n << BigInt(p.width - 1)) : 0n, hi = p.signed ? (1n << BigInt(p.width - 1)) - 1n : (1n << BigInt(p.width)) - 1n;
    const set = rangesOf(CE, e.values, lo, hi, e.loc ?? x.loc);
    return t => ok(t) && p.bins[t[j]].ranges.some(([a, b]) => set.some(([c, d]) => a <= d && c <= b));
  };
  const key = t => t.join(',');
  const ignore = new Set(), illegal = new Map(), user = [], names = new Set();
  for (const b of x.bins) {
    if (names.has(b.name)) throw new ElabError(`bins '${b.name}' is declared twice in cross '${x.name}'`, b.loc ?? x.loc);
    names.add(b.name);
    const f = sel(b.sel), keys = tuples.filter(f).map(key);
    if (b.kind === 'ignore') keys.forEach(k => ignore.add(k));
    else if (b.kind === 'illegal') keys.forEach(k => { if (!illegal.has(k)) illegal.set(k, b.name); });
    else user.push({ name: b.name, keys, iffAst: b.iff });
  }
  const out = k => ignore.has(k) || illegal.has(k);
  const bins = [], index = new Map(), taken = new Set();
  const put = (k, n) => { if (!index.has(k)) index.set(k, []); index.get(k).push(n); };
  for (const b of user) {
    const keys = b.keys.filter(k => !out(k));
    keys.forEach(k => taken.add(k));
    if (!keys.length) continue;   // (a bins that selects nothing left: no bin, as an empty coverpoint bin)
    keys.forEach(k => put(k, bins.length));
    bins.push({ name: b.name, iffAst: b.iffAst });
  }
  for (const t of tuples) {
    const k = key(t);
    if (out(k) || taken.has(k)) continue;
    put(k, bins.length);
    bins.push({ name: `<${t.map((n, j) => ps[j].bins[n].name).join(',')}>`, auto: true });
  }
  const xopt = optionsOf(CE, x.options, opt, x.loc);
  return { name: x.name, cross: comps, ...xopt, bins, index, ignore, illegal, ast: x };
}

/** A covergroup's bins, made when its class is declared: cls.cover = { scope, points: [{ name, bins, ignore, illegal,
 *  at_least, weight, … }, a cross's { name, cross, bins, index, … }], at_least, weight, … }, in their declaration's
 *  order (a cross's implicit coverpoints before it). CE: its class's env; d: its declaration (parser-refuse.js
 *  coverMethods'). */
export function declareCover(CE, cls, d) {
  const cover = d.cover, sample = d.methods.find(m => m.name === 'sample');
  // (the coverpoints' expressions bound for their types: sample()'s arguments and the covergroup's as constants of
  // theirs)
  const consts = (args, vals) => {
    const sc = new Scope(CE.sc);
    args.forEach((a, k) => { const t = elabType(CE, a.type, true); sc.def(a.name, { kind: 'const', val: vals ? vals[k] : V.allX(t.w || 1, t.s), t }); });
    return sc;
  };
  const TE = { ...CE, sc: consts([...(sample?.params ?? []), ...(cover.args ?? [])]) };
  if (cover.outer) {
    // (a class's covergroup: its coverpoints read its class's object, this, its members)
    TE.sc.def('this', { kind: 'alias', rv: { k: 'svc', op: 'cur', t: { kind: 'class', cls: cover.outer, w: 0 } } });
    TE.cls = cover.outer;
  }
  for (const a of cover.args ?? []) if (a.dir !== 'in') throw new ElabError(`a covergroup's argument '${a.name}' is an input`, cover.loc);
  const make = (BE, shape) => makeCover(BE, TE, cls, cover, shape);
  if (!cover.args) { cls.cover = make(CE, false); return; }
  // (with arguments, part 3b: its bins made for each list of values new(…) is given, when it makes an object; its
  // coverpoints' and crosses' names and types checked here)
  const made = new Map();
  cls.cover = { ...make(CE, true), args: cover.args, build: (vals) => {
    const key = vals.map(v => `${v.v}/${v.x}`).join(',');
    if (!made.has(key)) made.set(key, make({ ...CE, sc: consts(cover.args, vals) }, false));
    return made.get(key);
  } };
}

// a covergroup's coverpoints and crosses (shape: their names and types alone, no bins), its options BE's constants
function makeCover(BE, TE, cls, cover, shape) {
  const opt = shape ? optionsOf(BE, [], OPTIONS, cover.loc, true) : optionsOf(BE, cover.options, OPTIONS, cover.loc, true);
  const points = [], byName = new Map();
  const add = (p) => {
    if (byName.has(p.name)) throw new ElabError(`${p.cross ? 'cross' : 'coverpoint'} '${p.name}' is declared twice in covergroup '${cls.name}'`, p.ast.loc);
    byName.set(p.name, points.length);
    points.push(p);
  };
  // (its coverpoints first, so that a cross names one declared after it)
  const made = cover.points.map((p, i) => (p.cross ? null : coverpointOf(BE, TE, cls, opt, p, p.name ?? (p.e.op === 'ref' && !p.e.name.includes('.') ? p.e.name : `coverpoint_${i}`), shape)));
  const names = new Set([...made.filter(Boolean).map(p => p.name), ...cover.points.filter(p => p.cross && p.name).map(p => p.name)]);
  cover.points.forEach((x, i) => {
    if (!x.cross) return add(made[i]);
    if (x.cross.length < 2) throw new ElabError('a cross crosses two coverpoints or more', x.loc);
    // (a coverpoint of the covergroup, declared before or after the cross (or a cross: refused below), else a variable:
    // its implicit coverpoint, IEEE 1800-2017 19.6)
    for (const { name, loc } of x.cross) {
      if (!names.has(name) && !byName.has(name)) add(coverpointOf(BE, TE, cls, opt, { name, e: { op: 'ref', name }, iff: null, bins: [], options: [], loc }, name, shape));
    }
    points.push({ pending: { ...x, name: x.name ?? `cross_${i}` } });
  });
  // (the crosses' bins, every coverpoint known)
  points.forEach((p, i) => {
    if (!p.pending) return;
    const comps = p.pending.cross.map(c => {
      const k = byName.get(c.name) ?? points.findIndex(q => q.pending?.name === c.name);
      if (points[k].pending || points[k].cross) throw new ElabError(`cross '${p.pending.name}': '${c.name}' is a cross, not a coverpoint`, c.loc);
      return k;
    });
    const x = shape ? { name: p.pending.name, cross: comps, ...optionsOf(BE, [], opt, p.pending.loc), bins: [], ast: p.pending } : crossOf(BE, cls, opt, p.pending, comps, points);
    if (byName.has(x.name)) throw new ElabError(`cross '${x.name}' is declared twice in covergroup '${cls.name}'`, x.ast.loc);
    byName.set(x.name, i);
    points[i] = x;
  });
  return { scope: BE.inst?.path ?? '', points, ...opt, ...(cover.outer ? { outer: cover.outer } : {}) };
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
  const self = bindExpr(E, { op: 'ref', name: 'this' }, null, loc), cls = self.t.cls, outer = cls.cover.outer;
  if (outer) {
    // (a class's covergroup, part 3b: its coverpoints bound in its class, this its object (outer$), its sample()'s and
    // its own arguments by their names)
    const sc = new Scope(outer.CE.sc), own = (n) => ({ kind: 'alias', rv: bindExpr(E, { op: 'ref', name: n }, null, loc) });
    sc.def('this', own('this.outer$'));
    for (const n of [...(cls.methods.get('sample')?.decl.params ?? []).map(p => p.name).filter(n => n !== 'this'), ...(cls.cover.args ?? []).map(a => a.name)]) sc.def(n, own(n));
    E = { ...E, sc, cls: outer };
  }
  const nodes = cls.cover.points.map(p => ({
    e: p.cross ? null : bindTo(E, p.ast.e, null, p.ast.loc),
    iff: p.ast.iff ? bindTo(E, p.ast.iff, null, p.ast.loc) : null,
    // (its bins' iff by their declaration: a covergroup with arguments makes its bins for each object)
    iffs: new Map(p.ast.bins.filter(b => b.iff).map(b => [b.iff, bindTo(E, b.iff, null, b.loc ?? loc)])),
  }));
  return { k: 'svtask', m: 'cgsample', obj: self, nodes, loc };
}

/** A new covergroup object: its counts, and the run's list of its covergroups' instances. */
export function coverNew(o, ctx) {
  let cover = o.cls.cover;
  if (cover.args) {
    // (its bins for its arguments' values, its constructor's: part 3b)
    const vals = cover.args.map(a => o.f[o.cls.props.findLastIndex(p => p.name === a.name)]);
    try { cover = cover.build(vals); } catch (e) { if (e instanceof ElabError) throw new SimError(`new of covergroup '${o.cls.name}'(${vals.map(v => (v.x ? 'x' : V.toBig(v))).join(', ')}): ${e.message}`); throw e; }
  }
  o.cover = cover;
  o.cg = { on: true, counts: cover.points.map(p => p.bins.map(() => 0)), hist: cover.points.map(() => []) };
  const sim = ctx.sim;
  // (the list carries the merge of its objects' counts, for the Coverage report: core/coverage.js)
  if (sim) (sim.cgs ??= Object.assign([], { merge: mergeCounts })).push({ type: o.cls.name, scope: cover.scope, cover, o });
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
  const pts = o.cover.points, hits = pts.map(() => []), at = () => formatTime(ctx.sim?.now ?? 0);
  const ok = (iff) => !iff || truth(evalE(iff, ctx));
  pts.forEach((p, i) => {
    if (p.cross) return;
    const n = s.nodes[i];
    if (!ok(n.iff)) return;
    const v = evalE(n.e, ctx);
    if (v.x) return;
    const x = p.signed ? BigInt.asIntN(p.width, BigInt(V.toBig(v))) : BigInt.asUintN(p.width, BigInt(V.toBig(v)));
    // (its history: the values sampled, as many as its longest transition)
    const hist = o.cg.hist[i];
    if (p.hist) { hist.push(x); if (hist.length > p.hist) hist.shift(); }
    const valued = (c) => !c.default && !c.trans && inSet(c, x, p.width);
    const bad = p.illegal.find(b => (b.default ? !p.bins.some(valued) : b.trans ? b.trans.some(q => ends(q, hist)) : inSet(b, x, p.width)));
    if (bad) {
      ctx.sim?.emit({ kind: 'error', text: `illegal bin ${bad.name} of coverpoint ${p.name} in covergroup ${o.cls.name} hit at ${at()}: ${bad.trans ? `values ${hist.slice(-bad.trans.find(q => ends(q, hist)).length).join(' => ')}` : `value ${x}`}` });
      return;
    }
    const ignored = inSet(p.ignore, x, p.width), skipTrans = p.ignoreTrans.some(q => ends(q, hist));
    if (ignored && !p.hist) return;
    let hit = false;
    p.bins.forEach((b, k) => {
      if (b.default || (b.trans ? skipTrans || !b.trans.some(q => ends(q, hist)) : ignored || !inSet(b, x, p.width))) return;
      if (!b.trans) hit = true;   // (a transition's bin: not a value's, for the default bin)
      if (ok(n.iffs.get(b.iffAst))) { o.cg.counts[i][k]++; hits[i].push(k); }
    });
    if (ignored) return;
    const d = hit ? -1 : p.bins.findIndex(b => b.default);
    if (d >= 0 && ok(n.iffs.get(p.bins[d].iffAst))) o.cg.counts[i][d]++;
  });
  // (a cross: each tuple of its coverpoints' bins hit in this sample, IEEE 1800-2017 19.6)
  pts.forEach((p, i) => {
    if (!p.cross || !ok(s.nodes[i].iff) || p.cross.some(c => !hits[c].length)) return;
    let tuples = [[]];
    for (const c of p.cross) tuples = tuples.flatMap(t => hits[c].map(k => [...t, k]));
    for (const t of tuples) {
      const key = t.join(',');
      if (p.illegal.has(key)) {
        const names = t.map((k, j) => pts[p.cross[j]].bins[k].name).join(',');
        ctx.sim?.emit({ kind: 'error', text: `illegal bin ${p.illegal.get(key)} of cross ${p.name} in covergroup ${o.cls.name} hit at ${at()}: bins <${names}>` });
        continue;
      }
      for (const k of p.index.get(key) ?? []) if (ok(s.nodes[i].iffs.get(p.bins[k].iffAst))) o.cg.counts[i][k]++;
    }
  });
}

/** A coverpoint's coverage, 0 to 100, of its counts: its bins (not its default one) hit at least at_least times. */
function pointCoverage(p, counts) {
  const idx = p.bins.map((b, k) => k).filter(k => !p.bins[k].default);
  if (!idx.length) return 100;
  return (100 * idx.filter(k => counts[k] >= Math.max(1, p.at_least)).length) / idx.length;
}
/** A covergroup's coverage of counts (per coverpoint and cross): theirs weighted by option.weight (an instance's), or
 *  by type_option.weight (typed: its type's, its instances merged). */
function groupCoverage(cover, counts, typed = false) {
  let sum = 0, w = 0;
  cover.points.forEach((p, i) => { const pw = typed ? p.type.weight : p.weight; sum += pw * pointCoverage(p, counts[i]); w += pw; });
  return w ? sum / w : 100;
}
/** A covergroup type's coverage (IEEE 1800-2017 19.11.3): its instances' coverage, their mean weighted by option.weight;
 *  with type_option.merge_instances, of their counts merged; 0 with no instance. */
// a type's type_option values (with arguments: its objects', their bins made with them)
const typeOptions = (cgs, cls) => (cgs.find(e => e.o.cls === cls)?.o.cover ?? cls.cover).type;
function typeCoverage(cgs, cls) {
  const insts = cgs.filter(e => e.o.cls === cls);
  if (!insts.length) return 0;
  if (typeOptions(cgs, cls).merge_instances) { const m = mergeCounts(insts.map(e => e.o)); return groupCoverage(m.cover, m.counts, true); }
  return insts.reduce((a, e) => a + groupCoverage(e.o.cover, e.o.cg.counts), 0) / insts.length;
}
/** Objects' counts merged: { cover: { points }, counts }, a coverpoint's or cross's bins by their names (an object's bins
 *  its arguments', part 3b), in the order they come. */
function mergeCounts(objs) {
  const points = [], counts = [], at = new Map();
  for (const o of objs) {
    o.cover.points.forEach((p, i) => {
      if (!at.has(p.name)) { at.set(p.name, points.length); points.push({ ...p, bins: [], names: new Map() }); counts.push([]); }
      const k = at.get(p.name), q = points[k];
      p.bins.forEach((b, j) => {
        if (!q.names.has(b.name)) { q.names.set(b.name, q.bins.length); q.bins.push(b); counts[k].push(0); }
        counts[k][q.names.get(b.name)] += o.cg.counts[i][j];
      });
    });
  }
  // (a cross's coverpoints by their places in the merged list)
  for (const q of points) if (q.cross) q.cross = q.cross.map(c => at.get(objs[0].cover.points[c].name));
  return { cover: { ...objs[0].cover, points }, counts };
}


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
    // (every type's, weighted by its type_option.weight)
    const types = [...new Set(cgs.map(e => e.o.cls))], w = types.reduce((a, c) => a + typeOptions(cgs, c).weight, 0);
    return V.real(w ? types.reduce((a, c) => a + typeOptions(cgs, c).weight * typeCoverage(cgs, c), 0) / w : 0);
  }
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${n.m}() called`);
  return V.real(n.m === 'get_inst_coverage' ? groupCoverage(o.cover, o.cg.counts) : typeCoverage(cgs, o.cls));
}
