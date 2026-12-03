In detail:

- **A Cortex-M emulator, the STM32 boards' first phase (#6647):** a package of its own, `packages/silinx-cortexm`,
  under MIT as silinx-pic24 is. It emulates the ARMv7-M core of the Cortex-M3 and M4: the Thumb-2 instruction set,
  the exception model, the NVIC, SysTick, and the STM32F103C8's and STM32F401RE's memories. Its tests run programs
  assembled and compiled by @silinx/clang-arm (`test/cortexm-*.test.js`). No board uses it yet: the peripherals, the
  C toolchain, programming, the boards and their examples are the next phases.
