// Silinx - what drives each signal of a VHDL module, put in the forms that every Verilog tool builds (#11671; core/translate-to-verilog.js).
// A process that reads no signal runs once, at the start: constants given to signals, or to parts of constant bounds, are an assign each; any
// other is an initial block that fills the whole of a reg of its own first, the signal assigned from it. XST for the Spartan-3E loses the value
// of an initial on an output, that of one that gives a part of a reg, and a reg given by an initial and an always. A signal given by an assign,
// or by an instance's output, and by a process too has the process's bits from a reg of its own: Verilog takes no reg with either. Isomorphic ES module.
import { atLine, cannot, intOf, targetName, walk } from './translate-util.js';
import { exprText } from './elaborate.js';
import { signalsRead } from './translate-reads.js';
import { assignedFirst, freeName } from './translate-starts.js';

const lit = n => ({ op: 'int', value: String(n) });
// the target t, of the reg `name` in place of its signal
const of = (t, name) => (t.op === 'ref' || t.op === 'apply' ? { ...t, name } : { ...t, base: of(t.base, name) });

// every item of the module, with whether it is in a for generate (a loop: an elsif chain is thousands long, #3500)
function itemsOf(mod) {
  const out = [], stack = [...(mod.items || [])].reverse().map(it => [it, false]);
  while (stack.length) {
    const [it, repeated] = stack.pop(), inside = repeated || it.kind === 'generate_for';
    out.push([it, repeated]);
    for (const k of ['else', 'then', 'items']) for (const x of [...(it[k] || [])].reverse()) stack.push([x, inside]);
  }
  return out;
}

// the part of its signal that a target gives, by its first index: { node, whole } , { node, lo, hi } (literals), { node, key } (constants), or
// { fixed: false } where a variable of the process or of a loop has it
function partOf(target, changes) {
  let node = target, fixed = true;
  walk(target, n => { if (n !== target && (n.op === 'ref' || n.op === 'apply') && changes.has(n.name) && n.name !== targetName(target)) fixed = false; });
  if (!fixed) return { fixed };
  while (node.base && node.base.op !== 'ref') node = node.base;
  if (node.op === 'ref') return { fixed, node, whole: true };
  const ends = node.op === 'slice' ? [node.left, node.right] : [node.op === 'apply' ? node.args[0] : node.index], at = ends.map(intOf);
  return at.includes(null) || at.includes(undefined) ? { fixed, node, key: ends.map(e => exprText(e)).join(':') } : { fixed, node, lo: Math.min(...at), hi: Math.max(...at) };
}
const literal = p => p.lo !== undefined;
// whether no two of a process's parts of one signal share a bit, as far as it is known
const apart = parts => parts.length === 1 || (parts.every(literal) && [...parts].sort((a, b) => a.lo - b.lo).every((p, i, all) => !i || p.lo > all[i - 1].hi));
// what the Map m has for k, a list, with x at its end
const add = (m, k, x) => { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); };
// the runs of literals that the parts make together
function runsOf(parts) {
  const runs = [];
  for (const p of [...parts].sort((a, b) => a.lo - b.lo)) {
    const last = runs.at(-1);
    if (last && p.lo <= last.hi + 1) last.hi = Math.max(last.hi, p.hi); else runs.push({ lo: p.lo, hi: p.hi });
  }
  return runs;
}

/** The drivers of the module cx.mod's signals: { plain: the processes that are an assign for each of their statements, once: those that are an
 *  initial block, own: Map(process -> { decls, assigns }: its regs and what is assigned from them), noStart: the signals and ports whose initial
 *  value is given there }. The targets of a process with a reg of its own become the reg's. resolve(type): core/translate-to-verilog.js's;
 *  portsOf(instance): the ports of what it is of, [{ name, dir }]. */
export function driversOf(cx, resolve, portsOf) {
  const { mod } = cx, items = itemsOf(mod), signals = new Map((mod.ports || []).map(p => [p.name, { type: p.type, init: p.dir === 'in' ? null : p.default, port: true }]));
  const declare = decls => { for (const d of decls || []) if (d.kind === 'signal') signals.set(d.name, { type: d.type, init: d.init }); };
  declare(mod.decls);
  const local = new Set();   // (declared in a generate: one in each of its turns)
  for (const [it] of items) if (it.kind !== 'process') { declare(it.decls); for (const d of it.decls || []) local.add(d.name); }
  const readable = new Map([...signals.keys()].map(n => [n, { kind: 'signal' }])), writers = new Map(), once = new Set(), plain = new Set();
  const byItem = new Map();   // (what each process gives: [name, writer])
  const wrote = (name, w) => { if (signals.has(name)) { add(writers, name, w); if (w.it.kind === 'process') add(byItem, w.it, [name, w]); } };
  for (const [it, repeated] of items) {
    if (it.kind === 'assign') wrote(targetName(it.target), { it, delay: !!it.delay, parts: it.delay ? [] : [partOf(it.target, signals)] });
    if (it.kind === 'instance') {
      const gives = new Set(portsOf(it).filter(p => p.dir !== 'in').map(p => p.name.toLowerCase()));
      for (const c of it.conns || []) if (c.expr && gives.has(String(c.port).toLowerCase())) wrote(targetName(c.expr), { it, parts: [partOf(c.expr, signals)] });
    }
    if (it.kind !== 'process') continue;
    const own = new Set((it.decls || []).map(d => d.name)), loops = new Set(), given = new Map();
    const changes = { has: n => signals.has(n) || own.has(n) || loops.has(n) };   // (no copy of the design's signals for each process)
    let waits = false;
    walk(it.body, n => { if (n.kind === 'wait') waits = true; if (n.kind === 'forrange') loops.add(n.var); });
    walk(it.body, n => { if (n.kind === 'assign') { const t = targetName(n.target); if (t && !own.has(t)) add(given, t, partOf(n.target, changes)); } });
    if (it.sens && !waits && !signalsRead({ names: { get: n => (own.has(n) ? undefined : readable.get(n)) } }, it.body).size) once.add(it);
    for (const [name, parts] of given) wrote(name, { it, repeated: repeated && !local.has(name), parts });
  }
  const covered = name => {
    const parts = writers.get(name).flatMap(w => w.parts), r = resolve(signals.get(name).type).range, ends = r ? [intOf(r.left), intOf(r.right)] : [];
    if (parts.some(p => p.whole)) return true;
    const runs = parts.every(literal) ? runsOf(parts) : [];
    return runs.length === 1 && ends.length === 2 && runs[0].lo === Math.min(...ends) && runs[0].hi === Math.max(...ends);
  };
  for (const it of once) {
    const simple = !it.decls?.length && it.body.length && it.body.every(s => s.kind === 'assign' && s.nonblocking && !s.delay);
    // (one alone that leaves bits at their initial value is a block that starts with it)
    if (simple && (byItem.get(it) ?? []).every(([name, { parts }]) => parts.every(p => p.fixed) && apart(parts) && (writers.get(name).length > 1 || !signals.get(name).init || covered(name)))) plain.add(it);
  }
  for (const it of plain) once.delete(it);
  const out = { plain, once, own: new Map(), noStart: new Set() };
  for (const [name, ws] of writers) if (!ws.some(w => w.delay)) driversOfOne(cx, name, ws, signals.get(name), out, { covered, resolve });
  return out;
}

function driversOfOne(cx, name, ws, signal, out, { covered, resolve }) {
  const inBlocks = ws.filter(w => w.it.kind === 'process' && !out.plain.has(w.it)), assigned = ws.length > inBlocks.length, constant = ws.some(w => out.plain.has(w.it) || out.once.has(w.it));
  if (!(inBlocks.length && assigned) && !constant) return;
  const start = (w, to) => {
    if (assignedFirst(w.it, name)) return;
    const R = resolve(signal.type), x = { op: 'lit', bits: 'x', signed: false, sized: true, scalar: true };
    const value = signal.init ?? (R.k === 'vec' ? { op: 'aggregate', items: [{ choices: ['others'], value: x }] } : null);
    if (value) w.it.body.unshift({ kind: 'assign', target: { op: 'ref', name: to }, value, nonblocking: true, delay: null, loc: w.it.loc });
  };
  const several = ws.length > 1 || ws.some(w => w.repeated);
  if (signal.init) {
    if (several && !covered(name)) { atLine(ws[0].it); cannot(`the initial value of '${cx.spell(name)}' (some of its bits may have no other)`, ws[0].it); }
    out.noStart.add(name);
  }
  // (a signal that one block gives is its reg; an output is never)
  if (!assigned && !several && !signal.port) { start(inBlocks[0], name); return; }
  for (const w of inBlocks) {
    if (several && w.parts.some(p => !p.fixed)) cannot(`what a process gives to '${cx.spell(name)}' (which of its bits is not constant, and something else gives it too)`, w.it);
    const reg = freeName(cx, `${cx.spell(name)}_value`), isOnce = out.once.has(w.it), own = out.own.get(w.it) ?? { decls: [], assigns: [] };
    if (isOnce) start(w, reg);
    walk(w.it.body, n => { if (n.kind === 'assign' && targetName(n.target) === name) n.target = of(n.target, reg); });
    own.decls.push({ kind: 'signal', name: reg, type: signal.type, init: isOnce ? null : signal.init, net: 'signal', loc: w.it.loc });
    for (const target of several ? partsGiven(name, w.parts, resolve(signal.type)) : [{ op: 'ref', name }]) own.assigns.push({ kind: 'assign', target, value: of(target, reg), delay: null, loc: w.it.loc });
    out.own.set(w.it, own);
  }
}
// the parts of the signal that a process gives, each once
function partsGiven(name, parts, R) {
  if (parts.some(p => p.whole)) return [{ op: 'ref', name }];
  if (!parts.every(literal)) return [...new Map(parts.map(p => [p.key ?? `${p.lo}:${p.hi}`, p.node])).values()];
  const element = i => ({ op: 'apply', name, args: [lit(i)] });
  return runsOf(parts).flatMap(({ lo, hi }) => {
    if (R.k === 'array') return Array.from({ length: hi - lo + 1 }, (_, k) => element(lo + k));
    if (lo === hi) return [element(lo)];
    const up = R.range?.dir === 'to';
    return [{ op: 'slice', base: { op: 'ref', name }, left: lit(up ? lo : hi), right: lit(up ? hi : lo), dir: up ? 'to' : 'downto' }];
  });
}
