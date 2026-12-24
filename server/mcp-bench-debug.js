// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's simulate of a System as Simulate's debugger (#6609, #6541's phase 4a): `pause`, its processor stopped where it
// runs at the run's end, as Pause; `debug`, its steps after each stop, in order, as Step Into ('into'), Step Over
// ('over'), Step Out ('out'), Continue ('continue') and Run to Cursor ('cursor:N', N the stopped program's line), each
// run for the run's time at most; a Zynq's compiled PS program by instruction too (#4690): Step Instruction ('instruction'),
// and on to an address ('address:0x5c', a breakpoint there for the run); each stop said with its call stack (core/bench-debug.js, the same functions as the
// view's).
import { toolError } from './mcp-util.js';
import { runSteps } from '../core/bench-stimulus.js';
import { stopText } from '../core/bench-breaks.js';
import { stackText, PAUSE_PS } from '../core/bench-debug.js';
import { systemReport } from '../core/bench-run.js';
import { codeText } from '../core/zynq-ps-code.js';

/** A step as the MCP names it ('into', 'cursor:19', 'address:0x5c'): its resume's options (`breakAt`: a breakpoint set
 *  first), or the tool's error. */
function debugStep(a) {
  const at = /^address:(0x[0-9a-f]{1,8})$/i.exec(String(a));
  if (at) return { mode: 'continue', breakAt: Number(at[1]) };
  const m = /^(continue|into|over|out|instruction)$|^cursor:(\d+)$/.exec(String(a));
  if (!m) throw toolError(`debug: '${a}' is none of continue, into, over, out, cursor:N (N a line), instruction, address:0xN`);
  return m[1] ? { mode: m[1] } : { mode: 'cursor', line: Number(m[2]) };
}

/** The run `ready` (its stimulus's `steps` left) after its end `end` paused (`pause`) and stepped (`debug`): { end (the
 *  last run's), stops: [{ node, file, line, pc, t, stack }], said (each stop's lines; `name` the run's) }. */
export async function debugRun(ready, steps, end, { pause = false, debug = [], ps, name, tried = false }) {
  const actions = (debug ?? []).map(debugStep);
  // (a Try it run has no breakpoints, by line or by address)
  if (tried && actions.some((a) => a.breakAt !== undefined)) throw toolError('debug: address:0xN is a breakpoint, simulate\'s: a Try it run has none');
  const stops = [], said = [];
  const took = (r) => {
    const s = r?.stopped;
    if (!s) return;
    const d = systemReport(ready).debug, stack = d?.stack ?? [], here = s.instruction && d?.code?.find((r) => r.pc);
    stops.push({ ...s, stack });
    said.push(`${name}: ${stopText(s)}`, ...(stack.length ? [`${name}: Call stack: ${stackText(stack)}.`] : []), ...(here ? [`${name}: Instruction: ${codeText(here)}`] : []));
  };
  if (pause && !end?.stopped) {
    if (!ready.sim.pause()) throw toolError('pause: no processor of the run has a source to debug (an assembly program of its own)');
    end = await runSteps(ready, steps, ready.sim.now + PAUSE_PS);
  }
  took(end);
  for (const a of actions) {
    if (!end?.stopped) { said.push(`WARNING: ${name}: debug: no processor stopped, the steps from '${a.breakAt !== undefined ? `address:0x${a.breakAt.toString(16)}` : a.mode === 'cursor' ? `cursor:${a.line}` : a.mode}' on not taken`); break; }
    const e = (a.breakAt === undefined ? null : end.stopped.node ? ready.sim.breakAt(end.stopped.node, a.breakAt) : { error: 'address:0xN: the run stopped at a trigger, no processor with it' }) ?? ready.sim.resume(a);
    if (e?.error) throw toolError(`debug: ${e.error}`);
    end = await runSteps(ready, steps, ready.sim.now + ps);
    took(end);
  }
  return { end, stops, said };
}

/** The instructions around a stop as the MCP says them: '> 0x5c: e5901000  ldr r1, [r0]  (zybo/ps/main.c:5)', the one about
 *  to run marked, a routine's name before its first one. */
export const codeLines = (rows = []) => rows.flatMap((r) => [...(r.label ? [`${r.label}:`] : []), `${r.pc ? '>' : ' '} ${codeText(r)}${r.line ? `  (${r.file}:${r.line})` : ''}`]);

/** The data memory's rows as the MCP says them: '0x0100: 00 01 … (cnt+0 buf+1)'. */
export const memoryText = (rows = []) => rows.map(r => `0x${r.addr.toString(16).padStart(4, '0')}: ${r.bytes.map(b => (b == null ? '--' : b.toString(16).padStart(2, '0'))).join(' ')}${r.labels.length ? ` (${r.labels.map(l => `${l.name}+${l.at}`).join(' ')})` : ''}`);
