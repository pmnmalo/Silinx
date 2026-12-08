In short:

- The PIC24 examples are in C: blinky-pic24, traffic-pic24, stopwatch-pic24, clock-pic24, lock-pic24 and
  uart-fpga-pic24, each its program and the Explorer 16/32's helpers (`explorer.c`, `explorer.h`: the LCD, the buttons,
  the 1 ms tick), built by Silinx's XC16 when they first run. They behave as the assembly did.

In detail:

- **The PIC24 examples in C (#7898):** each example's `pic/` holds its program in C (`blinky.c`, `traffic.c`,
  `stopwatch.c`, `clock.c`, `lock.c`, `lcd_uart.c`) and the board's helpers `explorer.c` and `explorer.h` (the LCD through
  the EPMP's EDS window, the buttons S3..S6 debounced, Timer 1's 1 ms tick), in place of their assembly. The assembly
  programs are kept as test fixtures (`test/fixtures/pic24-asm/`) for silinx-pic24's assembler's tests and XC16's oracle.
  Emulate's and Simulate's build first builds a PIC24's C by Silinx's XC16 (in WebAssembly) for a project that is not
  trusted too (one made through the MCP), as msp430-elf-gcc and clang-arm; Microchip's XC16 still only for a trusted one
  (`server/firmware-first.js`). New Project from one of them opens its C (`web/js/processor-new.js`). Docs: SYSTEMS.md, the user guide's modes. Tests: processor-examples (each example built
  with no warning, its LCD, LEDs and buttons as before), firmware-first (blinky-pic24 built first, not trusted),
  examples-compilers, system-example, system-waves-pins, and the assembler's tests on the fixtures.
