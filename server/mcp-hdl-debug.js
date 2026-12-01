// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's simulate of an HDL test bench as Simulate's debugger (#6650, as a System's processors', server/mcp-system-debug.js):
// the project's breakpoints on VHDL and Verilog lines (its Simulation Properties', silinx.json's system.simulate.breakpoints,
// as the editor's margin sets them), the run stopped at the first one reached; `pause`, the run stopped at the statement it
// runs after its time, as Pause; `debug`, its steps after each stop, in order, as Step Into ('into'), Step Over ('over'),
// Step Out ('out'), Continue ('continue') and Run to Cursor ('cursor:N', N a line of the stopped statement's file, or
// 'cursor:FILE:N'), each run for the run's time at most; each stop said with its variables and its calls
// (packages/silinx-hdl/src/sim-debug.js, the same functions as SSim's).
import { toolError } from './mcp-util.js';
import { simDebugger, stopText, stackText, varsText } from '../packages/silinx-hdl/src/sim-debug.js';
import { formatTime } from '../core/interp.js';

/** A step as the MCP names it ('into', 'cursor:19', 'cursor:src/tb.vhd:19'): its resume's options, or the tool's error. */
function debugStep(a) {
  const m = /^(continue|into|over|out)$|^cursor:(?:(.+):)?(\d+)$/.exec(String(a));
  if (!m) throw toolError(`debug: '${a}' is none of continue, into, over, out, cursor:N, cursor:FILE:N (N a line)`);
  return m[1] ? { mode: m[1] } : { mode: 'cursor', file: m[2] ?? null, line: Number(m[3]) };
}

/** A stop as the MCP's data gives it. */
const stopData = (s) => ({ reason: s.reason, file: s.file, line: s.line, timeNs: s.time / 1000, delta: s.delta, process: s.process, scope: s.scope, variables: s.vars, stack: s.stack });

/** The lines a stop is said in (`name` the run's process: Simulate Behavioral Model). */
const stopLines = (name, s) => [`${name}: ${stopText(s)}`, ...(s.vars.length ? [`${name}: Variables: ${varsText(s.vars)}.`] : []), ...(s.stack.length > 1 ? [`${name}: Call stack: ${stackText(s.stack)}.`] : [])];

/**
 * The simulation `sim` run to `until` (ps) by `run(sim, until)` (runBounded's), stopped at the project's `breakpoints`,
 * paused (`pause`) and stepped (`debug`): { st, limit (the last run's), stops: [stopData], said (the breakpoints'
 * warnings and each stop's lines) }. With no breakpoint, no pause and no step: the run alone, no debugger.
 */
export async function debugHdlRun(sim, until, run, { breakpoints = [], pause = false, debug = [], name }) {
  const actions = (debug ?? []).map(debugStep);
  if (!breakpoints.length && !pause && !actions.length) return { ...(await run(sim, until)), stops: [], said: [] };
  const dbg = simDebugger(sim);
  const said = dbg.setBreakpoints(breakpoints).warnings.map(w => `WARNING: ${name}: ${w}`), stops = [];
  const took = () => { if (sim.stopped) { stops.push(stopData(sim.stopped)); said.push(...stopLines(name, sim.stopped)); } };
  let r = await run(sim, until);
  if (pause && !sim.stopped && !r.limit && !sim.finished) {
    dbg.pause();
    r = await run(sim, Infinity);
    if (!sim.stopped && !r.limit) said.push(`WARNING: ${name}: pause: no statement ran after ${formatTime(until)}, the run not paused`);
  }
  took();
  for (const a of actions) {
    if (!sim.stopped) { said.push(`WARNING: ${name}: debug: the simulation is not stopped, the steps from '${a.mode === 'cursor' ? `cursor:${a.file ? `${a.file}:` : ''}${a.line}` : a.mode}' on not taken`); break; }
    const e = dbg.resume(a);
    if (e?.error) throw toolError(`debug: ${e.error}`);
    r = await run(sim, sim.now + until);
    took();
  }
  return { ...r, stops, said };
}
