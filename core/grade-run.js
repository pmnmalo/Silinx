// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A run test's run (#7894), a program's (core/grade-program.js) or a bench's (core/grade-bench-run.js): the bench run to each
// expectation's time in slices, its steps on the way, to the test's time limit, its errors and warnings said; what a pin or a
// terminal shows, as text; a text or a pattern looked for in what was received. Nothing here compiles a source: the page's
// bench worker takes it too (core/bench-host.js). Isomorphic.
import { disposeSystem, bytesText } from './bench-run.js';
import { engineOf } from './bench-contract.js';
import { runSteps } from './bench-stimulus.js';
import { nsText } from './bench-expect.js';
import { entryNs, textPattern } from './grade-program-format.js';

const SLICE_MS = 50;   // (the run's slices of the engine's time: the page breathes and the time limit is seen between them)
// what the grader lacks (a compiler, MicroPython, a firmware): a Grading Error, never the submission's
export const lacking = message => Object.assign(new Error(message), { lacking: true });

const breath = () => new Promise(resolve => { setTimeout(resolve, 0); });
// the run to `until` (ps), its steps on the way, in slices: false when the test's time limit (`deadline`) passed first
async function advance(run, steps, until, deadline) {
  for (;;) {
    await runSteps(run, steps, until, { deadline: performance.now() + SLICE_MS });
    if (run.sim.finished || (run.sim.now >= until && !(steps[0]?.t <= until))) return true;
    if (performance.now() > deadline) return false;
    await breath();
  }
}

export const levelText = v => (v == null ? 'z' : String(v));
export const textOf = term => new TextDecoder().decode(new Uint8Array(term.received.filter(b => !b.error).map(b => b.byte)));
// the last of what the serial port sent, as a terminal shows it
export const sentText = term => (term.received.length ? `it has sent ${term.received.length > 60 ? '…' : ''}${JSON.stringify(bytesText(term.received.slice(-60)))}` : 'it has sent nothing');

// a pattern tried in place (`matches`' default): where the run is in a process of its own, stopped when its time is over
const inPlace = (re, text) => re.test(text);
const MATCH_MS = 1000;   // (a pattern's least time: a Worker's start is in it)
/** Whether what was received, `got`, is a run test's `text` (a part of it, or a pattern, tried by `matches`): true, false, or
 *  null when it was still being tried at the test's `deadline` (#9764). */
export async function textMet(text, got, { matches = inPlace, deadline }) {
  const pattern = textPattern(text);
  return pattern.re ? matches(pattern.re, got, Math.max(MATCH_MS, deadline - performance.now())) : pattern.test(got);
}

// a run too slow for the test's time limit: how much of its own time it had run (`ps`), of the `ms` it was to run (#9996)
const slowText = (seconds, ps, ms) => `the test took more than ${seconds} s: by then ${Math.floor(ps / 1e7) / 100} ms of its ${ms} ms had been simulated (a shorter run is needed, or a longer time limit)`;

// (a run's own messages, by what is run: written whole, as core/grade-text.js translates them)
const RUN_TEXT = { program: { notRun: 'the program could not be run here', stopped: 'the program stopped at' }, bench: { notRun: 'the bench could not be run here', stopped: 'the bench stopped at' } };
/**
 * A run test's run: `make()` the bench ({ run, boards }), `stimulus(bench, end)` its steps (core/bench-stimulus.js; end in
 * ps), `look(bench, e, ns, deadline)` at each expectation's time, in time's order, until it gives something ({ late }: the
 * test's time is over): { refused: a result } (not run to its end), or { warnings }. `what` the thing run, as its messages name it.
 */
export async function runTest(test, { seconds }, { make, stimulus, look, what = 'program' }) {
  const deadline = performance.now() + seconds * 1000, end = test.ms * 1e6;
  const late = { refused: { verdict: 'TLE', messages: [`the test took more than ${seconds} s`] } };
  let bench;
  try { bench = await make(); } catch (e) {
    if (e.refused) return { refused: e.refused };
    if (!e.lacking) throw e;
    return { refused: { verdict: 'GE', messages: [`${RUN_TEXT[what].notRun}: ${e.message}`] } };
  }
  const { run } = bench;
  try {
    let steps, wrong = false;
    try { steps = stimulus(bench, end * 1e3); } catch (e) { if (e.refused) return { refused: e.refused }; throw e; }
    const expects = test.expect.map(e => ({ e, ns: entryNs(e) ?? end })).sort((a, b) => a.ns - b.ns);
    for (const { e, ns } of expects) {
      if (!await advance(run, steps, ns * 1e3, deadline)) return { refused: { verdict: 'TLE', messages: [slowText(seconds, run.sim.now, test.ms)] } };
      if (run.sim.finished) break;
      const seen = await look(bench, e, ns, deadline);
      if (seen?.late) return late;
      if (seen) { wrong = true; break; }
    }
    const errors = run.sim.messages('error');
    if (errors.length) return { refused: { verdict: 'RE', messages: errors.slice(0, 3) } };
    if (run.sim.finished) return { refused: { verdict: 'RE', messages: [`${RUN_TEXT[what].stopped} ${nsText(run.sim.now / 1e3)} (${run.sim.finished.why})`] } };
    // (an expectation not met while a Zynq's program waits for its function in the PL: said, as Simulate Bench says it, #9996)
    const waiting = !wrong ? [] : [...run.sim.nodes].map(([id, a]) => [id, engineOf(a).waitedFor?.()]).filter(([, text]) => text).map(([id, text]) => `${id}: ${text}`);
    return { warnings: [...waiting, ...new Set(run.sim.messages('warning'))].slice(0, 3).map(w => `WARNING: ${w}`) };
  } finally { disposeSystem(run); }
}
