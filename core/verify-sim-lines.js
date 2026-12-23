// How Verify Assertions reads the lines between translate_off and translate_on (#9837): as synthesis does, without them,
// unless they give the module an assertion, an assumption or a liveness property (written there, or a checker's instance,
// a macro's): then the sources whole, those being ones to prove too. What else those lines hold is the simulation's: a
// process there that drives what the design outside them drives or reads is left out (a flip-flop's held controls,
// #9692), as in what is built; and where they change the design itself (a constant shortened, a macro defined), a
// warning says that the proof is of the simulation's design. Isomorphic module.
//
//   const { lib, uut, read, warnings } = assertionDesign(sources, top)   lib: compile's; uut: moduleOf's; read: the
//      sources as they were read
import { compile } from './compile.js';
import { primitiveSources } from './unisim.js';
import { synthesisSkips, synthesisSources } from './translate-off.js';
import { moduleOf } from './verify.js';
import { countAssertions } from './verify-assert.js';

const pathOf = p => p.inst?.path ?? '';
const fileOf = p => p.file || p.inst?.file;
const asserting = p => { const n = countAssertions({ procs: [p] }); return n.asserts + n.assumes > 0; };

// a liveness property's signal (core/verify-live.js), numbered through the design
const LIVE = /silinx\$live\d+/, NUMBERED = /(silinx\$[a-z]+)\d+/;   // (and its registers')
/** What there is to prove or to assume in a design: its assertions, assumptions and liveness properties. */
const claims = (design) => { const n = countAssertions(design); return n.asserts + n.assumes + design.signals.filter(s => LIVE.test(s.path)).length; };

// what a node of a process has that says nothing of the logic (where it is, which number it has), or leads out of it
const NO_LOGIC = new Set(['inst', 'loc', 'file', 'id', 'proc', 'parent', 'name', 'timeUnit', 'reads', 'writes']);

/** The logic of processes `procs`, and of the `ports`, as text: equal for two elaborations of the same design. */
function logicOf(procs, ports = []) {
  const seen = new Map(), out = [];
  const walk = (x) => {
    if (x === null || typeof x !== 'object') { out.push(typeof x === 'function' ? 'f' : `${typeof x}:${String(x)}`); return; }
    if (seen.has(x)) { out.push(`#${seen.get(x)}`); return; }
    seen.set(x, seen.size);
    if (Array.isArray(x) || x instanceof Set) { out.push('['); for (const y of x) walk(y); out.push(']'); return; }
    if (x instanceof Map) { out.push('{'); for (const [k, y] of x) { walk(k); walk(y); } out.push('}'); return; }
    // (a signal: its path, type and initial value, not the simulator's state)
    if ('waiters' in x) { out.push(`signal ${x.path.replace(NUMBERED, '$1')}`); walk(x.t); walk(x.init); return; }
    out.push('{');
    for (const k of Object.keys(x)) if (!NO_LOGIC.has(k) && x[k] !== undefined) { out.push(k); walk(x[k]); }
    out.push('}');
  };
  for (const p of ports) { out.push(p.name, String(p.dir)); walk(p.sig); }
  for (const p of procs) { out.push(pathOf(p), p.kind, String(p.mode)); walk(p.triggers); walk(p.body); }
  return out.join(' ');
}

/** The design of the sources whole, `built` the one without their simulation-only lines: { design, warnings }. */
function simulationLines(design, sources, built) {
  const skips = new Map(sources.map(s => [s.path, synthesisSkips(s.text)]));
  // the simulation's processes: those lines', and those of an instance that only they make
  const paths = new Set(built.procs.map(pathOf));
  const sim = new Set(design.procs.filter(p => skips.get(fileOf(p))?.(p.loc?.line) || !paths.has(pathOf(p))));
  const outside = design.procs.filter(p => !sim.has(p));
  const theirs = new Set();   // the signals the design outside those lines drives (an initial value apart) or reads
  for (const p of outside) for (const s of [...(p.mode === 'initial' ? [] : p.writes || []), ...(p.reads || [])]) theirs.add(s);
  const reaches = p => sim.has(p) && [...(p.writes || [])].some(s => theirs.has(s));
  const kept = design.procs.filter(p => reaches(p) && asserting(p));
  const warnings = [];
  if (kept.length || logicOf(outside, design.top.ports) !== logicOf(built.procs, built.top.ports)) {
    // (where: the files whose own logic they change, else, a macro of one file read in another, every file with such lines)
    const lines = new Map(sources.map(s => [s.path, String(s.text ?? '').split('\n').findIndex((l, i) => skips.get(s.path)(i + 1)) + 1]).filter(([, l]) => l));
    const of = (procs, f) => logicOf(procs.filter(p => fileOf(p) === f));
    const changed = [...lines.keys()].filter(f => kept.some(p => fileOf(p) === f) || of(outside, f) !== of(built.procs, f));
    const where = (changed.length ? changed : [...lines.keys()]).map(f => `${f} from line ${lines.get(f)}`).join(', ');
    warnings.push(`the proof read simulation-only lines (synthesis translate_off) that change the design: ${where}. Write the assertions outside them to prove the design that is built`);
  }
  return { design: { ...design, procs: design.procs.filter(p => !reaches(p) || asserting(p)) }, warnings };
}

/** The module `top` of the sources as Verify Assertions proves it (see the header). */
export function assertionDesign(sources, top) {
  const of = (read) => {
    const lib = compile([...primitiveSources(read), ...read]);
    const uut = lib.errors.some(e => e.severity === 'error') ? { error: 'the sources have errors' } : moduleOf(lib, top, 'the module');
    return { lib, uut, read, warnings: [] };
  };
  const read = synthesisSources(sources), built = of(read);
  if (read.every((s, i) => s === sources[i])) return built;
  const whole = of(sources);
  // (the sources whole with errors: as synthesis reads them)
  if (whole.uut.error) return built;
  // (a module that only those lines have, a checker around the design: its file whole, the others as synthesis reads them)
  const { unit } = whole.uut;
  if (![...built.lib.modules.values()].some(m => m.kind !== 'package' && m.name === unit.name)) return of(sources.map((s, i) => (s.path === unit.file ? s : read[i])));
  if (built.uut.error) return built;
  if (claims(whole.uut.design) <= claims(built.uut.design)) return built;
  const { design, warnings } = simulationLines(whole.uut.design, sources, built.uut.design);
  return { ...whole, uut: { ...whole.uut, design }, warnings };
}
