// Silinx - formal verification of a module's own assertions (#3177): VHDL's assert (of severity warning, error or
// failure: a note is a message) and Verilog's, immediate (assert / assume (…)) and concurrent (assert / assume property
// (@(posedge clk) …), core/verilog/parser-assert.js), proved by Yosys's SAT solver as core/verify.js proves an
// equivalence: Silinx's front end writes the module as the open synthesis's flat SystemVerilog with its assertions
// (core/synth-verilog.js toVerilog's formal), Yosys reads it with -formal and `sat -tempinduct` checks every assertion
// cycle by cycle from the initial state (the assumptions taken as true), trying at each depth a proof by induction. A
// failure is a counterexample: the inputs of each clock cycle, which core/verify-bench.js makes a test bench of (the
// module alone); the simulator replays it at once, and its first failing assertion is the one reported, at its clock
// cycle, with its own message.
//
//   const r = await verifyAssertions(sources, { top, depth, timeLimit, run, onLine })
//   r: { status: 'proved' | 'bounded' | 'failed' | 'timeout' | 'error', errors, warnings, depth, induction, cycles (the
//        counterexample: [{ in, uut }]), cycle, steps (Yosys's length of it), failure: { file, line, text } (the assertion that fails, as the
//        simulator reports it), asserts, assumes (their numbers), ports, clocks, top, lang, log }; timeout (#3261):
//        Yosys stopped after timeLimit seconds, checked (the clock cycles it had checked with no failure by then)
import { compile, simulate } from './compile.js';
import { primitiveSources } from './unisim.js';
import { toVerilog } from './synth-verilog.js';
import { clocksOf } from './schematic.js';
import { assertionSources, synthesisSkips } from './translate-off.js';
import { VERIFY_DEPTH, MAX_DEPTH, assertScript, readVerifyLog, moduleOf, timeoutEnd } from './verify.js';
import { VERIFY_TIME_LIMIT, timeLimitError, runLimited, runWithin, cyclesChecked } from './verify-limit.js';
import { counterexampleBench, benchName, PERIOD } from './verify-bench.js';
import { assertPdrScript, readAssertPdr, abcFiles, PDR_SECONDS } from './verify-abc.js';
import { liveOf, proveLiveness } from './verify-live.js';

export const ASSERT_PROCESS = 'Verify Assertions';
const UUT = 'silinx_uut';

/** The assertions and assumptions the formal verification checks in an elaborated design: { asserts, assumes }. */
export function countAssertions(design) {
  const seen = new Set();
  const n = { asserts: 0, assumes: 0 };
  const walk = x => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (x.k === 'assert' && x.sev !== 'note') n[x.form === 'assume' ? 'assumes' : 'asserts']++;
    for (const [k, v] of Object.entries(x)) if (k !== 't' && k !== 'sig' && k !== 'fn' && k !== 'c' && k !== 'msg') walk(v);
  };
  for (const p of design.procs || []) if (p.mode !== 'initial' && p.mode !== 'loop') walk(p.body);
  return n;
}

// (#9837) the design of the sources as read (assertionSources'), a file with assertions between translate_off and
// translate_on being whole: its processes there that drive what a process outside also drives are the simulation's second
// model of it (a flip-flop's held controls, #9692), left out; one with an assertion is kept
function withoutSecondDrivers(design, read) {
  const skips = new Map(read.map(s => [s.path, synthesisSkips(s.text)]));
  const simOnly = p => !!skips.get(p.file || p.inst?.file)?.(p.loc?.line);
  const driven = new Set();
  for (const p of design.procs) if (p.mode !== 'initial' && !simOnly(p)) for (const s of p.writes || []) driven.add(s);
  const second = p => { const n = countAssertions({ procs: [p] }); return !n.asserts && !n.assumes && [...(p.writes || [])].some(s => driven.has(s)); };
  return { ...design, procs: design.procs.filter(p => !(simOnly(p) && second(p))) };
}

/**
 * Prove the assertions of module `top` of the sources ([{ path, text, lang }]): proved (by induction), bounded (none
 * fails in the first `depth` clock cycles) or failed (the counterexample, replayed). run(args, files, onLine): Yosys's.
 */
export async function verifyAssertions(sources, { top, depth = VERIFY_DEPTH, timeLimit = VERIFY_TIME_LIMIT, run, onLine = () => {}, transform = null, free = false } = {}) {
  const error = (...errors) => ({ status: 'error', errors, warnings: [], depth });
  if (!top) return error('no module to verify');
  if (!(Number.isInteger(depth) && depth >= 1 && depth <= MAX_DEPTH)) return error(`the depth must be a number of clock cycles from 1 to ${MAX_DEPTH}`);
  if (timeLimitError(timeLimit)) return error(timeLimitError(timeLimit));
  const read = assertionSources(sources);
  const lib = compile([...primitiveSources(read), ...read]);
  const libErrs = lib.errors.filter(e => e.severity === 'error');
  if (libErrs.length) return error(...libErrs.slice(0, 5).map(e => `${e.file}:${e.line} ${e.message}`));
  const uut = moduleOf(lib, top, 'the module');
  if (uut.error) return error(uut.error);
  uut.design = withoutSecondDrivers(uut.design, read);
  // (#8774: the design abstracted, core/verify-compose.js's; free: what nothing drives left free in ABC's proofs too)
  if (transform) uut.design = transform(uut.design);
  const { asserts, assumes } = countAssertions(uut.design);
  const bad = uut.ports.filter(p => p.dir === 'inout' || p.kind === 'other');
  if (bad.length) return error(`port ${bad[0].name} of '${uut.unit.name}' is ${bad[0].dir === 'inout' ? 'bidirectional' : 'of a type Verify cannot drive (bits, vectors and integers only)'}`);
  const warnings = [];
  let text;
  try {
    const v = toVerilog(uut.design, { name: UUT, formal: true });
    text = v.text;
    warnings.push(...v.warnings.map(w => `${uut.unit.name}: ${w.message ?? w}`));
  } catch (e) { return error(`'${uut.unit.name}' cannot be verified: ${e.message}`); }
  // (its liveness properties, #8774: their wires in the flat module)
  const lives = liveOf(text);
  if (!asserts && !lives.length) return error(`'${uut.unit.name}' has no assertion to prove (VHDL: assert … severity warning, error or failure, or a liveness property, assert always (a -> eventually! b) @rising_edge(clk); Verilog: assert (…), assert property (@(posedge clk) …) or a liveness property, assert property (@(posedge clk) a |-> s_eventually b))`);
  const lines = [];
  const log = l => { lines.push(l); onLine(l); };
  const t0 = Date.now(), left = () => timeLimit - (Date.now() - t0) / 1000;
  const ports = uut.ports.map(p => ({ name: p.name, dir: p.dir, width: p.width, uut: p }));
  const inputs = ports.filter(p => p.dir === 'in').map(p => p.name);
  // (no assertion: the liveness properties alone)
  let r = { status: 'proved', warnings: [] };
  if (asserts) {
    let t;
    try { t = await runLimited(run, ['-p', assertScript(depth)], { [`${UUT}.sv`]: text }, log, timeLimit); }
    catch (e) { return { ...error(e.message), log: lines }; }
    r = t ? { status: 'timeout', timeLimit, checked: cyclesChecked(lines), warnings: [] } : readVerifyLog(lines, [], { inputs });
    if (r.status === 'error') return { ...error('Yosys gave no result (its log has neither a proof nor a counterexample)'), log: lines };
  }
  // (steps: the counterexample's length as Yosys gives it)
  const out = { ...r, steps: r.cycle, errors: [], warnings: [...warnings, ...r.warnings], depth, top: uut.unit.name, reference: null,
    lang: uut.unit.lang, ports, clocks: uut.clocks, asserts, assumes, lives: lives.length, log: lines };
  if (asserts && r.status === 'bounded') Object.assign(out, await unbounded(run, text, left(), log, free));
  if (lives.length && (out.status === 'proved' || out.status === 'bounded')) return liveness(out, run, text, { lives, depth, left: left(), inputs: inputs.filter(n => !uut.clocks.includes(n)), free, onLine: log });
  if (r.status !== 'failed') return out;
  // the counterexample replayed: the first assertion the simulator reports, and its clock cycle: a clocked assertion
  // fails at the rising edge of the cycle whose values it reads (which Yosys reports a cycle later), a combinational one
  // when its values change: at an input change, in that cycle, at a rising edge, in the next one (its values then)
  // (the sources as they are, as the user simulates them; else as they were read, their simulation-only lines changing
  // the design, #9837)
  const failure = replayFailure(sources, out) ?? replayFailure(read, out);
  if (!failure) {
    out.warnings.push(`the simulator does not reproduce the counterexample (${out.cycle} clock cycle(s)): a signal with no initial value may start at 'U' in the simulation and at 0 in the proof`);
    return out;
  }
  const ns = failure.time / 1000, atEdge = out.clocks.length && ns % PERIOD === PERIOD / 2;
  out.cycle = Math.min(out.cycle, Math.floor(ns / PERIOD) + (atEdge && !failure.clocked ? 2 : 1));
  out.cycles = out.cycles.slice(0, out.cycle);
  out.failure = { file: failure.file, line: failure.line, text: failure.text };
  return out;
}

// (#8774) the liveness properties proved, the assertions' verdict out.status (proved or bounded): the whole's, the
// assertions' kept as out.safety; a loop that fails one, its cycles the counterexample (its loop twice: the replay shows it)
async function liveness(out, run, text, opts) {
  let lv;
  try { lv = await proveLiveness(run, text, opts); } catch { lv = { status: 'error' }; }
  out.live = lv;
  if (out.asserts) out.safety = out.status;
  if (lv.status === 'error') return { ...out, status: 'error', errors: ['Yosys gave no result for the liveness properties'] };
  if (lv.status === 'failed') {
    const cycles = [...lv.cycles, ...lv.cycles.slice(lv.loop.from - 1)];
    return { ...out, status: 'failed', cycles, cycle: cycles.length, steps: cycles.length, failure: null };
  }
  if (lv.status !== 'proved' || out.status === 'bounded') out.status = 'bounded';
  return out;
}

// (#8774) the induction did not succeed: ABC's pdr, PDR_SECONDS at most (the time limit's rest): { status: 'proved',
// method: 'pdr' } (an inductive invariant found), { beyond } (an assertion fails after the depth: the depth that shows
// its counterexample) or nothing (undecided: bounded as it was)
async function unbounded(run, text, left, onLine, free) {
  if (left <= 1) return {};
  let w;
  try { w = await runWithin(run, ['-p', assertPdrScript(Math.min(PDR_SECONDS, left - 1), { free })], { [`${UUT}.sv`]: text, ...abcFiles() }, onLine, left); }
  catch { return {}; }
  const p = w.timedOut ? null : readAssertPdr(w.files);
  return p === 'proved' ? { status: 'proved', method: 'pdr' } : p ? { beyond: p.frame + 1 } : {};
}

// the counterexample's test bench simulated: the first assertion of the module's files that it reports
function replayFailure(sources, r) {
  const lang = r.lang === 'verilog' ? 'verilog' : 'vhdl';
  const tb = { path: `sim/${benchName(r.top)}.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, role: 'simulation', text: counterexampleBench(r, { lang }) };
  const srcs = [...primitiveSources(sources), ...sources.filter(s => s.path !== tb.path), tb];
  let s;
  try { s = simulate(srcs, benchName(r.top), { until: (r.cycles.length + 1) * PERIOD * 1000 }); } catch { return null; }
  if (!s.sim) return null;
  const l = s.sim.log.find(e => ['warning', 'error', 'failure'].includes(e.kind) && e.file && e.file !== tb.path && !/^VERIFY/.test(e.text));
  if (!l) return null;
  // (its process: clocked or not)
  const pr = (s.design.procs || []).find(p => p.name === l.proc && p.file === l.file);
  let clocked = false;
  try { clocked = !!pr && clocksOf(pr).clocks.size > 0; } catch { /* not a clocked process */ }
  return { ...l, clocked };
}

/** How the assertions are proved, as the console says it (#8774): Yosys's SAT solver to the depth, induction, then pdr. */
export const HOW = depth => `Yosys's SAT solver, at most ${depth} clock cycle(s), then a proof by induction (ABC's pdr when it does not succeed)`;
/** How a proof was made: "by induction over 2 clock cycle(s)", or "by an inductive invariant, ABC's pdr" (#8774). */
export const assertProvedBy = r => (r.method === 'pdr' ? 'by an inductive invariant, ABC\'s pdr' : `by induction over ${r.induction} clock cycle(s)`);

/** The console's messages of a proof of assertions (the interface's and the MCP tool's alike), as verifyMessages'. */
export function assertMessages(r, { top = r.top, bench = null } = {}) {
  const M = [{ text: `\nStarted : "${ASSERT_PROCESS}".\n`, kind: 'hdr' }];
  const end = (ok, warn) => M.push(ok ? { text: `\nProcess "${ASSERT_PROCESS}" completed successfully${warn ? ` with ${warn} warning(s)` : ''}`, kind: 'ok' }
    : { text: `\nProcess "${ASSERT_PROCESS}" failed`, kind: 'err' });
  if (r.status === 'error') {
    for (const e of r.errors) M.push({ text: `ERROR:Verify - ${e}`, kind: 'err' });
    end(false);
    return M;
  }
  const assumed = r.assumes ? ` (${r.assumes} assumption(s) taken as true)` : '';
  const lv = r.live, props = r.lives === 1 ? 'the 1 liveness property' : `the ${r.lives} liveness properties`;
  const loops = `ABC's bmc3 for a loop of at most ${r.depth} clock cycle(s), then its pdr`;
  M.push({ text: !r.lives ? `Proving the ${r.asserts} assertion(s) of '${top}'${assumed}: ${HOW(r.depth)}.`
    : r.asserts ? `Proving the ${r.asserts} assertion(s) and ${props} of '${top}'${assumed}: ${HOW(r.depth)}; the liveness: ${loops}.`
      : `Proving ${props} of '${top}'${assumed}: ${loops}.`, kind: 'info' });
  const warns = r.warnings.map(w => ({ text: `WARNING:Verify - ${w}`, kind: 'warn' }));
  M.push(...warns);
  if (lv) return liveMessages(M, r, { top, bench, end, warns: warns.length });
  if (r.status === 'proved') {
    M.push({ text: `Proved: the assertions of '${top}' hold for every input sequence (${assertProvedBy(r)}).`, kind: 'ok' });
    end(true, warns.length);
  } else if (r.status === 'bounded') {
    M.push({ text: r.beyond ? `WARNING:Verify - no assertion fails in the first ${r.depth} clock cycle(s), but ABC's pdr finds one failing later: a depth of ${r.beyond} shows its counterexample.`
      : `WARNING:Verify - no assertion fails in the first ${r.depth} clock cycle(s), but they are not proved beyond them (neither the induction nor ABC's pdr succeeded): a larger depth checks more cycles.`, kind: 'warn' });
    end(true, warns.length + 1);
  } else if (r.status === 'timeout') {
    timeoutEnd(M, r, 'no assertion fails', end, warns.length);
  } else {
    const f = r.failure;
    M.push({ text: `ERROR:Verify - an assertion of '${top}' fails at clock cycle ${r.cycle}${f ? `: ${f.file}:${f.line}: ${f.text.replace(/\.$/, '')}` : ''}.`, kind: 'err' });
    if (bench) M.push({ text: `The counterexample's test bench: ${bench} (it replays the ${r.cycle} clock cycle(s) in the simulator).`, kind: 'info' });
    end(false);
  }
  return M;
}

// (#8774) a loop's cycles before it, when there are some
export const before = loop => (loop.from > 1 ? `, after the ${loop.from - 1} before them` : '');

// (#8774) the messages of a proof with liveness properties: the assertions' verdict (out.safety), then the liveness's
function liveMessages(M, r, { top, bench, end, warns }) {
  const lv = r.live;
  let warn = warns;
  if (r.asserts && r.safety === 'proved') M.push({ text: `Proved: the assertions of '${top}' hold for every input sequence (${assertProvedBy(r)}).`, kind: 'ok' });
  else if (r.asserts) {
    M.push({ text: r.beyond ? `WARNING:Verify - no assertion fails in the first ${r.depth} clock cycle(s), but ABC's pdr finds one failing later: a depth of ${r.beyond} shows its counterexample.`
      : `WARNING:Verify - no assertion fails in the first ${r.depth} clock cycle(s), but they are not proved beyond them (neither the induction nor ABC's pdr succeeded): a larger depth checks more cycles.`, kind: 'warn' });
    warn++;
  }
  const what = r.lives === 1 ? 'liveness property' : 'liveness properties';
  if (lv.status === 'proved') {
    M.push({ text: `Proved: the ${what} of '${top}' ${r.lives === 1 ? 'holds' : 'hold'} for every input sequence (no loop of its states leaves an obligation open: ${lv.method === 'pdr' ? 'ABC\'s pdr' : 'every reachable state explored, ABC\'s bmc3'}).`, kind: 'ok' });
  } else if (lv.status === 'failed') {
    const { property: p, loop } = lv;
    M.push({ text: `ERROR:Verify - a liveness property of '${top}' fails: ${p.file}:${p.line}: its obligation stays open forever when clock cycles ${loop.from} to ${loop.to} repeat${before(loop)}.`, kind: 'err' });
    if (bench) M.push({ text: `The counterexample's test bench: ${bench} (it replays the ${r.cycle} clock cycle(s), the loop twice, in the simulator).`, kind: 'info' });
    end(false);
    return M;
  } else {
    M.push({ text: lv.status === 'timeout' ? `WARNING:Verify - the time limit stopped the proof of the ${what} of '${top}' before it decided.`
      : `WARNING:Verify - no loop of the first ${r.depth} clock cycle(s) leaves an obligation of '${top}' open, but the ${what} ${r.lives === 1 ? 'is' : 'are'} not proved (ABC's pdr did not succeed): a larger depth checks longer loops.`, kind: 'warn' });
    warn++;
  }
  end(true, warn);
  return M;
}

