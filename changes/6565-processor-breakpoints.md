In short:

- **Breakpoints in a processor's assembly program:** a click left of a line's number sets one (a red dot); Simulate
  stops before its instruction, says where and when, shows the registers; **Step** runs one instruction, **Run** goes
  on.

In detail:

- **Simulate a processor, 2d: breakpoints and stepping (#6565, #6549, #6541's phase 2):** the code editor's breakpoint
  gutter for a processor's .asm or .s (web/js/editor-breakpoints.js, loaded on first use), kept in the Simulation
  Properties (system.simulate.breakpoints: [{ file, line }]: core/system-alone.js); the assemblers' instructions' lines
  and addresses (core/avr-asm.js code; silinx-pic24's assemble and assembleProgram code); the AVR's and the PIC24's
  adapters stopping before a breakpoint's instruction or after one instruction (core/system-breaks.js), the scheduler
  ending its run with the stop (sim.stopped, resume; windows of at most 1 µs while breakpoints are set), the stopped
  processor catching up when it goes on, so the run is the same; the Simulate view's Step and the stop said in the console
  (a link to the line), the registers shown; the MCP's set_process_properties simulation breakpoints and simulate's
  stopped. Portuguese; docs (Systems).
