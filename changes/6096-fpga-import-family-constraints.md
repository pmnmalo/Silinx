In short:

- Import Source on an FPGA takes only its family's constraints file (a Zybo Z7 its XDC, a Basys2 its UCF…).

In detail:

- **An FPGA's Import Source takes its own family's constraints format only (#6096):** the Spartans' UCF, the iCE40's PCF,
  the ECP5's LPF, the Gowin's CST, the GateMate's CCF, the 7-series' XDC, the Intel families' QSF (`constraintsExtOf` of
  the project's device, of a System's FPGA node's board); another one is refused with the dialog's words, the file
  picker's accept the same, where before any of them was copied and could become the project's constraints (a Zybo Z7
  with a UCF). `core/source-types.js` importsOf, importRefusal and importAcceptOf take the device, devicePlace and the
  MCP's sourceDevice give it.
