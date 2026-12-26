// Silinx - the compiled simulator and VHDL's weak values (#11184): the engine has 0 and 1 alone, and in a simulation 'H' is not '1', nor 'L' '0', to a
// comparison. A design that gives a signal, a variable or an instance such a value, or compares with one in a way that its level would answer
// otherwise, is the event-driven engine's. What reads a line's level (`s = '1' or s = 'H'`, a case's `when '1' | 'H'`) is not.
import { walk } from '../packages/silinx-hdl/src/bound-walk.js';

const weak = n => n?.k === 'c' && !!n.val?.h;
const level = n => `${n.val.v}/${n.val.x}`;
const same = (a, b) => a.k === b.k && a.k !== 'c' && a.sig === b.sig && a.name === b.name && ['sig', 'loc'].includes(a.k);
// a comparison with a constant, that constant and its other side; null for another node
const equality = n => (n.k !== 'bin' || n.o !== '==' ? null : n.b.k === 'c' ? { c: n.b, x: n.a } : n.a.k === 'c' ? { c: n.a, x: n.b } : null);
const arms = n => (n.k === 'bin' && n.o === '|' ? [...arms(n.a), ...arms(n.b)] : [n]);

/** The place of a weak value of the design that the compiled engine would give another result with: 'file, line N' or its signal's name; null for none. */
export function weakValue(design) {
  const init = design.signals.find(s => (Array.isArray(s.init) ? s.init.some(e => e?.h) : s.init?.h) && !String(s.file ?? '').startsWith('<silinx>/'));
  if (init) return `the initial value of ${init.name}`;
  const bodies = [], seen = new Set(), fine = new Set();
  let at = null;
  const visit = n => {
    if (at) return false;
    if (n.fn?.body && !seen.has(n.fn)) { seen.add(n.fn); bodies.push(n.fn); }
    if (n.k === 'case') for (const { choices } of n.items) for (const c of choices) if (weak(c) && (n.match || choices.some(d => d.k === 'c' && !d.val.h && level(d) === level(c)))) fine.add(c);
    if (n.k === 'bin' && n.match) for (const c of [n.a, n.b]) if (weak(c)) fine.add(c);
    if (n.k === 'bin' && n.o === '|') {
      const eq = arms(n).map(equality).filter(Boolean);
      for (const e of eq) if (weak(e.c) && eq.some(f => !weak(f.c) && level(f.c) === level(e.c) && same(f.x, e.x))) fine.add(e.c);
    }
    if (weak(n) && !fine.has(n)) { at = true; return false; }
    return true;
  };
  for (const p of design.procs) {
    if (p.lang !== 'vhdl' || String(p.file ?? '').startsWith('<silinx>/') || String(p.inst?.mod?.file ?? '').startsWith('<silinx>/')) continue;
    bodies.push(p);
    while (bodies.length && !at) { const b = bodies.pop(); walk(b.body, visit); }
    if (at) return `${p.file}, line ${p.loc?.line}`;
  }
  return null;
}
