// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's simulate of a System as Simulate's debugger (#6609, #6541's phase 4a): `pause`, its processor stopped where it
// runs at the run's end, as Pause; `debug`, its steps after each stop, in order, as Step Into ('into'), Step Over
// ('over'), Step Out ('out'), Continue ('continue') and Run to Cursor ('cursor:N', N the stopped program's line), each
// run for the run's time at most; each stop said with its call stack (core/system-debug.js, the same functions as the
// view's).
import { toolError } from './mcp-util.js';
import { runSteps } from '../core/system-stimulus.js';
import { stopText } from '../core/system-breaks.js';
import { stackText } from '../core/system-debug.js';
import { systemReport } from '../core/system-run.js';

// Pause's window: its processor stopped before its next instruction in it
const PAUSE_PS = 1e9;

/** A step as the MCP names it ('into', 'cursor:19'): its resume's options, or the tool's error. */
function debugStep(a) {
  const m = /^(continue|into|over|out)$|^cursor:(\d+)$/.exec(String(a));
  if (!m) throw toolError(`debug: '${a}' is none of continue, into, over, out, cursor:N (N a line)`);
  return m[1] ? { mode: m[1] } : { mode: 'cursor', line: Number(m[2]) };
}

/** The run `ready` (its stimulus's `steps` left) after its end `end` paused (`pause`) and stepped (`debug`): { end (the
 *  last run's), stops: [{ node, file, line, pc, t, stack }], said (each stop's lines; `name` the run's) }. */
export async function debugRun(ready, steps, end, { pause = false, debug = [], ps, name }) {
  const actions = (debug ?? []).map(debugStep);
  const stops = [], said = [];
  const took = (r) => {
    const s = r?.stopped;
    if (!s) return;
    const stack = systemReport(ready).debug?.stack ?? [];
    stops.push({ ...s, stack });
    said.push(`${name}: ${stopText(s)}`, ...(stack.length ? [`${name}: Call stack: ${stackText(stack)}.`] : []));
  };
  if (pause && !end?.stopped) {
    if (!ready.sim.pause()) throw toolError('pause: no processor of the run has a source to debug (an assembly program of its own)');
    end = await runSteps(ready, steps, ready.sim.now + PAUSE_PS);
  }
  took(end);
  for (const a of actions) {
    if (!end?.stopped) { said.push(`WARNING: ${name}: debug: no processor stopped, the steps from '${a.mode === 'cursor' ? `cursor:${a.line}` : a.mode}' on not taken`); break; }
    const e = ready.sim.resume(a);
    if (e?.error) throw toolError(`debug: ${e.error}`);
    end = await runSteps(ready, steps, ready.sim.now + ps);
    took(end);
  }
  return { end, stops, said };
}

/** The data memory's rows as the MCP says them: '0x0100: 00 01 … (cnt+0 buf+1)'. */
export const memoryText = (rows = []) => rows.map(r => `0x${r.addr.toString(16).padStart(4, '0')}: ${r.bytes.map(b => (b == null ? '--' : b.toString(16).padStart(2, '0'))).join(' ')}${r.labels.length ? ` (${r.labels.map(l => `${l.name}+${l.at}`).join(' ')})` : ''}`);
