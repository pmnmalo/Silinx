In short:

- **Simulate Node's stops, seen:** a processor stopped at a breakpoint or a step shows it in the Simulation console, marks
  its line in the editor and keeps its registers at every stop; the run's bench lines are in Portuguese too.

In detail:

- **A bench's stops, shown (#9165):**
  - Simulate Node's and Simulate Bench's lines (`web/js/messages.js`) are now the console's Simulation lines, whatever ran before. The Simulate task's filter used to hide them under Design.
  - The line a processor stopped at is marked in its source's editor until the run goes on (`web/js/bench-sim-view.js` onStop, `web/js/bench-open.js`), as SSim's test benches' are (#6650).
  - The registers are checked at every stop.
  - The run's circuits' lines (lamps, LCDs, OLEDs, buzzers) are now in Portuguese (`web/js/i18n-bench.js`).
