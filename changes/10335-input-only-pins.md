In short:

- **An output on an input-only pin is said at once:** Check Constraints, and the constraints file as you type it, name the
  port and the pin. Before, the Silinx toolchain placed and routed the design and stopped at the bitstream, with a
  message that did not say why.

In detail:

- **Outputs on input-only pins (#10335):** Check Constraints and the MCP's `check_constraints` give an error for an output, and a
  warning for an inout, on an input-only pin of a Spartan-3, -3E or -3A package or a dedicated clock input of an Intel device
  (`core/input-only-pins.js`, its table loaded on first use); the Silinx toolchain refuses it on the Spartan-3E before Place & Route.
