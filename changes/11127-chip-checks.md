In short:

- **Check for a Chip:** a module's menu in the Design pane says whether a design made for an FPGA can be made as a chip: the
  registers its reset leaves out, the memories, the FPGA's own parts, the latches, with file and line.

In detail:

- **A design checked for a chip (#11127):** Check for a Chip, after Check Syntax in a module's menu, and the MCP's `check_chip`
  (the `verify` set). Refused: a register or a memory whose initial value the reset does not set (found by simulating the
  design from several power-ups with its reset held), a reset made by a counter from its own initial value, a vendor's
  primitive, an asynchronous load of a value that is not constant, an output with no driver, written memories of more than
  8,192 bits. Warned of: several resets that set every register only together, a written memory, with its area on SKY130, a
  latch, a three-state signal, a clock made by logic. A reset not checked to the end (20 s at most) is no verdict: the design is
  neither accepted nor refused. The reset found and the multipliers' areas are said. It runs in a Worker
  (the MCP's, in a thread), and Stop ends it.
