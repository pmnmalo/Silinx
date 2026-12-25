In short:

- **A Zynq's program loaded over JTAG connected to its programmable logic:** Run PS Program now turns on the connection
  between the processor and a configured programmable logic, and warns when the program needs one that is not configured.
  It was not seen on a real board yet.

In detail:

- **Run PS Program does ps7_init's post-configuration (#10758):** the load wrote ps7_init's first half alone, so the
  PS-PL level shifters stayed off and the PL's resets asserted, their state out of reset (UG585): a program with a register
  map, a function in the PL or EMIO lines should not have reached the PL. Once the PL is configured (its DONE, read), the
  load now writes `LVL_SHFTR_EN` and `FPGA_RST_CTRL`, in OpenOCD's script and in Silinx's own engine, and the plan's bounds
  take these two registers more. On a PL that is not configured they stay as they are and the program still starts; the
  console says so, as a warning when the program uses the PL. After configuring the PL, run the program again. Read in the
  code and in UG585, not seen on a board.
