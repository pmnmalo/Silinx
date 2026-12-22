In detail:

- **A RISC-V emulator of Silinx's own, `packages/silinx-riscv` (MIT) (#9232, phase 1):** RV32IMC and RV32IMAC, with the
  machine and user modes, the traps and the interrupts, and the ESP32-C3's core as Espressif's manual gives it. It is
  for the ESP32-C3's programs in C: no board uses it yet, the ESP32-C3 stays in MicroPython, and nothing changes in the
  interface. Checked against the RISC-V project's own test programs and the encodings of LLVM's assembler tests.
