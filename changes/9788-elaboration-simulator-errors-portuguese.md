In short:

- **Portuguese:** the elaboration's and the simulator's errors are in Portuguese too, with the English original in each
  message's help.

In detail:

- **The elaboration's and the simulator's errors in Portuguese (#9788):** Check Syntax, the editor's tooltips, a simulation's
  start and its run draw Silinx's own errors and warnings (VHDL, Verilog and SystemVerilog) in the interface's language, in
  the console, the Errors / Warnings tabs and SSim's console. The help of each in the Errors / Warnings tabs and in the
  tooltip gives the English original (*Em inglês*), after the explanation and the fix when it has them. The messages
  themselves stay English for the MCP server, a shared project's followers and the quick fixes; a design's own messages (an
  assertion's, `$error`'s) and the tools' lines stay as written. The translations load only when the interface is in Portuguese.
