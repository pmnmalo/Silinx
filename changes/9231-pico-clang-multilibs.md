In detail:

- **The Raspberry Pi Pico's C compiler, its first step (#9231):** `@silinx/clang-arm` 22.1.0-6 adds two Thumb libraries:
  picolibc and compiler-rt's builtins for the RP2040's Cortex-M0+ (`thumb/v6-m/nofp`) and for the RP2350's Cortex-M33
  (`thumb/v8-m.main/nofp`). `test/pico-clang.test.js` compiles and links a C program for each core with no warning and
  checks its ELF's build attributes. It also runs the program: its 64-bit divisions match BigInt's, and its `sqrtf` and
  soft-float operations match JavaScript's. The STM32's and the Zynq's libraries are unchanged.
