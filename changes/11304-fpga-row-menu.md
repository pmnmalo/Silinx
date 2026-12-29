In short:

- **An FPGA's row in the Design pane has the same menu alone and beside other devices**: Open, Check Syntax and View RTL Schematic are
  there for an FPGA alone too, and Try it Properties… beside others.

In detail:

- **The menu of an FPGA's row in the Design pane is one list, whether it is alone on the bench or not** (#11304): Open, Try it, Try it
  Properties…, Add Source…, Properties…, Change…, Delete, Check Syntax and View RTL Schematic. A lone FPGA's Check Design is now
  Check Syntax, the same command; the project's row keeps Check Design. Beside other devices, Try it Properties… opens the bench's.
  Design Properties… stays for a lone FPGA alone: it sets the project's toolchain, which is that FPGA's only while it is the one device.
