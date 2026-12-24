// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor's breakpoints in a Simulate run (#6565, #6541's phase 2d): the Simulation Properties' (silinx.json's
// system.simulate.breakpoints, [{ file, line }]) on the lines of its assembly program, each at its instruction's address
// (core/program-vars.js programDebug: its source assembled again and matched with its firmware; a line with no
// instruction its next one's), the CPU's PC there. The adapters (core/bench-sim-avr.js, core/bench-sim-pic24.js) stop
// before such an instruction, or after a step (their debugger: core/bench-debug.js, #6609); the scheduler (core/bench-sim.js) ends its run at the
// window's end and keeps the stop (sim.stopped); resumed, the processor catches up from where it stopped before anything
// else goes on (#9617), so the run is the same as with no stop. Isomorphic module, no DOM.
import { sawText } from './bench-trigger.js';

/** A program's lines (`debug`: programDebug's): [{ file, line, addr }], its `lines` (every file's, an Arduino sketch's,
 *  #6618), else its `code`'s (its one assembly file's). */
export const debugLines = (debug) => debug?.lines ?? Object.entries(debug?.code ?? {}).map(([line, addr]) => ({ file: debug.file, line: Number(line), addr }));

/** The breakpoints `breakpoints` ([{ file, line }]) on the program `debug` (programDebug's): [{ addr, file, line (its
 *  instruction's) }], each at its line's first instruction or the next line's with one; one past its file's last left
 *  out. */
export function nodeBreaks(debug, breakpoints = []) {
  if (!Array.isArray(breakpoints)) return [];
  const all = debugLines(debug), out = new Map();
  for (const b of breakpoints) {
    const rows = all.filter(r => r.file === b?.file);
    const line = Math.min(...rows.map(r => r.line).filter(l => l >= Number(b.line)));
    if (!Number.isFinite(line)) continue;
    const addr = Math.min(...rows.filter(r => r.line === line).map(r => r.addr));
    if (!out.has(addr)) out.set(addr, { addr, file: b.file, line });
  }
  return [...out.values()];
}

/** A stop as the console says it (`s`: the scheduler's stopped, { node, pc, t, file, line }): its node, its line (or its
 *  PC), its time; a trigger's ({ trigger, saw, t }, #5497): what it saw, its time. */
export function stopText(s) {
  if (s.trigger) return `stopped by the trigger ${sawText(s)}, at ${runText(s.t)}`;
  // (a stop by instruction, #4690: its address first, the line it is of)
  const at = `0x${s.pc?.toString(16)}`;
  const where = s.instruction ? `${at}${s.file ? ` (${s.file}:${s.line})` : ''}` : s.file ? `${s.file}:${s.line}` : `PC ${at}`;
  return `${s.node} stopped at ${where}, at ${runText(s.t)}`;
}
// a time in ps as the run says it (core/bench-run.js runTimeText's: ns, µs, ms)
const runText = ps => { const ns = ps / 1e3; return ns < 1e3 ? `${+ns.toFixed(3)} ns` : ns < 1e6 ? `${+(ns / 1e3).toFixed(3)} µs` : `${+(ns / 1e6).toFixed(3)} ms`; };
