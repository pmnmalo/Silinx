// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A `run` test of an exercise's bench (#7894), run on the bench core/grade-bench.js made ready (its devices' programs built, its
// FPGAs' netlists), as Simulate Bench runs it. What it takes and what it gives are plain data, and nothing here compiles a
// source: the page has it done in the bench's worker (web/js/bench-remote.js benchTestInWorker, core/bench-host.js), where
// the compiled engine may make its code (the page's Content-Security-Policy runs no eval, #4741). Isomorphic.
import { isFpga } from './bench-constraints.js';
import { emulationBoards, withBoards, watchBoards } from './bench-emu.js';
import { systemInputs, systemFromInputs, loadEngines } from './bench-run.js';
import { stimulusSteps } from './bench-stimulus.js';
import { expectSteps, pinLevelNow, nsText } from './bench-expect.js';
import { fpgaPins } from './grade-bench-format.js';
import { psPinOf } from './grade-zynq.js';
import { runTest, lacking, levelText, sentText, textMet, textOf } from './grade-run.js';

const refusal = (verdict, messages) => Object.assign(new Error(messages[0]), { refused: { verdict, messages } });

// the bench built to run, its boards emulated: { run, boards }. What keeps it from running is the submission's (an Interface
// Error) when its wiring is graded, when a cable's pin has no port of its design (`lacks`), or when a Zynq's register map or its
// function in the PL does not fit its module (#9996), else the exercise's
async function benchRun({ system, text, files, ports, netlists, plFns, lacks }, graded) {
  const cannot = why => refusal(graded || lacks.length || system.nodes.some(n => n.psMap || n.psFn) ? 'IE' : 'GE', [`the bench cannot run: ${why}`, ...lacks]);
  const inputs = await systemInputs(system, { nodePorts: ports, netlist: async (_, id) => netlists[id], firmware: async f => files.get(f), circuit: async () => text,
    nodeFiles: async () => [...files.keys()], plFns });
  if (inputs.error) throw cannot(inputs.error);
  try { await loadEngines(inputs.system); } catch (e) { throw lacking(e.message); }
  const boards = emulationBoards(inputs.system, inputs), run = systemFromInputs(inputs.system, withBoards(inputs, boards), { record: true });   // (its FPGAs' every output, not their links' alone)
  if (run.error) throw cannot(run.error);
  watchBoards(run.sim, boards);
  return { run, boards };
}

// the node and the pin of the run an expectation names: a processor's as they are; an FPGA's pin, the board's (LED0, JA2), the port
// the submission's constraints put on it, or its Zynq's PS's (a PS LED, an EMIO line), or null (none: nothing drives it)
function placeOf(system, { node, pin }) {
  const n = system.nodes.find(x => x.id === node);
  if (!isFpga(n)) return { node, pin };
  const loc = fpgaPins(n).get(pin.toUpperCase()), ps = psPinOf(n, pin, loc);
  if (ps) return ps;
  const port = Object.keys(n.pins || {}).find(p => String(n.pins[p]).toUpperCase() === loc);
  return port ? { node, pin: port.replace(/[<(](\d+)[>)]$/, '[$1]') } : null;
}

// the level an expectation's pin has now (null: nothing drives it)
const levelAt = (system, run, e) => { const at = placeOf(system, e); return at && pinLevelNow(run.sim, at.node, at.pin); };

// a run test's entry as a stimulus file's (core/bench-stimulus.js): its time in ns, `dflt` when it has none
const entry = ({ at_ms: ms, ...e }, dflt) => ({ ...e, at_ns: ms !== undefined ? ms * 1e6 : e.at_ns ?? dflt });
// (a switch's or a button's 0 or 1 is off or on)
const control = e => entry(e.on === undefined && (e.value === 0 || e.value === 1) ? { ...e, on: e.value === 1 } : e, 0);

// an expectation `e` checked now, at `ns`: null as expected, else { message, detail }, or { late } when its pattern was still
// being tried at the test's end (`how`: textMet's { matches, deadline }, #9764)
async function difference(system, { run }, e, ns, how) {
  const at = nsText(ns), time = ns / 1e6;
  if (e.text !== undefined) {
    const term = run.terminals.get(e.terminal), met = await textMet(e.text, textOf(term), how);
    if (met === null) return { late: true };
    return met ? null : { message: `at ${at}: the terminal ${e.terminal} has not received ${/^\/.+\/[a-z]*$/s.test(e.text) ? `anything like ${e.text}` : JSON.stringify(e.text)} (${sentText(term).replace('it has sent', 'it has received')})`,
      detail: { time, signal: e.terminal, expected: e.text, obtained: textOf(term).slice(-60) } };
  }
  const want = levelText(e.value), got = levelText(levelAt(system, run, e));
  return got === want ? null : { message: `at ${at}: ${e.node}.${e.pin} is ${got}, expected ${want}`, detail: { time, signal: `${e.node}.${e.pin}`, expected: want, obtained: got } };
}

// a run test on the bench `bench` (prepareBench's; `graded`: its wiring the submission's), `look` at each expectation
const runOn = ({ test, bench: made, graded }, limits, look) => runTest(test, limits, {
  make: () => benchRun(made, graded), look, what: 'bench',
  stimulus({ run, boards }, end) {
    const how = { boards, terminals: [...run.terminals.keys()], nodes: run.sim.nodes, end };
    try {
      expectSteps(test.expect.map(e => (e.pin === undefined ? e : { ...e, pin: null, ...placeOf(made.system, e) })).filter(e => e.pin !== null).map(e => entry(e, end / 1e3)), how);   // (its nodes, pins and terminals: on the bench)
      return stimulusSteps({ controls: (test.controls || []).map(control), type: (test.type || []).map(e => entry(e, 0)) }, how);
    } catch (e) {
      // (an FPGA's button or switch, which its board has: no port of the submission's design on it)
      const c = /^controls\[(\d+)\]/.exec(e.message), port = c && isFpga(made.system.nodes.find(n => n.id === test.controls[c[1]].node) ?? {});
      throw refusal(graded || port ? 'IE' : 'GE', [`the test cannot run on the bench: ${e.message}`]);
    }
  },
});

/**
 * The run test `test` on `bench` (prepareBench's; `graded`: its wiring is the submission's) for at most `seconds`: { refused: a
 * result } when it did not run to its end, else { wrong (the first expectation not met: { message, detail }, or null), warnings }.
 * `fill`: every expectation read, none compared: { levels (each expectation's, null for a text), unmet (the texts not received, said), warnings }.
 * `matches`: its texts' patterns tried (core/grade-run.js textMet).
 */
export async function runBenchTest({ test, bench: made, graded = false, seconds, fill = false }, { matches } = {}) {
  const levels = test.expect.map(() => null), unmet = [], { system } = made;
  let wrong = null;
  const r = await runOn({ test, bench: made, graded }, { seconds }, async (bench, e, ns, deadline) => {
    if (fill && e.text === undefined) { levels[test.expect.indexOf(e)] = levelAt(system, bench.run, e) ?? 'z'; return null; }
    const d = await difference(system, bench, e, ns, { matches, deadline });
    if (d?.late || !fill) { wrong = d; return d; }
    if (d) unmet.push(d.message);
    return null;
  });
  if (r.refused) return r;
  return fill ? { levels, unmet, warnings: r.warnings } : { wrong, warnings: r.warnings };
}
