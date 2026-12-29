In short:

- **CircuitPython 11 on the Pico boards:** a program in CircuitPython on the Raspberry Pi Pico and the Pico 2 runs on
  CircuitPython 11.0.1 (10.3.2 before). `board.I2C()`, `board.SPI()` and `board.UART()` are there now;
  `os.uname().sysname` is "CircuitPython", no longer the chip; `displayio.release_displays()` still works but is to go
  in CircuitPython 12.

In detail:

- **CircuitPython 11.0.1 (#11271):** the RP2040's and the RP2350's firmware, their SHA-256 pinned; the drive's
  `boot_out.txt` has the new architecture line, so the firmware starts without writing it again (269 ms on the Pico,
  285 ms on the Pico 2). Its boot leaves the pins as at reset until the program sets them: in `uart-fpga-pico` the FPGA's
  first byte, read as the Pico's line rises, is echoed when the program opens its UART, no longer in the boot; its
  value depends on that moment, and the Pico's program never reads it.
