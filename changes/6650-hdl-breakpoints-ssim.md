In short:

- **HDL breakpoints in Simulate:** a click left of a VHDL or Verilog line sets a breakpoint; the test bench's simulation
  stops there, says where (time and delta), shows the process's signals and variables in Objects and marks the line in
  its editor; Step Into, Step Over, Step Out, Run to Cursor while stopped, Pause while it runs.

In detail:

- **HDL breakpoints in SSim (#6650, part 2, #6541's phase 2):** the editor's breakpoint gutter on VHDL and Verilog files
  (web/js/c-source.js debuggable), kept in the project's Simulation Properties as the processors' are; SSim reads them
  before each run (web/js/isim-debug.js, mounted by isim-run.js), a stop said in its console as a link to its line, with
  its variables and calls, the status line saying where, its process's instance selected, its variables in Objects
  (isim-objects.js), its line marked in its editor if open (editor.js markStop, `.xl-stop-line`); the steps' buttons
  in SSim's toolbar shown while stopped, as the processors' (Step Into, Step Over, Step Out, Run to Cursor: the line of
  the editor's cursor), Pause while a run goes on; Run and Run All go on from a stop, Restart forgets it. Portuguese.
  Tests: UI hdl-debugger (blinky-fpga: a Verilog breakpoint, its steps into the VHDL, Run to Cursor, the editor's mark,
  Portuguese; a VHDL bench's variables, Pause). Docs: the user's guide's Simulating.
