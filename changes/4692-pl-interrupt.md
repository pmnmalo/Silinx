In short:

- **An interrupt from a Zynq's PL:** a register map on AXI4-Lite can have one, an output of your module that calls a function of
  the PS's program. It is not simulated yet, nor tried on a real board.

In detail:

- **The PL's interrupt, IRQ_F2P[0] (#4692):** the map's `irq` (its editor's **Interrupt**) names a 1-bit output of the module. The PL's
  top wires it to the PS7, the map's header has the functions that turn it on and off, and Silinx's startup code calls the
  program's `<name>_irq` for it. A compiled program is out of date once its map's interrupt changes. Simulate Bench and Try
  it refuse such a bench, for now. The Silinx toolchain routes the line; the handler was run on Silinx's Cortex-A9 emulator.
