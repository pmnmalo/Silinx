// Verify Assertions and a file with assertions between translate_off and translate_on (#9837): it is read whole (core/
// translate-off.js assertionSources), its assertions there being ones to prove. What else those lines hold is the
// simulation's: a process there that drives what the design outside them drives or reads is left out (a flip-flop's held
// controls, #9692), as in what is built; and where they change the design itself (a constant shortened, a macro defined),
// a warning says that the proof is of the simulation's design. Isomorphic module.
//
//   const { design, warnings } = simulationLines(design, read, () => the design without those lines, or null)
import { synthesisSkips } from './translate-off.js';
import { countAssertions } from './verify-assert.js';

const pathOf = p => p.inst?.path ?? '';
const fileOf = p => p.file || p.inst?.file;
const asserting = p => { const n = countAssertions({ procs: [p] }); return n.asserts + n.assumes > 0; };

// what a node of a process has that says nothing of the logic (where it is, which number it has), or leads out of it
const NO_LOGIC = new Set(['inst', 'loc', 'file', 'id', 'proc', 'parent', 'name', 'timeUnit', 'reads', 'writes']);

/** The logic of processes `procs` and of the ports, as text: equal for two elaborations of the same design. */
function logicOf(design, procs) {
  const seen = new Map(), out = [];
  const walk = (x) => {
    if (x === null || typeof x !== 'object') { out.push(typeof x === 'function' ? 'f' : `${typeof x}:${String(x)}`); return; }
    if (seen.has(x)) { out.push(`#${seen.get(x)}`); return; }
    seen.set(x, seen.size);
    if (Array.isArray(x) || x instanceof Set) { out.push('['); for (const y of x) walk(y); out.push(']'); return; }
    if (x instanceof Map) { out.push('{'); for (const [k, y] of x) { walk(k); walk(y); } out.push('}'); return; }
    // (a signal: its path, type and initial value, not the simulator's state)
    if ('waiters' in x) { out.push(`signal ${x.path}`); walk(x.t); walk(x.init); return; }
    out.push('{');
    for (const k of Object.keys(x)) if (!NO_LOGIC.has(k) && x[k] !== undefined) { out.push(k); walk(x[k]); }
    out.push('}');
  };
  for (const p of design.top.ports) { out.push(p.name, String(p.dir)); walk(p.sig); }
  for (const p of procs) { out.push(pathOf(p), p.kind, String(p.mode)); walk(p.triggers); walk(p.body); }
  return out.join(' ');
}

export function simulationLines(design, read, built) {
  const skips = new Map(read.map(s => [s.path, synthesisSkips(s.text)]));
  // (the design's files read whole: where their first simulation-only line is)
  const used = new Set(design.procs.map(fileOf)), whole = [];
  for (const s of read) {
    const line = used.has(s.path) ? String(s.text ?? '').split('\n').findIndex((l, i) => skips.get(s.path)(i + 1)) + 1 : 0;
    if (line) whole.push(`${s.path} from line ${line}`);
  }
  if (!whole.length) return { design, warnings: [] };
  const b = built();
  // the simulation's processes: those lines', and those of an instance that only they make
  const paths = b && new Set(b.procs.map(pathOf));
  const sim = new Set(design.procs.filter(p => skips.get(fileOf(p))?.(p.loc?.line) || (paths && !paths.has(pathOf(p)))));
  const outside = design.procs.filter(p => !sim.has(p));
  const theirs = new Set();   // the signals the design outside those lines drives (an initial value apart) or reads
  for (const p of outside) for (const s of [...(p.mode === 'initial' ? [] : p.writes || []), ...(p.reads || [])]) theirs.add(s);
  const reaches = p => sim.has(p) && [...(p.writes || [])].some(s => theirs.has(s));
  const changed = !b || design.procs.some(p => reaches(p) && asserting(p)) || logicOf(design, outside) !== logicOf(b, b.procs);
  return {
    design: { ...design, procs: design.procs.filter(p => !reaches(p) || asserting(p)) },
    warnings: changed ? [`the proof read simulation-only lines (synthesis translate_off) that change the design: ${whole.join(', ')}. Write the assertions outside them to prove the design that is built`] : [],
  };
}
