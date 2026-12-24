In short:

- **HDL translation:** the initial values of outputs, registers and memories are kept, from Verilog to VHDL and from VHDL to
  Verilog.

In detail:

- **Verilog translated to VHDL, initial values (#10243):** the one of an output the module does not read was lost with no message;
  one that was not a plain literal (a localparam, a bit, a memory filled by a loop) became a second process that drove the
  signal together with its own, X in simulation. They are the declarations' values now; a signal that an initial block and
  another block both drive in another way is refused with its line.
- **VHDL translated to Verilog, initial values (#10243):** an out port's default, and the value of a signal that nothing drives,
  were lost; a memory that is only read was a wire that an initial block wrote.
