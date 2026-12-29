// Silinx - what a signal reaches in an elaborated design, assignment by assignment (#11226, core/chip-reset.js): the
// signals and the processes' variables whose value it takes part in, by an assignment's value or by a condition over it. By
// assignment, not by process: a register that only shares a process with another does not depend on it. Isomorphic (no DOM, no Node APIs).
import { eachStmt, targetBits } from './lint.js';

/** The signals and the variables an expression reads: into `out`, a variable as its process's `local(i)`. */
function readsOf(n, local, out) {
  if (!n || typeof n !== 'object') return out;
  if (Array.isArray(n)) { for (const x of n) readsOf(x, local, out); return out; }
  if (n.sig && (n.k === 'sig' || n.k === 'edge' || n.k === 'event')) out.add(n.sig);
  if (n.k === 'loc') { out.add(local(n.i)); return out; }
  for (const [k, x] of Object.entries(n)) if (x && typeof x === 'object' && !['sig', 't', 'fn', 'val', 'loc', 'src'].includes(k)) readsOf(x, local, out);
  return out;
}
function variablesOf(L, local, out) {
  if (L?.k === 'loc') out.push(local(L.i));
  else if (L?.k === 'cat') L.parts.forEach(x => variablesOf(x, local, out));
  else if (L?.base) variablesOf(L.base, local, out);   // (a part of a variable)
  return out;
}

/** What each signal or variable is read for: a function, a signal -> { has(register) }, a register { sig } or { p, i }. */
export function reach(design) {
  const next = new Map(), locals = new Map();
  const local = p => i => { const m = locals.get(p) ?? locals.set(p, new Map()).get(p); return m.get(i) ?? m.set(i, { p, i }).get(i); };
  const edge = (from, to) => { for (const f of from) { const s = next.get(f) ?? next.set(f, new Set()).get(f); for (const t of to) s.add(t); } };
  for (const p of design.procs) {
    const of = local(p), said = new Set();
    eachStmt(p.body, (s, conds) => {
      if (s.k !== 'asg') return;
      const to = [...targetBits(s.target).map(x => x.sig), ...variablesOf(s.target, of, [])];
      to.forEach(t => said.add(t));
      edge(readsOf([s.value, s.target, conds], of, new Set()), to);
    });
    const rest = [...p.writes || []].filter(s => !said.has(s));   // (a task's, a model's: of all it reads)
    if (rest.length) edge(p.reads || [], rest);
  }
  return sig => {
    const to = new Set([sig]);
    for (const x of to) for (const y of next.get(x) || []) to.add(y);
    return { has: r => to.has(r.sig ?? locals.get(r.p)?.get(r.i)) };
  };
}
