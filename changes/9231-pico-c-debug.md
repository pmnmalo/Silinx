In short:

- A Raspberry Pi Pico's program in C is debugged on the bench: breakpoints on its lines, steps, its call stack, its
  registers and its global variables in the waves.

In detail:

- **C on the Raspberry Pi Pico, its debugger (#9231, phase 3):** the editor of a Pico's `.c` has the breakpoint gutter;
  Simulate Device, Simulate Bench and the MCP's `simulate` stop there, step, pause, and show its call stack (an interrupt's
  handler in it), its registers and its SRAM; its globals and registers are in the waves. It reads its Build's ELF as an
  STM32's debugger does. Its Build gives every line a place to stop, those that call `gpio_put` or `sleep_ms` too, its
  machine code unchanged (a program built before: build it again).
- **A Pico's C program that sleeps until SysTick (`wfi`) wakes on the bench (#9231):** rp2040js wakes it for its other
  interrupts only, so it slept for ever.
