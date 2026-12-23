In detail:

- **A Zynq's compiled PS program run on the Cortex-A9 emulator (part of #4690):** `core/zynq-ps-arm.js` loads its ELF in the
  on-chip memory and runs it on the registers the C interpreter's run has: the UART, the GPIO banks 0, 2 and 3 and
  M_AXI_GP0's window. The examples uart-zynq and regs-zynq, compiled as the browser edition does, give the interpreter's
  console, baud, GPIO changes and accesses to the PL. No run of the interface uses it yet.
