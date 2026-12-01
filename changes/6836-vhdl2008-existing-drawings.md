In short:
- The drawings of a project that was already VHDL-2008 get `process(all)` too, as the project is opened.

In detail:
- A VHDL drawing whose language is VHDL-2008 (the project's or its own) but whose model does not say so, from before #6820, is put in VHDL-2008 when the drawings are checked (as the project is opened in the interface, and before the MCP's flows): its HDL made again, its combinational processes `process(all)`, said in the console (in Portuguese too); not the Verilog ones, those made from their HDL, nor those in a processor's node (#6836).
