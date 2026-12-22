In detail:

- **A Cortex-A9 emulator of Silinx's own, `packages/silinx-cortexa` (MIT) (part of #4690):** the A32 instructions but the
  floating-point and NEON ones, the modes, the exceptions and the interrupts a bare-metal program uses. It is for the
  programs of a Zynq's processing system: nothing uses it yet, they are still simulated by the C interpreter, and nothing
  changes in the interface. An instruction it does not have stops the run, named with its address. Checked against a
  separate model of the instructions and against C programs' results on another computer.
