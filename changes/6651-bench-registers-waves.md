In short:

- **A processor's registers as waves:** Simulate's waves have an Arduino's r0..r31, SREG and SP and a PIC24's W0..W15 and
  SR over the whole run, under the processor's `regs` in the waves' tree (added as rows from there).

In detail:

- **The bench's four steps, Simulate everything on one time scale: the registers (#6651):** a Simulate run records a
  processor's registers at each change (core/system-sim-avr.js and core/system-sim-pic24.js regNames and watchRegs, its
  program then run instruction by instruction as with its variables; core/system-sim.js record: at most REG_CHANGES,
  500 000 changes a node, then unknown from that time, regsCut) and core/system-waves.js puts them in a scope `regs`
  under the node, each its width, in the waveform viewer (in its tree, not rows by default) and the MCP's VCD.
