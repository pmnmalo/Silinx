In short:

- **Two FPGAs of a bench may each have its own `top`:** each runs its own module; before, both ran the code of one of
  them, with no warning, and a board's test bench could test the other board's module.

In detail:

- **Two FPGAs of a bench whose modules have the same name (#10308):** a run compiled every HDL file of the project together
  and kept each FPGA's design by its module's name, so of two devices' `top`, or two submodules, VHDL packages or
  architectures of one name, the one read last ran on both. Each device now runs its own folder's module, then the
  Library's, then the rest of the project's: Try it, Simulate Bench and Simulate Device, on the compiled engine and on the
  event-driven one, in Verilog and in VHDL. Its Check Syntax, Check Bench, I/O Pin Planning and Set as Top Module read the
  same module; a device was refused its own `top`. The MCP's `set_top`, `simulate` and `check_syntax` of a name two devices
  have ask which device's (`node`).
- **A device's own test bench runs its own modules (#10308):** Simulate Behavioral Model, Run Regression, Verify, Mutation
  Check, the Test Bench Wizard, View RTL Schematic and Try it of a file took another device's module of the name when it was
  read last. "module redefined" is no longer said of two devices' modules, nor their rows marked in the Design pane.
- **Two devices' drawings of one name (#10308):** the second had no HDL file ("Rename one of them"); each now has its own,
  and a schematic's symbols are its own device's modules.
- **An exercise's bench of two FPGAs (#10308)** with a top of one name was refused, or graded with the Library's module in
  place of the device's own.
- **A Library module left out of a board's build (#10308):** a board that lists a Library module was built without it, with a
  warning, when another device had a module of its name read after it. The Library's is now found.
- **A Library file of several modules, one of a name the device has too (#10308):** the board was built with both, the one
  read last kept; now with the device's own and the file's other modules, as its run.
