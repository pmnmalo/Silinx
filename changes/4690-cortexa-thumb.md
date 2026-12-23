In detail:

- **The Cortex-A9 emulator's Thumb state, `packages/silinx-cortexa` (part of #4690):** the 16-bit and the 32-bit Thumb
  instructions but the floating-point and NEON ones, the IT blocks, the changes of state and the exceptions taken from it.
  Nothing uses the emulator yet, and nothing changes in the interface. The compiler's C library has its `strlen` and
  `memchr` in that state, so a program that prints a string runs to its end. Checked on every 16-bit encoding, and on
  thousands of 32-bit ones, against the Cortex-M4's emulator and LLVM's disassembler.
