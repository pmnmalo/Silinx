In short:

- **A net driven twice stops the build**: a signal that two processes, assignments or instances drive at once is refused by the Silinx
  toolchain, as ISE does, with the signal and both lines. A design that was built may now be refused: assign the signal in one place
  only, or choose between the two values with an `if` or a multiplexer. Two assignments that are the same are now only a warning.

In detail:

- **A net driven twice, in the build and in the design checks (#10415):** the build of the Silinx toolchain gives the design checks'
  "Multi-source" error itself; it went on when Check Syntax had not been run. Now refused, as XST does: a record's field or an array's
  element driven twice, an `inout` driven twice with no `Z`, a tri-state beside a driver with none (simulated as before
  under a test bench), and a Verilog input driven from inside its module. From error to warning, as XST builds them: the same constant, input,
  expression or clocked process written twice in one unit, and a net that nothing reads. A net that only the netlist drives twice,
  in a design with no tri-state, stops the synthesis with its name; Yosys warned and the build went on.
  A branch that only the simulation compiles (an `ifdef` whose macro is defined between `translate_off` and `translate_on`, as in a
  circuit's Verilog) drives nothing here.
