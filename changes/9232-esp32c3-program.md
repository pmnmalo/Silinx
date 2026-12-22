In detail:

- **The files of an ESP32-C3's C program (#9232, phase 3):** its startup (the watchdogs off first), its linker script (the
  program all in the SRAM), its registers' header, a small library with the Raspberry Pi Pico's names where they fit
  (`gpio_put`, `sleep_ms`, `uart_puts`, `printf` on UART0…), and the image the chip's ROM loads, in Espressif's documented
  format. No compiler makes them a program yet: the ESP32-C3 stays in MicroPython, and nothing changes in the interface.
  Its C was compiled for the RISC-V by the build of clang prepared for it (pmnmalo/clang-riscv, not published yet) and run
  on Silinx's own ESP32-C3 emulator; not tried on a real board.
