In short:

- A Zynq's program can be simulated as its compiled ARM code, instruction by instruction, in place of its C: PS program
  simulated as, in the device's Properties. Compile PS Program first.

In detail:

- **A Zynq's compiled PS program in Simulate and Try it (part of #4690):** the device's `psEngine: 'arm'`, set in its Properties or by the
  MCP server's `edit_circuit`, runs the ELF of Compile PS Program on the Cortex-A9 emulator, on the bench with the other devices; the C
  interpreter stays the default. regs-zynq gives the same lines on both. A function of the program in the PL runs with either. Compile PS Program now keeps what it compiled
  (`built-from.json`): a run with a program not compiled, or compiled from other sources, is refused, said with the file.
  Automatic grading runs the C interpreter, whatever the device's `psEngine`.
  One clock an instruction, assumed; no floating point, NEON, caches, MMU or interrupts.
