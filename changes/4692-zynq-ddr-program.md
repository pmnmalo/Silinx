In short:

- **A Zynq's C program in the board's DDR:** on the Arty Z7 and the Cora Z7, a device's Properties choose where its program
  runs: the on-chip memory's 192 KB, as before, or the 512 MB of DDR. Not yet tried on a real board.

In detail:

- **A Zynq's PS program linked, loaded and simulated in the DDR (part of #4692):** the device's `psMem: 'ddr'` (Properties, PS
  program's memory; the MCP's `edit_circuit`), refused on a board whose DDR is not described. The program is linked from
  0x00100000, its vectors there too; Run PS Program sets the DDR up after ps7_init, waits for its training, writes and reads
  back words that try each data and address bit, and only then loads the program; a failure is said, with nothing started.
  Both of Simulate's engines have the DDR's bytes. A program compiled for the other memory is not run.
- **Three more of the DDR's settings Xilinx's (part of #4692):** the PHY's read write-enable delay, its own termination and its
  DLL's lock tolerance, for which AMD's manual gives no rule, are now those of Xilinx's embeddedsw (MIT), named in NOTICE,
  in place of the manual's reset values. No real board has run them.
