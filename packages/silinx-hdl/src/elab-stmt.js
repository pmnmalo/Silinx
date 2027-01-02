// Silinx elaboration - statements (#405: out of core/elaborate.js): sequential statements bound (assignments, if,
// case, loops, waits, calls of procedures and tasks, their triggers), VHDL's delay mechanisms and dynamic ranges.
import { SimError, againstSlice, bitpos, caseHit, evalE } from './interp.js';
import { TEXTIO_PROCS, aggregateParamType, bindExpr, bindTo, bindTextio, boundFunction, checkCallNesting, hierResolve, lookupScoped, notDeclared, pickOverload } from './elab-expr.js';
import { THIS_CALLS, joins, openBounds, openParam, paramDefault, recvMethod, stringOf, svMethod, textActual, thisCall, turnTo } from './elab-call.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { hasLength } from './elab-sign.js';
import { withBounds } from './elab-bounds.js';
import { boundType, conditionType, enumOf, loopType, markType } from './elab-literal.js';
import { loopValue } from './elab-position.js';
import { bindLengths, chooseCall, loopSpan, ownRange } from './elab-length.js';
import { namedBlock } from './elab-disable.js';
import { logicValues, weakTold } from './interp-weak.js';
import { partTriggers, triggersOfStar } from './bound-walk.js';
import * as V from './values.js';
import { walkItems } from './util.js';
import {
  BIT, BOOL, ElabError, INT, STR, Scope, bindDecl, bindLvalue, checkAssignable, constOf, containsKind, ctxSize, defaultValue, diag, evalRange, fitVal, fold, isConstNode,
  lroot, packageScope, probeCtx, rangeCheck, readsOf, stdTypeName, strVec, triggersOfReads, vecT, vsize, walk
} from './elaborate.js';
import { openRange, wholeRun } from './elab-bounds.js';
export { runString } from './elab-bounds.js';

// ---------------------------------------------------------------- statements
// A VHDL case's selector of a vector type: its subtype is not locally static (VHDL-93 10.8, XST's HDLCompiler:803,
// #4383) when it is a concatenation, or a conversion or a qualification by an unconstrained type mark
// (std_logic_vector'(a & b), std_logic_vector(u))
function caseStatic(E, e) {
  if (e.op === 'concat') return false;
  if ((e.op === 'qualified' || (e.op === 'apply' && e.args?.length === 1)) && !e.pkg) {
    const name = e.op === 'qualified' ? e.type : e.name;
    const ent = typeof name === 'string' ? E.sc.lookup(name) : null;
    if (ent?.kind === 'type') return !ent.t.unconstrained;
    if (!ent && typeof name === 'string') return !stdTypeName(name)?.unconstrained;
  }
  return true;
}

let forkIds = 0;
/** Declaration d of a VHDL subprogram, whose initial value reads a parameter or what is declared before it: a variable of
 *  type t, given the value at each call, before the first statement (E.entry, #10460); fixed: a constant. */
export function atEntry(E, d, t, fixed = false) {
  const i = E.fb.alloc(t, defaultValue(t, E.lang), d.name), ent = { kind: 'loc', i, t, lvl: E.fb.level };
  E.sc.def(d.name, ent);
  E.entry.push(bindStmt(E, { kind: 'assign', target: { op: 'ref', name: d.name }, value: d.init ?? d.value, nonblocking: false, delay: null, loc: d.loc }, d.loc));
  if (fixed) ent.fixed = true;   // (assigned by nothing else)
}

// A turn of a function that calls itself, bound for the lengths and the values of that turn (E.turn, #10695, #10811): of an
// if or a case, the branches that its constants leave (n = 0, n = 0 and e = '1': #11083), as the others would call the
// function again without end (what they have wrong is said by the function's binding for any value, made first)
function bindTurnIf(E, s, loc) {
  let head = null, last = null;
  const add = n => { if (last) last.else = n; else head = n; return n; };
  for (; s; s = s.else) {
    if (s.kind !== 'if') { add(bindStmt(E, s, loc)); break; }
    loc = s.loc || loc;
    let c;
    try { c = bindExpr(E, s.cond, conditionType(E, s.cond), loc); } catch (e) { add(stmtError(E, e, loc)); break; }
    const is = truthOf(E, c, loc);
    if (is === false) continue;
    if (is) { add(bindStmt(E, s.then, loc)); break; }
    last = add({ k: 'if', c, then: bindStmt(E, s.then, loc), else: null, loc });
  }
  return head ?? { k: 'null', loc };
}

// a turn's condition: true or false where its constants tell it, null where they do not
function truthOf(E, c, loc) {
  if (isConstNode(c)) return V.truth(constOf(E, c, loc)) === 1;
  if (c.k !== 'bin' || c.t.kind !== 'bool' || (c.o !== '&' && c.o !== '|')) return null;
  const a = truthOf(E, c.a, loc), b = truthOf(E, c.b, loc), ends = c.o === '|';   // (ends: the value one side is enough for)
  return a === ends || b === ends ? ends : a === null || b === null ? null : !ends;
}

// the statement a turn's case takes, its selector constant
function turnCase(E, s, sel, choicesOf) {
  const ctx = probeCtx(E), v = evalE(sel, ctx), at = { sel, match: s.matching, variant: 'case' };
  return (s.items.find(it => choicesOf(it).some(ch => caseHit(at, v, ch, ctx))) ?? { body: s.default }).body;
}

// whether a turn's statement returns whatever its signals are: nothing after it is done (#11083)
function returns(n) {
  switch (n?.k) {
    case 'ret': return true;
    case 'blk': return returns(n.stmts.at(-1));
    case 'if': return returns(n.then) && returns(n.else);
    case 'case': return n.items.every(it => returns(it.body)) && (n.def ? returns(n.def) : allChosen(n));
    case 'forrange': return n.from.k === 'c' && n.to.k === 'c' && returns(n.body) && !containsKind(n.body, ['exit', 'next'])
      && (n.down ? V.toNum(n.from.val) >= V.toNum(n.to.val) : V.toNum(n.from.val) <= V.toNum(n.to.val));
    default: return false;
  }
}
// (a case with no others: every value of its enumeration, or of a boolean, chosen)
function allChosen({ sel: { t }, items }) {
  const all = t.kind === 'bool' ? 2 : t.kind === 'enum' ? t.names.length : Infinity, chosen = items.flatMap(it => it.choices);
  return chosen.every(ch => ch.k === 'c') && new Set(chosen.map(ch => V.toNum(ch.val))).size === all;
}

// the statements of a block, bound; a turn's: none after it returns (#10695)
function bindStmts(E, stmts, loc) {
  if (!E.turn) return stmts.map(s => bindStmt(E, s, loc)).filter(Boolean);
  const out = [];
  for (const s of stmts) { const n = bindStmt(E, s, loc); if (n) out.push(n); if (returns(n)) break; }
  return out;
}

export const bindBlock = (E, stmts, loc) => ({ k: 'blk', stmts: bindStmts(E, stmts, loc), loc });

export function bindStmt(E, s, ploc) {
  const loc = s.loc || ploc;
  try {
    return bindStmt0(E, s, loc);
  } catch (e) {
    return stmtError(E, e, loc);
  }
}

// a statement that does not bind: its error reported, a null statement in its place
function stmtError(E, e, loc) {
  if (!(e instanceof ElabError) && !(e instanceof SimError)) throw e;
  if (e.callNesting && E.inFunction) throw e;   // (reported once, by the outermost call's statement, #3508)
  if (e.hier && E.deferred && !E.deferred.done && !E.inFunction) throw e;   // (the whole item is elaborated again later)
  diag(E, e.message, e.loc || loc);
  return { k: 'null', loc };
}

// if … elsif / else if …: the chain bound in a loop, not one call per branch (a chain of thousands of them, #2577);
// each else if as bindStmt binds it, at its own location, an error making it a null statement
// a SystemVerilog if's or case's qualifier (#8034): q, unique, unique0 or priority; of a case … inside's chain, its `of`
const qualifier = s => (s.unique ? { q: s.unique, ...(s.inside ? { of: 'case' } : {}) } : {});

// VHDL: an if whose condition is a constant (v'ascending of a parameter) loses the branch it never takes when that one has a slice against its
// vector's direction: right in the other branch's case alone, and an error where it is reached (#11339)
function live(E, head) {
  if (E.lang !== 'vhdl') return head;
  const chain = [], has = x => { let is = false; walk(x, y => { is ||= againstSlice(y); }); return is; };
  for (let n = head; n?.k === 'if'; n = n.else) chain.push(n);
  // (from its end, in a loop, one of thousands of branches; what follows a branch is walked once, when a constant condition asks: `unread`, the
  // parts of it not walked yet, `against`, whether those walked have such a slice)
  let rest = chain[chain.length - 1].else, unread = [rest], against = false;
  for (const n of chain.reverse()) {
    n.else = rest;
    const c = truthOf(E, n.c, n.loc);
    if (c) {
      against ||= has(unread);
      unread = [];
      if (against) { n.else = null; against = false; }
    } else if (c === false && has(n.then)) { rest ??= { k: 'null', loc: n.loc }; continue; }
    unread.push(n.c, ...(c === false ? [] : [n.then]));
    rest = n;
  }
  return rest;
}

function bindIf(E, s, loc) {
  const head = { k: 'if', c: vsize(E, bindExpr(E, s.cond, conditionType(E, s.cond), loc)), then: bindStmt(E, s.then, loc), else: null, loc, ...qualifier(s) };
  let b = head;
  for (s = s.else; s; s = s.else) {
    const ploc = loc;
    loc = s.loc || ploc;
    // (an else's unique if, #8034: a chain of its own)
    if (s.kind !== 'if' || s.unique) { b.else = bindStmt(E, s, ploc); break; }
    try {
      b = b.else = { k: 'if', c: vsize(E, bindExpr(E, s.cond, conditionType(E, s.cond), loc)), then: bindStmt(E, s.then, loc), else: null, loc };
    } catch (e) {
      b.else = stmtError(E, e, loc);
      break;
    }
  }
  return live(E, head);
}

// The statements whose binding has names of its own, each in a function: in bindStmt0 all of their names would be in its frame, on the
// stack once for each statement around another, and calls nested MAX_CALL_NESTING deep would overflow it (#11284)
function bindDisable(E, s, loc) {
  const node = { k: 'disable', label: s.label, loc }, own = !!E.own?.includes(s.label);
  // (a block of this thread's is left at once; in a task, its other calls' too; with the threads its forks left running, #11168)
  (E.ctx.disables ??= []).push({ E, node, own, mine: own && !E.inFunction });
  return node;
}

function bindFork(E, s, loc) {   // Verilog fork: each statement runs as a child thread of the process
  if (!E.fb) throw new ElabError('fork is only allowed in initial / always blocks and tasks', loc);
  const sc = new Scope(E.sc);
  const BE = { ...E, sc }, named = s.label ? namedBlock(E, BE, s.label) : null;
  BE.own = [];   // (a branch is a thread of its own)
  // (its variables: a frame of their own each time it starts, shared by its threads, their initializers run then,
  // in the process: fork automatic int j = k; … join_none in a loop, each run its own j, #9062)
  const fk = ++forkIds, slots = [];
  for (const d of s.decls || []) {
    bindDecl(BE, d);
    const ent = d.kind === 'signal' ? sc.local(d.name) : null;
    if (ent?.kind === 'loc') { ent.fk = fk; slots.push(ent.i); }
  }
  const inits = (s.inits || []).map(x => bindStmt(BE, x, loc)).filter(Boolean);
  const fork = { k: 'fork', branches: s.stmts.map(x => bindStmt(BE, x, loc)).filter(Boolean), join: s.join || 'all', loc, ...(slots.length ? { fk, slots, inits, init: E.fb.makeInit() } : {}) };
  named?.push(fork);
  if (fork.join !== 'all') E.ctx.leaves = true;
  return fork;
}

function bindBlockStmt(E, s, loc) {
  const sc = new Scope(E.sc);
  const BE = { ...E, sc };
  // a named block is a scope: blk.x names its variable x from outside it (Verilog)
  if (s.label && E.lang === 'verilog') E.sc.def(s.label, { kind: 'gen', sc });
  // (its variables are static: other processes and instances read them by their hierarchical
  // name, dut.blk.x, from the process's frame; #12)
  const path = s.label && E.lang === 'verilog' && E.procRef && E.blockPath ? [...E.blockPath, s.label] : null;
  if (path) BE.blockPath = path;
  const named = s.label && E.lang === 'verilog' ? namedBlock(E, BE, s.label) : null;
  for (const d of s.decls || []) {
    if (d.kind === 'signal') d.net = 'variable';
    bindDecl(BE, d);
    const ent = path && d.kind === 'signal' ? sc.local(d.name) : null;
    if (ent?.kind === 'loc' && E.inst) (E.inst.blockVars ??= new Map()).set(`${E.prefix}${path.join('.')}.${d.name}`, { ref: E.procRef, i: ent.i, t: ent.t });
  }
  const blk = { k: 'blk', stmts: bindStmts(BE, s.stmts, loc), loc, ...(s.label ? { label: s.label } : {}) };
  named?.push(blk);
  return blk;
}

function bindAssign(E, s, loc) {
  if (s.target.op === 'stream') return svClasses(ElabError, loc).bindUnstream(E, s, loc);   // ({>> {a, b}} = e, #8665)
  const aw = E.lang === 'verilog' && s.target.op === 'index' ? assocWrite(E, s, loc) : null;   // (m[k] = v of an associative array, #8782)
  if (aw) return aw;
  const target = wholeRun(bindLvalue(s.target.op === 'index' ? { ...E, charOf: s.target } : E, s.target, loc));
  if (target.k === 'chr' && E.lang === 'verilog') return putChar(E, s, target, loc);
  // (others => v) into a slice of run-time bounds: v into each of its elements (#11)
  const evMsg = () => `event '${target.name}' is triggered by -> ${target.name}: it is not assigned another event or null`;
  if (target.t.event && s.value.op === 'ref' && s.value.name === 'null') throw new ElabError(evMsg(), loc);
  const fill = target.k === 'daslice' && s.value.op === 'aggregate' && s.value.items.length === 1
    && s.value.items[0].choices?.length === 1 && s.value.items[0].choices[0] === 'others';
  const value = fill ? { k: 'afill', a: bindTo(E, s.value.items[0].value, target.t.elem, loc), t: target.t } : bindExpr(E, s.value, target.t, loc);
  if (E.lang === 'verilog') ctxSize(value, target.t.w);
  // (an event made another, or null, IEEE 1800 15.5.5: not supported; the trigger -> e is an assignment too, #8814)
  if (target.t.event && value.k === 'sig' && value.t.event) throw new ElabError(evMsg(), loc);
  // (a class's event, #8665: its object's event when it runs, made another by e = f, shared)
  if (target.k === 'svc' && target.op === 'prop' && target.t.event) {
    if (s.trigger) return { k: 'svtask', m: 'evtrig', ev: target, loc };
    return { k: 'asg', target, value: { k: 'svc', op: 'evval', a: bindExpr(E, s.value, null, loc), t: target.t }, nb: false, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc };
  }
  if (s.trigger && !target.t.event) throw new ElabError(`'${target.name ?? 'it'}' is not an event: -> triggers a named event`, loc);
  checkAssignable(E, target, value, loc);
  const root = lroot(target.k === 'cat' ? target.parts[0] : target);
  if (E.lang === 'vhdl' && s.nonblocking && root.k === 'loc' && !E.inFunction) diag(E, `'${root.name}' is a variable: use ':='`, loc, 'warning');
  // (not a package's: its variables, the only ones it reaches, are SystemVerilog's static variables, UVM's, #8665)
  if (E.inFunction && !E.inTask && root.k === 'sig' && !s.nonblocking && !E.inPackage) diag(E, `function assigns signal '${root.name}'`, loc, 'warning');
  // (a Verilog variable's v <= x: written in the NBA region, as a signal's, UVM's uvm_wait_for_nba_region, #8665; a
  // static variable's, a class's or an automatic subprogram's, too, #9093)
  const vbl = root.k === 'loc' || (root.k === 'svc' && root.op === 'sprop');
  const asg = {
    k: 'asg', target, value, nb: !!s.nonblocking && !vbl,
    ...(E.lang === 'verilog' && { strong: true, ...(s.nonblocking && vbl && { nbl: true }) }),   // (strong: #11202)
    delay: s.delay ? vsize(E, bindExpr(E, s.delay, null, loc)) : null, delayUnit: E.lang === 'vhdl' ? 1 : E.timeUnit, prec: E.timePrec, loc,
  };
  if (E.lang === 'vhdl' && asg.nb) Object.assign(asg, vhdlMech(E, s));
  if (E.lang === 'vhdl') rangeCheck(asg);
  // Verilog `a = #d b;`: the process waits d, then assigns the value sampled before the wait
  if (E.lang === 'verilog' && !asg.nb && asg.delay) asg.intra = true;
  if (root.k === 'svc' && root.op === 'cbvar') return svClasses(ElabError, loc).clockingDrive(asg, root, loc);   // (cb.x <= v, #8836)
  return asg;
}

function bindEventStmt(E, s, loc) {
  const stmt = s.stmt ? bindStmt(E, s.stmt, loc) : null;
  const triggers = s.events === 'all' ? triggersOfStar(stmt) : s.events.flatMap(ev => bindTrigger(E, ev.expr, ev.edge, loc));
  return { k: 'event', triggers, stmt, loc, ...(triggers.some(t => t.dyn) ? { dyn: true } : {}) };
}

function bindReturn(E, s, loc) {
  if (E.lang === 'vhdl' && E.inFunction && !s.value !== !!E.inTask) {   // (a function's with no value, a procedure's with one, #11414)
    throw new ElabError(E.inTask ? `procedure '${E.subName}' returns no value` : `a return of function '${E.subName}' has no value`, loc);
  }
  // (an assignment pattern, '{…}, or a queue's {…}: the function's type, as an assignment's target's, #9157)
  const typed = v => v.op === 'aggregate' || v.op === 'pattern' || (v.op === 'concat' && E.retT.kind === 'queue') || E.retT.char || E.retT.kind === 'enum' || (['lit', 'concat', 'qualified'].includes(v.op) && E.lang === 'vhdl' && E.retT.kind === 'str');   // ("01" as a string, #12196)
  const v = s.value ? bindExpr(E, s.value, E.lang === 'vhdl' && (joins(s.value, E.retArray) || (s.value.op === 'aggregate' && E.retArray?.kind === 'array')) ? E.retArray : E.retT && !E.retT.unconstrained && typed(s.value) ? E.retT : null, loc) : null;
  if (v?.t.kind === 'array') return { k: 'ret', value: turnTo(v, E.retT), loc };
  if (v && E.lang === 'vhdl' && E.retArray?.unconstrained) return { k: 'ret', value: withBounds(v, s.value), loc };   // (its own bounds, #11339)
  return { k: 'ret', value: v && E.lang === 'verilog' && E.retT?.kind === 'str' ? stringOf(v) : v, loc };   // (a string function's: its text, #8812)
}

function bindCase(E, s, loc) {
  const sel = bindExpr(E, s.expr, null, loc);
  if (E.lang === 'vhdl' && sel.t.kind === 'logic' && !caseStatic(E, s.expr)) {
    diag(E, 'the subtype of the case expression is not locally static (XST: HDLCompiler:803): qualify it with a constrained subtype (subtype t is std_logic_vector(1 downto 0); … case t\'(a & b) is)', loc, 'warning');
  }
  const choicesOf = it => it.choices.flatMap(ch => {
    if (ch.range) {
      const r = ch.range;
      if (r.of) { const er = evalRange(E, r); return { range: { lo: cI(er.left), hi: cI(er.right) } }; }
      const lo = bindExpr(E, r.left, enumOf(sel.t), loc), hi = bindExpr(E, r.right, enumOf(sel.t), loc);
      if (E.lang === 'vhdl' && [sel, lo, hi].every(n => n.t.kind === 'logic' && n.t.w === 1) && isConstNode(lo) && isConstNode(hi)) {
        return logicValues(constOf(E, lo, loc), constOf(E, hi, loc), r.dir === 'downto').map(val => ({ k: 'c', val, t: lo.t }));
      }
      return { range: { lo, hi } };
    }
    return bindExpr(E, ch, sel.t, loc);
  });
  if (E.turn && isConstNode(sel)) { const taken = turnCase(E, s, sel, choicesOf); return taken ? bindStmt(E, taken, loc) : { k: 'null', loc }; }
  const items = s.items.map(it => ({ choices: choicesOf(it), body: bindStmt(E, it.body, loc) }));
  if (E.lang === 'verilog') {
    // the case expression and the items are sized with each other, signed only when all are
    // (IEEE 1364-2005 9.5)
    const choices = items.flatMap(it => it.choices.filter(c => !c.range));
    const m = choices.reduce((w, c) => Math.max(w, c.t.w), sel.t.w);
    const ss = !!sel.t.s && choices.every(c => c.t.s);
    ctxSize(sel, m, ss);
    for (const c of choices) ctxSize(c, m, ss);
    return { k: 'case', sel, items, def: s.default ? bindStmt(E, s.default, loc) : null, variant: s.variant || 'case', loc, cw: m, ss, ...qualifier(s) };
  }
  return { k: 'case', sel, items, def: s.default ? bindStmt(E, s.default, loc) : null, variant: s.variant || 'case', ...(s.matching ? { match: true } : weakTold(E, loc)), loc };
}

// for i in x'range, x a string that goes upwards or downwards as it runs (#12196): a loop for each; null: any other
function eitherWay(E, s, loc) {
  const { of, reverse } = s.range;
  if (E.lang !== 'vhdl' || of?.op !== 'ref' || !E.sc.lookup(of.name)?.t?.both) return null;   // (an attribute's prefix is a name)
  const at = attr => ({ op: 'attr', prefix: of, attr, args: [] }), [left, right] = (reverse ? ['right', 'left'] : ['left', 'right']).map(at);
  const loop = dir => ({ ...s, range: { left, right, dir } }), [up, down] = reverse ? ['downto', 'to'] : ['to', 'downto'];
  return bindStmt(E, { kind: 'if', cond: at('ascending'), then: loop(up), else: loop(down), loc }, loc);
}

function bindForRange(E, s, loc) {
  const both = eitherWay(E, s, loc);
  if (both) return both;
  const r = evalRangeDyn(E, s.range, loc);
  const sc = new Scope(E.sc);
  if (!E.fb) throw new ElabError('loop outside of a process', loc);
  const init = r.from.k === 'c' ? fitVal(r.from.val, INT) : V.fromInt(0);
  const i = E.fb.alloc(INT, init, s.var);
  sc.def(s.var, { kind: 'loc', i, t: loopType(E, r.ix, INT), lvl: E.fb.level, loop: true });
  // (over bit or std_logic: the value at the position that the loop counts, #12070)
  if (r.ix?.of) {
    const nine = !r.ix.of.bit && [r.from, r.to].some(n => n.k !== 'c' || ![2, 3].includes(V.toNum(n.val)));
    sc.def(s.var, { kind: 'alias', rv: loopValue(r.ix.of, { k: 'loc', i, lvl: E.fb.level, t: INT }, nine, { BIT, BOOL, INT, fold }), lv: null, t: r.ix.of });
  }
  const LE = { ...E, sc, loops: [...(E.loops ?? []), { fb: E.fb, i, from: r.from, to: r.to }] };   // (its variable's values: elab-length.js rangeOf)
  const span = E.lang === 'vhdl' && (r.from.k !== 'c' || r.to.k !== 'c') ? loopSpan(E, r.from, r.to, r.down) : null;
  return { k: 'forrange', var: i, varT: INT, from: r.from, to: r.to, down: r.down, ...(span && { span }), body: bindStmt(LE, s.body, loc), loc, file: E.file, label: s.label };
}

function bindStmt0(E, s, loc) {
  if (s.foreach && refType(E, s.foreach.arr)?.kind === 'assoc') { const a = svClasses(ElabError, loc).assocForeach(E, s); if (a) return bindStmt0(E, a, loc); }   // (an associative array's, #8782)
  switch (s.kind) {
    case 'block': return bindBlockStmt(E, s, loc);
    case 'fork': return bindFork(E, s, loc);
    case 'waitfork': return { k: 'waitfork', loc };
    case 'disablefork': return { k: 'disablefork', loc };
    case 'assign': return bindAssign(E, s, loc);
    case 'if': return E.turn ? bindTurnIf(E, s, loc) : bindIf(E, s, loc);
    case 'case': return bindCase(E, s, loc);
    case 'for': return {
      k: 'for', init: bindStmt(E, s.init, loc), cond: vsize(E, bindExpr(E, s.cond, conditionType(E, s.cond), loc)), step: bindStmt(E, s.step, loc),
      body: bindStmt(E, s.body, loc), loc, file: E.file,
    };
    case 'forrange': return bindForRange(E, s, loc);
    // (file: a loop's own, a package's, for the error past the budget of iterations, #3525)
    case 'while': return { k: 'while', cond: vsize(E, bindExpr(E, s.cond, conditionType(E, s.cond), loc)), body: bindStmt(E, s.body, loc), loc, file: E.file, label: s.label };
    case 'repeat': return { k: 'repeat', count: vsize(E, bindExpr(E, s.count, null, loc)), body: bindStmt(E, s.body, loc), loc, file: E.file };
    case 'forever': {
      const body = bindStmt(E, s.body, loc);
      // (a VHDL `loop` may iterate without waiting: it ends with exit; only the iteration count is limited)
      // (or ends: break, return, disable, #8665; a built-in method's may wait, a mailbox's get: an iteration that does
      // not is no error, the step budget bounds it)
      return { k: 'forever', body, hasWait: E.lang === 'vhdl' || containsKind(body, ['delay', 'event', 'wait', 'task', 'fork', 'waitfork', 'exit', 'ret', 'disable', 'svtask']), loc, file: E.file, label: s.label };
    }
    case 'exit': case 'next': return { k: s.kind, c: s.cond ? bindExpr(E, s.cond, conditionType(E, s.cond), loc) : null, loc, label: s.label };
    // the return type is the expected type of aggregates and of character / enumeration literals
    case 'return': return bindReturn(E, s, loc);
    case 'null': return { k: 'null', loc };
    case 'cycles': return svClasses(ElabError, loc).cyclesNode(E, s, loc, bindStmt);   // (##n, #8836)
    case 'cgsample': case 'cgtick': return svClasses(ElabError, loc).bindCoverStmt(E, s, loc);   // (a covergroup's, #8829)
    // (void'(f(…)): its value computed and dropped, an if with nothing in it, #8821)
    case 'void': return { k: 'if', c: bindExpr(E, s.e, null, loc), then: { k: 'null', loc }, else: null, loc };
    case 'delay': return { k: 'delay', amount: vsize(E, bindExpr(E, s.amount, null, loc)), unit: E.timeUnit, prec: E.timePrec, stmt: s.stmt ? bindStmt(E, s.stmt, loc) : null, loc };
    case 'disable': return bindDisable(E, s, loc);
    case 'event': return bindEventStmt(E, s, loc);
    case 'wait': {
      const until = s.until ? vsize(E, bindExpr(E, s.until, conditionType(E, s.until), loc)) : null;
      let triggers = [];
      if (s.on) triggers = s.on.flatMap(x => bindTrigger(E, x, 'any', loc));
      else if (until) triggers = [...partTriggers(triggersOfReads(until), until), ...(containsKind(until, ['svc']) ? svClasses(ElabError, loc).vifTriggers(until, 'any') ?? [] : []), ...locTriggers(E, until)];   // (a virtual interface's signals too, #8836; a local's, #8895)
      // (not a constant's: wait (0) waits for ever, on purpose, UVM's, #8665)
      if (until && !s.on && !triggers.length && !s.for && !isConstNode(until)) diag(E, 'wait until condition does not depend on any signal', loc, 'warning');
      return { k: 'wait', until, triggers, forT: s.for ? vsize(E, bindExpr(E, s.for, null, loc)) : null, level: !!s.level, loc, ...(triggers.some(t => t.dyn) ? { dyn: true } : {}) };
    }
    case 'call': return bindCallStmt(E, s, loc);
    case 'report': return { k: 'report', msg: bindExpr(E, s.message, null, loc), sev: s.severity || 'note', loc };
    case 'assert': return {
      k: 'assert', c: vsize(E, bindExpr(E, s.cond, conditionType(E, s.cond), loc)), msg: s.message ? bindExpr(E, s.message, null, loc) : null,
      sev: s.severity || 'error', loc, ...(s.form === 'assume' ? { form: 'assume' } : {}), ...(s.quiet ? { quiet: true } : {}),
    };
  }
  throw new ElabError(`unsupported statement '${s.kind}'`, loc);
}

export const cI = n => ({ k: 'c', val: V.fromInt(n), t: INT });

// VHDL signal assignment: driver semantics (inertial / transport / reject, waveform elements).
export function vhdlMech(E, s) {
  const m = { vh: true, mech: s.mech === 'transport' ? 'transport' : 'inertial' };
  if (s.mech && s.mech.reject) m.reject = bindExpr(E, s.mech.reject, null, s.loc);
  if (s.waveCont) m.cont = true;
  return m;
}

function evalRangeDyn(E, r, loc) {
  r = openRange(E, r);
  if (r.of) {
    const own = E.lang === 'vhdl' && !(r.of.op === 'ref' && E.sc.lookup(r.of.name)?.kind === 'type') && !(r.of.name && stdTypeName(r.of.name)) && ownRange(bindExpr(E, r.of, null, loc), r.reverse);
    if (own) return own;   // (a parameter's of a run-time length, #10694)
    const er = evalRange(E, r);
    return { from: cI(er.left), to: cI(er.right), down: er.desc, ix: er.ix };
  }
  const as = boundType(E, r.left, r.right, markType(E, r), loc), from = bindExpr(E, r.left, as, loc), to = bindExpr(E, r.right, as, loc);
  let down = r.dir === 'downto';
  if (!r.dir && from.k === 'c' && to.k === 'c') down = V.toNum(from.val) > V.toNum(to.val);
  return { from, to, down, ix: as?.of ? as : enumOf(from.t) };
}

// True if a Verilog name (dotted or not) starts with a scope: the module itself or a module above
// it, an instance in this module, or a named / generate block of it ($dumpvars arguments)
function isScopeName(E, name) {
  const first = String(name).split('.')[0].replace(/\[.*\]$/, '');
  for (let i = E.inst; i; i = i.parent) if (i.module === first || i.name === first) return true;
  if (E.sc.lookup(first)?.kind === 'gen' || E.sc.lookup(first)?.kind === 'genarr') return true;
  const insts = new Set();
  walkItems(E.inst?.mod?.items, it => { if (it.kind === 'instance') insts.add(it.name); });
  return insts.has(first);
}

export function bindCallStmt(E, s, loc) {
  // (C #(T)::f(…); and f().g();, #8665: a specialization's static method, a method of a call's result)
  if (s.spec) return bindCallStmt(...svClasses(ElabError, loc).specScope(E, s, loc), loc);
  // (a SystemVerilog string's method, #8782: s.itoa(n) assigns s; s.len() alone, a value, refused; a method of a
  // call's result or of an element's, f().g(); and m[a].delete(k);, #8665)
  const sm = s.recv ? recvMethod(E, s.recv, s.name, s.args, loc)
    : E.lang === 'verilog' && !E.sc.lookup(s.name) ? svMethod(E, s.name, s.args || [], loc, s.path, s.with) : null;
  // (a class's method through a handle, #8804: its call, the object's class's when it is virtual)
  if (sm?.method) return sm.call(true);
  if (s.name === '$cast') return svClasses(ElabError, loc).castNode(E, s.args, loc, true);   // (a class handle's, #8804)
  if (THIS_CALLS.has(s.name) && !E.sc.lookup(s.name) && E.sc.lookup('this')) return thisCall(E, s.name, s.args || [], loc, true, s.with);   // (#8821)
  if (s.name === 'std::randomize') return svClasses(ElabError, loc).stdRandomizeNode(E, s.args || [], s.with, loc, true);
  // (a queue's pop alone: the queue without its element, sm.stmt)
  if (sm && !sm.assign && !sm.stmt) throw new ElabError(`${sm.node.k === 'svq' ? ({ assoc: 'an associative array' }[sm.node.args[0].t.kind] ?? (sm.node.args[0].t.dyn ? 'a dynamic array' : 'a queue')) : 'a string'}'s ${s.name.slice(s.name.lastIndexOf('.') + 1)}() gives a value: use it in an expression`, loc);
  if (sm) return assignTo(E, sm.lv, sm.stmt ?? sm.node, false, loc);   // (the element of an associative array through its keys, #8665)
  if (E.lang === 'verilog' && (s.path || s.name.includes('.')) && !E.sc.lookup(s.name)) {
    // a task of another scope: top.t(x), blk.t(x)
    const r = hierResolve(E, s.name, s.path, loc);
    if (r?.entry?.kind === 'func') {
      const alias = `\u0000${s.name}`;
      const sc = new Scope(E.sc);
      sc.def(alias, r.entry);
      return bindCallStmt({ ...E, sc }, { ...s, name: alias, path: null }, loc);
    }
    throw notDeclared(s.name, loc);
  }
  const sub = E.sc.lookup(s.name);
  if (sub?.kind === 'subalias') return bindCallStmt(E, { ...s, name: sub.target }, loc);
  const name = s.name;
  const sysName = name[0] === '$' ? name : (['finish', 'stop'].includes(name.toLowerCase()) ? name.toLowerCase() : null);
  if (name === '$__dpi') return svClasses(ElabError, loc).dpiCall(E, s, loc, true);   // (a void imported function's body, #8852)
  if (sysName && !(name[0] !== '$' && E.sc.lookup(name))) {
    // $dumpvars(levels, tb_top, dut, …): an argument may name a scope (the module, an instance, a
    // named or generate block) rather than a value (#12); the VCD tasks only note it
    const scopeArgs = /^\$(dumpvars|dumpports|printtimescale)$/.test(sysName);
    const args = s.args.map(a => {
      if (a.op === 'str') return { k: 'str', value: a.value, t: STR };
      if (scopeArgs && a.op === 'ref') {
        try { return bindExpr(E, a, null, loc); } catch (e) {
          if (!(e instanceof ElabError) || !isScopeName(E, a.name)) throw e;
          return { k: 'str', value: a.name, t: STR, scope: true };
        }
      }
      return bindExpr(E, a, null, loc);
    });
    if (/^\$(monitor|display[bho]?|write[bho]?|strobe|fdisplay|fwrite|fstrobe|sformat|swrite)$/.test(sysName)) args.forEach(a => { if (a.k !== 'str' && E.lang === 'verilog') ctxSize(a, a.t.w); });
    if ((sysName === '$readmemh' || sysName === '$readmemb') && args[1]) {
      const L = bindLvalue(E, s.args[1], loc);
      return { k: 'sys', name: sysName, args: [args[0], L], loc };
    }
    return { k: 'sys', name: sysName, args, loc };
  }
  let entry = s.pkg ? packageScope(E.ctx, s.pkg, E.file, loc, E)?.lookup(name) : lookupScoped(E, name, loc);   // (p::t(), T::t(), #8665)
  if (entry?.method) return svClasses(ElabError, loc).callNode(E, bindExpr(E, { op: 'ref', name: 'this' }, null, loc), entry.mname, s.args, loc, true);   // (a class's method in another, #8804)
  if (entry && entry.kind === 'func') entry = pickOverload(E, entry, s.args, loc);
  if (!entry || entry.kind !== 'func') {
    if (E.lang === 'vhdl' && !s.pkg && TEXTIO_PROCS.has(name)) return bindTextio(E, name, s.args, loc);
    if (E.lang === 'vhdl' && !s.pkg && ['file_open', 'file_close'].includes(name)) {
      diag(E, `procedure '${name}' (textio) is not supported`, loc, 'warning');
      return { k: 'null', loc };
    }
    throw new ElabError(`task/procedure '${name}' is not declared`, loc);
  }
  const decl = entry.decl;
  // one actual per formal, in order: named association (f => a) and default values (VHDL)
  const acts = new Array(Math.max(decl.params.length, s.args.length)).fill(null);
  s.args.forEach((a, k) => {
    if (a && a.named !== undefined) {
      const i = decl.params.findIndex(p => p.name === a.named);
      if (i < 0) throw new ElabError(`'${name}' has no parameter '${a.named}'`, loc);
      if (acts[i]) throw new ElabError(`parameter '${a.named}' of '${name}' is given twice`, loc);
      acts[i] = a.value;
    } else acts[k] = a;
  });
  decl.params.forEach((p, k) => {
    if (!acts[k] && p.default && p.dir !== 'out') acts[k] = paramDefault(E, entry, k, acts[0], loc);
    if (!acts[k]) throw new ElabError(`missing argument '${p.name}' in call to '${name}'`, loc);
  });
  s = { ...s, args: acts };
  const args = s.args.map((a, k) => {
    const p = decl.params[k];
    if (!p) throw new ElabError(`too many arguments for '${name}'`, loc);
    if (p.dir === 'out') return null;
    return openBounds(entry, k, textActual(E, bindExpr(E, a, aggregateParamType(entry, k, a, E), loc), a, p.type, loc), a);   // an aggregate: its parameter's type (#4411)
  });
  // VHDL `signal` parameters refer to the actual signal (assignments inside the procedure drive
  // it at once, across waits), instead of being copied in and out
  const hasLoc = n => { let found = false; walk(n, x => { if (x.k === 'loc') found = true; }); return found; };
  let sigActuals = null;
  if (E.lang === 'vhdl') {
    s.args.forEach((a, k) => {
      const p = decl.params[k];
      if (!p || String(p.class || '').toLowerCase() !== 'signal') return;
      const actual = a;
      const rv = bindExpr(E, actual, null, loc);
      const lv = p.dir !== 'in' ? bindLvalue(E, actual, loc) : null;
      if (hasLoc(rv) || (lv && hasLoc(lv))) return;     // actual uses process variables: copy semantics
      (sigActuals ||= [])[k] = { rv, lv };
    });
  }
  checkCallNesting(E, loc);
  const actuals = s.args.map((a, k) => args[k] || bindLvalue(E, a, loc));
  if (E.lang === 'vhdl' && args.some((a, k) => a && !sigActuals?.[k] && hasLength(a))) {   // (an actual of a run-time length, #10694)
    const bound = bindLengths(E, actuals, as => boundFunction(entry, as, loc, sigActuals), k => !sigActuals?.[k] && openParam(entry)(k), entry.E.ctx.design.diags);
    const one = ({ fn, args: as }) => taskNode(E, s, decl, fn, as.map((a, k) => (k < args.length && !args[k] ? null : a)), sigActuals, loc);
    return bound.lengths ? chooseCall(bound, one, loc) : one(bound);
  }
  return taskNode(E, s, decl, boundFunction(entry, actuals, loc, sigActuals), args, sigActuals, loc);
}

// the call of the procedure or task fn, bound for its actuals
function taskNode(E, s, decl, fn, args, sigActuals, loc) {
  const outTargets = s.args.map((a, k) => (decl.params[k] && decl.params[k].dir !== 'in' && !sigActuals?.[k] ? bindLvalue(E, a, loc) : null));
  if (sigActuals) args.forEach((_, k) => { if (sigActuals[k]) args[k] = null; });
  args.forEach((a, k) => { if (a) args[k] = turnTo(a, fn.params[k]?.t); });
  // (a string literal for a parameter that is not a string, byte sep = "." given "-": the vector of its characters, as in
  // an expression's call, #9101)
  if (E.lang === 'verilog') args.forEach((a, k) => {
    if (!a || !fn.params[k] || fn.params[k].t.kind === 'str') return;
    ctxSize(args[k] = strVec(E, a), fn.params[k].t.w || a.t.w);   // (sized by its parameter, as a function's, #9285)
  });
  // (an out string given a slice of bounds known as it runs, #12182: its length and its bounds are the slice's)
  outTargets.forEach((a, k) => { if (a && !args[k] && fn.params[k]?.t?.open) args[k] = a; });
  const node = { k: 'task', fn, args, outTargets, loc, file: E.file };
  // signals passed to `signal` parameters of mode in / inout are read by the call
  if (sigActuals) node.sigReads = sigActuals.flatMap((a, k) => (a && decl.params[k].dir !== 'out' ? [a.rv] : []));
  return node;
}

export function bindTrigger(E, expr, edge, loc) {
  const n = bindExpr(E, expr, null, loc);
  if (n.k === 'sig') return [{ sig: n.sig, edge, pos: null }];   // pos null: the whole signal
  if (n.k === 'svc' && (n.op === 'cbref' || n.op === 'vifcb')) return svClasses(ElabError, loc).clockingTriggers(n, edge, loc);   // (@(cb), #8836)
  // (a virtual interface's signal, #8836: the one it has when it waits)
  const bit = n.k === 'bit' && n.index.k === 'c' && n.base.k === 'svc' && n.base.op === 'vifsig';
  if ((n.k === 'svc' && n.op === 'vifsig') || bit) return svClasses(ElabError, loc).vifTriggers(bit ? n.base : n, edge, bit ? bitpos(n.base.t, V.toNum(n.index.val)) : null);
  if (n.k === 'bit' && n.base.k === 'sig' && n.index.k === 'c') return [{ sig: n.base.sig, edge, pos: bitpos(n.base.t, V.toNum(n.index.val)) }];
  // (a block's or a task's local variable, #8895: its frame's, known when the wait starts)
  if (E.lang !== 'vhdl' && n.k === 'loc') return [{ dyn: n, edge, pos: null }];
  if (E.lang !== 'vhdl' && n.k === 'bit' && n.base.k === 'loc' && n.index.k === 'c') return [{ dyn: n.base, edge, pos: bitpos(n.base.t, V.toNum(n.index.val)) }];
  // (a class's event, @h.e, #8665: the object's event when it waits)
  if (n.k === 'svc' && n.op === 'prop' && n.t.event) return [{ dyn: { k: 'svc', op: 'evref', a: n }, edge: 'any', pos: null }];
  const reads = readsOf(n);
  if (edge !== 'any') diag(E, 'edge on a complex expression: treated as any change', loc, 'warning');
  return [...partTriggers([...reads].map(sig => ({ sig, edge: 'any', pos: null })), n), ...locTriggers(E, n)];
}

// The triggers of the local variables expression n reads (Verilog's, #8895), each any change.
function locTriggers(E, n) {
  if (E.lang === 'vhdl') return [];
  const seen = new Map();
  const evs = [];   // (a class's event's h.e.triggered, wait (h.e.triggered); a property's, wait (q.size() != 0), #8665)
  walk(n, x => {
    if (x.k === 'loc' && !x.loop) seen.set(`${x.up ?? ''}.${x.i}`, x);
    if (x.k === 'svc' && x.op === 'evtrd') evs.push({ dyn: { k: 'svc', op: 'evref', a: x.a }, edge: 'any', pos: null });
    if (x.k === 'svc' && (x.op === 'prop' || x.op === 'sprop') && !x.t.event) evs.push({ dyn: { k: 'svc', op: 'propw', a: x }, edge: 'any', pos: null });
  });
  return [...[...seen.values()].map(x => ({ dyn: x, edge: 'any', pos: null })), ...evs];
}

/** The target of a write to the value that node n reads (a hierarchical name's, q[0].n): an element read of a queue, of a
 *  dynamic or of an associative array (sv-queue.js's get and aget) made the element written, k its key's (#10467). */
export function writeTarget(n) {
  if (n.k === 'svq' && (n.op === 'get' || n.op === 'aget')) return { k: 'elem', base: writeTarget(n.args[0]), index: n.args[1], t: n.t, ...(n.op === 'aget' ? { dflt: n.dflt } : {}) };
  const base = n.base && writeTarget(n.base);
  return base === n.base ? n : { ...n, base };
}

// ---------------- an associative array's element assigned (#8782, #8665; here, not in sv-queue.js: every Verilog
// assignment asks, its queues loaded with the classes, #9074)
// the type of target L when it is an element of an associative array by name, through its keys (m[a], m[a][b]: each
// level an associative array's), or null for another target
// the type of reference L: its name's, or h.m's (an object's array, h.succ[k] = 1, #8665), null for none
export function refType(E, L) {
  const t = L.path ? null : E.sc.lookup(L.name)?.t;
  if (t || (!L.path && !L.name?.includes('.'))) return t ?? null;
  try { return bindExpr(E, L, null, L.loc).t; } catch (e) { if (e instanceof ElabError) return null; throw e; }
}
export function assocTarget(E, L) {
  const keys = [];
  for (; L.op === 'index'; L = L.base) keys.push(L);
  if (!keys.length || L.op !== 'ref' || L.path) return null;
  let t = refType(E, L);
  for (let k = keys.length; k-- > 0;) { if (t?.kind !== 'assoc') return null; t = t.elem; }
  return t;
}

/** A character of a string as an assignment's target (the parser's e; base: the string's), s[i] = c the only one it is: a
 *  { k: 'chr' } for putChar; refused elsewhere, in a concatenation, a task's output or a part of the character (#11140). */
export function stringChar(E, e, base, index, loc) {
  if (E.charOf !== e) throw new ElabError('a character of a string is assigned on its own, s[i] = c: not here', loc);
  return { k: 'chr', base, index, t: vecT(8) };
}
// s[i] = c of a SystemVerilog string (IEEE 1800-2017 6.16, table 6-9): s = s.putc(i, c), its first character s[0]; out of
// range, or with a 0, s as it was (#11140)
function putChar(E, s, target, loc) {
  if (s.nonblocking || s.delay) throw new ElabError('a character of a string is assigned with =, at once: not with <= nor with a delay', loc);
  const c = bindExpr(E, s.value, target.t, loc);
  ctxSize(c, 8);
  return { k: 'asg', target: target.base, value: { k: 'svs', op: 'putc', args: [bindExpr(E, s.target.base, null, loc), target.index, c], t: STR }, nb: false, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc };
}

/** The assignment m[k] = v (statement s, of an associative array m by name; m[a][b] = v through its keys, #8665), or
 *  null for another target. */
export function assocWrite(E, s, loc) {
  const t = assocTarget(E, s.target);
  return t ? assignTo(E, s.target, bindTo(E, s.value, t, loc), !!s.nonblocking, loc) : null;
}

/** The assignment of value node v to target L (the parser's): an associative array's element by m = m with m[k] = v,
 *  m[a][b] by m = m with m[a] = (m[a] with m[a][b] = v) (a value is never changed in place); another target as it is. */
export function assignTo(E, L, v, nb, loc) {
  while (assocTarget(E, L)) {
    const m = bindExpr(E, L.base, null, loc);
    v = { k: 'svq', op: 'aset', args: [m, bindTo(E, L.index, m.t.key, loc), v], t: m.t };
    L = L.base;
  }
  return { k: 'asg', target: bindLvalue(E, L, loc), value: v, nb, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc };
}

