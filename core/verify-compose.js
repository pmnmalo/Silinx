// Silinx - compositional proofs (#8774, #8659 phase 4): a module's assertions proved part by part. Each module it
// instantiates that has assertions of its own is proved alone first (core/verify-assert.js); then the module, every
// instance of a proved one replaced by its contract: its state dropped (its clocked processes; its other logic kept),
// its registers left free (any value at every clock cycle), its assertions taken as assumptions (and its assumptions, what it needs of its inputs, as assertions
// the module must prove). That over-approximates each instance (whatever it really does satisfies its assertions), so a
// proof of the module so is a proof of it whole; a failure may come from the freedom alone: then the module is proved
// whole, as Verify Assertions does, its instances' assertions with it.
//
//   const r = await verifyComposed(sources, { top, depth, timeLimit, run, onLine })
//   r: verifyAssertions' result for the module (abstracted, or whole: whole), and parts: [{ module, instances, status,
//      method | induction }] (each module's own proof), whole (true: the module proved whole, its abstraction failed)
import { verifyAssertions, assertMessages, countAssertions } from './verify-assert.js';
import { compile } from './compile.js';
import { moduleOf, VERIFY_DEPTH } from './verify.js';
import { primitiveSources } from './unisim.js';
import { assertionSources } from './translate-off.js';

// a process's assertions and assumptions; whether it drives anything
const assertsOf = p => countAssertions({ procs: [p] });
const drives = p => (p.writes instanceof Set ? p.writes.size : Array.isArray(p.writes) ? p.writes.length : 0) > 0;
const pathOf = p => p.inst?.path ?? '';
const within = (path, top) => path === top || path.startsWith(`${top}.`);
// a clocked process: an instance's state (its registers), what its contract stands for
// (an edge it waits for, Verilog's always @(posedge clk); or one it tests, VHDL's rising_edge(clk))
const clocked = p => (p.triggers || []).some(t => t.edge === 'pos' || t.edge === 'neg') || hasEdge(p.body);
function hasEdge(x, seen = new Set()) {
  if (!x || typeof x !== 'object' || seen.has(x)) return false;
  seen.add(x);
  if (x.k === 'edge') return true;
  return Object.entries(x).some(([k, v]) => !['t', 'sig', 'fn', 'inst', 'msg'].includes(k) && hasEdge(v, seen));
}

/**
 * The instances of `design` to prove on their own: the outermost ones whose module has assertions (its own or its
 * instances'), by module: Map(module → [instance path]).
 */
export function partsOf(design) {
  const top = design.top?.path ?? 'top';
  const withAsserts = new Set(design.procs.filter(p => pathOf(p) !== top && assertsOf(p).asserts).map(pathOf));
  const insts = new Map();
  for (const p of design.procs) if (pathOf(p) !== top) insts.set(pathOf(p), p.inst);
  // (an instance with assertions below it, and none of its own outer one)
  const chosen = [...insts.keys()].filter(path => [...withAsserts].some(a => within(a, path)))
    .filter((path, _, all) => !all.some(o => o !== path && within(path, o)));
  const out = new Map();
  for (const path of chosen.sort()) {
    const m = insts.get(path)?.module ?? insts.get(path)?.name;
    if (!out.has(m)) out.set(m, []);
    out.get(m).push(path);
  }
  return out;
}

/**
 * The design with each instance of `paths` replaced by its contract: its clocked processes dropped (its registers
 * free), its assertions made assumptions and its assumptions assertions, its other logic kept. null when an
 * instance's assertion also drives a signal (a process of both: kept whole).
 */
export function abstracted(design, paths) {
  const procs = [], free = new Set();
  for (const p of design.procs) {
    if (!paths.some(path => within(pathOf(p), path)) || p.kind === 'glue' || (!clocked(p) && !assertsOf(p).asserts && !assertsOf(p).assumes)) { procs.push(p); continue; }
    if (!assertsOf(p).asserts && !assertsOf(p).assumes) { for (const s of p.writes || []) free.add(s); continue; }
    if (drives(p)) return null;
    procs.push({ ...p, body: swapped(p.body) });
  }
  // (free: what the dropped processes drove, no initial value of its own: any value from the first cycle)
  return { ...design, procs, free };
}

// a process's body, its assertions made assumptions and its assumptions assertions (a copy: the design is not changed)
function swapped(x, seen = new Map()) {
  if (!x || typeof x !== 'object') return x;
  if (seen.has(x)) return seen.get(x);
  if (Array.isArray(x)) { const a = []; seen.set(x, a); x.forEach(v => a.push(swapped(v, seen))); return a; }
  const o = Object.create(Object.getPrototypeOf(x));
  seen.set(x, o);
  for (const [k, v] of Object.entries(x)) o[k] = ['t', 'sig', 'fn', 'c', 'msg', 'inst'].includes(k) ? v : swapped(v, seen);
  if (x.k === 'assert' && x.sev !== 'note') o.form = x.form === 'assume' ? 'assert' : 'assume';
  return o;
}

/** Prove the module's assertions part by part (see the header). */
export async function verifyComposed(sources, { top, depth = VERIFY_DEPTH, timeLimit, run, onLine = () => {} } = {}) {
  const read = assertionSources(sources);   // (as verifyAssertions reads them, #9837)
  const lib = compile([...primitiveSources(read), ...read]);
  const uut = moduleOf(lib, top, 'the module');
  const parts = uut.error ? new Map() : partsOf(uut.design);
  const opts = { depth, timeLimit, run, onLine };
  if (!parts.size) return { ...(await verifyAssertions(sources, { top, ...opts })), parts: [] };
  const done = [];
  for (const [module, instances] of parts) {
    const r = await verifyAssertions(sources, { top: module, ...opts });
    done.push({ module, instances, status: r.status, ...(r.status === 'proved' ? (r.method ? { method: r.method } : { induction: r.induction }) : {}) });
  }
  // (the module's own assertions: none, its instances' only, proved whole with them)
  const top0 = uut.design.top?.path ?? 'top';
  const own = uut.design.procs.filter(p => pathOf(p) === top0).reduce((n, p) => n + assertsOf(p).asserts, 0);
  const proved = own ? done.filter(p => p.status === 'proved').flatMap(p => p.instances) : [];
  const transform = d => (proved.length ? abstracted(d, proved) : null) ?? d;
  const r = await verifyAssertions(sources, { top, ...opts, transform, free: proved.length > 0 });
  if (r.status !== 'failed' || !proved.length) return { ...r, parts: done, abstracted: proved };
  // (the abstraction fails: the module proved whole)
  const w = await verifyAssertions(sources, { top, ...opts });
  return { ...w, parts: done, whole: true };
}

/** The console's messages of a compositional proof: each part's verdict, then the module's (assertMessages'). */
export function composedMessages(r, opts = {}) {
  const M = assertMessages(r, opts);
  if (!r.parts?.length) return M;
  const by = p => `proved ${p.method === 'pdr' ? 'by ABC\'s pdr' : `by induction over ${p.induction} clock cycle(s)`}`;
  const how = p => (p.status !== 'proved' ? `${p.status}: its instances kept whole in '${r.top}'`
    : r.abstracted?.includes(p.instances[0]) ? `${by(p)}: its instances replaced by its assertions` : by(p));
  const lines = [{ text: `Proving '${r.top}' part by part: first the modules it instantiates that have assertions, each alone.`, kind: 'info' },
    ...r.parts.map(p => ({ text: `'${p.module}' (${p.instances.map(i => i.split('.').pop()).join(', ')}): ${how(p)}.`, kind: p.status === 'proved' ? 'ok' : 'warn' })),
    ...(r.whole ? [{ text: `WARNING:Verify - '${r.top}' fails with its instances replaced by their assertions (an instance's assumption not met, or its assertions not saying enough of what it does): proved with the instances whole.`, kind: 'warn' }] : [])];
  M.splice(1, 0, ...lines);
  // (the closing line counts them)
  const more = lines.filter(l => l.kind === 'warn').length, last = M[M.length - 1];
  if (more && last.kind === 'ok') {
    const n = more + +(/with (\d+) warning/.exec(last.text)?.[1] ?? 0);
    last.text = last.text.replace(/ completed successfully.*$/, ` completed successfully with ${n} warning(s)`);
  }
  return M;
}
