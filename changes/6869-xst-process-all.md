In short:
- ISE synthesizes a VHDL-2008 project's drawings again: XST, which does not read `process(all)`, gets their processes with their sensitivity lists written out.

In detail:
- The ISE build gives XST each `process(all)` of the project's VHDL (a VHDL-2008 drawing's HDL, #6820, or a hand-written file) with its sensitivity list written out, the signals the process reads, as the simulation finds them, on the same line; the project's files keep `process(all)`, and Vivado's build too. XST 14.7, even in VHDL-200X, stopped at `process(all)` with "parse error, unexpected ALL" (#6869).
