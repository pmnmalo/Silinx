// The tri-states of a design, before its synthesis (#10895, #10902). Yosys makes a tri-state buffer only of one multiplexer with a Z on
// one of its two inputs, straight on a pin; any other Z it takes as logic, the enable lost: a choice among several values
// (s ? a : u ? b : 1'bz), a net to two pins, one read by logic, one with several drivers. Here, in the elaborated design, each
// driver of such a net gives its value and, in a signal of its own, whether it is off (`<name>__off`): the net is the OR of the drivers that
// are on, 1 when none is, as XST makes it (Xst:2039, Xst:2041), and each pin has one enable. What reads an inout port of
// the design reads the pin. A design whose tri-states Yosys reads as they are is left as it is, the same object. Isomorphic.
import { bitpos } from './interp.js';
import { fold } from './elaborate.js';
import { callsInPlace } from './synth-in-place.js';
import * as V from './values.js';

export const ones = w => (1n << BigInt(w)) - 1n;
const isC = n => n?.k === 'c' && n.val && typeof n.val === 'object' && 'w' in n.val;
const zOf = val => (val.x ?? 0n) & val.v;
const someZ = v => (Array.isArray(v) ? v.some(someZ) : !!v && typeof v === 'object' && v.v !== undefined && zOf(v) !== 0n);
const num = n => { const c = fold(n); return isC(c) && !(c.val.x ?? 0n) ? V.toNum(c.val) : null; };
export const isModel = i => String(i?.mod?.file || i?.file || '').startsWith('<silinx>/');
export const isVector = t => t?.kind === 'logic' && t.w > 0 && !t.fields;
// (a record's field, an array's word: whole ones, whose bits are not told apart)
const isWhole = t => (t?.kind === 'array' || !!t?.fields) && !isVector(t);
export const PARTS = new Set(['bit', 'slice', 'dslice', 'pslice', 'elem']);
const allOf = t => (isVector(t) ? ones(t.w) : 1n);
export const rootOf = n => { while (PARTS.has(n?.k)) n = n.base; return n; };
const KIDS = { __proto__: null, blk: ['stmts'], if: ['then', 'else'], for: ['body'], forrange: ['body'] };

/** The low position of a part in its base, or null when it is not constant. */
export function placeOf(n) {
  if (n.k === 'elem') return null;
  if (n.k === 'slice') return n.lo;
  const at = (n.k === 'bit' ? [n.index] : n.k === 'pslice' ? [n.start] : [n.left, n.right]).map(num), { t } = n.base;
  if (at.includes(null)) return null;
  const end = n.k === 'bit' ? at[0] : n.k === 'pslice' ? (n.dir === '+' ? at[0] + n.t.w - 1 : at[0] - n.t.w + 1) : at[1];
  return Math.min(bitpos(t, at[0]), bitpos(t, end));
}

/** The bits that a part's bits (m) are in the whole that it is a part of, down to its root. */
export function inRoot(T, m) {
  for (let n = T; PARTS.has(n.k); n = n.base) { const at = placeOf(n); m = !m ? 0n : at == null ? allOf(n.base.t) : (m << BigInt(Math.max(at, 0))) & allOf(n.base.t); }
  return m;
}

/** The bits of a signal that a concatenation's parts are. */
const inParts = (T, sig) => (T.k === 'cat' ? T.parts.reduce((m, x) => m | inParts(x, sig), 0n) : rootOf(T)?.sig === sig ? inRoot(T, allOf(T.t)) : 0n);

/** The statement s with each assignment replaced by f(assignment); the kinds of the statements it does not look into told to `other`. */
export function mapStmt(s, f, other = () => {}) {
  if (!s) return s;
  if (s.k === 'asg') return f(s);
  if (s.k === 'if') {   // (an else if chain in a loop: thousands of branches, #2577)
    const links = [];
    let x = s;
    for (; x?.k === 'if'; x = x.else) links.push({ ...x, then: mapStmt(x.then, f, other) });
    let tail = mapStmt(x, f, other);
    for (const l of links.reverse()) tail = { ...l, else: tail };
    return tail;
  }
  if (s.k === 'blk') return { ...s, stmts: s.stmts.map(x => mapStmt(x, f, other)) };
  if (s.k === 'case') return { ...s, items: s.items.map(it => ({ ...it, body: mapStmt(it.body, f, other) })), def: mapStmt(s.def, f, other) };
  if (KIDS[s.k]) return { ...s, body: mapStmt(s.body, f, other) };
  other(s);
  return s;
}

/** Every signal read in an expression or a statement's conditions, told to f(node); `skip`: a node not looked into. */
function eachRead(root, f, skip = () => false) {
  const stack = [root], seen = new Set();
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object' || seen.has(n) || skip(n)) continue;
    seen.add(n);
    if (Array.isArray(n)) { stack.push(...n); continue; }
    if (n.k === 'sig' || n.k === 'resx') f(n);
    if (n.k === 'asg') { let T = n.target; for (; PARTS.has(T?.k) || T?.k === 'elem'; T = T.base) stack.push(T.index, T.start, T.left, T.right); if (T?.k === 'cat') stack.push(...T.parts.filter(p => p.k !== 'sig')); stack.push(n.value, n.delay); continue; }
    for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object' && !['sig', 't', 'val', 'loc', 'src', 'varT', 'retT', 'triggers', 'inst'].includes(k)) stack.push(k === 'fn' ? v.body : v);
  }
}

// What may be Z in a design: the bits of each signal, as its drivers give it (own) and as what reads it sees it (full)
class Reader {
  constructor(design) {
    this.inputs = new Set(design.top.ports.filter(p => p.dir === 'in').map(p => p.sig));
    this.pads = new Set(design.top.ports.filter(p => p.dir === 'inout').map(p => p.sig));
    this.outs = new Set(design.top.ports.filter(p => p.dir !== 'in' && p.dir !== 'inout').map(p => p.sig));
    this.own = new Map(); this.back = new Map(); this.locs = new Map(); this.zs = new Map();
    this.procs = design.procs.filter(p => p.mode !== 'initial' && p.mode !== 'loop' && (!isModel(p.inst) || p.kind === 'glue') && p.body);
    this.returns = new Set(this.procs.filter(p => p.part?.way === 'in' && !this.inputs.has(p.part.of)).map(p => p.body.target?.sig ?? rootOf(p.body.target)?.sig));
    // (an inout of an input of the design: its copy that goes out is no driver)
    this.procs = this.procs.filter(p => !(p.part?.way === 'out' && this.inputs.has(p.part.of)));
    // (nor is that of a port that nothing drives inside, a module that only reads it)
    const drivers = new Map(), idle = this.idle = new Set();
    for (const p of design.procs) if (p.part?.way !== 'in' && p.mode !== 'initial') for (const s of p.writes ?? []) { if (!drivers.has(s)) drivers.set(s, []); drivers.get(s).push(p); }
    for (let more = true; more;) {
      more = false;
      for (const p of this.procs) if (p.part?.way === 'out' && !idle.has(p) && (drivers.get(rootOf(p.part.port)?.sig) ?? []).every(x => idle.has(x))) { idle.add(p); more = true; }
    }
    this.procs = this.procs.filter(p => !idle.has(p));
    for (let more = true; more;) { more = false; for (const p of this.procs) if (this.pass(p)) more = true; }
  }

  full(sig) { return this.pads.has(sig) ? 0n : this.returns.has(sig) ? this.back.get(sig) ?? 0n : this.own.get(sig) ?? 0n; }

  pass(p) {
    const into = p.part?.way === 'in' ? this.back : this.own;
    let more = false;
    mapStmt(p.body, s => { if (this.put(s.target, this.mask(s.value, p), p, into)) more = true; return s; });
    return more;
  }

  /** The bits m of the target T may be Z: whether that is new. into: the signals' masks (null: a function's own variables only). */
  put(T, m, p, into) {
    if (!m) return false;
    if (T.k === 'cat') { let lo = T.t.w, more = false; for (const x of T.parts) { lo -= x.t.w; if (this.put(x, (m >> BigInt(lo)) & ones(x.t.w), p, into)) more = true; } return more; }
    const root = rootOf(T);
    if (!(isVector(root?.t) || isWhole(root?.t)) || (root.k !== 'loc' && !(root.k === 'sig' && into))) return false;
    m = inRoot(T, m);
    const [map, key] = root.k === 'sig' ? [into, root.sig] : this.placeOfLoc(root, p), was = map.get(key) ?? 0n;
    if ((was | m) === was) return false;
    map.set(key, was | m);
    return true;
  }

  /** Where the mask of a variable is kept: [map, key]; one of a subprogram or a process around the function that reads it too (up: its level). */
  placeOfLoc(n, p) {
    let c = p;
    if (n.up != null) while (c.caller && c.level !== n.up) c = c.caller;
    if (!this.locs.has(c)) this.locs.set(c, new Map());
    const pre = n.up != null && !c.caller ? p.env?.[n.up] : '';
    return [this.locs.get(c), pre ? `${pre}${n.i}` : n.i];
  }

  /** The bits of a value that may be Z, in process p. */
  mask(v, p) {
    const w = v?.t?.w ?? 0, whole = isWhole(v?.t), all = whole ? 1n : w > 0 ? ones(w) : 0n;
    switch (v?.k) {
      case 'c': return isC(v) ? zOf(v.val) : Array.isArray(v.val) && someZ(v.val) ? 1n : 0n;
      case 'sig': return isVector(v.t) || whole ? this.full(v.sig) : 0n;
      case 'resx': return p.part?.way === 'out' ? this.own.get(v.sig) ?? 0n : this.full(v.sig);
      case 'loc': { const [map, key] = this.placeOfLoc(v, p); return map.get(key) ?? 0n; }
      case 'cond': { let m = 0n, x = v; for (; x?.k === 'cond'; x = x.b) m |= this.mask(x.a, p); return (m | this.mask(x, p)) & all; }
      case 'cat': return v.parts.reduce((m, x) => (m << BigInt(x.t.w)) | this.mask(x, p), 0n);
      case 'conv': return v.rtoi || v.a?.t?.kind !== 'logic' ? 0n : this.mask(v.a, p) & all;
      case 'repl': return this.mask(v.a, p) ? all : 0n;
      case 'bit': case 'slice': case 'dslice': case 'pslice': case 'elem': {
        const m = this.mask(v.base, p), at = m ? placeOf(v) : 0;
        return at == null ? all : at < 0 ? m & all : (m >> BigInt(at)) & all;
      }
      case 'call': return this.result(v, p) & all;
      default: return 0n;
    }
  }

  /** The bits of a call's result that may be Z: its arguments', those of its own variables, what it returns. */
  result(v, p) {
    const f = v.fn;
    if (!f?.body) return 0n;
    if (!this.zs.has(f)) { const reads = new Set(); eachRead(f.body, n => reads.add(n.sig)); this.zs.set(f, { z: hasZ(f), up: hasUp(f.body), reads: [...reads] }); }
    const own = this.zs.get(f), args = v.args.map(a => (a ? this.mask(a, p) : 0n));
    if (!own.z && !own.up && !args.some(Boolean) && !own.reads.some(s => this.full(s))) return 0n;
    for (let c = p; c; c = c.caller) if (c.fn === f) return 0n;   // (it calls itself: its other returns say it)
    const q = { fn: f, level: f.level ?? 0, caller: p, env: v.env ?? p.env, part: null }, vars = new Map();
    this.locs.set(q, vars);
    const params = new Set(f.params.map(x => x.i));   // (its variables start at the values they are declared with, at each call)
    startsOf(f).forEach((v, i) => { if (!params.has(i) && someZ(v)) vars.set(i, Array.isArray(v) || isWhole(f.varTypes?.[i]) ? 1n : zOf(v)); });
    f.params.forEach((x, k) => { if (args[k]) vars.set(x.i, args[k]); });
    let m = 0n;
    for (let more = true; more;) {
      more = false;
      mapStmt(f.body, s => { if (this.put(s.target, this.mask(s.value, q), q, null)) more = true; return s; }, s => {
        if (s.k === 'ret' && s.value) m |= this.mask(s.value, q);
        if (givesZ(s, this, q)) m = -1n;   // (a procedure in it: any bit)
      });
    }
    if (f.retSlot != null) m |= vars.get(f.retSlot) ?? 0n;
    this.locs.delete(q);
    return m;
  }
}

/** What may be Z in a design: a function of a signal, its bits that may be (pull-cells.js). */
export const mayBeZ = design => { const R = new Reader(design); return sig => R.own.get(sig) ?? 0n; };

// a value that Yosys reads as a tri-state as it is: no Z, all Z, a net's copy, or one choice between a value and Z
const allZ = v => (v?.k === 'cond' ? allZ(v.a) && allZ(v.b) : v?.k === 'cat' ? v.parts.every(allZ) : v?.k === 'conv' ? allZ(v.a) : isC(v) && zOf(v.val) === ones(v.val.w));
function plain(v, R, p) {
  if (!R.mask(v, p) || allZ(v)) return true;
  if (v.k === 'cat') return v.parts.every(x => plain(x, R, p));
  if (v.k === 'conv') return plain(v.a, R, p);
  if (v.k === 'cond') return (allZ(v.a) && !R.mask(v.b, p)) || (allZ(v.b) && !R.mask(v.a, p));
  return ['sig', 'resx'].includes(rootOf(v).k);
}
function plainDriver(p, R) {
  if (p.mode !== 'comb' && p.mode !== 'sens') return false;
  let s = p.body;
  while (s?.k === 'blk' && s.stmts.length === 1) s = s.stmts[0];
  if (s?.k === 'asg') return plain(s.value, R, p);
  if (s?.k !== 'if') return false;
  const one = x => { while (x?.k === 'blk' && x.stmts.length === 1) x = x.stmts[0]; return x?.k === 'asg' && x.target.k === 'sig' ? x : null; };
  const a = one(s.then), b = one(s.else);
  return !!a && !!b && a.target.sig === b.target.sig && ((allZ(a.value) && !R.mask(b.value, p)) || (allZ(b.value) && !R.mask(a.value, p)));
}

/**
 * The design as synthesis reads it: { design, warnings }, its tri-state nets that Yosys would not read made values and enables; the same
 * design when there is none. idle: a function of an inout port's signal, its bits that nothing drives (synth-idle-inouts.js), which get no buffer.
 */
export function resolveTristates(given, { idle = () => 0n } = {}) {
  let R;
  const design = callsInPlace(given, d => {
    R = new Reader(d);
    return { procs: new Set(R.procs), isZ: (v, p) => !!R.mask(v, p), taskZ: (s, p) => givesZ(s, R, p) || hasZ(p.body) };
  });
  const prefix = `${design.top.path}.`, short = s => (s.path.startsWith(prefix) ? s.path.slice(prefix.length) : s.path);
  const at = s => (s.loc?.line ? ` (line ${s.loc.line})` : ''), warnings = [], same = { design, warnings };
  const lost = (s, by) => warnings.push(`signal ${short(s)}: the synthesis does not follow its tri-state${by ? `, given by '${by}'` : ''}: a pin of it may be driven when it should be off${at(s)}`);
  for (const [s, by] of byTasks(R)) lost(s, by);
  if (!R.own.size) return same;
  const { groups, twins, writers, parent } = netsOf(R);
  const wrong = g => g.several || g.logic || g.pins > 1 || !g.plain;
  for (const g of groups.values()) {
    if (!wrong(g)) continue;
    if (g.refused) lost(g.sigs[0]);
    else for (const s of g.shared ?? []) warnings.push(`signal ${short(s)}: its tri-state drivers are made one, in logic: the OR of those that are on, 1 when none is${at(s)}`);
    if (!g.refused && !g.shared) for (const s of [...g.read ?? []].sort((a, b) => a.path.split('.').length - b.path.split('.').length).slice(0, 1)) warnings.push(`signal ${short(s)}: a tri-state net that logic reads is made of logic: it reads 1 when nothing drives it${at(s)}`);
  }
  const chosen = new Set([...groups].filter(([, g]) => !g.refused && wrong(g)).map(([r]) => r));
  if (!chosen.size) return same;
  const mine = s => twins.has(s) && chosen.has(parent(s));
  return { design: rewrite(design, R, { mine, twins, writers, groupOf: s => groups.get(parent(s)), idle }), warnings };
}

/** The fields and the words of a signal that a process writes: { p, path }, a path that is not constant told as the whole. */
function partsOf(p, sig) {
  const out = [], one = T => {
    if (T.k === 'cat') { T.parts.forEach(one); return; }
    if (rootOf(T)?.sig !== sig) return;
    let path = '';
    for (let n = T; PARTS.has(n.k); n = n.base) { const i = n.k === 'elem' ? num(n.index) : placeOf(n); path = i == null ? '' : `${n.k === 'elem' ? 'e' : `b${n.t.w}_`}${i}.${path}`; }
    out.push({ p, path });
  };
  mapStmt(p.body, s => { one(s.target); return s; });
  return out;
}

const startsOf = f => (typeof f.frameInit === 'function' ? f.frameInit() : []);
/** Whether there is a constant with a Z in a statement, an expression or a subprogram: what its variables are declared with too. */
function hasZ(root) {
  const seen = new Set(), stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object' || seen.has(n)) continue;
    seen.add(n);
    if (n.k === 'c') { if (Array.isArray(n.val) ? someZ(n.val) : isC(n) && zOf(n.val)) return true; continue; }
    if (n.body && startsOf(n).some(someZ)) return true;
    for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object' && !['sig', 't', 'loc', 'inst', 'src', 'mod', 'retT', 'varTypes'].includes(k)) stack.push(v);
  }
  return false;
}
const givesZ = (s, R, p) => s.k === 'task' && !!s.fn?.body && (hasZ(s.fn) || (s.args ?? []).some(a => a && R.mask(a, p)));

/** Whether a subprogram reads or writes a variable of the one, or of the process, around it. */
function hasUp(body) {
  const stack = [body], seen = new Set();
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object' || seen.has(n)) continue;
    seen.add(n);
    if (n.k === 'loc' && n.up != null) return true;
    for (const [k, v] of Object.entries(n)) if (!['sig', 't', 'val', 'loc', 'inst', 'src'].includes(k)) stack.push(v);
  }
  return false;
}

/** The signals to which a task or a procedure that could not be written in place gives a Z: Map(signal -> its name). */
function byTasks(R) {
  const out = new Map();
  for (const p of R.procs) mapStmt(p.body, s => s, s => {
    if (!givesZ(s, R, p)) return;
    const to = T => { for (const x of T?.k === 'cat' ? T.parts : [T]) { const n = rootOf(x); if (n?.k === 'sig') out.set(n.sig, s.fn.name ?? s.name); } };
    (s.outTargets ?? []).forEach(to);
    mapStmt(s.fn.body, x => { to(x.target); return x; });
  });
  return out;
}

/** The nets: the signals that a Z passes between, a group each, with what tells whether Yosys reads it rightly. */
function netsOf(R) {
  const up = new Map(), parent = s => { let r = s; while (up.has(r)) r = up.get(r); return r; };
  const join = (a, b) => { const [x, y] = [parent(a), parent(b)]; if (x !== y) up.set(x, y); };
  const twins = new Set([...R.own, ...R.back].filter(([, m]) => m).map(([s]) => s)), writers = new Map(), refused = new Set(), logic = new Set(), notPlain = new Set();
  const targets = T => (T.k === 'cat' ? T.parts.flatMap(targets) : [rootOf(T)]);
  // (a concatenation's targets: all with their enable, or none)
  for (const p of R.procs) mapStmt(p.body, s => { const ts = targets(s.target).filter(r => r?.k === 'sig'); if (ts.length > 1 && ts.some(r => twins.has(r.sig))) for (const r of ts) { twins.add(r.sig); join(r.sig, ts[0].sig); } return s; });
  for (const p of R.procs) {
    const into = new Set(), passed = new Set(), written = new Map();
    let odd = false;
    mapStmt(p.body, s => {
      for (const r of targets(s.target)) {
        if (r?.k === 'sig' && twins.has(r.sig)) {
          into.add(r.sig);
          const m = s.target.k === 'cat' ? inParts(s.target, r.sig) : inRoot(s.target, allOf(s.target.t));
          written.set(r.sig, (written.get(r.sig) ?? 0n) | m);
        } else if (r?.k !== 'sig' && r?.k !== 'loc') odd = true;
      }
      return s;
    }, s => { if (!['null', 'report', 'assert', 'exit', 'next'].includes(s.k)) odd = true; });
    // the nets whose Z goes through this process
    const passes = v => {
      if (!v || !R.mask(v, p)) return;
      if (v.k === 'cond') { passes(v.a); passes(v.b); } else if (v.k === 'cat') v.parts.forEach(passes); else if (v.k === 'conv' || v.k === 'repl') passes(v.a);
      else { const r = rootOf(v); if (r.k === 'call') odd = true; if ((r.k === 'sig' || r.k === 'resx') && twins.has(r.sig)) passed.add(r); }
    };
    mapStmt(p.body, s => { passes(s.value); return s; });
    const sigs = [...into, ...[...passed].map(r => r.sig)];
    for (const s of sigs) join(s, sigs[0]);
    for (const [s, m] of written) { if (!writers.has(s)) writers.set(s, []); writers.get(s).push({ p, m, s }); if (odd) refused.add(s); }
    // (a task's writes, not looked into)
    for (const s of p.writes ?? []) if (twins.has(s) && !written.has(s)) refused.add(s);
    if (into.size && !plainDriver(p, R)) notPlain.add([...into][0]);
    eachRead(p.body, n => { if (!passed.has(n) && R.full(n.sig) && !into.has(n.sig)) logic.add(n.sig); });
    if (isModel(p.inst)) for (const s of into) logic.add(s);   // (a primitive's input)
  }
  // two drivers of one field or word, or of ones not told apart
  const whole = own => {
    const at = own.flatMap(w => partsOf(w.p, w.s));
    return at.some((a, i) => at.some((b, j) => j > i && a.p !== b.p && (a.path.startsWith(b.path) || b.path.startsWith(a.path))));
  };
  const groups = new Map();
  for (const s of twins) {
    const r = parent(s);
    if (!groups.has(r)) groups.set(r, { pins: 0, several: false, logic: false, plain: true, refused: false, sigs: [] });
    const g = groups.get(r), own = (writers.get(s) ?? []).filter(w => w.p.part?.way !== 'in');
    g.sigs.push(s);
    if (R.pads.has(s) || R.outs.has(s)) g.pins++;
    let seen = 0n;
    for (const { m } of isWhole(s.t) ? [] : own) { if (seen & m) { g.several = true; (g.shared ??= new Set()).add(s); } seen |= m; }
    if (logic.has(s)) { g.logic = true; (g.read ??= new Set()).add(s); }
    if (!(isVector(s.t) || isWhole(s.t)) || s.wired === 'and' || s.wired === 'or' || refused.has(s) || (isWhole(s.t) && whole(own))) g.refused = true;
  }
  for (const s of notPlain) groups.get(parent(s)).plain = false;
  return { groups, twins, writers, parent };
}

/** The new design: the drivers with their enables, the nets' values, the pins. */
function rewrite(design, R, { mine, twins, writers, groupOf, idle }) {
  const signals = [...design.signals], procs = [], offs = new Map(), owns = new Map(), ownOffs = new Map(), drives = new Map();
  let id = Math.max(0, ...signals.map(s => s.id ?? 0));
  const unknown = t => (t.fields ? t.fields.map(f => unknown(f.t)) : t.kind === 'array' ? Array.from({ length: t.len }, () => unknown(t.elem)) : V.mk(t.w, 0n, ones(t.w)));
  const make = (s, name) => { const whole = isWhole(s.t), t = whole ? s.t : { ...s.t, s: false }, x = whole ? unknown(t) : V.mk(t.w, 0n, ones(t.w)), sig = { ...s, id: ++id, name: `${s.name}${name}`, path: `${s.path}${name}`, t, init: x, val: x, prev: x, hasInit: false, attrs: undefined, bidir: false, netZ: false }; signals.push(sig); return sig; };
  const lazy = (map, s, name) => { if (!map.has(s)) map.set(s, make(s, name)); return map.get(s); };
  // a net as it is read: itself, and __off; what its own drivers give, where that is not the same (an inout): __out, __out_off
  const apart = s => R.returns.has(s) || R.pads.has(s);
  const ownValue = s => (apart(s) ? lazy(owns, s, '__out') : s);
  const offOwn = s => (apart(s) ? lazy(ownOffs, s, '__out_off') : lazy(offs, s, '__off'));
  const offFull = s => lazy(offs, s, '__off');
  const several = s => (groupOf(s).shared?.has(s) ?? false);
  const needsOne = s => groupOf(s).logic;

  const zero = w => ({ k: 'c', val: V.mk(w, 0n), t: { kind: 'logic', w, s: false } });
  const mapVal = (v, f) => (Array.isArray(v) ? v.map(x => mapVal(x, f)) : f(v));
  const width = t => (isVector(t) || !t.fields && t.kind !== 'array' ? t.w : 0);
  const zeros = t => (t.fields ? t.fields.map(f => zeros(f.t)) : t.kind === 'array' ? Array.from({ length: t.len }, () => zeros(t.elem)) : V.mk(t.w, 0n));
  const none = v => (isWhole(v.t) ? { k: 'c', val: zeros(v.t), t: v.t } : zero(v.ew || width(v.t)));
  // the value with its Z's made ones (or x, where nothing but a pin's buffer takes it)
  function on(v, p, one) {
    if (!v || !R.mask(v, p)) return v;
    switch (v.k) {
      case 'c': return { ...v, val: mapVal(v.val, x => { const z = zOf(x); return { ...x, v: one ? x.v : x.v & ~z, x: one ? (x.x ?? 0n) & ~z : x.x }; }), src: undefined };
      case 'cond': { const links = []; let x = v; for (; x.k === 'cond'; x = x.b) links.push({ ...x, a: on(x.a, p, one) }); let r = on(x, p, one); for (const l of links.reverse()) r = { ...l, b: r }; return r; }
      case 'cat': return { ...v, parts: v.parts.map(x => on(x, p, one)) };
      case 'conv': case 'repl': return { ...v, a: on(v.a, p, one) };
      case 'resx': return p.part?.way === 'out' && mine(v.sig) ? { k: 'sig', sig: ownValue(v.sig), t: v.t } : v;
      case 'bit': case 'slice': case 'dslice': case 'pslice': case 'elem': return { ...v, base: on(v.base, p, one) };
      default: return v;
    }
  }
  // the bits of a value that are Z, as ones
  function off(v, p) {
    if (!R.mask(v, p)) return none(v);
    switch (v.k) {
      case 'c': return { k: 'c', val: mapVal(v.val, x => V.mk(x.w, zOf(x))), t: isWhole(v.t) ? v.t : { ...v.t, s: false } };
      case 'cond': { const links = []; let x = v; for (; x.k === 'cond'; x = x.b) links.push({ ...x, a: off(x.a, p), es: false }); let r = off(x, p); for (const l of links.reverse()) r = { ...l, b: r }; return r; }
      case 'cat': return { ...v, parts: v.parts.map(x => (R.mask(x, p) ? off(x, p) : none(x))) };
      case 'conv': case 'repl': return { ...v, a: off(v.a, p), es: false };
      case 'loc': return { ...v, i: `${v.i}__off` };
      case 'sig': return { ...v, sig: offFull(v.sig) };
      case 'resx': return { k: 'sig', sig: p.part?.way === 'out' ? offOwn(v.sig) : offFull(v.sig), t: v.t };
      default: return { ...v, base: off(v.base, p) };
    }
  }
  const roots = T => (T.k === 'cat' ? T.parts.flatMap(roots) : [rootOf(T)?.sig]);
  const retarget = (T, f) => (T.k === 'cat' ? { ...T, parts: T.parts.map(x => retarget(x, f)) } : PARTS.has(T.k) ? { ...T, base: retarget(T.base, f) } : f(T));

  // the copies of a module's inout that nothing drives inside: the one that goes out left out, the other the net as it is read (#11647)
  const dropped = p => R.idle.has(p) && roots(p.body.target).some(mine), readers = new Set(design.procs.filter(dropped).map(p => rootOf(p.part.port)?.sig));
  for (const p of design.procs) {
    if (dropped(p)) continue;
    if (p.part?.way === 'in' && roots(p.body.target).some(s => readers.has(s)) && !roots(p.body.target).some(mine)) { procs.push({ ...p, part: undefined }); continue; }
    const mySigs = R.procs.includes(p) ? [...twins].filter(s => mine(s) && writers.get(s)?.some(w => w.p === p)) : [];
    if (!mySigs.length) { procs.push(p); continue; }
    const into = p.part?.way === 'in', writes = new Set(p.writes);
    // where this process writes a net: a signal of its own when it is one of several drivers
    const place = s => {
      if (into) return { d: s, o: offFull(s) };
      if (!several(s)) return { d: ownValue(s), o: offOwn(s) };
      const list = drives.get(s) ?? drives.set(s, []).get(s), k = list.length, d = make(s, `__d${k}`), o = make(s, `__d${k}_off`);
      list.push({ d, o, m: writers.get(s).find(w => w.p === p).m });
      return { d, o };
    };
    const at = new Map(mySigs.map(s => [s, place(s)]));
    for (const [s, { d, o }] of at) { if (d !== s) writes.delete(s); writes.add(d); writes.add(o); }
    const one = mySigs.some(s => needsOne(s) && !several(s));
    const locs = R.locs.get(p);
    const body = mapStmt(p.body, s => {
      const roots = (function all(T) { return T.k === 'cat' ? T.parts.flatMap(all) : [rootOf(T)]; })(s.target);
      const hit = roots.some(r => (r.k === 'sig' ? at.has(r.sig) : r.k === 'loc' && locs?.has(r.i)));
      if (!hit) return s;
      const value = on(s.value, p, one), d = { ...s, value, target: retarget(s.target, r => (r.k === 'sig' && at.has(r.sig) ? { ...r, sig: at.get(r.sig).d } : r)) };
      const o = { ...s, value: off(s.value, p), target: retarget(s.target, r => (r.k === 'sig' ? { ...r, sig: at.get(r.sig)?.o ?? r.sig } : { ...r, i: `${r.i}__off` })) };
      return { k: 'blk', stmts: [o, d], loc: s.loc };   // (the enable first: it reads what the value's assignment may change)
    });
    procs.push({ ...p, body, writes, part: undefined });
  }

  const sigN = s => ({ k: 'sig', sig: s, t: s.t, name: s.name });
  const bitN = (s, i) => (s.t.scalar ? sigN(s) : { k: 'slice', base: sigN(s), lo: i, t: { kind: 'logic', w: 1, s: false } });
  const T1 = { kind: 'logic', w: 1, s: false }, z1 = { k: 'c', val: V.mk(1, 1n, 1n), t: T1 };
  const not = a => ({ k: 'un', o: '~', a, t: T1, ew: 1, es: false }), bin = (o, a, b) => ({ k: 'bin', o, a, b, t: T1, ew: 1, es: false });
  const like = (s, target, value, reads) => procs.push({ name: `${s.name}`, kind: 'assign', mode: 'comb', body: { k: 'asg', target, value, nb: false, delay: null }, triggers: [], lang: 'verilog', loc: s.loc, file: s.file, inst: s.inst, id: `${s.path}__tri${procs.length}`, timeUnit: 1000, reads: new Set(reads), writes: new Set([target.base?.sig ?? target.sig]) });
  // several drivers: the OR of those that are on, 1 when none is
  for (const [s, list] of drives) {
    const d = ownValue(s), o = offOwn(s);
    for (let i = 0; i < s.t.w; i++) {
      const on1 = list.filter(x => (x.m >> BigInt(i)) & 1n);
      if (!on1.length) continue;
      const reads = on1.flatMap(x => [x.d, x.o]), any = on1.map(x => bin('&', bitN(x.d, i), not(bitN(x.o, i)))).reduce((a, b) => bin('|', a, b));
      like(s, bitN(o, i), on1.map(x => bitN(x.o, i)).reduce((a, b) => bin('&', a, b)), reads);
      like(s, bitN(d, i), needsOne(s) ? bin('|', any, bitN(o, i)) : any, reads);
    }
  }
  // the pins: one tri-state buffer each
  const top = { ...design.top, ports: design.top.ports.map(pt => {
    const s = pt.sig;
    if (pt.dir === 'in' || !mine(s)) return pt;
    const isPad = R.pads.has(s), pad = isPad ? s : make(s, ''), d = isPad ? ownValue(s) : s, o = isPad ? offOwn(s) : offFull(s), m = R.own.get(s) ?? 0n;
    const driven = (writers.get(s) ?? []).reduce((a, w) => a | w.m, 0n) & ~idle(s);
    for (let i = 0; i < s.t.w; i++) {
      if (!((driven >> BigInt(i)) & 1n)) continue;
      like(s, bitN(pad, i), (m >> BigInt(i)) & 1n ? { k: 'cond', c: bitN(o, i), a: z1, b: bitN(d, i), t: T1, ew: 1, es: false } : bitN(d, i), [d, o]);
    }
    return isPad ? pt : { ...pt, sig: pad };
  }) };
  if (design.top.ports.some((pt, i) => pt.sig !== top.ports[i].sig)) for (const p of top.ports) if (!signals.includes(p.sig)) signals.push(p.sig);
  return { ...design, top, signals, procs };
}
