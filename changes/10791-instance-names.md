In short:

- **Schematic, an instance's name:** Properties refuses the names Rename… refuses, and Check Schematic says a name that
  is not valid or that a copy of an array has too.

In detail:

- **An instance's name checked (#10791):** Properties refuses an instance name that is not valid, or that another instance
  or an I/O marker has, with Rename…'s message (only reserved words before). Check Schematic and the MCP server's
  `check_drawing` report an instance name that is not an identifier of the HDL's language (an error where the HDL writes
  it, a warning for a gate's, which is only in the comments) and one that a copy of an array has too: `r_1` beside
  `r(1:0)`. An escaped name from a Verilog source is written whole in VHDL, `\a.b\`.
