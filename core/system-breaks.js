// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor's breakpoints in a Simulate run (#6565, #6541's phase 2d): the Simulation Properties' (silinx.json's
// system.simulate.breakpoints, [{ file, line }]) on the lines of its assembly program, each at its instruction's address
// (core/program-vars.js programDebug: its source assembled again and matched with its firmware; a line with no
// instruction its next one's), the CPU's PC there. The adapters (core/system-sim-avr.js, core/system-sim-pic24.js) stop
// before such an instruction, or after one instruction (a step); the scheduler (core/system-sim.js) ends its run at the
// window's end and keeps the stop (sim.stopped); resumed, the processor catches up from where it stopped, so the run is
// the same as with no stop. Isomorphic module, no DOM.

/** The breakpoints `breakpoints` ([{ file, line }]) on the program `debug` (programDebug's { file, code }): [{ addr,
 *  file, line (its instruction's) }], each at its line's instruction or the next one's; one past its last left out. */
export function nodeBreaks(debug, breakpoints = []) {
  if (!debug?.file || !Array.isArray(breakpoints)) return [];
  const lines = Object.keys(debug.code).map(Number).sort((a, b) => a - b), out = new Map();
  for (const b of breakpoints) {
    if (b?.file !== debug.file) continue;
    const at = lines.find(l => l >= Number(b.line));
    if (at != null && !out.has(debug.code[at])) out.set(debug.code[at], { addr: debug.code[at], file: debug.file, line: at });
  }
  return [...out.values()];
}

/** A firmware's debugging (its `breaks`, nodeBreaks', and its `debug`, programDebug's) as an adapter's fields: breaks
 *  (PC -> { file, line }), lineOf (PC -> { file, line }: where a step stops), and its stop's state. */
export function debugOf(firmware) {
  const d = firmware?.debug;
  return {
    breaks: new Map((firmware?.breaks ?? []).map(b => [b.addr, { file: b.file, line: b.line }])),
    lineOf: new Map(d ? Object.entries(d.code).map(([line, addr]) => [addr, { file: d.file, line: Number(line) }]) : []),
    halted: false, hit: null, skip: false, stepping: false,
  };
}

/** A stop as the console says it (`s`: the scheduler's stopped, { node, pc, t, file, line }): its node, its line (or its
 *  PC), its time. */
export function stopText(s) {
  const where = s.file ? `${s.file}:${s.line}` : `PC 0x${s.pc.toString(16)}`;
  return `${s.node} stopped at ${where}, at ${runText(s.t)}`;
}
// a time in ps as the run says it (core/system-run.js runTimeText's: ns, µs, ms)
const runText = ps => { const ns = ps / 1e3; return ns < 1e3 ? `${+ns.toFixed(3)} ns` : ns < 1e6 ? `${+(ns / 1e3).toFixed(3)} µs` : `${+(ns / 1e6).toFixed(3)} ms`; };
