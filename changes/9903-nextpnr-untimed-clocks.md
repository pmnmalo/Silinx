In short:

- The timing with the Silinx toolchain names the clocks with paths between them that were not timed, on every family, and the
  Design Summary no longer says "All constraints met" then.

In detail:

- **Clocks not timed against each other (#9903):** on the families placed and routed by nextpnr (iCE40, ECP5, Gowin, 7-series
  and the others) the console and the Static Timing Report name each pair of clocks with paths between them that no
  constraint covers; the Design Summary says "Met on the paths timed" and lists the pairs, on the Spartans too, as does the
  MCP server's Place & Route report.
