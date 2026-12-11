// Silinx - a System's stimulus file (#5581's part 3, docs/SYSTEMS.md): what Simulate Bench does to the System at its
// times, so that a run is repeatable: its controls (the MCP simulate's: a board's switch or button, a circuit's part, an
// Explorer 16/32's button or R6, core/system-controls.js) and the text typed into its terminals. A file of the project,
// `<name>.stim.json`, named by the project's Simulation Properties (silinx.json's system.simulate.stimulus):
//
//   { format: 'silinx-stimulus', version: 1,
//     controls: [{ node, control, on | value, at_ns }],
//     type: [{ terminal, text, at_ns }],
//     expect: [{ node, pin, value, at_ns } | { terminal, text, at_ns }] }   (its assertions, #6555: core/system-expect.js)
//
// Its steps are set in the run as it goes (runSteps): the run to each step's time, the step, then on. Isomorphic module.
import { controlSteps } from './system-controls.js';
import { applyControl } from './system-emu-fpga-io.js';
import { checkExpect, expectSteps } from './system-expect.js';

export { STIMULUS_FORMAT, isStimulusFile, newStimulus, readStimulus, setsControls } from './system-stimulus-file.js';

/**
 * The stimulus's steps by time: [{ t (ps), set: { b, pin, on } } | { t, type: { node, bytes } } | { t, expect } (#6555)].
 * `boards` the run's emulated boards (emulationBoards'; none: no control may be set), `terminals` its terminals' ids,
 * `nodes` its scheduler's nodes (the pins an assertion names), `end` the run's time (ps; Infinity: none). Throws an
 * Error naming the step that cannot be.
 */
export function stimulusSteps(s, { boards = [], terminals = [], nodes = new Map(), end = Infinity } = {}) {
  const sets = controlSteps(boards, s?.controls, end).map(({ t, ...c }) => ({ t, set: c }));
  const types = (s?.type || []).map((x, i) => {
    if (!terminals.includes(x?.terminal)) throw new Error(`type[${i}]: no terminal '${x?.terminal}' in the System (${terminals.join(', ') || 'none'})`);
    if (typeof x.text !== 'string') throw new Error(`type[${i}]: its text, a string`);
    const t = Number(x.at_ns ?? 0) * 1e3;
    if (!(t >= 0) || t > end) throw new Error(`type[${i}]: at_ns from 0 to the run's time`);
    return { t, type: { node: x.terminal, bytes: [...new TextEncoder().encode(x.text)] } };
  });
  // (its assertions after the controls and the text of their time: what those did is what they check)
  const expects = expectSteps(s?.expect, { nodes, terminals, end });
  return [...sets, ...types, ...expects].sort((a, b) => a.t - b.t);
}

/** The run (systemFromInputs's: { sim, terminals }) to `until` (ps), the steps due on the way set at their times (each
 *  taken from `steps`, in order). Returns the run's last result; a promise of it when a node runs asynchronously (an
 *  ESP32's JSPI back end, #5658: the scheduler's runAsync). */
export function runSteps(run, steps, until) {
  if (run.sim.async) return runStepsAsync(run, steps, until);
  while (steps.length && steps[0].t <= until) {
    // (a processor stopped on the way, #6565: the step left for the run that goes on)
    if (steps[0].t > run.sim.now) { const r = run.sim.run(steps[0].t); if (r.stopped) return r; }
    step(run, steps.shift());
  }
  return run.sim.run(until);
}

async function runStepsAsync(run, steps, until) {
  while (steps.length && steps[0].t <= until) {
    if (steps[0].t > run.sim.now) { const r = await run.sim.runAsync(steps[0].t); if (r.stopped) return r; }
    step(run, steps.shift());
  }
  return run.sim.runAsync(until);
}

// a step done now: a control set, a terminal's text typed, an assertion checked
function step(run, s) {
  if (s.set) applyControl(run.sim, s.set);   // (an FPGA board's encoder, RX and power too, #8051 phase 3c)
  else if (s.type) run.terminals.get(s.type.node).send(s.type.bytes);
  else checkExpect(run, s.expect);
}
