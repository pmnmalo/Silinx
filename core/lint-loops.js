// Silinx design checks - the bits that a process assigns in its loops (#11336): its statements followed turn by turn, a loop's variable
// the constant that the synthesis makes of it. What the circuit decides is a choice of the hardware: both ways are followed. For the
// check of a signal driven twice (lint-drivers.js).
import * as V from './values.js';
import { fitAny, fold } from './elaborate.js';
import { caseHit } from './interp.js';
import { collectRW, walk } from './bound-walk.js';

/** How many statements the check of a design follows in all its loops: Check Syntax's, run as the user types, and the build's. */
export const MAX_TURNS = { check: 50000, build: 500000 };
class Unknown extends Error {}
const isC = n => n?.k === 'c' && n.val && typeof n.val === 'object' && 'w' in n.val;
// a variable's place: a signal, or one of a frame's own (a block's variable); null: another frame's
const placeOf = n => (n?.k === 'sig' ? n.sig : n?.k === 'loc' && !n.up && !n.fk ? n.i : null);
const rootOf = n => { while (n?.base) n = n.base; return n; };
const assigned = s => (s?.k === 'blk' ? s.stmts : [s]).filter(x => x?.k === 'asg').map(x => x.target);
const moving = new WeakMap();
/** The places of the variables of the for loop s that its body changes too (#11344), itself or through what it calls. */
function movedBy(s) {
  if (!moving.has(s)) {
    const own = new Set([...assigned(s.init), ...assigned(s.step)].map(placeOf).filter(at => at !== null)), moved = new Set();
    const put = (at) => { if (at !== null && own.has(at)) moved.add(at); };
    const hit = (L) => { if (L?.k === 'cat') L.parts.forEach(hit); else put(placeOf(rootOf(L))); };
    walk(s.body, x => { if (x.k === 'asg') hit(x.target); x.outTargets?.forEach(hit); if (x.fn?.body) for (const sig of collectRW(x.fn.body).writes) put(sig); return true; });
    moving.set(s, moved);
  }
  return moving.get(s);
}
// a case's choice against a known value, as the simulation does it: a casez's ?, a range, VHDL's case?
const AT = { frame: [], sim: null, depth: 0, budget: { n: 0 } };
const jumpEnds = (r, kind, label) => r.k === kind && (!r.label || r.label === label);

class Turns {
  constructor(found, built, budget) { Object.assign(this, { found, built, budget, stack: [] }); }

  /** The expression n with the loops' variables that have a value, a constant when it is one. env: { sigs, locs }, each Map(place -> value), and
   *  own, the places of the variables that their loops' bodies change: followed through the body too. */
  value(n, env) {
    if (!n || typeof n !== 'object') return n;
    const put = (x) => {
      if (!x || typeof x !== 'object') return x;
      if (Array.isArray(x)) return x.map(put);
      const at = x.k === 'sig' || x.k === 'loc' ? placeOf(x) : null;
      if (at !== null) { const c = (x.k === 'sig' ? env.sigs : env.locs).get(at); return c ?? x; }
      const y = { ...x };
      for (const k of Object.keys(y)) if (!['sig', 't', 'fn', 'val', 'loc', 'triggers', 'src', 'outTargets'].includes(k) && y[k] && typeof y[k] === 'object') y[k] = put(y[k]);
      return y;
    };
    return fold(put(n));
  }
  set(env, target, c) {
    let n = target;
    while (n?.base) n = n.base;
    const at = placeOf(n), map = n?.k === 'sig' ? env.sigs : env.locs;
    if (at === null) return;
    if (c && n === target && isC(c) && ['logic', 'int'].includes(n.t?.kind)) map.set(at, { k: 'c', val: fitAny(c.val, n.t), t: n.t }); else map.delete(at);
  }
  // a loop's own assignments, before it and after each turn
  advance(s, env) { for (const x of s?.k === 'blk' ? s.stmts : [s]) if (x?.k === 'asg') this.set(env, x.target, this.value(x.value, env)); else if (x) throw new Unknown(); }
  // the target of an assignment as it is at this turn: its indices' values, not its signal's
  target(L, env) {
    if (L.k === 'cat') return { ...L, parts: L.parts.map(p => this.target(p, env)) };
    if (!L.base) return L;
    const out = { ...L, base: this.target(L.base, env) };
    for (const k of ['index', 'start', 'left', 'right']) if (L[k] && typeof L[k] === 'object') out[k] = this.value(L[k], env);
    return out;
  }
  // the functions that an expression calls: what they assign outside themselves
  calls(n, env, line) { if (n) walk(n, x => { if (x.fn?.body) this.enter(x, env, line); return true; }); }
  enter(x, env, line) {
    if (this.stack.includes(x.fn)) throw new Unknown();   // (one that calls itself)
    this.stack.push(x.fn);
    this.run(x.fn.body, { sigs: env.sigs, locs: new Map(), own: new Set([...env.own].filter(at => typeof at !== 'number')) }, line);   // (its arguments are variables of the hardware, a constant's too)
    this.stack.pop();
    for (const t of x.outTargets ?? []) if (t) { this.found(this.target(t, env), line); this.forget(t, env); }
  }
  forget(L, env) { if (L.k === 'cat') for (const p of L.parts) this.forget(p, env); else this.set(env, L, null); }
  /** Every way of a choice of the circuit; the jump that they all end with, or null. */
  each(bodies, env, line) {
    if (!env.own.size) { const out = bodies.map(b => this.run(b, env, line)); return out.every(Boolean) ? out[0] : null; }
    // (a loop's variable changed in its body: each way from the values of before, and after them those that are the same in all)
    const ways = bodies.map(b => { const at = { ...env, sigs: new Map(env.sigs), locs: new Map(env.locs) }; return { at, r: this.run(b, at, line) }; }), [{ r }] = ways;
    if (ways.some(w => w.r?.k !== r?.k || w.r?.label !== r?.label)) throw new Unknown();
    for (const map of ['sigs', 'locs']) for (const [at, c] of ways[0].at[map]) {
      if (ways.every(w => { const d = w.at[map].get(at); return d && V.toBin(d.val) === V.toBin(c.val); })) env[map].set(at, c); else env[map].delete(at);
    }
    for (const map of ['sigs', 'locs']) for (const at of [...env[map].keys()]) if (!ways[0].at[map].has(at)) env[map].delete(at);
    return r ?? null;
  }
  /** A loop: go() is each turn, false when it has ended. Returns the jump out of it, or null. */
  loop(s, env, line, go) {
    for (;;) {
      const more = go();
      if (!more) return null;
      const r = this.run(s.body, env, line);
      if (r && !jumpEnds(r, 'next', s.label)) return jumpEnds(r, 'exit', s.label) ? null : r;
      s.after?.();
    }
  }
  /** Follows a statement; returns the jump that it surely ends with ({ k, label }), or null. */
  run(s, env, at) {
    if (!s) return null;
    if (--this.budget.left < 0) throw new Unknown();
    const line = at ?? s.loc?.line;
    const known = (n) => { const c = this.value(n, env); return isC(c) && !(c.val.x ?? 0n) ? c : null; };
    switch (s.k) {
      case 'blk':
        for (const x of s.stmts) { const r = this.run(x, env, at); if (r) return r.k === 'disable' && r.label === s.label ? null : r; }
        return null;
      case 'asg': {
        this.calls(s.value, env, line);
        this.found(this.target(s.target, env), line);
        const at = s.nb ? null : placeOf(s.target);
        if (at !== null && env.own.has(at)) this.set(env, s.target, this.value(s.value, env)); else this.forget(s.target, env);
        return null;
      }
      case 'if': {
        this.calls(s.c, env, line);
        const c = known(s.c);
        return c ? this.run(V.isTrue(c.val) ? s.then : s.else, env, at) : this.each([s.then, s.else], env, at);
      }
      case 'case': {
        this.calls(s.sel, env, line);
        const c = known(s.sel);
        if (!c) return this.each([...s.items.map(it => it.body), s.def], env, at);
        for (const it of s.items) {
          for (const x of it.choices) {
            const d = x.range ? { range: { lo: known(x.range.lo), hi: known(x.range.hi) } } : this.value(x, env);
            if (x.range ? !d.range.lo || !d.range.hi : !isC(d)) throw new Unknown();
            if (caseHit(s, c.val, d, AT)) return this.run(it.body, env, at);
          }
        }
        return this.run(s.def, env, at);
      }
      case 'for': {
        const own = new Set([...env.own, ...movedBy(s)]), outer = env.own;
        env.own = own;
        this.advance(s.init, env);
        const r = this.loop({ ...s, after: () => this.advance(s.step, env) }, env, at, () => { const c = known(s.cond); if (!c) throw new Unknown(); return V.isTrue(c.val); });
        for (const x of s.init?.k === 'blk' ? s.init.stmts : [s.init]) if (x) this.set(env, x.target, null);
        env.own = outer;
        return r;
      }
      case 'forrange': {
        const [a, b] = [known(s.from), known(s.to)], place = typeof s.var === 'number' ? s.var : null;
        if (!a || !b || place === null) throw new Unknown();
        const last = V.toNum(b.val);
        let i = V.toNum(a.val);
        return this.loop(s, env, at, () => {
          if (s.down ? i < last : i > last) return false;
          env.locs.set(place, { k: 'c', val: V.fromInt(i, 32, true), t: s.varT });
          i += s.down ? -1 : 1;
          return true;
        });
      }
      case 'exit': case 'next': case 'ret': case 'disable': {
        this.calls(s.value, env, line);
        if (env.own.size && (this.built || (s.c && !known(s.c)))) throw new Unknown();   // (what follows may change the variable, or not)
        if (this.built) return null;   // (a flag of the hardware: what follows is there, and does nothing)
        if (!s.c) return { k: s.k, label: s.label };
        const c = known(s.c);
        return c && V.isTrue(c.val) ? { k: s.k, label: s.label } : null;
      }
      case 'task': for (const a of s.args ?? []) this.calls(a, env, line); if (s.fn?.body) this.enter(s, env, line); else for (const t of s.outTargets ?? []) if (t) this.found(this.target(t, env), line); return null;
      case 'event': case 'delay': return this.run(s.stmt, env, at);
      case 'fork': case 'forever': case 'while': case 'repeat': throw new Unknown();
      default: return null;
    }
  }
}

/** The targets that a process assigns, each turn of its loops apart, their indices' values in them: [{ target, line }]; null when they are
 *  not known: a loop whose turns the circuit decides, a while or a repeat, a task that calls itself, more statements than `budget.left` (which it counts down; the
 *  synthesis builds none of the loops). An index not worked out from the loops' variables alone is left as it is: another variable's, or
 *  a task's argument, is the circuit's, whatever it holds. built: as the Silinx toolchain builds them, what follows an exit, a next or a
 *  return assigned too (#11343). */
export function targetsOf(p, { built = false, budget = { left: MAX_TURNS.check } } = {}) {
  const out = [], turns = new Turns((target, line) => out.push({ target, line }), built, budget);
  try { turns.run(p.body, { sigs: new Map(), locs: new Map(), own: new Set() }, null); } catch (e) {
    if (e instanceof Unknown || e.name === 'ElabError' || e.name === 'SimError') return null;
    throw e;
  }
  return out;
}

/** The bits of `writes` ([{ path, lo, w }], each known) as few ranges: { words: a path's text -> { all: its ranges [from, to), in order and
 *  joined where they meet, up: the paths that hold it }, above: the paths that hold one }. */
export function rangesOf(writes) {
  const words = new Map(), above = new Set();
  for (const { path, lo, w } of writes) {
    const at = path.join();
    if (!words.has(at)) words.set(at, { all: [], up: path.map((_, k) => path.slice(0, k).join()) });
    words.get(at).all.push([lo, lo + w]);
  }
  for (const word of words.values()) {
    for (const u of word.up) above.add(u);
    const out = [];
    for (const [from, to] of word.all.sort((a, b) => a[0] - b[0])) {
      const last = out.at(-1);
      if (last && from <= last[1]) last[1] = Math.max(last[1], to); else out.push([from, to]);
    }
    word.all = out;
  }
  return { words, above };
}
/** Whether two rangesOf have a bit in common: each range looked at once. */
export function shareBit(a, b) {
  if (a.words.size > b.words.size) [a, b] = [b, a];
  for (const [at, { all: xs, up }] of a.words) {
    if (b.above.has(at) || up.some(u => b.words.has(u))) return true;   // (a memory whole and a word of it)
    const ys = b.words.get(at)?.all ?? [];
    for (let i = 0, j = 0; i < xs.length && j < ys.length;) {
      if (xs[i][0] < ys[j][1] && ys[j][0] < xs[i][1]) return true;
      if (xs[i][1] <= ys[j][1]) i++; else j++;
    }
  }
  return false;
}
