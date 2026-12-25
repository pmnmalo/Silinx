// Silinx simulator - code coverage of a run (#8661, the verification roadmap's phase 1, #8659): the statements run, the
// branches taken and the ports' toggles, per instance, as a simulator's coverage says them. The interpreter (interp.js
// exec) counts each statement it runs and the arm of each `if` and `case` it takes (`sim.cov`: no collector, no count);
// the simulator (simulator.js changed) tells the signals watched of their changes, a port's bits' toggles counted from
// them. The statements that could run are listed from the elaborated design: each process's, and the tasks',
// procedures' and functions' they call, the first instance that calls one owning it; port connections (glue), the
// primitives' models (native) and the declarations' initial values (init) are none of the design's.
//
//   const cov = simCoverage(sim); sim.run(until); cov.result()   // { instances: [{ path, module, statements, … }] }
//
// A branch is an arm: an `if`'s then (one per `if` and `elsif` of its chain) and its else (the implicit one when it has
// none: taken when no condition was true), a `case`'s items and its others / default (the implicit one, no choice
// matching, when it has none). A toggle is a bit's change between known values: 0 to 1 (rise) or 1 to 0 (fall); a
// change from or to X or Z is none.
import { walk } from './bound-walk.js';

// the statements in a statement `s` that a process runs in turn (an if's chain followed: its elsif's are its arms)
function* inner(s) {
  switch (s.k) {
    case 'blk': yield* s.stmts; return;
    case 'if': for (let n = s; n; n = n.else?.k === 'if' && !n.else.q ? n.else : null) { yield n.then; if (n.else && (n.else.k !== 'if' || n.else.q)) yield n.else; } return;
    case 'case': for (const it of s.items) yield it.body; if (s.def) yield s.def; return;
    case 'for': case 'forrange': case 'while': case 'repeat': case 'forever': yield s.body; return;
    case 'delay': case 'event': if (s.stmt) yield s.stmt; return;
    case 'fork': yield* s.branches; return;
    default:
  }
}

// an if's chain: its if and elsif nodes (a qualified else's if is a chain of its own)
function chainOf(s) {
  const nodes = [];
  for (let n = s; n; n = n.else?.k === 'if' && !n.else.q ? n.else : null) nodes.push(n);
  return nodes;
}

// (the keys of a bound node walked past: a constant's src is the call folded at elaboration, never run)
const SKIP = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'src']);

const lineOf = (s) => s?.loc?.line ?? 0;
const colOf = (s) => s?.loc?.col ?? 0;

/** The coverage collector of the simulator `sim` (sim.cov), made on first use: it counts from then on. */
export const simCoverage = (sim) => (sim.cov ??= new SimCoverage(sim));

class SimCoverage {
  constructor(sim) {
    this.sim = sim;
    this.stmts = [];      // the statements: { s, unit, file }
    this.arms = [];       // the branches: { unit, file, line, col, kind, implicit }
    this.units = new Map();   // instance path -> its unit
    this.ports = [];      // { unit, port, sig }
    this.watched = new Map();   // signal -> the functions told of its changes
    this.list();
    this.n = new Float64Array(this.stmts.length);
    this.b = new Float64Array(this.arms.length);
    this.toggles = new Map();   // signal -> { rise: Float64Array, fall: Float64Array }
    for (const { sig } of this.ports) {
      if (this.toggles.has(sig)) continue;
      const w = sig.t.w, tg = { rise: new Float64Array(w), fall: new Float64Array(w) };
      this.toggles.set(sig, tg);
      this.watch(sig, (old, nv) => countToggles(tg, old, nv));
    }
  }

  unit(inst) {
    let u = this.units.get(inst.path);
    if (!u) this.units.set(inst.path, u = { path: inst.path, module: inst.module, file: inst.file, lang: inst.lang, stmts: [], arms: [], ports: [] });
    return u;
  }

  // every statement and branch of the design, numbered (s.cvi, s.cvb: their counters)
  list() {
    const seen = new Set();
    const body = (top, file, unit) => {
      const stack = [[top, file]];
      const calls = [];
      while (stack.length) {
        const [s, f0] = stack.pop();
        if (!s || seen.has(s)) continue;
        seen.add(s);
        const f = s.file ?? f0;
        if (s.k !== 'blk' && lineOf(s)) { s.cvi = this.stmts.length; this.stmts.push({ s, unit, file: f }); unit.stmts.push(s.cvi); }
        if (s.k === 'if') this.ifArms(s, f, unit);   // (a unique / priority if's, #8034, the same)
        else if (s.k === 'case') this.caseArms(s, f, unit);
        if (s.k === 'task' && s.fn?.body) calls.push(s.fn);
        const kids = [...inner(s)];
        for (let i = kids.length - 1; i >= 0; i--) if (kids[i]) stack.push([kids[i], f]);
      }
      // (the functions, procedures and tasks it calls: walked after its own statements, the first caller's)
      walk(top, x => { if (x.k === 'call' && x.fn?.body && !x.fn.lengthOf) calls.push(x.fn); }, SKIP);   // (lengthOf: that gives a result's length, #10547)
      for (const fn of calls) if (!seen.has(fn)) { seen.add(fn); body(fn.body, fn.file ?? file, unit); }
    };
    for (const p of this.sim.design?.procs ?? []) {
      if (p.mode === 'native' || p.kind === 'glue' || p.init || !p.body || !p.file || !p.inst) continue;
      body(p.body, p.file, this.unit(p.inst));
    }
    const insts = [];
    for (const p of this.sim.design?.procs ?? []) if (p.inst) insts.push(p.inst);
    for (const inst of new Set(insts)) {
      for (const port of inst.ports ?? []) {
        if (!port.sig || port.sig.t?.kind !== 'logic' || Array.isArray(port.sig.init)) continue;
        const u = this.unit(inst);
        u.ports.push(this.ports.length);
        this.ports.push({ unit: u, port, sig: port.sig });
      }
    }
  }

  arm(unit, file, at, kind, implicit = false) {
    const i = this.arms.length;
    this.arms.push({ unit, file, line: lineOf(at), col: colOf(at), kind, implicit });
    unit.arms.push(i);
    return i;
  }

  // an if's chain: a then per node, and the last one's else (s.cvb of each node: its then; the last's + 1: the else)
  ifArms(s, file, unit) {
    const nodes = chainOf(s);
    nodes.forEach((n, i) => { n.cvb = this.arm(unit, file, n, i ? 'elsif' : 'if'); });
    const last = nodes.at(-1), e = last.else;
    this.arm(unit, file, e && lineOf(e) ? e : last, 'else', !e);
  }

  // a case's items and its others / default (s.cvb + its index; + the items' count: the others), the implicit others of
  // a case that has none and whose choices leave values out (a VHDL case is complete: the language says so)
  caseArms(s, file, unit) {
    s.cvb = this.arms.length;
    for (const it of s.items) this.arm(unit, file, it.body?.loc ? it.body : s, 'when');
    if (s.def || (unit.lang !== 'vhdl' && !complete(s))) this.arm(unit, file, s.def?.loc ? s.def : s, 'others', !s.def);
  }

  /** `fn(old, nv)` told of each change of the signal `sig` (the simulator's changed: sig.cov). */
  watch(sig, fn) {
    let fns = this.watched.get(sig);
    if (!fns) {
      const all = fns = [];
      this.watched.set(sig, fns);
      sig.cov = (old, nv) => { for (const f of all) f(old, nv); };
    }
    fns.push(fn);
  }

  /** The counts back to none (a restart of the run: the simulator's reset). */
  clear() {
    this.n.fill(0); this.b.fill(0);
    for (const tg of this.toggles.values()) { tg.rise.fill(0); tg.fall.fill(0); }
    for (const f of this.onClear ?? []) f();
  }

  /** The counters let go: the signals watched no more. */
  detach() {
    for (const sig of this.watched.keys()) delete sig.cov;
    if (this.sim.cov === this) this.sim.cov = null;
  }

  // (interp.js exec: a statement run; an if's arm taken, the node `n`'s then (0) or else (1); a case's item i)
  st(s) { if (s.cvi !== undefined) this.n[s.cvi]++; }
  ifArm(n, e) { if (n.cvb !== undefined) this.b[n.cvb + e]++; }
  caseArm(s, i) { if (s.cvb !== undefined) this.b[s.cvb + i]++; }

  /** The counts per instance, in the hierarchy's order (an instance before those inside it): its statements (each with its file, line, column and count),
   *  its branches (their kind: if, elsif, else, when, others; implicit: an else or an others the source has not) and
   *  its ports' toggles (each bit's rises and falls, bit 0 first), with their totals (hit: those counted once at least). */
  result() {
    const instances = [];
    for (const u of [...this.units.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
      const statements = u.stmts.map(i => ({ file: this.stmts[i].file, line: lineOf(this.stmts[i].s), col: colOf(this.stmts[i].s), kind: this.stmts[i].s.k, count: this.n[i] }));
      const branches = u.arms.map(i => ({ file: this.arms[i].file, line: this.arms[i].line, col: this.arms[i].col, kind: this.arms[i].kind, ...(this.arms[i].implicit ? { implicit: true } : {}), count: this.b[i] }));
      const ports = u.ports.map(i => {
        const { port, sig } = this.ports[i], tg = this.toggles.get(sig);
        return { name: port.name, dir: port.dir, width: sig.t.w, rise: [...tg.rise], fall: [...tg.fall] };
      });
      const bits = ports.reduce((a, p) => a + 2 * p.width, 0);
      const toggled = ports.reduce((a, p) => a + p.rise.filter(Boolean).length + p.fall.filter(Boolean).length, 0);
      instances.push({
        path: u.path, module: u.module, file: u.file, lang: u.lang,
        statements: { total: statements.length, hit: statements.filter(s => s.count).length, items: statements },
        branches: { total: branches.length, hit: branches.filter(b => b.count).length, items: branches },
        toggles: { total: bits, hit: toggled, ports },
      });
    }
    return { instances };
  }
}

// whether a case's choices are every value of its selector (constants of known bits, one per value; at most 16 bits)
function complete(s) {
  const w = s.sel?.t?.w;
  if (!(w > 0 && w <= 16) || s.sel.t.kind !== 'logic') return false;
  const seen = new Set();
  for (const it of s.items) {
    for (const ch of it.choices) {
      if (ch.k !== 'c' || !ch.val || ch.val.x) return false;
      seen.add(ch.val.v & ((1n << BigInt(w)) - 1n));
    }
  }
  return seen.size === 2 ** w;
}

// a change from old to nv: each bit's rise (known 0 to known 1) and fall counted
function countToggles(tg, old, nv) {
  if (!old || !nv || old.v === undefined || nv.v === undefined) return;
  const known = ~old.x & ~nv.x;
  let up = known & ~old.v & nv.v, down = known & old.v & ~nv.v;
  for (let i = 0; up; i++, up >>= 1n) if (up & 1n) tg.rise[i]++;
  for (let i = 0; down; i++, down >>= 1n) if (down & 1n) tg.fall[i]++;
}
