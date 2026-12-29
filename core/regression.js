// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The regression (#8704, the verification roadmap's phase 3, #8659): every check of a project in one run, its
// verification plan's (core/verification-plan.js: each item's test bench, a random one for each of its seeds, or its
// proof) and every other test bench of the project, with a report of what passes, fails, does not finish or cannot run,
// each check's coverage (core/coverage.js), and each plan item's verdict: done or not, and why. Isomorphic: the MCP's
// regression (server/mcp-regression.js) and the interface's give it the simulation's sources and their proofs' runner
// (Verify's, the same functions as the verify tool and the processes).
//
//   benchesOf(lib, isSim)            the project's test benches: its simulation files' modules with no ports
//   regressionChecks(plan, benches)  the checks a run makes, in order
//   runBench(srcs, top, opts)        one test bench run: { status, endedNs, messages, coverage }
//   runRegression(plan, ctx)         every check run, then the items' verdicts: { checks, items, counts }
//   regressionLines(result)          its report as text lines

import { compile, elaborate } from './compile.js';
import { Simulator } from './simulator.js';
import { primitiveSources } from './unisim.js';
import { startCoverage, coverageReport } from './coverage.js';
import { naturalCompare } from './hier-order.js';
import { escRegExp } from './escape.js';
import { runFailures } from './bench-verdict.js';
import { mutationCheck, mutantChange } from './mutation.js';
import { dpiEngine } from './sv-dpi-c.js';
import { uvmForTop } from './uvm-lib.js';

export const REGRESSION_PATH = 'build/regression.json';
// a bench's run with no time of its plan's: 100 ms simulated, at most; and, whatever its time, 60 s, and 20 million time
// steps in one of its chunks
const BENCH_TIME_NS = 100e6;
const BENCH_LIMITS = { timeoutS: 60, steps: 20e6 };
// a bench ends when it finishes ($finish, std.env.finish / stop), when nothing is left to happen, or when it says its end
// message: the plan's `end`, else one of these (the examples' and the Test Bench Wizard's)
const END_RE = /\b(?:simulation finished ok|test passed)\b/i;
const STATUSES = ['passed', 'failed', 'timeout', 'error'];
const STATUS_WORDS = { passed: 'passed', failed: 'FAILED', timeout: 'did not finish', error: 'did not run' };
const MESSAGES_MAX = 3;
const FOUND_WORDS = { board: 'on the board', teacher: 'by a teacher', student: 'by a student', other: 'late' };

/** The test benches of the compiled library `lib`: the modules with no ports of the files `isSim(file)` says are
 *  simulation files, [{ module, file }] in their names' order. */
export function benchesOf(lib, isSim) {
  return [...lib.modules.values()].filter(m => m.kind !== 'package' && isSim(m.file) && !(m.ports || []).length)
    .map(m => ({ module: m.name, file: m.file })).sort((a, b) => naturalCompare(a.module, b.module));
}

const lc = s => String(s ?? '').toLowerCase();

/** The checks of a regression, in order: each plan item's (its test bench once, or once for each of its seeds; its
 *  proof), each escape's test bench (#8704: a bug found late, its case kept as a permanent test), then each test bench
 *  no item or escape names, once. A check: { id, kind: 'bench' | 'proof', items, escapes (their ids), module, bench,
 *  seed, timeNs, end, proof }; one whose bench is not a test bench of the project: kind 'missing', `why` when several
 *  places have one of its name and nothing says whose (#11308: `node`, the place of a bench of several of its name; an item's
 *  and an escape's; else the only place of its module, `placesOf`). `rest` false: the plan's alone (some of its items run). */
export function regressionChecks(plan, benches, { placesOf = () => [], rest = true } = {}) {
  const checks = [], byKey = new Map(), named = new Set();
  const nodeOf = x => x.node ?? (placesOf(x.module).length === 1 ? placesOf(x.module)[0] : null);
  // (a device's own test bench of the name, else the Library's)
  const benchOf = (name, x) => {
    const of = benches.filter(b => lc(b.module) === lc(name)), node = nodeOf(x);
    if (of.length < 2 && !of[0]?.node) return { b: of[0] };
    const b = of.find(o => lc(o.node) === lc(node)) ?? of.find(o => o.node === 'lib');
    return b ? { b } : { why: node != null && x.node != null ? `no test bench ${name} in ${node} (${of.map(o => o.node).join(', ')})` : `${name} is a test bench of ${of.map(o => o.node).join(' and of ')}: say whose in the plan (its device)` };
  };
  const keyOf = (name, b, x = null) => `bench:${b?.node || (!b && x?.node) ? `${lc((b ?? x).node)}/` : ''}${lc(name)}`;
  const add = (key, check, item, escape = null) => {
    const had = byKey.get(key);
    if (had) { if (item) had.items.push(item.id); if (escape) had.escapes.push(escape.id); return; }
    const c = { id: key, ...check, items: item ? [item.id] : [], escapes: escape ? [escape.id] : [] };
    byKey.set(key, c);
    checks.push(c);
  };
  for (const it of plan.items || []) {
    const c = it.check || {};
    if (it.method === 'formal') {
      const at = placesOf(it.module), many = at.length > 1 && it.node == null;
      add(`proof:${it.id}`, { kind: 'proof', module: it.module, proof: { ...c }, ...(it.node != null ? { node: it.node } : {}), ...(many ? { why: `${it.module} is a module of ${at.join(' and of ')}: say whose in the plan (its device)` } : {}) }, it);
      continue;
    }
    const { b, why } = benchOf(c.bench, it), its = keyOf(c.bench, b, it);
    named.add(its);
    const seeds = it.method === 'random' && c.seeds?.length ? c.seeds : [null];
    for (const seed of seeds) {
      const run = { timeNs: c.time_ns ?? null, end: c.end ?? null };
      const key = `${its}${seed != null ? `#${seed}` : ''}${run.timeNs != null ? `@${run.timeNs}` : ''}${run.end != null ? `~${run.end}` : ''}`;
      add(key, b ? { kind: 'bench', module: it.module, bench: b.module, file: b.file, ...(b.node ? { node: b.node } : {}), seed, ...run } : { kind: 'missing', module: it.module, bench: c.bench, seed, ...(why ? { why } : {}) }, it);
    }
  }
  for (const e of plan.escapes || []) {
    const { b, why } = benchOf(e.test, e), key = keyOf(e.test, b, e);
    named.add(key);
    add(key, b ? { kind: 'bench', module: e.module, bench: b.module, file: b.file, ...(b.node ? { node: b.node } : {}), seed: null, timeNs: null, end: null } : { kind: 'missing', module: e.module, bench: e.test, seed: null, ...(why ? { why } : {}) }, null, e);
  }
  if (rest) for (const b of benches) if (!named.has(keyOf(b.module, b))) add(keyOf(b.module, b), { kind: 'bench', module: null, bench: b.module, file: b.file, ...(b.node ? { node: b.node } : {}), seed: null, timeNs: null, end: null }, null);
  return checks;
}

/** A test bench `top` of the sources `srcs` run (the simulation view's, its proofs' benches left out), with the
 *  simulation's random `seed`, for `timeNs` at most (BENCH_TIME_NS by default): it passes when it ends (it finishes,
 *  nothing is left to happen or it says its `end` message) with no error, no failed assertion and no line of its own
 *  saying it failed (core/bench-verdict.js). { status: passed |
 *  failed | timeout (it did not end) | error (it did not compile), endedNs, messages (the errors, at most 3, or why it
 *  did not end), coverage: coverageReport's }; endedNs null when it ended with nothing left to happen. `files`: the data files it reads; `now()`: the clock of its time limit. */
export function runBench(srcs, top, { seed = null, timeNs = null, end = null, files, limits = BENCH_LIMITS, now = () => Date.now() } = {}) {
  srcs = uvmForTop(srcs, top);   // (UVM's library only for a test bench whose hierarchy uses it, as Simulate's, #9117)
  const lib = compile([...primitiveSources(srcs), ...srcs]);
  let design;
  try { design = elaborate(lib, top); } catch (e) { design = { top: null, diags: [{ severity: 'error', message: `internal error elaborating '${top}': ${e.message}` }] }; }
  const errs = [...lib.errors, ...design.diags].filter(d => d.severity === 'error');
  if (errs.length || !design.top) {
    const shown = (errs.length ? errs : [{ message: `no module ${top}` }]).slice(0, MESSAGES_MAX);
    return { status: 'error', endedNs: 0, messages: shown.map(d => `${d.file ? `${d.file}:${d.line}: ` : ''}${d.message}`), coverage: null };
  }
  const simFiles = files ?? new Map(srcs.map(s => [s.path, s.text])), dpi = dpiEngine(simFiles);   // (the DPI's C, #8852)
  const sim = new Simulator(design, { ...(seed ? { seed } : {}), files: simFiles, maxWaveEvents: 0, ...(dpi ? { dpi } : {}) });
  startCoverage(sim);
  const endRe = end ? new RegExp(escRegExp(end), 'i') : END_RE;
  // (where it says it: the bench's end, its clock left running)
  const said = () => sim.log.find(e => (e.kind === 'note' || e.kind === 'print') && endRe.test(e.text));
  const until = (timeNs ?? BENCH_TIME_NS) * 1000;
  const t0 = now();
  // (in chunks of simulated time, growing, its end message looked for after each)
  let st = { now: 0, finished: null, pending: true }, chunk = 1e6, why = null;
  for (;;) {
    const to = Math.min(until, st.now + chunk);
    st = sim.run(to, { maxSteps: limits.steps });
    if (st.finished || !st.pending || said() || st.now >= until) break;
    if (st.now < to) { why = `it stopped at its limit of ${limits.steps} time steps in ${chunk / 1000} ns`; break; }
    if ((now() - t0) / 1000 > limits.timeoutS) { why = `it stopped at its time limit (${limits.timeoutS} s)`; break; }
    chunk = Math.min(chunk * 2, 1e9);
  }
  // (and what the bench prints of its own failure: "ERROR: …", #8709, "TEST FAILED", #11306)
  const bad = runFailures(sim.log);
  const at = e => (e.file ? ` (${e.file}:${e.line})` : '');
  const cov = coverageReport(sim, srcs);
  // (when it ended: its end message's time, $finish's; nothing left to happen, null: the simulator does not say when)
  const endedNs = said() ? said().time / 1000 : st.finished || st.pending ? st.now / 1000 : null;
  if (bad.length || st.finished === 'error' || st.finished === 'failure')
    return { status: 'failed', endedNs, messages: (bad.length ? bad : [{ text: `the simulation ended with an ${st.finished}` }]).slice(0, MESSAGES_MAX).map(e => `${e.text}${at(e)}`), coverage: cov };
  if (st.finished || !st.pending || said()) return { status: 'passed', endedNs, messages: [], coverage: cov };
  return { status: 'timeout', endedNs, messages: [`${why ?? `it was still running at ${st.now / 1000} ns`}: give it a time_ns in the plan, or end it ($finish, std.env.finish, or report "${end ?? 'Simulation finished OK'}")`], coverage: cov };
}

// a run's cover points, by unit and name: { hit: Set, all: Set }
function pointsOf(cov) {
  const hit = new Set(), all = new Set();
  for (const u of cov?.units || []) for (const p of u.points) { all.add(`${u.path}:${p.name}`); if (p.count) hit.add(`${u.path}:${p.name}`); }
  return { hit, all };
}

/** Every check of `plan` and of the project's test benches run, then each item's verdict. `ctx`: { benches (benchesOf),
 *  srcs (the simulation's sources; srcsOf(bench, node): a test bench's own device's, #10308), placesOf and rest (regressionChecks'), files, prove(check) (a proof's run: { status: proved | bounded | failed | timeout |
 *  error, messages }), onCheck(check, result) (after each), onMutant(m) (after each mutant of an item's mutation check: both awaited, what
 *  they throw ends the run, #9297), limits, now }. { checks: [{ ...check, status, endedNs,
 *  messages, coverage: { summary, totals } }], items: [{ id, module, method, done, why }], escapes: [{ id, module, foundBy, date,
 *  cause, kept, why }], counts }. */
export async function runRegression(plan, { benches, srcs, srcsOf = () => srcs, placesOf, rest, files, prove, onCheck, onMutant, limits, now } = {}) {
  const checks = [];
  const points = new Map();
  for (const c of regressionChecks(plan, benches, { placesOf, rest })) {
    let r;
    if (c.kind === 'missing' || c.why) r = { status: 'error', ...(c.kind === 'proof' ? { outcome: 'error' } : {}), messages: [c.why ?? `no test bench ${c.bench} in the project`] };
    else if (c.kind === 'proof') {
      try { r = await prove(c); } catch (e) { r = { status: 'error', messages: [e.message] }; }
      // (bounded: no failure found, the check passes; not proved, the item is not done)
      r = { status: r.status === 'proved' || r.status === 'bounded' ? 'passed' : r.status === 'failed' ? 'failed' : r.status === 'error' ? 'error' : 'timeout', outcome: r.status, messages: r.messages || [] };
    } else {
      r = runBench(srcsOf(c.bench, c.node), c.bench, { seed: c.seed, timeNs: c.timeNs, end: c.end, files, limits, now });
      points.set(c.id, pointsOf(r.coverage));
      r = { ...r, coverage: r.coverage ? { summary: r.coverage.summary, totals: r.coverage.totals } : null };
    }
    const done = { ...c, ...r };
    checks.push(done);
    await onCheck?.(done);
  }
  const items = [];
  for (const it of plan.items || []) {
    const mine = checks.filter(c => c.items.includes(it.id));
    // (a least mutation score: its bench's mutation check on the item's module, once its bench passes, #8707)
    const mutation = it.check?.mutation != null && mine.length && mine.every(c => c.status === 'passed') ? await mutationOf(it, mine[0], { srcs: srcsOf(mine[0].bench, mine[0].node), files, onMutant }) : null;
    items.push({ id: it.id, module: it.module, method: it.method, ...itemVerdict(it, mine, points, mutation), ...(mutation ? { mutation } : {}) });
  }
  // (each escape kept when its test passes: the bug has not come back)
  const escapes = (plan.escapes || []).map(e => {
    const c = checks.find(x => x.escapes.includes(e.id));
    return { id: e.id, module: e.module, foundBy: e.foundBy, date: e.date, cause: e.cause, kept: c?.status === 'passed', why: c?.status === 'passed' ? 'its test passes' : `${e.test}${c?.node ? ` (${c.node})` : ''} ${STATUS_WORDS[c?.status ?? 'error']}` };
  });
  const counts = Object.fromEntries(STATUSES.map(s => [s, checks.filter(c => c.status === s).length]));
  counts.done = items.filter(i => i.done).length;
  counts.kept = escapes.filter(e => e.kept).length;
  return { checks, items, escapes, counts };
}

// an item's mutation check (its bench, its first seed's, on its module): { min, score (%), killed, live, survived (the
// first 5: 'file:line: change (kind)'), error }
async function mutationOf(it, c, { srcs, files, onMutant }) {
  const r = await mutationCheck({ srcs, bench: c.bench, module: it.module, seed: c.seed, timeNs: c.timeNs, end: c.end, files, onMutant });
  const live = r.counts.killed + r.counts.survived;
  const surv = r.mutants.filter(m => m.status === 'survived').slice(0, 5).map(m => `${r.file}:${m.line}: ${mutantChange(m)} (${m.kind})`);
  return { min: it.check.mutation, score: r.score == null ? null : Math.round(100 * r.score), killed: r.counts.killed, live, survived: surv, ...(r.error ? { error: r.error } : {}) };
}

// an item's verdict from its checks (and its mutation check's): { done, why }
function itemVerdict(it, mine, points, mutation) {
  const v = benchVerdict(it, mine, points);
  if (!mutation || !v.done) return v;
  if (mutation.error) return { done: false, why: `its mutation check: ${mutation.error}` };
  const of = `${mutation.killed} of ${mutation.live} mutants killed`;
  if (mutation.score == null) return { done: false, why: `${v.why}; ${it.module} has no mutant to score` };
  if (mutation.score < mutation.min) return { done: false, why: `mutation score ${mutation.score}%, at least ${mutation.min}% wanted (${of})` };
  return { done: true, why: `${v.why}; mutation score ${mutation.score}% (${of}, at least ${mutation.min}%)` };
}

// an item's verdict from its benches' runs: { done, why }
function benchVerdict(it, mine, points) {
  const not = mine.filter(c => c.status !== 'passed');
  const name = c => `${c.bench ?? it.check?.proof}${c.node ? ` (${c.node})` : ''}${c.seed != null ? ` (seed ${c.seed})` : ''}`;
  if (it.method === 'formal') {
    const c = mine[0];
    if (c?.outcome === 'proved') return { done: true, why: 'proved' };
    return { done: false, why: c?.outcome === 'bounded' ? 'bounded, not proved' : `${c?.outcome ?? 'not run'}` };
  }
  if (not.length) return { done: false, why: not.map(c => `${name(c)} ${STATUS_WORDS[c.status]}`).join(', ') };
  if (it.method === 'directed') return { done: true, why: 'its test bench passes' };
  const hit = new Set(), all = new Set();
  for (const c of mine) for (const k of ['hit', 'all']) for (const p of points.get(c.id)?.[k] ?? []) (k === 'hit' ? hit : all).add(p);
  const missed = [...all].filter(p => !hit.has(p));
  const seeds = mine.length === 1 ? 'its test bench passes' : `its test bench passes with ${mine.length} seeds`;
  if (!all.size) return { done: true, why: `${seeds}; it has no cover points` };
  if (missed.length) return { done: false, why: `cover point${missed.length > 1 ? 's' : ''} ${missed.map(p => p.replace(/^.*:/, '')).join(', ')} never reached` };
  return { done: true, why: `${seeds}, every cover point reached (${all.size})` };
}

/** A regression's report as text: each check's line (its status, where it ended, its coverage, its messages under
 *  it), each plan item's verdict, then the counts. */
export function regressionLines({ checks, items, escapes = [], counts }) {
  const lines = [];
  for (const c of checks) {
    const what = c.kind === 'proof' ? `${c.module}${c.node ? ` (${c.node})` : ''}: ${c.proof.proof}${c.proof.reference ? ` with ${c.proof.reference}` : ''}${c.proof.property ? ` ${c.proof.property}${c.proof.state ? ` ${c.proof.state}` : ''}` : ''}` : `${c.bench}${c.node ? ` (${c.node})` : ''}${c.seed != null ? ` (seed ${c.seed})` : ''}`;
    const how = c.kind === 'proof' ? ` (${c.outcome})` : c.status === 'error' ? '' : c.endedNs != null ? ` at ${c.endedNs} ns` : ' (nothing left to happen)';
    lines.push(`${STATUS_WORDS[c.status]}: ${what}${how}${c.coverage ? `; ${c.coverage.summary.replace(/^Coverage of \S+: /, 'coverage: ')}` : ''}`);
    for (const m of c.messages || []) lines.push(`  ${m}`);
  }
  if (items.length) {
    lines.push('The verification plan:');
    for (const i of items) {
      lines.push(`  ${i.done ? 'done' : 'NOT DONE'}: ${i.id} (${i.module}, ${i.method}): ${i.why}`);
      // (its score too low: what its bench does not check, the first mutants that survived)
      if (!i.done && i.mutation?.score != null && i.mutation.score < i.mutation.min) for (const m of i.mutation.survived) lines.push(`    survived: ${m}`);
    }
  }
  if (escapes.length) {
    lines.push('The escapes:');
    for (const e of escapes) lines.push(`  ${e.kept ? 'kept' : 'BACK'}: ${e.id} (${e.module}, found ${FOUND_WORDS[e.foundBy] ?? e.foundBy} on ${e.date}): ${e.why}`);
  }
  const n = checks.length;
  lines.push(`Regression: ${n} check${n === 1 ? '' : 's'}, ${counts.passed} passed, ${counts.failed} failed, ${counts.timeout} did not finish, ${counts.error} did not run${items.length ? `; the plan: ${counts.done} of ${items.length} item${items.length === 1 ? '' : 's'} done` : ''}${escapes.length ? `; the escapes: ${counts.kept} of ${escapes.length} kept` : ''}.`);
  return lines;
}
