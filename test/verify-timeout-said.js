// What a check of Verify stopped at its time limit says (#3261, #10120), whatever the machine's speed: with some clock cycles
// checked by then, a warning with how many; with none, an error with its own words. For the tests that stop the real Yosys.

/** Its last lines, blank ones apart: `command` its process, `limit` in seconds, `checked` the cycles, `what` they show. */
export function timeoutSaid(command, limit, checked, what) {
  const s = `the check did not finish in ${limit} s (its time limit)`;
  return checked ? [`WARNING:Verify - ${s}: ${what} in the first ${checked} clock cycle(s), not checked beyond them: a larger time limit, or a smaller depth.`,
    `Process "${command}" completed successfully with 1 warning(s)`]
    : [`ERROR:Verify - ${s}: no clock cycle checked; a larger time limit, or a smaller depth.`, `Process "${command}" failed`];
}
