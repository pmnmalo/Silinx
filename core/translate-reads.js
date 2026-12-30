// Silinx - what a VHDL statement reads of the design's signals and ports, for the Verilog that waits for a change of them
// (core/translate-to-verilog.js, #11671, #11677), and the signals that are regs. Isomorphic ES module.
import { targetName, walk } from './translate-util.js';
import { walkItems } from './util.js';

const isSignal = (cx, name) => /^(signal|port)$/.test(cx.names.get(name)?.kind);

/** The names of the signals and ports that `node` (a statement, an expression, a list of them) reads: whole or in part (s(1), s(3 downto 0),
 *  r.a), an index of what is assigned too; not what is assigned, a loop's variable of a signal's name, nor what only an attribute asks
 *  of (s'length). */
export function signalsRead(cx, node) {
  const read = new Set(), stack = [[node, new Set()]];
  while (stack.length) {
    const [n, hidden] = stack.pop(), all = xs => { for (let i = xs.length - 1; i >= 0; i--) if (xs[i] && typeof xs[i] === 'object') stack.push([xs[i], hidden]); }, push = (...xs) => all(xs);
    if (!n) continue;
    if (Array.isArray(n)) { all(n); continue; }   // (a case's choices may be 100,000: never as arguments)
    if (n.kind === 'assign') {
      const at = [];   // (what is assigned: its indices alone)
      let t = n.target;
      while (t && t.op !== 'ref' && t.op !== 'apply' && t.base) { at.push(t.left, t.right, t.index); t = t.base; }
      push(t?.op === 'apply' ? t.args : t?.op === 'ref' ? null : t, ...at, n.value);
      continue;
    }
    if (n.kind === 'forrange') { push(n.range); stack.push([n.body, new Set([...hidden, n.var])]); continue; }
    if (n.op === 'attr' && n.attr !== 'event') { push(n.args); continue; }
    if ((n.op === 'ref' || n.op === 'apply') && isSignal(cx, n.name) && !hidden.has(n.name)) read.add(n.name);
    push(...Object.entries(n).map(([k, v]) => (k === 'loc' ? null : v)));
  }
  return read;
}

/** The signals (and variables) that a process, or an assignment with a delay, assigns: Verilog's regs. */
export function assignedInProcesses(mod, { plain }) {
  const regs = new Set();
  // (the generates' items too, walked in a loop: an elsif chain thousands long, #3500)
  walkItems(mod.items, it => {
    if (it.kind === 'assign' && it.delay) regs.add(targetName(it.target));
    if (it.kind === 'process' && !plain.has(it)) walk(it.body, n => { if (n.kind === 'assign') { const t = targetName(n.target); if (t) regs.add(t); } });
  });
  return regs;
}

// The signals and the out ports with an initial value that nothing drives. An instance drives what is connected to it, but for the inputs of a
// module of the design or a component declared here (units: the design's).
function heldAtInitial(mod, units) {
  const known = [...units.filter(u => u.kind === 'module'), ...(mod.components || [])], driven = new Set(), held = [];
  const signals = (decls) => { for (const d of decls || []) if (d.kind === 'signal' && d.init) held.push(d.name); };
  signals(mod.decls);
  for (const p of mod.ports || []) if (p.dir === 'out' && p.default) held.push(p.name);
  walkItems(mod.items, it => {
    signals(it.decls);
    if (it.kind === 'assign') driven.add(targetName(it.target));
    if (it.kind !== 'instance') return;
    const c = known.find(d => d.name === it.module);
    (it.conns || []).forEach((x, i) => { if ((c?.ports?.find((p, k) => (x.port ? p.name === x.port : k === i)))?.dir !== 'in') walk(x.expr, n => { if (n.name) driven.add(n.name); }); });
  });
  return held.filter(n => !driven.has(n));
}

/** Adds to regs the signals with an initial value that nothing drives (a constant one, a ROM), a wire having none (#10243), but those whose value
 *  is given elsewhere (noStart); gives the output ports that are so, each an assign: XST for the Spartan-3E loses an output's value (#11691). */
export function holdInitial(mod, units, noStart, regs) {
  const held = new Set(heldAtInitial(mod, units).filter(n => !noStart.has(n) && !regs.has(n))), idle = (mod.ports || []).filter(p => held.has(p.name));
  for (const p of idle) held.delete(p.name);
  for (const n of held) regs.add(n);
  return idle;
}
