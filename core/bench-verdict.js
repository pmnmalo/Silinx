// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What makes a test bench's run a failure (#11306): the one judgement of the regression and the mutation check
// (core/regression.js runBench), the MCP's simulate, an exercise's test bench (core/grade-sim.js) and a lab's
// simulation (core/labs-check.js). The rule, docs/SPECIFICATION.md's (The verification plan and the regression):
//   - an error or a failed assertion of the simulator (VHDL's severity error or failure, $error, $fatal);
//   - a printed line or a note the console shows as an error (`ERROR: …`, core/log-severity.js, #8709);
//   - a printed line or a note that begins with `TEST FAILED` (the Test Bench Wizard's) or `VERIFY FAILED` (a
//     counterexample's), in capitals, after nothing but spaces or a banner's marks (`*** TEST FAILED ***`); not when a
//     count of none follows (`TEST FAILED: 0`, `TEST FAILED: 0 of 8`), nor the words later in a line;
//   - a UVM report of an error (`UVM_ERROR tb.sv(85) @ 20: …`, UVM_FATAL), not its summary's count (`UVM_ERROR :    0`).
import { severityOf } from './log-severity.js';

const RESULT_LINE = /^[ \t*#=\-!>]*(?:TEST|VERIFY) FAILED\b(?![ \t:=(]*0[ \t]*(?:$|[,;/)]|\.(?!\d)|(?:of|errors?|failures?|vectors?|tests?|checks?)\b))/m;
const UVM_LINE = /^UVM_(?:ERROR|FATAL)[ \t]+(?!:)\S/m;

/** Whether the text a bench prints says that it failed. */
export const saysFailure = text => severityOf(text) === 'error' || RESULT_LINE.test(text) || UVM_LINE.test(text);

/** The entries of the simulator's log `log` ([{ kind, text, … }]) that make its run a failure, in order. */
export const runFailures = log => log.filter(e => e.kind === 'error' || e.kind === 'failure' || ((e.kind === 'print' || e.kind === 'note') && saysFailure(String(e.text))));

/** Whether a run failed: its log's failures, or how it stopped (`finished`, the simulator's: 'error' or 'failure'). */
export const runFailed = (log, finished = null) => finished === 'error' || finished === 'failure' || runFailures(log).length > 0;
