In short:

- **Faster VHDL simulation:** a long simulation of a VHDL design runs two to four times faster (the examples' test benches, 0.1 to
  1 ms of simulated time, in the browser, measured on a busy Mac), with the same waveforms and messages. The first simulation after
  the page loads, when it is a very short one (1 µs), may take up to about 1 ms more; the next ones do not.

In detail:

- **The VHDL processes run on plain numbers (#10578):** a process that waits on its signals runs as closures on JavaScript
  numbers (`src/sim-fast.js`; `new Simulator(design, { numbers: false })` leaves them out); a run that meets an unknown or a weak value, one out of its range, a report
  or anything else that is not the plain case is undone and made by the interpreter, so that its results, its messages and its
  counts of events and deltas are the same. With a debugger's breakpoint or step, and with coverage, the interpreter runs them
  all, and `SILINX_SIM_INTERPRET` still leaves everything to it. A process whose functions,
  calling others, would need more than 5000 closures is the interpreter's too.
