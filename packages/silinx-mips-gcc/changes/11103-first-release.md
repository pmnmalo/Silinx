In short:

- The first version: a C program of the PIC32MX360F512L (the Explorer 16/32's) built to its `.hex` in the browser or in Node.

In detail:

- **GCC 16.2.0 and GNU binutils 2.45 in WebAssembly (#11103):** the GNU Project's sources with no change, for a bare MIPS32
  release 2 with no floating-point unit; the driver's JavaScript (`createMipsGcc`), its commands compared with the native
  gcc's: every program of `build/oracle/` is the same `.hex`, byte for byte, at six levels.
- **picolibc 1.8.12 for the PIC32 (#11103):** its printf with double and `long long`, malloc on the linker script's heap,
  libm, its standard streams on UART2 or UART1.
- **Two interrupt handlers of one vector are an error of the build (#11103):** the linker took both, and only the first ran.
